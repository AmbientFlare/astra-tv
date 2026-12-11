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

// Palette keys this view reads (see PlayerDraw.h for the prop format):
//   rowSurface    the resting button
//   focusFill, focusRing, focusRingWidth   the focused button (the app's
//                 focus look)
//   textPrimary   icons, the skip step number and the label under the focus

namespace astrahome {

using namespace apmf::iface::com::amazon::kepler::uitoolkit::react;

struct ButtonItem {
  std::string id;
  std::string label;
};

// Everything one <AstraPlayerButtons> draws, keyed by its root view.
struct ButtonsState {
  Ptr<IView> root;
  player::DrawLayer layer;
  player::TextSlot label;
  player::TextSlot stepBack;
  player::TextSlot stepForward;

  // Props, as JS last sent them.
  std::string encoded;
  std::vector<ButtonItem> items;
  int focusIndex{-1};
  bool paused{false};
  int seekStepSec{0};
  player::Palette palette;
  bool paletteLoaded{false};

  player::LifecycleHook hook;
  Size size{0, 0};
  bool parked{false};
};

// Native view manager for <AstraPlayerButtons>; see
// src/AstraPlayerButtonsSpec.ts.
struct AstraPlayerButtonsViewManager
    : apmf::ApmfBase<AstraPlayerButtonsViewManager, IViewManager,
                     IPropsDelegate, ILayoutDelegate, IContextDelegate> {
  AstraPlayerButtonsViewManager(View<IViewModule> viewModule,
                                View<IGraphicsModule> graphicsModule);

  Ptr<IView> makeView();
  Ptr<IPropsRegistry> registerProps(View<IPropsRegistryBuilder> builder);
  void updateProps(View<IView> view, View<IJsObject> props);
  void updateLayout(View<IView> view, View<ILayout> layout);
  void updateContext(View<IContext> context);

 private:
  struct Slot;
  std::vector<Slot> slots(ButtonsState const& s, float k) const;
  void layout(ButtonsState& s);
  void draw(ButtonsState& s, View<ICanvas> canvas);
  void onMounted(IView* key);
  void onUnmounted(IView* key);

  Ptr<IViewModule> viewModule_;
  Ptr<IGraphicsModule> graphicsModule_;
  Ptr<IContext> context_;
  player::Painter painter_;
  player::ViewStates<ButtonsState> states_;
};

}  // namespace astrahome
