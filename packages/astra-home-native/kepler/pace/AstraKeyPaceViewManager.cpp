#include "AstraKeyPaceViewManager.h"

#include <algorithm>

#include <apmf/iface/com/amazon/apmf/ISubscription.h>
#include <apmf/iface/com/amazon/kepler/input/events/KeyCode.h>
#include <apmf/iface/com/amazon/kepler/input/events/KeyState.h>
#include <apmf/iface/com/amazon/kepler/input/events/KeyStateEvent.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IFrame.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IEventDelegate.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IUIAxisEvent.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IUIKeyEvent.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IUIPointerEvent.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IViewContext.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IViewDelegate.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IViewLifecycleListener.h>

namespace astrahome {

using ISubscription = apmf::iface::com::amazon::apmf::ISubscription;
using KeyCode = apmf::iface::com::amazon::kepler::input::events::KeyCode;
using KeyState = apmf::iface::com::amazon::kepler::input::events::KeyState;

namespace {

// The box's view delegate: it sees each key on its way to the focused view
// inside the box, before any view inside does.
struct KeyPaceDelegate
    : apmf::ApmfBase<KeyPaceDelegate, IViewDelegate, IEventDelegate> {
  explicit KeyPaceDelegate(std::shared_ptr<KeyPaceState> state)
      : pace(std::move(state)) {}

  void onCreate(View<IView>, View<IViewContext>) {}
  bool dispatchPointerEvent(View<IView> view, View<IUIPointerEvent> event,
                            View<IEventDelegate> fallback) {
    return fallback->dispatchPointerEvent(view, event, fallback);
  }
  bool dispatchAxisEvent(View<IView> view, View<IUIAxisEvent> event,
                         View<IEventDelegate> fallback) {
    return fallback->dispatchAxisEvent(view, event, fallback);
  }
  bool dispatchKeyEvent(View<IView> view, View<IUIKeyEvent> event,
                        View<IEventDelegate> fallback) {
    if (tooSoon(event)) return true;
    return fallback->dispatchKeyEvent(view, event, fallback);
  }

  // A press or repeat of UP or DOWN that comes before the pace is up.
  bool tooSoon(View<IUIKeyEvent> event) {
    if (pace->paceMs <= 0) return false;
    auto const state = event->getKeyStateEvent();
    if (!state) return false;
    std::string const code(state->keyCode().value);
    if (code != KeyCode::UP.value && code != KeyCode::DOWN.value) return false;
    KeyState const phase = state->state();
    if (phase != KeyState::DOWN && phase != KeyState::REPEAT) return false;
    auto const now = std::chrono::steady_clock::now();
    if (now - pace->lastMoveAt < std::chrono::milliseconds(pace->paceMs)) {
      return true;
    }
    pace->lastMoveAt = now;
    return false;
  }

  std::shared_ptr<KeyPaceState> pace;
  Ptr<ISubscription> lifecycle;
};

// A box that leaves the window is let go of; its pace stays with its view,
// whose delegate it is, should the view come back.
struct KeyPaceLifecycle
    : apmf::ApmfBase<KeyPaceLifecycle, IViewLifecycleListener> {
  KeyPaceLifecycle(AstraKeyPaceViewManager* manager, IView* key)
      : manager_(manager), key_(key) {}
  void onMount(View<IView>) {}
  void onUnmount(View<IView>) { manager_->forget(key_); }

  AstraKeyPaceViewManager* manager_;
  IView* key_;
};

}  // namespace

AstraKeyPaceViewManager::AstraKeyPaceViewManager(
    View<IViewModule> viewModule, View<IGraphicsModule>)
    : viewModule_(viewModule) {}

void AstraKeyPaceViewManager::updateContext(View<IContext>) {}

Ptr<IView> AstraKeyPaceViewManager::makeView() {
  auto const pace = std::make_shared<KeyPaceState>();
  auto const delegate = Ptr<KeyPaceDelegate>::Make(pace);
  auto view = viewModule_->makeViewWithDelegate(delegate);
  IView* const key = view.get();
  delegate->lifecycle = view->addLifecycleListener(
      Ptr<KeyPaceLifecycle>::Make(this, key));
  boxes_[key] = pace;
  return view;
}

Ptr<IPropsRegistry> AstraKeyPaceViewManager::registerProps(
    View<IPropsRegistryBuilder> builder) {
  builder->doublePropWithDefault("verticalPaceMs", 0);
  return builder->build();
}

void AstraKeyPaceViewManager::updateProps(View<IView> view,
                                          View<IJsObject> props) {
  auto const it = boxes_.find(view.get());
  if (it == boxes_.end()) return;
  for (auto const& key : props->getAllKeys()) {
    if (key != "verticalPaceMs") continue;
    // A prop JS stopped sending arrives as null: back to no pace.
    bool const unset = props->isNull(key) || props->isUndefined(key);
    it->second->paceMs =
        unset ? 0 : std::max(0, static_cast<int>(props->getDouble(key)));
  }
}

void AstraKeyPaceViewManager::updateLayout(View<IView> view,
                                           View<ILayout> newLayout) {
  auto const frame = newLayout->getContentFrame();
  view->setSize(frame->getSize());
}

void AstraKeyPaceViewManager::mountChild(View<IView> parentView,
                                         View<IView> childView,
                                         std::int32_t index) {
  parentView->addChildAtIndex(childView, index);
}

void AstraKeyPaceViewManager::unmountChild(View<IView> parentView,
                                           View<IView> childView,
                                           std::int32_t) {
  parentView->removeChild(childView);
}

void AstraKeyPaceViewManager::forget(IView* key) { boxes_.erase(key); }

}  // namespace astrahome
