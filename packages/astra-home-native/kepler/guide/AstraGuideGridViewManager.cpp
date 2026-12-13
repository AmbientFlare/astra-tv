#include "AstraGuideGridViewManager.h"

#include <algorithm>
#include <cmath>
#include <cstdlib>
#include <functional>
#include <iterator>
#include <unordered_set>
#include <utility>

#include <apmf/array.h>
#include <apmf/iface/com/amazon/kepler/input/events/KeyCode.h>
#include <apmf/iface/com/amazon/kepler/input/events/KeyState.h>
#include <apmf/iface/com/amazon/kepler/input/events/KeyStateEvent.h>
#include <apmf/iface/com/amazon/kepler/ucc/v1_0/common/Role.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/FontSlant.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/FontWeight.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/FontWidth.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/IAttributedText.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/IDrawableLayerDelegate.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/IFontStyle.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/ILayer.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/IPaint.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/IParagraphStyleBuilder.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/ISpan.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/ITextLayoutBuilder.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/ITextStyleBuilder.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/PaintStyle.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/Rect.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IEventEmitter.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IFrame.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IJsObjectBuilder.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IPayloadDelegate.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IAccessibilityContext.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IAccessibilityDelegate.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/Fit.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IEventDelegate.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IFocusDelegate.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IFocusState.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IImageLoadListener.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IImageLoader.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IUIAxisEvent.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IUIPointerEvent.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IViewContext.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IViewDelegate.h>
#include <apmf/string.h>

