#include "AstraSeekBarViewManager.h"

#include <algorithm>
#include <cmath>
#include <cstdio>

#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IFrame.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/Fit.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IImageLoader.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IImageView3.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IView2.h>

namespace astrahome {

using namespace player;

namespace {

// dp: the frame is 136 tall; k is the screen's dp-to-pixel scale.
constexpr float kFrameH = 136.0f;
constexpr float kPad = 36.0f;
constexpr float kLabelW = 64.0f;
constexpr float kLabelGap = 8.0f;
constexpr float kBarBottom = 14.0f;     // track centre above the frame bottom
constexpr float kPeekBottom = 8.0f;
constexpr float kThumbMaxW = 128.0f;
constexpr float kThumbMaxH = 80.0f;
constexpr float kThumbBottom = 46.0f;   // tile bottom above the frame bottom
constexpr float kLabelRow = 42.0f;      // target label top above the bottom
constexpr int kFocusMs = 120;
constexpr int kLoadDebounceMs = 120;
constexpr std::size_t kMaxFailed = 8;
constexpr std::size_t kMaxParked = 2;

std::string clockText(float seconds) {
  int const whole = std::max(0, static_cast<int>(seconds));
  char out[24];
  if (whole >= 3600) {
    std::snprintf(out, sizeof(out), "%d:%02d:%02d", whole / 3600,
                  (whole % 3600) / 60, whole % 60);
  } else {
    std::snprintf(out, sizeof(out), "%d:%02d", whole / 60, whole % 60);
  }
  return out;
}

struct SeekImageListener
    : apmf::ApmfBase<SeekImageListener, IImageLoadListener> {
  SeekImageListener(AstraSeekBarViewManager* manager, IView* key,
                    std::string url, unsigned gen)
      : manager_(manager), key_(key), url_(std::move(url)), gen_(gen) {}

  void onStart(View<IImageLoadRequest>) {}
  void onProgress(View<IImageLoadRequest>, float) {}
  void onSuccess(View<IImageLoadRequest>, View<SeekImage> image) {
    manager_->onImageLoaded(key_, url_, gen_, image);
  }
  void onFailure(View<IImageLoadRequest>, ImageLoadError const&) {
    manager_->onImageFailed(key_, url_, gen_);
  }
  void onCanceled(View<IImageLoadRequest>) {}
  void onPrefetchComplete(View<IImageLoadRequest>) {}

  AstraSeekBarViewManager* manager_;
  IView* key_;
  std::string url_;
  unsigned gen_;
};

}  // namespace

struct AstraSeekBarViewManager::Geometry {
  float k{1};
  float w{0};
  float h{0};
  bool full{true};
  float x0{0};
  float x1{0};
  float cy{0};
  float trackH{0};
  float markerX{0};
  // The tile on show, if any, in the view's own pixels.
  bool hasThumb{false};
  float tx{0}, ty{0}, tw{0}, th{0}, scale{1};
};

AstraSeekBarViewManager::AstraSeekBarViewManager(
    View<IViewModule> viewModule, View<IGraphicsModule> graphicsModule)
    : viewModule_(viewModule),
      graphicsModule_(graphicsModule),
      painter_(graphicsModule),
      states_(kMaxParked) {}

void AstraSeekBarViewManager::updateContext(View<IContext> context) {
  context_ = context;
}

Ptr<IView> AstraSeekBarViewManager::makeView() {
  auto s = std::make_unique<SeekState>();
  SeekState* const raw = s.get();
  s->root = viewModule_->makeView();
  IView* const key = s->root.get();
  makeInert(viewModule_, {s->root});

  s->bar.create(viewModule_, painter_,
                [this, raw](View<ICanvas> c) { drawBar(*raw, c); });
  s->thumbBox = viewModule_->makeView();
  makeInert(viewModule_, {s->thumbBox});
  if (auto clip = s->thumbBox.TryQueryInterface<IView2>()) {
    clip->setContentClipping(true);
  }
  for (auto& slot : s->slots) {
    slot.view = viewModule_->makeImageView();
    slot.view->setFit(Fit::STRETCH);
    makeInert(viewModule_, {slot.view});
    show(slot.view, false);
    s->thumbBox->addChild(slot.view);
  }
  show(s->thumbBox, false);
  s->elapsed.create(viewModule_, painter_);
  s->remaining.create(viewModule_, painter_);
  s->target.create(viewModule_, painter_);
  s->step.create(viewModule_, painter_);

  s->root->addChild(s->bar.view());
  s->root->addChild(s->thumbBox);
  for (auto const& v : {s->elapsed.view(), s->remaining.view(),
                        s->target.view(), s->step.view()}) {
    s->root->addChild(v);
  }

  s->hook.attach(s->root, [this, key] { onMounted(key); },
                 [this, key] { onUnmounted(key); });
  auto root = s->root;
  states_.add(key, std::move(s));
  return root;
}

Ptr<IPropsRegistry> AstraSeekBarViewManager::registerProps(
    View<IPropsRegistryBuilder> builder) {
  for (auto const* name :
       {"chapterTicks", "targetLabel", "stepLabel", "thumbUrl", "palette"}) {
    builder->stringPropWithDefault(name, "");
  }
  builder->stringPropWithDefault("variant", "full");
  builder->boolPropWithDefault("focused", false);
  builder->boolPropWithDefault("releaseImages", false);
  builder->doublePropWithDefault("positionSec", 0);
  builder->doublePropWithDefault("durationSec", 0);
  builder->doublePropWithDefault("previewSec", -1);
  builder->doublePropWithDefault("bufferedSec", -1);
  for (auto const* name : {"thumbX", "thumbY", "thumbW", "thumbH",
                           "thumbSheetW", "thumbSheetH"}) {
    builder->doublePropWithDefault(name, 0);
  }
  return builder->build();
}

void AstraSeekBarViewManager::updateProps(View<IView> view,
                                          View<IJsObject> props) {
  SeekState* s = states_.find(view.get());
  if (!s) return;

  bool const oldFocused = s->focused;
  std::string paletteText;
  bool hasPalette = false;
  bool release = false;
  bool releaseSent = false;

  for (auto const& key : props->getAllKeys()) {
    bool const unset = props->isNull(key) || props->isUndefined(key);
    auto const str = [&](char const* fallback) {
      return unset ? std::string(fallback) : std::string(props->getString(key));
    };
    auto const num = [&](float fallback) {
      return unset ? fallback : static_cast<float>(props->getDouble(key));
    };
    if (key == "positionSec") {
      s->positionSec = num(0);
    } else if (key == "durationSec") {
      s->durationSec = num(0);
    } else if (key == "previewSec") {
      s->previewSec = num(-1);
    } else if (key == "bufferedSec") {
      s->bufferedSec = num(-1);
    } else if (key == "chapterTicks") {
      std::string const next = str("");
      if (next != s->chapterTicks) {
        s->chapterTicks = next;
        s->ticks.clear();
        for (auto const& part : splitOn(next, '|')) {
          char* end = nullptr;
          float const v = std::strtof(part.c_str(), &end);
          if (end != part.c_str() && v >= 0) s->ticks.push_back(v);
        }
      }
    } else if (key == "variant") {
      s->variant = str("full");
    } else if (key == "focused") {
      s->focused = !unset && props->getBool(key);
    } else if (key == "targetLabel") {
      s->targetLabel = str("");
    } else if (key == "stepLabel") {
      s->stepLabel = str("");
    } else if (key == "thumbUrl") {
      s->thumbUrl = str("");
    } else if (key == "thumbX") {
      s->thumbX = num(0);
    } else if (key == "thumbY") {
      s->thumbY = num(0);
    } else if (key == "thumbW") {
      s->thumbW = num(0);
    } else if (key == "thumbH") {
      s->thumbH = num(0);
    } else if (key == "thumbSheetW") {
      s->thumbSheetW = num(0);
    } else if (key == "thumbSheetH") {
      s->thumbSheetH = num(0);
    } else if (key == "releaseImages") {
      release = !unset && props->getBool(key);
      releaseSent = true;
    } else if (key == "palette") {
      paletteText = str("");
      hasPalette = true;
    }
  }
  if (hasPalette) s->palette.update(paletteText);
  else if (!s->paletteLoaded) s->palette.update("");
  s->paletteLoaded = true;

  if (releaseSent) {
    bool const was = s->released;
    s->released = release;
    if (release && !was) dropSheets(*s);
  }

  if (s->focused != oldFocused) setFocused(*s, s->focused);
  syncThumb(*s);
  layout(*s);
}

void AstraSeekBarViewManager::updateLayout(View<IView> view,
                                           View<ILayout> newLayout) {
  auto const size = newLayout->getContentFrame()->getSize();
  view->setSize(size);
  SeekState* s = states_.find(view.get());
  if (!s) return;
  s->size = size;
  layout(*s);
}

AstraSeekBarViewManager::Geometry AstraSeekBarViewManager::geometry(
    SeekState const& s) const {
  Geometry g;
  g.w = s.size.width;
  g.h = s.size.height;
  g.k = g.h > 0 ? g.h / kFrameH : 1.0f;
  g.full = s.variant != "peek";
  float const pad = kPad * g.k;
  float const lane = g.full ? (kLabelW + kLabelGap) * g.k : 0;
  g.x0 = pad + lane;
  g.x1 = std::max(g.x0 + 1, g.w - pad - lane);
  g.cy = g.h - (g.full ? kBarBottom : kPeekBottom) * g.k;
  g.trackH = (g.full ? (3.0f + 1.0f * s.focusT) : 2.0f) * g.k;
  float const at = s.previewSec >= 0 ? s.previewSec : s.positionSec;
  float const frac =
      s.durationSec > 0 ? clamp(at / s.durationSec, 0.0f, 1.0f) : 0.0f;
  g.markerX = g.x0 + frac * (g.x1 - g.x0);

  if (s.thumbW > 0 && s.thumbH > 0 && !s.thumbUrl.empty() && g.full) {
    g.scale = std::min(kThumbMaxW / s.thumbW, kThumbMaxH / s.thumbH) * g.k;
    g.tw = s.thumbW * g.scale;
    g.th = s.thumbH * g.scale;
    g.tx = clamp(g.markerX - g.tw / 2, pad, std::max(pad, g.w - pad - g.tw));
    g.ty = g.h - kThumbBottom * g.k - g.th;
    g.hasThumb = true;
  }
  return g;
}

void AstraSeekBarViewManager::layout(SeekState& s) {
  if (s.size.width <= 0 || s.size.height <= 0) return;
  Geometry const g = geometry(s);
  s.bar.place({0, 0}, s.size);
  layoutThumb(s, g);

  float const pad = kPad * g.k;
  TextSpec time;
  time.fontPx = 10 * g.k;
  time.color = s.palette.get("textPrimary");
  time.weight = Weight::Medium;
  if (g.full) {
    time.label = clockText(s.positionSec);
    time.align = Align::Left;
    Size const e = s.elapsed.place(painter_, time, pad, 0, kLabelW * g.k);
    s.elapsed.view()->setOffset({pad, g.cy - e.height / 2});
    time.label = s.durationSec > 0
                     ? "-" + clockText(s.durationSec - s.positionSec)
                     : std::string();
    time.align = Align::Right;
    float const rx = g.w - pad - kLabelW * g.k;
    Size const r = s.remaining.place(painter_, time, rx, 0, kLabelW * g.k);
    s.remaining.view()->setOffset({rx, g.cy - r.height / 2});
  } else {
    s.elapsed.hide();
    s.remaining.hide();
  }

  // The target and the step sit above the marker, centred on it.
  float const rowY = g.h - kLabelRow * g.k;
  TextSpec target;
  target.label = s.targetLabel;
  target.fontPx = 12 * g.k;
  target.color = s.palette.get("seekPreview");
  target.weight = Weight::Bold;
  float const room = 200 * g.k;
  Size const t = s.target.place(painter_, target, 0, rowY, room);
  float const tx = clamp(g.markerX - t.width / 2, pad,
                         std::max(pad, g.w - pad - t.width - 80 * g.k));
  s.target.place(painter_, target, tx, rowY, t.width + 2);
  TextSpec step;
  step.label = s.stepLabel;
  step.fontPx = 10 * g.k;
  step.color = s.palette.get("textSecondary");
  Size const st = s.step.place(painter_, step, 0, rowY, room);
  if (st.width > 0) {
    float const sx = tx + t.width + 8 * g.k;
    s.step.place(painter_, step, sx, rowY + (t.height - st.height) / 2,
                 st.width + 2);
  }
  s.bar.invalidate();
}

void AstraSeekBarViewManager::layoutThumb(SeekState& s, Geometry const& g) {
  ThumbSlot* current = nullptr;
  for (auto& slot : s.slots) {
    if (slot.loaded && slot.url == s.thumbUrl) current = &slot;
  }
  for (auto& slot : s.slots) show(slot.view, false);
  if (!g.hasThumb || !current) {
    show(s.thumbBox, false);
    return;
  }
  // The tile is a window onto the whole sheet, drawn stretched and clipped.
  float const sw = (current->sheetW > 0 ? current->sheetW : s.thumbSheetW);
  float const sh = (current->sheetH > 0 ? current->sheetH : s.thumbSheetH);
  if (sw <= 0 || sh <= 0) {
    show(s.thumbBox, false);
    return;
  }
  s.thumbBox->setOffset({g.tx, g.ty});
  s.thumbBox->setSize({g.tw, g.th});
  current->view->setOffset({-s.thumbX * g.scale, -s.thumbY * g.scale});
  current->view->setSize({sw * g.scale, sh * g.scale});
  show(current->view, true);
  show(s.thumbBox, true);
}

void AstraSeekBarViewManager::drawBar(SeekState& s, View<ICanvas> canvas) {
  if (s.size.width <= 0) return;
  Geometry const g = geometry(s);
  float const half = g.trackH / 2;
  float const top = g.cy - half;
  float const bottom = g.cy + half;
  auto const xAt = [&](float sec) {
    return g.x0 + (s.durationSec > 0
                       ? clamp(sec / s.durationSec, 0.0f, 1.0f)
                       : 0.0f) * (g.x1 - g.x0);
  };
  auto const segment = [&](float a, float b, Color color) {
    if (b - a < 0.5f) return;
    painter_.fillRRect(canvas, Rect{a, top, b, bottom}, half, color);
  };

  Color const track = s.palette.get("seekTrack");
  segment(g.x0, g.x1, track);
  if (s.bufferedSec > 0) {
    segment(g.x0, xAt(s.bufferedSec), withAlpha(track, 1.7f));
  }
  float const played = xAt(s.positionSec);
  segment(g.x0, played, s.palette.get("seekPlayed"));
  if (s.previewSec >= 0) {
    float const p = xAt(s.previewSec);
    segment(std::min(played, p), std::max(played, p),
            s.palette.get("seekPreview"));
  }
  Color const tick = s.palette.get("chapterTick");
  float const tickW = 2 * g.k;
  for (float const sec : s.ticks) {
    if (s.durationSec <= 0 || sec <= 0 || sec >= s.durationSec) continue;
    float const x = xAt(sec);
    canvas->drawRect(Rect{x - tickW / 2, top - 1.5f * g.k, x + tickW / 2,
                          bottom + 1.5f * g.k},
                     painter_.fill(tick));
  }

  bool const previewing = s.previewSec >= 0;
  if (g.full || previewing) {
    float const r = g.full ? (5.0f + 2.0f * s.focusT) * g.k : 3.5f * g.k;
    Color const marker =
        previewing ? s.palette.get("seekPreview") : s.palette.get("seekPlayed");
    painter_.fillCircle(canvas, Point{g.markerX, g.cy}, r, marker);
    if (s.focusT > 0.01f && g.full) {
      float const ring = s.palette.number("focusRingWidth", 1.5f) * g.k;
      Color const rc = withAlpha(s.palette.get("focusRing"), s.focusT);
      canvas->drawCircle(Point{g.markerX, g.cy}, r + ring / 2,
                         painter_.stroke(rc, ring, false));
    }
  }

  // The placeholder tile, until the sheet is in.
  if (g.hasThumb) {
    bool ready = false;
    for (auto const& slot : s.slots) {
      if (slot.loaded && slot.url == s.thumbUrl) ready = true;
    }
    if (!ready) {
      painter_.fillRRect(canvas, Rect{g.tx, g.ty, g.tx + g.tw, g.ty + g.th},
                         4 * g.k, s.palette.get("thumbPlaceholder"));
    }
  }
}

void AstraSeekBarViewManager::setFocused(SeekState& s, bool focused) {
  float const to = focused ? 1.0f : 0.0f;
  if (s.parked || s.size.width <= 0) {
    s.focusAnim.stop();
    s.focusT = to;
    return;
  }
  s.focusAnim.run(viewModule_, s.focusT, to, kFocusMs, false, [&s](float v) {
    s.focusT = v;
    s.bar.invalidate();
  });
}

// Works out which sheet is wanted and starts its debounce if it is not held.
void AstraSeekBarViewManager::syncThumb(SeekState& s) {
  if (s.thumbUrl.empty() || s.thumbW <= 0 || s.released || s.parked) {
    s.loadTimer.cancel();
    s.wantedUrl.clear();
    return;
  }
  for (auto& slot : s.slots) {
    if (slot.url == s.thumbUrl) {
      slot.used = ++s.tick;
      if (s.thumbSheetW > 0) slot.sheetW = s.thumbSheetW;
      if (s.thumbSheetH > 0) slot.sheetH = s.thumbSheetH;
      s.loadTimer.cancel();
      s.wantedUrl.clear();
      return;
    }
  }
  if (std::find(s.failed.begin(), s.failed.end(), s.thumbUrl) !=
      s.failed.end()) {
    return;
  }
  if (s.wantedUrl == s.thumbUrl && s.loadTimer.pending()) return;
  s.wantedUrl = s.thumbUrl;
  IView* const key = s.root.get();
  s.loadTimer.start(graphicsModule_, kLoadDebounceMs, [this, key] {
    SeekState* c = states_.find(key);
    if (c) loadSheet(*c);
  });
}

void AstraSeekBarViewManager::loadSheet(SeekState& s) {
  if (s.wantedUrl.empty() || s.wantedUrl != s.thumbUrl || s.released ||
      s.parked) {
    return;
  }
  for (auto const& slot : s.slots) {
    if (slot.url == s.wantedUrl) return;
  }
  // A free slot, else the one used longest ago.
  ThumbSlot* pick = &s.slots[0];
  for (auto& slot : s.slots) {
    if (slot.url.empty()) {
      pick = &slot;
      break;
    }
    if (slot.used < pick->used) pick = &slot;
  }
  // Dead first: the evicted sheet's answer, a failure from its cancel
  // included, matches no load and marks nothing failed.
  pick->gen = 0;
  if (pick->request) pick->request->tryCancel();
  pick->request = nullptr;
  if (auto clearable = pick->view.TryQueryInterface<IImageView3>()) {
    clearable->clearImage();
  }
  show(pick->view, false);
  pick->loaded = false;
  pick->url = s.wantedUrl;
  pick->sheetW = s.thumbSheetW;
  pick->sheetH = s.thumbSheetH;
  pick->used = ++s.tick;
  pick->gen = ++loadGen_;
  unsigned const gen = pick->gen;
  std::string const url = pick->url;
  pick->listener =
      Ptr<SeekImageListener>::Make(this, s.root.get(), url, gen);
  auto request =
      viewModule_->makeImageLoader()->load(url, pick->listener, nullptr);
  // An answer that came back at once has already settled the slot.
  if (pick->gen == gen && pick->url == url && !pick->loaded) {
    pick->request = request;
  }
}

void AstraSeekBarViewManager::dropSheets(SeekState& s) {
  s.loadTimer.cancel();
  s.wantedUrl.clear();
  for (auto& slot : s.slots) {
    // Dead first: an answer that comes back during the cancel, failure
    // included, matches no load and marks nothing failed.
    slot.gen = 0;
    if (slot.request) slot.request->tryCancel();
    slot.request = nullptr;
    slot.listener = nullptr;
    if (auto clearable = slot.view.TryQueryInterface<IImageView3>()) {
      clearable->clearImage();
    }
    show(slot.view, false);
    slot.url.clear();
    slot.loaded = false;
  }
  show(s.thumbBox, false);
}

void AstraSeekBarViewManager::onImageLoaded(IView* key, std::string const& url,
                                            unsigned gen,
                                            View<SeekImage> image) {
  SeekState* s = states_.find(key);
  if (!s || s->parked || s->released) return;
  for (auto& slot : s->slots) {
    if (slot.gen == gen && slot.url == url && !slot.loaded) {
      slot.view->setImage(image);
      slot.loaded = true;
      slot.request = nullptr;
      layout(*s);
      return;
    }
  }
}

void AstraSeekBarViewManager::onImageFailed(IView* key,
                                            std::string const& url,
                                            unsigned gen) {
  SeekState* s = states_.find(key);
  if (!s) return;
  // A load since dropped (cancelled when the bar was released or parked, or
  // its slot taken by another sheet) is not a failure.
  bool live = false;
  for (auto& slot : s->slots) {
    if (slot.gen != gen || slot.url != url) continue;
    slot.gen = 0;
    slot.url.clear();
    slot.loaded = false;
    slot.request = nullptr;
    live = true;
  }
  if (!live) return;
  // Remembered, so a failing sheet is not asked for again on every update.
  if (std::find(s->failed.begin(), s->failed.end(), url) != s->failed.end()) {
    return;
  }
  if (s->failed.size() >= kMaxFailed) s->failed.erase(s->failed.begin());
  s->failed.push_back(url);
}

void AstraSeekBarViewManager::onMounted(IView* key) {
  SeekState* s = states_.find(key);
  if (!s || !s->parked) return;
  s->parked = false;
  states_.unpark(key);
  syncThumb(*s);
  layout(*s);
}

void AstraSeekBarViewManager::onUnmounted(IView* key) {
  SeekState* s = states_.find(key);
  if (!s || s->parked) return;
  s->parked = true;
  s->focusAnim.stop();
  s->focusT = s->focused ? 1.0f : 0.0f;
  dropSheets(*s);
  states_.park(key);
}

}  // namespace astrahome
