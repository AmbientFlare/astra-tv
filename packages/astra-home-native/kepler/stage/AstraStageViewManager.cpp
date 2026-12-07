#include "AstraStageViewManager.h"

#include <algorithm>

#include <apmf/array.h>
#include <apmf/iface/com/amazon/apmf/MonotonicDuration.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/FontSlant.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/FontWeight.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/FontWidth.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/IAttributedText.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/IDrawableLayerDelegate.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/IFontStyle.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/IGraphicsModule2.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/IImageFilter.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/ILayer.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/ILineMetric.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/IPaint.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/IParagraphStyleBuilder.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/IShader.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/ISpan.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/ITextLayout2.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/ITextLayoutBuilder.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/ITextStyleBuilder.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/Point.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/Rect.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/TextAlignment.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/TileMode.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IEventEmitter.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IFrame.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/AnimationValueType.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/BorderRadius.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/Fit.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IAnimationValue.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IAnimationValueBuilder.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IAnimatorBuilder.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IFocusManager.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IFocusState.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IImage.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IImageLoader.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IImageView3.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IInterpolatorModule.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IView2.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IView9.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IViewDelegate.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/ImageAlignment.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/ImageLoadError.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/ViewVisibility.h>
#include <apmf/log.h>

APMF_DEFINE_LOGGER(AstraStageLogger, "com.astra.tv.homenative.AstraStage");

namespace astrahome {

using namespace apmf::log_levels;
using MonotonicDuration = apmf::iface::com::amazon::apmf::MonotonicDuration;

namespace {

// Sizes in dp; multiplied by the stage's dp-to-pixel scale when drawn.
constexpr float kPadX = 24.0f;      // matches the screen's safe zone
constexpr float kPadBottom = 14.0f;
constexpr float kBlockShare = 0.55f;  // the metadata block's share of width
constexpr float kLogoMaxH = 36.0f;
constexpr float kTitleFont = 15.0f;
constexpr float kSubtitleFont = 9.0f;
constexpr float kMetaFont = 8.5f;
constexpr float kSynopsisFont = 8.5f;
constexpr float kSynopsisLine = 12.0f;
constexpr float kGap = 4.0f;
constexpr float kPillFont = 7.0f;
constexpr float kPillPadX = 3.0f;
constexpr float kPillPadY = 1.5f;
constexpr float kPillGap = 3.0f;
constexpr float kPillRadius = 2.0f;
constexpr std::size_t kMaxPills = 8;
constexpr float kStripFont = 11.0f;
constexpr float kCompactFont = 11.0f;
constexpr float kClockFont = 10.0f;
constexpr float kNoticeTop = 8.0f;
constexpr float kNoticeMaxH = 60.0f;
constexpr float kNoticePad = 8.0f;
constexpr float kNoticeImage = 44.0f;
constexpr float kNoticeRadius = 6.0f;
constexpr float kNoticeTitleFont = 10.0f;
constexpr float kNoticeBodyFont = 8.5f;
constexpr int kFadeMs = 220;
// Hero (§5.2). The More Info pill is React Native: it sits kHeroPillBottom
// above the hero's bottom edge, and the text block ends kHeroPillGap above it.
constexpr float kHeroHeight = 500.0f;
constexpr float kHeroPillBottom = 48.0f;
constexpr float kHeroPillH = 40.0f;
constexpr float kHeroPillGap = 14.0f;
constexpr float kHeroGap = 8.0f;
constexpr float kHeroLogoMaxH = 64.0f;
constexpr float kHeroLogoMaxW = 360.0f;
constexpr float kHeroTitleFont = 26.0f;
constexpr float kHeroFactsFont = 15.0f;
constexpr float kHeroSynopsisFont = 15.0f;
constexpr float kHeroSynopsisLine = 1.35f;
constexpr float kDotSize = 8.0f;
constexpr float kDotGap = 8.0f;
constexpr std::size_t kMaxDots = 20;
constexpr float kFillBlur = 16.0f;
constexpr float kFillAlpha = 0.45f;
constexpr int kHeroFadeMs = 500;
char const kPosterOnBlur[] = "posterOnBlur";
constexpr int kDebounceMs = 120;
// Stages detached from the window wait here in case they come back; past
// this many, the oldest are freed.
constexpr std::size_t kMaxParked = 4;

Color const kClear{0, 0, 0, 0};
Color const kWhite{1, 1, 1, 1};
Color const kMetaColor{0xD1 / 255.0f, 0xD5 / 255.0f, 0xDB / 255.0f, 1};
Color const kSynopsisColor{0x9C / 255.0f, 0xA3 / 255.0f, 0xAF / 255.0f, 1};
Color const kPillColor{0x0B / 255.0f, 0x0D / 255.0f, 0x12 / 255.0f, 0.8f};
Color const kPillBorderless{1, 1, 1, 0.12f};
Color const kNoticeColor{0x0B / 255.0f, 0x0D / 255.0f, 0x12 / 255.0f, 0.88f};

Color base(float alpha) {
  return Color{0x0B / 255.0f, 0x0D / 255.0f, 0x12 / 255.0f, alpha};
}

int hexDigit(char c) {
  if (c >= '0' && c <= '9') return c - '0';
  if (c >= 'a' && c <= 'f') return c - 'a' + 10;
  if (c >= 'A' && c <= 'F') return c - 'A' + 10;
  return -1;
}

// '#RRGGBB' or '#RRGGBBAA'; anything else gives the fallback.
Color parseColor(std::string const& text, Color fallback) {
  if ((text.size() != 7 && text.size() != 9) || text[0] != '#') {
    return fallback;
  }
  float parts[4] = {0, 0, 0, 1};
  for (std::size_t i = 0; i < (text.size() - 1) / 2; ++i) {
    int const hi = hexDigit(text[1 + i * 2]);
    int const lo = hexDigit(text[2 + i * 2]);
    if (hi < 0 || lo < 0) return fallback;
    parts[i] = static_cast<float>(hi * 16 + lo) / 255.0f;
  }
  return Color{parts[0], parts[1], parts[2], parts[3]};
}

BorderRadius radius(float r) { return BorderRadius{r, r, r, r}; }

std::vector<std::string> split(std::string const& joined) {
  std::vector<std::string> parts;
  std::size_t start = 0;
  while (start <= joined.size() && !joined.empty()) {
    std::size_t const bar = joined.find('|', start);
    std::size_t const end = bar == std::string::npos ? joined.size() : bar;
    if (end > start) parts.push_back(joined.substr(start, end - start));
    if (bar == std::string::npos) break;
    start = bar + 1;
  }
  return parts;
}

// Height of the stage in dp for each variant; see stageHeight() in JS.
float variantHeight(std::string const& variant) {
  if (variant == "hero") return kHeroHeight;
  if (variant == "featured") return 324.0f;
  if (variant == "compact") return 32.0f;
  if (variant == "strip") return 40.0f;
  return 243.0f;
}

void show(Ptr<IView> const& v, bool visible) {
  v->setVisibility(visible ? ViewVisibility::VISIBLE
                           : ViewVisibility::INVISIBLE);
}

Size measure(Ptr<ITextLayout> const& layout) {
  Size size = layout->getDimensions();
  if (auto measured = layout.TryQueryInterface<ITextLayout2>()) {
    auto const lines = measured->getLineMetrics();
    float widest = 0;
    for (std::size_t i = 0; i < lines.size(); ++i) {
      widest = std::max(widest, lines[i]->getSize().width);
    }
    if (lines.size() > 0) size.width = widest;
  }
  return size;
}

struct StageImageListener
    : apmf::ApmfBase<StageImageListener, IImageLoadListener> {
  StageImageListener(AstraStageViewManager* manager, IView* key,
                     StageSlot slot, std::string url)
      : manager_(manager), key_(key), slot_(slot), url_(std::move(url)) {}

  void onStart(View<IImageLoadRequest>) {}
  void onProgress(View<IImageLoadRequest>, float) {}
  void onSuccess(View<IImageLoadRequest>, View<StageImage> image) {
    manager_->onImageLoaded(key_, slot_, url_, image);
  }
  void onFailure(View<IImageLoadRequest>, ImageLoadError const&) {
    manager_->onImageFailed(key_, slot_, url_);
  }
  void onCanceled(View<IImageLoadRequest>) {}
  void onPrefetchComplete(View<IImageLoadRequest>) {}

  AstraStageViewManager* manager_;
  IView* key_;
  StageSlot slot_;
  std::string url_;
};

// Prefetch answers only warm the loader's cache; nothing listens for them.
struct PrefetchListener : apmf::ApmfBase<PrefetchListener, IImageLoadListener> {
  void onStart(View<IImageLoadRequest>) {}
  void onProgress(View<IImageLoadRequest>, float) {}
  void onSuccess(View<IImageLoadRequest>, View<StageImage>) {}
  void onFailure(View<IImageLoadRequest>, ImageLoadError const&) {}
  void onCanceled(View<IImageLoadRequest>) {}
  void onPrefetchComplete(View<IImageLoadRequest>) {}
};

struct StageAnimatorListener
    : apmf::ApmfBase<StageAnimatorListener, IAnimatorListener> {
  StageAnimatorListener(AstraStageViewManager* manager, IView* key,
                        StageSlot slot, std::uint32_t gen)
      : manager_(manager), key_(key), slot_(slot), gen_(gen) {}

  void onStart(View<IAnimator>) {}
  void onEnd(View<IAnimator>) { manager_->onAnimEnd(key_, slot_, gen_); }
  void onCancel(View<IAnimator>) {}
  void onPause(View<IAnimator>) {}
  void onResume(View<IAnimator>) {}
  void onUpdate(View<IAnimator> animator) {
    auto const value = animator->getCurrentAnimationValue();
    if (value &&
        value->getValueType().value == AnimationValueType::FLOAT.value) {
      manager_->onAnimFrame(key_, slot_, gen_, *value->getFloatValue());
    }
  }

  AstraStageViewManager* manager_;
  IView* key_;
  StageSlot slot_;
  std::uint32_t gen_;
};

struct DebounceTask : apmf::ApmfBase<DebounceTask, ITask> {
  DebounceTask(AstraStageViewManager* manager, IView* key)
      : manager_(manager), key_(key) {}
  void execute() { manager_->onDebounced(key_); }

