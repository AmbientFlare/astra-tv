#pragma once

#include "PlayerDraw.h"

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

namespace astrahome {

using namespace apmf::iface::com::amazon::kepler::uitoolkit::react;
using SeekImage = apmf::iface::com::amazon::kepler::uitoolkit::view::IImage;

// One trickplay sheet held in memory. Two slots are kept: the sheet on
// show and the one before it.
struct ThumbSlot {
  Ptr<IImageView> view;
  std::string url;      // what is loaded or loading; empty when free
  bool loaded{false};
  float sheetW{0};
  float sheetH{0};
  unsigned used{0};     // last use, for eviction
  unsigned gen{0};      // which load this is (0 once dropped); a late answer
                        // for another load is ignored
  Ptr<IImageLoadRequest> request;
  Ptr<IImageLoadListener> listener;
};

// Everything one <AstraSeekBar> draws, keyed by its root view.
struct SeekState {
  Ptr<IView> root;
  player::DrawLayer bar;
  Ptr<IView> thumbBox;  // clips the sheets to the tile
  ThumbSlot slots[2];
  player::TextSlot elapsed;
  player::TextSlot remaining;
  player::TextSlot target;
  player::TextSlot step;

  // Props, as JS last sent them.
  float positionSec{0};
  float durationSec{0};
  float previewSec{-1};
  float bufferedSec{-1};
  std::vector<float> ticks;
  std::string chapterTicks;
  std::string variant{"full"};
  bool focused{false};
  std::string targetLabel;
  std::string stepLabel;
  std::string thumbUrl;
  float thumbX{0}, thumbY{0}, thumbW{0}, thumbH{0};
  float thumbSheetW{0}, thumbSheetH{0};
  player::Palette palette;
  bool paletteLoaded{false};
  bool released{false};

  float focusT{0};  // 0 small marker, 1 large
  unsigned tick{0};
  std::vector<std::string> failed;
  std::string wantedUrl;  // the sheet the debounce will load

  player::PlayerAnim focusAnim;
  player::Timer loadTimer;
  player::LifecycleHook hook;

  Size size{0, 0};
  bool parked{false};
};

// Native view manager for <AstraSeekBar>; see src/AstraSeekBarSpec.ts.
struct AstraSeekBarViewManager
    : apmf::ApmfBase<AstraSeekBarViewManager, IViewManager, IPropsDelegate,
                     ILayoutDelegate, IContextDelegate> {
  AstraSeekBarViewManager(View<IViewModule> viewModule,
                          View<IGraphicsModule> graphicsModule);

  Ptr<IView> makeView();
  Ptr<IPropsRegistry> registerProps(View<IPropsRegistryBuilder> builder);
  void updateProps(View<IView> view, View<IJsObject> props);
  void updateLayout(View<IView> view, View<ILayout> layout);
  void updateContext(View<IContext> context);

  // Called from the image listeners this manager installs. `gen` is the
  // load's number, so an answer for a load since dropped is ignored.
  void onImageLoaded(IView* key, std::string const& url, unsigned gen,
                     View<SeekImage> image);
  void onImageFailed(IView* key, std::string const& url, unsigned gen);

 private:
  struct Geometry;
  Geometry geometry(SeekState const& s) const;
  void layout(SeekState& s);
  void layoutThumb(SeekState& s, Geometry const& g);
  void drawBar(SeekState& s, View<ICanvas> canvas);
  void syncThumb(SeekState& s);
  void loadSheet(SeekState& s);
  void dropSheets(SeekState& s);
  void setFocused(SeekState& s, bool focused);
  void onMounted(IView* key);
  void onUnmounted(IView* key);

  Ptr<IViewModule> viewModule_;
  Ptr<IGraphicsModule> graphicsModule_;
  Ptr<IContext> context_;
  player::Painter painter_;
  player::ViewStates<SeekState> states_;
  unsigned loadGen_{0};  // numbers every load this manager starts
};

}  // namespace astrahome
