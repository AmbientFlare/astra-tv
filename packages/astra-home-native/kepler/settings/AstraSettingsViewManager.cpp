#include "AstraSettingsViewManager.h"

#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/TileMode.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IFrame.h>

#include <algorithm>
#include <array>
#include <cmath>
#include <cstdlib>
namespace astrahome {
using namespace player;
namespace {
std::string at(std::vector<std::string> const& v, size_t i) {
  return i < v.size() ? v[i] : "";
}

}  // namespace
SettingsData parseSettingsModel(std::string const& text) {
  SettingsData d;
  auto lines = splitOn(text, '\n');
  if (lines.empty()) return d;
  auto h = splitOn(lines[0], '\t');
  if (at(h, 0) != "header") return d;
  d.valid = true;
  d.title = at(h, 1);
  d.hint = at(h, 2);
  d.server = at(h, 3);
  d.address = at(h, 4);
  d.connection = at(h, 5);
  d.subtitle = at(h, 6);
  d.color = at(h, 7);
  d.size = at(h, 8);
  d.style = at(h, 9);
  for (size_t i = 1; i < lines.size(); ++i) {
    auto f = splitOn(lines[i], '\t');
    if (at(f, 0) == "section" && d.sections.size() < 6)
      d.sections.push_back({at(f, 1), at(f, 2), at(f, 3)});
    else if (at(f, 0) == "row") {
      SettingsRow r;
      r.group = at(f, 1);
      r.title = at(f, 2);
      r.value = at(f, 3);
      r.kind = at(f, 4);
      r.tag = at(f, 5);
      r.disabled = at(f, 6) == "1";
      r.swatch = at(f, 7);
      d.rows.push_back(std::move(r));
    }
  }
  return d;
}
AstraSettingsViewManager::AstraSettingsViewManager(View<IViewModule> vm,
                                                   View<IGraphicsModule> gm)
    : vm_(vm), graphics_(gm), painter_(gm), states_(1) {}
void AstraSettingsViewManager::updateContext(View<IContext> c) { context_ = c; }
Ptr<IView> AstraSettingsViewManager::makeView() {
  auto s = std::make_unique<SettingsState>();
  auto raw = s.get();
  s->root = vm_->makeView();
  makeInert(vm_, {s->root});
  s->draw.create(vm_, painter_,
                 [this, raw](View<ICanvas> c) { draw(*raw, c); });
  s->root->addChild(s->draw.view());
  auto key = s->root.get();
  s->hook.attach(
      s->root, [this, key] { states_.unpark(key); },
      [this, key] { states_.park(key); });
  auto root = s->root;
  states_.add(key, std::move(s));
  return root;
}
Ptr<IPropsRegistry> AstraSettingsViewManager::registerProps(
    View<IPropsRegistryBuilder> b) {
  b->stringPropWithDefault("model", "");
  b->stringPropWithDefault("palette", "");
  b->doublePropWithDefault("section", 0);
  b->doublePropWithDefault("focusRow", -1);
  return b->build();
}
void AstraSettingsViewManager::updateProps(View<IView> v, View<IJsObject> p) {
  auto s = states_.find(v.get());
  if (!s) return;
  bool redraw = false;
  for (auto const& k : p->getAllKeys()) {
    bool nil = p->isNull(k) || p->isUndefined(k);
    if (k == "model") {
      auto x = nil ? std::string() : std::string(p->getString(k));
      if (x != s->modelText) {
        s->modelText = x;
        s->data = parseSettingsModel(x);
        redraw = true;
      }
    } else if (k == "palette") {
      if (s->palette.update(nil ? std::string() : std::string(p->getString(k))))
        redraw = true;
      s->paletteLoaded = true;
    } else if (k == "section") {
      int x = nil ? 0 : (int)std::lround(p->getDouble(k));
      if (x != s->section) {
        s->section = x;
        redraw = true;
      }
    } else if (k == "focusRow") {
      int x = nil ? -1 : (int)std::lround(p->getDouble(k));
      if (x != s->focusRow) {
        s->focusRow = x;
        redraw = true;
      }
    }
  }
  if (!s->paletteLoaded) {
    s->palette.update("");
    s->paletteLoaded = true;
    redraw = true;
  }
  if (redraw) layout(*s);
}
void AstraSettingsViewManager::updateLayout(View<IView> v, View<ILayout> l) {
  auto size = l->getContentFrame()->getSize();
  v->setSize(size);
  auto s = states_.find(v.get());
  if (s) {
    s->size = size;
    layout(*s);
  }
}
// Logical coordinates use the same 960 x 540 canvas as Home and the player.
namespace {
constexpr float kLeft = 331, kRight = 925, kTop = 84, kBottom = 478;
constexpr float kRow = 42, kGroup = 21, kCard = 78;
float rowHeight(SettingsRow const& row) {
  return kRow + (row.group.empty() ? 0 : kGroup);
}
}  // namespace
void AstraSettingsViewManager::layout(SettingsState& s) {
  auto const& d = s.data;
  float const k = s.size.width / 960.f;
  if (k <= 0 || s.size.height <= 0 || !d.valid || d.sections.empty()) return;
  auto const& p = s.palette;
  auto const primary = p.get("textPrimary"), secondary = p.get("textSecondary"),
             accent = p.get("headingAccent");
  size_t used = 0;
  // Slots are reused across sections and scroll positions.
  auto label = [&](std::string const& value, float x, float y, float width,
                   float font, Color color, Weight weight = Weight::Medium,
                   Align align = Align::Left) {
    if (value.empty()) return;
    if (used == s.text.size()) {
      auto slot = std::make_unique<TextSlot>();
      slot->create(vm_, painter_);
      s.root->addChild(slot->view());
      s.text.push_back(std::move(slot));
    }
    s.text[used++]->place(painter_, {value, font * k, color, weight, 1, align},
                          x * k, y * k, width * k);
  };
  label(d.title, 69, 28, 234, 25, primary, Weight::Heavy);
  for (size_t i = 0; i < d.sections.size(); ++i) {
    auto const& sec = d.sections[i];
    float y = 87 + 66 * i;
    bool selected = (int)i == s.section;
    label(sec.title, 78, y + 7, 218, 14, selected ? primary : p.get("textBody"),
          Weight::Bold);
    label(sec.summary, 78, y + 29, 218, 10.5f, selected ? primary : secondary);
    if (selected)
      label(sec.title, kLeft + 2, 28, kRight - kLeft - 4, 25, primary,
            Weight::Heavy);
  }
  label(d.hint, kLeft + 26, 493, kRight - kLeft - 28, 11.5f, secondary);
  float top = kTop;
  if (!d.server.empty()) {
    label(d.server, kLeft + 15, top + 8, 272, 15, primary, Weight::Bold);
    label(d.connection, kLeft + 290, top + 10, 288, 12, accent, Weight::Medium,
          Align::Right);
    label(d.address, kLeft + 15, top + 34, 560, 12, secondary);
    top += kCard;
  } else if (!d.subtitle.empty()) {
    float const font = clamp(std::atoi(d.size.c_str()), 12, 24);
    float const y = top + 32 - font * .65f;
    if (d.style == "shadow")
      label(d.subtitle, kLeft + 11, y + 1.5f, kRight - kLeft - 20, font,
            {0, 0, 0, 1}, Weight::Bold, Align::Center);
    label(d.subtitle, kLeft + 10, y, kRight - kLeft - 20, font,
          parseColor(d.color, primary), Weight::Bold, Align::Center);
    top += kCard;
  }
  // Keep whole rows visible, including the heading of a group's first row.
  size_t focus = s.focusRow < 0 ? 0 : static_cast<size_t>(s.focusRow);
  if (focus >= d.rows.size()) focus = 0;
  s.first = std::min(s.first, focus);
  float occupied = 0;
  for (size_t i = s.first; i <= focus && i < d.rows.size(); ++i)
    occupied += rowHeight(d.rows[i]);
  while (s.first < focus && top + occupied > kBottom)
    occupied -= rowHeight(d.rows[s.first++]);
  // A shorter section or picker may fit above the previous scroll offset.
  float total = 0;
  for (size_t i = s.first; i < d.rows.size() && total < kBottom - top; ++i)
    total += rowHeight(d.rows[i]);
  while (s.first > 0 && top + total + rowHeight(d.rows[s.first - 1]) <= kBottom)
    total += rowHeight(d.rows[--s.first]);
  s.visible.clear();
  float y = top;
  for (size_t i = s.first; i < d.rows.size(); ++i) {
    auto const& r = d.rows[i];
    if (y + rowHeight(r) > kBottom) break;
    if (!r.group.empty()) {
      label(r.group, kLeft + 12, y + 1, 565, 12, accent, Weight::Bold);
      y += kGroup;
    }
    s.visible.push_back({i, y});
    bool const focused = s.focusRow == (int)i;
    float const opacity = r.disabled ? .43f : 1.f;
    float const x = kLeft + (r.swatch.empty() ? 13 : 35);
    label(r.title, x, y + 10, r.value.empty() ? 525 : 285, 13,
          withAlpha(primary, opacity), focused ? Weight::Bold : Weight::Medium);
    if (!r.tag.empty())
      label(r.tag, kLeft + 293, y + 12, 116, 10, accent, Weight::Bold,
            Align::Center);
    bool const toggle = r.kind == "toggleOn" || r.kind == "toggleOff";
    float end = kRight - (toggle ? 57 : 34);
    float start = kLeft + (r.tag.empty() ? 312 : 423);
    label(r.value, start, y + 11, end - start, 12,
          withAlpha(focused ? primary : secondary, opacity), Weight::Medium,
          Align::Right);
    y += kRow;
  }
  while (used < s.text.size()) s.text[used++]->hide();
  s.draw.place({0, 0}, s.size);
  s.draw.invalidate();
}
void AstraSettingsViewManager::draw(SettingsState& s, View<ICanvas> c) {
  float const k = s.size.width / 960.f;
  if (k <= 0 || !s.data.valid) return;
  auto const& p = s.palette;
  auto const accent = p.get("accent"), soft = p.get("headingAccent"),
             primary = p.get("textPrimary"), secondary = p.get("textSecondary");
  auto box = [k](float l, float t, float r, float b) {
    return Rect{l * k, t * k, r * k, b * k};
  };
  auto rect = [&](Rect bounds, Color color, float radius = 7) {
    painter_.fillRRect(c, bounds, radius * k, color);
  };
  auto icon = [&](char const* name, float x, float y, float size, Color color) {
    painter_.icon(c, name, {x * k, y * k}, size * k, color);
  };
  // Fade the current accent into the theme, using the player band shader.
  std::array<Color, 3> const stops{
      withAlpha(accent, .25f), withAlpha(accent, .065f), withAlpha(accent, 0)};
  auto wash = graphics_->makePaint();
  wash->setShader(graphics_->makeLinearGradientShader(
      Point{0, 0}, Point{410 * k, 425 * k}, stops, TileMode::CLAMP, nullptr,
      nullptr));
  c->drawRect(box(0, 0, 960, 540), wash);
  rect(box(316, 35, 317, 504), withAlpha(secondary, .13f), 0);
  icon("settings", 46, 45, 26, soft);
  if (!s.data.hint.empty()) icon("info", kLeft + 10, 501, 15, soft);
  for (size_t i = 0; i < s.data.sections.size(); ++i) {
    bool selected = s.section == (int)i;
    float y = 87 + 66 * i;
    auto bounds = box(27, y, 304, y + 54);
    if (selected) {
      rect(bounds, withAlpha(accent, s.focusRow < 0 ? .34f : .16f), 12);
      if (s.focusRow < 0)
        painter_.strokeRRect(c, bounds, 12 * k, 1.5f * k, soft);
    }
    painter_.fillCircle(c, {52 * k, (y + 27) * k}, 16 * k,
                        selected ? accent : withAlpha(primary, .075f));
    auto const& id = s.data.sections[i].icon;
    icon(id == "audio"     ? "captions"
         : id == "servers" ? "people"
                           : id.c_str(),
         52, y + 27, 17, selected ? p.get("textOnAccent") : secondary);
  }
  if (!s.data.server.empty())
    rect(box(kLeft, kTop, kRight, kTop + 62), p.get("rowSelected"));
  else if (!s.data.subtitle.empty()) {
    rect(box(kLeft, kTop, kRight, kTop + 65), p.get("rowSelected"));
    if (s.data.style == "background")
      rect(box(kLeft + 9, kTop + 10, kRight - 9, kTop + 55), {0, 0, 0, .82f},
           4);
  }
  // One continuous surface per group. Visible rows alone define the
  // corners, so a scrolled group still starts and ends cleanly.
  for (size_t start = 0; start < s.visible.size();) {
    size_t end = start + 1;
    while (end < s.visible.size() &&
           s.data.rows[s.visible[end].index].group.empty())
      ++end;
    rect(box(kLeft, s.visible[start].y, kRight, s.visible[end - 1].y + 38),
         withAlpha(p.get("rowSurface"), .72f), 11);
    start = end;
  }
  for (auto const& pos : s.visible) {
    auto const& r = s.data.rows[pos.index];
    float y = pos.y;
    bool focused = s.focusRow == (int)pos.index;
    auto bounds = box(kLeft, y, kRight, y + 38);
    if (!r.group.empty())
      rect(box(kLeft + 2, y - 17, kLeft + 5, y - 6), accent, 1.5f);
    else if (pos.index != s.first && !focused &&
             s.focusRow != (int)pos.index - 1)
      rect(box(kLeft + 14, y - 2, kRight - 14, y - 1.4f),
           withAlpha(secondary, .14f), 0);
    if (focused) {
      rect(bounds, withAlpha(accent, .32f), 9);
      painter_.strokeRRect(c, bounds, 9 * k, 1.5f * k, soft);
    } else if (r.kind == "selected")
      rect(bounds, withAlpha(accent, .16f), 9);
    if (!r.swatch.empty()) {
      painter_.fillCircle(c, {(kLeft + 18) * k, (y + 19) * k}, 8 * k,
                          secondary);
      painter_.fillCircle(c, {(kLeft + 18) * k, (y + 19) * k}, 7 * k,
                          parseColor(r.swatch, accent));
    }
    if (!r.tag.empty())
      rect(box(kLeft + 292, y + 8, kLeft + 410, y + 30),
           withAlpha(accent, .16f), 5);
    if (r.kind == "toggleOn" || r.kind == "toggleOff") {
      bool on = r.kind == "toggleOn";
      rect(box(kRight - 44, y + 11, kRight - 13, y + 27),
           on ? accent : withAlpha(secondary, .35f), 8);
      painter_.fillCircle(c, {(kRight - (on ? 21 : 36)) * k, (y + 19) * k},
                          5.5f * k, primary);
    } else if (r.kind == "selected")
      icon("check", kRight - 19, y + 19, 16, soft);
    else if (r.kind == "action" || r.kind == "step") {
      if (focused && r.kind == "step")
        icon("left", kLeft + (r.tag.empty() ? 304 : 416), y + 19, 14, primary);
      if (focused || r.kind == "action")
        icon("right", kRight - 17, y + 19, 14, focused ? primary : secondary);
    }
  }
  if (!s.visible.empty() && s.visible.size() < s.data.rows.size()) {
    float const h = (kBottom - kTop) / s.data.rows.size();
    float y = kTop + h * s.first;
    rect(box(kRight + 7, y, kRight + 10, y + h * s.visible.size()),
         withAlpha(secondary, .55f), 1.5f);
  }
}
}  // namespace astrahome
