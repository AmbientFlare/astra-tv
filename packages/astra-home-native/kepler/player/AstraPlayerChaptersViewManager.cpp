#include "AstraPlayerChaptersViewManager.h"

#include <algorithm>
#include <cmath>

#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IFrame.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/Fit.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IImageLoader.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IImageView3.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IView2.h>

namespace astrahome {

using namespace player;

namespace {

// dp: the frame is 104 tall; k is the screen's dp-to-pixel scale.
constexpr float kFrameH = 104.0f;
constexpr float kPad = 36.0f;
constexpr float kTop = 4.0f;
constexpr float kCardW = 156.0f;
constexpr float kCardH = 96.0f;
constexpr float kGap = 10.0f;
constexpr float kPictureH = 54.0f;
constexpr float kRadius = 5.0f;
constexpr float kInset = 2.0f;        // keeps the picture off the focus ring
constexpr float kTextPad = 8.0f;
constexpr int kLoadDebounceMs = 150;
constexpr std::size_t kMaxParked = 2;

struct ChapterImageListener
    : apmf::ApmfBase<ChapterImageListener, IImageLoadListener> {
  ChapterImageListener(AstraPlayerChaptersViewManager* manager, IView* key,
                       std::string url)
      : manager_(manager), key_(key), url_(std::move(url)) {}

  void onStart(View<IImageLoadRequest>) {}
  void onProgress(View<IImageLoadRequest>, float) {}
  void onSuccess(View<IImageLoadRequest>, View<ChapterImage> image) {
    manager_->onImageLoaded(key_, url_, image);
  }
  void onFailure(View<IImageLoadRequest>, ImageLoadError const&) {
    manager_->onImageFailed(key_, url_);
  }
  void onCanceled(View<IImageLoadRequest>) {}
  void onPrefetchComplete(View<IImageLoadRequest>) {}

  AstraPlayerChaptersViewManager* manager_;
  IView* key_;
  std::string url_;
};

}  // namespace

struct AstraPlayerChaptersViewManager::Geometry {
  float k{1};
  float pad{0};
  float cardW{0};
  float cardH{0};
  float gap{0};
  float top{0};
  float pictureH{0};
  float scroll{0};  // how far the row is moved left

