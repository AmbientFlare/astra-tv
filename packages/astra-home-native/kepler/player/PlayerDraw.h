#pragma once

// Shared drawing helpers for the player's native views (chrome, seek bar and
// the views after them: buttons, chapters, options pop-up, prompts).
//
// Every player view is display only: props in, pixels out, no focus and no
// events. They draw shapes into one drawable layer, put text in text views
// and images in image views, and animate on the toolkit's animator only.
// Nothing runs while idle.
//
// What is here
//   Palette        parses the `palette` prop into colours, with defaults.
//   Painter        paints, text layouts, rounded rects, the focus fill and
//                  ring, vector icons and arcs. One per view manager.
//   TextSlot       a text view that rebuilds its layout only when the text
//                  or its style changes.
//   DrawLayer      a view whose pixels come from a callback.
//   PlayerAnim     one float animation (fade, progress) with a generation
//                  guard; Timer is a one-shot task on the UI run loop.
//   LifecycleHook  mount and unmount callbacks.
//   ViewStates     the map from a root view to its state, with the parking
//                  of unmounted views the Home views use.
//
// Units: layout is in dp on a 960 x 540 screen. Each view works out a
// dp-to-pixel scale `k` from the size React Native gives it, and multiplies
// every dp value by `k` when it lays out or draws.
//
// Palette prop
//   `palette` is a string: `key=#RRGGBBAA;key=#RRGGBBAA;...` (#RRGGBB is
//   accepted too, and means opaque). `focusRingWidth` is a plain number in
//   dp, such as `focusRingWidth=1.5`. TS builds it with encodePalette()
//   (src/screens/PlayerScreen/overlay/paletteCodec.ts). C++ parses it once
//   per change; a key that is missing or malformed takes the built-in
//   default in kDefaults below (the Midnight theme).
//
// Palette keys, by who reads them
//   AstraPlayerChrome
//     scrimFar         the outermost band row, nearest the picture (the
//                      lightest of the three stepped rows)
//     scrimMid         the middle band row
//     scrimBand        the band itself, at the screen edge
//     textPrimary      title, clock, hold label, notice text
//     textSecondary    subtitle and status line
//     accent           the hold ring's progress arc
//     seekTrack        the hold ring's unfilled track
//     panelBackground  the hold and notice pill
//   AstraSeekBar
//     seekTrack        the full track; buffered is this colour, stronger
//     seekPlayed       the played part, the marker and the time labels
//     seekPreview      the pending-seek part, and the target time
//     chapterTick      chapter ticks on the track
//     thumbPlaceholder the thumbnail's tile while its sheet loads
//     textPrimary      the elapsed and remaining labels
//     textSecondary    the step label ("+30 s", "x3")
//     focusRing        the ring round the large marker when focused
//     focusRingWidth   that ring's width, in dp
//   Read by the later views (buttons, chapters, options, prompts)
//     focusFill, focusRing, focusRingWidth, panelBackground, rowSurface,
//     rowSelected, radioRing, radioRingSelected, radioDot, textBody,
//     textOnAccent, headingAccent, streamInfo, badgeInstantSurface,
//     badgeInstantText, badgeReloadSurface, badgeReloadText, scrimDim,
//     scrimBackdrop, cardOutline.
//   AstraOnboarding (besides the keys above)
//     screen           the page colour under the accent wash
//     textError        a failed step's message

#include <array>
#include <cstdint>
#include <deque>
#include <functional>
#include <memory>
#include <string>
#include <unordered_map>
#include <vector>

#include <apmf/apmf_base.h>
#include <apmf/iface/com/amazon/apmf/ISubscription.h>
#include <apmf/iface/com/amazon/apmf/Uuid.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/Color.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/ICanvas.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/IDrawableLayer.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/IGraphicsModule.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/IPaint.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/IPath.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/IRunLoop.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/ITask.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/ITextLayout.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/Point.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/RRect.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/Rect.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/Size.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IAnimator.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IAnimatorListener.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/ITextView.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IView.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IViewLifecycleListener.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IViewModule.h>
#include <apmf/ptr.h>
#include <apmf/string.h>

