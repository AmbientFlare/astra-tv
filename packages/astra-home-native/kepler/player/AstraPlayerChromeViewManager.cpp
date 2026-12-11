#include "AstraPlayerChromeViewManager.h"

#include <array>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/TileMode.h>

#include <algorithm>
#include <cmath>
#include <cstdio>
#include <ctime>

#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IFrame.h>

namespace astrahome {

using namespace player;

namespace {

// dp on a 960-wide screen.
constexpr float kScreenW = 960.0f;
constexpr float kPad = 36.0f;
constexpr float kTopBand = 108.0f;
constexpr float kBottomBand = 250.0f;
constexpr float kPillH = 36.0f;
constexpr float kPillGap = 118.0f;  // pill bottom edge above the frame bottom
constexpr float kRing = 10.0f;      // hold ring radius
constexpr int kBandFadeMs = 180;
constexpr int kPillFadeMs = 150;
constexpr std::size_t kMaxParked = 2;

std::string wallClock() {
  std::time_t const now = std::time(nullptr);
  std::tm local{};
  localtime_r(&now, &local);
  int const hour = local.tm_hour % 12 == 0 ? 12 : local.tm_hour % 12;
  char out[24];
  std::snprintf(out, sizeof(out), "%d:%02d %s", hour, local.tm_min,
                local.tm_hour < 12 ? "AM" : "PM");
  return out;
}

}  // namespace

AstraPlayerChromeViewManager::AstraPlayerChromeViewManager(
    View<IViewModule> viewModule, View<IGraphicsModule> graphicsModule)
    : viewModule_(viewModule),
      graphicsModule_(graphicsModule),
      painter_(graphicsModule),
      states_(kMaxParked) {}

void AstraPlayerChromeViewManager::updateContext(View<IContext> context) {
  context_ = context;
}

Ptr<IView> AstraPlayerChromeViewManager::makeView() {
  auto s = std::make_unique<ChromeState>();
  ChromeState* const raw = s.get();
  s->root = viewModule_->makeView();
  IView* const key = s->root.get();
  makeInert(viewModule_, {s->root});

  s->top.create(viewModule_, painter_, [this, raw](View<ICanvas> c) {
    drawBand(*raw, c, true);
  });
  s->bottom.create(viewModule_, painter_, [this, raw](View<ICanvas> c) {
    drawBand(*raw, c, false);
  });
  s->pill.create(viewModule_, painter_, [this, raw](View<ICanvas> c) {
    drawPill(*raw, c);
  });
  s->title.create(viewModule_, painter_);
  s->subtitle.create(viewModule_, painter_);
  s->status.create(viewModule_, painter_);
  s->clock.create(viewModule_, painter_);
  s->pillText.create(viewModule_, painter_);

  s->root->addChild(s->bottom.view());
  s->root->addChild(s->top.view());
  s->root->addChild(s->pill.view());
  for (auto const& v : {s->title.view(), s->subtitle.view(), s->status.view(),
                        s->clock.view(), s->pillText.view()}) {
    s->root->addChild(v);
  }
  show(s->top.view(), false);
  show(s->bottom.view(), false);
  show(s->pill.view(), false);

  s->hook.attach(s->root, [this, key] { onMounted(key); },
                 [this, key] { onUnmounted(key); });
  auto root = s->root;
  states_.add(key, std::move(s));
  return root;
}

Ptr<IPropsRegistry> AstraPlayerChromeViewManager::registerProps(
    View<IPropsRegistryBuilder> builder) {
  for (auto const* name : {"title", "subtitle", "statusText", "holdKind",
                           "holdLabel", "notice", "palette"}) {
    builder->stringPropWithDefault(name, "");
  }
  builder->boolPropWithDefault("showTop", false);
  builder->boolPropWithDefault("showBottom", false);
  builder->doublePropWithDefault("holdFillMs", 0);
  return builder->build();
}

void AstraPlayerChromeViewManager::updateProps(View<IView> view,
                                               View<IJsObject> props) {
  ChromeState* s = states_.find(view.get());
  if (!s) return;

  std::string paletteText;
  bool hasPalette = false;
  std::string const oldHold = s->holdKind;
  std::string const oldLabel = s->holdLabel;
  bool const oldTop = s->showTop;
  bool const oldBottom = s->showBottom;
  std::string const oldNotice = s->notice;

  for (auto const& key : props->getAllKeys()) {
    bool const unset = props->isNull(key) || props->isUndefined(key);
    auto const str = [&] {
      return unset ? std::string() : std::string(props->getString(key));
    };
    if (key == "title") {
      s->titleText = str();
    } else if (key == "subtitle") {
      s->subtitleText = str();
    } else if (key == "statusText") {
      s->statusText = str();
    } else if (key == "holdKind") {
      s->holdKind = str();
    } else if (key == "holdLabel") {
      s->holdLabel = str();
    } else if (key == "notice") {
      s->notice = str();
    } else if (key == "palette") {
      paletteText = str();
      hasPalette = true;
    } else if (key == "showTop") {
      s->showTop = !unset && props->getBool(key);
    } else if (key == "showBottom") {
      s->showBottom = !unset && props->getBool(key);
    } else if (key == "holdFillMs") {
      s->holdFillMs = unset ? 0.0f : static_cast<float>(props->getDouble(key));
    }
  }
  if (hasPalette) s->palette.update(paletteText);
  else if (!s->paletteLoaded) s->palette.update("");
  s->paletteLoaded = true;

  refreshClock(*s);
  layout(*s);
  s->top.invalidate();
  s->bottom.invalidate();
  s->pill.invalidate();

  bool const first = !s->settled;
  s->settled = true;
  if (first || s->showTop != oldTop || s->showBottom != oldBottom) {
    applyBands(*s);
  }
  if (first || s->holdKind != oldHold || s->holdLabel != oldLabel ||
      s->notice != oldNotice) {
    applyPill(*s);
  }
  if (!s->parked) scheduleClock(*s);
}

void AstraPlayerChromeViewManager::updateLayout(View<IView> view,
                                                View<ILayout> newLayout) {
  auto const size = newLayout->getContentFrame()->getSize();
  view->setSize(size);
  ChromeState* s = states_.find(view.get());
  if (!s) return;
  s->size = size;
  layout(*s);
}

void AstraPlayerChromeViewManager::layout(ChromeState& s) {
  if (s.size.width <= 0 || s.size.height <= 0) return;
  float const k = s.size.width / kScreenW;
  float const w = s.size.width;
  float const h = s.size.height;
  s.top.place({0, 0}, {w, kTopBand * k});
  s.bottom.place({0, h - kBottomBand * k}, {w, kBottomBand * k});
  layoutTop(s, k);
  layoutPill(s, k);
}

void AstraPlayerChromeViewManager::layoutTop(ChromeState& s, float k) {
  float const w = s.size.width;
  float const pad = kPad * k;
  Color const primary = s.palette.get("textPrimary");
  Color const secondary = s.palette.get("textSecondary");

  TextSpec clock;
  clock.label = s.clockText;
  clock.fontPx = 13 * k;
  clock.color = primary;
  clock.weight = Weight::Medium;
  clock.align = Align::Right;
  float const clockW = 120 * k;
  s.clock.place(painter_, clock, w - pad - clockW, 24 * k, clockW);

  float const textW = w * 0.6f;
  TextSpec title;
  title.label = s.titleText;
  title.fontPx = 14 * k;
  title.color = primary;
  title.weight = Weight::Bold;
  Size const t = s.title.place(painter_, title, pad, 22 * k, textW);

  TextSpec sub;
  sub.label = s.subtitleText;
  sub.fontPx = 9 * k;
  sub.color = secondary;
  float y = 22 * k + (t.height > 0 ? t.height + 3 * k : 0);
  Size const u = s.subtitle.place(painter_, sub, pad, y, textW);

  TextSpec status;
  status.label = s.statusText;
  status.fontPx = 9 * k;
  status.color = secondary;
  y += u.height > 0 ? u.height + 2 * k : 0;
  s.status.place(painter_, status, pad, y, textW);

  float const a = s.topT;
  for (auto* slot : {&s.title, &s.subtitle, &s.status, &s.clock}) {
    slot->setOpacity(a);
  }
}

void AstraPlayerChromeViewManager::layoutPill(ChromeState& s, float k) {
  if (!s.pillMode) {
    s.pillText.hide();
    return;
  }
  bool const hold = s.pillMode == 'h';
  float const pad = 14 * k;
  float const lead = hold ? (kRing * 2 + 10) * k : 0;
  TextSpec label;
  label.label = s.pillLabel;
  label.fontPx = 10 * k;
  label.color = s.palette.get("textPrimary");
  label.weight = Weight::Medium;
  Size const t = s.pillText.place(painter_, label, 0, 0, 420 * k);
  s.pillW = pad * 2 + lead + t.width;
  float const x = kPad * k;
  float const y = s.size.height - (kPillGap + kPillH) * k;
  s.pill.place({x, y}, {s.pillW, kPillH * k});
  s.pillText.place(painter_, label, x + pad + lead,
                   y + (kPillH * k - t.height) / 2, t.width + 2);
  s.pillText.setOpacity(s.pillT);
  s.pill.view()->setOpacity(s.pillT);
}

void AstraPlayerChromeViewManager::drawBand(ChromeState& s,
                                            View<ICanvas> canvas, bool top) {
  float const w = s.size.width;
  float const k = w / kScreenW;
  float const h = (top ? kTopBand : kBottomBand) * k;
  // One smooth gradient, darkest at the screen edge and clear where the band
  // meets the picture. Stepped rows showed as hard lines on the TV.
  Color const band = s.palette.get("scrimBand");
  std::array<Color, 4> const stops{band, s.palette.get("scrimMid"),
                                   s.palette.get("scrimFar"),
                                   withAlpha(band, 0)};
  Point const edge{0, top ? 0.0f : h};
  Point const inner{0, top ? h : 0.0f};
  auto const shader = graphicsModule_->makeLinearGradientShader(
      edge, inner, stops, TileMode::CLAMP, nullptr, nullptr);
  auto const paint = graphicsModule_->makePaint();
  paint->setShader(shader);
  canvas->drawRect(Rect{0, 0, w, h}, paint);
}

void AstraPlayerChromeViewManager::drawPill(ChromeState& s,
                                            View<ICanvas> canvas) {
  if (!s.pillMode) return;
  float const k = s.size.width / kScreenW;
  float const h = kPillH * k;
  painter_.fillRRect(canvas, Rect{0, 0, s.pillW, h}, h / 2,
                     s.palette.get("panelBackground"));
  if (s.pillMode != 'h') return;
  Point const c{14 * k + kRing * k, h / 2};
  float const stroke = 2.5f * k;
  canvas->save();
  canvas->translate(c);
  canvas->drawCircle(Point{0, 0}, kRing * k - stroke / 2,
                     painter_.stroke(s.palette.get("seekTrack"), stroke));
  if (s.holdFill > 0) {
    canvas->drawPath(painter_.arc(kRing * k - stroke / 2, s.holdFill),
                     painter_.stroke(s.palette.get("accent"), stroke));
  }
  canvas->restore();
}

void AstraPlayerChromeViewManager::applyBands(ChromeState& s) {
  fadeBand(s, true, s.showTop);
  fadeBand(s, false, s.showBottom);
}

void AstraPlayerChromeViewManager::fadeBand(ChromeState& s, bool top,
                                            bool on) {
  float& t = top ? s.topT : s.bottomT;
  PlayerAnim& anim = top ? s.topAnim : s.bottomAnim;
  Ptr<IView> const view = top ? s.top.view() : s.bottom.view();
  float const to = on ? 1.0f : 0.0f;
  auto const apply = [this, &s, top, view](float v) {
    (top ? s.topT : s.bottomT) = v;
    view->setOpacity(v);
    show(view, v > 0.001f);
    if (top) {
      for (auto* slot : {&s.title, &s.subtitle, &s.status, &s.clock}) {
        slot->setOpacity(v);
      }
    }
  };
  if (!s.parked && s.size.width > 0 && std::fabs(t - to) > 0.001f) {
    anim.run(viewModule_, t, to, kBandFadeMs, false, apply);
  } else {
    anim.stop();
    apply(to);
  }
}

void AstraPlayerChromeViewManager::applyPill(ChromeState& s) {
  char const want = !s.holdKind.empty() ? 'h' : !s.notice.empty() ? 'n' : 0;
  if (want) {
    bool const newHold = want == 'h' && (s.pillMode != 'h' || s.holdKind != s.pillIcon);
    s.pillMode = want;
    s.pillLabel = want == 'h' ? s.holdLabel : s.notice;
    s.pillIcon = want == 'h' ? s.holdKind : std::string();
    if (newHold) startHoldFill(s);
    if (want == 'n') s.fillAnim.stop();
    layout(s);
    s.pill.invalidate();
    fadePill(s, true);
  } else {
    s.fillAnim.stop();
    fadePill(s, false);
  }
}

void AstraPlayerChromeViewManager::fadePill(ChromeState& s, bool on) {
  float const to = on ? 1.0f : 0.0f;
  auto const apply = [&s](float v) {
    s.pillT = v;
    s.pill.view()->setOpacity(v);
    s.pillText.setOpacity(v);
    show(s.pill.view(), v > 0.001f);
  };
  auto const done = [this, &s, on] {
    if (!on) {
      s.pillMode = 0;
      s.pillLabel.clear();
      s.pillIcon.clear();
      s.pillText.hide();
      s.pill.invalidate();
    }
  };
  if (!s.parked && std::fabs(s.pillT - to) > 0.001f) {
    s.pillAnim.run(viewModule_, s.pillT, to, kPillFadeMs, false, apply, done);
  } else {
    s.pillAnim.stop();
    apply(to);
    done();
  }
}

void AstraPlayerChromeViewManager::startHoldFill(ChromeState& s) {
  s.holdFill = 0;
  if (s.holdFillMs <= 0 || s.parked) {
    s.holdFill = s.holdFillMs <= 0 ? 1.0f : 0.0f;
    return;
  }
  s.fillAnim.run(viewModule_, 0, 1, static_cast<int>(s.holdFillMs), true,
                 [&s](float v) {
                   s.holdFill = v;
                   s.pill.invalidate();
                 });
}

void AstraPlayerChromeViewManager::refreshClock(ChromeState& s) {
  s.clockText = wallClock();
}

// The clock changes once a minute: one task, rescheduled for the next
// minute boundary, and none at all while the view is off screen.
void AstraPlayerChromeViewManager::scheduleClock(ChromeState& s) {
  if (s.clockTimer.pending() || s.parked) return;
  std::time_t const now = std::time(nullptr);
  int const untilNext = 60 - static_cast<int>(now % 60);
  IView* const key = s.root.get();
  s.clockTimer.start(graphicsModule_, untilNext * 1000 + 50, [this, key] {
    ChromeState* c = states_.find(key);
    if (!c || c->parked) return;
    refreshClock(*c);
    layoutTop(*c, c->size.width / kScreenW);
    scheduleClock(*c);
  });
}

void AstraPlayerChromeViewManager::onMounted(IView* key) {
  ChromeState* s = states_.find(key);
  if (!s || !s->parked) return;
  s->parked = false;
  states_.unpark(key);
  refreshClock(*s);
  layout(*s);
  scheduleClock(*s);
}

void AstraPlayerChromeViewManager::onUnmounted(IView* key) {
  ChromeState* s = states_.find(key);
  if (!s || s->parked) return;
  s->parked = true;
  s->topAnim.stop();
  s->bottomAnim.stop();
  s->pillAnim.stop();
  s->fillAnim.stop();
  s->clockTimer.cancel();
  // Jump to the settled look, so a remount shows no stale fade.
  s->topT = s->showTop ? 1.0f : 0.0f;
  s->bottomT = s->showBottom ? 1.0f : 0.0f;
  states_.park(key);
}

}  // namespace astrahome
