#include "AstraPlayerPromptViewManager.h"

#include <algorithm>
#include <cmath>

#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IFrame.h>

namespace astrahome {

using namespace player;

namespace {

// dp on a 960-wide screen.
constexpr float kScreenW = 960.0f;
constexpr float kCornerRight = 36.0f;   // Up next and credits: from the edge
constexpr float kCornerBottom = 60.0f;  // the card's bottom above the frame
constexpr float kCardPadX = 16.0f;
constexpr float kCardPadY = 14.0f;
constexpr float kCardRadius = 8.0f;
constexpr float kTitleGap = 3.0f;     // title to subtitle
constexpr float kBodyGap = 5.0f;      // above the first paragraph
constexpr float kParagraphGap = 4.0f;
constexpr float kLineGap = 10.0f;     // above the drain line
constexpr float kLineH = 3.0f;
constexpr float kButtonsGap = 12.0f;  // above the button row
constexpr float kButtonH = 28.0f;
constexpr float kButtonRadius = 5.0f;
constexpr float kButtonSpace = 8.0f;  // between buttons
constexpr float kButtonMaxW = 150.0f;
constexpr float kPillH = 40.0f;
constexpr float kPillPad = 6.0f;
constexpr float kPillButtonSpace = 6.0f;
constexpr float kPillButtonPadX = 14.0f;
constexpr float kPillButtonMinW = 64.0f;
constexpr float kTitleFont = 13.0f;
constexpr float kCentredTitleFont = 14.0f;
constexpr float kSubtitleFont = 11.0f;
constexpr float kBodyFont = 10.0f;
constexpr float kButtonFont = 10.0f;
constexpr int kFadeMs = 160;
constexpr std::size_t kMaxParked = 2;

constexpr char kUs = '\x1f';
constexpr char kRs = '\x1e';

std::string unescape(std::string const& in) {
  std::string out;
  out.reserve(in.size());
  for (std::size_t i = 0; i < in.size(); ++i) {
    if (in[i] != '\\' || i + 1 >= in.size()) {
      out += in[i];
      continue;
    }
    char const next = in[++i];
    out += next == 'u' ? kUs : next == 'r' ? kRs : next;
  }
  return out;
}

std::vector<std::string> fields(std::string const& joined, bool keepEmpty) {
  std::vector<std::string> out;
  for (auto const& raw : splitOn(joined, kUs)) {
    std::string const text = unescape(raw);
    if (keepEmpty || !text.empty()) out.push_back(text);
  }
  return out;
}

bool knownKind(std::string const& kind) {
  for (auto const* k : {"credits", "upNext", "exitConfirm", "connectionLost",
                        "startupError", "sleeping", "handoff"}) {
    if (kind == k) return true;
  }
  return false;
}

}  // namespace

bool parsePrompt(std::string const& text, PromptData& out) {
  if (text.empty()) return false;
  std::vector<std::string> sections;
  std::size_t start = 0;
  while (true) {
    std::size_t const at = text.find(kRs, start);
    if (at == std::string::npos) {
      sections.push_back(text.substr(start));
      break;
    }
    sections.push_back(text.substr(start, at - start));
    start = at + 1;
  }
  auto const head = fields(sections[0], true);
  if (head.empty() || !knownKind(head[0])) return false;
  PromptData data;
  data.kind = head[0];
  if (head.size() > 1) data.title = head[1];
  if (head.size() > 2) data.subtitle = head[2];
  if (sections.size() > 1) data.body = fields(sections[1], false);
  if (sections.size() > 2) data.buttons = fields(sections[2], true);
  if (data.body.size() > PromptState::kMaxBody) {
    data.body.resize(PromptState::kMaxBody);
  }
  if (data.buttons.size() > PromptState::kMaxButtons) {
    data.buttons.resize(PromptState::kMaxButtons);
  }
  out = std::move(data);
  return true;
}

AstraPlayerPromptViewManager::AstraPlayerPromptViewManager(
    View<IViewModule> viewModule, View<IGraphicsModule> graphicsModule)
    : viewModule_(viewModule),
      graphicsModule_(graphicsModule),
      painter_(graphicsModule),
      states_(kMaxParked) {}

void AstraPlayerPromptViewManager::updateContext(View<IContext> context) {
  context_ = context;
}

Ptr<IView> AstraPlayerPromptViewManager::makeView() {
  auto s = std::make_unique<PromptState>();
  PromptState* const raw = s.get();
  s->root = viewModule_->makeView();
  IView* const key = s->root.get();
  s->backdrop = viewModule_->makeView();
  s->card = viewModule_->makeView();
  s->track = viewModule_->makeView();
  s->drainFill = viewModule_->makeView();
  makeInert(viewModule_,
            {s->root, s->backdrop, s->card, s->track, s->drainFill});

  s->buttonLayer.create(viewModule_, painter_, [this, raw](View<ICanvas> c) {
    drawButtons(*raw, c);
  });
  s->title.create(viewModule_, painter_);
  s->subtitle.create(viewModule_, painter_);
  for (auto& slot : s->body) slot.create(viewModule_, painter_);
  for (auto& slot : s->label) slot.create(viewModule_, painter_);

  s->root->addChild(s->backdrop);
  s->root->addChild(s->card);
  s->root->addChild(s->track);
  s->root->addChild(s->drainFill);
  s->root->addChild(s->buttonLayer.view());
  s->root->addChild(s->title.view());
  s->root->addChild(s->subtitle.view());
  for (auto& slot : s->body) s->root->addChild(slot.view());
  for (auto& slot : s->label) s->root->addChild(slot.view());
  for (auto const& v : {s->backdrop, s->card, s->track, s->drainFill,
                        s->buttonLayer.view()}) {
    show(v, false);
  }

  s->hook.attach(s->root, [this, key] { onMounted(key); },
                 [this, key] { onUnmounted(key); });
  auto root = s->root;
  states_.add(key, std::move(s));
  return root;
}

Ptr<IPropsRegistry> AstraPlayerPromptViewManager::registerProps(
    View<IPropsRegistryBuilder> builder) {
  builder->stringPropWithDefault("model", "");
  builder->stringPropWithDefault("palette", "");
  builder->doublePropWithDefault("focusIndex", -1);
  builder->doublePropWithDefault("progressMs", 0);
  return builder->build();
}

void AstraPlayerPromptViewManager::updateProps(View<IView> view,
                                               View<IJsObject> props) {
  PromptState* s = states_.find(view.get());
  if (!s) return;

  std::string paletteText;
  bool hasPalette = false;
  bool modelChanged = false;
  bool focusChanged = false;
  bool progressChanged = false;
  std::string model = s->modelText;
  int focus = s->focusIndex;
  float progress = s->progressMs;

  for (auto const& key : props->getAllKeys()) {
    bool const unset = props->isNull(key) || props->isUndefined(key);
    if (key == "model") {
      model = unset ? std::string() : std::string(props->getString(key));
    } else if (key == "palette") {
      paletteText = unset ? std::string() : std::string(props->getString(key));
      hasPalette = true;
    } else if (key == "focusIndex") {
      focus = unset ? -1 : static_cast<int>(std::lround(props->getDouble(key)));
    } else if (key == "progressMs") {
      progress = unset ? 0.0f : static_cast<float>(props->getDouble(key));
    }
  }
  bool paletteChanged = false;
  if (hasPalette) paletteChanged = s->palette.update(paletteText);
  else if (!s->paletteLoaded) paletteChanged = s->palette.update("");
  s->paletteLoaded = true;

  bool const first = !s->settled;
  s->settled = true;
  modelChanged = first || model != s->modelText;
  focusChanged = focus != s->focusIndex;
  progressChanged = progress != s->progressMs;
  s->modelText = model;
  s->focusIndex = focus;
  s->progressMs = progress;

  bool newPrompt = false;
  if (modelChanged) {
    PromptData next;
    if (parsePrompt(model, next)) {
      newPrompt = !s->active || next.kind != s->data.kind;
      s->data = std::move(next);
      s->active = true;
    } else {
      s->active = false;
    }
  }

  if (s->active && (modelChanged || paletteChanged || focusChanged)) {
    layout(*s);
    s->buttonLayer.invalidate();
  } else if (paletteChanged) {
    layout(*s);
  }
  if (modelChanged) fade(*s, s->active);

  // The Up next line. A new value drains from where the line is now when it
  // is a continuation (a shorter time on the same prompt), else from full.
  bool const wantsDrain =
      s->active && s->data.kind == "upNext" && s->progressMs > 0;
  if (!wantsDrain) {
    stopDrain(*s);
    // A card that is fading out keeps its line where it was.
    if (s->active) {
      s->drain = 1;
      if (modelChanged || progressChanged) layout(*s);
    }
  } else if (newPrompt || progressChanged) {
    bool const continues = !newPrompt && s->drainAnim.running() &&
                           s->progressMs < s->drainMs;
    if (!continues) s->drain = 1;
    startDrain(*s, s->progressMs);
    layout(*s);
  }
}

void AstraPlayerPromptViewManager::updateLayout(View<IView> view,
                                                View<ILayout> newLayout) {
  auto const size = newLayout->getContentFrame()->getSize();
  view->setSize(size);
  PromptState* s = states_.find(view.get());
  if (!s) return;
  s->size = size;
  layout(*s);
  s->buttonLayer.invalidate();
}

void AstraPlayerPromptViewManager::layout(PromptState& s) {
  bool const has = !s.data.kind.empty();
  s.slots.clear();
  if (!has || s.size.width <= 0 || s.size.height <= 0) {
    for (auto const& v : {s.backdrop, s.card, s.track, s.drainFill,
                          s.buttonLayer.view()}) {
      show(v, false);
    }
    s.title.hide();
    s.subtitle.hide();
    for (auto& slot : s.body) slot.hide();
    for (auto& slot : s.label) slot.hide();
    return;
  }

  PromptData const& d = s.data;
  float const k = s.size.width / kScreenW;
  float const W = s.size.width;
  float const H = s.size.height;
  bool const pill = d.kind == "credits";
  bool const upNext = d.kind == "upNext";
  bool const centred = !pill && !upNext;
  std::size_t const n = std::min(d.buttons.size(), PromptState::kMaxButtons);

  Color const primary = s.palette.get("textPrimary");
  Color const bodyColor = s.palette.get("textBody");
  Color const secondary = s.palette.get("textSecondary");

  // The dimmed page behind a centred card. Credits and Up next sit over the
  // picture with nothing behind them.
  if (centred) {
    bool const heavy = d.kind == "connectionLost" ||
                       d.kind == "startupError" || d.kind == "handoff";
    s.backdrop->setOffset({0, 0});
    s.backdrop->setSize({W, H});
    s.backdrop->setBackgroundColor(
        s.palette.get(heavy ? "scrimBackdrop" : "scrimDim"));
  }

  TextSpec labelSpec;
  labelSpec.fontPx = kButtonFont * k;
  labelSpec.color = primary;
  labelSpec.weight = Weight::Bold;
  labelSpec.align = Align::Center;

  // --- The credits pill: buttons only, in a rounded bar.
  if (pill) {
    float widths[PromptState::kMaxButtons] = {0, 0, 0};
    float total = kPillPad * 2 * k;
    for (std::size_t i = 0; i < n; ++i) {
      TextSpec measure = labelSpec;
      measure.label = d.buttons[i];
      measure.align = Align::Left;
      float const text =
          measureText(painter_.text(measure, 400 * k)).width;
      widths[i] = std::max(kPillButtonMinW * k, text + kPillButtonPadX * 2 * k);
      total += widths[i] + (i > 0 ? kPillButtonSpace * k : 0);
    }
    float const h = kPillH * k;
    float const x = W - kCornerRight * k - total;
    float const y = H - kCornerBottom * k - h;
    s.card->setOffset({x, y});
    s.card->setSize({total, h});
    s.card->setBorderRadius(radius(h / 2));
    s.card->setBackgroundColor(s.palette.get("panelBackground"));
    s.buttonLayer.place({x, y}, {total, h});
    float bx = kPillPad * k;
    float const bh = kButtonH * k;
    for (std::size_t i = 0; i < n; ++i) {
      s.slots.push_back({bx, (h - bh) / 2, widths[i], bh, bh / 2});
      bx += widths[i] + kPillButtonSpace * k;
    }
    for (std::size_t i = 0; i < PromptState::kMaxButtons; ++i) {
      if (i >= n) {
        s.label[i].hide();
        continue;
      }
      TextSpec spec = labelSpec;
      spec.label = d.buttons[i];
      Size const t = s.label[i].place(painter_, spec, 0, 0, widths[i]);
      auto const& b = s.slots[i];
      s.label[i].place(painter_, spec, x + b.x, y + b.y + (b.h - t.height) / 2,
                       widths[i]);
    }
    s.title.hide();
    s.subtitle.hide();
    for (auto& slot : s.body) slot.hide();
    show(s.backdrop, false);
    show(s.card, true);
    show(s.buttonLayer.view(), true);
    show(s.track, false);
    show(s.drainFill, false);
    applyOpacity(s);
    return;
  }

  // --- Cards.
  float cardW = (upNext ? 300 : d.kind == "exitConfirm" ? 250
                 : (d.kind == "connectionLost" || d.kind == "startupError")
                     ? 360
                     : 300) * k;
  float const padX = kCardPadX * k;
  float const inner = cardW - padX * 2;
  Align const align = centred ? Align::Center : Align::Left;

  TextSpec titleSpec;
  titleSpec.label = d.title;
  titleSpec.fontPx = (centred ? kCentredTitleFont : kTitleFont) * k;
  titleSpec.color = upNext ? s.palette.get("headingAccent") : primary;
  titleSpec.weight = Weight::Bold;
  titleSpec.maxLines = 2;
  titleSpec.align = align;
  Size const tSize = s.title.place(painter_, titleSpec, 0, 0, inner);

  TextSpec subSpec;
  subSpec.label = d.subtitle;
  subSpec.fontPx = kSubtitleFont * k;
  subSpec.color = primary;
  subSpec.weight = Weight::Medium;
  subSpec.align = align;
  Size const sSize = s.subtitle.place(painter_, subSpec, 0, 0, inner);

  Size bSize[PromptState::kMaxBody];
  for (std::size_t i = 0; i < PromptState::kMaxBody; ++i) {
    if (i >= d.body.size()) {
      s.body[i].hide();
      continue;
    }
    TextSpec spec;
    spec.label = d.body[i];
    spec.fontPx = kBodyFont * k;
    // The first paragraph is the message; later ones are detail under it.
    spec.color = (i == 0 && !upNext) ? bodyColor : secondary;
    spec.maxLines = 4;
    spec.align = align;
    spec.lineHeight = 1.25f;
    bSize[i] = s.body[i].place(painter_, spec, 0, 0, inner);
  }

  bool const hasLine = upNext && s.progressMs > 0;
  float h = kCardPadY * k + (tSize.height > 0 ? tSize.height : 0);
  if (sSize.height > 0) h += (tSize.height > 0 ? kTitleGap * k : 0) + sSize.height;
  bool firstBody = true;
  for (std::size_t i = 0; i < d.body.size(); ++i) {
    h += (firstBody ? kBodyGap : kParagraphGap) * k + bSize[i].height;
    firstBody = false;
  }
  if (hasLine) h += kLineGap * k + kLineH * k;
  if (n > 0) h += kButtonsGap * k + kButtonH * k;
  h += kCardPadY * k;

  float const x = upNext ? W - kCornerRight * k - cardW : (W - cardW) / 2;
  float const y = upNext ? H - kCornerBottom * k - h : (H - h) / 2;
  s.card->setOffset({x, y});
  s.card->setSize({cardW, h});
  s.card->setBorderRadius(radius(kCardRadius * k));
  s.card->setBackgroundColor(s.palette.get("panelBackground"));

  float cy = y + kCardPadY * k;
  float const tx = x + padX;
  if (tSize.height > 0) {
    s.title.place(painter_, titleSpec, tx, cy, inner);
    cy += tSize.height;
  }
  if (sSize.height > 0) {
    if (tSize.height > 0) cy += kTitleGap * k;
    s.subtitle.place(painter_, subSpec, tx, cy, inner);
    cy += sSize.height;
  }
  for (std::size_t i = 0; i < d.body.size(); ++i) {
    cy += (i == 0 ? kBodyGap : kParagraphGap) * k;
    TextSpec spec;
    spec.label = d.body[i];
    spec.fontPx = kBodyFont * k;
    spec.color = (i == 0 && !upNext) ? bodyColor : secondary;
    spec.maxLines = 4;
    spec.align = align;
    spec.lineHeight = 1.25f;
    s.body[i].place(painter_, spec, tx, cy, inner);
    cy += bSize[i].height;
  }

  if (hasLine) {
    cy += kLineGap * k;
    float const lh = kLineH * k;
    s.trackW = inner;
    s.track->setOffset({tx, cy});
    s.track->setSize({inner, lh});
    s.track->setBorderRadius(radius(lh / 2));
    s.track->setBackgroundColor(s.palette.get("seekTrack"));
    s.drainFill->setOffset({tx, cy});
    s.drainFill->setSize({inner * s.drain, lh});
    s.drainFill->setBorderRadius(radius(lh / 2));
    s.drainFill->setBackgroundColor(s.palette.get("accent"));
    cy += lh;
  }
  show(s.track, hasLine);
  show(s.drainFill, hasLine);

  if (n > 0) {
    cy += kButtonsGap * k;
    float const gap = kButtonSpace * k;
    float const bw = std::min(kButtonMaxW * k, (inner - gap * (n - 1)) / n);
    float const bh = kButtonH * k;
    float const rowW = bw * n + gap * (n - 1);
    float const rx = (cardW - rowW) / 2;
    s.buttonLayer.place({x, cy}, {cardW, bh});
    for (std::size_t i = 0; i < n; ++i) {
      s.slots.push_back({rx + i * (bw + gap), 0, bw, bh, kButtonRadius * k});
    }
    for (std::size_t i = 0; i < PromptState::kMaxButtons; ++i) {
      if (i >= n) {
        s.label[i].hide();
        continue;
      }
      TextSpec spec = labelSpec;
      spec.label = d.buttons[i];
      Size const t = s.label[i].place(painter_, spec, 0, 0, bw);
      s.label[i].place(painter_, spec, x + s.slots[i].x,
                       cy + (bh - t.height) / 2, bw);
    }
  } else {
    for (auto& slot : s.label) slot.hide();
  }

  show(s.backdrop, centred);
  show(s.card, true);
  show(s.buttonLayer.view(), n > 0);
  applyOpacity(s);
}

void AstraPlayerPromptViewManager::drawButtons(PromptState& s,
                                               View<ICanvas> canvas) {
  float const k = s.size.width / kScreenW;
  for (std::size_t i = 0; i < s.slots.size(); ++i) {
    auto const& b = s.slots[i];
    Rect const box{b.x, b.y, b.x + b.w, b.y + b.h};
    if (static_cast<int>(i) == s.focusIndex) {
      painter_.focusBox(canvas, box, b.r, k, s.palette);
    } else {
      painter_.fillRRect(canvas, box, b.r, s.palette.get("rowSurface"));
    }
  }
}

void AstraPlayerPromptViewManager::applyOpacity(PromptState& s) {
  float const t = s.fadeT;
  for (auto const& v : {s.backdrop, s.card, s.track, s.drainFill,
                        s.buttonLayer.view()}) {
    v->setOpacity(t);
  }
  s.title.setOpacity(t);
  s.subtitle.setOpacity(t);
  for (auto& slot : s.body) slot.setOpacity(t);
  for (auto& slot : s.label) slot.setOpacity(t);
}

void AstraPlayerPromptViewManager::fade(PromptState& s, bool on) {
  float const to = on ? 1.0f : 0.0f;
  auto const apply = [this, &s](float v) {
    s.fadeT = v;
    applyOpacity(s);
  };
  auto const done = [this, &s, on] {
    if (!on) {
      s.data = PromptData{};
      stopDrain(s);
      layout(s);
    }
  };
  if (!s.parked && s.size.width > 0 && std::fabs(s.fadeT - to) > 0.001f) {
    s.fadeAnim.run(viewModule_, s.fadeT, to, kFadeMs, false, apply, done);
  } else {
    s.fadeAnim.stop();
    apply(to);
    done();
  }
}

void AstraPlayerPromptViewManager::setDrain(PromptState& s, float fraction) {
  s.drain = fraction;
  if (s.size.width <= 0 || s.trackW <= 0) return;
  float const lh = kLineH * s.size.width / kScreenW;
  s.drainFill->setSize({s.trackW * fraction, lh});
}

void AstraPlayerPromptViewManager::startDrain(PromptState& s, float ms) {
  s.drainMs = ms;
  if (s.parked || s.drain <= 0.0005f) {
    s.drainAnim.stop();
    return;
  }
  s.drainAnim.run(viewModule_, s.drain, 0.0f,
                  std::max(1, static_cast<int>(ms)), true,
                  [this, &s](float v) { setDrain(s, v); });
}

void AstraPlayerPromptViewManager::stopDrain(PromptState& s) {
  s.drainAnim.stop();
  s.drainMs = 0;
}

void AstraPlayerPromptViewManager::onMounted(IView* key) {
  PromptState* s = states_.find(key);
  if (!s || !s->parked) return;
  s->parked = false;
  states_.unpark(key);
  applyOpacity(*s);
  layout(*s);
  if (s->active && s->data.kind == "upNext" && s->progressMs > 0) {
    startDrain(*s, s->progressMs);
  }
}

void AstraPlayerPromptViewManager::onUnmounted(IView* key) {
  PromptState* s = states_.find(key);
  if (!s || s->parked) return;
  s->parked = true;
  s->fadeAnim.stop();
  s->drainAnim.stop();
  // Jump to the settled look, so a remount shows no stale fade.
  s->fadeT = s->active ? 1.0f : 0.0f;
  if (!s->active) s->data = PromptData{};
  states_.park(key);
}

}  // namespace astrahome
