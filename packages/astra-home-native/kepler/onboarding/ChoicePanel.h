#pragma once

// A choice list and the live previews beside it, drawn with PlayerDraw.
// Onboarding uses them on every question page; they take no onboarding
// types, so Settings can adopt them for its subtitle and accent pickers.
//
// Like the rest of the native views: layout in dp on the 960 x 540 canvas,
// multiplied by the view's `k` when drawn. Text goes into text views through
// a LabelFn the owner supplies (it owns the reusable slots); shapes are drawn
// into the owner's DrawLayer by draw().

#include <functional>
#include <string>
#include <vector>

#include "../player/PlayerDraw.h"

namespace astrahome {
namespace onboarding {

using player::Align;
using player::Painter;
using player::Palette;
using player::Weight;

struct Choice {
  std::string label, detail, badge;
  bool selected{false};
};

// Places one text with its top-left at (x, y), `width` wide, all in dp.
// Returns the measured size in dp.
using LabelFn =
    std::function<Size(std::string const& text, float x, float y, float width,
                       float font, Color color, Weight weight, Align align,
                       int maxLines)>;

enum class ChoiceStyle {
  Radio,    // one answer: a radio mark on the chosen row
  Toggle,   // many answers: an on/off switch per row
  Swatch,   // colours: the badge is a #RRGGBB swatch, the mark a radio
  Setting,  // each row is a setting; detail is its value, Left/Right change it
};

// A vertical list with uniform rows. It scrolls only as far as it must to
// keep the focused row whole, and lays out only the rows in view.
class ChoiceList {
 public:
  // `focus` may point past the list (at a field or button after it).
  void layout(std::vector<Choice> const& choices, ChoiceStyle style,
              int focus, Rect area, Palette const& palette, Color accentText,
              LabelFn const& label);
  // Row surfaces and marks. The focus highlight is the owner's, drawn over
  // this so it can glide between rows.
  void draw(View<ICanvas> canvas, Painter const& painter,
            Palette const& palette, Color accent, float k) const;
  // A row's box in dp; empty when the row is scrolled out of view.
  Rect rowBox(std::size_t index) const;
  // Where the visible rows end, in dp.
  float bottom() const { return bottom_; }
  // Forgets the scroll position (a new page).
  void reset() { first_ = 0; }

 private:
  struct Row {
    std::size_t index;
    Rect box;
    bool selected, focused;
    Color swatch;
    bool hasSwatch;
    Rect badge;  // empty: no badge pill
  };
  std::vector<Row> rows_;
  ChoiceStyle style_{ChoiceStyle::Radio};
  std::size_t first_{0};
  std::size_t count_{0};
  float bottom_{0};
  Rect area_{0, 0, 0, 0};
};

// ---- Previews ------------------------------------------------------------

// A dusk "film still" filling `box`, for a caption to sit on.
void drawStill(View<ICanvas> canvas, Painter const& painter, float k, Rect box);
// A subtitle line centred near the still's foot, as the player shows it.
// Places the text (and its shadow) through `label` and returns the text's
// box in dp, for drawCaptionBox.
struct CaptionSample {
  std::string text;
  float size{15};
  Color color{1, 1, 1, 1};
  bool background{false};
};
Rect layoutCaption(CaptionSample const& sample, Rect still,
                   LabelFn const& label);
// The dark box behind a caption whose style is "background".
void drawCaptionBox(View<ICanvas> canvas, Painter const& painter, float k,
                    Rect text);

// A small Home: hero, a row of cards with the focused one ringed, a button,
// all in `accent`, so a colour can be judged before it is picked.
void drawAccentPreview(View<ICanvas> canvas, Painter const& painter,
                       Palette const& palette, float k, Rect box,
                       Color accent);

// A QR code on a white square: `bits` is row-major '0'/'1', n x n.
void drawQr(View<ICanvas> canvas, Painter const& painter, float k, Rect box,
            int n, std::string const& bits);

}  // namespace onboarding
}  // namespace astrahome