namespace astrahome {

using apmf::Ptr;
using apmf::View;
using namespace apmf::iface::com::amazon::kepler::uitoolkit::graphics;
using namespace apmf::iface::com::amazon::kepler::uitoolkit::view;
using ISubscription = apmf::iface::com::amazon::apmf::ISubscription;

namespace player {

// ---- Colours --------------------------------------------------------------

// '#RRGGBB' or '#RRGGBBAA'; anything else gives the fallback.
Color parseColor(std::string const& text, Color fallback);
Color withAlpha(Color color, float alpha);  // alpha is multiplied in

class Palette {
 public:
  // Parses `text` if it differs from the last one. True when it changed (and
  // always the first time), so a view knows to redraw.
  bool update(std::string const& text);
  Color get(char const* key) const;
  // A plain number such as focusRingWidth, or the fallback.
  float number(char const* key, float fallback) const;

 private:
  bool loaded_{false};
  std::string source_;
  std::unordered_map<std::string, std::string> values_;
};

// ---- Small helpers --------------------------------------------------------

BorderRadius radius(float r);
void show(Ptr<IView> const& v, bool visible);
std::vector<std::string> splitOn(std::string const& joined, char sep);
// Splits one record on unescaped '|' and removes the escapes: '\\' a
// backslash, '\|' a bar, '\n' a line break (the options and chapters
// props).
std::vector<std::string> splitFields(std::string const& line);
Size measureText(Ptr<ITextLayout> const& layout);  // widest line, full height
float clamp(float v, float lo, float hi);

// ---- Text -----------------------------------------------------------------

enum class Align { Left, Center, Right };
enum class Weight { Regular, Medium, Bold, Heavy };

// What a text layout is made of. Sizes are in px (dp times the view's k).
struct TextSpec {
  std::string label;
  float fontPx{12};
  Color color{1, 1, 1, 1};
  Weight weight{Weight::Regular};
  int maxLines{1};
  Align align{Align::Left};
  float lineHeight{0};  // a multiple of the font size; 0 for the default
};

// ---- Painter --------------------------------------------------------------

// Icons are vector paths on a 24-unit grid, in the same absolute M, L, C, Q,
// A and Z commands as rail/Icons.h. `filled` icons are also filled.
struct PlayerIcon {
  char const* id;
  char const* path;
  bool filled;
};

class Painter {
 public:
  explicit Painter(Ptr<IGraphicsModule> graphics)
      : graphics_(std::move(graphics)) {}

  Ptr<IGraphicsModule> const& graphics() const { return graphics_; }

  Ptr<IPaint> fill(Color color) const;
  Ptr<IPaint> stroke(Color color, float widthPx, bool round = true) const;
  // Lays text out within `width` px. The same system font as AstraStage.
  Ptr<ITextLayout> text(TextSpec const& spec, float width) const;

  void fillRRect(View<ICanvas> canvas, Rect box, float radiusPx,
                 Color color) const;
  void strokeRRect(View<ICanvas> canvas, Rect box, float radiusPx,
                   float widthPx, Color color) const;
  void fillCircle(View<ICanvas> canvas, Point center, float radiusPx,
                  Color color) const;
  // The app's focus look: the focus fill, then the ring of `focusRingWidth`
  // dp (1.5 by default) in `focusRing`, drawn inside the box so nothing
  // clips it. Focus never changes a size.
  void focusBox(View<ICanvas> canvas, Rect box, float radiusPx, float k,
                Palette const& palette) const;

  // An icon centred on `center`, `sizePx` square. Unknown ids draw nothing.
  void icon(View<ICanvas> canvas, char const* id, Point center, float sizePx,
            Color color) const;
  // A clockwise arc from twelve o'clock; `sweep` is 0..1 of a full turn.
  Ptr<IPath> arc(float radiusPx, float sweep) const;

 private:
  struct Icon {
    Ptr<IPath> path;
    bool filled;
  };
  Icon const* iconPath(char const* id, float sizePx) const;

  Ptr<IGraphicsModule> graphics_;
  mutable std::unordered_map<std::string, Icon> icons_;
};

// ---- Text views -----------------------------------------------------------

// A text view that is never focusable and rebuilds its layout only when the
// spec or the width changes.
class TextSlot {
 public:
  void create(View<IViewModule> viewModule, Painter const& painter);
  Ptr<ITextView> const& view() const { return view_; }
  // Lays `spec` out in a box `boxW` px wide with its top-left at (x, y).
  // Returns the measured size of the text. An empty label hides the slot.
  Size place(Painter const& painter, TextSpec const& spec, float x, float y,
             float boxW);
  void hide();
  void setOpacity(float alpha);

