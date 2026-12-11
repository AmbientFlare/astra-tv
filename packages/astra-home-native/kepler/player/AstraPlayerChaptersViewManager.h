#pragma once

#include "PlayerDraw.h"

#include <array>

#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IContext.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IContextDelegate.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IJsObject.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/ILayout.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/ILayoutDelegate.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IPropsDelegate.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IPropsRegistry.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IPropsRegistryBuilder.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IViewManager.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IImageLoadListener.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IImageLoadRequest.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IImageView.h>

// Palette keys this view reads (see PlayerDraw.h for the prop format):
//   rowSurface        a card, focused or not
//   thumbPlaceholder  a card's picture area until its picture is in, and
//                     for good when it has none
//   cardOutline       the ring round the focused card (Home's card outline)
//   textPrimary       a card's chapter name
//   textSecondary     a card's start time
//
// Pictures prop (`pictures`, built by encodeChapterPictures in
// src/screens/PlayerScreen/overlay/chapterPictures.ts):
//
//   CP1                                   header, always first
//   U|<url>                               the server's chapter image
//   T|<sheet url>|x|y|w|h|sheetW|sheetH   a trickplay tile, in sheet px
//   -                                     no picture
//
// One record per chapter, in order, separated by a real newline. Fields are
// escaped as in the options model: '\\' a backslash, '\|' a bar, '\n' a line
// break.
//
// Memory: only the cards on screen, plus one each side while a slot is
// free, hold a picture. A server image is one load per card. A trickplay
// sheet is loaded once and shared by every card cut from it, and at most
// kMaxSheets sheets are held: the focused card's, then the nearest other
// card's on screen. A card on any other sheet keeps its placeholder.

namespace astrahome {

using namespace apmf::iface::com::amazon::kepler::uitoolkit::react;
using ChapterImage = apmf::iface::com::amazon::kepler::uitoolkit::view::IImage;

struct ChapterItem {
  std::string startLabel;
  std::string name;
};

// One card's picture source, from the `pictures` prop.
struct ChapterPicture {
  enum class Kind { None, Url, Tile };
  Kind kind{Kind::None};
  std::string url;  // the image, or the whole sheet for a tile
  float x{0}, y{0}, w{0}, h{0};  // the tile inside the sheet, in sheet px
  float sheetW{0}, sheetH{0};
};

// A decoded picture (a chapter image or a whole sheet), held while any card
// in range wants it and shared by every card that shows it.
struct HeldImage {
  std::string url;
  unsigned gen{0};  // which load this is (0 once dropped); a late answer for
                    // another load is ignored
  bool loading{false};
  Ptr<ChapterImage> image;  // set once it is in
  Ptr<IImageLoadRequest> request;
  Ptr<IImageLoadListener> listener;
};

// The picture view for one card slot. Card i uses slot i % kCards; the cards
// in range are consecutive and never more than kCards, so no two share one.
struct CardPicture {
  Ptr<IView> box;  // clips the picture to the card's picture area
  Ptr<IImageView> view;
  std::string shownUrl;  // the image set on `view`; empty when cleared
  unsigned shownGen{0};
};

// Everything one <AstraPlayerChapters> draws, keyed by its root view.
struct ChaptersState {
  static constexpr std::size_t kCards = 8;      // most cards laid out at once
  static constexpr std::size_t kMaxSheets = 2;  // trickplay sheets held

  Ptr<IView> root;
  player::DrawLayer layer;
  std::array<player::TextSlot, kCards> names;
  std::array<player::TextSlot, kCards> times;
  std::array<CardPicture, kCards> pictureSlots;

  std::vector<HeldImage> held;     // at most kCards images and kMaxSheets sheets
  std::vector<std::string> failed;  // not asked for again
  std::vector<std::string> wanted;  // what the debounce will load
  player::Timer loadTimer;

  // Props, as JS last sent them.
  std::string encoded;
  std::vector<ChapterItem> items;
  int focusIndex{-1};
  std::string picturesText;
  std::vector<ChapterPicture> pictures;
  bool released{false};
  player::Palette palette;
  bool paletteLoaded{false};

  player::LifecycleHook hook;
  Size size{0, 0};
  bool parked{false};
};

// Native view manager for <AstraPlayerChapters>; see
// src/AstraPlayerChaptersSpec.ts.
struct AstraPlayerChaptersViewManager
    : apmf::ApmfBase<AstraPlayerChaptersViewManager, IViewManager,
                     IPropsDelegate, ILayoutDelegate, IContextDelegate> {
  AstraPlayerChaptersViewManager(View<IViewModule> viewModule,
                                 View<IGraphicsModule> graphicsModule);

  Ptr<IView> makeView();
  Ptr<IPropsRegistry> registerProps(View<IPropsRegistryBuilder> builder);
  void updateProps(View<IView> view, View<IJsObject> props);
  void updateLayout(View<IView> view, View<ILayout> layout);
  void updateContext(View<IContext> context);

  // Called from the image listeners this manager installs. `gen` is the
  // load's number, so an answer for a load since dropped is ignored.
  void onImageLoaded(IView* key, std::string const& url, unsigned gen,
                     View<ChapterImage> image);
  void onImageFailed(IView* key, std::string const& url, unsigned gen);

 private:
  struct Geometry;
  struct Range;
  Geometry geometry(ChaptersState const& s) const;
  Range range(ChaptersState const& s, Geometry const& g) const;
  void layout(ChaptersState& s);
  void draw(ChaptersState& s, View<ICanvas> canvas);
  void layoutPictures(ChaptersState& s, Geometry const& g);
  void syncImages(ChaptersState& s);
  void startLoads(ChaptersState& s);
  void dropHeld(ChaptersState& s, HeldImage& held);
  void dropImages(ChaptersState& s);
  void onMounted(IView* key);
  void onUnmounted(IView* key);

  Ptr<IViewModule> viewModule_;
  Ptr<IGraphicsModule> graphicsModule_;
  Ptr<IContext> context_;
  player::Painter painter_;
  player::ViewStates<ChaptersState> states_;
  unsigned loadGen_{0};  // numbers every load this manager starts
};

}  // namespace astrahome
