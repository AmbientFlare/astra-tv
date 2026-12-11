#include "AstraPlayerChaptersViewManager.h"

#include <algorithm>
#include <cmath>
#include <cstdlib>

#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IFrame.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/Fit.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IImageLoader.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IImageView3.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IView2.h>

namespace astrahome {

using namespace player;

namespace {

// dp: the frame is 104 tall; k is the screen's dp-to-pixel scale. The cards
// sit 6 dp in from the top and bottom so the focus ring, which stands 5 dp
// outside the card, is never clipped by the frame.
constexpr float kFrameH = 104.0f;
constexpr float kPad = 36.0f;
constexpr float kTop = 6.0f;
constexpr float kCardW = 156.0f;
constexpr float kCardH = 92.0f;
constexpr float kGap = 10.0f;
constexpr float kPictureH = 54.0f;
constexpr float kRadius = 5.0f;
constexpr float kInset = 2.0f;        // keeps the picture inside the card edge
constexpr float kTextPad = 8.0f;
// Home's card outline (AstraCardArtViewManager): a ring this wide, this far
// outside the card.
constexpr float kOutlineWidth = 3.0f;
constexpr float kOutlineGap = 2.0f;
constexpr int kLoadDebounceMs = 150;
constexpr std::size_t kMaxParked = 2;
constexpr std::size_t kMaxFailed = 8;

struct ChapterImageListener
    : apmf::ApmfBase<ChapterImageListener, IImageLoadListener> {
  ChapterImageListener(AstraPlayerChaptersViewManager* manager, IView* key,
                       std::string url, unsigned gen)
      : manager_(manager), key_(key), url_(std::move(url)), gen_(gen) {}

  void onStart(View<IImageLoadRequest>) {}
  void onProgress(View<IImageLoadRequest>, float) {}
  void onSuccess(View<IImageLoadRequest>, View<ChapterImage> image) {
    manager_->onImageLoaded(key_, url_, gen_, image);
  }
  void onFailure(View<IImageLoadRequest>, ImageLoadError const&) {
    manager_->onImageFailed(key_, url_, gen_);
  }
  void onCanceled(View<IImageLoadRequest>) {}
  void onPrefetchComplete(View<IImageLoadRequest>) {}

  AstraPlayerChaptersViewManager* manager_;
  IView* key_;
  std::string url_;
  unsigned gen_;
};

// Splits one record on unescaped '|' and removes the escapes (as the options
// model does).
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

// One record per chapter; anything unreadable is a card with no picture.
std::vector<ChapterPicture> parsePictures(std::string const& text) {
  std::vector<ChapterPicture> pictures;
  auto const lines = splitOn(text, '\n');
  if (lines.empty() || lines[0] != "CP1") return pictures;
  for (std::size_t i = 1; i < lines.size(); ++i) {
    auto const fields = splitFields(lines[i]);
    ChapterPicture p;
    if (fields[0] == "U" && fields.size() >= 2 && !fields[1].empty()) {
      p.kind = ChapterPicture::Kind::Url;
      p.url = fields[1];
    } else if (fields[0] == "T" && fields.size() >= 8 && !fields[1].empty()) {
      auto const num = [&fields](std::size_t at) {
        return static_cast<float>(std::atof(fields[at].c_str()));
      };
      p.url = fields[1];
      p.x = num(2);
      p.y = num(3);
      p.w = num(4);
      p.h = num(5);
      p.sheetW = num(6);
      p.sheetH = num(7);
      bool const ok = p.x >= 0 && p.y >= 0 && p.w > 0 && p.h > 0 &&
                      p.sheetW > 0 && p.sheetH > 0;
      if (ok) p.kind = ChapterPicture::Kind::Tile;
    }
    pictures.push_back(std::move(p));
  }
  return pictures;
}

bool contains(std::vector<std::string> const& list, std::string const& v) {
  return std::find(list.begin(), list.end(), v) != list.end();
}

HeldImage* findHeld(ChaptersState& s, std::string const& url) {
  for (auto& held : s.held) {
    if (held.url == url) return &held;
  }
  return nullptr;
}

ChapterPicture const* pictureAt(ChaptersState const& s, int i) {
  if (i < 0 || i >= static_cast<int>(s.pictures.size())) return nullptr;
  ChapterPicture const& p = s.pictures[i];
  return p.kind == ChapterPicture::Kind::None ? nullptr : &p;
}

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

// The cards on screen, and the cards that hold a picture: those plus one each
// side while the kCards slots allow. Both are runs of consecutive indices; an
// empty run has last < first.
struct AstraPlayerChaptersViewManager::Range {
  int first{0};
  int last{-1};
  int holdFirst{0};
  int holdLast{-1};