 private:
  Ptr<ITextView> view_;
  std::string signature_;
  Size size_{0, 0};
};

// ---- Drawing into a layer -------------------------------------------------

// A view whose pixels come from `draw`, called with a canvas in the view's
// own coordinates, origin top-left.
class DrawLayer {
 public:
  void create(View<IViewModule> viewModule, Painter const& painter,
              std::function<void(View<ICanvas>)> draw);
  Ptr<IView> const& view() const { return view_; }
  void place(Point offset, Size size);
  void invalidate();

 private:
  Ptr<IView> view_;
  Ptr<IDrawableLayer> layer_;
};

// ---- Animation and timers -------------------------------------------------

// One float animation. Starting another cancels the first, whose reports are
// ignored. On the device an animator's end report can fail to arrive, so a
// frame that reaches the end value counts as the end too.
class PlayerAnim {
 public:
  PlayerAnim() = default;
  PlayerAnim(PlayerAnim const&) = delete;
  PlayerAnim& operator=(PlayerAnim const&) = delete;
  ~PlayerAnim() { stop(); }

  void run(View<IViewModule> viewModule, float from, float to, int ms,
           bool linear, std::function<void(float)> onFrame,
           std::function<void()> onEnd = {});
  // Stops without reporting an end.
  void stop();
  bool running() const { return running_; }

  void frame(std::uint32_t gen, float value);
  void ended(std::uint32_t gen);

 private:
  Ptr<IAnimator> animator_;
  Ptr<IAnimatorListener> listener_;
  Ptr<ISubscription> subscription_;
  std::function<void(float)> onFrame_;
  std::function<void()> onEnd_;
  std::uint32_t gen_{0};
  float to_{0};
  bool running_{false};
};

// A one-shot task on the UI run loop.
class Timer {
 public:
  Timer() = default;
  Timer(Timer const&) = delete;
  Timer& operator=(Timer const&) = delete;
  ~Timer() { cancel(); }

  // Restarts the timer. With no run loop `fn` runs at once.
  void start(Ptr<IGraphicsModule> const& graphics, int ms,
             std::function<void()> fn);
  void cancel();
  bool pending() const { return pending_; }
  void fire();

 private:
  Ptr<ITask> task_;
  Ptr<IRunLoop> runLoop_;
  apmf::iface::com::amazon::apmf::Uuid id_{};
  std::function<void()> fn_;
  bool pending_{false};
};

class LifecycleHook {
 public:
  LifecycleHook() = default;
  LifecycleHook(LifecycleHook const&) = delete;
  LifecycleHook& operator=(LifecycleHook const&) = delete;
  ~LifecycleHook();

  void attach(View<IView> view, std::function<void()> onMount,
              std::function<void()> onUnmount);
  void mounted() const { if (onMount_) onMount_(); }
  void unmounted() const { if (onUnmount_) onUnmount_(); }

 private:
  Ptr<IViewLifecycleListener> listener_;
  Ptr<ISubscription> subscription_;
  std::function<void()> onMount_;
  std::function<void()> onUnmount_;
};

// Makes views unfocusable. The player's views never take focus.
void makeInert(View<IViewModule> viewModule,
               std::initializer_list<Ptr<IView>> views);

// ---- State per view -------------------------------------------------------

// Everything one view instance draws, keyed by its root view. A view the
// window detaches is parked: its owner lets go of images and anything
// running. Past `maxParked` the oldest is freed, so the state's destructor
// must release whatever it subscribed to.
template <class State>
class ViewStates {
 public:
  explicit ViewStates(std::size_t maxParked = 2) : maxParked_(maxParked) {}

  State* find(IView* key) {
    auto const it = map_.find(key);
    return it == map_.end() ? nullptr : it->second.get();
  }
  void add(IView* key, std::unique_ptr<State> state) {
    // A freed view's address can be reused by a new one; the new one wins.
    unpark(key);
    map_[key] = std::move(state);
  }
  bool isParked(IView* key) const {
    for (auto* k : parked_) {
      if (k == key) return true;
    }
    return false;
  }
  void park(IView* key) {
    if (!find(key) || isParked(key)) return;
    parked_.push_back(key);
    while (parked_.size() > maxParked_) {
      IView* const oldest = parked_.front();
      parked_.pop_front();
      map_.erase(oldest);
    }
  }
  void unpark(IView* key) {
    for (auto it = parked_.begin(); it != parked_.end(); ++it) {
      if (*it == key) {
        parked_.erase(it);
        return;
      }
    }
  }

 private:
  std::size_t maxParked_;
  std::unordered_map<IView*, std::unique_ptr<State>> map_;
  std::deque<IView*> parked_;
};

}  // namespace player
}  // namespace astrahome
