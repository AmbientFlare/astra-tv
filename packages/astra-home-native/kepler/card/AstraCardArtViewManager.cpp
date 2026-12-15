#include "AstraCardArtViewManager.h"

#include <algorithm>
#include <cstdlib>


#include <apmf/array.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IEventEmitter.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IJsObjectBuilder.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IPayloadDelegate.h>
#include <apmf/iface/com/amazon/apmf/MonotonicDuration.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/AffineMatrix.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/FontSlant.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/FontWeight.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/FontWidth.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/IAttributedText.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/IFontStyle.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/IGraphicsModule2.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/IImageFilter.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/ILineMetric.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/IParagraphStyleBuilder.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/IShadow.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/IShadowBuilder.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/ISpan.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/ITextLayout.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/ITextLayout2.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/ITextLayoutBuilder.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/ITextStyleBuilder.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/Point.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/TextAlignment.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/TileMode.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IFrame.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/AnimationValueType.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/BorderColor.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/BorderRadius.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/BorderWidth.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/Fit.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IAnimationValue.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IAnimationValueBuilder.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IAnimatorBuilder.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IFocusManager.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IFocusState.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IImageLoader.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IInterpolatorModule.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IImageView3.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IView2.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IView9.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/ImageLoadError.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/ViewVisibility.h>


namespace astrahome {


namespace {

struct CardMetricsPayload : apmf::ApmfBase<CardMetricsPayload, IPayloadDelegate> {
  explicit CardMetricsPayload(std::function<void(View<IJsObjectBuilder>)> fill)
      : fill_(std::move(fill)) {}
  Ptr<IJsObject> getPayload(View<IJsObjectBuilder> builder) {
    fill_(builder);
    return builder->build();
  }
  std::function<void(View<IJsObjectBuilder>)> fill_;
};

// Sizes in dp; multiplied by the card's dp-to-pixel scale when drawn.
constexpr float kRadius = 4.0f;
constexpr float kTrack = 2.0f;
constexpr float kPillFont = 7.0f;
constexpr float kPillPadX = 3.0f;
constexpr float kPillPadY = 1.5f;
constexpr float kPillInset = 3.0f;
constexpr float kPillRadius = 2.0f;
// A white ring, clear of the art, marks the focused card (as on cast photos).
constexpr float kOutlineWidth = 3.0f;
constexpr float kOutlineGap = 2.0f;
constexpr float kBlurSigma = 10.0f;
// Poster-on-blur: the poster sits whole over a blurred, faded copy of itself.
constexpr float kBackingBlur = 16.0f;
constexpr float kBackingAlpha = 0.45f;
// A dimmed card (the sliver beside the selection) under this much black.
constexpr float kDimAlpha = 0.55f;
char const kPosterOnBlur[] = "posterOnBlur";
constexpr float kFocusScale = 1.06f;
constexpr int kFocusMs = 150;
// Cards detached from the window wait here in case they are re-attached (a
// move); past this many, the oldest are freed.
constexpr std::size_t kMaxParked = 128;

Color const kClear{0, 0, 0, 0};
Color const kTrackColor{1, 1, 1, 0.25f};
Color const kPillColor{0x0B / 255.0f, 0x0D / 255.0f, 0x12 / 255.0f, 0.8f};
Color const kPillText{1, 1, 1, 1};
Color const kRingColor{1, 1, 1, 1};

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

struct CardImageListener : apmf::ApmfBase<CardImageListener, IImageLoadListener> {
  CardImageListener(AstraCardArtViewManager* manager, IView* key,
                    std::uint64_t id)
      : manager_(manager), key_(key), id_(id) {}

  void onStart(View<IImageLoadRequest>) {}
  void onProgress(View<IImageLoadRequest>, float) {}
  void onSuccess(View<IImageLoadRequest>, View<apmf::iface::com::amazon::kepler::uitoolkit::view::IImage> image) {
    manager_->onImageLoaded(key_, id_, image);
  }
  void onFailure(View<IImageLoadRequest>, ImageLoadError const& error) {
    manager_->onImageFailed(key_, id_, error);
  }
  void onCanceled(View<IImageLoadRequest>) {}
  void onPrefetchComplete(View<IImageLoadRequest>) {}

