#pragma once

// <AstraPlayerOptions>: the Menu pop-up (Playback Options), drawn natively.
// Display only: it never takes focus and sends no events.
//
// Layout (dp on a 960 x 540 screen; k = view width / 960). Give the view the
// whole screen. It draws one panel inside its frame and sizes it to its
// contents, as the React Native pop-up it replaces did:
//   panel    top 22, left and right 26, max height 335, padding 12, radius 4.
//            With fewer columns than `W` slots, each column keeps its width
//            from W slots and the panel shrinks to fit and centres.
//   title    14, heaviest weight, 2 under
//   stream   11, 8 under (the line under the title)
//   columns  side by side, equal width, 9 apart. Each: a heading (10, heavy,
//            4 under) and a scroller of at most 275 (less when the panel's
//            335 would be passed) that holds the rows and then the hint.
//   row      min height 22, radius 4, 4 apart, 6 side padding. A radio (9
//            ring, 4 dot when selected, 4.5 before the label), the label
//            (9 bold, one line, ellipsis) and, right-aligned, the badge
//            (6.5 bold, radius 2, padding 3 x 1).
//   hint     8 on an 11 line; empty text is 9.
// Each column scrolls on its own. When `focusColumn`/`focusRow` change, the
// column moves its content (a short slide on the native animator, no JS) to
// keep the focused row in view; the last row also reveals the hint.
//
// Props
//   model        the contents, one string (below)
//   focusColumn  index of the focused column, or -1
//   focusRow     index of the focused row in that column, or -1
//   palette      `key=#RRGGBBAA;...` (see PlayerDraw.h)
//
// Model string (built by optionsViewProps in
// src/screens/PlayerScreen/overlay/optionsProps.ts)
//   AO1                                   header, always first
//   T|<title>
//   S|<stream info line>
//   W|<slots>                             columns the panel is sized for;
//                                         absent: the column count
//   C|<heading>|<empty text>|<hint>       starts a column; '' for none
//   R|<selected 0/1>|<label>|<tone>|<badge label>   a row of that column
//   Records are separated by a newline; fields by '|'. Inside a field a
//   backslash escapes: "\\" is a backslash, "\|" a bar, "\n" a line break.
//   Tone is 'i' (Instant), 'r' (Reloads) or '' (no badge). Unknown records
//   are skipped, and a model without the AO1 header draws nothing.
//
// Palette keys read
//   panelBackground    the panel
//   rowSurface         a row at rest
//   rowSelected        the selected row
//   focusFill          the focused row's fill
//   focusRing          the focused row's ring
//   focusRingWidth     that ring's width, in dp
//   radioRing          the radio's ring
//   radioRingSelected  the radio's ring when selected
//   radioDot           the radio's dot
//   textPrimary        title and row labels
//   textSecondary      hint and empty text
//   headingAccent      column headings
//   streamInfo         the stream info line
//   badgeInstantSurface, badgeInstantText, badgeReloadSurface,
//   badgeReloadText    the Instant and Reloads badges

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

struct OptionsRowData {
  std::string label;
  bool selected{false};
  char tone{0};  // 'i', 'r' or 0 for no badge
  std::string badge;
};

struct OptionsColumnData {
  std::string heading;
  std::string emptyText;
  std::string hint;
  std::vector<OptionsRowData> rows;
};

struct OptionsData {
  bool valid{false};
  std::string title;
  std::string streamInfo;
  int slots{0};  // 0 when the model has no W record
  std::vector<OptionsColumnData> columns;
};

// Parses the model string; an unreadable string gives valid = false.
OptionsData parseOptionsModel(std::string const& text);

// Where one row sits, in its column's content coordinates (px).
struct OptionsRowGeom {
  Rect box{0, 0, 0, 0};
  Point radio{0, 0};
  bool hasBadge{false};
  Rect badgeBox{0, 0, 0, 0};
};

// One column's views: a clipping box over a content view that slides.
struct OptionsColumnView {
  Ptr<IView> clip;
  Ptr<IView> content;
  player::DrawLayer layer;
  player::TextSlot heading;
  player::TextSlot hint;
  player::TextSlot empty;
  std::vector<std::unique_ptr<player::TextSlot>> labels;
  std::vector<std::unique_ptr<player::TextSlot>> badges;
  std::vector<OptionsRowGeom> geom;
  float contentH{0};
  float viewH{0};
  float scroll{0};
  bool used{false};
  player::PlayerAnim anim;
};

// Everything one <AstraPlayerOptions> draws, keyed by its root view.
struct OptionsState {
  Ptr<IView> root;
  player::DrawLayer panel;
  player::TextSlot title;
  player::TextSlot stream;
  std::vector<std::unique_ptr<OptionsColumnView>> columns;

  // Props, as JS last sent them.
  std::string modelText;
  OptionsData data;
  int focusColumn{-1};
  int focusRow{-1};
  player::Palette palette;
  bool paletteLoaded{false};

  player::LifecycleHook hook;
  Size size{0, 0};
  Size panelSize{0, 0};  // the panel's own px size, from layout()
  bool parked{false};
};

// Native view manager for <AstraPlayerOptions>; see
// src/AstraPlayerOptionsSpec.ts.
struct AstraPlayerOptionsViewManager
    : apmf::ApmfBase<AstraPlayerOptionsViewManager, IViewManager,
                     IPropsDelegate, ILayoutDelegate, IContextDelegate> {
  AstraPlayerOptionsViewManager(View<IViewModule> viewModule,
                                View<IGraphicsModule> graphicsModule);

  Ptr<IView> makeView();
  Ptr<IPropsRegistry> registerProps(View<IPropsRegistryBuilder> builder);
  void updateProps(View<IView> view, View<IJsObject> props);
  void updateLayout(View<IView> view, View<ILayout> layout);
  void updateContext(View<IContext> context);

 private:
  OptionsColumnView& column(OptionsState& s, std::size_t index);
  void layout(OptionsState& s);
  void layoutColumn(OptionsState& s, OptionsColumnView& c,
                    OptionsColumnData const& data, float width, float k);
  float wantedScroll(OptionsState const& s, std::size_t index) const;
  void refocus(OptionsState& s);
  void drawPanel(OptionsState& s, View<ICanvas> canvas);
  void drawColumn(OptionsState& s, std::size_t index, View<ICanvas> canvas);
  void onMounted(IView* key);
  void onUnmounted(IView* key);

  Ptr<IViewModule> viewModule_;
  Ptr<IGraphicsModule> graphicsModule_;
  Ptr<IContext> context_;
  player::Painter painter_;
  player::ViewStates<OptionsState> states_;
};

}  // namespace astrahome
