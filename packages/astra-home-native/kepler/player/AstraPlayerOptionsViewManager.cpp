#include "AstraPlayerOptionsViewManager.h"

#include <algorithm>
#include <cmath>
#include <cstdlib>

#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IFrame.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IView2.h>

namespace astrahome {

using namespace player;

namespace {

// dp on a 960-wide screen: today's pop-up, value for value.
constexpr float kScreenW = 960.0f;
constexpr float kPanelTop = 22.0f;
constexpr float kPanelSide = 26.0f;
constexpr float kPanelMaxH = 335.0f;
constexpr float kPanelPad = 12.0f;
constexpr float kPanelRadius = 4.0f;
constexpr float kTitleFont = 14.0f;
constexpr float kTitleGap = 2.0f;
constexpr float kStreamFont = 11.0f;
constexpr float kStreamGap = 8.0f;
constexpr float kColumnGap = 9.0f;
constexpr float kColumnBottom = 9.0f;
constexpr float kHeadingFont = 10.0f;
constexpr float kHeadingGap = 4.0f;
constexpr float kScrollMax = 275.0f;
constexpr float kRowH = 22.0f;
constexpr float kRowRadius = 4.0f;
constexpr float kRowGap = 4.0f;
constexpr float kRowPad = 6.0f;
constexpr float kRadioSize = 9.0f;
constexpr float kRadioRing = 1.0f;
constexpr float kRadioDot = 4.0f;
constexpr float kRadioGap = 4.5f;
constexpr float kLabelFont = 9.0f;
constexpr float kBadgeFont = 6.5f;
constexpr float kBadgeRadius = 2.0f;
constexpr float kBadgePadX = 3.0f;
constexpr float kBadgePadY = 1.0f;
constexpr float kBadgeGap = 4.0f;
constexpr float kHintFont = 8.0f;
constexpr float kHintLine = 11.0f;
constexpr float kEmptyFont = 9.0f;
constexpr int kScrollMs = 150;
constexpr std::size_t kMaxParked = 2;

// Splits one record on unescaped '|' and removes the escapes.
std::vector<std::string> splitFields(std::string const& line) {
  std::vector<std::string> fields(1);
  for (std::size_t i = 0; i < line.size(); ++i) {
    char const c = line[i];
    if (c == '\\' && i + 1 < line.size()) {
      char const next = line[++i];
      fields.back() += next == 'n' ? '\n' : next;
    } else if (c == '|') {
      fields.emplace_back();
    } else {
      fields.back() += c;
    }
  }
  return fields;
}

std::string fieldAt(std::vector<std::string> const& fields, std::size_t i) {
  return i < fields.size() ? fields[i] : std::string();
}

}  // namespace

OptionsData parseOptionsModel(std::string const& text) {
  OptionsData data;
  auto const lines = splitOn(text, '\n');
  if (lines.empty() || lines[0] != "AO1") return data;
  data.valid = true;
  for (std::size_t i = 1; i < lines.size(); ++i) {
    auto const fields = splitFields(lines[i]);
    std::string const kind = fields[0];
    if (kind == "T") {
      data.title = fieldAt(fields, 1);
    } else if (kind == "S") {
      data.streamInfo = fieldAt(fields, 1);
    } else if (kind == "W") {
      int const slots = std::atoi(fieldAt(fields, 1).c_str());
      data.slots = slots > 0 ? slots : 0;
    } else if (kind == "C") {
      OptionsColumnData col;
      col.heading = fieldAt(fields, 1);
      col.emptyText = fieldAt(fields, 2);
      col.hint = fieldAt(fields, 3);
      data.columns.push_back(std::move(col));
    } else if (kind == "R" && !data.columns.empty()) {
      OptionsRowData row;
      row.selected = fieldAt(fields, 1) == "1";
      row.label = fieldAt(fields, 2);
      std::string const tone = fieldAt(fields, 3);
      row.tone = tone == "i" ? 'i' : tone == "r" ? 'r' : 0;
      row.badge = fieldAt(fields, 4);
      if (row.badge.empty()) row.tone = 0;
      data.columns.back().rows.push_back(std::move(row));
    }
  }
  return data;
}

AstraPlayerOptionsViewManager::AstraPlayerOptionsViewManager(
    View<IViewModule> viewModule, View<IGraphicsModule> graphicsModule)
    : viewModule_(viewModule),
      graphicsModule_(graphicsModule),
      painter_(graphicsModule),
      states_(kMaxParked) {}

void AstraPlayerOptionsViewManager::updateContext(View<IContext> context) {
  context_ = context;
}

Ptr<IView> AstraPlayerOptionsViewManager::makeView() {
  auto s = std::make_unique<OptionsState>();
  OptionsState* const raw = s.get();
  s->root = viewModule_->makeView();
  IView* const key = s->root.get();
  makeInert(viewModule_, {s->root});

  s->panel.create(viewModule_, painter_,
                  [this, raw](View<ICanvas> c) { drawPanel(*raw, c); });
  s->title.create(viewModule_, painter_);
  s->stream.create(viewModule_, painter_);
  s->root->addChild(s->panel.view());
  s->root->addChild(s->title.view());
  s->root->addChild(s->stream.view());
  show(s->panel.view(), false);

  s->hook.attach(s->root, [this, key] { onMounted(key); },
                 [this, key] { onUnmounted(key); });
  auto root = s->root;
  states_.add(key, std::move(s));
  return root;
}

Ptr<IPropsRegistry> AstraPlayerOptionsViewManager::registerProps(
    View<IPropsRegistryBuilder> builder) {
  builder->stringPropWithDefault("model", "");
  builder->stringPropWithDefault("palette", "");
  builder->doublePropWithDefault("focusColumn", -1);
  builder->doublePropWithDefault("focusRow", -1);
  return builder->build();
}

void AstraPlayerOptionsViewManager::updateProps(View<IView> view,
                                                View<IJsObject> props) {
  OptionsState* s = states_.find(view.get());
  if (!s) return;

  std::string paletteText;
  bool hasPalette = false;
  bool relayout = false;
  int const oldColumn = s->focusColumn;
  int const oldRow = s->focusRow;

  for (auto const& key : props->getAllKeys()) {
    bool const unset = props->isNull(key) || props->isUndefined(key);
    if (key == "model") {
      std::string const next =
          unset ? std::string() : std::string(props->getString(key));
      if (next != s->modelText || !s->data.valid) {
        s->modelText = next;
        s->data = parseOptionsModel(next);
        relayout = true;
      }
    } else if (key == "focusColumn") {
      s->focusColumn =
          unset ? -1 : static_cast<int>(std::lround(props->getDouble(key)));
    } else if (key == "focusRow") {
      s->focusRow =
          unset ? -1 : static_cast<int>(std::lround(props->getDouble(key)));
    } else if (key == "palette") {
      paletteText = unset ? std::string() : std::string(props->getString(key));
      hasPalette = true;
    }
  }
  if (hasPalette) relayout |= s->palette.update(paletteText);
  else if (!s->paletteLoaded) relayout |= s->palette.update("");
  s->paletteLoaded = true;

  if (relayout) {
    layout(*s);
  } else if (s->focusColumn != oldColumn || s->focusRow != oldRow) {
    refocus(*s);
  }
}

void AstraPlayerOptionsViewManager::updateLayout(View<IView> view,
                                                 View<ILayout> newLayout) {
  auto const size = newLayout->getContentFrame()->getSize();
  view->setSize(size);
  OptionsState* s = states_.find(view.get());
  if (!s) return;
  s->size = size;
  layout(*s);
}

OptionsColumnView& AstraPlayerOptionsViewManager::column(OptionsState& s,
                                                         std::size_t index) {
  while (s.columns.size() <= index) {
    auto c = std::make_unique<OptionsColumnView>();
    OptionsState* const state = &s;
    std::size_t const at = s.columns.size();
    c->clip = viewModule_->makeView();
    makeInert(viewModule_, {c->clip});
    if (auto clip = c->clip.TryQueryInterface<IView2>()) {
      clip->setContentClipping(true);
    }
    c->content = viewModule_->makeView();
    makeInert(viewModule_, {c->content});
    c->layer.create(viewModule_, painter_, [this, state, at](View<ICanvas> v) {
      drawColumn(*state, at, v);
    });
    c->heading.create(viewModule_, painter_);
    c->hint.create(viewModule_, painter_);
    c->empty.create(viewModule_, painter_);
    c->content->addChild(c->layer.view());
    c->content->addChild(c->hint.view());
    c->content->addChild(c->empty.view());
    c->clip->addChild(c->content);
    s.root->addChild(c->heading.view());
    s.root->addChild(c->clip);
    show(c->clip, false);
    s.columns.push_back(std::move(c));
  }
  return *s.columns[index];
}

void AstraPlayerOptionsViewManager::layout(OptionsState& s) {
  if (s.size.width <= 0 || s.size.height <= 0) return;
  float const k = s.size.width / kScreenW;
  float const panelY = kPanelTop * k;
  float const pad = kPanelPad * k;
  // The full panel, as it was before panels had their own columns. Column
  // width comes from the slots, so a panel with fewer columns keeps it.
  float const fullPanelW = s.size.width - 2 * kPanelSide * k;
  float const fullInnerW = fullPanelW - 2 * pad;
  std::size_t const n = s.data.columns.size();
  std::size_t const slots =
      std::max(n, static_cast<std::size_t>(std::max(s.data.slots, 0)));
  float const colW =
      slots == 0
          ? 0
          : (fullInnerW - kColumnGap * k * (slots - 1)) /
                static_cast<float>(slots);
  bool const full = n == slots;
  float const panelW =
      full ? fullPanelW
           : static_cast<float>(n) * colW +
                 kColumnGap * k * static_cast<float>(n > 0 ? n - 1 : 0) +
                 2 * pad;
  float const innerW = panelW - 2 * pad;
  float const panelX = full ? kPanelSide * k : (s.size.width - panelW) / 2;
  float const x0 = panelX + pad;

  if (!s.data.valid) {
    show(s.panel.view(), false);
    s.title.hide();
    s.stream.hide();
    for (auto& c : s.columns) {
      c->used = false;
      c->heading.hide();
      show(c->clip, false);
    }
    return;
  }

  Color const primary = s.palette.get("textPrimary");
  float y = panelY + pad;
  TextSpec title;
  title.label = s.data.title;
  title.fontPx = kTitleFont * k;
  title.color = primary;
  title.weight = Weight::Heavy;
  Size const t = s.title.place(painter_, title, x0, y, innerW);
  y += t.height + kTitleGap * k;

  TextSpec stream;
  stream.label = s.data.streamInfo;
  stream.fontPx = kStreamFont * k;
  stream.color = s.palette.get("streamInfo");
  Size const u = s.stream.place(painter_, stream, x0, y, innerW);
  y += u.height + kStreamGap * k;

  // Headings first, so every column's scroller starts on one line.
  float headingH = 0;
  for (std::size_t i = 0; i < n; ++i) {
    OptionsColumnView& c = column(s, i);
    TextSpec heading;
    heading.label = s.data.columns[i].heading;
    heading.fontPx = kHeadingFont * k;
    heading.color = s.palette.get("headingAccent");
    heading.weight = Weight::Heavy;
    float const x = x0 + static_cast<float>(i) * (colW + kColumnGap * k);
    Size const h = c.heading.place(painter_, heading, x, y, colW);
    headingH = std::max(headingH, h.height);
  }
  float const scrollTop = y + headingH + kHeadingGap * k;

  // The scroller never passes 275, and never lets the panel pass 335.
  float const room = kPanelMaxH * k - (scrollTop - panelY) -
                     kColumnBottom * k - pad;
  float const cap = std::max(0.0f, std::min(kScrollMax * k, room));
  float tallest = 0;
  for (std::size_t i = 0; i < n; ++i) {
    OptionsColumnView& c = *s.columns[i];
    layoutColumn(s, c, s.data.columns[i], colW, k);
    c.viewH = std::min(c.contentH, cap);
    tallest = std::max(tallest, c.viewH);
    c.used = true;
  }
  for (std::size_t i = n; i < s.columns.size(); ++i) {
    s.columns[i]->used = false;
    s.columns[i]->heading.hide();
    show(s.columns[i]->clip, false);
  }

  float const panelH = (scrollTop - panelY) + tallest +
                       kColumnBottom * k + pad;
  s.panelSize = Size{panelW, panelH};
  s.panel.place({panelX, panelY}, s.panelSize);
  show(s.panel.view(), true);

  for (std::size_t i = 0; i < n; ++i) {
    OptionsColumnView& c = *s.columns[i];
    float const x = x0 + static_cast<float>(i) * (colW + kColumnGap * k);
    c.clip->setOffset({x, scrollTop});
    c.clip->setSize({colW, c.viewH});
    c.content->setSize({colW, c.contentH});
    c.anim.stop();
    float const maxScroll = std::max(0.0f, c.contentH - c.viewH);
    c.scroll = clamp(wantedScroll(s, i), 0.0f, maxScroll);
    c.content->setOffset({0, -c.scroll});
    c.layer.place({0, 0}, {colW, c.contentH});
    show(c.clip, true);
  }
}

// Places one column's rows, labels, badges and hint inside its content
// view and records where each row is, for drawing.
void AstraPlayerOptionsViewManager::layoutColumn(
    OptionsState& s, OptionsColumnView& c, OptionsColumnData const& data,
    float width, float k) {
  Palette const& p = s.palette;
  std::size_t const rows = data.rows.size();
  while (c.labels.size() < rows) {
    c.labels.push_back(std::make_unique<TextSlot>());
    c.labels.back()->create(viewModule_, painter_);
    c.content->addChild(c.labels.back()->view());
    c.badges.push_back(std::make_unique<TextSlot>());
    c.badges.back()->create(viewModule_, painter_);
    c.content->addChild(c.badges.back()->view());
  }
  c.geom.assign(rows, OptionsRowGeom{});

  float y = 0;
  float const rowH = kRowH * k;
  float const pad = kRowPad * k;
  float const labelX = pad + (kRadioSize + kRadioGap) * k;
  for (std::size_t i = 0; i < rows; ++i) {
    OptionsRowData const& row = data.rows[i];
    OptionsRowGeom& g = c.geom[i];
    g.box = Rect{0, y, width, y + rowH};
    g.radio = Point{pad + kRadioSize * k / 2, y + rowH / 2};
    float labelRight = width - pad;

    TextSlot& badge = *c.badges[i];
    if (row.tone) {
      TextSpec spec;
      spec.label = row.badge;
      spec.fontPx = kBadgeFont * k;
      spec.weight = Weight::Bold;
      spec.color = p.get(row.tone == 'i' ? "badgeInstantText"
                                         : "badgeReloadText");
      // Measure, then place at the measured width.
      Size const m = badge.place(painter_, spec, 0, 0, 240 * k);
      float const bw = m.width + 2 * kBadgePadX * k;
      float const bh = m.height + 2 * kBadgePadY * k;
      float const bx = width - pad - bw;
      float const by = y + (rowH - bh) / 2;
      badge.place(painter_, spec, bx + kBadgePadX * k, by + kBadgePadY * k,
                  m.width + 2);
      g.hasBadge = true;
      g.badgeBox = Rect{bx, by, bx + bw, by + bh};
      labelRight = bx - kBadgeGap * k;
    } else {
      badge.hide();
    }

    TextSpec label;
    label.label = row.label;
    label.fontPx = kLabelFont * k;
    label.weight = Weight::Bold;
    label.color = p.get("textPrimary");
    float const lw = std::max(1.0f, labelRight - labelX);
    // Place first to learn the height, then centre it in the row.
    Size const m = c.labels[i]->place(painter_, label, labelX, y, lw);
    c.labels[i]->place(painter_, label, labelX, y + (rowH - m.height) / 2, lw);
    y += rowH + kRowGap * k;
  }
  for (std::size_t i = rows; i < c.labels.size(); ++i) {
    c.labels[i]->hide();
    c.badges[i]->hide();
  }

  // A column with no rows says why, in today's secondary text.
  if (rows == 0) {
    TextSpec empty;
    empty.label = data.emptyText;
    empty.fontPx = kEmptyFont * k;
    empty.color = p.get("textSecondary");
    empty.maxLines = 4;
    Size const e = c.empty.place(painter_, empty, 0, y, width);
    y += e.height;
  } else {
    c.empty.hide();
  }

  TextSpec hint;
  hint.label = data.hint;
  hint.fontPx = kHintFont * k;
  hint.color = p.get("textSecondary");
  hint.maxLines = 12;
  hint.lineHeight = kHintLine / kHintFont;
  Size const h = c.hint.place(painter_, hint, 0, y, width);
  y += h.height;
  c.contentH = y;
}

// Where the column's content should sit so the focused row shows. Rows above
// and below the window pull it by the least amount; the first row shows the
// top and the last row shows the end (the hint lives there).
float AstraPlayerOptionsViewManager::wantedScroll(OptionsState const& s,
                                                  std::size_t index) const {
  OptionsColumnView const& c = *s.columns[index];
  float const maxScroll = std::max(0.0f, c.contentH - c.viewH);
  float want = clamp(c.scroll, 0.0f, maxScroll);
  if (static_cast<int>(index) != s.focusColumn || s.focusRow < 0 ||
      static_cast<std::size_t>(s.focusRow) >= c.geom.size()) {
    return want;
  }
  std::size_t const row = static_cast<std::size_t>(s.focusRow);
  Rect const box = c.geom[row].box;
  if (row == 0) return 0;
  if (row + 1 == c.geom.size()) return maxScroll;
  if (box.top < want) want = box.top;
  if (box.bottom > want + c.viewH) want = box.bottom - c.viewH;
  return clamp(want, 0.0f, maxScroll);
}

// The focus moved: redraw the rows and slide the focused column if needed.
void AstraPlayerOptionsViewManager::refocus(OptionsState& s) {
  for (std::size_t i = 0; i < s.columns.size(); ++i) {
    OptionsColumnView& c = *s.columns[i];
    if (!c.used) continue;
    c.layer.invalidate();
    float const to = wantedScroll(s, i);
    if (std::fabs(to - c.scroll) < 0.5f) continue;
    OptionsColumnView* const col = &c;
    if (s.parked || s.size.width <= 0) {
      c.anim.stop();
      c.scroll = to;
      c.content->setOffset({0, -to});
      continue;
    }
    c.anim.run(viewModule_, c.scroll, to, kScrollMs, false, [col](float v) {
      col->scroll = v;
      col->content->setOffset({0, -v});
    });
  }
}

void AstraPlayerOptionsViewManager::drawPanel(OptionsState& s,
                                              View<ICanvas> canvas) {
  if (s.size.width <= 0) return;
  float const k = s.size.width / kScreenW;
  painter_.fillRRect(canvas, Rect{0, 0, s.panelSize.width, s.panelSize.height},
                     kPanelRadius * k, s.palette.get("panelBackground"));
}

void AstraPlayerOptionsViewManager::drawColumn(OptionsState& s,
                                               std::size_t index,
                                               View<ICanvas> canvas) {
  if (index >= s.columns.size() || s.size.width <= 0) return;
  OptionsColumnView const& c = *s.columns[index];
  float const k = s.size.width / kScreenW;
  Palette const& p = s.palette;
  for (std::size_t i = 0; i < c.geom.size(); ++i) {
    OptionsRowGeom const& g = c.geom[i];
    OptionsRowData const& row = s.data.columns[index].rows[i];
    bool const focused = static_cast<int>(index) == s.focusColumn &&
                         static_cast<int>(i) == s.focusRow;
    if (focused) {
      painter_.focusBox(canvas, g.box, kRowRadius * k, k, p);
    } else {
      painter_.fillRRect(canvas, g.box, kRowRadius * k,
                         p.get(row.selected ? "rowSelected" : "rowSurface"));
    }
    float const ring = kRadioRing * k;
    canvas->drawCircle(
        g.radio, kRadioSize * k / 2 - ring / 2,
        painter_.stroke(
            p.get(row.selected ? "radioRingSelected" : "radioRing"), ring,
            false));
    if (row.selected) {
      painter_.fillCircle(canvas, g.radio, kRadioDot * k / 2,
                          p.get("radioDot"));
    }
    if (g.hasBadge) {
      painter_.fillRRect(canvas, g.badgeBox, kBadgeRadius * k,
                         p.get(row.tone == 'i' ? "badgeInstantSurface"
                                               : "badgeReloadSurface"));
    }
  }
}

void AstraPlayerOptionsViewManager::onMounted(IView* key) {
  OptionsState* s = states_.find(key);
  if (!s || !s->parked) return;
  s->parked = false;
  states_.unpark(key);
  layout(*s);
}

void AstraPlayerOptionsViewManager::onUnmounted(IView* key) {
  OptionsState* s = states_.find(key);
  if (!s || s->parked) return;
  s->parked = true;
  for (auto& c : s->columns) c->anim.stop();
  states_.park(key);
}

}  // namespace astrahome
