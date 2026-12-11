#include "AstraPressTargetViewManager.h"

#include <algorithm>
#include <string>

#include <apmf/iface/com/amazon/apmf/MonotonicDuration.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IEventEmitter.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IFrame.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IJsObjectBuilder.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IPayloadDelegate.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IFocusDelegate.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IAnimationValue.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IAnimationValueBuilder.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IAnimatorBuilder.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IEventDelegate.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IFocusState.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IInterpolatorModule.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IUIAxisEvent.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IUIPointerEvent.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IViewContext.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IView2.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IViewDelegate.h>

namespace astrahome {

using MonotonicDuration = apmf::iface::com::amazon::apmf::MonotonicDuration;
using KeyCode = apmf::iface::com::amazon::kepler::input::events::KeyCode;
using KeyState = apmf::iface::com::amazon::kepler::input::events::KeyState;

namespace {

// Select held this long is a long press; released sooner, a press.
constexpr int kHoldMs = 500;
// Targets detached from the window wait here in case they are re-attached (a
// move); past this many, the oldest are freed.
constexpr std::size_t kMaxParked = 128;

// The root view's delegate: it sees each key before React Native does.
struct PressRootDelegate
    : apmf::ApmfBase<PressRootDelegate, IViewDelegate, IEventDelegate> {
  explicit PressRootDelegate(AstraPressTargetViewManager* manager)
      : manager_(manager) {}

  void onCreate(View<IView>, View<IViewContext>) {}
  bool dispatchPointerEvent(View<IView> view, View<IUIPointerEvent> event,
                            View<IEventDelegate> fallback) {
    return fallback->dispatchPointerEvent(view, event, fallback);
  }
  bool dispatchKeyEvent(View<IView> view, View<IUIKeyEvent> event,
                        View<IEventDelegate> fallback) {
    if (key_ && manager_->onKey(key_, event)) return true;
    return fallback->dispatchKeyEvent(view, event, fallback);
  }
  bool dispatchAxisEvent(View<IView> view, View<IUIAxisEvent> event,
                         View<IEventDelegate> fallback) {
    return fallback->dispatchAxisEvent(view, event, fallback);
  }

  AstraPressTargetViewManager* manager_;
  IView* key_{nullptr};
};

struct PressFocusListener
    : apmf::ApmfBase<PressFocusListener, IFocusChangeListener> {
  PressFocusListener(AstraPressTargetViewManager* manager, IView* key)
      : manager_(manager), key_(key) {}
  void onFocusChanged(View<IView>, bool gained) {
    manager_->onFocusChanged(key_, gained);
  }

  AstraPressTargetViewManager* manager_;
  IView* key_;
};

// Reports the end of the hold timer. On the device the end report does not
// arrive, so each frame also checks how long Select has been held.
struct PressTimerListener
    : apmf::ApmfBase<PressTimerListener, IAnimatorListener> {
  PressTimerListener(AstraPressTargetViewManager* manager, IView* key,
                     std::uint32_t gen)
      : manager_(manager), key_(key), gen_(gen) {}

  void onStart(View<IAnimator>) {}
  void onEnd(View<IAnimator>) { manager_->onHoldElapsed(key_, gen_); }
  void onCancel(View<IAnimator>) {}
  void onPause(View<IAnimator>) {}
  void onResume(View<IAnimator>) {}
  void onUpdate(View<IAnimator>) { manager_->onHoldFrame(key_, gen_); }

  AstraPressTargetViewManager* manager_;
  IView* key_;
  std::uint32_t gen_;
};

struct PressLifecycleListener
    : apmf::ApmfBase<PressLifecycleListener, IViewLifecycleListener> {
  PressLifecycleListener(AstraPressTargetViewManager* manager, IView* key)
      : manager_(manager), key_(key) {}

  void onMount(View<IView>) { manager_->onMounted(key_); }
  void onUnmount(View<IView>) { manager_->onUnmounted(key_); }

  AstraPressTargetViewManager* manager_;
  IView* key_;
};

// One string or one boolean, as an event's payload.
struct PressPayload : apmf::ApmfBase<PressPayload, IPayloadDelegate> {
  PressPayload(std::string key, std::string text)
      : key_(std::move(key)), text_(std::move(text)) {}
  PressPayload(std::string key, bool flag)
      : key_(std::move(key)), isFlag_(true), flag_(flag) {}

