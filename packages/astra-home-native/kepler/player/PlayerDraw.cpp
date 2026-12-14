#include "../rail/Icons.h"
#include "PlayerDraw.h"

#include <algorithm>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <cstring>

#include <apmf/array.h>
#include <apmf/iface/com/amazon/apmf/MonotonicDuration.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/ArcSize.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/FontSlant.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/FontWeight.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/FontWidth.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/IAttributedText.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/IDrawableLayerDelegate.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/IFontStyle.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/ILayer.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/ILineMetric.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/IParagraphStyleBuilder.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/IPathBuilder.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/IPathBuilder2.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/ISpan.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/ITextLayout2.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/ITextLayoutBuilder.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/ITextStyleBuilder.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/PaintStyle.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/StrokeCap.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/StrokeJoin.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/TextAlignment.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/WindingDirection.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/AnimationValueType.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/BorderRadius.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IAnimationValue.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IAnimationValueBuilder.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IAnimatorBuilder.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IFocusManager.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IFocusState.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IInterpolatorModule.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IViewContext.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IViewDelegate.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/ViewVisibility.h>

namespace astrahome {
namespace player {

using MonotonicDuration = apmf::iface::com::amazon::apmf::MonotonicDuration;

namespace {

// The Midnight theme, as theme/colors.ts has it. TS sends the active
// theme's values; these stand in for a key that is missing.
struct Default {
  char const* key;
  char const* value;
};
constexpr Default kDefaults[] = {
    {"panelBackground", "#1E2128E0"},
    {"rowSurface", "#24313A"},
    {"rowSelected", "#2B4150"},
    {"focusFill", "#2E5A72"},
    {"focusRing", "#4CC9F0"},
    {"focusRingWidth", "1.5"},
    {"radioRing", "#8CA1AA"},
    {"radioRingSelected", "#4CC9F0"},
    {"radioDot", "#4CC9F0"},
    {"textPrimary", "#FFFFFF"},
    {"textBody", "#E4ECEF"},
    {"textSecondary", "#B8C5CC"},
    {"textOnAccent", "#0B0D10"},
    {"accent", "#4CC9F0"},
    {"headingAccent", "#89CFF0"},
    {"streamInfo", "#8B97A5"},
    {"badgeInstantSurface", "#1F5133"},
    {"badgeInstantText", "#7BE49B"},
    {"badgeReloadSurface", "#5A2D36"},
    {"badgeReloadText", "#FFB4A8"},
    {"scrimFar", "#00000029"},
    {"scrimMid", "#0000005C"},
    {"scrimBand", "#0000008F"},
    {"scrimDim", "#0000008C"},
    {"scrimBackdrop", "#000000C2"},
    {"seekTrack", "#FFFFFF3D"},
    {"seekPlayed", "#FFFFFF"},
    {"seekPreview", "#4CC9F0"},
    {"chapterTick", "#000000A0"},
    {"thumbPlaceholder", "#182027"},
    {"cardOutline", "#FFFFFF"},
    // AstraOnboarding: the page colour under its accent wash, and error text.
    {"screen", "#0C1116"},
    {"textError", "#FFB4A8"},
};

int hexDigit(char c) {
  if (c >= '0' && c <= '9') return c - '0';
  if (c >= 'a' && c <= 'f') return c - 'a' + 10;
  if (c >= 'A' && c <= 'F') return c - 'A' + 10;
  return -1;
}

std::string trim(std::string const& s) {
  std::size_t a = 0;
  std::size_t b = s.size();
  while (a < b && (s[a] == ' ' || s[a] == '\t')) ++a;
  while (b > a && (s[b - 1] == ' ' || s[b - 1] == '\t')) --b;
  return s.substr(a, b - a);
}

// Hands drawable layers to the view they belong to, as AstraStage's scrim
// does. onCreate can run inside makeViewWithDelegate, so the layer is given
// up front.
struct AttachDelegate : apmf::ApmfBase<AttachDelegate, IViewDelegate> {
  explicit AttachDelegate(Ptr<IDrawableLayer> layer)
      : layer_(std::move(layer)) {}
  void onCreate(View<IView>, View<IViewContext> context) {
    auto const attachment = context->getAttachmentLayer();
    if (attachment) attachment->addChild(layer_);
  }

