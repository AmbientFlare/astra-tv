#include "AstraOnboardingViewManager.h"

#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/IPathBuilder.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/TileMode.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IFrame.h>

#include <algorithm>
#include <cmath>
#include <cstdlib>

namespace astrahome {
using namespace player;
using onboarding::ChoiceStyle;
namespace {
std::string at(std::vector<std::string> const& v, size_t i) {
  return i < v.size() ? v[i] : "";
}

// Logical coordinates use the same 960 x 540 canvas as Home and Settings.
constexpr float kLeft = 72, kRight = 888, kTop = 78, kBottom = 488;
constexpr float kColumnRight = 456, kCardLeft = 508;  // two-column pages
constexpr float kCentreLeft = 270, kCentreRight = 690;  // one column
constexpr float kField = 72, kButton = 46, kButtonGap = 12, kStatus = 32;
constexpr float kSlide = 44;  // how far a page travels, in dp
constexpr int kPageMs = 380, kFirstMs = 300, kFocusMs = 170, kAccentMs = 260;

bool none(Rect r) { return r.right <= r.left || r.bottom <= r.top; }
Rect scaled(Rect r, float k) {
  return Rect{r.left * k, r.top * k, r.right * k, r.bottom * k};
}
float mix(float a, float b, float t) { return a + (b - a) * t; }
Color mix(Color a, Color b, float t) {
  return {mix(a.r, b.r, t), mix(a.g, b.g, t), mix(a.b, b.b, t),
          mix(a.a, b.a, t)};
}
Rect mix(Rect a, Rect b, float t) {
  return {mix(a.left, b.left, t), mix(a.top, b.top, t),
          mix(a.right, b.right, t), mix(a.bottom, b.bottom, t)};
}
// The lighter accent the app uses for headings and rings.
Color soft(Color c) { return mix(c, {1, 1, 1, c.a}, .45f); }

// "Step 3 of 9" in any language: the first two numbers in the label.
float stepFraction(std::string const& label) {
  int found[2] = {0, 0}, n = 0;
  for (size_t i = 0; i < label.size() && n < 2;) {
    if (label[i] >= '0' && label[i] <= '9') {
      found[n++] = std::atoi(label.c_str() + i);
      while (i < label.size() && label[i] >= '0' && label[i] <= '9') ++i;
    } else {
      ++i;
    }
  }
  return n == 2 && found[1] > 0 ? clamp(float(found[0]) / found[1], 0, 1) : -1;
}

ChoiceStyle styleFor(std::string const& page) {
  if (page == "libraries") return ChoiceStyle::Toggle;
  if (page == "accent") return ChoiceStyle::Swatch;
  if (page == "subtitleLook" || page == "watching") return ChoiceStyle::Setting;
  return ChoiceStyle::Radio;
}

OnboardingSide const* sideOf(OnboardingPageData const& d, char const* kind) {
  for (auto const& s : d.sides)
    if (s.kind == kind) return &s;
  return nullptr;
}
}  // namespace

OnboardingPageData parseOnboardingModel(std::string const& text) {
  OnboardingPageData d;
  auto lines = splitOn(text, '\n');
  if (lines.empty()) return d;
  auto h = splitOn(lines[0], '\t');
  if (at(h, 0) != "header") return d;
  d.valid = true;
  d.title = at(h, 1);
  d.subtitle = at(h, 2);
  d.step = at(h, 3);
  for (size_t i = 1; i < lines.size(); ++i) {
    auto f = splitOn(lines[i], '\t');
    auto const kind = at(f, 0);
    if (kind == "choice") {
      d.order.push_back({EntryKind::Choice, d.choices.size()});
      d.choices.push_back({at(f, 1), at(f, 2), at(f, 3), at(f, 4) == "1"});
    } else if (kind == "field") {
      d.order.push_back({EntryKind::Field, d.fields.size()});
      d.fields.push_back({at(f, 1), at(f, 2), at(f, 3) == "1"});
    } else if (kind == "button") {
      d.order.push_back({EntryKind::Button, d.buttons.size()});
      d.buttons.push_back({at(f, 1), at(f, 2) != "0"});
    } else if (kind == "side" && f.size() > 1) {
      d.sides.push_back({f[1], std::vector<std::string>(f.begin() + 2, f.end())});
    }
  }
  return d;
}

AstraOnboardingViewManager::AstraOnboardingViewManager(View<IViewModule> vm,
                                                       View<IGraphicsModule> gm)
    : vm_(vm), graphics_(gm), painter_(gm), states_(1) {}

Ptr<IView> AstraOnboardingViewManager::makeView() {
  auto s = std::make_unique<OnboardingViewState>();
  auto raw = s.get();
  s->root = vm_->makeView();
  makeInert(vm_, {s->root});
  s->backdrop.create(vm_, painter_,
                     [this, raw](View<ICanvas> c) { drawBackdrop(*raw, c); });
  s->root->addChild(s->backdrop.view());
  for (size_t i = 0; i < s->layers.size(); ++i) {
    auto layer = std::make_unique<PageLayer>();
    auto page = layer.get();
    layer->box = vm_->makeView();
    makeInert(vm_, {layer->box});
    layer->draw.create(vm_, painter_, [this, raw, page](View<ICanvas> c) {
      drawPage(*raw, *page, c);
    });
    layer->box->addChild(layer->draw.view());
    show(layer->box, false);
    s->root->addChild(layer->box);
    s->layers[i] = std::move(layer);
  }
  auto key = s->root.get();
  s->hook.attach(
      s->root, [this, key] { states_.unpark(key); },
      [this, key] {
        if (auto* st = states_.find(key)) {
          // Nothing keeps running for a view that is not on screen.
          st->pageAnim.stop();
          st->focusAnim.stop();
          st->accentAnim.stop();
          applyPageFrame(*st, 1);
          st->focusT = 1;
          st->accent = st->accentTo;
        }
        states_.park(key);
      });
  auto root = s->root;
  states_.add(key, std::move(s));
  return root;
}

Ptr<IPropsRegistry> AstraOnboardingViewManager::registerProps(
    View<IPropsRegistryBuilder> b) {
  b->stringPropWithDefault("model", "");
  b->stringPropWithDefault("palette", "");
  b->stringPropWithDefault("page", "");
  b->doublePropWithDefault("focus", 0);
  b->doublePropWithDefault("direction", 0);
  return b->build();
}

void AstraOnboardingViewManager::updateProps(View<IView> v,
                                             View<IJsObject> p) {
  auto s = states_.find(v.get());
  if (!s) return;
  bool model = false, page = false, focus = false, palette = false;
  for (auto const& k : p->getAllKeys()) {
    bool nil = p->isNull(k) || p->isUndefined(k);
    auto str = [&] { return nil ? std::string() : std::string(p->getString(k)); };
    if (k == "model") {
      auto x = str();
      if (x != s->modelText) {
        s->modelText = x;
        model = true;
      }
    } else if (k == "palette") {
      palette = s->palette.update(str()) || palette;
      s->paletteLoaded = true;
    } else if (k == "page") {
      auto x = str();
      if (x != s->page) {
        s->page = x;
        page = true;
      }
    } else if (k == "focus") {
      int x = nil ? 0 : (int)std::lround(p->getDouble(k));
      if (x != s->focus) {
        s->focus = x;
        focus = true;
      }
    } else if (k == "direction") {
      s->direction = nil ? 0 : (int)std::lround(p->getDouble(k));
    }
  }
  if (!s->paletteLoaded) {
    s->palette.update("");
    s->paletteLoaded = true;
    palette = true;
  }
  if (page || !s->hasPage) {
    if (!s->modelText.empty()) turnPage(*s);
    if (palette) s->backdrop.invalidate();
    return;
  }
  auto& layer = *s->layers[s->current];
  Rect const from = focusRect(*s);
  if (model) layer.data = parseOnboardingModel(s->modelText);
  layer.focus = s->focus;
  if (model || focus || palette) layout(*s, layer);
  if (focus || model) glideFocus(*s, from);
  easeAccent(*s);
  if (palette) s->backdrop.invalidate();
}

void AstraOnboardingViewManager::updateLayout(View<IView> v, View<ILayout> l) {
  auto size = l->getContentFrame()->getSize();
  v->setSize(size);
  auto s = states_.find(v.get());
  if (!s) return;
  s->size = size;
  s->backdrop.place({0, 0}, size);
  for (auto& layer : s->layers) {
    layer->box->setSize(size);
    layout(*s, *layer);
  }
  if (s->hasPage) {
    auto& cur = *s->layers[s->current];
    if (cur.focus >= 0 && (size_t)cur.focus < cur.entries.size())
      s->focusFrom = s->focusTo = cur.entries[cur.focus];
  }
}

// ---- Page changes, focus and accent ---------------------------------------

Rect AstraOnboardingViewManager::focusRect(
    OnboardingViewState const& s) const {
  return mix(s.focusFrom, s.focusTo, s.focusT);
}

Color AstraOnboardingViewManager::targetAccent(
    OnboardingViewState const& s) const {
  auto const fallback = s.palette.get("accent");
  if (!s.hasPage) return fallback;
  auto const* side = sideOf(s.layers[s.current]->data, "accent");
  return side ? parseColor(at(side->f, 0), fallback) : fallback;
}

void AstraOnboardingViewManager::turnPage(OnboardingViewState& s) {
  bool const first = !s.hasPage;
  if (first) s.direction = 0;  // the first page fades in where it stands
  auto& out = *s.layers[s.current];
  if (!first) s.current ^= 1;
  auto& in = *s.layers[s.current];
  in.data = parseOnboardingModel(s.modelText);
  in.page = s.page;
  in.focus = s.focus;
  in.list.reset();
  s.hasPage = true;
  layout(s, in);
  s.focusAnim.stop();
  s.focusT = 1;
  s.focusFrom = s.focusTo =
      in.focus >= 0 && (size_t)in.focus < in.entries.size()
          ? in.entries[in.focus]
          : Rect{0, 0, 0, 0};
  easeAccent(s);
  show(in.box, true);
  auto key = s.root.get();
  s.pageT = 0;
  applyPageFrame(s, 0);
  s.pageAnim.run(
      vm_, 0, 1, first ? kFirstMs : kPageMs, false,
      [this, key](float t) {
        if (auto* st = states_.find(key)) applyPageFrame(*st, t);
      },
      [this, key] {
        if (auto* st = states_.find(key)) applyPageFrame(*st, 1);
      });
}

void AstraOnboardingViewManager::applyPageFrame(OnboardingViewState& s,
                                                float t) {
  s.pageT = t;
  float const k = s.size.width / 960.f;
  float const dx = kSlide * k * clamp(float(s.direction), -1, 1);
  auto& in = *s.layers[s.current];
  auto& out = *s.layers[s.current ^ 1];
  in.box->setOffset({(1 - t) * dx, 0});
  in.box->setOpacity(t);
  if (out.box.get() != in.box.get()) {
    // The old page clears out faster than the new one arrives.
    float const gone = clamp(t * 1.8f, 0, 1);
    out.box->setOffset({-t * dx * .6f, 0});
    out.box->setOpacity(1 - gone);
    if (t >= 1) show(out.box, false);
  }
  // The closing tick grows in with its page.
  if (in.page == "done") in.draw.invalidate();
}

void AstraOnboardingViewManager::glideFocus(OnboardingViewState& s,
                                            Rect from) {
  auto& layer = *s.layers[s.current];
  Rect to = layer.focus >= 0 && (size_t)layer.focus < layer.entries.size()
                ? layer.entries[layer.focus]
                : Rect{0, 0, 0, 0};
  s.focusAnim.stop();
  s.focusFrom = from;
  s.focusTo = to;
  s.focusT = 1;
  // From nothing, to nothing, or a scrolled list: no glide, just move.
  bool const same = from.left == to.left && from.top == to.top &&
                    from.right == to.right && from.bottom == to.bottom;
  if (same || none(from) || none(to) || std::fabs(from.top - to.top) > 140) {
    s.focusFrom = to;
    layer.draw.invalidate();
    return;
  }
  s.focusT = 0;
  auto key = s.root.get();
  s.focusAnim.run(vm_, 0, 1, kFocusMs, false, [this, key](float t) {
    if (auto* st = states_.find(key)) {
      st->focusT = t;
      st->layers[st->current]->draw.invalidate();
    }
  });
}

void AstraOnboardingViewManager::easeAccent(OnboardingViewState& s) {
  Color const target = targetAccent(s);
  if (!s.accentSet) {
    s.accent = s.accentFrom = s.accentTo = target;
    s.accentSet = true;
    redraw(s);
    return;
  }
  if (target.r == s.accentTo.r && target.g == s.accentTo.g &&
      target.b == s.accentTo.b && target.a == s.accentTo.a)
    return;
  s.accentFrom = s.accent;
  s.accentTo = target;
  auto key = s.root.get();
  s.accentAnim.run(vm_, 0, 1, kAccentMs, false, [this, key](float t) {
    if (auto* st = states_.find(key)) {
      st->accent = mix(st->accentFrom, st->accentTo, t);
      redraw(*st);
    }
  });
}

void AstraOnboardingViewManager::redraw(OnboardingViewState& s) {
  s.backdrop.invalidate();
  for (auto& layer : s.layers) layer->draw.invalidate();
}

// ---- Layout ---------------------------------------------------------------

void AstraOnboardingViewManager::layout(OnboardingViewState& s,
                                        PageLayer& L) {
  float const k = s.size.width / 960.f;
  if (k <= 0 || s.size.height <= 0) return;
  L.draw.place({0, 0}, s.size);
  size_t used = 0;
  auto label = [&](std::string const& value, float x, float y, float width,
                   float font, Color color, Weight weight, Align align,
                   int lines) -> Size {
    if (value.empty()) return {0, 0};
    if (used == L.text.size()) {
      auto slot = std::make_unique<TextSlot>();
      slot->create(vm_, painter_);
      L.box->addChild(slot->view());
      L.text.push_back(std::move(slot));
    }
    TextSpec spec{value, font * k, color, weight, lines, align};
    if (lines > 2) spec.lineHeight = 1.3f;
    auto sz = L.text[used++]->place(painter_, spec, x * k, y * k, width * k);
    return {sz.width / k, sz.height / k};
  };
  auto const& d = L.data;
  auto const& p = s.palette;
  auto const primary = p.get("textPrimary"), body = p.get("textBody"),
             secondary = p.get("textSecondary");
  // Text takes the page's accent at once; shapes ease into it.
  auto const accentText = soft(targetAccent(s));
  L.entries.assign(d.order.size(), Rect{0, 0, 0, 0});
  L.fieldBoxes.clear();
  L.buttonBoxes.clear();
  L.card = L.still = L.captionBox = L.preview = L.qr = L.code =
      Rect{0, 0, 0, 0};
  L.qrSize = 0;
  L.statusColor = {0, 0, 0, 0};
  L.hero = L.page == "done";
  L.progress = L.hero ? -1 : stepFraction(d.step);
  if (!d.valid) {
    while (used < L.text.size()) L.text[used++]->hide();
    L.draw.invalidate();
    return;
  }

  bool card = false;
  OnboardingSide const* status = nullptr;
  for (auto const& side : d.sides) {
    if (side.kind == "status")
      status = &side;
    else
      card = true;
  }
  card = card && !L.hero;
  float const colL = L.hero ? 240 : card ? kLeft : kCentreLeft;
  float const colR = L.hero ? 720 : card ? kColumnRight : kCentreRight;
  Align const align = card ? Align::Left : Align::Center;

  if (!L.hero && !d.step.empty())
    label(d.step, kLeft + 22, 41, 400, 11.5f, accentText, Weight::Bold,
          Align::Left, 1);
  float y = L.hero ? 226 : kTop;
  auto const title = label(d.title, colL, y, colR - colL, L.hero ? 36 : 28,
                           primary, Weight::Heavy, align, 3);
  y += title.height + (d.subtitle.empty() ? 0 : 10);
  auto const sub = label(d.subtitle, colL, y, colR - colL, L.hero ? 16 : 14.5f,
                         secondary, Weight::Medium, align, 3);
  y += sub.height;
  // Two-column lists line up at 188 with the side card's content; a centred
  // list starts right under its subtitle, so a fixed list fits whole.
  float top = L.hero ? y + 40 : std::max(card ? 188.f : 150.f, y + 24);

  // Fields and buttons sit under the list; the list gets what is left.
  float const fieldsH = d.fields.size() * kField;
  float const buttonsH =
      d.buttons.empty() ? 0
                        : d.buttons.size() * (kButton + kButtonGap) - kButtonGap;
  float bottom = kBottom - (status ? kStatus : 0);
  float listBottom = bottom - fieldsH - buttonsH -
                     (!d.choices.empty() && (fieldsH + buttonsH) > 0 ? 16 : 0);
  int choiceFocus = -1;
  if (L.focus >= 0 && (size_t)L.focus < d.order.size() &&
      d.order[L.focus].first == EntryKind::Choice)
    choiceFocus = (int)d.order[L.focus].second;
  L.list.layout(d.choices, styleFor(L.page), choiceFocus,
                Rect{colL, top, colR, listBottom}, p, accentText, label);
  if (!d.choices.empty()) top = L.list.bottom() + 16;

  for (size_t i = 0; i < d.fields.size(); ++i) {
    auto const& f = d.fields[i];
    label(f.label, colL + 4, top, colR - colL - 8, 11.5f, secondary,
          Weight::Bold, Align::Left, 1);
    Rect const box{colL, top + 18, colR, top + 64};
    // The encoder supplies dots only. Keep an empty password visibly empty.
    static std::string const maskedField{"••••••••"};
    auto const& displayedValue = f.masked && !f.value.empty()
        ? maskedField
        : f.value;
    label(displayedValue, colL + 18, top + 30, colR - colL - 36, 16, primary,
          Weight::Medium, Align::Left, 1);
    L.fieldBoxes.push_back(box);
    top += kField;
  }
  float const bw = L.hero ? 300 : colR - colL;
  float const bx = (colL + colR - bw) / 2;
  for (size_t i = 0; i < d.buttons.size(); ++i) {
    auto const& b = d.buttons[i];
    Rect const box{bx, top, bx + bw, top + kButton};
    label(b.label, bx + 12, top + 13.5f, bw - 24, 15,
          b.primary ? p.get("textOnAccent") : primary, Weight::Bold,
          Align::Center, 1);
    L.buttonBoxes.push_back(box);
    top += kButton + kButtonGap;
  }
  for (size_t i = 0; i < d.order.size(); ++i) {
    auto const [kind, index] = d.order[i];
    L.entries[i] = kind == EntryKind::Choice  ? L.list.rowBox(index)
                   : kind == EntryKind::Field ? L.fieldBoxes[index]
                                              : L.buttonBoxes[index];
  }

  if (status) {
    auto const tone = at(status->f, 1);
    L.statusColor = tone == "error"  ? p.get("textError")
                    : tone == "busy" ? accentText
                                     : secondary;
    float const sy = std::min(top + 4, bottom + 6);
    float const w = colR - colL - 26;
    float const x = card ? colL + 26 : colL + 13;
    label(at(status->f, 0), x, sy + 1, w, 13, L.statusColor, Weight::Bold,
          card ? Align::Left : Align::Center, 2);
    L.statusIcon = {card ? colL + 9 : colL + 4, sy + 9};
    if (!card) L.statusColor.a = 0;  // a centred line has no room for an icon
  }

  if (card) {
    L.card = Rect{kCardLeft, kTop - 4, kRight, kBottom};
    float const il = kCardLeft + 24, ir = kRight - 24;
    float cy = kTop + 22;
    for (auto const& side : d.sides) {
      if (side.kind == "text") {
        auto sz = label(at(side.f, 0), il, cy, ir - il, 14, body,
                        Weight::Regular, Align::Left, 7);
        cy += sz.height + 14;
      } else if (side.kind == "caption") {
        L.still = Rect{il, cy, ir, cy + (ir - il) * 9 / 16};
        onboarding::CaptionSample sample;
        sample.text = at(side.f, 0);
        sample.size = (float)std::atof(at(side.f, 1).c_str());
        sample.color = parseColor(at(side.f, 2), primary);
        sample.background = at(side.f, 3) == "background";
        L.captionBackground = sample.background;
        L.captionBox = onboarding::layoutCaption(sample, L.still, label);
        cy = L.still.bottom + 18;
      } else if (side.kind == "accent") {
        L.preview = Rect{il, cy, ir, cy + 230};
        cy = L.preview.bottom + 18;
      } else if (side.kind == "code") {
        L.code = Rect{il, cy, ir, cy + 96};
        label(at(side.f, 0), il, cy + 18, ir - il, 48, primary, Weight::Heavy,
              Align::Center, 1);
        cy = L.code.bottom + 18;
      } else if (side.kind == "qr") {
        float const cx = (il + ir) / 2;
        L.qr = Rect{cx - 88, cy, cx + 88, cy + 176};
        L.qrSize = std::atoi(at(side.f, 1).c_str());
        L.qrBits = at(side.f, 2);
        cy = L.qr.bottom + 18;
      }
    }
  }
  while (used < L.text.size()) L.text[used++]->hide();
  L.draw.invalidate();
}

// ---- Drawing --------------------------------------------------------------

void AstraOnboardingViewManager::drawBackdrop(OnboardingViewState& s,
                                              View<ICanvas> c) {
  float const k = s.size.width / 960.f;
  if (k <= 0) return;
  c->drawRect(Rect{0, 0, s.size.width, s.size.height},
              painter_.fill(s.palette.get("screen")));
  // The accent washes in from the top-left and glows faintly bottom-right,
  // the same band shader Settings uses.
  auto wash = [&](Point from, Point to, float strength) {
    std::array<Color, 3> const stops{withAlpha(s.accent, strength),
                                     withAlpha(s.accent, strength * .26f),
                                     withAlpha(s.accent, 0)};
    auto paint = graphics_->makePaint();
    paint->setShader(graphics_->makeLinearGradientShader(
        from, to, stops, TileMode::CLAMP, nullptr, nullptr));
    c->drawRect(Rect{0, 0, s.size.width, s.size.height}, paint);
  };
  wash({0, 0}, {520 * k, 470 * k}, .3f);
  wash({960 * k, 540 * k}, {600 * k, 260 * k}, .12f);
}

namespace {
// The splash's compass as a small four-point star.
void star(View<ICanvas> c, Painter const& painter, Point centre, float r,
          Color color) {
  auto const b = painter.graphics()->makePathBuilder();
  for (int i = 0; i < 8; ++i) {
    float const a = i * 0.7853982f;
    float const len = i % 2 ? r * .26f : r;
    Point const pt{centre.x + len * std::sin(a), centre.y - len * std::cos(a)};
    if (i == 0)
      b->moveTo(pt);
    else
      b->lineTo(pt);
  }
  b->close();
  c->drawPath(b->build(), painter.fill(color));
  c->drawCircle(centre, r * .62f, painter.stroke(withAlpha(color, .55f),
                                                 std::max(1.f, r * .07f)));
}
}  // namespace

void AstraOnboardingViewManager::drawPage(OnboardingViewState& s,
                                          PageLayer& L, View<ICanvas> c) {
  float const k = s.size.width / 960.f;
  if (k <= 0 || !L.data.valid) return;
  auto const& p = s.palette;
  auto const accent = s.accent, ring = soft(s.accent);
  auto const secondary = p.get("textSecondary"),
             surface = p.get("rowSurface");
  auto box = [k](Rect r) { return scaled(r, k); };

  if (L.progress >= 0) {
    painter_.fillRRect(c, box({kLeft, 28, kRight, 31}), 1.5f * k,
                       withAlpha(secondary, .16f));
    painter_.fillRRect(
        c, box({kLeft, 28, kLeft + (kRight - kLeft) * L.progress, 31}),
        1.5f * k, accent);
  }
  if (!L.hero && !L.data.step.empty())
    star(c, painter_, {(kLeft + 7) * k, 48 * k}, 8 * k, ring);
  if (L.hero) {
    // The done page's tick grows in as the page arrives. It is drawn at one
    // size under a canvas scale, so the painter caches a single path rather
    // than one per frame of the animation.
    float const t = s.layers[s.current].get() == &L ? s.pageT : 1;
    float const grow = 1 - (1 - t) * (1 - t);
    painter_.fillCircle(c, {480 * k, 170 * k}, 34 * k * grow, accent);
    if (grow > .5f) {
      c->save();
      c->translate(Point{480 * k, 170 * k});
      c->scale(k * grow, k * grow);
      painter_.icon(c, "check", {0, 0}, 36, p.get("textOnAccent"));
      c->restore();
    }
  }

  if (!none(L.card)) {
    painter_.fillRRect(c, box(L.card), 18 * k, withAlpha(surface, .38f));
    painter_.strokeRRect(c, box(L.card), 18 * k, 1 * k,
                         withAlpha(secondary, .1f));
  }
  if (!none(L.still)) {
    onboarding::drawStill(c, painter_, k, L.still);
    if (L.captionBackground)
      onboarding::drawCaptionBox(c, painter_, k, L.captionBox);
  }
  if (!none(L.preview))
    onboarding::drawAccentPreview(c, painter_, p, k, L.preview, accent);
  if (!none(L.code)) {
    painter_.fillRRect(c, box(L.code), 14 * k,
                       withAlpha(p.get("screen"), .6f));
    painter_.strokeRRect(c, box(L.code), 14 * k, 2 * k, ring);
  }
  if (!none(L.qr))
    onboarding::drawQr(c, painter_, k, L.qr, L.qrSize, L.qrBits);

  L.list.draw(c, painter_, p, accent, k);
  for (auto const& f : L.fieldBoxes)
    painter_.fillRRect(c, box(f), 12 * k, withAlpha(surface, .72f));
  for (size_t i = 0; i < L.buttonBoxes.size(); ++i) {
    bool const primary = L.data.buttons[i].primary;
    painter_.fillRRect(c, box(L.buttonBoxes[i]), kButton / 2 * k,
                       primary ? accent : withAlpha(surface, .72f));
  }

  // The focus highlight glides on the page that has it.
  bool const current = s.layers[s.current].get() == &L;
  Rect focus = current ? focusRect(s)
               : L.focus >= 0 && (size_t)L.focus < L.entries.size()
                   ? L.entries[L.focus]
                   : Rect{0, 0, 0, 0};
  if (!none(focus)) {
    bool pill = false;
    if (L.focus >= 0 && (size_t)L.focus < L.data.order.size())
      pill = L.data.order[L.focus].first == EntryKind::Button;
    float const r = (pill ? kButton / 2 : 12) * k;
    painter_.fillRRect(c, box(focus), r, withAlpha(accent, .26f));
    painter_.strokeRRect(c, box(focus), r,
                         p.number("focusRingWidth", 1.5f) * 1.4f * k, ring);
  }

  if (L.statusColor.a > 0)
    painter_.icon(c, "info", {L.statusIcon.x * k, L.statusIcon.y * k}, 16 * k,
                  L.statusColor);
}
}  // namespace astrahome
