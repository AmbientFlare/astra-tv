#include "AstraRailViewManager.h"

#include <algorithm>
#include <cmath>
#include <cstdlib>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/ITextLayout2.h>

#include "Icons.h"

#include <apmf/array.h>
#include <apmf/iface/com/amazon/apmf/MonotonicDuration.h>
#include <apmf/iface/com/amazon/kepler/ucc/v1_0/common/Role.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/ArcSize.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/FontSlant.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/FontWeight.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/FontWidth.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/IAttributedText.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/IDrawableLayerDelegate.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/IFontStyle.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/ILayer.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/IPaint.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/IParagraphStyleBuilder.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/IPathBuilder.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/IPathBuilder2.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/ISpan.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/ITextLayoutBuilder.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/ITextStyleBuilder.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/PaintStyle.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/Point.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/RRect.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/Rect.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/StrokeCap.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/StrokeJoin.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/TextAlignment.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/WindingDirection.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IEventEmitter.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IFrame.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IJsObjectBuilder.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IPayloadDelegate.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/AnimationValueType.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IAccessibilityContext.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IAnimationValue.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IAnimationValueBuilder.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IAnimatorBuilder.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IEventDelegate.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IFocusDelegate.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IFocusState.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IInterpolatorModule.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IUIAxisEvent.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IUIPointerEvent.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IViewContext.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IViewDelegate.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/ViewVisibility.h>

namespace astrahome {

using MonotonicDuration = apmf::iface::com::amazon::apmf::MonotonicDuration;
using Role = apmf::iface::com::amazon::kepler::ucc::v1_0::common::Role;
using KeyCode = apmf::iface::com::amazon::kepler::input::events::KeyCode;
using KeyState = apmf::iface::com::amazon::kepler::input::events::KeyState;

namespace {

// Sizes in dp; multiplied by the rail's dp-to-pixel scale when drawn.
// Collapsed, the rail is bare icons floating at the view's left edge; its
// panel, sized to the items and centred vertically, fades in as it opens.
// Sized to be read on a small TV from across a room.
constexpr float kMargin = 0.0f;
constexpr float kCollapsed = 56.0f;  // panel width; RAIL_COLLAPSED adds an 8 dp gap
constexpr float kMarginY = 8.0f;  // the panel never comes closer to the top or bottom
constexpr float kRow = 40.0f;  // row pitch, shrunk only when the items cannot fit
constexpr float kMinRow = 30.0f;
constexpr float kEdge = 10.0f;  // panel padding above the first and below the last row
constexpr float kGroupGap = 13.0f;  // between the main and bottom groups, with a divider
constexpr float kRadius = 18.0f;
constexpr float kIcon = 24.0f;
constexpr float kIconX = kMargin + kCollapsed / 2;  // icon centre
constexpr float kStroke = 2.0f;  // in the icons' 24-unit grid
constexpr float kLabelX = kMargin + kCollapsed;
constexpr float kLabelSlide = 10.0f;  // labels slide in from the left this far
constexpr float kLabelFont = 16.0f;
constexpr float kHighlightInset = 6.0f;
constexpr float kHighlightRadius = 10.0f;
constexpr float kActiveBar = 3.0f;
// A fold-out child has no icon, so its text starts under the icons, where a
// long library name has the most room, and may take a second line.
constexpr float kChildX = 16.0f;
constexpr int kChildLines = 2;
// The pitch a two-line name needs. When one is shown the rows keep it and
// the list scrolls, instead of shrinking every row to a single line.
constexpr float kTallRow = 40.0f;
constexpr float kChildFont = 15.0f;
constexpr float kChevron = 18.0f;  // drawn at the right of a parent's row
constexpr float kClockRow = 48.0f;
constexpr float kClockFont = 28.0f;  // bold, full white: read from across the room
constexpr int kOpenMs = 180;
// Rails detached from the window wait here in case they come back; past
// this many, the oldest are freed.
constexpr std::size_t kMaxParked = 2;

Color const kPanelOpen{0x0B / 255.0f, 0x0D / 255.0f, 0x12 / 255.0f, 0.98f};
Color const kIconIdle{1, 1, 1, 0.72f};
Color const kBorder{1, 1, 1, 0.10f};
Color const kWhite{1, 1, 1, 1};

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

std::vector<std::string> splitOn(std::string const& joined, char sep) {
  std::vector<std::string> parts;
  std::size_t start = 0;
  while (true) {
    std::size_t const at = joined.find(sep, start);
    if (at == std::string::npos) {
      parts.push_back(joined.substr(start));
      return parts;
    }
    parts.push_back(joined.substr(start, at - start));
    start = at + 1;
  }
}

void show(Ptr<IView> const& v, bool visible) {
  v->setVisibility(visible ? ViewVisibility::VISIBLE
                           : ViewVisibility::INVISIBLE);
}

float lerp(float a, float b, float t) { return a + (b - a) * t; }

// The root view's delegate: it sees each key before React Native does.
struct RailRootDelegate
    : apmf::ApmfBase<RailRootDelegate, IViewDelegate, IEventDelegate> {
  explicit RailRootDelegate(AstraRailViewManager* manager)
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

  AstraRailViewManager* manager_;
  IView* key_{nullptr};
};

// The view the panel, highlight and icons are drawn into.
struct RailCanvasDelegate
    : apmf::ApmfBase<RailCanvasDelegate, IViewDelegate> {
  explicit RailCanvasDelegate(Ptr<IDrawableLayer> layer)
      : layer_(std::move(layer)) {}
  void onCreate(View<IView>, View<IViewContext> context) {
    auto const attachment = context->getAttachmentLayer();
    if (attachment) attachment->addChild(layer_);
  }

  Ptr<IDrawableLayer> layer_;
};

struct RailDrawer : apmf::ApmfBase<RailDrawer, IDrawableLayerDelegate> {
  RailDrawer(AstraRailViewManager* manager, IView* key)
      : manager_(manager), key_(key) {}
  void onDraw(View<ICanvas> canvas, View<IDrawableLayer>) {
    manager_->draw(key_, canvas);
  }