  Ptr<IDrawableLayer> layer_;
};

struct LambdaDrawer : apmf::ApmfBase<LambdaDrawer, IDrawableLayerDelegate> {
  explicit LambdaDrawer(std::function<void(View<ICanvas>)> draw)
      : draw_(std::move(draw)) {}
  void onDraw(View<ICanvas> canvas, View<IDrawableLayer>) {
    if (draw_) draw_(canvas);
  }

  std::function<void(View<ICanvas>)> draw_;
};

struct AnimListener : apmf::ApmfBase<AnimListener, IAnimatorListener> {
  AnimListener(PlayerAnim* anim, std::uint32_t gen)
      : anim_(anim), gen_(gen) {}

  void onStart(View<IAnimator>) {}
  void onEnd(View<IAnimator>) { anim_->ended(gen_); }
  void onCancel(View<IAnimator>) {}
  void onPause(View<IAnimator>) {}
  void onResume(View<IAnimator>) {}
  void onUpdate(View<IAnimator> animator) {
    auto const value = animator->getCurrentAnimationValue();
    if (value &&
        value->getValueType().value == AnimationValueType::FLOAT.value) {
      anim_->frame(gen_, *value->getFloatValue());
    }
  }

  PlayerAnim* anim_;
  std::uint32_t gen_;
};

struct TimerTask : apmf::ApmfBase<TimerTask, ITask> {
  explicit TimerTask(Timer* timer) : timer_(timer) {}
  void execute() { timer_->fire(); }

  Timer* timer_;
};

struct HookListener : apmf::ApmfBase<HookListener, IViewLifecycleListener> {
  explicit HookListener(LifecycleHook* hook) : hook_(hook) {}
  void onMount(View<IView>) { hook_->mounted(); }
  void onUnmount(View<IView>) { hook_->unmounted(); }