  float xOf(std::size_t i) const { return pad + i * (cardW + gap) - scroll; }
};

AstraPlayerChaptersViewManager::AstraPlayerChaptersViewManager(
    View<IViewModule> viewModule, View<IGraphicsModule> graphicsModule)
    : viewModule_(viewModule),
      graphicsModule_(graphicsModule),
      painter_(graphicsModule),
      states_(kMaxParked) {}

void AstraPlayerChaptersViewManager::updateContext(View<IContext> context) {
  context_ = context;
}

Ptr<IView> AstraPlayerChaptersViewManager::makeView() {
  auto s = std::make_unique<ChaptersState>();
  ChaptersState* const raw = s.get();
  s->root = viewModule_->makeView();
  IView* const key = s->root.get();
  makeInert(viewModule_, {s->root});

  s->layer.create(viewModule_, painter_,
                  [this, raw](View<ICanvas> c) { draw(*raw, c); });
  s->imageBox = viewModule_->makeView();
  makeInert(viewModule_, {s->imageBox});
  if (auto clip = s->imageBox.TryQueryInterface<IView2>()) {
    clip->setContentClipping(true);
  }
  s->image = viewModule_->makeImageView();
  s->image->setFit(Fit::COVER);
  makeInert(viewModule_, {s->image});
  s->imageBox->addChild(s->image);
  show(s->imageBox, false);

  s->root->addChild(s->layer.view());
  s->root->addChild(s->imageBox);
  for (auto& slot : s->names) {
    slot.create(viewModule_, painter_);
    s->root->addChild(slot.view());
  }
  for (auto& slot : s->times) {
    slot.create(viewModule_, painter_);
    s->root->addChild(slot.view());
  }

  s->hook.attach(s->root, [this, key] { onMounted(key); },
                 [this, key] { onUnmounted(key); });
  auto root = s->root;
  states_.add(key, std::move(s));
  return root;
}

Ptr<IPropsRegistry> AstraPlayerChaptersViewManager::registerProps(
    View<IPropsRegistryBuilder> builder) {
  for (auto const* name : {"chapters", "imageUrl", "palette"}) {
    builder->stringPropWithDefault(name, "");
  }
  builder->doublePropWithDefault("focusIndex", -1);
  builder->boolPropWithDefault("releaseImages", false);
  return builder->build();
}

void AstraPlayerChaptersViewManager::updateProps(View<IView> view,
                                                 View<IJsObject> props) {
  ChaptersState* s = states_.find(view.get());
  if (!s) return;

  std::string paletteText;
  bool hasPalette = false;
  bool release = false;
  bool releaseSent = false;
  for (auto const& key : props->getAllKeys()) {
    bool const unset = props->isNull(key) || props->isUndefined(key);
    auto const str = [&] {
      return unset ? std::string() : std::string(props->getString(key));
    };
    if (key == "chapters") {
      std::string const next = str();
      if (next != s->encoded) {
        s->encoded = next;
        s->items.clear();
        // 'start;name', items joined with '|'. The name may hold ';'.
        for (auto const& part : splitOn(next, '|')) {
          std::size_t const semi = part.find(';');
          if (semi == std::string::npos) continue;
          s->items.push_back(
              ChapterItem{part.substr(0, semi), part.substr(semi + 1)});
        }
      }
    } else if (key == "focusIndex") {
      s->focusIndex = unset ? -1 : static_cast<int>(props->getDouble(key));
    } else if (key == "imageUrl") {
      s->imageUrl = str();
    } else if (key == "releaseImages") {
      release = !unset && props->getBool(key);
      releaseSent = true;
    } else if (key == "palette") {
      paletteText = str();
      hasPalette = true;
    }
  }
  if (hasPalette) s->palette.update(paletteText);
  else if (!s->paletteLoaded) s->palette.update("");
  s->paletteLoaded = true;

  if (releaseSent) {
    bool const was = s->released;
    s->released = release;
    if (release && !was) dropImage(*s);
  }
  syncImage(*s);
  layout(*s);
}

void AstraPlayerChaptersViewManager::updateLayout(View<IView> view,
                                                  View<ILayout> newLayout) {
  auto const size = newLayout->getContentFrame()->getSize();
  view->setSize(size);
  ChaptersState* s = states_.find(view.get());
  if (!s) return;
  s->size = size;
  layout(*s);
}

AstraPlayerChaptersViewManager::Geometry AstraPlayerChaptersViewManager::geometry(
    ChaptersState const& s) const {
  Geometry g;
  g.k = s.size.height > 0 ? s.size.height / kFrameH : 1.0f;
  g.pad = kPad * g.k;
  g.cardW = kCardW * g.k;
  g.cardH = kCardH * g.k;
  g.gap = kGap * g.k;
  g.top = kTop * g.k;
  g.pictureH = kPictureH * g.k;
  // A row wider than the screen moves left to keep the focused card centred,
  // and stops when its ends reach the margins.
  float const total = s.items.empty()
                          ? 0.0f
                          : s.items.size() * (g.cardW + g.gap) - g.gap;
  float const width = s.size.width;
  if (total + 2 * g.pad > width && s.focusIndex >= 0) {
    float const centre = g.pad + s.focusIndex * (g.cardW + g.gap) + g.cardW / 2;
    g.scroll = clamp(centre - width / 2, 0.0f, total + 2 * g.pad - width);
  }
  return g;
}

void AstraPlayerChaptersViewManager::layout(ChaptersState& s) {
  if (s.size.width <= 0 || s.size.height <= 0) return;
  Geometry const g = geometry(s);
  s.layer.place({0, 0}, s.size);

  for (auto& slot : s.names) slot.hide();
  for (auto& slot : s.times) slot.hide();
  bool imageShown = false;
  std::size_t used = 0;
  for (std::size_t i = 0; i < s.items.size(); ++i) {
    float const x = g.xOf(i);
    if (x + g.cardW < 0 || x > s.size.width) continue;
    if (used >= ChaptersState::kCards) break;

    float const textW = g.cardW - 2 * kTextPad * g.k;
    float const tx = x + kTextPad * g.k;
    float y = g.top + g.pictureH + 6 * g.k;
    TextSpec name;
    name.label = s.items[i].name;
    name.fontPx = 9 * g.k;
    name.color = s.palette.get("textPrimary");
    name.weight = Weight::Bold;
    Size const n = s.names[used].place(painter_, name, tx, y, textW);
    y += (n.height > 0 ? n.height : 0) + 2 * g.k;
    TextSpec time;
    time.label = s.items[i].startLabel;
    time.fontPx = 8 * g.k;
    time.color = s.palette.get("textSecondary");
    s.times[used].place(painter_, time, tx, y, textW);
    ++used;

    if (static_cast<int>(i) == s.focusIndex) {
      float const inset = kInset * g.k;
      s.imageBox->setOffset({x + inset, g.top + inset});
      s.imageBox->setSize({g.cardW - 2 * inset, g.pictureH - inset});
      s.imageBox->setBorderRadius(radius((kRadius - 1) * g.k));
      s.image->setOffset({0, 0});
      s.image->setSize({g.cardW - 2 * inset, g.pictureH - inset});
      imageShown = s.imageReady && s.loadedUrl == s.imageUrl;
    }
  }
  show(s.imageBox, imageShown);
  s.layer.invalidate();
}

void AstraPlayerChaptersViewManager::draw(ChaptersState& s,
                                          View<ICanvas> canvas) {
  if (s.size.width <= 0 || s.size.height <= 0) return;
  Geometry const g = geometry(s);
  Color const surface = s.palette.get("rowSurface");
  Color const picture = s.palette.get("thumbPlaceholder");
  float const r = kRadius * g.k;

  for (std::size_t i = 0; i < s.items.size(); ++i) {
    float const x = g.xOf(i);
    if (x + g.cardW < 0 || x > s.size.width) continue;
    Rect const card{x, g.top, x + g.cardW, g.top + g.cardH};
    if (static_cast<int>(i) == s.focusIndex) {
      painter_.focusBox(canvas, card, r, g.k, s.palette);
    } else {
      painter_.fillRRect(canvas, card, r, surface);
    }
    // The picture area: rounded at the top only.
    float const inset = kInset * g.k;
    Rect const area{x + inset, g.top + inset, x + g.cardW - inset,
                    g.top + g.pictureH};
    painter_.fillRRect(canvas, area, r - inset, picture);
    float const mid = (area.top + area.bottom) / 2;
    canvas->drawRect(Rect{area.left, mid, area.right, area.bottom},
                     painter_.fill(picture));
  }
}

// Works out which picture the focused card wants and starts its debounce.
void AstraPlayerChaptersViewManager::syncImage(ChaptersState& s) {
  if (s.imageUrl.empty() || s.released || s.parked) {
    if (!s.loadedUrl.empty()) dropImage(s);
    s.loadTimer.cancel();
    return;
  }
  if (s.loadedUrl == s.imageUrl) return;
  if (s.failedUrl == s.imageUrl) return;
  // Another card took focus: the old picture goes, the new one is awaited.
  if (!s.loadedUrl.empty()) dropImage(s);
  IView* const key = s.root.get();
  s.loadTimer.start(graphicsModule_, kLoadDebounceMs, [this, key] {
    ChaptersState* c = states_.find(key);
    if (c) startLoad(*c);
  });
}

void AstraPlayerChaptersViewManager::startLoad(ChaptersState& s) {
  if (s.imageUrl.empty() || s.released || s.parked) return;
  if (s.loadedUrl == s.imageUrl) return;
  s.loadedUrl = s.imageUrl;
  s.imageReady = false;
  s.listener = Ptr<ChapterImageListener>::Make(this, s.root.get(), s.loadedUrl);
  s.request =
      viewModule_->makeImageLoader()->load(s.loadedUrl, s.listener, nullptr);
}

void AstraPlayerChaptersViewManager::dropImage(ChaptersState& s) {
  s.loadTimer.cancel();
  if (s.request) s.request->tryCancel();
  s.request = nullptr;
  s.listener = nullptr;
  if (auto clearable = s.image.TryQueryInterface<IImageView3>()) {
    clearable->clearImage();
  }
  s.loadedUrl.clear();
  s.imageReady = false;
  show(s.imageBox, false);
}

void AstraPlayerChaptersViewManager::onImageLoaded(IView* key,
                                                   std::string const& url,
                                                   View<ChapterImage> image) {
  ChaptersState* s = states_.find(key);
  if (!s || s->parked || s->released) return;
  // A late answer for a picture no card wants any more is dropped.
  if (s->loadedUrl != url || s->imageUrl != url) return;
  s->image->setImage(image);
  s->imageReady = true;
  s->request = nullptr;
  layout(*s);
}

void AstraPlayerChaptersViewManager::onImageFailed(IView* key,
                                                   std::string const& url) {
  ChaptersState* s = states_.find(key);
  if (!s) return;
  // The plain surface stays; a failing picture is not asked for again until
  // another card is focused.
  if (s->loadedUrl == url) {
    s->loadedUrl.clear();
    s->request = nullptr;
    s->imageReady = false;
  }
  s->failedUrl = url;
}

void AstraPlayerChaptersViewManager::onMounted(IView* key) {
  ChaptersState* s = states_.find(key);
  if (!s || !s->parked) return;
  s->parked = false;
  states_.unpark(key);
  syncImage(*s);
  layout(*s);
}

void AstraPlayerChaptersViewManager::onUnmounted(IView* key) {
  ChaptersState* s = states_.find(key);
  if (!s || s->parked) return;
  s->parked = true;
  dropImage(*s);
  states_.park(key);
}

}  // namespace astrahome
