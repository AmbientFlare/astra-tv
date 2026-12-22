#include "AstraPlayerButtonsViewManager.h"

#include <algorithm>
#include <cstdio>

#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IFrame.h>

namespace astrahome {

using namespace player;

namespace {

// dp: the frame is 80 tall; k is the screen's dp-to-pixel scale.
constexpr float kFrameH = 80.0f;
constexpr float kPad = 36.0f;
constexpr float kCentreY = 30.0f;       // button centres, from the frame top
constexpr float kRound = 40.0f;         // a button's diameter
constexpr float kPlay = 52.0f;          // Play/Pause is the largest
constexpr float kCentreGap = 16.0f;
constexpr float kRightGap = 12.0f;
constexpr float kLabelGap = 6.0f;
constexpr float kLabelMargin = 12.0f;   // the label stays this far in
constexpr std::size_t kMaxParked = 2;

bool isCentre(std::string const& id) {
  return id == "prevChapter" || id == "skipBack" || id == "playPause" ||
         id == "skipForward" || id == "nextChapter";
}

}  // namespace

// One button, placed: its centre and radius in the view's own pixels.
struct AstraPlayerButtonsViewManager::Slot {
  std::size_t index{0};
  float cx{0};
  float r{0};
};

AstraPlayerButtonsViewManager::AstraPlayerButtonsViewManager(
    View<IViewModule> viewModule, View<IGraphicsModule> graphicsModule)
    : viewModule_(viewModule),
      graphicsModule_(graphicsModule),
      painter_(graphicsModule),
      states_(kMaxParked) {}

void AstraPlayerButtonsViewManager::updateContext(View<IContext> context) {
  context_ = context;
}

Ptr<IView> AstraPlayerButtonsViewManager::makeView() {
  auto s = std::make_unique<ButtonsState>();
  ButtonsState* const raw = s.get();
  s->root = viewModule_->makeView();
  IView* const key = s->root.get();
  makeInert(viewModule_, {s->root});

  s->layer.create(viewModule_, painter_,
                  [this, raw](View<ICanvas> c) { draw(*raw, c); });
  s->label.create(viewModule_, painter_);
  s->stepBack.create(viewModule_, painter_);
  s->stepForward.create(viewModule_, painter_);
  s->root->addChild(s->layer.view());
  for (auto const& v :
       {s->label.view(), s->stepBack.view(), s->stepForward.view()}) {
    s->root->addChild(v);
  }

  s->hook.attach(s->root, [this, key] { onMounted(key); },
                 [this, key] { onUnmounted(key); });
  auto root = s->root;
  states_.add(key, std::move(s));
  return root;
}

Ptr<IPropsRegistry> AstraPlayerButtonsViewManager::registerProps(
    View<IPropsRegistryBuilder> builder) {
  builder->stringPropWithDefault("buttons", "");
  builder->stringPropWithDefault("palette", "");
  builder->doublePropWithDefault("focusIndex", -1);
  builder->doublePropWithDefault("seekStepSec", 0);
  builder->boolPropWithDefault("paused", false);
  return builder->build();
}

void AstraPlayerButtonsViewManager::updateProps(View<IView> view,
                                                View<IJsObject> props) {
  ButtonsState* s = states_.find(view.get());
  if (!s) return;

  std::string paletteText;
  bool hasPalette = false;
  for (auto const& key : props->getAllKeys()) {
    bool const unset = props->isNull(key) || props->isUndefined(key);
    if (key == "buttons") {
      std::string const next =
          unset ? std::string() : std::string(props->getString(key));
      if (next != s->encoded) {
        s->encoded = next;
        s->items.clear();
        // 'id:label', items joined with '|'. The label may hold colons.
        for (auto const& part : splitOn(next, '|')) {
          std::size_t const colon = part.find(':');
          if (colon == std::string::npos || colon == 0) continue;
          s->items.push_back(
              ButtonItem{part.substr(0, colon), part.substr(colon + 1)});
        }
      }
    } else if (key == "focusIndex") {
      s->focusIndex =
          unset ? -1 : static_cast<int>(props->getDouble(key));
    } else if (key == "seekStepSec") {
      s->seekStepSec = unset ? 0 : static_cast<int>(props->getDouble(key));
    } else if (key == "paused") {
      s->paused = !unset && props->getBool(key);
    } else if (key == "palette") {
      paletteText = unset ? std::string() : std::string(props->getString(key));
      hasPalette = true;
    }
  }
  if (hasPalette) s->palette.update(paletteText);
  else if (!s->paletteLoaded) s->palette.update("");
  s->paletteLoaded = true;
  layout(*s);
}

void AstraPlayerButtonsViewManager::updateLayout(View<IView> view,
                                                 View<ILayout> newLayout) {
  auto const size = newLayout->getContentFrame()->getSize();
  view->setSize(size);
  ButtonsState* s = states_.find(view.get());
  if (!s) return;
  s->size = size;
  layout(*s);
}

// The centre group is centred on the view; the right group ends at the
// right margin. Order within a group is the order the items came in.
std::vector<AstraPlayerButtonsViewManager::Slot>
AstraPlayerButtonsViewManager::slots(ButtonsState const& s, float k) const {
  std::vector<Slot> out;
  float const w = s.size.width;
  auto const diameter = [&](std::string const& id) {
    return (id == "playPause" ? kPlay : kRound) * k;
  };

  float centreW = 0;
  int centreCount = 0;
  for (auto const& item : s.items) {
    if (!isCentre(item.id)) continue;
    centreW += diameter(item.id);
    if (centreCount++ > 0) centreW += kCentreGap * k;
  }
  float x = (w - centreW) / 2;
  for (std::size_t i = 0; i < s.items.size(); ++i) {
    if (!isCentre(s.items[i].id)) continue;
    float const d = diameter(s.items[i].id);
    out.push_back(Slot{i, x + d / 2, d / 2});
    x += d + kCentreGap * k;
  }

  float rightW = 0;
  int rightCount = 0;
  for (auto const& item : s.items) {
    if (isCentre(item.id)) continue;
    rightW += diameter(item.id);
    if (rightCount++ > 0) rightW += kRightGap * k;
  }
  x = w - kPad * k - rightW;
  for (std::size_t i = 0; i < s.items.size(); ++i) {
    if (isCentre(s.items[i].id)) continue;
    float const d = diameter(s.items[i].id);
    out.push_back(Slot{i, x + d / 2, d / 2});
    x += d + kRightGap * k;
  }
  return out;
}

void AstraPlayerButtonsViewManager::layout(ButtonsState& s) {
  if (s.size.width <= 0 || s.size.height <= 0) return;
  float const k = s.size.height / kFrameH;
  s.layer.place({0, 0}, s.size);

  float const cy = kCentreY * k;
  Color const ink = s.palette.get("textPrimary");

  // The step number sits inside the two skip icons.
  char number[16] = "";
  if (s.seekStepSec > 0) std::snprintf(number, sizeof(number), "%d", s.seekStepSec);
  TextSpec step;
  step.label = number;
  step.fontPx = 8 * k;
  step.color = ink;
  step.weight = Weight::Bold;
  step.align = Align::Center;
  TextSlot* const numbers[2] = {&s.stepBack, &s.stepForward};
  char const* const ids[2] = {"skipBack", "skipForward"};
  for (int n = 0; n < 2; ++n) numbers[n]->hide();

  TextSpec label;
  label.fontPx = 10 * k;
  label.color = ink;
  label.weight = Weight::Medium;
  s.label.hide();

  for (auto const& slot : slots(s, k)) {
    auto const& item = s.items[slot.index];
    for (int n = 0; n < 2; ++n) {
      if (item.id != ids[n] || step.label.empty()) continue;
      float const boxW = 24 * k;
      Size const t = numbers[n]->place(painter_, step, 0, 0, boxW);
      numbers[n]->place(painter_, step, slot.cx - boxW / 2, cy - t.height / 2,
                        boxW);
    }
    if (static_cast<int>(slot.index) == s.focusIndex && !item.label.empty()) {
      label.label = item.label;
      float const top = cy + slot.r + kLabelGap * k;
      Size const t = s.label.place(painter_, label, 0, top, 200 * k);
      float const margin = kLabelMargin * k;
      float const x = clamp(slot.cx - t.width / 2, margin,
                            std::max(margin, s.size.width - margin - t.width));
      s.label.place(painter_, label, x, top, t.width + 2);
    }
  }
  s.layer.invalidate();
}

void AstraPlayerButtonsViewManager::draw(ButtonsState& s,
                                         View<ICanvas> canvas) {
  if (s.size.width <= 0 || s.size.height <= 0) return;
  float const k = s.size.height / kFrameH;
  float const cy = kCentreY * k;
  Color const surface = s.palette.get("rowSurface");
  Color const ink = s.palette.get("textPrimary");

  for (auto const& slot : slots(s, k)) {
    auto const& item = s.items[slot.index];
    Rect const box{slot.cx - slot.r, cy - slot.r, slot.cx + slot.r,
                   cy + slot.r};
    if (static_cast<int>(slot.index) == s.focusIndex) {
      painter_.focusBox(canvas, box, slot.r, k, s.palette);
    } else {
      painter_.fillRRect(canvas, box, slot.r, surface);
    }

    char const* icon = nullptr;
    float size = 20;
    if (item.id == "skipBack") {
      icon = "stepBack";
      size = 26;
    } else if (item.id == "skipForward") {
      icon = "stepForward";
      size = 26;
    } else if (item.id == "playPause") {
      icon = s.paused ? "play" : "pause";
      size = 28;
    } else if (item.id == "prevChapter") {
      icon = "chapterBack";
      size = 22;
    } else if (item.id == "nextChapter") {
      icon = "chapterForward";
      size = 22;
    } else if (item.id == "audioSubs") {
      icon = "captions";
    } else if (item.id == "chapters") {
      icon = "chapters";
    } else if (item.id == "next") {
      icon = "skipForward";
    } else if (item.id == "options") {
      icon = "options";
    } else if (item.id == "bitrate") {
      icon = "bitrate";
    }
    if (icon) painter_.icon(canvas, icon, Point{slot.cx, cy}, size * k, ink);
  }
}

void AstraPlayerButtonsViewManager::onMounted(IView* key) {
  ButtonsState* s = states_.find(key);
  if (!s || !s->parked) return;
  s->parked = false;
  states_.unpark(key);
  layout(*s);
}

void AstraPlayerButtonsViewManager::onUnmounted(IView* key) {
  ButtonsState* s = states_.find(key);
  if (!s || s->parked) return;
  s->parked = true;
  states_.park(key);
}

}  // namespace astrahome