  LifecycleHook* hook_;
};

}  // namespace

// ---- Colours --------------------------------------------------------------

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

Color withAlpha(Color color, float alpha) {
  color.a = clamp(color.a * alpha, 0.0f, 1.0f);
  return color;
}

bool Palette::update(std::string const& text) {
  if (loaded_ && text == source_) return false;
  loaded_ = true;
  source_ = text;
  values_.clear();
  for (auto const& entry : splitOn(text, ';')) {
    std::size_t const eq = entry.find('=');
    if (eq == std::string::npos) continue;
    std::string const key = trim(entry.substr(0, eq));
    if (!key.empty()) values_[key] = trim(entry.substr(eq + 1));
  }
  return true;
}

Color Palette::get(char const* key) const {
  Color fallback{1, 0, 1, 1};  // an unknown key shows up as magenta
  for (auto const& d : kDefaults) {
    if (std::strcmp(d.key, key) == 0) {
      fallback = parseColor(d.value, fallback);
      break;
    }
  }
  auto const it = values_.find(key);
  return it == values_.end() ? fallback : parseColor(it->second, fallback);
}

float Palette::number(char const* key, float fallback) const {
  auto const read = [](std::string const& s, float orElse) {
    char* end = nullptr;
    float const v = std::strtof(s.c_str(), &end);
    return end != s.c_str() && std::isfinite(v) ? v : orElse;
  };
  for (auto const& d : kDefaults) {
    if (std::strcmp(d.key, key) == 0) {
      fallback = read(d.value, fallback);
      break;
    }
  }
  auto const it = values_.find(key);
  return it == values_.end() ? fallback : read(it->second, fallback);
}

// ---- Small helpers --------------------------------------------------------

BorderRadius radius(float r) { return BorderRadius{r, r, r, r}; }

void show(Ptr<IView> const& v, bool visible) {
  v->setVisibility(visible ? ViewVisibility::VISIBLE
                           : ViewVisibility::INVISIBLE);
}

std::vector<std::string> splitOn(std::string const& joined, char sep) {
  std::vector<std::string> parts;
  if (joined.empty()) return parts;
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

Size measureText(Ptr<ITextLayout> const& layout) {
  Size size = layout->getDimensions();
  if (auto measured = layout.TryQueryInterface<ITextLayout2>()) {
    auto const lines = measured->getLineMetrics();
    float widest = 0;
    for (std::size_t i = 0; i < lines.size(); ++i) {
      widest = std::max(widest, lines[i]->getSize().width);
    }
    if (lines.size() > 0) size.width = widest;
  }
  return size;
}

float clamp(float v, float lo, float hi) {
  return std::min(hi, std::max(lo, v));
}

// ---- Icons ----------------------------------------------------------------

namespace {

// Lucide-style shapes on a 24-unit grid (ISC licence, as rail/Icons.h).
constexpr PlayerIcon kIcons[] = {
    {"info","M 2 12 A 10 10 0 1 0 22 12 A 10 10 0 1 0 2 12 Z M 12 11 L 12 16 M 12 8 L 12.01 8",false},
    {"left","M 15 6 L 9 12 L 15 18",false},
    {"right","M 9 6 L 15 12 L 9 18",false},
    {"play", "M 6 3 L 20 12 L 6 21 Z", true},
    {"pause",
     "M 7 4 L 9 4 A 1 1 0 0 1 10 5 L 10 19 A 1 1 0 0 1 9 20 L 7 20 "
     "A 1 1 0 0 1 6 19 L 6 5 A 1 1 0 0 1 7 4 Z "
     "M 15 4 L 17 4 A 1 1 0 0 1 18 5 L 18 19 A 1 1 0 0 1 17 20 L 15 20 "
     "A 1 1 0 0 1 14 19 L 14 5 A 1 1 0 0 1 15 4 Z",
     true},
    {"skipBack", "M 19 20 L 9 12 L 19 4 Z M 5 19 L 5 5", true},
    {"skipForward", "M 5 4 L 15 12 L 5 20 Z M 19 5 L 19 19", true},
    {"stepBack",
     "M 3 12 A 9 9 0 1 0 12 3 A 9.75 9.75 0 0 0 5.26 5.74 L 3 8 "
     "M 3 3 L 3 8 L 8 8",
     false},
    {"stepForward",
     "M 21 12 A 9 9 0 1 1 12 3 C 14.52 3 16.93 4 18.74 5.74 L 21 8 "
     "M 21 3 L 21 8 L 16 8",
     false},
    {"captions",
     "M 5 5 L 19 5 A 2 2 0 0 1 21 7 L 21 17 A 2 2 0 0 1 19 19 L 5 19 "
     "A 2 2 0 0 1 3 17 L 3 7 A 2 2 0 0 1 5 5 Z "
     "M 7 15 L 11 15 M 15 15 L 17 15 M 7 11 L 9 11 M 13 11 L 17 11",
     false},
    {"chapters",
     "M 8 6 L 21 6 M 8 12 L 21 12 M 8 18 L 21 18 M 3 6 L 3.01 6 "
     "M 3 12 L 3.01 12 M 3 18 L 3.01 18",
     false},
    {"chapterBack",
     "M 4 5 L 4 19 M 12 6 L 7 12 L 12 18 M 20 6 L 15 12 L 20 18",
     false},
    {"chapterForward",
     "M 20 5 L 20 19 M 12 6 L 17 12 L 12 18 M 4 6 L 9 12 L 4 18",
     false},
    {"options",
     "M 21 4 L 14 4 M 10 4 L 3 4 M 21 12 L 12 12 M 8 12 L 3 12 "
     "M 21 20 L 16 20 M 12 20 L 3 20 M 14 2 L 14 6 M 8 10 L 8 14 "
     "M 16 18 L 16 22",
     false},
    {"bitrate", "M 4 5 L 20 5 M 4 12 L 20 12 M 4 19 L 20 19 M 8 3 L 8 7 M 15 10 L 15 14 M 11 17 L 11 21", false},
    {"close", "M 18 6 L 6 18 M 6 6 L 18 18", false},
    {"check", "M 20 6 L 9 17 L 4 12", false},
};

}  // namespace

// ---- Painter --------------------------------------------------------------

Ptr<IPaint> Painter::fill(Color color) const {
  auto const paint = graphics_->makePaint();
  paint->setStyle(PaintStyle::FILL);
  paint->setAntiAlias(true);
  paint->setColor(color);
  return paint;
}

Ptr<IPaint> Painter::stroke(Color color, float widthPx, bool round) const {
  auto const paint = graphics_->makePaint();
  paint->setStyle(PaintStyle::STROKE);
  paint->setAntiAlias(true);
  paint->setStrokeWidth(widthPx);
  if (round) {
    paint->setStrokeCap(StrokeCap::ROUND);
    paint->setStrokeJoin(StrokeJoin::ROUND);
  }
  paint->setColor(color);
  return paint;
}

Ptr<ITextLayout> Painter::text(TextSpec const& spec, float width) const {
  auto paragraph = graphics_->makeParagraphStyleBuilder();
  paragraph->maxLines(spec.maxLines);
  paragraph->ellipsis("…");
  paragraph->textAlignment(spec.align == Align::Center  ? TextAlignment::CENTER
                           : spec.align == Align::Right ? TextAlignment::RIGHT
                                                        : TextAlignment::LEFT);
  auto style = graphics_->makeTextStyleBuilder();
  style->color(spec.color);
  FontWeight const weight = spec.weight == Weight::Heavy    ? FontWeight::EXTRA_BOLD
                            : spec.weight == Weight::Bold   ? FontWeight::BOLD
                            : spec.weight == Weight::Medium ? FontWeight::MEDIUM
                                                            : FontWeight::NORMAL;
  style->fontStyle(graphics_->makeFontStyle(weight, FontWidth::NORMAL,
                                            FontSlant::UPRIGHT));
  style->fontSize(spec.fontPx);
  if (spec.lineHeight > 0) style->lineHeight(spec.lineHeight);
  apmf::Array<Ptr<ISpan>> spans;
  auto const attributed = graphics_->makeAttributedText(spec.label, spans);
  auto builder = graphics_->makeTextLayoutBuilder(width, attributed);
  builder->textStyle(style->build());
  builder->paragraphStyle(paragraph->build());
  return builder->build();
}

namespace {
RRect roundRect(Rect box, float r) {
  float const cap = std::min(r, std::min(box.right - box.left,
                                         box.bottom - box.top) / 2);
  return RRect{box, Point{cap, cap}, Point{cap, cap}, Point{cap, cap},
               Point{cap, cap}};
}
}  // namespace

void Painter::fillRRect(View<ICanvas> canvas, Rect box, float radiusPx,
                        Color color) const {
  canvas->drawRRect(roundRect(box, radiusPx), fill(color));
}

void Painter::strokeRRect(View<ICanvas> canvas, Rect box, float radiusPx,
                          float widthPx, Color color) const {
  // Stroked on the box's edge, so the line is inset by half its width to
  // keep the whole ring inside the box.
  float const half = widthPx / 2;
  Rect const inner{box.left + half, box.top + half, box.right - half,
                   box.bottom - half};
  canvas->drawRRect(roundRect(inner, std::max(0.0f, radiusPx - half)),
                    stroke(color, widthPx, false));
}

void Painter::fillCircle(View<ICanvas> canvas, Point center, float radiusPx,
                         Color color) const {
  canvas->drawCircle(center, radiusPx, fill(color));
}

void Painter::focusBox(View<ICanvas> canvas, Rect box, float radiusPx,
                       float k, Palette const& palette) const {
  fillRRect(canvas, box, radiusPx, palette.get("focusFill"));
  strokeRRect(canvas, box, radiusPx,
              palette.number("focusRingWidth", 1.5f) * k,
              palette.get("focusRing"));
}

Ptr<IPath> Painter::arc(float radiusPx, float sweep) const {
  auto const builder = graphics_->makePathBuilder();
  auto const arcs = builder.TryQueryInterface<IPathBuilder2>();
  float const turn = clamp(sweep, 0.0f, 1.0f);
  builder->moveTo(Point{0, -radiusPx});
  if (arcs && turn > 0) {
    float const radii = radiusPx;
    if (turn >= 0.999f) {
      // A full circle is two halves; one arc with equal ends has no sweep.
      arcs->arcTo(Point{radii, radii}, 0, ArcSize::SMALL,
                  WindingDirection::CLOCKWISE, Point{0, radiusPx});
      arcs->arcTo(Point{radii, radii}, 0, ArcSize::SMALL,
                  WindingDirection::CLOCKWISE, Point{0, -radiusPx});
    } else {
      float const angle = turn * 6.2831853f;
      Point const end{radiusPx * std::sin(angle), -radiusPx * std::cos(angle)};
      arcs->arcTo(Point{radii, radii}, 0,
                  turn > 0.5f ? ArcSize::LARGE : ArcSize::SMALL,
                  WindingDirection::CLOCKWISE, end);
    }
  }
  return builder->build();
}

Painter::Icon const* Painter::iconPath(char const* id, float sizePx) const {
  char key[64];
  std::snprintf(key, sizeof(key), "%s@%d", id,
                static_cast<int>(sizePx * 10));
  auto const found = icons_.find(key);
  if (found != icons_.end()) return &found->second;

  char const* p = nullptr;
  bool filled = false;
  for (auto const& icon : kIcons) {
    if (std::strcmp(icon.id, id) == 0) {
      p = icon.path;
      filled = icon.filled;
      break;
    }
  }
  if (!p) p = railIconPath(id);
  if (!p) return nullptr;

  // Absolute M, L, C, Q, A and Z, space separated, on a 24-unit grid
  // centred on (12, 12); the same reader as the rail's.
  float const u = sizePx / 24.0f;
  auto const builder = graphics_->makePathBuilder();
  auto const arcs = builder.TryQueryInterface<IPathBuilder2>();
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
  while (p && *p) {
    char const c = *p++;
    if (c == ' ') continue;
    if (c == 'M') {
      builder->moveTo(point());
    } else if (c == 'L') {
      builder->lineTo(point());
    } else if (c == 'C') {
      Point const a = point();
      Point const b = point();
      builder->cubicTo(a, b, point());
    } else if (c == 'Q') {
      Point const a = point();
      builder->quadTo(a, point());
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
    } else if (c == 'Z') {
      builder->close();
    } else {
      break;  // not something the table writes
    }
  }
  return &icons_.emplace(key, Icon{builder->build(), filled}).first->second;
}

void Painter::icon(View<ICanvas> canvas, char const* id, Point center,
                   float sizePx, Color color) const {
  auto const* icon = iconPath(id, sizePx);
  if (!icon || !icon->path) return;
  canvas->save();
  canvas->translate(center);
  if (icon->filled) canvas->drawPath(icon->path, fill(color));
  canvas->drawPath(icon->path, stroke(color, 2.0f * sizePx / 24.0f));
  canvas->restore();
}

// ---- Text views -----------------------------------------------------------

void makeInert(View<IViewModule> viewModule,
               std::initializer_list<Ptr<IView>> views) {
  auto const focus = viewModule->makeFocusManager()->getFocusState();
  for (auto const& v : views) focus->setFocusable(v, false);
}

void TextSlot::create(View<IViewModule> viewModule, Painter const& painter) {
  TextSpec blank;
  blank.label = " ";
  blank.fontPx = 1;
  view_ = viewModule->makeTextView(painter.text(blank, 10));
  makeInert(viewModule, {view_});
  show(view_, false);
}

Size TextSlot::place(Painter const& painter, TextSpec const& spec, float x,
                     float y, float boxW) {
  if (spec.label.empty()) {
    hide();
    return Size{0, 0};
  }
  char style[96];
  std::snprintf(style, sizeof(style), "|%.2f|%.3f,%.3f,%.3f,%.3f|%d|%d|%d|%.2f|%.1f",
                spec.fontPx, spec.color.r, spec.color.g, spec.color.b,
                spec.color.a, static_cast<int>(spec.weight), spec.maxLines,
                static_cast<int>(spec.align), spec.lineHeight, boxW);
  std::string const signature = spec.label + style;
  if (signature != signature_) {
    auto const layout = painter.text(spec, boxW);
    size_ = measureText(layout);
    view_->updateTextLayout(layout);
    signature_ = signature;
  }
  view_->setOffset({x, y});
  view_->setSize({boxW, size_.height});
  show(view_, true);
  return size_;
}

void TextSlot::hide() {
  if (view_) show(view_, false);
}

void TextSlot::setOpacity(float alpha) {
  if (view_) view_->setOpacity(alpha);
}

// ---- Drawing into a layer -------------------------------------------------

void DrawLayer::create(View<IViewModule> viewModule, Painter const& painter,
                       std::function<void(View<ICanvas>)> draw) {
  layer_ = painter.graphics()->makeDrawableLayer(
      Ptr<LambdaDrawer>::Make(std::move(draw)));
  view_ = viewModule->makeViewWithDelegate(Ptr<AttachDelegate>::Make(layer_));
  makeInert(viewModule, {view_});
}

void DrawLayer::place(Point offset, Size size) {
  view_->setOffset(offset);
  view_->setSize(size);
  layer_->setSize(size);
  layer_->invalidate();
}

void DrawLayer::invalidate() {
  if (layer_) layer_->invalidate();
}

// ---- Animation and timers -------------------------------------------------

void PlayerAnim::run(View<IViewModule> viewModule, float from, float to,
                     int ms, bool linear, std::function<void(float)> onFrame,
                     std::function<void()> onEnd) {
  // Stop listening and move the generation before cancelling, so the old
  // animation's end report cannot restart this one.
  stop();
  onFrame_ = std::move(onFrame);
  onEnd_ = std::move(onEnd);
  to_ = to;
  running_ = true;

  auto const value = [&viewModule](float v) {
    auto const b = viewModule->makeAnimationValueBuilder();
    b->floatValue(v);
    return b->build();
  };
  auto const interpolators = viewModule->makeInterpolatorModule();
  auto const builder = viewModule->makeAnimatorBuilder();
  builder->duration(MonotonicDuration{0, ms * 1000000});
  builder->interpolator(linear ? interpolators->makeLinearInterpolator()
                               : interpolators->makeEaseOutCubicInterpolator());
  builder->animationBounds(value(from), value(to));
  animator_ = builder->build();
  listener_ = Ptr<AnimListener>::Make(this, gen_);
  subscription_ = animator_->addAnimationListener(listener_);
  animator_->start();
}

void PlayerAnim::stop() {
  if (subscription_) subscription_->unsubscribe();
  subscription_ = nullptr;
  ++gen_;
  running_ = false;
  if (animator_) animator_->cancel();
  animator_ = nullptr;
  listener_ = nullptr;
}

void PlayerAnim::frame(std::uint32_t gen, float value) {
  if (gen != gen_ || !running_) return;
  // Frames may stop short of the end report, so reaching the end value
  // ends the animation here.
  if (std::fabs(value - to_) < 0.0005f) {
    ended(gen);
    return;
  }
  auto const fn = onFrame_;
  if (fn) fn(value);
}

void PlayerAnim::ended(std::uint32_t gen) {
  if (gen != gen_ || !running_) return;
  running_ = false;
  auto const frameFn = onFrame_;
  auto const endFn = onEnd_;
  if (frameFn) frameFn(to_);
  if (endFn) endFn();
}

void Timer::start(Ptr<IGraphicsModule> const& graphics, int ms,
                  std::function<void()> fn) {
  cancel();
  fn_ = std::move(fn);
  runLoop_ = graphics->tryGetUIRunLoop();
  if (!runLoop_) {
    auto const now = fn_;
    if (now) now();
    return;
  }
  task_ = Ptr<TimerTask>::Make(this);
  MonotonicDuration const delay{ms / 1000, (ms % 1000) * 1000000};
  id_ = runLoop_->scheduleTask(task_, nullptr, &delay, false);
  pending_ = true;
}

void Timer::cancel() {
  if (pending_ && runLoop_) runLoop_->cancelTask(id_);
  pending_ = false;
}

void Timer::fire() {
  if (!pending_) return;
  pending_ = false;
  auto const fn = fn_;
  if (fn) fn();
}

LifecycleHook::~LifecycleHook() {
  if (subscription_) subscription_->unsubscribe();
}

void LifecycleHook::attach(View<IView> view, std::function<void()> onMount,
                           std::function<void()> onUnmount) {
  onMount_ = std::move(onMount);
  onUnmount_ = std::move(onUnmount);
  listener_ = Ptr<HookListener>::Make(this);
  subscription_ = view->addLifecycleListener(listener_);
}

}  // namespace player
}  // namespace astrahome