namespace astrahome {

using Role = apmf::iface::com::amazon::kepler::ucc::v1_0::common::Role;
using KeyCode = apmf::iface::com::amazon::kepler::input::events::KeyCode;
using KeyState = apmf::iface::com::amazon::kepler::input::events::KeyState;

namespace {

constexpr double kSlot = 30 * 60 * 1000;
constexpr double kWindow = 6 * kSlot;
constexpr float kChannelWidth = 90;
constexpr float kRowHeight = 32;
constexpr float kRulerHeight = 20;
constexpr float kPadding = 6;
constexpr float kLogoSize = 18;
constexpr int kRowPrefetch = 2;
constexpr std::size_t kTextCacheLimit = 256;
constexpr std::size_t kParkedLimit = 2;

Color const kBackground{0.043f, 0.051f, 0.071f, 1};
Color const kRuler{0.091f, 0.108f, 0.143f, 1};
Color const kChannel{0.072f, 0.086f, 0.117f, 1};
Color const kProgram{0.101f, 0.119f, 0.153f, 1};
Color const kGap{0.065f, 0.076f, 0.102f, 1};
Color const kText{1, 1, 1, 1};
Color const kMuted{0.65f, 0.69f, 0.75f, 1};

Color parseAccent(std::string const& value) {
  if (value.size() == 7 && value.front() == '#') {
    char* tail = nullptr;
    auto const rgb = std::strtoul(value.c_str() + 1, &tail, 16);
    if (tail == value.c_str() + value.size()) {
      return {static_cast<float>((rgb >> 16) & 255) / 255,
              static_cast<float>((rgb >> 8) & 255) / 255,
              static_cast<float>(rgb & 255) / 255, 1};
    }
  }
  return {0.48f, 0.38f, 1, 1};
}

std::vector<std::string> split(std::string const& text, char separator) {
  std::vector<std::string> result;
  std::size_t start = 0;
  while (true) {
    auto const end = text.find(separator, start);
    result.push_back(text.substr(start, end == std::string::npos
                                           ? std::string::npos : end - start));
    if (end == std::string::npos) return result;
    start = end + 1;
  }
}

double number(std::string const& text) {
  char* tail = nullptr;
  double const value = std::strtod(text.c_str(), &tail);
  return tail != text.c_str() && *tail == '\0' && std::isfinite(value) ? value : 0;
}

float scale(GuideState const& state) {
  return state.dpWidth > 0 && state.size.width > 0
             ? static_cast<float>(state.size.width / state.dpWidth) : 1.0f;
}

int visibleRows(GuideState const& state) {
  return std::max(1, static_cast<int>(
      std::floor((state.size.height / scale(state) - kRulerHeight) / kRowHeight)));
}

double slotAt(double time) { return std::floor(time / kSlot) * kSlot; }

GuideCellData const* currentCell(GuideState const& state) {
  if (state.channels.empty()) return nullptr;
  auto const& cells = state.channels[state.row].cells;
  auto const cell = std::upper_bound(cells.begin(), cells.end(), state.anchor,
      [](double time, GuideCellData const& candidate) { return time < candidate.start; });
  if (cell == cells.begin()) return nullptr;
  auto const& previous = *std::prev(cell);
  return state.anchor < previous.end ? &previous : nullptr;
}

struct RootDelegate : apmf::ApmfBase<RootDelegate, IViewDelegate, IEventDelegate> {
  explicit RootDelegate(AstraGuideGridViewManager* manager) : manager(manager) {}
  void onCreate(View<IView>, View<IViewContext>) {}
  bool dispatchPointerEvent(View<IView> view, View<IUIPointerEvent> event,
                            View<IEventDelegate> fallback) {
    return fallback->dispatchPointerEvent(view, event, fallback);
  }
  bool dispatchKeyEvent(View<IView> view, View<IUIKeyEvent> event,
                        View<IEventDelegate> fallback) {
    return manager->onKey(view.get(), event) ||
           fallback->dispatchKeyEvent(view, event, fallback);
  }
  bool dispatchAxisEvent(View<IView> view, View<IUIAxisEvent> event,
                         View<IEventDelegate> fallback) {
    return fallback->dispatchAxisEvent(view, event, fallback);
  }
  AstraGuideGridViewManager* manager;
};

struct CanvasDelegate : apmf::ApmfBase<CanvasDelegate, IViewDelegate> {
  explicit CanvasDelegate(Ptr<IDrawableLayer> layer) : layer(std::move(layer)) {}
  void onCreate(View<IView>, View<IViewContext> context) {
    auto const attachment = context->getAttachmentLayer();
    if (attachment) attachment->addChild(layer);
  }
  Ptr<IDrawableLayer> layer;
};

struct Drawable : apmf::ApmfBase<Drawable, IDrawableLayerDelegate> {
  Drawable(AstraGuideGridViewManager* manager, IView* key) : manager(manager), key(key) {}
  void onDraw(View<ICanvas> canvas, View<IDrawableLayer>) { manager->draw(key, canvas); }
  AstraGuideGridViewManager* manager;
  IView* key;
};

struct FocusListener : apmf::ApmfBase<FocusListener, IFocusChangeListener> {
  explicit FocusListener(AstraGuideGridViewManager* manager) : manager(manager) {}
  void onFocusChanged(View<IView> view, bool focused) { manager->onFocus(view.get(), focused); }
  AstraGuideGridViewManager* manager;
};

struct LifecycleListener : apmf::ApmfBase<LifecycleListener, IViewLifecycleListener> {
  explicit LifecycleListener(AstraGuideGridViewManager* manager) : manager(manager) {}
  void onMount(View<IView> view) { manager->onMount(view.get()); }
  void onUnmount(View<IView> view) { manager->onUnmount(view.get()); }
  AstraGuideGridViewManager* manager;
};

struct GuideAccessibility : apmf::ApmfBase<GuideAccessibility, IAccessibilityDelegate> {
  GuideAccessibility(AstraGuideGridViewManager* manager, IView* key) : manager(manager), key(key) {}
  void build(View<IAccessibilityContext> context, View<IAccessibilityDelegate> fallback) {
    if (fallback) fallback->build(context, fallback);
    std::vector<apmf::String> names;
    names.emplace_back(manager->label(key));
    context->setNames(names);
    context->setRole(Role::BUTTON);
  }
  void clear(View<IAccessibilityContext> context, View<IAccessibilityDelegate> fallback) {
    if (fallback) fallback->clear(context, fallback);
  }
  AstraGuideGridViewManager* manager;
  IView* key;
};

struct Payload : apmf::ApmfBase<Payload, IPayloadDelegate> {
  explicit Payload(std::function<void(View<IJsObjectBuilder>)> fields)
      : fields(std::move(fields)) {}
  Ptr<IJsObject> getPayload(View<IJsObjectBuilder> builder) {
    fields(builder);
    return builder->build();
  }
  std::function<void(View<IJsObjectBuilder>)> fields;
};

struct LogoListener : apmf::ApmfBase<LogoListener, IImageLoadListener> {
  explicit LogoListener(Ptr<IImageView> view) : view(std::move(view)) {}
  void onStart(View<IImageLoadRequest>) {}
  void onProgress(View<IImageLoadRequest>, float) {}
  void onSuccess(View<IImageLoadRequest>, View<IImage> image) {
    // A detached row owns a different view, so a late load cannot show up
    // beside another channel.
    view->setImage(image);
  }
  void onFailure(View<IImageLoadRequest>, ImageLoadError const&) {}
  void onCanceled(View<IImageLoadRequest>) {}
  void onPrefetchComplete(View<IImageLoadRequest>) {}
  Ptr<IImageView> view;
};

}  // namespace

AstraGuideGridViewManager::AstraGuideGridViewManager(
    View<IViewModule> viewModule, View<IGraphicsModule> graphicsModule)
    : viewModule_(viewModule), graphicsModule_(graphicsModule),
      accessibility_(viewModule->makeAccessibilityService()),
      focusManager_(viewModule->makeFocusManager()) {}

Ptr<IView> AstraGuideGridViewManager::makeView() {
  auto state = std::make_unique<GuideState>();
  state->root = viewModule_->makeViewWithDelegate(Ptr<RootDelegate>::Make(this));
  IView* const key = state->root.get();
  state->layer = graphicsModule_->makeDrawableLayer(Ptr<Drawable>::Make(this, key));
  state->canvasView = viewModule_->makeViewWithDelegate(Ptr<CanvasDelegate>::Make(state->layer));
  state->root->addChild(state->canvasView);
  auto const focus = focusManager_->getFocusState();
  focus->setFocusable(state->root, true);
  focus->setFocusable(state->canvasView, false);
  state->focusListener = Ptr<FocusListener>::Make(this);
  state->lifecycleListener = Ptr<LifecycleListener>::Make(this);
  state->lifecycleSubscription = state->root->addLifecycleListener(state->lifecycleListener);
  if (accessibility_) {
    accessibility_->setDelegate(state->root, Ptr<GuideAccessibility>::Make(this, key));
  }
  auto const view = state->root;
  states_[key] = std::move(state);
  return view;
}

Ptr<IPropsRegistry> AstraGuideGridViewManager::registerProps(View<IPropsRegistryBuilder> builder) {
  for (auto const* name : {"channelsData", "cellsData", "timeLabelsData", "initialChannelId"}) {
    builder->stringPropWithDefault(name, "");
  }
  builder->stringPropWithDefault("accent", "#7B61FF");
  for (auto const* name : {"windowStart", "windowEnd", "now", "dpWidth"}) {
    builder->doublePropWithDefault(name, 0);
  }
  return builder->build();
}

void AstraGuideGridViewManager::updateContext(View<IContext> context) { context_ = context; }

GuideState* AstraGuideGridViewManager::find(IView* key) {
  auto const found = states_.find(key);
  return found == states_.end() ? nullptr : found->second.get();
}

void AstraGuideGridViewManager::updateProps(View<IView> view, View<IJsObject> props) {
  auto* state = find(view.get());
  if (!state) return;
  bool rowsChanged = false;
  bool labelsChanged = false;
  for (auto const& key : props->getAllKeys()) {
    bool const unset = props->isNull(key) || props->isUndefined(key);
    auto const stringValue = [&]() {
      return unset ? std::string() : std::string(props->getString(key));
    };
    auto const doubleValue = [&]() { return unset ? 0.0 : props->getDouble(key); };
    if (key == "channelsData") {
      state->channelsText = stringValue();
      rowsChanged = true;
    } else if (key == "cellsData") {
      state->cellsText = stringValue();
      rowsChanged = true;
    } else if (key == "timeLabelsData") {
      state->labelsText = stringValue();
      labelsChanged = true;
    } else if (key == "initialChannelId") {
      auto const id = stringValue();
      if (state->initialChannelId != id) state->initialChannelFound = false;
      state->initialChannelId = id;
      rowsChanged = true;
    } else if (key == "accent") {
      state->accent = stringValue();
    } else if (key == "windowStart") {
      state->minTime = doubleValue();
    } else if (key == "windowEnd") {
      state->maxTime = doubleValue();
    } else if (key == "now") {
      state->now = doubleValue();
    } else if (key == "dpWidth") {
      state->dpWidth = doubleValue();
      state->textCache.clear();
    }
  }
  if (rowsChanged) parseRows(*state);
  if (labelsChanged) parseLabels(*state);
  updateCursor(*state);
  if (state->focused && rowsChanged) emitCell(*state, "onFocusProgram");
  requireRange(*state);
}

void AstraGuideGridViewManager::updateLayout(View<IView> view, View<ILayout> layout) {
  auto* state = find(view.get());
  if (!state) return;
  state->size = layout->getContentFrame()->getSize();
  view->setSize(state->size);
  state->canvasView->setOffset({0, 0});
  state->canvasView->setSize(state->size);
  state->layer->setSize(state->size);
  state->textCache.clear();
  updateCursor(*state);
  requireRange(*state);
}

void AstraGuideGridViewManager::dispatchCommand(View<IView> view,
                                                apmf::StringView command,
                                                View<IJsArray>) {
  if (std::string(command.data(), command.size()) != "focus" || !find(view.get())) return;
  auto const delegate = focusManager_->getFocusDelegate();
  delegate->requestFocus(view, nullptr, nullptr, delegate);
  if (focusManager_->getFocusState()->isFocused(view)) onFocus(view.get(), true);
}

void AstraGuideGridViewManager::parseRows(GuideState& state) {
  auto const selected = state.channels.empty() ? std::string() : state.channels[state.row].id;
  state.channels.clear();
  std::unordered_map<std::string, int> channelIndex;
  for (auto const& line : split(state.channelsText, '\n')) {
    auto const fields = split(line, '\t');
    if (fields.size() < 3 || fields[0].empty()) continue;
    if (!channelIndex.emplace(fields[0], state.channels.size()).second) continue;
    state.channels.push_back({fields[0], fields[1].empty() ? fields[2]
                              : fields[1] + "  " + fields[2],
                              fields.size() > 3 ? fields[3] : "", {}});
  }
  for (auto const& line : split(state.cellsText, '\n')) {
    auto const fields = split(line, '\t');
    if (fields.size() != 6 || fields[1].empty()) continue;
    auto const channel = channelIndex.find(fields[0]);
    if (channel == channelIndex.end()) continue;
    auto const start = number(fields[2]);
    auto const end = number(fields[3]);
    if (end <= start) continue;
    state.channels[channel->second].cells.push_back({fields[1], fields[4], start, end, fields[5] == "1"});
  }
  for (auto& channel : state.channels) {
    std::stable_sort(channel.cells.begin(), channel.cells.end(),
                     [](auto const& a, auto const& b) { return a.start < b.start; });
  }
  auto const initial = channelIndex.find(state.initialChannelId);
  if (!state.initialChannelFound && initial != channelIndex.end()) {
    state.row = initial->second;
    state.initialChannelFound = true;
  } else {
    auto const preferred = channelIndex.find(selected);
    state.row = preferred == channelIndex.end() ? 0 : preferred->second;
  }
}

void AstraGuideGridViewManager::parseLabels(GuideState& state) {
  state.labels.clear();
  for (auto const& line : split(state.labelsText, '\n')) {
    auto const fields = split(line, '\t');
    if (fields.size() == 2 && !fields[1].empty()) {
      state.labels.emplace_back(number(fields[0]), fields[1]);
    }
  }
}

void AstraGuideGridViewManager::updateCursor(GuideState& state) {
  int const count = static_cast<int>(state.channels.size());
  auto const rows = visibleRows(state);
  state.row = std::clamp(state.row, 0, std::max(0, count - 1));
  state.top = std::clamp(state.top, 0, std::max(0, count - rows));
  state.top = std::clamp(state.top, std::max(0, state.row - rows + 1), state.row);

  if (state.maxTime > state.minTime) {
    if (state.anchor == 0) state.anchor = state.now;
    state.anchor = std::clamp(state.anchor, state.minTime, state.maxTime - 1);
    double const lastStart = std::max(state.minTime, state.maxTime - kWindow);
    state.viewStart = std::clamp(state.viewStart, state.minTime, lastStart);
    if (state.anchor < state.viewStart) {
      state.viewStart = std::max(state.minTime, slotAt(state.anchor));
    } else if (state.anchor >= state.viewStart + kWindow) {
      state.viewStart = std::min(lastStart, slotAt(state.anchor) + kSlot - kWindow);
    }
  }
  layoutLogos(state);
  state.layer->invalidate();
}

void AstraGuideGridViewManager::removeLogo(GuideState& state, GuideLogo& logo) {
  if (logo.request) logo.request->tryCancel();
  state.root->removeChild(logo.view);
}

void AstraGuideGridViewManager::layoutLogos(GuideState& state) {
  if (state.parked || state.size.height <= 0) return;
  auto const k = scale(state);
  auto const last = std::min(static_cast<int>(state.channels.size()),
                             state.top + visibleRows(state));
  std::unordered_set<std::string> visible;
  for (int row = state.top; row < last; ++row) {
    auto const& channel = state.channels[row];
    if (channel.logoUrl.empty()) continue;
    visible.insert(channel.id);
    auto existing = state.logos.find(channel.id);
    if (existing != state.logos.end() && existing->second.url != channel.logoUrl) {
      removeLogo(state, existing->second);
      state.logos.erase(existing);
      existing = state.logos.end();
    }
    if (existing == state.logos.end()) {
      auto const view = viewModule_->makeImageView();
      view->setFit(Fit::CONTAIN);
      focusManager_->getFocusState()->setFocusable(view, false);
      state.root->addChild(view);
      auto request = viewModule_->makeImageLoader()->load(
          channel.logoUrl, Ptr<LogoListener>::Make(view), nullptr);
      existing = state.logos.emplace(channel.id,
          GuideLogo{channel.logoUrl, view, std::move(request)}).first;
    }
    auto const logo = existing->second.view;
    auto const y = kRulerHeight + (row - state.top) * kRowHeight +
                   (kRowHeight - kLogoSize) / 2;
    logo->setOffset({kPadding * k, y * k});
    logo->setSize({kLogoSize * k, kLogoSize * k});
  }
  for (auto it = state.logos.begin(); it != state.logos.end();) {
    if (visible.find(it->first) == visible.end()) {
      removeLogo(state, it->second);
      it = state.logos.erase(it);
    } else {
      ++it;
    }
  }
}

void AstraGuideGridViewManager::moveTime(GuideState& state, int direction) {
  auto const cell = currentCell(state);
  if (!cell || cell->gap) {
    state.anchor += direction * kSlot;
  } else if (direction > 0) {
    state.anchor = cell->end;
  } else {
    state.anchor = cell->start - 1;
  }
}

bool AstraGuideGridViewManager::onKey(IView* key, View<IUIKeyEvent> event) {
  auto* state = find(key);
  if (!state || state->channels.empty() || !focusManager_->getFocusState()->isFocused(state->root)) return false;
  if (!state->focused) onFocus(key, true);
  auto const input = event->getKeyStateEvent();
  if (!input) return false;
  auto const code = input->keyCode().value;
  auto const phase = input->state();
  bool const down = phase == KeyState::DOWN;
  bool const move = down || phase == KeyState::REPEAT;
  if (code == KeyCode::SELECT.value || code == KeyCode::ENTER.value || code == KeyCode::OK.value) {
    // On release, as in the rail: acting on the press lets the release
    // land on the first button of whatever opens next.
    if (down) {
      state->selectArmed = true;
    } else if (phase == KeyState::UP && state->selectArmed) {
      state->selectArmed = false;
      auto const cell = currentCell(*state);
      if (cell && !cell->gap) emitCell(*state, "onSelectProgram");
    }
    return true;
  }
  if (code == KeyCode::UP.value || code == KeyCode::DOWN.value) {
    if (!move) return true;
    if (code == KeyCode::UP.value && state->row == 0) {
      if (down) emitExit(*state, "up");
      return true;
    }
    state->row += code == KeyCode::UP.value ? -1 : 1;
  } else if (code == KeyCode::LEFT.value || code == KeyCode::RIGHT.value) {
    if (!move) return true;
    auto const cell = currentCell(*state);
    if (code == KeyCode::LEFT.value && (state->anchor <= state->minTime ||
         (cell && cell->start <= state->minTime && !cell->gap))) {
      if (down) emitExit(*state, "left");
      return true;
    }
    moveTime(*state, code == KeyCode::LEFT.value ? -1 : 1);
  } else {
    return false;
  }
  updateCursor(*state);
  if (accessibility_) accessibility_->invalidate(state->root);
  emitCell(*state, "onFocusProgram");
  requireRange(*state);
  return true;
}

void AstraGuideGridViewManager::emitCell(GuideState& state, char const* event) {
  if (!context_ || state.channels.empty()) return;
  auto const emitter = context_->getEventEmitter();
  if (!emitter) return;
  auto const cell = currentCell(state);
  emitter->emitWithPayload(state.root, event, Ptr<Payload>::Make(
      [cellId = cell ? cell->id : std::string(), row = state.row, time = state.anchor]
      (View<IJsObjectBuilder> builder) {
        builder->setString("cellId", cellId);
        builder->setInt("channelIndex", row);
        builder->setDouble("time", time);
      }));
}

void AstraGuideGridViewManager::emitExit(GuideState& state, char const* direction) {
  if (!context_) return;
  auto const emitter = context_->getEventEmitter();
  if (!emitter) return;
  emitter->emitWithPayload(state.root, "onExit", Ptr<Payload>::Make(
      [direction](View<IJsObjectBuilder> builder) { builder->setString("direction", direction); }));
}

void AstraGuideGridViewManager::requireRange(GuideState& state) {
  if (!context_ || state.channels.empty() || state.maxTime <= state.minTime ||
      state.size.height <= 0) return;
  auto const emitter = context_->getEventEmitter();
  if (!emitter) return;
  GuideDemand const demand{std::max(0, state.top - kRowPrefetch),
     state.top + visibleRows(state) + kRowPrefetch,
     std::max(state.minTime, state.viewStart - kSlot),
     std::min(state.maxTime, state.viewStart + kWindow + kSlot)};
  if (demand == state.lastDemand) return;
  state.lastDemand = demand;
  emitter->emitWithPayload(state.root, "onNeedRange", Ptr<Payload>::Make(
      [demand](View<IJsObjectBuilder> builder) {
        builder->setInt("channelStart", demand.startRow);
        builder->setInt("channelEnd", demand.endRow);
        builder->setDouble("timeStart", demand.startTime);
        builder->setDouble("timeEnd", demand.endTime);
      }));
}

Ptr<ITextLayout> AstraGuideGridViewManager::text(GuideState& state,
    std::string const& label, float width, float size, bool muted) {
  auto const cacheKey = std::to_string(static_cast<int>(width)) + ':' +
      std::to_string(size) + (muted ? ":m:" : ":f:") + label;
  auto const cached = state.textCache.find(cacheKey);
  if (cached != state.textCache.end()) return cached->second;
  if (state.textCache.size() >= kTextCacheLimit) state.textCache.clear();
  auto const paragraph = graphicsModule_->makeParagraphStyleBuilder();
  paragraph->maxLines(1);
  paragraph->ellipsis("…");
  auto const style = graphicsModule_->makeTextStyleBuilder();
  style->color(muted ? kMuted : kText);
  style->fontStyle(graphicsModule_->makeFontStyle(
      FontWeight::NORMAL, FontWidth::NORMAL, FontSlant::UPRIGHT));
  style->fontSize(size);
  apmf::Array<Ptr<ISpan>> spans;
  auto const builder = graphicsModule_->makeTextLayoutBuilder(
      width, graphicsModule_->makeAttributedText(label, spans));
  builder->textStyle(style->build());
  builder->paragraphStyle(paragraph->build());
  auto const layout = builder->build();
  state.textCache.emplace(cacheKey, layout);
  return layout;
}

void AstraGuideGridViewManager::draw(IView* key, View<ICanvas> canvas) {
  auto* state = find(key);
  if (!state || state->size.height <= 0 || state->size.width <= 0) return;
  float const k = scale(*state);
  float const channelWidth = kChannelWidth * k;
  float const ruler = kRulerHeight * k;
  float const rowHeight = kRowHeight * k;
  float const padding = kPadding * k;
  float const width = state->size.width;
  float const height = state->size.height;
  if (channelWidth >= width || ruler >= height) return;
  float const tick = (width - channelWidth) / static_cast<float>(kWindow);
  auto const x = [&](double time) { return channelWidth + static_cast<float>(time - state->viewStart) * tick; };
  auto const paint = graphicsModule_->makePaint();
  paint->setStyle(PaintStyle::FILL);
  auto const rect = [&](float l, float t, float r, float b, Color color) {
    paint->setColor(color);
    canvas->drawRect({l, t, r, b}, paint);
  };
  auto const caption = [&](std::string const& label, float left, float top,
                           float right, float font, bool muted) {
    auto const usable = right - left - 2 * padding;
    if (label.empty() || usable < 10 * k) return;
    auto const glyphs = text(*state, label, usable, font * k, muted);
    glyphs->draw(canvas, {left + padding, top});
  };
  rect(0, 0, width, height, kBackground);
  rect(0, 0, width, ruler, kRuler);
  auto const accent = parseAccent(state->accent);
  auto const highlight = currentCell(*state);
  auto const end = state->viewStart + kWindow;
  for (auto const& mark : state->labels) {
    if (mark.first < state->viewStart || mark.first >= end) continue;
    auto const left = x(mark.first);
    caption(mark.second, left, 4 * k, std::min(width, x(mark.first + kSlot)), 10, true);
  }
  int const last = std::min(static_cast<int>(state->channels.size()), state->top + visibleRows(*state) + 1);
  float const border = std::max(0.5f, k * 0.5f);
  for (int index = state->top; index < last; ++index) {
    auto const& channel = state->channels[index];
    float const y = ruler + (index - state->top) * rowHeight;
    if (y >= height) break;
    float const bottom = std::min(height, y + rowHeight - border);
    bool const focused = state->focused && index == state->row;
    rect(0, y, channelWidth - border, bottom, focused ? kRuler : kChannel);
    auto const labelInset = state->logos.count(channel.id) ? (kLogoSize + kPadding) * k : 0;
    caption(channel.label, labelInset, y + 9 * k, channelWidth, 11, false);
    rect(channelWidth, y, width, bottom, kGap);
    auto first = std::lower_bound(channel.cells.begin(), channel.cells.end(), state->viewStart,
        [](GuideCellData const& cell, double start) { return cell.end <= start; });
    for (auto cell = first; cell != channel.cells.end() && cell->start < end; ++cell) {
      float const left = std::max(channelWidth, x(cell->start));
      float const right = std::min(width, x(cell->end)) - border;
      if (right <= left) continue;
      bool const active = focused && &*cell == highlight;
      Color const fill = active ? accent : cell->gap ? kGap : kProgram;
      rect(left, y, right, bottom, fill);
      caption(cell->title, left, y + 9 * k, right, 11, cell->gap && !active);
    }
  }
  if (state->now >= state->viewStart && state->now < end) {
    float const now = x(state->now);
    rect(now, ruler, now + std::max(k, 1.0f), height, accent);
  }
}

std::string AstraGuideGridViewManager::label(IView* key) {
  auto* state = find(key);
  if (!state || state->channels.empty()) return "";
  auto const& channel = state->channels[state->row];
  auto const cell = currentCell(*state);
  if (!cell) return channel.label;
  auto const mark = std::upper_bound(state->labels.begin(), state->labels.end(), state->anchor,
      [](double time, auto const& entry) { return time < entry.first; });
  auto const time = mark == state->labels.begin() ? "" : ", " + std::prev(mark)->second;
  return channel.label + ", " + cell->title + time;
}

void AstraGuideGridViewManager::onFocus(IView* key, bool focused) {
  auto* state = find(key);
  if (!state || state->focused == focused) return;
  state->focused = focused;
  state->layer->invalidate();
  if (focused) {
    emitCell(*state, "onFocusProgram");
    requireRange(*state);
  }
}

void AstraGuideGridViewManager::onMount(IView* key) {
  auto* state = find(key);
  if (!state) return;
  state->parked = false;
  parked_.erase(std::remove(parked_.begin(), parked_.end(), key), parked_.end());
  if (state->focusSubscription) state->focusSubscription->unsubscribe();
  state->focusSubscription = focusManager_->addFocusChangeListener(state->root, state->focusListener);
  state->lastDemand = {};
  requireRange(*state);
}

void AstraGuideGridViewManager::onUnmount(IView* key) {
  auto* state = find(key);
  if (!state || state->parked) return;
  state->parked = true;
  state->focused = false;
  for (auto& logo : state->logos) removeLogo(*state, logo.second);
  state->logos.clear();
  state->textCache.clear();
  if (state->focusSubscription) state->focusSubscription->unsubscribe();
  parked_.push_back(key);
  while (parked_.size() > kParkedLimit) {
    auto const found = states_.find(parked_.front());
    parked_.pop_front();
    if (found == states_.end()) continue;
    if (found->second->lifecycleSubscription) found->second->lifecycleSubscription->unsubscribe();
    states_.erase(found);
  }
}

}  // namespace astrahome
