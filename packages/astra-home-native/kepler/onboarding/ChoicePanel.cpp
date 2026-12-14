#include "ChoicePanel.h"

#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/TileMode.h>

#include <algorithm>
#include <array>
#include <cmath>

namespace astrahome {
namespace onboarding {
using player::clamp;
using player::parseColor;
using player::withAlpha;

namespace {
constexpr float kRowPlain = 46, kRowDetail = 58, kGap = 8;
constexpr float kTightGap = 4, kMinPlain = 42, kMinDetail = 52;
constexpr float kMark = 52;  // room at the right for the radio or switch

Rect scaled(Rect r, float k) {
  return Rect{r.left * k, r.top * k, r.right * k, r.bottom * k};
}
bool empty(Rect r) { return r.right <= r.left || r.bottom <= r.top; }

Ptr<IPaint> gradient(Painter const& painter, Point from, Point to,
                     std::array<Color, 3> const& stops) {
  auto const paint = painter.fill({1, 1, 1, 1});
  paint->setShader(painter.graphics()->makeLinearGradientShader(
      from, to, stops, TileMode::CLAMP, nullptr, nullptr));
  return paint;
}

RRect rounded(Rect box, float r) {
  float const cap =
      std::min(r, std::min(box.right - box.left, box.bottom - box.top) / 2);
  return RRect{box, Point{cap, cap}, Point{cap, cap}, Point{cap, cap},
               Point{cap, cap}};
}
}  // namespace

// ---- ChoiceList -----------------------------------------------------------

void ChoiceList::layout(std::vector<Choice> const& choices, ChoiceStyle style,
                        int focus, Rect area, Palette const& p,
                        Color accentText, LabelFn const& label) {
  style_ = style;
  area_ = area;
  count_ = choices.size();
  rows_.clear();
  bottom_ = area.top;
  if (choices.empty()) {
    first_ = 0;
    return;
  }
  bool detail = false;
  for (auto const& c : choices) detail = detail || !c.detail.empty();
  float h =
      style == ChoiceStyle::Setting ? kRowPlain : detail ? kRowDetail : kRowPlain;
  float gap = kGap;
  // A list that nearly fits closes up (tighter gaps, then rows down to a
  // floor that still holds the type) rather than hide its last row.
  float const span = area.bottom - area.top;
  float const n = static_cast<float>(count_);
  if (n * h + (n - 1) * gap > span) {
    float const tight = kTightGap;
    float const floor = detail && style != ChoiceStyle::Setting ? kMinDetail
                                                                : kMinPlain;
    float const squeezed = std::floor((span - (n - 1) * tight) / n);
    if (squeezed >= floor) {
      h = std::min(h, squeezed);
      gap = tight;
    }
  }
  std::size_t const fit = std::max<std::size_t>(
      1, static_cast<std::size_t>((span + gap) / (h + gap)));
  // Scroll only as far as the focused row needs.
  if (first_ + fit > count_) first_ = count_ > fit ? count_ - fit : 0;
  if (focus >= 0 && static_cast<std::size_t>(focus) < count_) {
    auto const f = static_cast<std::size_t>(focus);
    if (f < first_) first_ = f;
    if (f >= first_ + fit) first_ = f - fit + 1;
  }
  auto const primary = p.get("textPrimary"), body = p.get("textBody"),
             secondary = p.get("textSecondary");
  float const l = area.left, r = area.right;
  float y = area.top;
  for (std::size_t i = first_; i < count_ && i < first_ + fit; ++i) {
    auto const& c = choices[i];
    bool const focused = focus == static_cast<int>(i);
    Row row{i, Rect{l, y, r, y + h}, c.selected, focused, {0, 0, 0, 0}, false,
            Rect{0, 0, 0, 0}};
    float x = l + 20;
    if (style == ChoiceStyle::Swatch) {
      row.hasSwatch = true;
      row.swatch = parseColor(c.badge, accentText);
      x = l + 52;
    }
    float const cy = y + h / 2;
    float end = r - (style == ChoiceStyle::Setting ? 20 : kMark);
    // The badge pill sits left of the mark; measure it first.
    if (!c.badge.empty() && style != ChoiceStyle::Swatch) {
      auto const sz = label(c.badge, end - 8 - 150, cy - 6.5f, 150, 9.5f,
                            accentText, Weight::Bold, Align::Right, 1);
      row.badge = Rect{end - 16 - sz.width, cy - 10, end, cy + 10};
      end = row.badge.left - 10;
    }
    auto const color = focused ? primary : body;
    auto const weight = focused ? Weight::Bold : Weight::Medium;
    if (style == ChoiceStyle::Setting) {
      float const mid = l + (r - l) * 0.52f;
      label(c.label, x, cy - 9.5f, mid - x - 8, 15, color, weight, Align::Left,
            1);
      label(c.detail, mid, cy - 9, r - 44 - mid, 14,
            focused ? primary : secondary, Weight::Medium, Align::Right, 1);
    } else if (c.detail.empty()) {
      label(c.label, x, cy - 9.5f, end - x, 15, color, weight, Align::Left, 1);
    } else {
      label(c.label, x, y + 10, end - x, 15, color, weight, Align::Left, 1);
      label(c.detail, x, y + 32, end - x, 11.5f, secondary, Weight::Regular,
            Align::Left, 1);
    }
    rows_.push_back(row);
    y += h + gap;
  }
  bottom_ = y - gap;
}

Rect ChoiceList::rowBox(std::size_t index) const {
  for (auto const& row : rows_)
    if (row.index == index) return row.box;
  return Rect{0, 0, 0, 0};
}

void ChoiceList::draw(View<ICanvas> c, Painter const& painter,
                      Palette const& p, Color accent, float k) const {
  auto const secondary = p.get("textSecondary"),
             primary = p.get("textPrimary"), surface = p.get("rowSurface");
  for (auto const& row : rows_) {
    auto const box = scaled(row.box, k);
    // The owner draws the focus highlight over this, gliding between rows.
    painter.fillRRect(c, box, 12 * k, withAlpha(surface, .72f));
    bool const marked = row.selected && style_ != ChoiceStyle::Toggle &&
                        style_ != ChoiceStyle::Setting;
    if (marked) painter.fillRRect(c, box, 12 * k, withAlpha(accent, .14f));
    float const cy = (row.box.top + row.box.bottom) / 2;
    float const r = row.box.right;
    if (row.hasSwatch) {
      painter.fillCircle(c, {(row.box.left + 26) * k, cy * k}, 12 * k,
                         withAlpha(primary, .85f));
      painter.fillCircle(c, {(row.box.left + 26) * k, cy * k}, 10.5f * k,
                         row.swatch);
    }
    if (!empty(row.badge))
      painter.fillRRect(c, scaled(row.badge, k), 10 * k,
                        withAlpha(accent, .2f));
    switch (style_) {
      case ChoiceStyle::Radio:
      case ChoiceStyle::Swatch: {
        Point const centre{(r - 26) * k, cy * k};
        c->drawCircle(centre, 9 * k,
                      painter.stroke(row.selected ? accent
                                                  : withAlpha(secondary, .6f),
                                     2 * k));
        if (row.selected) painter.fillCircle(c, centre, 4.5f * k, accent);
        break;
      }
      case ChoiceStyle::Toggle: {
        bool const on = row.selected;
        painter.fillRRect(c, scaled(Rect{r - 52, cy - 9, r - 18, cy + 9}, k),
                          9 * k, on ? accent : withAlpha(secondary, .35f));
        painter.fillCircle(c, {(on ? r - 27 : r - 43) * k, cy * k}, 6.5f * k,
                           primary);
        break;
      }
      case ChoiceStyle::Setting:
        if (row.focused) {
          float const mid = row.box.left + (row.box.right - row.box.left) * .52f;
          painter.icon(c, "left", {(mid - 2) * k, cy * k}, 15 * k, primary);
          painter.icon(c, "right", {(r - 22) * k, cy * k}, 15 * k, primary);
        }
        break;
    }
  }
  // A short track shows there is more above or below.
  if (!rows_.empty() && rows_.size() < count_) {
    float const span = area_.bottom - area_.top;
    float const step = span / count_;
    float const top = area_.top + step * first_;
    painter.fillRRect(
        c, scaled(Rect{area_.right + 8, top, area_.right + 11,
                       top + step * rows_.size()},
                  k),
        1.5f * k, withAlpha(secondary, .55f));
  }
}

// ---- Previews -------------------------------------------------------------

void drawStill(View<ICanvas> c, Painter const& painter, float k, Rect box) {
  auto const b = scaled(box, k);
  float const w = b.right - b.left, h = b.bottom - b.top;
  // Dusk: deep blue overhead, warm at the horizon.
  c->drawRRect(rounded(b, 12 * k),
               gradient(painter, {b.left, b.top}, {b.left, b.bottom},
                        {Color{.09f, .13f, .26f, 1}, Color{.42f, .29f, .43f, 1},
                         Color{.92f, .6f, .36f, 1}}));
  painter.fillCircle(c, {b.left + w * .64f, b.top + h * .6f}, h * .11f,
                     Color{1, .86f, .6f, .9f});
  // Hills in front of the sun, rounded at the foot like the frame.
  Color const land{.05f, .07f, .11f, 1};
  float const ridge = b.top + h * .66f;
  painter.fillCircle(c, {b.left + w * .2f, ridge + h * .5f}, h * .55f, land);
  painter.fillCircle(c, {b.left + w * .85f, ridge + h * .62f}, h * .6f, land);
  c->drawRRect(rounded(Rect{b.left, ridge + h * .12f, b.right, b.bottom}, 12 * k),
               painter.fill(land));
}

Rect layoutCaption(CaptionSample const& s, Rect still, LabelFn const& label) {
  float const size = clamp(s.size, 10, 26);
  float const width = still.right - still.left - 28;
  float const x = still.left + 14;
  float const lineH = size * 1.3f;
  float const y = still.bottom - 16 - lineH;
  if (!s.background)
    label(s.text, x + 1.2f, y + 1.5f, width, size, {0, 0, 0, .9f}, Weight::Bold,
          Align::Center, 2);
  auto const sz =
      label(s.text, x, y, width, size, s.color, Weight::Bold, Align::Center, 2);
  float const cx = x + width / 2;
  return Rect{cx - sz.width / 2 - 8, y - 3, cx + sz.width / 2 + 8,
              y + sz.height + 3};
}

void drawCaptionBox(View<ICanvas> c, Painter const& painter, float k,
                    Rect text) {
  painter.fillRRect(c, scaled(text, k), 4 * k, {0, 0, 0, .78f});
}

void drawAccentPreview(View<ICanvas> c, Painter const& painter,
                       Palette const& p, float k, Rect box, Color accent) {
  auto const S = [k](float l, float t, float r, float b) {
    return Rect{l * k, t * k, r * k, b * k};
  };
  float const l = box.left, t = box.top, r = box.right, b = box.bottom;
  painter.fillRRect(c, scaled(box, k), 14 * k, p.get("screen"));
  float const heroB = t + (b - t) * .5f;
  c->drawRRect(rounded(S(l + 12, t + 12, r - 12, heroB), 10 * k),
               gradient(painter, {l * k, t * k}, {r * k, heroB * k},
                        {withAlpha(accent, .62f), withAlpha(accent, .24f),
                         withAlpha(accent, .06f)}));
  auto const white = p.get("textPrimary");
  painter.fillRRect(c, S(l + 30, heroB - 64, l + 160, heroB - 54), 3 * k,
                    withAlpha(white, .9f));
  painter.fillRRect(c, S(l + 30, heroB - 46, l + 120, heroB - 40), 3 * k,
                    withAlpha(white, .45f));
  painter.fillRRect(c, S(l + 30, heroB - 30, l + 100, heroB - 16), 7 * k,
                    accent);
  // A row title, then four cards with the second in focus.
  painter.fillRRect(c, S(l + 14, heroB + 14, l + 74, heroB + 19), 2.5f * k,
                    withAlpha(accent, .9f));
  float const top = heroB + 30, bottom = b - 16;
  float const w = (r - l - 28 - 30) / 4;
  for (int i = 0; i < 4; ++i) {
    float const x = l + 14 + i * (w + 10);
    auto const card = S(x, top, x + w, bottom);
    painter.fillRRect(c, card, 6 * k, p.get("rowSurface"));
    if (i == 1)
      painter.strokeRRect(c, S(x - 3, top - 3, x + w + 3, bottom + 3), 8 * k,
                          2.5f * k, accent);
  }
}

void drawQr(View<ICanvas> c, Painter const& painter, float k, Rect box, int n,
            std::string const& bits) {
  // QR version 40 is 177 modules wide. Bound the size before multiplying.
  if (n <= 0 || n > 177 || bits.size() < static_cast<std::size_t>(n * n))
    return;
  painter.fillRRect(c, scaled(box, k), 8 * k, {1, 1, 1, 1});
  // Four light modules all round, whole pixels per module.
  float const side = (box.right - box.left) * k;
  float const m = std::floor(side / (n + 8));
  if (m < 1) return;
  float const x0 = box.left * k + (side - m * n) / 2;
  float const y0 = box.top * k + (side - m * n) / 2;
  auto const ink = painter.fill({0, 0, 0, 1});
  for (int row = 0; row < n; ++row) {
    int run = -1;
    for (int col = 0; col <= n; ++col) {
      bool const dark = col < n && bits[row * n + col] == '1';
      if (dark && run < 0) run = col;
      if (!dark && run >= 0) {
        c->drawRect(Rect{x0 + run * m, y0 + row * m, x0 + col * m,
                         y0 + (row + 1) * m},
                    ink);
        run = -1;
      }
    }
  }
}

}  // namespace onboarding
}  // namespace astrahome
