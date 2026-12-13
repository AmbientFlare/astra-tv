#pragma once

#include <cstdint>
#include <deque>
#include <memory>
#include <string>
#include <unordered_map>
#include <vector>

#include <apmf/apmf_base.h>
#include <apmf/iface/com/amazon/apmf/ISubscription.h>
#include <apmf/iface/com/amazon/kepler/input/events/KeyCode.h>
#include <apmf/iface/com/amazon/kepler/input/events/KeyState.h>
#include <apmf/iface/com/amazon/kepler/input/events/KeyStateEvent.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/Color.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/ICanvas.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/IDrawableLayer.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/IGraphicsModule.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/IPath.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/ITextLayout.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/Size.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/ICommandDispatchDelegate.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IContext.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IContextDelegate.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IJsArray.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IJsObject.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/ILayout.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/ILayoutDelegate.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IPropsDelegate.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IPropsRegistry.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IPropsRegistryBuilder.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IViewManager.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IAccessibilityDelegate.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IAccessibilityService.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IAnimator.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IAnimatorListener.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IFocusChangeListener.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IFocusManager.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/ITextView.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IUIKeyEvent.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IView.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IViewLifecycleListener.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IViewModule.h>
#include <apmf/ptr.h>
#include <apmf/string.h>
#include <apmf/string_view.h>

#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/FontWeight.h>

namespace astrahome {

using apmf::Ptr;
using apmf::View;
using namespace apmf::iface::com::amazon::kepler::uitoolkit::graphics;
using namespace apmf::iface::com::amazon::kepler::uitoolkit::react;
using namespace apmf::iface::com::amazon::kepler::uitoolkit::view;
using ISubscription = apmf::iface::com::amazon::apmf::ISubscription;

// One destination, as JS serialised it (see src/AstraRail.tsx).
struct RailEntry {
  std::string id;
  std::string label;
  std::string icon;
  bool bottom{false};
  // A child names the fold-out it sits under; a parent has children.
  std::string parent;
  bool isParent{false};
  Ptr<ITextView> text;
  std::string shownLabel;
  float shownRoom{0};
  int shownMaxLines{0};
  int lines{1};
  // Whether the label needs a second line at the fold-out's width, measured
  // once per label and width.
  mutable std::string wrapLabel;
  mutable float wrapRoom{-1};
  mutable bool wraps{false};
};

// Where the floating panel and its rows sit, in dp.
struct RailGeometry {
  float row{0};     // row pitch
  float gap{0};     // between the main and bottom groups
  float top{0};     // panel top
  float height{0};  // panel height
  float scroll{0};  // offset within the panel's item list
  float maxScroll{0};
  int firstBottom{0};
  float mainBottom{0};  // foot of the scrolling main group
  float clock{0};       // band at the panel's foot for the clock, open only
};

// Everything one <AstraRail> draws, keyed by its root view.
struct RailState {
  Ptr<IView> root;
  Ptr<IView> canvasView;
  Ptr<IDrawableLayer> layer;
  std::vector<RailEntry> items;
  // The items drawn as rows, top to bottom: everything but the children of
  // a closed fold-out (or of any fold-out while the panel is shut).
  std::vector<int> rows;
  std::vector<int> rowOf;  // item index -> row, or -1

  // Props, as JS last sent them.
  std::string itemsText;
  std::string activeId;
  std::string accent{"#7B61FF"};
  std::string profileName;
  std::string profileAvatarUrl;
  float expandedWidth{228};
  std::string clockText;
  bool foldOpen{false};
  Ptr<ITextView> clock;
  std::string shownClock;

  // `highlight` is the row the D-pad is on; it only shows while open.
  int highlight{0};
  bool focused{false};
  // Open amount: 0 collapsed, 1 expanded. `open` is what it moves towards.
  float t{0};
  bool open{false};
  float scroll{0};
  // Select was pressed while the rail had focus; it fires on release.
  bool selectArmed{false};

  Ptr<IAnimator> animator;
  Ptr<IAnimatorListener> animatorListener;
  Ptr<ISubscription> animatorSubscription;
  std::uint32_t gen{0};

  Ptr<IFocusChangeListener> focusListener;
  Ptr<ISubscription> focusSubscription;
  Ptr<IViewLifecycleListener> lifecycleListener;
  Ptr<ISubscription> lifecycleSubscription;

  // Icon paths at the current scale, by icon id.
  std::unordered_map<std::string, Ptr<IPath>> icons;
  float iconScale{0};

  Size size{0, 0};
  bool parked{false};
};

// Native view manager for <AstraRail>; see src/AstraRailSpec.ts.
struct AstraRailViewManager
    : apmf::ApmfBase<AstraRailViewManager, IViewManager,
                     IPropsDelegate, ILayoutDelegate,
                     IContextDelegate, ICommandDispatchDelegate> {
  AstraRailViewManager(View<IViewModule> viewModule,
                       View<IGraphicsModule> graphicsModule);

  Ptr<IView> makeView();
  Ptr<IPropsRegistry> registerProps(
      View<IPropsRegistryBuilder> builder);
  void updateProps(View<IView> view, View<IJsObject> props);
  void updateLayout(View<IView> view, View<ILayout> layout);
  void updateContext(View<IContext> context);
  void dispatchCommand(View<IView> view, apmf::StringView command,
                       View<IJsArray> args);

  // Called from the delegates and listeners this manager installs.
  bool onKey(IView* key, View<IUIKeyEvent> event);
  void onFocusChanged(IView* key, bool gained);
  void onAnimFrame(IView* key, std::uint32_t gen, float t);
  void onAnimEnd(IView* key, std::uint32_t gen);
  void draw(IView* key, View<ICanvas> canvas);
  std::string accessibleLabel(IView* key);
  void onMounted(IView* key);
  void onUnmounted(IView* key);

 private:
  RailState* find(IView* key);
  float scaleOf(RailState const& s) const;
  void parseItems(RailState& s);
  void layout(RailState& s);
  void layoutLabels(RailState& s);
  void layoutClock(RailState& s, RailGeometry const& g, float k);
  void rebuildRows(RailState& s);
  int activeRow(RailState const& s) const;
  void setFold(RailState& s, bool open, bool emit);
  RailGeometry geometry(RailState const& s, float k) const;
  float rowCenter(RailState const& s, RailGeometry const& g, int index) const;
  // Whether a row sits wholly inside its group's visible area.
  bool rowShown(RailState const& s, RailGeometry const& g, int index) const;
  void revealHighlight(RailState& s);
  void setOpen(RailState& s, bool open);
  void moveHighlight(RailState& s, int step);
  void emitString(RailState& s, char const* event, char const* key,
                  std::string const& value);
  void emitFlag(RailState& s, char const* event, char const* key, bool value);
  Ptr<IPath> iconPath(RailState& s, std::string const& id,
                                  float size);
  Ptr<ITextLayout> text(std::string const& label, float fontPx,
                                    Color color, float width,
                                    int maxLines = 1,
                                    FontWeight weight = FontWeight::NORMAL) const;
  bool childWraps(RailEntry const& item, RailState const& s, float k) const;
  void park(IView* key);
  void sweepParked();

  Ptr<IViewModule> viewModule_;
  Ptr<IGraphicsModule> graphicsModule_;
  Ptr<IContext> context_;
  Ptr<IAccessibilityService> accessibility_;
  Ptr<IFocusManager> focusManager_;
  std::unordered_map<IView*, std::unique_ptr<RailState>> rails_;
  std::deque<IView*> parked_;
};

}  // namespace astrahome