  AstraStageViewManager* manager_;
  IView* key_;
};

struct ScrimDrawer
    : apmf::ApmfBase<ScrimDrawer, IDrawableLayerDelegate> {
  ScrimDrawer(AstraStageViewManager* manager, IView* key)
      : manager_(manager), key_(key) {}
  void onDraw(View<ICanvas> canvas, View<IDrawableLayer>) {
    manager_->drawScrim(key_, canvas);
  }

  AstraStageViewManager* manager_;
  IView* key_;
};

// The view the scrim is drawn into. onCreate can run inside
// makeViewWithDelegate, before the stage's state exists, so the layer is
// handed over up front rather than looked up.
struct ScrimViewDelegate
    : apmf::ApmfBase<ScrimViewDelegate, IViewDelegate> {
  explicit ScrimViewDelegate(Ptr<IDrawableLayer> layer)
      : layer_(std::move(layer)) {}
  void onCreate(View<IView>, View<IViewContext> context) {
    auto const attachment = context->getAttachmentLayer();
    if (attachment) attachment->addChild(layer_);
  }

  Ptr<IDrawableLayer> layer_;
};

struct StageLifecycleListener
    : apmf::ApmfBase<StageLifecycleListener, IViewLifecycleListener> {
  StageLifecycleListener(AstraStageViewManager* manager, IView* key)
      : manager_(manager), key_(key) {}

  void onMount(View<IView>) { manager_->onMounted(key_); }
  void onUnmount(View<IView>) { manager_->onUnmounted(key_); }

  AstraStageViewManager* manager_;
  IView* key_;
};

}  // namespace

AstraStageViewManager::AstraStageViewManager(
    View<IViewModule> viewModule, View<IGraphicsModule> graphicsModule)
    : viewModule_(viewModule), graphicsModule_(graphicsModule) {}

void AstraStageViewManager::updateContext(View<IContext> context) {
  context_ = context;
}

Ptr<IView> AstraStageViewManager::makeView() {
  auto s = std::make_unique<StageState>();
  s->root = viewModule_->makeView();
  IView* const key = s->root.get();

  for (auto& layer : s->back) {
    layer = viewModule_->makeImageView();
    layer->setFit(Fit::COVER);
  }
  s->fillBox = viewModule_->makeView();
  s->fillBox->setBackgroundColor(base(1));
  s->fill = viewModule_->makeImageView();
  s->fill->setFit(Fit::COVER);
  s->fill->setOpacity(kFillAlpha);
  s->scrimLayer =
      graphicsModule_->makeDrawableLayer(Ptr<ScrimDrawer>::Make(this, key));
  s->scrim = viewModule_->makeViewWithDelegate(
      Ptr<ScrimViewDelegate>::Make(s->scrimLayer));
  s->logo = viewModule_->makeImageView();
  s->logo->setFit(Fit::CONTAIN);
  auto const blank = [this] { return viewModule_->makeTextView(
                                  text(" ", 1, kWhite, false, 1, 10)); };
  s->title = blank();
  s->subtitle = blank();
  s->meta = blank();
  s->synopsis = blank();
  s->facts = blank();
  s->strip = blank();
  s->clock = blank();
  s->noticeBg = viewModule_->makeView();
  s->noticeImage = viewModule_->makeImageView();
  s->noticeImage->setFit(Fit::COVER);
  s->noticeTitle = blank();
  s->noticeBody = blank();

  if (auto clip = s->root.TryQueryInterface<IView2>()) {
    clip->setContentClipping(true);
  }
  if (auto clip = s->noticeImage.TryQueryInterface<IView2>()) {
    clip->setContentClipping(true);
  }
  if (auto clip = s->fillBox.TryQueryInterface<IView2>()) {
    clip->setContentClipping(true);
  }
  s->fillBox->addChild(s->fill);
  s->root->addChild(s->fillBox);
  s->root->addChild(s->back[0]);
  s->root->addChild(s->back[1]);
  s->stack = {s->fillBox.get(), s->back[0].get(), s->back[1].get()};
  s->root->addChild(s->scrim);
  s->root->addChild(s->logo);
  s->root->addChild(s->title);
  s->root->addChild(s->subtitle);
  s->root->addChild(s->meta);
  s->root->addChild(s->synopsis);
  s->root->addChild(s->facts);
  s->root->addChild(s->strip);
  s->root->addChild(s->clock);
  s->noticeBg->addChild(s->noticeImage);
  s->noticeBg->addChild(s->noticeTitle);
  s->noticeBg->addChild(s->noticeBody);
  s->root->addChild(s->noticeBg);

  // The stage is display-only: nothing in it ever takes focus.
  auto const focus = viewModule_->makeFocusManager()->getFocusState();
  for (auto const& v : {s->root, s->scrim, s->noticeBg, s->fillBox}) {
    focus->setFocusable(v, false);
  }
  for (auto const& v :
       {s->back[0], s->back[1], s->logo, s->noticeImage, s->fill}) {
    focus->setFocusable(v, false);
  }
  for (auto const& v : {s->title, s->subtitle, s->meta, s->synopsis, s->facts,
                        s->strip, s->clock, s->noticeTitle, s->noticeBody}) {
    focus->setFocusable(v, false);
  }

  s->noticeBg->setOpacity(0);
  show(s->noticeBg, false);
  show(s->back[0], false);
  show(s->back[1], false);
  show(s->fillBox, false);
  s->debounceTask = Ptr<DebounceTask>::Make(this, key);
  s->prefetchListener = Ptr<PrefetchListener>::Make();
  s->lifecycleListener = Ptr<StageLifecycleListener>::Make(this, key);
  s->lifecycleSubscription = s->root->addLifecycleListener(s->lifecycleListener);

  // A freed stage's address can be reused by a new one; the new one wins.
  parked_.erase(std::remove(parked_.begin(), parked_.end(), key),
                parked_.end());
  auto root = s->root;
  stages_[key] = std::move(s);
  return root;
}

Ptr<IPropsRegistry> AstraStageViewManager::registerProps(
    View<IPropsRegistryBuilder> builder) {
  builder->boolPropWithDefault("hasItem", false);
  for (auto const* name :
       {"title", "logoUrl", "subtitle", "metaLine", "stripLine", "badges",
        "synopsis", "backdropUrl", "prefetchUrls", "clockText", "noticeId",
        "noticeTitle", "noticeBody", "noticeImageUrl", "artKind", "fillUrl",
        "factsLine"}) {
    builder->stringPropWithDefault(name, "");
  }
  builder->stringPropWithDefault("variant", "dynamic");
  builder->stringPropWithDefault("accent", "#7B61FF");
  builder->doublePropWithDefault("pageCount", 0);
  builder->doublePropWithDefault("pageIndex", 0);
  builder->doublePropWithDefault("textInset", 0);
  return builder->build();
}

void AstraStageViewManager::updateProps(View<IView> view,
                                        View<IJsObject> props) {
  StageState* s = find(view.get());
  if (!s) return;

  std::string const oldBackdrop = s->backdropUrl;
  std::string const oldLogo = s->logoUrl;
  std::string const oldPrefetch = s->prefetchUrls;
  std::string const oldNotice = s->noticeId;
  std::string const oldNoticeImage = s->noticeImageUrl;
  std::string const oldFill = s->fillUrl;
  std::string const oldArtKind = s->artKind;

  for (auto const& key : props->getAllKeys()) {
    // A prop JS stopped sending arrives as null: back to its default.
    bool const unset = props->isNull(key) || props->isUndefined(key);
    auto const str = [&](char const* fallback) {
      return unset ? std::string(fallback) : std::string(props->getString(key));
    };
    if (key == "hasItem") {
      s->hasItem = !unset && props->getBool(key);
    } else if (key == "title") {
      s->titleText = str("");
    } else if (key == "logoUrl") {
      s->logoUrl = str("");
    } else if (key == "subtitle") {
      s->subtitleText = str("");
    } else if (key == "metaLine") {
      s->metaLine = str("");
    } else if (key == "stripLine") {
      s->stripLine = str("");
    } else if (key == "badges") {
      s->badges = str("");
    } else if (key == "synopsis") {
      s->synopsisText = str("");
    } else if (key == "backdropUrl") {
      s->backdropUrl = str("");
    } else if (key == "prefetchUrls") {
      s->prefetchUrls = str("");
    } else if (key == "variant") {
      s->variant = str("dynamic");
    } else if (key == "accent") {
      s->accent = str("#7B61FF");
    } else if (key == "clockText") {
      s->clockText = str("");
    } else if (key == "noticeId") {
      s->noticeId = str("");
    } else if (key == "noticeTitle") {
      s->noticeTitleText = str("");
    } else if (key == "noticeBody") {
      s->noticeBodyText = str("");
    } else if (key == "noticeImageUrl") {
      s->noticeImageUrl = str("");
    } else if (key == "artKind") {
      s->artKind = str("");
    } else if (key == "fillUrl") {
      s->fillUrl = str("");
    } else if (key == "factsLine") {
      s->factsLine = str("");
    } else if (key == "pageCount") {
      s->pageCount = unset ? 0 : static_cast<int>(props->getDouble(key));
    } else if (key == "pageIndex") {
      s->pageIndex = unset ? 0 : static_cast<int>(props->getDouble(key));
    } else if (key == "textInset") {
      s->textInset = unset ? 0.0f : static_cast<float>(props->getDouble(key));
    }
  }

  // A different logo is never drawn against the wrong item: until the new
  // one arrives the title stands in.
  if (s->logoUrl != oldLogo) {
    s->logoAspect = 0;
    s->logoShownUrl.clear();
    if (s->logoRequest) s->logoRequest->tryCancel();
    s->logoRequest = nullptr;
    if (auto clearable = s->logo.TryQueryInterface<IImageView3>()) {
      clearable->clearImage();
    }
  }
  if (s->noticeImageUrl != oldNoticeImage) loadNoticeImage(*s);
  if (s->noticeId != oldNotice) fadeNotice(*s, !s->noticeId.empty());

  layout(*s);

  bool const imagesChanged = s->backdropUrl != oldBackdrop ||
                             s->logoUrl != oldLogo ||
                             s->prefetchUrls != oldPrefetch ||
                             s->fillUrl != oldFill ||
                             s->artKind != oldArtKind;
  if (imagesChanged) scheduleLoads(*s);
  // Nothing to draw behind this item: the stage is complete already.
  if (s->backdropUrl.empty() || !showsBackdrop(*s)) sendFullyDrawn(*s);
}

void AstraStageViewManager::updateLayout(View<IView> view,
                                         View<ILayout> newLayout) {
  StageState* s = find(view.get());
  auto const size = newLayout->getContentFrame()->getSize();
  view->setSize(size);
  if (!s) return;
  s->size = size;
  layout(*s);
}

StageState* AstraStageViewManager::find(IView* key) {
  auto const it = stages_.find(key);
  return it == stages_.end() ? nullptr : it->second.get();
}

float AstraStageViewManager::scaleOf(StageState const& s) const {
  if (s.size.height <= 0) return 1.0f;
  return s.size.height / variantHeight(s.variant);
}

bool AstraStageViewManager::showsBackdrop(StageState const& s) const {
  return s.variant == "dynamic" || s.variant == "featured" ||
         s.variant == "hero";
}

bool AstraStageViewManager::isHero(StageState const& s) const {
  return s.variant == "hero";
}

// ---- Layout ---------------------------------------------------------------

void AstraStageViewManager::hideItemViews(StageState& s) {
  for (auto const& v : {s.title, s.subtitle, s.meta, s.synopsis, s.facts,
                        s.strip, s.clock}) {
    show(v, false);
  }
  show(s.logo, false);
  for (auto const& pill : s.pills) show(pill.bg, false);
}

void AstraStageViewManager::layout(StageState& s) {
  if (s.size.width <= 0 || s.size.height <= 0) return;
  float const k = scaleOf(s);
  hideItemViews(s);
  // The hero lays out below the notice band; other variants draw the notice
  // over the art.
  s.band = layoutNotice(s, k);

  bool const backdrop = showsBackdrop(s);
  Point const top{0, s.band};
  Size const frame{s.size.width, std::max(1.0f, s.size.height - s.band)};
  show(s.scrim, backdrop);
  s.scrim->setOffset(top);
  s.scrim->setSize(frame);
  if (s.scrimLayer) {
    s.scrimLayer->setSize(frame);
    s.scrimLayer->invalidate();
  }
  for (auto const& layer : s.back) {
    layer->setOffset(top);
    layer->setSize(frame);
  }
  s.fillBox->setOffset(top);
  s.fillBox->setSize(frame);
  s.fill->setOffset({0, 0});
  s.fill->setSize(frame);
  float const sigma = isHero(s) ? kFillBlur * k : 0;
  if (sigma != s.fillSigma) {
    s.fillSigma = sigma;
    auto const filtered = s.fill.TryQueryInterface<IView9>();
    auto const graphics2 =
        graphicsModule_.TryQueryInterface<IGraphicsModule2>();
    if (filtered && graphics2 && sigma > 0) {
      filtered->setImageFilter(graphics2->makeBlurImageFilter(
          sigma, sigma, TileMode::CLAMP, nullptr));
    } else if (filtered) {
      filtered->clearImageFilter();
    }
  }
  applyBack(s);

  if (s.hasItem) {
    if (isHero(s)) {
      layoutHero(s, k);
    } else if (backdrop) {
      layoutFull(s, k);
    } else if (s.variant == "strip") {
      layoutStrip(s, k);
    }
  }
  if (s.variant == "compact") layoutCompact(s, k);
  layoutDots(s, k);
}

// Hero text, bottom-up above the More Info pill: synopsis, facts, then the
// logo or the title.
void AstraStageViewManager::layoutHero(StageState& s, float k) {
  float const x = (kPadX + s.textInset) * k;
  float const blockW = std::max(1.0f, s.size.width * kBlockShare - x);
  float const gap = kHeroGap * k;
  float y = s.size.height - (kHeroPillBottom + kHeroPillH + kHeroPillGap) * k;

  if (!s.synopsisText.empty()) {
    auto const t = text(s.synopsisText, kHeroSynopsisFont * k, kMetaColor,
                        false, 3, blockW, kHeroSynopsisLine);
    float const h = t->getDimensions().height;
    y -= h;
    s.synopsis->updateTextLayout(t);
    s.synopsis->setOffset({x, y});
    s.synopsis->setSize({blockW, h});
    show(s.synopsis, true);
    y -= gap;
  }

  if (!s.factsLine.empty()) {
    auto const t =
        text(s.factsLine, kHeroFactsFont * k, kWhite, false, 1, blockW);
    float const h = t->getDimensions().height;
    y -= h;
    s.facts->updateTextLayout(t);
    s.facts->setOffset({x, y});
    s.facts->setSize({blockW, h});
    show(s.facts, true);
    y -= gap;
  }

  if (s.logoAspect > 0) {
    float const maxW = std::min(blockW, kHeroLogoMaxW * k);
    float h = kHeroLogoMaxH * k;
    float w = h * s.logoAspect;
    if (w > maxW) {
      w = maxW;
      h = w / s.logoAspect;
    }
    s.logo->setOffset({x, y - h});
    s.logo->setSize({w, h});
    show(s.logo, true);
  } else {
    auto const t =
        text(s.titleText, kHeroTitleFont * k, kWhite, true, 2, blockW);
    float const h = t->getDimensions().height;
    s.title->updateTextLayout(t);
    s.title->setOffset({x, y - h});
    s.title->setSize({blockW, h});
    show(s.title, true);
  }
}

// One dot per hero item at the bottom right, level with the More Info pill;
// the current one filled.
void AstraStageViewManager::layoutDots(StageState& s, float k) {
  std::size_t const count =
      isHero(s) && s.hasItem && s.pageCount > 1
          ? std::min(static_cast<std::size_t>(s.pageCount), kMaxDots)
          : 0;
  while (s.dots.size() < count) {
    auto dot = viewModule_->makeView();
    viewModule_->makeFocusManager()->getFocusState()->setFocusable(dot, false);
    s.root->addChild(dot);
    s.dots.push_back(dot);
  }
  float const d = kDotSize * k;
  float const gap = kDotGap * k;
  float x = s.size.width - kPadX * k -
            (static_cast<float>(count) * d +
             static_cast<float>(count > 0 ? count - 1 : 0) * gap);
  float const y =
      s.size.height - (kHeroPillBottom + kHeroPillH / 2) * k - d / 2;
  for (std::size_t i = 0; i < s.dots.size(); ++i) {
    auto const& dot = s.dots[i];
    if (i >= count) {
      show(dot, false);
      continue;
    }
    bool const current = static_cast<int>(i) == s.pageIndex;
    dot->setOffset({x, y});
    dot->setSize({d, d});
    dot->setBorderRadius(radius(d / 2));
    dot->setBackgroundColor(current ? kWhite : Color{1, 1, 1, 0.35f});
    show(dot, true);
    x += d + gap;
  }
}

void AstraStageViewManager::layoutFull(StageState& s, float k) {
  float const x = kPadX * k;
  float const blockW = std::max(1.0f, s.size.width * kBlockShare - x);
  Color const accent = parseColor(s.accent, Color{0.48f, 0.38f, 1, 1});

  // Built bottom-up: synopsis, pill row, subtitle, then logo or title.
  float y = s.size.height - kPadBottom * k;

  if (!s.synopsisText.empty()) {
    auto const t = text(s.synopsisText, kSynopsisFont * k, kSynopsisColor,
                        false, 3, blockW, kSynopsisLine / kSynopsisFont);
    float const h = t->getDimensions().height;
    y -= h;
    s.synopsis->updateTextLayout(t);
    s.synopsis->setOffset({x, y});
    s.synopsis->setSize({blockW, h});
    show(s.synopsis, true);
    y -= kGap * k;
  }

  bool const hasPills = !split(s.badges).empty();
  if (!s.metaLine.empty() || hasPills) {
    float rowH = kMetaFont * k * 1.4f;
    float cursor = x;
    if (!s.metaLine.empty()) {
      auto const t = text(s.metaLine, kMetaFont * k, kMetaColor, false, 1,
                          blockW);
      Size const size = measure(t);
      rowH = std::max(rowH, size.height);
      s.meta->updateTextLayout(t);
      s.meta->setOffset({x, y - rowH + (rowH - size.height) / 2});
      s.meta->setSize(size);
      show(s.meta, true);
      cursor = x + size.width + kPillGap * 2 * k;
    }
    layoutPills(s, k, cursor, y - rowH / 2);
    y -= rowH + kGap * k;
  }

  if (!s.subtitleText.empty()) {
    auto const t = text(s.subtitleText, kSubtitleFont * k, accent, true, 1,
                        blockW);
    float const h = t->getDimensions().height;
    y -= h;
    s.subtitle->updateTextLayout(t);
    s.subtitle->setOffset({x, y});
    s.subtitle->setSize({blockW, h});
    show(s.subtitle, true);
    y -= kGap * k;
  }

  if (s.logoAspect > 0) {
    float const maxH = kLogoMaxH * k;
    float h = maxH;
    float w = h * s.logoAspect;
    if (w > blockW) {
      w = blockW;
      h = w / s.logoAspect;
    }
    s.logo->setOffset({x, y - h});
    s.logo->setSize({w, h});
    show(s.logo, true);
  } else {
    auto const t = text(s.titleText, kTitleFont * k, kWhite, true, 2, blockW);
    float const h = t->getDimensions().height;
    s.title->updateTextLayout(t);
    s.title->setOffset({x, y - h});
    s.title->setSize({blockW, h});
    show(s.title, true);
  }
}

void AstraStageViewManager::layoutStrip(StageState& s, float k) {
  float const x = kPadX * k;
  float const centerY = s.size.height / 2;
  float const maxW = std::max(1.0f, s.size.width * 0.7f - x);
  auto const t = text(s.stripLine, kStripFont * k, kWhite, true, 1, maxW);
  Size const size = measure(t);
  s.strip->updateTextLayout(t);
  s.strip->setOffset({x, centerY - size.height / 2});
  s.strip->setSize(size);
  show(s.strip, true);
  layoutPills(s, k, x + size.width + kPillGap * 2 * k, centerY);
}

void AstraStageViewManager::layoutCompact(StageState& s, float k) {
  float const x = kPadX * k;
  float const centerY = s.size.height / 2;
  float clockW = 0;
  if (!s.clockText.empty()) {
    auto const t = text(s.clockText, kClockFont * k, kMetaColor, false, 1,
                        s.size.width / 3);
    Size const size = measure(t);
    clockW = size.width;
    s.clock->updateTextLayout(t);
    s.clock->setOffset({s.size.width - x - size.width,
                        centerY - size.height / 2});
    s.clock->setSize(size);
    show(s.clock, true);
  }
  if (s.hasItem && !s.titleText.empty()) {
    float const maxW =
        std::max(1.0f, s.size.width - x * 2 - clockW - kGap * 4 * k);
    auto const t = text(s.titleText, kCompactFont * k, kWhite, true, 1, maxW);
    Size const size = measure(t);
    s.title->updateTextLayout(t);
    s.title->setOffset({x, centerY - size.height / 2});
    s.title->setSize(size);
    show(s.title, true);
  }
}

float AstraStageViewManager::layoutPills(StageState& s, float k, float x,
                                         float centerY) {
  auto const labels = split(s.badges);
  std::size_t const count = std::min(labels.size(), kMaxPills);
  while (s.pills.size() < count) {
    StagePill pill;
    pill.bg = viewModule_->makeView();
    pill.text =
        viewModule_->makeTextView(text(" ", 1, kWhite, true, 1, 10));
    auto const focus = viewModule_->makeFocusManager()->getFocusState();
    focus->setFocusable(pill.bg, false);
    focus->setFocusable(pill.text, false);
    pill.bg->addChild(pill.text);
    s.root->addChild(pill.bg);
    s.pills.push_back(pill);
  }
  float const padX = kPillPadX * k;
  float const padY = kPillPadY * k;
  for (std::size_t i = 0; i < count; ++i) {
    auto const t = text(labels[i], kPillFont * k, kWhite, true, 1, 400.0f * k);
    Size const size = measure(t);
    float const w = size.width + padX * 2;
    float const h = size.height + padY * 2;
    auto const& pill = s.pills[i];
    pill.text->updateTextLayout(t);
    pill.text->setOffset({padX, padY});
    pill.text->setSize(size);
    pill.bg->setOffset({x, centerY - h / 2});
    pill.bg->setSize({w, h});
    pill.bg->setBorderRadius(radius(kPillRadius * k));
    pill.bg->setBackgroundColor(kPillColor);
    show(pill.bg, true);
    x += w + kPillGap * k;
  }
  return x;
}

float AstraStageViewManager::layoutNotice(StageState& s, float k) {
  bool const room = showsBackdrop(s);
  if (s.noticeTitleText.empty() || !room) {
    show(s.noticeBg, false);
    return 0;
  }
  float const x = kPadX * k;
  float const w = std::max(1.0f, s.size.width - x * 2);
  float const pad = kNoticePad * k;
  bool const hasImage = !s.noticeImageUrl.empty();
  float const imageW = hasImage ? kNoticeImage * k : 0;
  float const textX = pad + (hasImage ? imageW + pad : 0);
  float const textW = std::max(1.0f, w - textX - pad);

  auto const title =
      text(s.noticeTitleText, kNoticeTitleFont * k, kWhite, true, 1, textW);
  float const titleH = title->getDimensions().height;
  float bodyH = 0;
  if (!s.noticeBodyText.empty()) {
    auto const body = text(s.noticeBodyText, kNoticeBodyFont * k, kMetaColor,
                           false, 2, textW);
    bodyH = body->getDimensions().height;
    s.noticeBody->updateTextLayout(body);
  }
  float const contentH =
      std::max(imageW, titleH + (bodyH > 0 ? kGap * k * 0.5f + bodyH : 0));
  float const h = std::min(kNoticeMaxH * k, contentH + pad * 2);
  float const textTop = std::max(pad, (h - titleH - bodyH) / 2);

  s.noticeTitle->updateTextLayout(title);
  s.noticeTitle->setOffset({textX, textTop});
  s.noticeTitle->setSize({textW, titleH});
  s.noticeBody->setOffset({textX, textTop + titleH + kGap * k * 0.5f});
  s.noticeBody->setSize({textW, bodyH});
  show(s.noticeBody, bodyH > 0);
  float const imageH = std::min(imageW, h - pad * 2);
  s.noticeImage->setOffset({pad, (h - imageH) / 2});
  s.noticeImage->setSize({imageW, imageH});
  s.noticeImage->setBorderRadius(radius(4.0f * k));
  show(s.noticeImage, hasImage && s.noticeLoadedUrl == s.noticeImageUrl);

  s.noticeBg->setOffset({x, kNoticeTop * k});
  s.noticeBg->setSize({w, h});
  s.noticeBg->setBorderRadius(radius(kNoticeRadius * k));
  s.noticeBg->setBackgroundColor(kNoticeColor);
  s.noticeBg->setOpacity(s.noticeT);
  show(s.noticeBg, s.noticeT > 0);
  return isHero(s) ? h + kNoticeTop * k * 2 : 0;
}

Ptr<ITextLayout> AstraStageViewManager::text(std::string const& label,
                                             float fontPx, Color color,
                                             bool bold, int maxLines,
                                             float width, float lineHeight) {
  auto paragraph = graphicsModule_->makeParagraphStyleBuilder();
  paragraph->maxLines(maxLines);
  paragraph->ellipsis("…");
  paragraph->textAlignment(TextAlignment::LEFT);
  auto style = graphicsModule_->makeTextStyleBuilder();
  style->color(color);
  style->fontStyle(graphicsModule_->makeFontStyle(
      bold ? FontWeight::BOLD : FontWeight::NORMAL, FontWidth::NORMAL,
      FontSlant::UPRIGHT));
  style->fontSize(fontPx);
  if (lineHeight > 0) style->lineHeight(lineHeight);
  apmf::Array<Ptr<ISpan>> spans;
  auto const attributed = graphicsModule_->makeAttributedText(label, spans);
  auto builder = graphicsModule_->makeTextLayoutBuilder(width, attributed);
  builder->textStyle(style->build());
  builder->paragraphStyle(paragraph->build());
  return builder->build();
}

// ---- Scrim ----------------------------------------------------------------

void AstraStageViewManager::drawScrim(IView* key, View<ICanvas> canvas) {
  StageState* s = find(key);
  if (!s) return;
  float const w = s->size.width;
  float const h = s->size.height - s->band;
  if (w <= 0 || h <= 0) return;
  Rect const all{0, 0, w, h};

  // Across the left 55%: dark behind the metadata, clear by the middle.
  std::array<Color, 3> const across{base(0.94f), base(0.72f), base(0)};
  auto const acrossShader = graphicsModule_->makeLinearGradientShader(
      Point{0, 0}, Point{w * kBlockShare, 0}, across, TileMode::CLAMP, nullptr,
      nullptr);
  auto const acrossPaint = graphicsModule_->makePaint();
  acrossPaint->setShader(acrossShader);
  canvas->drawRect(all, acrossPaint);

  // Along the bottom: the backdrop melts into the page under the rows.
  std::array<Color, 3> const up{base(1), base(0.55f), base(0)};
  auto const upShader = graphicsModule_->makeLinearGradientShader(
      Point{0, h}, Point{0, h * 0.45f}, up, TileMode::CLAMP, nullptr, nullptr);
  auto const upPaint = graphicsModule_->makePaint();
  upPaint->setShader(upShader);
  canvas->drawRect(all, upPaint);
}

// ---- Images ---------------------------------------------------------------

void AstraStageViewManager::scheduleLoads(StageState& s) {
  if (s.parked) return;
  auto const runLoop = graphicsModule_->tryGetUIRunLoop();
  if (!runLoop) {
    onDebounced(s.root.get());
    return;
  }
  if (s.debouncePending) runLoop->cancelTask(s.debounceId);
  MonotonicDuration const delay{0, kDebounceMs * 1000000};
  s.debounceId = runLoop->scheduleTask(s.debounceTask, nullptr, &delay, false);
  s.debouncePending = true;
}

void AstraStageViewManager::onDebounced(IView* key) {
  StageState* s = find(key);
  if (!s) return;
  s->debouncePending = false;
  if (s->parked) return;
  loadBackdrop(*s);
  loadFill(*s);
  loadLogo(*s);
  prefetch(*s);
}

void AstraStageViewManager::loadBackdrop(StageState& s) {
  std::string const want = showsBackdrop(s) ? s.backdropUrl : "";
  if (want == s.loadingUrl && s.backRequest) return;
  if (s.backRequest) s.backRequest->tryCancel();
  s.backRequest = nullptr;
  s.loadingUrl.clear();
  if (want.empty()) {
    // No backdrop: fade the shown one out over the scrim.
    finishCrossfade(s);
    if (s.front >= 0) {
      s.loadingUrl.clear();
      animate(s, StageSlot::Backdrop, 1, 0, kFadeMs);
    }
    return;
  }
  if (want == s.frontUrl && s.front >= 0) return;
  s.loadingUrl = want;
  s.loadingKind = s.artKind;
  s.loadingFillUrl = s.artKind == kPosterOnBlur ? s.fillUrl : "";
  s.backListener = Ptr<StageImageListener>::Make(this, s.root.get(),
                                                 StageSlot::Backdrop, want);
  s.backRequest =
      viewModule_->makeImageLoader()->load(want, s.backListener, nullptr);
}

void AstraStageViewManager::loadLogo(StageState& s) {
  if (s.logoUrl.empty() || s.logoUrl == s.logoShownUrl || s.logoRequest) {
    return;
  }
  s.logoListener = Ptr<StageImageListener>::Make(this, s.root.get(),
                                                 StageSlot::Logo, s.logoUrl);
  s.logoRequest =
      viewModule_->makeImageLoader()->load(s.logoUrl, s.logoListener, nullptr);
}

// The small copy behind a poster. It is decoded alongside the poster and
// shown with it, never ahead of it.
void AstraStageViewManager::loadFill(StageState& s) {
  std::string const want =
      isHero(s) && s.artKind == kPosterOnBlur ? s.fillUrl : "";
  if (s.pendingFillUrl != want) {
    s.pendingFill = nullptr;
    s.pendingFillUrl.clear();
  }
  if (want.empty() || want == s.fillShownUrl || want == s.pendingFillUrl ||
      want == s.fillLoadingUrl) {
    return;
  }
  if (s.fillRequest) s.fillRequest->tryCancel();
  s.fillLoadingUrl = want;
  s.fillListener =
      Ptr<StageImageListener>::Make(this, s.root.get(), StageSlot::Fill, want);
  s.fillRequest =
      viewModule_->makeImageLoader()->load(want, s.fillListener, nullptr);
}

void AstraStageViewManager::showFill(StageState& s, View<StageImage> image,
                                     std::string const& url) {
  s.fill->setImage(image);
  s.fillShownUrl = url;
  s.pendingFill = nullptr;
  s.pendingFillUrl.clear();
  applyBack(s);
}

void AstraStageViewManager::clearFill(StageState& s) {
  if (s.fillShownUrl.empty()) return;
  if (auto clearable = s.fill.TryQueryInterface<IImageView3>()) {
    clearable->clearImage();
  }
  s.fillShownUrl.clear();
  show(s.fillBox, false);
}

// Puts the fill and the two backdrop layers in `order`, bottom first. The
// incoming layer always goes on top so it fades in over the outgoing one.
void AstraStageViewManager::restack(StageState& s,
                                    std::array<IView*, 3> order) {
  if (order == s.stack) return;
  auto const each = [&](auto&& fn) {
    for (std::uint32_t i = 0; i < 3; ++i) {
      if (order[i] == s.fillBox.get()) {
        fn(View<IView>(s.fillBox), i);
      } else if (order[i] == s.back[0].get()) {
        fn(View<IView>(s.back[0]), i);
      } else {
        fn(View<IView>(s.back[1]), i);
      }
    }
  };
  each([&](View<IView> v, std::uint32_t) { s.root->removeChild(v); });
  each([&](View<IView> v, std::uint32_t i) { s.root->addChildAtIndex(v, i); });
  s.stack = order;
}

void AstraStageViewManager::loadNoticeImage(StageState& s) {
  if (s.noticeRequest) s.noticeRequest->tryCancel();
  s.noticeRequest = nullptr;
  s.noticeLoadedUrl.clear();
  if (auto clearable = s.noticeImage.TryQueryInterface<IImageView3>()) {
    clearable->clearImage();
  }
  if (s.noticeImageUrl.empty() || s.parked) return;
  s.noticeListener = Ptr<StageImageListener>::Make(
      this, s.root.get(), StageSlot::Notice, s.noticeImageUrl);
  s.noticeRequest = viewModule_->makeImageLoader()->load(
      s.noticeImageUrl, s.noticeListener, nullptr);
}

void AstraStageViewManager::prefetch(StageState& s) {
  for (auto const& request : s.prefetches) {
    if (request) request->tryCancel();
  }
  s.prefetches.clear();
  if (!showsBackdrop(s)) return;
  auto const loader = viewModule_->makeImageLoader();
  for (auto const& url : split(s.prefetchUrls)) {
    s.prefetches.push_back(loader->prefetch(url, s.prefetchListener, nullptr));
  }
}

void AstraStageViewManager::onImageLoaded(IView* key, StageSlot slot,
                                          std::string const& url,
                                          View<StageImage> image) {
  StageState* s = find(key);
  if (!s || s->parked) return;
  switch (slot) {
    case StageSlot::Backdrop: {
      // A late answer for a backdrop the stage moved past is dropped.
      if (url != s->loadingUrl) return;
      s->backRequest = nullptr;
      s->loadingUrl.clear();
      finishCrossfade(*s);
      int const outgoing = s->front;
      int const incoming = outgoing < 0 ? 0 : 1 - outgoing;
      bool const hero = isHero(*s);
      std::string const kind = hero ? s->loadingKind : "cover";
      bool const poster = kind == kPosterOnBlur;
      auto const& layer = s->back[incoming];
      if (hero) {
        // A poster is shown whole and centred; wide art fills the frame from
        // the top right so faces stay clear of the text.
        layer->setFit(poster ? Fit::CONTAIN : Fit::COVER);
        layer->setAlignment(poster ? ImageAlignment::CENTER
                                   : ImageAlignment::TOP_END);
      }
      layer->setImage(image);
      s->backKind[incoming] = kind;
      s->frontUrl = url;
      // The outgoing layer stays put underneath while the new one fades in.
      s->front = incoming;
      s->backT = 0;
      bool const outPoster =
          outgoing >= 0 && s->backKind[outgoing] == kPosterOnBlur;
      // A poster arriving over wide art brings its fill in with it; under
      // another poster the fill is already there.
      s->fillFades = poster && !outPoster;
      s->frontFillUrl = poster ? s->loadingFillUrl : "";
      if (poster && s->pendingFill && s->pendingFillUrl == s->frontFillUrl) {
        showFill(*s, s->pendingFill, s->frontFillUrl);
      }
      IView* const in = layer.get();
      IView* const out = s->back[1 - incoming].get();
      IView* const box = s->fillBox.get();
      restack(*s, s->fillFades ? std::array<IView*, 3>{out, box, in}
                               : std::array<IView*, 3>{box, out, in});
      applyBack(*s);
      animate(*s, StageSlot::Backdrop, 0, 1, hero ? kHeroFadeMs : kFadeMs);
      sendFullyDrawn(*s);
      break;
    }
    case StageSlot::Fill: {
      if (url != s->fillLoadingUrl) return;
      s->fillRequest = nullptr;
      s->fillLoadingUrl.clear();
      if (url == s->frontFillUrl) {
        showFill(*s, image, url);
      } else if (url == s->fillUrl) {
        s->pendingFill = image;
        s->pendingFillUrl = url;
      }
      break;
    }
    case StageSlot::Logo: {
      if (url != s->logoUrl) return;
      s->logoRequest = nullptr;
      int const w = image->getWidth();
      int const h = image->getHeight();
      if (w <= 0 || h <= 0) return;
      s->logo->setImage(image);
      s->logoShownUrl = url;
      s->logoAspect = static_cast<float>(w) / static_cast<float>(h);
      layout(*s);
      break;
    }
    case StageSlot::Notice: {
      if (url != s->noticeImageUrl) return;
      s->noticeRequest = nullptr;
      s->noticeImage->setImage(image);
      s->noticeLoadedUrl = url;
      layout(*s);
      break;
    }
  }
}

void AstraStageViewManager::onImageFailed(IView* key, StageSlot slot,
                                          std::string const& url) {
  StageState* s = find(key);
  if (!s) return;
  // The scrim, the title or no image at all stands in; never a broken glyph.
  if (slot == StageSlot::Backdrop && url == s->loadingUrl) {
    s->backRequest = nullptr;
    s->loadingUrl.clear();
    sendFullyDrawn(*s);
  } else if (slot == StageSlot::Logo && url == s->logoUrl) {
    s->logoRequest = nullptr;
  } else if (slot == StageSlot::Notice) {
    s->noticeRequest = nullptr;
  } else if (slot == StageSlot::Fill && url == s->fillLoadingUrl) {
    s->fillRequest = nullptr;
    s->fillLoadingUrl.clear();
  }
  APMF_LOG(AstraStageLogger, INFO) << "stage image failed to load";
}

// ---- Backdrop crossfade ---------------------------------------------------

// Draws the two backdrop layers for the current fade position: the front
// layer at backT, the other fully under it while a fade runs.
void AstraStageViewManager::applyBack(StageState& s) {
  bool const backdrop = showsBackdrop(s);
  for (int i = 0; i < 2; ++i) {
    bool const isFront = i == s.front;
    bool const visible = backdrop && s.front >= 0 &&
                         (isFront ? s.backT > 0 : s.backT < 1);
    s.back[i]->setOpacity(isFront ? s.backT : 1.0f);
    show(s.back[i], visible);
  }
  // The fill shows while a poster is on show or leaving.
  bool const frontPoster =
      s.front >= 0 && s.backKind[s.front] == kPosterOnBlur;
  bool const otherPoster = s.front >= 0 && s.backT < 1 &&
                           s.backKind[1 - s.front] == kPosterOnBlur;
  bool const fillOn = backdrop && isHero(s) && !s.fillShownUrl.empty() &&
                      (frontPoster || otherPoster);
  s.fillBox->setOpacity(frontPoster && s.fillFades ? s.backT : 1.0f);
  show(s.fillBox, fillOn);
}

// Ends any fade at once and frees the layer it was leaving, so no more than
// two backdrops are ever decoded.
void AstraStageViewManager::finishCrossfade(StageState& s) {
  // The generation moves first: a cancel can report its end at once, and
  // that report must not land here again.
  ++s.backGen;
  if (s.backAnimator) s.backAnimator->cancel();
  if (s.front < 0) return;
  int const other = 1 - s.front;
  if (auto clearable = s.back[other].TryQueryInterface<IImageView3>()) {
    clearable->clearImage();
  }
  s.backKind[other].clear();
  if (s.backT <= 0) {
    // A fade-out finished: nothing left on show.
    if (auto clearable = s.back[s.front].TryQueryInterface<IImageView3>()) {
      clearable->clearImage();
    }
    s.backKind[s.front].clear();
    s.front = -1;
    s.frontUrl.clear();
  }
  s.backT = s.front < 0 ? 0 : 1;
  s.fillFades = false;
  if (s.front < 0 || s.backKind[s.front] != kPosterOnBlur) {
    s.frontFillUrl.clear();
    clearFill(s);
  }
  applyBack(s);
}

// ---- Animation ------------------------------------------------------------

void AstraStageViewManager::animate(StageState& s, StageSlot slot, float from,
                                    float to, int ms) {
  bool const isBack = slot == StageSlot::Backdrop;
  auto& animator = isBack ? s.backAnimator : s.noticeAnimator;
  auto& listener = isBack ? s.backAnimatorListener : s.noticeAnimatorListener;
  auto& subscription =
      isBack ? s.backAnimatorSubscription : s.noticeAnimatorSubscription;
  std::uint32_t& gen = isBack ? s.backGen : s.noticeGen;

  // Stop listening and move the generation before cancelling, so the old
  // animation's end report cannot restart this one.
  if (subscription) subscription->unsubscribe();
  ++gen;
  if (animator) animator->cancel();

  auto const value = [this](float v) {
    auto const b = viewModule_->makeAnimationValueBuilder();
    b->floatValue(v);
    return b->build();
  };
  auto const builder = viewModule_->makeAnimatorBuilder();
  builder->duration(MonotonicDuration{0, ms * 1000000});
  builder->interpolator(
      viewModule_->makeInterpolatorModule()->makeEaseOutCubicInterpolator());
  builder->animationBounds(value(from), value(to));
  animator = builder->build();
  listener = Ptr<StageAnimatorListener>::Make(this, s.root.get(), slot, gen);
  subscription = animator->addAnimationListener(listener);
  animator->start();
}

void AstraStageViewManager::onAnimFrame(IView* key, StageSlot slot,
                                        std::uint32_t gen, float t) {
  StageState* s = find(key);
  if (!s) return;
  t = std::min(1.0f, std::max(0.0f, t));
  if (slot == StageSlot::Backdrop) {
    if (gen != s->backGen) return;
    s->backT = t;
    applyBack(*s);
  } else if (slot == StageSlot::Notice) {
    if (gen != s->noticeGen) return;
    s->noticeT = t;
    s->noticeBg->setOpacity(t);
    show(s->noticeBg, t > 0);
  }
}

void AstraStageViewManager::onAnimEnd(IView* key, StageSlot slot,
                                      std::uint32_t gen) {
  StageState* s = find(key);
  if (!s) return;
  if (slot == StageSlot::Backdrop && gen == s->backGen) {
    finishCrossfade(*s);
  } else if (slot == StageSlot::Notice && gen == s->noticeGen) {
    s->noticeT = s->noticeShown ? 1 : 0;
    s->noticeBg->setOpacity(s->noticeT);
    show(s->noticeBg, s->noticeT > 0);
    if (!s->noticeShown) {
      // Faded out: let go of what it drew.
      s->noticeTitleText.clear();
      s->noticeBodyText.clear();
      // The hero takes the band back.
      if (isHero(*s)) layout(*s);
    }
  }
}

void AstraStageViewManager::fadeNotice(StageState& s, bool showIt) {
  s.noticeShown = showIt;
  if (s.parked) {
    s.noticeT = showIt ? 1 : 0;
    return;
  }
  animate(s, StageSlot::Notice, s.noticeT, showIt ? 1.0f : 0.0f, kFadeMs);
}

// ---- Events and lifecycle -------------------------------------------------

void AstraStageViewManager::sendFullyDrawn(StageState& s) {
  if (s.fullyDrawnSent || !context_) return;
  auto const emitter = context_->getEventEmitter();
  if (!emitter) return;
  s.fullyDrawnSent = true;
  emitter->emit(s.root, "onFullyDrawn");
}

void AstraStageViewManager::cancelAll(StageState& s) {
  if (s.debouncePending) {
    if (auto const runLoop = graphicsModule_->tryGetUIRunLoop()) {
      runLoop->cancelTask(s.debounceId);
    }
    s.debouncePending = false;
  }
  for (auto* request :
       {&s.backRequest, &s.logoRequest, &s.noticeRequest, &s.fillRequest}) {
    if (*request) (*request)->tryCancel();
    *request = nullptr;
  }
  for (auto const& request : s.prefetches) {
    if (request) request->tryCancel();
  }
  s.prefetches.clear();
  s.fillLoadingUrl.clear();
  ++s.backGen;
  ++s.noticeGen;
  if (s.backAnimator) s.backAnimator->cancel();
  if (s.noticeAnimator) s.noticeAnimator->cancel();
}

void AstraStageViewManager::onMounted(IView* key) {
  StageState* s = find(key);
  if (!s || !s->parked) return;
  s->parked = false;
  parked_.erase(std::remove(parked_.begin(), parked_.end(), key),
                parked_.end());
  loadNoticeImage(*s);
  scheduleLoads(*s);
  layout(*s);
}

void AstraStageViewManager::onUnmounted(IView* key) { park(key); }

void AstraStageViewManager::park(IView* key) {
  StageState* s = find(key);
  if (!s || s->parked) return;
  // Let go of decoded images and anything running while off screen.
  s->parked = true;
  cancelAll(*s);
  for (auto const& layer :
       {s->back[0], s->back[1], s->logo, s->noticeImage, s->fill}) {
    if (auto clearable = layer.TryQueryInterface<IImageView3>()) {
      clearable->clearImage();
    }
  }
  s->backKind = {};
  s->fillShownUrl.clear();
  s->frontFillUrl.clear();
  s->pendingFill = nullptr;
  s->pendingFillUrl.clear();
  show(s->fillBox, false);
  s->front = -1;
  s->frontUrl.clear();
  s->loadingUrl.clear();
  s->logoShownUrl.clear();
  s->logoAspect = 0;
  s->noticeLoadedUrl.clear();
  s->noticeT = s->noticeShown ? 1 : 0;
  parked_.push_back(key);
  sweepParked();
}

void AstraStageViewManager::sweepParked() {
  while (parked_.size() > kMaxParked) {
    IView* const key = parked_.front();
    parked_.pop_front();
    auto const it = stages_.find(key);
    if (it == stages_.end()) continue;
    auto& s = *it->second;
    if (s.lifecycleSubscription) s.lifecycleSubscription->unsubscribe();
    if (s.backAnimatorSubscription) s.backAnimatorSubscription->unsubscribe();
    if (s.noticeAnimatorSubscription) {
      s.noticeAnimatorSubscription->unsubscribe();
    }
    stages_.erase(it);
  }
}

}  // namespace astrahome
