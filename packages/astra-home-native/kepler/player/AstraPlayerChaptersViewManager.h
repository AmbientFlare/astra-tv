#pragma once

#include "PlayerDraw.h"

#include <array>

#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IContext.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IContextDelegate.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IJsObject.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/ILayout.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/ILayoutDelegate.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IPropsDelegate.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IPropsRegistry.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IPropsRegistryBuilder.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IViewManager.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IImageLoadListener.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IImageLoadRequest.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IImageView.h>

// Palette keys this view reads (see PlayerDraw.h for the prop format):
//   rowSurface        a card
//   thumbPlaceholder  a card's picture area until its image is in, and on
//                     every card but the focused one
//   focusFill, focusRing, focusRingWidth   the focused card
//   textPrimary       a card's chapter name
//   textSecondary     a card's start time

namespace astrahome {

using namespace apmf::iface::com::amazon::kepler::uitoolkit::react;
using ChapterImage = apmf::iface::com::amazon::kepler::uitoolkit::view::IImage;

struct ChapterItem {
  std::string startLabel;
  std::string name;
};

// Everything one <AstraPlayerChapters> draws, keyed by its root view.
struct ChaptersState {
  static constexpr std::size_t kCards = 8;  // most cards on screen at once

  Ptr<IView> root;
  player::DrawLayer layer;
  std::array<player::TextSlot, kCards> names;
  std::array<player::TextSlot, kCards> times;

  // The one image, on the focused card.
  Ptr<IView> imageBox;  // clips the picture to its rounded corners
  Ptr<IImageView> image;
  std::string loadedUrl;   // what is loaded or loading
  bool imageReady{false};
  std::string failedUrl;
  Ptr<IImageLoadRequest> request;
  Ptr<IImageLoadListener> listener;
  player::Timer loadTimer;

  // Props, as JS last sent them.
  std::string encoded;
  std::vector<ChapterItem> items;
  int focusIndex{-1};
  std::string imageUrl;
  bool released{false};
  player::Palette palette;
  bool paletteLoaded{false};

  player::LifecycleHook hook;
  Size size{0, 0};
  bool parked{false};
};

// Native view manager for <AstraPlayerChapters>; see
// src/AstraPlayerChaptersSpec.ts.
struct AstraPlayerChaptersViewManager
    : apmf::ApmfBase<AstraPlayerChaptersViewManager, IViewManager,
                     IPropsDelegate, ILayoutDelegate, IContextDelegate> {
  AstraPlayerChaptersViewManager(View<IViewModule> viewModule,
                                 View<IGraphicsModule> graphicsModule);

  Ptr<IView> makeView();
  Ptr<IPropsRegistry> registerProps(View<IPropsRegistryBuilder> builder);
  void updateProps(View<IView> view, View<IJsObject> props);
  void updateLayout(View<IView> view, View<ILayout> layout);
  void updateContext(View<IContext> context);

  // Called from the image listener this manager installs.
  void onImageLoaded(IView* key, std::string const& url,
                     View<ChapterImage> image);
  void onImageFailed(IView* key, std::string const& url);

 private:
  struct Geometry;
  Geometry geometry(ChaptersState const& s) const;
  void layout(ChaptersState& s);
  void draw(ChaptersState& s, View<ICanvas> canvas);
  void syncImage(ChaptersState& s);
  void startLoad(ChaptersState& s);
  void dropImage(ChaptersState& s);
  void onMounted(IView* key);
  void onUnmounted(IView* key);

  Ptr<IViewModule> viewModule_;
  Ptr<IGraphicsModule> graphicsModule_;
  Ptr<IContext> context_;
  player::Painter painter_;
  player::ViewStates<ChaptersState> states_;
};

}  // namespace astrahome