  Ptr<IJsObject> getPayload(View<IJsObjectBuilder> builder) {
    if (isFlag_) {
      builder->setBool(key_, flag_);
    } else {
      builder->setString(key_, text_);
    }
    return builder->build();
  }

  std::string key_;
  std::string text_;
  bool isFlag_{false};
  bool flag_{false};
};

}  // namespace

AstraPressTargetViewManager::AstraPressTargetViewManager(
    View<IViewModule> viewModule, View<IGraphicsModule> graphicsModule)
    : viewModule_(viewModule),
      graphicsModule_(graphicsModule),
      focusManager_(viewModule->makeFocusManager()) {}

void AstraPressTargetViewManager::updateContext(View<IContext> context) {
  context_ = context;
}

Ptr<IView> AstraPressTargetViewManager::makeView() {
  auto s = std::make_unique<PressState>();
  auto const rootDelegate = Ptr<PressRootDelegate>::Make(this);
  s->root = viewModule_->makeViewWithDelegate(rootDelegate);
  IView* const key = s->root.get();
  rootDelegate->key_ = key;
  // A focused card's ring sits outside the card, so the target must not clip.
  if (auto noClip = s->root.TryQueryInterface<IView2>()) {
    noClip->setContentClipping(false);
  }

  focusManager_->getFocusState()->setFocusable(s->root, true);
  s->focusListener = Ptr<PressFocusListener>::Make(this, key);
  s->focusSubscription =
      focusManager_->addFocusChangeListener(s->root, s->focusListener);
  s->lifecycleListener = Ptr<PressLifecycleListener>::Make(this, key);
  s->lifecycleSubscription = s->root->addLifecycleListener(s->lifecycleListener);

  // A freed target's address can be reused by a new one; the new one wins.
  parked_.erase(std::remove(parked_.begin(), parked_.end(), key),
                parked_.end());
  auto root = s->root;
  targets_[key] = std::move(s);
  return root;
}

Ptr<IPropsRegistry> AstraPressTargetViewManager::registerProps(
    View<IPropsRegistryBuilder> builder) {
  // Style and the focus props are base view props; the pace is its own.
  builder->doublePropWithDefault("verticalPaceMs", 0);
  return builder->build();
}

void AstraPressTargetViewManager::updateProps(View<IView> view,
                                              View<IJsObject> props) {
  PressState* s = find(view.get());
  if (!s) return;
  for (auto const& key : props->getAllKeys()) {
    // A prop JS stopped sending arrives as null: back to its default.
    bool const unset = props->isNull(key) || props->isUndefined(key);
    if (key == "verticalPaceMs") {
      s->verticalPaceMs =
          unset ? 0 : std::max(0, static_cast<int>(props->getDouble(key)));
    }
  }
}

void AstraPressTargetViewManager::updateLayout(View<IView> view,
                                               View<ILayout> newLayout) {
  auto const frame = newLayout->getContentFrame();
  view->setSize(frame->getSize());
}

void AstraPressTargetViewManager::mountChild(View<IView> parentView,
                                             View<IView> childView,
                                             std::int32_t index) {
  parentView->addChildAtIndex(childView, index);
}

void AstraPressTargetViewManager::unmountChild(View<IView> parentView,
                                               View<IView> childView,
                                               std::int32_t) {
  parentView->removeChild(childView);
}

// A screen hands focus back to a card with requestTVFocus, which the
// platform adds to <View> refs only; this target answers it as "focus".
void AstraPressTargetViewManager::dispatchCommand(View<IView> view,
                                                  apmf::StringView command,
                                                  View<IJsArray>) {
  PressState* s = find(view.get());
  if (!s || std::string(command.data(), command.size()) != "focus") return;
  auto const delegate = focusManager_->getFocusDelegate();
  delegate->requestFocus(view, nullptr, nullptr, delegate);
  // The focus listener is not reliable on every OS build, so the result of
  // the request is reported too; a repeat report is ignored.
  if (focusManager_->getFocusState()->isFocused(view)) {
    onFocusChanged(view.get(), true);
  }
}

PressState* AstraPressTargetViewManager::find(IView* key) {
  auto const it = targets_.find(key);
  return it == targets_.end() ? nullptr : it->second.get();
}

// ---- Focus and keys -------------------------------------------------------

void AstraPressTargetViewManager::onFocusChanged(IView* key, bool gained) {
  PressState* s = find(key);
  if (!s || s->focused == gained) return;
  s->focused = gained;
  // A hold that loses focus part-way sends nothing.
  if (!gained) disarm(*s);
  emitFlag(*s, "onFocusChange", "focused", gained);
}

bool AstraPressTargetViewManager::onKey(IView* key, View<IUIKeyEvent> event) {
  PressState* s = find(key);
  if (!s) return false;
  // Focus can leave without the listener hearing it; trust the live state.
  bool const focused = focusManager_->getFocusState()->isFocused(s->root);
  if (focused != s->focused) onFocusChanged(key, focused);
  if (!focused) return false;
  auto const state = event->getKeyStateEvent();
  if (!state) return false;
  std::string const code(state->keyCode().value);
  KeyState const phase = state->state();

  if (code == KeyCode::SELECT.value || code == KeyCode::ENTER.value ||
      code == KeyCode::OK.value) {
    // Press on release, as the rail does: acting on the press would move
    // focus before the release, which would then press the next target.
    if (phase == KeyState::DOWN && !s->armed) {
      arm(*s);
    } else if (phase == KeyState::UP) {
      // After a hold has sent its long press, the release sends nothing.
      bool const armed = s->armed;
      bool const fired = s->fired;
      disarm(*s);
      if (armed && !fired) emit(*s, "onPress");
    } else if (s->armed && !s->fired) {
      // Key repeat is a second route to the hold, beside the timer.
      auto const held = std::chrono::steady_clock::now() - s->armedAt;
      if (held >= std::chrono::milliseconds(kHoldMs)) fireHold(*s);
    }
    return true;
  }
  if (s->verticalPaceMs > 0 &&
      (code == KeyCode::UP.value || code == KeyCode::DOWN.value)) {
    // A held key repeats faster than a long grid draws. A press or repeat
    // that comes before the pace is up is dropped, so focus moves a row at a
    // time at a steady pace however fast the key repeats.
    if (phase == KeyState::UP) return false;
    auto const now = std::chrono::steady_clock::now();
    if (now - lastVerticalAt_ <
        std::chrono::milliseconds(s->verticalPaceMs)) {
      return true;
    }
    lastVerticalAt_ = now;
    return false;
  }
  if (code == KeyCode::MENU.value) {
    if (phase == KeyState::DOWN) {
      emitString(*s, "onLongPress", "reason", "menu");
    }
    return true;
  }
  return false;
}

void AstraPressTargetViewManager::arm(PressState& s) {
  stopTimer(s);
  s.armed = true;
  s.fired = false;
  s.armedAt = std::chrono::steady_clock::now();
  if (s.parked) return;

  auto const value = [this](float v) {
    auto const b = viewModule_->makeAnimationValueBuilder();
    b->floatValue(v);
    return b->build();
  };
  auto const builder = viewModule_->makeAnimatorBuilder();
  // Twice the hold, so frames keep coming past the moment a hold is due.
  builder->duration(MonotonicDuration{0, 2 * kHoldMs * 1000000});
  builder->interpolator(
      viewModule_->makeInterpolatorModule()->makeLinearInterpolator());
  builder->animationBounds(value(0), value(1));
  s.animator = builder->build();
  s.animatorListener =
      Ptr<PressTimerListener>::Make(this, s.root.get(), s.gen);
  s.animatorSubscription =
      s.animator->addAnimationListener(s.animatorListener);
  s.animator->start();
}

void AstraPressTargetViewManager::disarm(PressState& s) {
  stopTimer(s);
  s.armed = false;
  s.fired = false;
}

void AstraPressTargetViewManager::stopTimer(PressState& s) {
  // Stop listening and move the generation before cancelling, so the old
  // timer's end report cannot fire a hold.
  if (s.animatorSubscription) s.animatorSubscription->unsubscribe();
  s.animatorSubscription = nullptr;
  ++s.gen;
  if (s.animator) s.animator->cancel();
  s.animator = nullptr;
  s.animatorListener = nullptr;
}

void AstraPressTargetViewManager::onHoldElapsed(IView* key,
                                                std::uint32_t gen) {
  PressState* s = find(key);
  if (!s || gen != s->gen || !s->armed || s->fired) return;
  fireHold(*s);
}

void AstraPressTargetViewManager::onHoldFrame(IView* key, std::uint32_t gen) {
  PressState* s = find(key);
  if (!s || gen != s->gen || !s->armed || s->fired) return;
  auto const held = std::chrono::steady_clock::now() - s->armedAt;
  if (held >= std::chrono::milliseconds(kHoldMs)) fireHold(*s);
}

void AstraPressTargetViewManager::fireHold(PressState& s) {
  s.fired = true;
  emitString(s, "onLongPress", "reason", "hold");
}

void AstraPressTargetViewManager::emit(PressState& s, char const* event) {
  if (!context_) return;
  auto const emitter = context_->getEventEmitter();
  if (!emitter) return;
  emitter->emit(s.root, event);
}

void AstraPressTargetViewManager::emitString(PressState& s, char const* event,
                                             char const* key,
                                             char const* value) {
  if (!context_) return;
  auto const emitter = context_->getEventEmitter();
  if (!emitter) return;
  emitter->emitWithPayload(
      s.root, event, Ptr<PressPayload>::Make(key, std::string(value)));
}

void AstraPressTargetViewManager::emitFlag(PressState& s, char const* event,
                                           char const* key, bool value) {
  if (!context_) return;
  auto const emitter = context_->getEventEmitter();
  if (!emitter) return;
  emitter->emitWithPayload(s.root, event,
                           Ptr<PressPayload>::Make(key, value));
}

// ---- Lifetime -------------------------------------------------------------

void AstraPressTargetViewManager::onMounted(IView* key) {
  PressState* s = find(key);
  if (!s) return;
  // A listener added before the view joined the window may never be called.
  if (s->focusSubscription) s->focusSubscription->unsubscribe();
  s->focusSubscription =
      focusManager_->addFocusChangeListener(s->root, s->focusListener);
  if (!s->parked) return;
  s->parked = false;
  parked_.erase(std::remove(parked_.begin(), parked_.end(), key),
                parked_.end());
}

void AstraPressTargetViewManager::onUnmounted(IView* key) { park(key); }

void AstraPressTargetViewManager::park(IView* key) {
  PressState* s = find(key);
  if (!s || s->parked) return;
  s->parked = true;
  disarm(*s);
  s->focused = false;
  parked_.push_back(key);
  sweepParked();
}

void AstraPressTargetViewManager::sweepParked() {
  while (parked_.size() > kMaxParked) {
    IView* const key = parked_.front();
    parked_.pop_front();
    auto const it = targets_.find(key);
    if (it == targets_.end()) continue;
    auto& s = *it->second;
    if (s.lifecycleSubscription) s.lifecycleSubscription->unsubscribe();
    if (s.focusSubscription) s.focusSubscription->unsubscribe();
    if (s.animatorSubscription) s.animatorSubscription->unsubscribe();
    targets_.erase(it);
  }
}

}  // namespace astrahome