  bool visible(int i) const { return i >= first && i <= last; }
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
  s->root->addChild(s->layer.view());
  for (auto& slot : s->pictureSlots) {
    slot.box = viewModule_->makeView();
    makeInert(viewModule_, {slot.box});
    if (auto clip = slot.box.TryQueryInterface<IView2>()) {
      clip->setContentClipping(true);
    }
    slot.view = viewModule_->makeImageView();
    slot.view->setFit(Fit::COVER);
    makeInert(viewModule_, {slot.view});
    slot.box->addChild(slot.view);
    show(slot.box, false);
    s->root->addChild(slot.box);
  }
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
  for (auto const* name : {"chapters", "pictures", "palette"}) {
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
    } else if (key == "pictures") {
      std::string const next = str();
      if (next != s->picturesText) {
        s->picturesText = next;
        s->pictures = parsePictures(next);
      }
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
    if (release && !was) dropImages(*s);
  }
  syncImages(*s);
  layout(*s);
}

void AstraPlayerChaptersViewManager::updateLayout(View<IView> view,
                                                  View<ILayout> newLayout) {
  auto const size = newLayout->getContentFrame()->getSize();
  view->setSize(size);
  ChaptersState* s = states_.find(view.get());
  if (!s) return;
  s->size = size;
  syncImages(*s);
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

AstraPlayerChaptersViewManager::Range AstraPlayerChaptersViewManager::range(
    ChaptersState const& s, Geometry const& g) const {
  Range r;
  if (s.size.width <= 0 || s.size.height <= 0) return r;
  int const n = static_cast<int>(s.items.size());
  int first = -1;
  int last = -1;
  for (int i = 0; i < n; ++i) {
    float const x = g.xOf(static_cast<std::size_t>(i));
    if (x + g.cardW < 0 || x > s.size.width) continue;
    if (first < 0) first = i;
    last = i;
  }
  if (first < 0) return r;
  int const cap = static_cast<int>(ChaptersState::kCards);
  last = std::min(last, first + cap - 1);
  r.first = first;
  r.last = last;
  r.holdFirst = first;
  r.holdLast = last;
  if (r.holdLast - r.holdFirst + 1 < cap && first > 0) --r.holdFirst;
  if (r.holdLast - r.holdFirst + 1 < cap && last + 1 < n) ++r.holdLast;
  return r;
}

void AstraPlayerChaptersViewManager::layout(ChaptersState& s) {
  if (s.size.width <= 0 || s.size.height <= 0) return;
  Geometry const g = geometry(s);
  s.layer.place({0, 0}, s.size);

  for (auto& slot : s.names) slot.hide();
  for (auto& slot : s.times) slot.hide();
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
  }
  layoutPictures(s, g);
  s.layer.invalidate();
}

// Puts each on-screen card's picture over its picture area, once the image or
// sheet it wants is in. Every other slot is cleared and hidden; the decoded
// image itself stays in `held` while its card is in range.
void AstraPlayerChaptersViewManager::layoutPictures(ChaptersState& s,
                                                    Geometry const& g) {
  std::array<bool, ChaptersState::kCards> used{};
  if (!s.released && !s.parked) {
    Range const r = range(s, g);
    float const inset = kInset * g.k;
    float const boxW = g.cardW - 2 * inset;
    float const boxH = g.pictureH - inset;
    for (int i = r.first; i <= r.last; ++i) {
      ChapterPicture const* p = pictureAt(s, i);
      HeldImage const* held = p ? findHeld(s, p->url) : nullptr;
      if (!held || !held->image) continue;
      std::size_t const at =
          static_cast<std::size_t>(i) % ChaptersState::kCards;
      CardPicture& slot = s.pictureSlots[at];
      used[at] = true;
      bool const tile = p->kind == ChapterPicture::Kind::Tile;
      if (slot.shownUrl != held->url || slot.shownGen != held->gen) {
        slot.view->setFit(tile ? Fit::STRETCH : Fit::COVER);
        slot.view->setImage(held->image);
        slot.shownUrl = held->url;
        slot.shownGen = held->gen;
      }
      float const x = g.xOf(static_cast<std::size_t>(i));
      slot.box->setOffset({x + inset, g.top + inset});
      slot.box->setSize({boxW, boxH});
      slot.box->setBorderRadius(radius((kRadius - 1) * g.k));
      if (tile) {
        // The whole sheet, scaled so the tile covers the picture area and
        // centred on it; the box clips the rest of the sheet (as the seek
        // bar's thumbnail does).
        float const scale = std::max(boxW / p->w, boxH / p->h);
        slot.view->setOffset({(boxW - p->w * scale) / 2 - p->x * scale,
                              (boxH - p->h * scale) / 2 - p->y * scale});
        slot.view->setSize({p->sheetW * scale, p->sheetH * scale});
      } else {
        slot.view->setOffset({0, 0});
        slot.view->setSize({boxW, boxH});
      }
      show(slot.box, true);
    }
  }
  for (std::size_t j = 0; j < ChaptersState::kCards; ++j) {
    if (used[j]) continue;
    CardPicture& slot = s.pictureSlots[j];
    show(slot.box, false);
    if (slot.shownUrl.empty()) continue;
    if (auto clearable = slot.view.TryQueryInterface<IImageView3>()) {
      clearable->clearImage();
    }
    slot.shownUrl.clear();
    slot.shownGen = 0;
  }
}

void AstraPlayerChaptersViewManager::draw(ChaptersState& s,
                                          View<ICanvas> canvas) {
  if (s.size.width <= 0 || s.size.height <= 0) return;
  Geometry const g = geometry(s);
  Color const surface = s.palette.get("rowSurface");
  Color const picture = s.palette.get("thumbPlaceholder");
  float const r = kRadius * g.k;

  bool focusShown = false;
  Rect focused{0, 0, 0, 0};
  for (std::size_t i = 0; i < s.items.size(); ++i) {
    float const x = g.xOf(i);
    if (x + g.cardW < 0 || x > s.size.width) continue;
    Rect const card{x, g.top, x + g.cardW, g.top + g.cardH};
    painter_.fillRRect(canvas, card, r, surface);
    if (static_cast<int>(i) == s.focusIndex) {
      focusShown = true;
      focused = card;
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
  if (focusShown) {
    // Home's focus frame: a ring clear of the card, rounded to follow it.
    // Its inner edge is kOutlineGap out, at the card's radius plus the gap.
    float const ring = kOutlineWidth * g.k;
    float const outset = kOutlineGap * g.k + ring;
    Rect const frame{focused.left - outset, focused.top - outset,
                     focused.right + outset, focused.bottom + outset};
    painter_.strokeRRect(canvas, frame, r + outset, ring,
                         s.palette.get("cardOutline"));
  }
}

// Works out which images the cards in range want, lets go of the rest at
// once, and starts the debounce for any not yet held.
void AstraPlayerChaptersViewManager::syncImages(ChaptersState& s) {
  if (s.released || s.parked) {
    dropImages(s);
    return;
  }
  if (s.size.width <= 0 || s.size.height <= 0) return;
  Range const r = range(s, geometry(s));

  // Sheets: the focused card's, then the nearest other on-screen card's that
  // differs, walking out from the focus. Never more than kMaxSheets.
  std::vector<std::string> sheets;
  auto const addSheet = [&](int i) {
    if (!r.visible(i) || sheets.size() >= ChaptersState::kMaxSheets) return;
    ChapterPicture const* p = pictureAt(s, i);
    if (!p || p->kind != ChapterPicture::Kind::Tile) return;
    if (!contains(sheets, p->url)) sheets.push_back(p->url);
  };
  int const centre = r.visible(s.focusIndex) ? s.focusIndex : r.first;
  addSheet(centre);
  for (int d = 1; d <= r.last - r.first; ++d) {
    addSheet(centre + d);
    addSheet(centre - d);
  }

  std::vector<std::string> want;
  for (int i = r.holdFirst; i <= r.holdLast; ++i) {
    ChapterPicture const* p = pictureAt(s, i);
    if (p && p->kind == ChapterPicture::Kind::Url && !contains(want, p->url)) {
      want.push_back(p->url);
    }
  }
  for (auto const& sheet : sheets) {
    if (!contains(want, sheet)) want.push_back(sheet);
  }

  // A card that left the range lets go of its image now, loaded or not.
  for (auto it = s.held.begin(); it != s.held.end();) {
    if (contains(want, it->url)) {
      ++it;
      continue;
    }
    dropHeld(s, *it);
    it = s.held.erase(it);
  }

  std::vector<std::string> missing;
  for (auto const& url : want) {
    if (!findHeld(s, url) && !contains(s.failed, url)) missing.push_back(url);
  }
  if (missing.empty()) {
    s.loadTimer.cancel();
    s.wanted.clear();
    return;
  }
  if (missing == s.wanted && s.loadTimer.pending()) return;
  s.wanted = std::move(missing);
  IView* const key = s.root.get();
  s.loadTimer.start(graphicsModule_, kLoadDebounceMs, [this, key] {
    ChaptersState* c = states_.find(key);
    if (c) startLoads(*c);
  });
}

void AstraPlayerChaptersViewManager::startLoads(ChaptersState& s) {
  std::vector<std::string> const urls = std::move(s.wanted);
  s.wanted.clear();
  if (s.released || s.parked) return;
  IView* const key = s.root.get();
  for (auto const& url : urls) {
    if (findHeld(s, url) || contains(s.failed, url)) continue;
    // Held before the load starts, so an answer that comes back at once
    // finds its entry.
    HeldImage entry;
    entry.url = url;
    entry.gen = ++loadGen_;
    entry.loading = true;
    entry.listener =
        Ptr<ChapterImageListener>::Make(this, key, url, entry.gen);
    unsigned const gen = entry.gen;
    Ptr<IImageLoadListener> const listener = entry.listener;
    s.held.push_back(std::move(entry));
    auto request =
        viewModule_->makeImageLoader()->load(url, listener, nullptr);
    for (auto& held : s.held) {
      if (held.gen == gen && held.loading) held.request = request;
    }
  }
}

void AstraPlayerChaptersViewManager::dropHeld(ChaptersState& s,
                                              HeldImage& held) {
  if (held.request) held.request->tryCancel();
  held.request = nullptr;
  held.listener = nullptr;
  held.image = nullptr;
  held.loading = false;
  for (auto& slot : s.pictureSlots) {
    if (slot.shownUrl != held.url) continue;
    if (auto clearable = slot.view.TryQueryInterface<IImageView3>()) {
      clearable->clearImage();
    }
    slot.shownUrl.clear();
    slot.shownGen = 0;
    show(slot.box, false);
  }
}

void AstraPlayerChaptersViewManager::dropImages(ChaptersState& s) {
  s.loadTimer.cancel();
  s.wanted.clear();
  for (auto& held : s.held) dropHeld(s, held);
  s.held.clear();
  for (auto& slot : s.pictureSlots) {
    if (!slot.shownUrl.empty()) {
      if (auto clearable = slot.view.TryQueryInterface<IImageView3>()) {
        clearable->clearImage();
      }
      slot.shownUrl.clear();
      slot.shownGen = 0;
    }
    show(slot.box, false);
  }
}

void AstraPlayerChaptersViewManager::onImageLoaded(IView* key,
                                                   std::string const& url,
                                                   unsigned gen,
                                                   View<ChapterImage> image) {
  ChaptersState* s = states_.find(key);
  if (!s || s->parked || s->released) return;
  // A late answer for an image no card wants any more finds no entry.
  for (auto& held : s->held) {
    if (held.gen != gen || held.url != url || !held.loading) continue;
    held.image = image;
    held.loading = false;
    held.request = nullptr;
    layout(*s);
    return;
  }
}

void AstraPlayerChaptersViewManager::onImageFailed(IView* key,
                                                   std::string const& url,
                                                   unsigned gen) {
  ChaptersState* s = states_.find(key);
  if (!s) return;
  // The entry stays, empty, until its card leaves the range, and the
  // placeholder shows. Remembered, so a failing image is not asked for again
  // on every update.
  // A load since dropped (cancelled when its card left) is not a failure.
  bool live = false;
  for (auto& held : s->held) {
    if (held.gen != gen || held.url != url) continue;
    held.loading = false;
    held.request = nullptr;
    live = true;
  }
  if (!live || contains(s->failed, url)) return;
  if (s->failed.size() >= kMaxFailed) s->failed.erase(s->failed.begin());
  s->failed.push_back(url);
}

void AstraPlayerChaptersViewManager::onMounted(IView* key) {
  ChaptersState* s = states_.find(key);
  if (!s || !s->parked) return;
  s->parked = false;
  states_.unpark(key);
  syncImages(*s);
  layout(*s);
}

void AstraPlayerChaptersViewManager::onUnmounted(IView* key) {
  ChaptersState* s = states_.find(key);
  if (!s || s->parked) return;
  s->parked = true;
  dropImages(*s);
  states_.park(key);
}

}  // namespace astrahome
