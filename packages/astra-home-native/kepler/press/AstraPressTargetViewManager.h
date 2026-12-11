#pragma once

#include <chrono>
#include <cstdint>
#include <deque>
#include <memory>
#include <unordered_map>

#include <apmf/apmf_base.h>
#include <apmf/iface/com/amazon/apmf/ISubscription.h>
#include <apmf/iface/com/amazon/kepler/input/events/KeyCode.h>
#include <apmf/iface/com/amazon/kepler/input/events/KeyState.h>
#include <apmf/iface/com/amazon/kepler/input/events/KeyStateEvent.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/IGraphicsModule.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/ICommandDispatchDelegate.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IContext.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IContextDelegate.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IJsArray.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IJsObject.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/ILayout.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/ILayoutDelegate.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IMountDelegate.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IPropsDelegate.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IPropsRegistry.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IPropsRegistryBuilder.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IViewManager.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IAnimator.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IAnimatorListener.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IFocusChangeListener.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IFocusManager.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IUIKeyEvent.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IView.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IViewLifecycleListener.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IViewModule.h>
#include <apmf/ptr.h>
#include <apmf/string_view.h>

namespace astrahome {

using apmf::Ptr;
using apmf::View;
using namespace apmf::iface::com::amazon::kepler::uitoolkit::graphics;
using namespace apmf::iface::com::amazon::kepler::uitoolkit::react;
using namespace apmf::iface::com::amazon::kepler::uitoolkit::view;
using ISubscription = apmf::iface::com::amazon::apmf::ISubscription;

// Everything one <AstraPressTarget> owns, keyed by its root view.
struct PressState {
  Ptr<IView> root;
  bool focused{false};

  // Select went down while focused; it resolves on release or after a hold.
  bool armed{false};
  // The hold already sent a long press, so the release sends nothing.
  bool fired{false};
  std::chrono::steady_clock::time_point armedAt;

  // A one-shot timer: an animator that runs for the hold time.
  Ptr<IAnimator> animator;
  Ptr<IAnimatorListener> animatorListener;
  Ptr<ISubscription> animatorSubscription;
  std::uint32_t gen{0};

  Ptr<IFocusChangeListener> focusListener;
  Ptr<ISubscription> focusSubscription;
  Ptr<IViewLifecycleListener> lifecycleListener;
  Ptr<ISubscription> lifecycleSubscription;

  bool parked{false};

  // Least time between two moves up or down; 0 leaves them to the TV.
  int verticalPaceMs{0};
};

// Native view manager for <AstraPressTarget>; see src/AstraPressTargetSpec.ts.
struct AstraPressTargetViewManager
    : apmf::ApmfBase<AstraPressTargetViewManager, IViewManager,
                     IPropsDelegate, ILayoutDelegate, IContextDelegate,
                     IMountDelegate, ICommandDispatchDelegate> {
  AstraPressTargetViewManager(View<IViewModule> viewModule,
                              View<IGraphicsModule> graphicsModule);

  Ptr<IView> makeView();
  Ptr<IPropsRegistry> registerProps(View<IPropsRegistryBuilder> builder);
  void updateProps(View<IView> view, View<IJsObject> props);
  void updateLayout(View<IView> view, View<ILayout> layout);
  void updateContext(View<IContext> context);
  void mountChild(View<IView> parentView, View<IView> childView,
                  std::int32_t index);
  void unmountChild(View<IView> parentView, View<IView> childView,
                    std::int32_t index);
  void dispatchCommand(View<IView> view, apmf::StringView command,
                       View<IJsArray> args);

  // Called from the delegates and listeners this manager installs.
  bool onKey(IView* key, View<IUIKeyEvent> event);
  void onFocusChanged(IView* key, bool gained);
  void onHoldElapsed(IView* key, std::uint32_t gen);
  void onHoldFrame(IView* key, std::uint32_t gen);
  void onMounted(IView* key);
  void onUnmounted(IView* key);

 private:
  PressState* find(IView* key);
  void arm(PressState& s);
  void disarm(PressState& s);
  void stopTimer(PressState& s);
  void fireHold(PressState& s);
  void emit(PressState& s, char const* event);
  void emitString(PressState& s, char const* event, char const* key,
                  char const* value);
  void emitFlag(PressState& s, char const* event, char const* key,
                bool value);
  void park(IView* key);
  void sweepParked();

  Ptr<IViewModule> viewModule_;
  Ptr<IGraphicsModule> graphicsModule_;
  Ptr<IContext> context_;
  Ptr<IFocusManager> focusManager_;
  std::unordered_map<IView*, std::unique_ptr<PressState>> targets_;
  std::deque<IView*> parked_;
  // When UP or DOWN last went on to move focus, across every target: a move
  // lands on another target, which must count from the same moment.
  std::chrono::steady_clock::time_point lastVerticalAt_{};
};

}  // namespace astrahome