  AstraRailViewManager* manager_;
  IView* key_;
};

struct RailFocusListener
    : apmf::ApmfBase<RailFocusListener, IFocusChangeListener> {
  RailFocusListener(AstraRailViewManager* manager, IView* key)
      : manager_(manager), key_(key) {}
  void onFocusChanged(View<IView>, bool gained) {
    manager_->onFocusChanged(key_, gained);
  }

  AstraRailViewManager* manager_;
  IView* key_;
};

struct RailAnimatorListener
    : apmf::ApmfBase<RailAnimatorListener, IAnimatorListener> {
  RailAnimatorListener(AstraRailViewManager* manager, IView* key,
                       std::uint32_t gen)
      : manager_(manager), key_(key), gen_(gen) {}

  void onStart(View<IAnimator>) {}
  void onEnd(View<IAnimator>) { manager_->onAnimEnd(key_, gen_); }
  void onCancel(View<IAnimator>) {}
  void onPause(View<IAnimator>) {}
  void onResume(View<IAnimator>) {}
  void onUpdate(View<IAnimator> animator) {
    auto const value = animator->getCurrentAnimationValue();
    if (value &&
        value->getValueType().value == AnimationValueType::FLOAT.value) {
      manager_->onAnimFrame(key_, gen_, *value->getFloatValue());
    }
  }

  AstraRailViewManager* manager_;
  IView* key_;
  std::uint32_t gen_;
};

struct RailLifecycleListener
    : apmf::ApmfBase<RailLifecycleListener, IViewLifecycleListener> {
  RailLifecycleListener(AstraRailViewManager* manager, IView* key)
      : manager_(manager), key_(key) {}

  void onMount(View<IView>) { manager_->onMounted(key_); }
  void onUnmount(View<IView>) { manager_->onUnmounted(key_); }

  AstraRailViewManager* manager_;
  IView* key_;
};

// VoiceView reads the highlighted item as a button.
struct RailAccessibility
    : apmf::ApmfBase<RailAccessibility, IAccessibilityDelegate> {
  RailAccessibility(AstraRailViewManager* manager, IView* key)
      : manager_(manager), key_(key) {}

  void build(View<IAccessibilityContext> context,
             View<IAccessibilityDelegate> fallback) {
    if (fallback) fallback->build(context, fallback);
    std::vector<apmf::String> names;
    names.emplace_back(manager_->accessibleLabel(key_));
    context->setNames(names);
    context->setRole(Role::BUTTON);
  }
  void clear(View<IAccessibilityContext> context,
             View<IAccessibilityDelegate> fallback) {
    if (fallback) fallback->clear(context, fallback);
  }

  AstraRailViewManager* manager_;
  IView* key_;
};

// One string or one boolean, as an event's payload.
struct RailPayload : apmf::ApmfBase<RailPayload, IPayloadDelegate> {
  RailPayload(std::string key, std::string text)
      : key_(std::move(key)), text_(std::move(text)) {}
  RailPayload(std::string key, bool flag)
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

AstraRailViewManager::AstraRailViewManager(View<IViewModule> viewModule,
                                           View<IGraphicsModule> graphicsModule)
    : viewModule_(viewModule),
      graphicsModule_(graphicsModule),
      accessibility_(viewModule->makeAccessibilityService()),
      focusManager_(viewModule->makeFocusManager()) {}

void AstraRailViewManager::updateContext(View<IContext> context) {
  context_ = context;
}

Ptr<IView> AstraRailViewManager::makeView() {
  auto s = std::make_unique<RailState>();
  auto const rootDelegate = Ptr<RailRootDelegate>::Make(this);
  s->root = viewModule_->makeViewWithDelegate(rootDelegate);
  IView* const key = s->root.get();
  rootDelegate->key_ = key;

  s->layer =
      graphicsModule_->makeDrawableLayer(Ptr<RailDrawer>::Make(this, key));
  s->canvasView = viewModule_->makeViewWithDelegate(
      Ptr<RailCanvasDelegate>::Make(s->layer));
  s->root->addChild(s->canvasView);

  // The rail is one focus target; the items inside it are drawn, not views.
  auto const focus = focusManager_->getFocusState();
  focus->setFocusable(s->root, true);
  focus->setFocusable(s->canvasView, false);
  s->focusListener = Ptr<RailFocusListener>::Make(this, key);
  s->focusSubscription =
      focusManager_->addFocusChangeListener(s->root, s->focusListener);
  if (accessibility_) {
    accessibility_->setDelegate(s->root,
                                Ptr<RailAccessibility>::Make(this, key));
  }
  s->lifecycleListener = Ptr<RailLifecycleListener>::Make(this, key);
  s->lifecycleSubscription = s->root->addLifecycleListener(s->lifecycleListener);

  // A freed rail's address can be reused by a new one; the new one wins.
  parked_.erase(std::remove(parked_.begin(), parked_.end(), key),
                parked_.end());
  auto root = s->root;
  rails_[key] = std::move(s);
  return root;
}

Ptr<IPropsRegistry> AstraRailViewManager::registerProps(
    View<IPropsRegistryBuilder> builder) {
  for (auto const* name :
       {"items", "activeId", "profileName", "profileAvatarUrl"}) {
    builder->stringPropWithDefault(name, "");
  }
  builder->stringPropWithDefault("accent", "#7B61FF");
  builder->doublePropWithDefault("expandedWidth", 228);
  builder->stringPropWithDefault("clockText", "");
  builder->boolPropWithDefault("foldOpen", false);
  return builder->build();
}

void AstraRailViewManager::updateProps(View<IView> view,
                                       View<IJsObject> props) {
  RailState* s = find(view.get());
  if (!s) return;
  std::string const oldItems = s->itemsText;
  std::string const oldProfile = s->profileName;
  bool fold = s->foldOpen;

  for (auto const& key : props->getAllKeys()) {
    // A prop JS stopped sending arrives as null: back to its default.
    bool const unset = props->isNull(key) || props->isUndefined(key);
    auto const str = [&](char const* fallback) {
      return unset ? std::string(fallback) : std::string(props->getString(key));
    };
    if (key == "items") {
      s->itemsText = str("");
    } else if (key == "activeId") {
      s->activeId = str("");
    } else if (key == "accent") {
      s->accent = str("#7B61FF");
    } else if (key == "profileName") {
      s->profileName = str("");
    } else if (key == "profileAvatarUrl") {
      s->profileAvatarUrl = str("");
    } else if (key == "expandedWidth") {
      double const w = unset ? 228.0 : props->getDouble(key);
      s->expandedWidth = w > kMargin + kCollapsed ? static_cast<float>(w) : 228.0f;
    } else if (key == "clockText") {
      s->clockText = str("");
    } else if (key == "foldOpen") {
      fold = !unset && props->getBool(key);
    }
  }
  if (s->itemsText != oldItems || s->profileName != oldProfile) {
    parseItems(*s);
  }
  // JS restores the session's fold-out; it is not news to report back.
  if (fold != s->foldOpen) {
    s->foldOpen = fold;
    rebuildRows(*s);
  }
  layout(*s);
}

void AstraRailViewManager::updateLayout(View<IView> view,
                                        View<ILayout> newLayout) {
  RailState* s = find(view.get());
  auto const size = newLayout->getContentFrame()->getSize();
  view->setSize(size);
  if (!s) return;
  s->size = size;
  layout(*s);
}

void AstraRailViewManager::dispatchCommand(View<IView> view,
                                           apmf::StringView command,
                                           View<IJsArray>) {
  RailState* s = find(view.get());
  if (!s) return;
  std::string const name(command.data(), command.size());
  if (name == "close") {
    setOpen(*s, false);
    return;
  }
  if (name != "focus") return;
  auto const delegate = focusManager_->getFocusDelegate();
  delegate->requestFocus(view, nullptr, nullptr, delegate);
  auto const fs = focusManager_->getFocusState();
  // The focus listener is not reliable on every OS build, so the rail
  // opens from the request's own result too.
  if (fs->isFocused(view)) onFocusChanged(view.get(), true);
}

RailState* AstraRailViewManager::find(IView* key) {
  auto const it = rails_.find(key);
  return it == rails_.end() ? nullptr : it->second.get();
}

float AstraRailViewManager::scaleOf(RailState const& s) const {
  if (s.size.width <= 0) return 1.0f;
  return s.size.width / s.expandedWidth;
}

// ---- Items ----------------------------------------------------------------

void AstraRailViewManager::parseItems(RailState& s) {
  std::string const highlighted =
      s.highlight < static_cast<int>(s.rows.size())
          ? s.items[s.rows[s.highlight]].id
          : std::string();
  std::vector<RailEntry> next;
  if (!s.itemsText.empty()) {
    for (auto const& line : splitOn(s.itemsText, '\n')) {
      auto const fields = splitOn(line, '\t');
      if (fields.size() < 4 || fields[0].empty()) continue;
      RailEntry entry;
      entry.id = fields[0];
      entry.label = fields[1];
      entry.icon = fields[2];
      entry.bottom = fields[3] == "bottom";
      entry.parent = fields.size() > 4 ? fields[4] : "";
      if (entry.id == "profile" && entry.label.empty()) {
        entry.label = s.profileName;
      }
      next.push_back(std::move(entry));
    }
  }
  // Text views are reused by position; extra ones stay hidden.
  for (std::size_t i = 0; i < next.size(); ++i) {
    if (i < s.items.size()) {
      next[i].text = s.items[i].text;
      next[i].shownLabel = s.items[i].shownLabel;
    }
  }
  for (std::size_t i = next.size(); i < s.items.size(); ++i) {
    if (s.items[i].text) s.root->removeChild(s.items[i].text);
  }
  for (auto& entry : next) {
    for (auto const& other : next) {
      if (other.parent == entry.id) entry.isParent = true;
    }
  }
  s.items = std::move(next);
  s.rows.clear();
  s.highlight = 0;
  rebuildRows(s);
  for (std::size_t r = 0; r < s.rows.size(); ++r) {
    if (s.items[s.rows[r]].id == highlighted) s.highlight = static_cast<int>(r);
  }
}

void AstraRailViewManager::rebuildRows(RailState& s) {
  int const before = s.highlight < static_cast<int>(s.rows.size())
                         ? s.rows[s.highlight]
                         : -1;
  s.rows.clear();
  s.rowOf.assign(s.items.size(), -1);
  // Children follow their parent; they show only while it is open and the
  // panel is open, since the shut panel is icons only.
  for (std::size_t i = 0; i < s.items.size(); ++i) {
    if (!s.items[i].parent.empty() && !(s.foldOpen && s.open)) continue;
    s.rowOf[i] = static_cast<int>(s.rows.size());
    s.rows.push_back(static_cast<int>(i));
  }
  s.highlight = 0;
  if (before < 0 || before >= static_cast<int>(s.items.size())) return;
  if (s.rowOf[before] >= 0) {
    s.highlight = s.rowOf[before];
    return;
  }
  // A hidden child hands the highlight to its parent.
  for (std::size_t i = 0; i < s.items.size(); ++i) {
    if (s.items[i].id == s.items[before].parent && s.rowOf[i] >= 0) {
      s.highlight = s.rowOf[i];
    }
  }
}

int AstraRailViewManager::activeRow(RailState const& s) const {
  for (std::size_t i = 0; i < s.items.size(); ++i) {
    if (s.items[i].id != s.activeId) continue;
    if (s.rowOf[i] >= 0) return s.rowOf[i];
    // The current destination is in a closed fold-out: its parent stands in.
    for (std::size_t j = 0; j < s.items.size(); ++j) {
      if (s.items[j].id == s.items[i].parent) return s.rowOf[j];
    }
  }
  return -1;
}

RailGeometry AstraRailViewManager::geometry(RailState const& s,
                                          float k) const {
  RailGeometry g;
  int count = static_cast<int>(s.rows.size());
  int bottomCount = 0;
  for (int const i : s.rows) bottomCount += s.items[i].bottom ? 1 : 0;
  g.gap = bottomCount > 0 && bottomCount < count ? kGroupGap : 0;
  // The clock's band is always set aside, so opening never moves a row; the
  // shut panel simply stops short of it.
  g.clock = s.clockText.empty() ? 0 : kClockRow;
  float const height = s.size.height / k;
  float const room = height - 2 * kMarginY - 2 * kEdge - g.gap - g.clock;
  bool wraps = false;
  for (int const i : s.rows) wraps = wraps || childWraps(s.items[i], s, k);
  float const minRow = wraps ? kTallRow : kMinRow;
  g.row = count > 0 ? std::max(minRow, std::min(kRow, room / count)) : kRow;
  float const contentHeight = 2 * kEdge + g.gap + g.clock + g.row * count;
  g.height = std::min(contentHeight, std::max(0.0f, height - 2 * kMarginY));
  g.maxScroll = contentHeight - g.height;
  g.scroll = std::clamp(s.scroll, 0.0f, g.maxScroll);
  g.top = std::max(0.0f, (height - g.height) / 2);
  g.firstBottom = count - bottomCount;
  // The bottom group stays pinned to the panel's foot; only the main group
  // scrolls, inside the space above it.
  g.mainBottom =
      g.top + g.height - g.clock - kEdge - g.gap - g.row * bottomCount;
  return g;
}

bool AstraRailViewManager::childWraps(RailEntry const& item,
                                      RailState const& s, float k) const {
  if (item.parent.empty() || item.label.empty()) return false;
  float const room = (s.expandedWidth - kChildX - kEdge) * k;
  if (item.wrapLabel != item.label || item.wrapRoom != room) {
    auto const layout =
        text(item.label, kChildFont * k, kWhite, room, kChildLines);
    int lines = 1;
    if (auto measured = layout.TryQueryInterface<ITextLayout2>()) {
      lines = static_cast<int>(measured->getLineMetrics().size());
    }
    item.wrapLabel = item.label;
    item.wrapRoom = room;
    item.wraps = lines > 1;
  }
  return item.wraps;
}

float AstraRailViewManager::rowCenter(RailState const& s, RailGeometry const& g,
                                      int index) const {
  // Bottom items come after the main ones in the list JS sends, and are
  // pinned to the foot of the panel.
  if (s.items[s.rows[index]].bottom) {
    int const count = static_cast<int>(s.rows.size());
    return g.top + g.height - g.clock - kEdge - g.row * (count - index) +
           g.row / 2;
  }
  return g.top + kEdge + g.row * index + g.row / 2 - g.scroll;
}

bool AstraRailViewManager::rowShown(RailState const& s, RailGeometry const& g,
                                    int index) const {
  if (s.items[s.rows[index]].bottom) return true;
  float const cy = rowCenter(s, g, index);
  return cy - g.row / 2 >= g.top + kEdge - 0.5f &&
         cy + g.row / 2 <= g.mainBottom + 0.5f;
}

void AstraRailViewManager::revealHighlight(RailState& s) {
  if (s.rows.empty() || s.items[s.rows[s.highlight]].bottom) return;
  RailGeometry const g = geometry(s, scaleOf(s));
  float const row = rowCenter(s, g, s.highlight);
  float const first = g.top + kEdge + g.row / 2;
  float const last = std::max(first, g.mainBottom - g.row / 2);
  s.scroll = std::clamp(g.scroll + row - std::clamp(row, first, last),
                        0.0f, g.maxScroll);
}

// ---- Layout ---------------------------------------------------------------

void AstraRailViewManager::layout(RailState& s) {
  if (s.size.width <= 0 || s.size.height <= 0) return;
  s.canvasView->setOffset({0, 0});
  s.canvasView->setSize(s.size);
  s.layer->setSize(s.size);
  revealHighlight(s);
  layoutLabels(s);
  s.layer->invalidate();
}

void AstraRailViewManager::layoutLabels(RailState& s) {
  float const k = scaleOf(s);
  RailGeometry const g = geometry(s, k);
  float const width = (s.expandedWidth - kLabelX - kEdge) * k;
  for (std::size_t i = 0; i < s.items.size(); ++i) {
    auto& item = s.items[i];
    int const row = s.rowOf[i];
    bool const visible = s.t > 0.01f && row >= 0 && rowShown(s, g, row);
    if (!visible) {
      if (item.text) show(item.text, false);
      continue;
    }
    float const cy = rowCenter(s, g, row);
    bool const child = !item.parent.empty();
    float const font = child ? kChildFont : kLabelFont;
    float const left = child ? kChildX : kLabelX;
    // A parent's label leaves room for its chevron.
    float const room =
        child ? (s.expandedWidth - kChildX - kEdge) * k
              : width - (item.isParent ? kChevron + 8 : 0) * k;
    // A second line only where the row is tall enough to hold it.
    int const maxLines =
        child && g.row >= kTallRow ? kChildLines : 1;
    if (!item.text) {
      item.text = viewModule_->makeTextView(text(" ", font * k, kWhite, room));
      focusManager_->getFocusState()->setFocusable(item.text, false);
      s.root->addChild(item.text);
    }
    if (item.shownLabel != item.label || item.shownRoom != room ||
        item.shownMaxLines != maxLines) {
      auto const layout = text(item.label.empty() ? " " : item.label,
                               font * k, kWhite, room, maxLines);
      item.lines = 1;
      if (auto measured = layout.TryQueryInterface<ITextLayout2>()) {
        item.lines = std::max<int>(
            1, static_cast<int>(measured->getLineMetrics().size()));
      }
      item.text->updateTextLayout(layout);
      item.shownLabel = item.label;
      item.shownRoom = room;
      item.shownMaxLines = maxLines;
    }
    item.text->setSize({room, g.row * k});
    float const x = (left - kLabelSlide * (1 - s.t)) * k;
    // Text centres itself on the row by its own height, about a line each.
    item.text->setOffset({x, (cy - item.lines * font * 1.3f / 2) * k});
    item.text->setOpacity(s.t);
    show(item.text, true);
  }
  layoutClock(s, g, k);
}

void AstraRailViewManager::layoutClock(RailState& s, RailGeometry const& g,
                                       float k) {
  bool const visible = s.t > 0.01f && g.clock > 0;
  if (!visible) {
    if (s.clock) show(s.clock, false);
    return;
  }
  float const width = (s.expandedWidth - kMargin - 2 * kEdge) * k;
  if (!s.clock) {
    s.clock = viewModule_->makeTextView(
        text(" ", kClockFont * k, kWhite, width, 1, FontWeight::BOLD));
    focusManager_->getFocusState()->setFocusable(s.clock, false);
    s.root->addChild(s.clock);
    s.shownClock.clear();
  }
  if (s.shownClock != s.clockText) {
    s.clock->updateTextLayout(text(s.clockText, kClockFont * k, kWhite,
                                   width, 1, FontWeight::BOLD));
    s.shownClock = s.clockText;
  }
  float const band = g.top + g.height - g.clock - kEdge / 2;
  s.clock->setSize({width, g.clock * k});
  s.clock->setOffset({(kLabelX - kLabelSlide * (1 - s.t)) * k,
                      (band + g.clock / 2 - kClockFont * 1.3f / 2) * k});
  s.clock->setOpacity(s.t);
  show(s.clock, true);
}

Ptr<ITextLayout> AstraRailViewManager::text(std::string const& label,
                                            float fontPx, Color color,
                                            float width, int maxLines,
                                            FontWeight weight) const {
  auto paragraph = graphicsModule_->makeParagraphStyleBuilder();
  paragraph->maxLines(maxLines);
  paragraph->ellipsis("…");
  paragraph->textAlignment(TextAlignment::LEFT);
  auto style = graphicsModule_->makeTextStyleBuilder();
  style->color(color);
  style->fontStyle(graphicsModule_->makeFontStyle(
      weight, FontWidth::NORMAL, FontSlant::UPRIGHT));
  style->fontSize(fontPx);
  apmf::Array<Ptr<ISpan>> spans;
  auto const attributed = graphicsModule_->makeAttributedText(label, spans);
  auto builder = graphicsModule_->makeTextLayoutBuilder(width, attributed);
  builder->textStyle(style->build());
  builder->paragraphStyle(paragraph->build());
  return builder->build();
}

// ---- Drawing --------------------------------------------------------------

Ptr<IPath> AstraRailViewManager::iconPath(RailState& s, std::string const& id,
                                          float size) {
  if (s.iconScale != size) {
    s.icons.clear();
    s.iconScale = size;
  }
  auto const found = s.icons.find(id);
  if (found != s.icons.end()) return found->second;

  // Commands from Icons.h: absolute M, L, C, Q, A and Z, space separated,
  // on a 24-unit grid centred on (12, 12).
  float const u = size / 24.0f;
  auto const builder = graphicsModule_->makePathBuilder();
  auto const arcs = builder.TryQueryInterface<IPathBuilder2>();
  char const* p = railIconPath(id.c_str());
  auto const number = [&p]() {
    while (*p == ' ') ++p;
    char* end = nullptr;
    float const v = std::strtof(p, &end);
    p = end;
    return v;
  };
  auto const point = [&]() {
    float const x = number();
    float const y = number();
    return Point{(x - 12) * u, (y - 12) * u};
  };
  Point last{0, 0};
  while (p && *p) {
    char const c = *p++;
    if (c == ' ') continue;
    if (c == 'M') {
      last = point();
      builder->moveTo(last);
    } else if (c == 'L') {
      last = point();
      builder->lineTo(last);
    } else if (c == 'C') {
      Point const a = point();
      Point const b = point();
      last = point();
      builder->cubicTo(a, b, last);
    } else if (c == 'Q') {
      Point const a = point();
      last = point();
      builder->quadTo(a, last);
    } else if (c == 'A') {
      float const rx = number() * u;
      float const ry = number() * u;
      float const rotation = number();
      bool const large = number() != 0;
      bool const sweep = number() != 0;
      Point const end = point();
      if (arcs) {
        arcs->arcTo(Point{rx, ry}, rotation,
                    large ? ArcSize::LARGE : ArcSize::SMALL,
                    sweep ? WindingDirection::CLOCKWISE
                          : WindingDirection::COUNTER_CLOCKWISE,
                    end);
      } else {
        builder->lineTo(end);
      }
      last = end;
    } else if (c == 'Z') {
      builder->close();
    } else {
      break;  // not something Icons.h writes
    }
  }
  auto const path = builder->build();
  s.icons[id] = path;
  return path;
}

void AstraRailViewManager::draw(IView* key, View<ICanvas> canvas) {
  RailState* s = find(key);
  if (!s || s->size.width <= 0 || s->size.height <= 0) return;
  float const k = scaleOf(*s);
  RailGeometry const g = geometry(*s, k);
  float const panelW =
      lerp(kCollapsed, s->expandedWidth - kMargin, s->t) * k;
  float const left = kMargin * k;
  float const top = g.top * k;
  // The clock's band shows as the panel opens.
  float const bottom = (g.top + g.height - g.clock * (1 - s->t)) * k;
  Color const accent = parseColor(s->accent, Color{0x7B / 255.0f,
                                                   0x61 / 255.0f, 1, 1});

  auto const fill = [this](Color color) {
    auto const paint = graphicsModule_->makePaint();
    paint->setStyle(PaintStyle::FILL);
    paint->setAntiAlias(true);
    paint->setColor(color);
    return paint;
  };
  // No panel while collapsed: the icons float on the page.
  if (s->t > 0) {
    Color panel = kPanelOpen;
    panel.a *= s->t;
    Color border = kBorder;
    border.a *= s->t;
    float const radius = kRadius * k;
    RRect const body{Rect{left, top, left + panelW, bottom},
                     Point{radius, radius}, Point{radius, radius},
                     Point{radius, radius}, Point{radius, radius}};
    canvas->drawRRect(body, fill(panel));
    auto const edge = graphicsModule_->makePaint();
    edge->setStyle(PaintStyle::STROKE);
    edge->setAntiAlias(true);
    edge->setStrokeWidth(1.0f * k);
    edge->setColor(border);
    canvas->drawRRect(body, edge);
  }
  if (g.height <= 2 * kEdge) return;
  // Keep the item's full size as the rail scrolls within its safe area.
  canvas->save();
  canvas->clipRect(Rect{left, top + kEdge * k, left + panelW,
                        (g.top + g.height - g.clock - kEdge) * k});
  if (g.gap > 0 && s->t > 0) {
    float const y = (g.mainBottom + g.gap / 2) * k;
    float const pad = 12.0f * k;
    Color divider = kBorder;
    divider.a *= s->t;
    canvas->drawRect(Rect{left + pad, y - 0.5f * k, left + panelW - pad,
                          y + 0.5f * k},
                     fill(divider));
  }

  // The D-pad highlight shows only while the rail is open.
  if (s->focused && s->t > 0 && !s->rows.empty() &&
      rowShown(*s, g, s->highlight)) {
    float const cy = rowCenter(*s, g, s->highlight) * k;
    float const inset = kHighlightInset * k;
    float const half = (g.row / 2 - 3) * k;
    float const r = kHighlightRadius * k;
    Color glow = accent;
    glow.a = s->t;
    RRect const box{Rect{left + inset, cy - half, left + panelW - inset,
                         cy + half},
                    Point{r, r}, Point{r, r}, Point{r, r}, Point{r, r}};
    canvas->drawRRect(box, fill(glow));
  }

  auto const stroke = graphicsModule_->makePaint();
  stroke->setStyle(PaintStyle::STROKE);
  stroke->setAntiAlias(true);
  stroke->setStrokeCap(StrokeCap::ROUND);
  stroke->setStrokeJoin(StrokeJoin::ROUND);
  float const iconPx = kIcon * k;
  stroke->setStrokeWidth(kStroke * iconPx / 24.0f);

  int const activeAt = activeRow(*s);
  for (std::size_t r = 0; r < s->rows.size(); ++r) {
    int const row = static_cast<int>(r);
    auto const& item = s->items[s->rows[r]];
    float const cy = rowCenter(*s, g, row) * k;
    if (!rowShown(*s, g, row)) continue;
    bool const active = row == activeAt;
    bool const lit = s->focused && s->t > 0 && row == s->highlight;
    if (active) {
      // A short accent bar just inside the panel's left edge.
      float const half = (g.row / 2 - 10) * k;
      float const x = left + 4 * k;
      float const r = kActiveBar * k / 2;
      canvas->drawRRect(RRect{Rect{x, cy - half, x + kActiveBar * k, cy + half},
                              Point{r, r}, Point{r, r}, Point{r, r},
                              Point{r, r}},
                        fill(accent));
    }
    stroke->setColor(active || lit ? kWhite : kIconIdle);
    if (!item.icon.empty() && railIconPath(item.icon.c_str())) {
      canvas->save();
      canvas->translate(Point{kIconX * k, cy});
      canvas->drawPath(iconPath(*s, item.icon, iconPx), stroke);
      canvas->restore();
    }
    if (item.isParent && s->t > 0) {
      // Points down while shut and up while open.
      Color chevron = lit ? kWhite : kIconIdle;
      chevron.a *= s->t;
      stroke->setColor(chevron);
      canvas->save();
      canvas->translate(Point{left + panelW - (kEdge + kChevron / 2) * k, cy});
      if (s->foldOpen) canvas->rotateDegrees(180, Point{0, 0});
      canvas->drawPath(iconPath(*s, "chevron", iconPx), stroke);
      canvas->restore();
    }
  }
  canvas->restore();
}

// ---- Focus and keys -------------------------------------------------------

std::string AstraRailViewManager::accessibleLabel(IView* key) {
  RailState* s = find(key);
  if (!s || s->rows.empty()) return "Navigation";
  return s->items[s->rows[s->highlight]].label;
}

void AstraRailViewManager::onFocusChanged(IView* key, bool gained) {
  RailState* s = find(key);
  if (!s || s->focused == gained) return;
  s->focused = gained;
  setOpen(*s, gained);
  if (gained) {
    // Focus lands on the current destination, as on the screen behind: a
    // library in an open fold-out, else the fold-out's parent.
    int const active = activeRow(*s);
    if (active >= 0) s->highlight = active;
    revealHighlight(*s);
    layoutLabels(*s);
    if (accessibility_) accessibility_->invalidate(s->root);
    s->layer->invalidate();
  }
}

bool AstraRailViewManager::onKey(IView* key, View<IUIKeyEvent> event) {
  RailState* s = find(key);
  if (!s) return false;
  // Focus can leave without the listener hearing it; trust the live state.
  bool const focused = focusManager_->getFocusState()->isFocused(s->root);
  if (focused != s->focused) onFocusChanged(key, focused);
  if (!focused) return false;
  auto const state = event->getKeyStateEvent();
  if (!state) return false;
  std::string const code(state->keyCode().value);
  KeyState const phase = state->state();
  bool const down = phase == KeyState::DOWN;
  bool const pressed = down || phase == KeyState::REPEAT;

  if (code == KeyCode::UP.value || code == KeyCode::DOWN.value) {
    if (pressed) {
      if (!s->open) {
        setOpen(*s, true);
      } else {
        moveHighlight(*s, code == KeyCode::UP.value ? -1 : 1);
      }
    }
    return true;
  }
  if (code == KeyCode::SELECT.value || code == KeyCode::ENTER.value ||
      code == KeyCode::OK.value) {
    // Select on release, not on press: navigating on the press moves focus
    // to the next screen before the release, and the release would then
    // press whatever button that screen focuses first.
    if (down) {
      s->selectArmed = true;
    } else if (phase == KeyState::UP && s->selectArmed &&
               !s->rows.empty()) {
      s->selectArmed = false;
      auto const& item = s->items[s->rows[s->highlight]];
      if (item.isParent) {
        setFold(*s, !s->foldOpen, true);
        return true;
      }
      std::string const id = item.id;
      setOpen(*s, false);
      emitString(*s, "onSelect", "id", id);
    }
    return true;
  }
  if (code == KeyCode::RIGHT.value) {
    // Only an open rail shows a fold-out. Shut, it can still hold focus while
    // a slow screen has nothing to take it, and Right must always lead out.
    bool const onParent = s->open && !s->rows.empty() &&
        s->items[s->rows[s->highlight]].isParent;
    if (onParent) {
      // Right opens a fold-out, and does nothing once it is open.
      if (down && !s->foldOpen) setFold(*s, true, true);
    } else if (down) {
      setOpen(*s, false);
      emitString(*s, "onExit", "reason", "right");
    }
    return true;
  }
  if (code == KeyCode::BACK.value || code == KeyCode::ESC.value) {
    if (down) {
      setOpen(*s, false);
      emitString(*s, "onExit", "reason", "back");
    }
    return true;
  }
  // Left has nowhere to go from the rail.
  return code == KeyCode::LEFT.value;
}

void AstraRailViewManager::moveHighlight(RailState& s, int step) {
  int const next = s.highlight + step;
  // No wrap: the ends of the list stop the highlight.
  if (next < 0 || next >= static_cast<int>(s.rows.size())) return;
  s.highlight = next;
  revealHighlight(s);
  layoutLabels(s);
  if (accessibility_) accessibility_->invalidate(s.root);
  s.layer->invalidate();
}

// ---- Opening and closing --------------------------------------------------

void AstraRailViewManager::setOpen(RailState& s, bool open) {
  if (s.open == open) return;
  s.open = open;
  rebuildRows(s);
  revealHighlight(s);
  emitFlag(s, "onExpandedChange", "expanded", open);

  // Stop listening and move the generation before cancelling, so the old
  // animation's end report cannot restart this one.
  if (s.animatorSubscription) s.animatorSubscription->unsubscribe();
  ++s.gen;
  if (s.animator) s.animator->cancel();

  float const target = open ? 1.0f : 0.0f;
  if (s.parked) {
    s.t = target;
    return;
  }
  auto const value = [this](float v) {
    auto const b = viewModule_->makeAnimationValueBuilder();
    b->floatValue(v);
    return b->build();
  };
  // A part-way animation keeps its pace: the time left matches the distance.
  int const ms = std::max(
      1, static_cast<int>(std::lround(kOpenMs * std::fabs(target - s.t))));
  auto const builder = viewModule_->makeAnimatorBuilder();
  builder->duration(MonotonicDuration{0, ms * 1000000});
  builder->interpolator(
      viewModule_->makeInterpolatorModule()->makeEaseOutCubicInterpolator());
  builder->animationBounds(value(s.t), value(target));
  s.animator = builder->build();
  s.animatorListener =
      Ptr<RailAnimatorListener>::Make(this, s.root.get(), s.gen);
  s.animatorSubscription =
      s.animator->addAnimationListener(s.animatorListener);
  s.animator->start();
}

void AstraRailViewManager::onAnimFrame(IView* key, std::uint32_t gen,
                                       float t) {
  RailState* s = find(key);
  if (!s || gen != s->gen) return;
  s->t = std::min(1.0f, std::max(0.0f, t));
  layoutLabels(*s);
  s->layer->invalidate();
}

void AstraRailViewManager::onAnimEnd(IView* key, std::uint32_t gen) {
  RailState* s = find(key);
  if (!s || gen != s->gen) return;
  s->t = s->open ? 1.0f : 0.0f;
  layoutLabels(*s);
  s->layer->invalidate();
}

void AstraRailViewManager::emitString(RailState& s, char const* event,
                                      char const* key,
                                      std::string const& value) {
  if (!context_) return;
  auto const emitter = context_->getEventEmitter();
  if (!emitter) return;
  emitter->emitWithPayload(s.root, event,
                           Ptr<RailPayload>::Make(key, value));
}

void AstraRailViewManager::emitFlag(RailState& s, char const* event,
                                    char const* key, bool value) {
  if (!context_) return;
  auto const emitter = context_->getEventEmitter();
  if (!emitter) return;
  emitter->emitWithPayload(s.root, event, Ptr<RailPayload>::Make(key, value));
}

void AstraRailViewManager::setFold(RailState& s, bool open, bool emit) {
  if (s.foldOpen == open) return;
  s.foldOpen = open;
  rebuildRows(s);
  revealHighlight(s);
  layoutLabels(s);
  if (accessibility_) accessibility_->invalidate(s.root);
  s.layer->invalidate();
  if (emit) emitFlag(s, "onFoldChange", "open", open);
}

// ---- Lifetime -------------------------------------------------------------

void AstraRailViewManager::onMounted(IView* key) {
  RailState* s = find(key);
  if (!s) return;
  // A listener added before the view joined the window may never be called.
  if (s->focusSubscription) s->focusSubscription->unsubscribe();
  s->focusSubscription =
      focusManager_->addFocusChangeListener(s->root, s->focusListener);
  if (!s->parked) return;
  s->parked = false;
  parked_.erase(std::remove(parked_.begin(), parked_.end(), key),
                parked_.end());
  layout(*s);
}

void AstraRailViewManager::onUnmounted(IView* key) { park(key); }

void AstraRailViewManager::park(IView* key) {
  RailState* s = find(key);
  if (!s || s->parked) return;
  s->parked = true;
  if (s->animatorSubscription) s->animatorSubscription->unsubscribe();
  ++s->gen;
  if (s->animator) s->animator->cancel();
  s->focused = false;
  s->open = false;
  s->t = 0;
  s->icons.clear();
  parked_.push_back(key);
  sweepParked();
}

void AstraRailViewManager::sweepParked() {
  while (parked_.size() > kMaxParked) {
    IView* const key = parked_.front();
    parked_.pop_front();
    auto const it = rails_.find(key);
    if (it == rails_.end()) continue;
    auto& s = *it->second;
    if (s.lifecycleSubscription) s.lifecycleSubscription->unsubscribe();
    if (s.focusSubscription) s.focusSubscription->unsubscribe();
    if (s.animatorSubscription) s.animatorSubscription->unsubscribe();
    rails_.erase(it);
  }
}

}  // namespace astrahome
