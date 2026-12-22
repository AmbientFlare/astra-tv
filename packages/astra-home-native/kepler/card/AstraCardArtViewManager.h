#pragma once

#include "CardLoads.h"
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/ImageLoadError.h>

#include <cstdint>
#include <deque>
#include <memory>
#include <functional>
#include <string>
#include <unordered_map>
#include <chrono>

#include <apmf/apmf_base.h>
#include <apmf/iface/com/amazon/apmf/ISubscription.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/Color.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/IGraphicsModule.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/Size.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/ILayout.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/ILayoutDelegate.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IJsObject.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IContext.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IContextDelegate.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IPropsDelegate.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IPropsRegistry.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IPropsRegistryBuilder.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IViewManager.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IAnimator.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IAnimatorListener.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IImageLoadListener.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IImageLoadRequest.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IImageView.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/ITextView.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IView.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IViewLifecycleListener.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IViewModule.h>
#include <apmf/ptr.h>
#include <apmf/string.h>

namespace astrahome {

using apmf::Ptr;
using apmf::String;
using apmf::View;
using namespace apmf::iface::com::amazon::kepler::uitoolkit::graphics;
using namespace apmf::iface::com::amazon::kepler::uitoolkit::react;
using namespace apmf::iface::com::amazon::kepler::uitoolkit::view;
using ISubscription = apmf::iface::com::amazon::apmf::ISubscription;

// Everything one <AstraCardArt> owns. The manager makes every card, so this
// lives in a map keyed by the card's root view rather than in the manager.
struct CardState {
  Ptr<IView> root;     // scales on focus; not clipped, so the outline shows
  Ptr<IView> outline;  // accent ring just outside the card
  Ptr<IView> card;     // rounded, clipped, placeholder colour behind the art
  Ptr<IImageView> backing;  // poster-on-blur: the blurred fill behind the art
  Ptr<IImageView> image;
  Ptr<IView> dimmer;        // darkens a card shown beside the selection
  Ptr<IView> track;
  Ptr<IView> fill;
  Ptr<IView> cornerBg;
  Ptr<ITextView> cornerText;
  Ptr<IView> countBg;
  Ptr<ITextView> countText;

  CardLoads loads;
  Ptr<IImageLoadListener> imageListener;
  Ptr<IImageLoadRequest> imageRequest;
  Ptr<IImageLoadListener> backingListener;
  Ptr<IImageLoadRequest> backingRequest;
  Ptr<IAnimator> animator;
  Ptr<IAnimatorListener> animatorListener;
  Ptr<ISubscription> animatorSubscription;
  Ptr<IViewLifecycleListener> lifecycleListener;
  Ptr<ISubscription> lifecycleSubscription;

  std::string imageUrl;
  std::string fillUrl;
  bool posterOnBlur{false};
  bool dim{false};
  bool backingShown{false};
  std::string accent{"#7B61FF"};
  std::string placeholder{"#1A1D24"};
  std::string cornerPill;
  std::string countPill;
  double dpWidth{0};
  double progress{-1};  // below 0: no bar
  bool focused{false};
  bool blurred{false};

  Size size{0, 0};
  float focusT{0};  // 0 resting, 1 fully focused
  bool imageShown{false};
  bool parked{false};
  bool diagnosticsEnabled{false};
};

// Native view manager for <AstraCardArt>; see src/AstraCardArtSpec.ts.
struct AstraCardArtViewManager
    : apmf::ApmfBase<AstraCardArtViewManager, IViewManager, IPropsDelegate,
                     ILayoutDelegate, IContextDelegate> {
  AstraCardArtViewManager(View<IViewModule> viewModule,
                          View<IGraphicsModule> graphicsModule);
  void updateContext(View<IContext> context);

  Ptr<IView> makeView();
  Ptr<IPropsRegistry> registerProps(View<IPropsRegistryBuilder> builder);
  void updateProps(View<IView> view, View<IJsObject> props);
  void updateLayout(View<IView> view, View<ILayout> layout);

  // Called from the listeners this manager installs.
  void onImageLoaded(IView* key, std::uint64_t id, View<apmf::iface::com::amazon::kepler::uitoolkit::view::IImage> image);
  void onImageFailed(IView* key, std::uint64_t id, ImageLoadError const& error);
  void onFocusFrame(IView* key, float t);
  void onMounted(IView* key);
  void onUnmounted(IView* key);

 private:
  CardState* find(IView* key);
  float scaleOf(CardState const& s) const;
  void layout(CardState& s);
  void layoutPill(CardState& s, Ptr<IView> const& bg, Ptr<ITextView> const& text,
                  std::string const& label, bool alignRight);
  void applyFocus(CardState& s);
  void animateFocus(CardState& s);
  void applyShadow(CardState& s);
  void applyBlur(CardState& s);
  void loadImage(CardState& s);
  void cancelImage(CardState& s);
  void loadBacking(CardState& s);
  void cancelBacking(CardState& s);
  void park(IView* key);
  void sweepParked();
  void emitMetrics();
  Ptr<ITextLayout> pillText(std::string const& label, float fontPx);

  Ptr<IViewModule> viewModule_;
  Ptr<IGraphicsModule> graphicsModule_;
  Ptr<IContext> context_;
  std::unordered_map<IView*, std::unique_ptr<CardState>> cards_;
  std::deque<IView*> parked_;
  struct Metrics {
    std::uint64_t loadAttempts{0};
    std::uint64_t loadSuccesses{0};
    std::uint64_t loadFailures{0};
    std::uint64_t staleCallbacks{0};
    std::uint64_t cancelAttempts{0};
    std::uint64_t focusChanges{0};
    std::uint64_t mounts{0};
    std::uint64_t unmounts{0};
    std::uint64_t fillFailures{0};
    std::uint64_t unsupportedFormat{0};
    std::uint64_t invalidInput{0};
    std::uint64_t decodeErrors{0};
    std::uint64_t internalErrors{0};
    std::uint64_t evictions{0};
  } metrics_;
  std::uint64_t nextLoad_{0};
  std::size_t diagnosticCards_{0};
  std::chrono::steady_clock::time_point lastMetricsEmission_{};
};

}  // namespace astrahome
