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

namespace astrahome {

using namespace apmf::iface::com::amazon::kepler::uitoolkit::react;

// Everything one <AstraPlayerChrome> draws, keyed by its root view.
struct ChromeState {
  Ptr<IView> root;
  player::DrawLayer top;
  player::DrawLayer bottom;
  player::DrawLayer pill;
  player::TextSlot title;
  player::TextSlot subtitle;
  player::TextSlot status;
  player::TextSlot clock;
  player::TextSlot pillText;

  // Props, as JS last sent them.
  std::string titleText;
  std::string subtitleText;
  std::string statusText;
  bool showTop{false};
  bool showBottom{false};
  std::string holdKind;
  float holdFillMs{0};
  std::string holdLabel;
  std::string notice;
  player::Palette palette;
  bool paletteLoaded{false};

  // What is drawn. `pillMode` is 'h' for the hold, 'n' for the notice and
  // 0 for nothing; it stays while the pill fades out.
  char pillMode{0};
  std::string pillLabel;
  std::string pillIcon;
  float pillW{0};
  float topT{0};
  float bottomT{0};
  float pillT{0};
  float holdFill{0};
  std::string clockText;
  bool settled{false};  // the first props were applied without a fade

  player::PlayerAnim topAnim;
  player::PlayerAnim bottomAnim;
  player::PlayerAnim pillAnim;
  player::PlayerAnim fillAnim;
  player::Timer clockTimer;
  player::LifecycleHook hook;

  Size size{0, 0};
  bool parked{false};
};

// Native view manager for <AstraPlayerChrome>; see
// src/AstraPlayerChromeSpec.ts.
struct AstraPlayerChromeViewManager
    : apmf::ApmfBase<AstraPlayerChromeViewManager, IViewManager,
                     IPropsDelegate, ILayoutDelegate, IContextDelegate> {
  AstraPlayerChromeViewManager(View<IViewModule> viewModule,
                               View<IGraphicsModule> graphicsModule);

  Ptr<IView> makeView();
  Ptr<IPropsRegistry> registerProps(View<IPropsRegistryBuilder> builder);
  void updateProps(View<IView> view, View<IJsObject> props);
  void updateLayout(View<IView> view, View<ILayout> layout);
  void updateContext(View<IContext> context);

 private:
  void layout(ChromeState& s);
  void layoutTop(ChromeState& s, float k);
  void layoutPill(ChromeState& s, float k);
  void applyBands(ChromeState& s);
  void applyPill(ChromeState& s);
  void fadeBand(ChromeState& s, bool top, bool on);
  void fadePill(ChromeState& s, bool on);
  void startHoldFill(ChromeState& s);
  void drawBand(ChromeState& s, View<ICanvas> canvas, bool top);
  void drawPill(ChromeState& s, View<ICanvas> canvas);
  void refreshClock(ChromeState& s);
  void scheduleClock(ChromeState& s);
  void onMounted(IView* key);
  void onUnmounted(IView* key);

  Ptr<IViewModule> viewModule_;
  Ptr<IGraphicsModule> graphicsModule_;
  Ptr<IContext> context_;
  player::Painter painter_;
  player::ViewStates<ChromeState> states_;
};

}  // namespace astrahome