  AstraCardArtViewManager* manager_;
  IView* key_;
  std::uint64_t id_;
};

struct FocusAnimatorListener
    : apmf::ApmfBase<FocusAnimatorListener, IAnimatorListener> {
  FocusAnimatorListener(AstraCardArtViewManager* manager, IView* key)
      : manager_(manager), key_(key) {}

  void onStart(View<IAnimator>) {}
  void onEnd(View<IAnimator>) {}
  void onCancel(View<IAnimator>) {}
  void onPause(View<IAnimator>) {}
  void onResume(View<IAnimator>) {}
  void onUpdate(View<IAnimator> animator) {
    auto const value = animator->getCurrentAnimationValue();
    if (value &&
        value->getValueType().value == AnimationValueType::FLOAT.value) {
      manager_->onFocusFrame(key_, *value->getFloatValue());
    }
  }

  AstraCardArtViewManager* manager_;
  IView* key_;
};

struct CardLifecycleListener
    : apmf::ApmfBase<CardLifecycleListener, IViewLifecycleListener> {
  CardLifecycleListener(AstraCardArtViewManager* manager, IView* key)
      : manager_(manager), key_(key) {}

  void onMount(View<IView>) { manager_->onMounted(key_); }
  void onUnmount(View<IView>) { manager_->onUnmounted(key_); }

  AstraCardArtViewManager* manager_;
  IView* key_;
};

}  // namespace

AstraCardArtViewManager::AstraCardArtViewManager(
    View<IViewModule> viewModule, View<IGraphicsModule> graphicsModule)
    : viewModule_(viewModule), graphicsModule_(graphicsModule) {}

void AstraCardArtViewManager::updateContext(View<IContext> context) {
  context_ = context;
}

Ptr<IView> AstraCardArtViewManager::makeView() {
  auto s = std::make_unique<CardState>();
  s->root = viewModule_->makeView();
  s->outline = viewModule_->makeView();
  s->card = viewModule_->makeView();
  s->backing = viewModule_->makeImageView();
  s->image = viewModule_->makeImageView();
  s->dimmer = viewModule_->makeView();
  s->track = viewModule_->makeView();
  s->fill = viewModule_->makeView();
  s->cornerBg = viewModule_->makeView();
  s->countBg = viewModule_->makeView();
  s->cornerText = viewModule_->makeTextView(pillText(" ", 1));
  s->countText = viewModule_->makeTextView(pillText(" ", 1));

  s->image->setFit(Fit::COVER);
  s->backing->setFit(Fit::COVER);
  s->backing->setOpacity(kBackingAlpha);
  s->backing->setVisibility(ViewVisibility::INVISIBLE);
  s->dimmer->setBackgroundColor(Color{0, 0, 0, kDimAlpha});
  s->dimmer->setVisibility(ViewVisibility::INVISIBLE);
  if (auto clip = s->card.TryQueryInterface<IView2>()) {
    clip->setContentClipping(true);
  }
  // The outline sits outside the root's bounds, so the root must not clip.
  if (auto noClip = s->root.TryQueryInterface<IView2>()) {
    noClip->setContentClipping(false);
  }
  s->card->addChild(s->backing);
  s->card->addChild(s->image);
  s->card->addChild(s->dimmer);
  s->card->addChild(s->track);
  s->card->addChild(s->fill);
  s->cornerBg->addChild(s->cornerText);
  s->countBg->addChild(s->countText);
  s->card->addChild(s->cornerBg);
  s->card->addChild(s->countBg);
  s->root->addChild(s->outline);
  s->root->addChild(s->card);

  // Focus belongs to the JS Pressable around the card, never these views.
  auto const focus = viewModule_->makeFocusManager()->getFocusState();
  for (auto const& v : {s->root, s->outline, s->card, s->dimmer, s->track,
                        s->fill, s->cornerBg, s->countBg}) {
    focus->setFocusable(v, false);
  }
  focus->setFocusable(s->image, false);
  focus->setFocusable(s->backing, false);
  focus->setFocusable(s->cornerText, false);
  focus->setFocusable(s->countText, false);

  IView* const key = s->root.get();
  s->lifecycleListener = Ptr<CardLifecycleListener>::Make(this, key);
  s->lifecycleSubscription = s->root->addLifecycleListener(s->lifecycleListener);

  // A freed card's address can be reused by a new one; the new one wins.
  parked_.erase(std::remove(parked_.begin(), parked_.end(), key),
                parked_.end());
  auto root = s->root;
  cards_[key] = std::move(s);
  return root;
}

Ptr<IPropsRegistry> AstraCardArtViewManager::registerProps(
    View<IPropsRegistryBuilder> builder) {
  builder->stringPropWithDefault("imageUrl", "");
  builder->doublePropWithDefault("dpWidth", 0);
  builder->boolPropWithDefault("focused", false);
  builder->stringPropWithDefault("accent", "#7B61FF");
  builder->doublePropWithDefault("progress", -1);
  builder->stringPropWithDefault("cornerPill", "");
  builder->stringPropWithDefault("countPill", "");
  builder->boolPropWithDefault("blurred", false);
  builder->stringPropWithDefault("placeholderColor", "#1A1D24");
  builder->stringPropWithDefault("fit", "cover");
  builder->stringPropWithDefault("fillUrl", "");
  builder->boolPropWithDefault("dim", false);
  builder->boolPropWithDefault("diagnosticsEnabled", false);
  return builder->build();
}

void AstraCardArtViewManager::updateProps(View<IView> view,
                                          View<IJsObject> props) {
  CardState* s = find(view.get());
  if (!s) return;

  bool focusChanged = false;
  bool blurChanged = false;
  bool imageChanged = false;
  bool fillChanged = false;
  bool layoutChanged = false;
  bool scaleChanged = false;
  bool poster = s->posterOnBlur;
  for (auto const& key : props->getAllKeys()) {
    // A prop JS stopped sending arrives as null: back to its default.
    bool const unset = props->isNull(key) || props->isUndefined(key);
    if (key == "diagnosticsEnabled") {
      bool const enabled = !unset && props->getBool(key);
      if (enabled != s->diagnosticsEnabled) {
        if (enabled) ++diagnosticCards_;
        else --diagnosticCards_;
        s->diagnosticsEnabled = enabled;
      }
    } else if (key == "imageUrl") {
      auto url = unset ? std::string() : std::string(props->getString(key));
      imageChanged = url != s->imageUrl;
      if (imageChanged) s->imageUrl = std::move(url);
    } else if (key == "dpWidth") {
      auto const width = unset ? 0 : props->getDouble(key);
      scaleChanged = width != s->dpWidth;
      s->dpWidth = width;
    } else if (key == "focused") {
      bool const next = !unset && props->getBool(key);
      focusChanged = next != s->focused;
      s->focused = next;
    } else if (key == "accent") {
      layoutChanged = true;
      s->accent = unset ? "#7B61FF" : std::string(props->getString(key));
    } else if (key == "progress") {
      layoutChanged = true;
      s->progress = unset ? -1 : props->getDouble(key);
    } else if (key == "cornerPill") {
      layoutChanged = true;
      s->cornerPill = unset ? "" : std::string(props->getString(key));
    } else if (key == "countPill") {
      layoutChanged = true;
      s->countPill = unset ? "" : std::string(props->getString(key));
    } else if (key == "blurred") {
      bool const next = !unset && props->getBool(key);
      blurChanged = next != s->blurred;
      s->blurred = next;
    } else if (key == "placeholderColor") {
      layoutChanged = true;
      s->placeholder =
          unset ? "#1A1D24" : std::string(props->getString(key));
    } else if (key == "fit") {
      poster = !unset && std::string(props->getString(key)) == kPosterOnBlur;
    } else if (key == "fillUrl") {
      auto url = unset ? std::string() : std::string(props->getString(key));
      fillChanged = url != s->fillUrl;
      if (fillChanged) s->fillUrl = std::move(url);
    } else if (key == "dim") {
      layoutChanged = true;
      s->dim = !unset && props->getBool(key);
    }
  }

  bool const backingChanged = poster != s->posterOnBlur || fillChanged;
  if (poster != s->posterOnBlur) {
    s->posterOnBlur = poster;
    s->image->setFit(poster ? Fit::CONTAIN : Fit::COVER);
  }
  if (backingChanged || (imageChanged && s->loads.provisional)) {
    loadBacking(*s);
    blurChanged = true;
  }

  if (imageChanged) loadImage(*s);
  // Image loaders own visibility. Focus changes only the transform and
  // outline opacity, never the geometry or the two text layouts.
  if (layoutChanged || scaleChanged) layout(*s);
  if (blurChanged || scaleChanged) applyBlur(*s);
  if (scaleChanged && s->size.width > 0) applyShadow(*s);
  if (focusChanged && diagnosticCards_) ++metrics_.focusChanges;
  if (focusChanged && !s->parked) animateFocus(*s);
}

void AstraCardArtViewManager::updateLayout(View<IView> view,
                                           View<ILayout> newLayout) {
  CardState* s = find(view.get());
  auto const size = newLayout->getContentFrame()->getSize();
  view->setSize(size);
  if (!s) return;
  s->size = size;
  layout(*s);
  applyBlur(*s);
  applyShadow(*s);
  applyFocus(*s);
}

CardState* AstraCardArtViewManager::find(IView* key) {
  auto const it = cards_.find(key);
  return it == cards_.end() ? nullptr : it->second.get();
}

float AstraCardArtViewManager::scaleOf(CardState const& s) const {
  if (s.dpWidth <= 0 || s.size.width <= 0) return 1.0f;
  return s.size.width / static_cast<float>(s.dpWidth);
}

void AstraCardArtViewManager::layout(CardState& s) {
  float const k = scaleOf(s);
  float const w = s.size.width;
  float const h = s.size.height;
  Color const accent = parseColor(s.accent, Color{0.48f, 0.38f, 1, 1});

  s.card->setOffset({0, 0});
  s.card->setSize({w, h});
  s.card->setBorderRadius(radius(kRadius * k));
  s.card->setBackgroundColor(parseColor(s.placeholder, kClear));

  s.image->setOffset({0, 0});
  s.image->setSize({w, h});
  s.image->setVisibility(s.imageShown ? ViewVisibility::VISIBLE
                                      : ViewVisibility::INVISIBLE);
  s.backing->setOffset({0, 0});
  s.backing->setSize({w, h});
  s.backing->setVisibility(s.posterOnBlur && s.backingShown
                               ? ViewVisibility::VISIBLE
                               : ViewVisibility::INVISIBLE);
  s.dimmer->setOffset({0, 0});
  s.dimmer->setSize({w, h});
  s.dimmer->setVisibility(s.dim ? ViewVisibility::VISIBLE
                                : ViewVisibility::INVISIBLE);

  float const gap = kOutlineGap * k;
  float const ring = kOutlineWidth * k;
  float const outset = gap + ring;
  s.outline->setOffset({-outset, -outset});
  s.outline->setSize({w + outset * 2, h + outset * 2});
  s.outline->setBorderWidth(BorderWidth{ring, ring, ring, ring});
  s.outline->setBorderColor(
      BorderColor{kRingColor, kRingColor, kRingColor, kRingColor});
  s.outline->setBorderRadius(radius(kRadius * k + outset));
  s.outline->setBackgroundColor(kClear);

  bool const hasBar = s.progress >= 0;
  float const bar = kTrack * k;
  float const fraction = std::min(1.0, std::max(0.0, s.progress));
  s.track->setVisibility(hasBar ? ViewVisibility::VISIBLE
                                : ViewVisibility::INVISIBLE);
  s.fill->setVisibility(hasBar ? ViewVisibility::VISIBLE
                               : ViewVisibility::INVISIBLE);
  s.track->setOffset({0, h - bar});
  s.track->setSize({w, bar});
  s.track->setBackgroundColor(kTrackColor);
  s.fill->setOffset({0, h - bar});
  s.fill->setSize({static_cast<float>(w * fraction), bar});
  s.fill->setBackgroundColor(accent);

  layoutPill(s, s.cornerBg, s.cornerText, s.cornerPill, false);
  layoutPill(s, s.countBg, s.countText, s.countPill, true);
}

void AstraCardArtViewManager::layoutPill(CardState& s, Ptr<IView> const& bg,
                                         Ptr<ITextView> const& text,
                                         std::string const& label,
                                         bool alignRight) {
  if (label.empty()) {
    bg->setVisibility(ViewVisibility::INVISIBLE);
    return;
  }
  float const k = scaleOf(s);
  auto const textLayout = pillText(label, kPillFont * k);
  float textW = textLayout->getDimensions().width;
  float textH = textLayout->getDimensions().height;
  if (auto measured = textLayout.TryQueryInterface<ITextLayout2>()) {
    auto const lines = measured->getLineMetrics();
    if (lines.size() > 0) {
      textW = lines[0]->getSize().width;
      textH = lines[0]->getSize().height;
    }
  }
  float const padX = kPillPadX * k;
  float const padY = kPillPadY * k;
  float const pillW = textW + padX * 2;
  float const pillH = textH + padY * 2;
  float const inset = kPillInset * k;
  float const x = alignRight ? s.size.width - inset - pillW : inset;

  text->updateTextLayout(textLayout);
  text->setOffset({padX, padY});
  text->setSize({textW, textH});
  bg->setOffset({x, inset});
  bg->setSize({pillW, pillH});
  bg->setBorderRadius(radius(kPillRadius * k));
  bg->setBackgroundColor(kPillColor);
  bg->setVisibility(ViewVisibility::VISIBLE);
}

Ptr<ITextLayout> AstraCardArtViewManager::pillText(std::string const& label,
                                                   float fontPx) {
  auto paragraph = graphicsModule_->makeParagraphStyleBuilder();
  paragraph->maxLines(1);
  paragraph->textAlignment(TextAlignment::LEFT);
  auto style = graphicsModule_->makeTextStyleBuilder();
  style->color(kPillText);
  style->fontStyle(graphicsModule_->makeFontStyle(
      FontWeight::BOLD, FontWidth::NORMAL, FontSlant::UPRIGHT));
  style->fontSize(fontPx);
  apmf::Array<Ptr<ISpan>> spans;
  auto const text = graphicsModule_->makeAttributedText(label, spans);
  // Wide enough that a short pill label never wraps.
  auto builder = graphicsModule_->makeTextLayoutBuilder(4000.0f, text);
  builder->textStyle(style->build());
  builder->paragraphStyle(paragraph->build());
  return builder->build();
}

void AstraCardArtViewManager::applyFocus(CardState& s) {
  float const t = s.focusT;
  float const scale = 1.0f + (kFocusScale - 1.0f) * t;
  float const w = s.size.width;
  float const h = s.size.height;
  s.root->setTransformationMatrix(AffineMatrix{
      {scale, 0, w * (1 - scale) / 2, 0, scale, h * (1 - scale) / 2}});
  s.outline->setOpacity(t);
}

void AstraCardArtViewManager::animateFocus(CardState& s) {
  if (s.animator) s.animator->cancel();
  if (s.animatorSubscription) s.animatorSubscription->unsubscribe();

  auto const value = [this](float v) {
    auto const b = viewModule_->makeAnimationValueBuilder();
    b->floatValue(v);
    return b->build();
  };
  auto const builder = viewModule_->makeAnimatorBuilder();
  builder->duration(apmf::iface::com::amazon::apmf::MonotonicDuration{
      0, kFocusMs * 1000000});
  builder->interpolator(
      viewModule_->makeInterpolatorModule()->makeEaseOutCubicInterpolator());
  builder->animationBounds(value(s.focusT), value(s.focused ? 1.0f : 0.0f));
  s.animator = builder->build();
  s.animatorListener =
      Ptr<FocusAnimatorListener>::Make(this, s.root.get());
  s.animatorSubscription = s.animator->addAnimationListener(s.animatorListener);
  s.animator->start();
}

void AstraCardArtViewManager::onFocusFrame(IView* key, float t) {
  CardState* s = find(key);
  if (!s || s->parked) return;
  s->focusT = std::min(1.0f, std::max(0.0f, t));
  applyFocus(*s);
}

void AstraCardArtViewManager::applyShadow(CardState& s) {
  float const k = scaleOf(s);
  auto const shadow = graphicsModule_->makeShadowBuilder();
  Color black{0, 0, 0, 1};
  shadow->color(black);
  shadow->opacity(0.55f);
  shadow->radius(10.0f * k);
  shadow->offset(Point{0, 4.0f * k});
  // The clipped card owns the artwork. A shadow on that parent can cut
  // into its children even at zero opacity. The outline is a sibling behind
  // the card and already fades with focus, so it can carry the shadow too.
  s.outline->setShadow(shadow->build());
}

void AstraCardArtViewManager::applyBlur(CardState& s) {
  auto const graphics2 = graphicsModule_.TryQueryInterface<IGraphicsModule2>();
  if (auto const backing = s.backing.TryQueryInterface<IView9>()) {
    if (s.posterOnBlur && graphics2) {
      float const sigma = kBackingBlur * scaleOf(s);
      backing->setImageFilter(graphics2->makeBlurImageFilter(
          sigma, sigma, TileMode::CLAMP, nullptr));
    } else {
      backing->clearImageFilter();
    }
  }
  auto const filtered = s.image.TryQueryInterface<IView9>();
  if (!filtered) return;
  if (s.blurred && graphics2) {
    float const sigma = kBlurSigma * scaleOf(s);
    filtered->setImageFilter(
        graphics2->makeBlurImageFilter(sigma, sigma, TileMode::CLAMP, nullptr));
  } else {
    filtered->clearImageFilter();
  }
}

void AstraCardArtViewManager::cancelImage(CardState& s) {
  s.loads.poster = 0;
  if (s.imageRequest) {
    if (diagnosticCards_) ++metrics_.cancelAttempts;
    s.imageRequest->tryCancel();
    s.imageRequest = nullptr;
  }
  s.imageListener = nullptr;
}

void AstraCardArtViewManager::loadImage(CardState& s) {
  cancelImage(s);
  s.imageShown = false;
  if (auto clearable = s.image.TryQueryInterface<IImageView3>()) {
    clearable->clearImage();
  }
  s.image->setVisibility(ViewVisibility::INVISIBLE);
  if (s.imageUrl.empty() || s.parked) return;
  if (diagnosticCards_) ++metrics_.loadAttempts;
  s.loads.poster = ++nextLoad_;
  s.imageListener =
      Ptr<CardImageListener>::Make(this, s.root.get(), s.loads.poster);
  s.imageRequest =
      viewModule_->makeImageLoader()->load(s.imageUrl, s.imageListener, nullptr);
}

void AstraCardArtViewManager::cancelBacking(CardState& s) {
  s.loads.fill = 0;
  if (s.backingRequest) {
    if (diagnosticCards_) ++metrics_.cancelAttempts;
    s.backingRequest->tryCancel();
    s.backingRequest = nullptr;
  }
  s.backingListener = nullptr;
}

void AstraCardArtViewManager::loadBacking(CardState& s) {
  cancelBacking(s);
  s.loads.provisional = false;
  s.backingShown = false;
  if (auto clearable = s.backing.TryQueryInterface<IImageView3>()) {
    clearable->clearImage();
  }
  s.backing->setVisibility(ViewVisibility::INVISIBLE);
  if (!s.posterOnBlur || s.fillUrl.empty() || s.parked) return;
  if (diagnosticCards_) ++metrics_.loadAttempts;
  s.loads.fill = ++nextLoad_;
  s.backingListener =
      Ptr<CardImageListener>::Make(this, s.root.get(), s.loads.fill);
  s.backingRequest = viewModule_->makeImageLoader()->load(
      s.fillUrl, s.backingListener, nullptr);
}

void AstraCardArtViewManager::onImageLoaded(IView* key, std::uint64_t id,
                                            View<apmf::iface::com::amazon::kepler::uitoolkit::view::IImage> image) {
  CardState* s = find(key);
  if (!s || s->parked || !s->loads.accepts(id)) {
    if (diagnosticCards_) ++metrics_.staleCallbacks;
    emitMetrics();
    return;
  }
  if (diagnosticCards_) ++metrics_.loadSuccesses;
  if (s->loads.useAsBacking(id, s->posterOnBlur, s->backingShown)) {
    s->backing->setImage(image);
    s->backingShown = true;
    s->backing->setVisibility(ViewVisibility::VISIBLE);
  }
  if (s->loads.poster == id || s->imageUrl == s->fillUrl) {
    s->image->setImage(image);
    s->imageShown = true;
    s->image->setVisibility(ViewVisibility::VISIBLE);
  }
  emitMetrics();
}

void AstraCardArtViewManager::onImageFailed(IView* key, std::uint64_t id,
                                            ImageLoadError const& error) {
  if (!diagnosticCards_) return;
  auto const* s = find(key);
  if (!s || s->parked || !s->loads.accepts(id)) {
    ++metrics_.staleCallbacks;
  } else {
    ++metrics_.loadFailures;
    if (s->loads.fill == id) ++metrics_.fillFailures;
    if (error.value == ImageLoadError::UNSUPPORTED_FORMAT.value) ++metrics_.unsupportedFormat;
    else if (error.value == ImageLoadError::INVALID_INPUT.value) ++metrics_.invalidInput;
    else if (error.value == ImageLoadError::DECODING_ERROR.value) ++metrics_.decodeErrors;
    else ++metrics_.internalErrors;
  }
  emitMetrics();
}

void AstraCardArtViewManager::onMounted(IView* key) {
  CardState* s = find(key);
  if (!s || !s->parked) return;
  s->parked = false;
  if (diagnosticCards_) ++metrics_.mounts;
  s->focusT = s->focused ? 1.0f : 0.0f;
  applyFocus(*s);
  parked_.erase(std::remove(parked_.begin(), parked_.end(), key),
                parked_.end());
  loadBacking(*s);
  loadImage(*s);
}

void AstraCardArtViewManager::onUnmounted(IView* key) { park(key); }

void AstraCardArtViewManager::park(IView* key) {
  CardState* s = find(key);
  if (!s || s->parked) return;
  // Let go of the decoded image and anything running while off screen.
  s->parked = true;
  if (diagnosticCards_) ++metrics_.unmounts;
  cancelImage(*s);
  cancelBacking(*s);
  s->imageShown = false;
  s->backingShown = false;
  if (auto clearable = s->image.TryQueryInterface<IImageView3>()) {
    clearable->clearImage();
  }
  if (auto clearable = s->backing.TryQueryInterface<IImageView3>()) {
    clearable->clearImage();
  }
  if (s->animatorSubscription) s->animatorSubscription->unsubscribe();
  if (s->animator) s->animator->cancel();
  s->animatorSubscription = nullptr;
  s->animatorListener = nullptr;
  s->animator = nullptr;
  // A recycled card must never resume halfway through a focus transition.
  s->focusT = s->focused ? 1.0f : 0.0f;
  applyFocus(*s);
  parked_.push_back(key);
  sweepParked();
}

void AstraCardArtViewManager::sweepParked() {
  while (parked_.size() > kMaxParked) {
    IView* const key = parked_.front();
    parked_.pop_front();
    auto const it = cards_.find(key);
    if (it == cards_.end()) continue;
    if (it->second->lifecycleSubscription) {
      it->second->lifecycleSubscription->unsubscribe();
    }
    if (it->second->animatorSubscription) {
      it->second->animatorSubscription->unsubscribe();
    }
    if (diagnosticCards_) ++metrics_.evictions;
    if (it->second->diagnosticsEnabled) --diagnosticCards_;
    cards_.erase(it);
  }
  emitMetrics();
}

void AstraCardArtViewManager::emitMetrics() {
  if (!diagnosticCards_ || !context_) return;
  auto const now = std::chrono::steady_clock::now();
  if (lastMetricsEmission_.time_since_epoch().count() != 0 &&
      now - lastMetricsEmission_ < std::chrono::seconds(2)) return;
  auto const emitter = context_->getEventEmitter();
  if (!emitter) return;
  Ptr<IView> target;
  for (auto const& entry : cards_) {
    if (!entry.second->parked && entry.second->diagnosticsEnabled) {
      target = entry.second->root;
      break;
    }
  }
  if (!target) return;
  lastMetricsEmission_ = now;
  auto const active = cards_.size() - parked_.size();
  auto const parked = parked_.size();
  emitter->emitWithPayload(target, "onCardMetrics", Ptr<CardMetricsPayload>::Make(
      [m = metrics_, active, parked](View<IJsObjectBuilder> b) {
        b->setDouble("loadAttempts", static_cast<double>(m.loadAttempts));
        b->setDouble("loadSuccesses", static_cast<double>(m.loadSuccesses));
        b->setDouble("loadFailures", static_cast<double>(m.loadFailures));
        b->setDouble("staleCallbacks", static_cast<double>(m.staleCallbacks));
        b->setDouble("cancelAttempts", static_cast<double>(m.cancelAttempts));
        b->setDouble("activeCards", static_cast<double>(active));
        b->setDouble("parkedCards", static_cast<double>(parked));
        b->setDouble("focusChanges", static_cast<double>(m.focusChanges));
        b->setDouble("mounts", static_cast<double>(m.mounts));
        b->setDouble("unmounts", static_cast<double>(m.unmounts));
        b->setDouble("fillFailures", static_cast<double>(m.fillFailures));
        b->setDouble("unsupportedFormat", static_cast<double>(m.unsupportedFormat));
        b->setDouble("invalidInput", static_cast<double>(m.invalidInput));
        b->setDouble("decodeErrors", static_cast<double>(m.decodeErrors));
        b->setDouble("internalErrors", static_cast<double>(m.internalErrors));
        b->setDouble("evictions", static_cast<double>(m.evictions));
      }));
}

}  // namespace astrahome
