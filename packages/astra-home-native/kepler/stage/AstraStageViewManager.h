#pragma once

#include <array>
#include <cstdint>
#include <deque>
#include <memory>
#include <string>
#include <unordered_map>
#include <vector>

#include <apmf/apmf_base.h>
#include <apmf/iface/com/amazon/apmf/ISubscription.h>
#include <apmf/iface/com/amazon/apmf/Uuid.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/Color.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/ICanvas.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/IDrawableLayer.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/IGraphicsModule.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/IRunLoop.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/ITask.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/ITextLayout.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/Size.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IContext.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IContextDelegate.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IJsObject.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/ILayout.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/ILayoutDelegate.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IPropsDelegate.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IPropsRegistry.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IPropsRegistryBuilder.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IViewManager.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IAnimator.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IAnimatorListener.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IImageLoadListener.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IImageLoadRequest.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IImageView.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/ITextView.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IView.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IViewContext.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IViewLifecycleListener.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IViewModule.h>
#include <apmf/ptr.h>
#include <apmf/string.h>

namespace astrahome {

using apmf::Ptr;
using apmf::View;
using namespace apmf::iface::com::amazon::kepler::uitoolkit::graphics;
using namespace apmf::iface::com::amazon::kepler::uitoolkit::react;
using namespace apmf::iface::com::amazon::kepler::uitoolkit::view;
using ISubscription = apmf::iface::com::amazon::apmf::ISubscription;
using StageImage = apmf::iface::com::amazon::kepler::uitoolkit::view::IImage;

// What an image request or an animation belongs to.
enum class StageSlot { Backdrop, Logo, Notice, Fill };

struct StagePill {
  Ptr<IView> bg;
  Ptr<ITextView> text;
};

// Everything one <AstraStage> draws, keyed by its root view.
struct StageState {
  Ptr<IView> root;
  std::array<Ptr<IImageView>, 2> back;
  // Hero: the blurred, darkened copy behind a poster shown whole. `fillBox`
  // is opaque so it hides whatever is under it while it fades in.
  Ptr<IView> fillBox;
  Ptr<IImageView> fill;
  // The three art views in the order they are stacked, bottom first.
  std::array<IView*, 3> stack{};
  Ptr<IView> scrim;
  Ptr<IDrawableLayer> scrimLayer;
  Ptr<IImageView> logo;
  Ptr<ITextView> title;
  Ptr<ITextView> subtitle;
  Ptr<ITextView> meta;
  Ptr<ITextView> synopsis;
  Ptr<ITextView> facts;
  std::vector<Ptr<IView>> dots;
  Ptr<ITextView> strip;
  Ptr<ITextView> clock;
  std::vector<StagePill> pills;
  Ptr<IView> noticeBg;
  Ptr<IImageView> noticeImage;
  Ptr<ITextView> noticeTitle;
  Ptr<ITextView> noticeBody;

  // Props, as JS last sent them.
  bool hasItem{false};
  std::string titleText;
  std::string logoUrl;
  std::string subtitleText;
  std::string metaLine;
  std::string stripLine;
  std::string badges;
  std::string synopsisText;
  std::string backdropUrl;
  std::string prefetchUrls;
  std::string variant{"dynamic"};
  std::string accent{"#7B61FF"};
  std::string clockText;
  std::string noticeId;
  std::string noticeTitleText;
  std::string noticeBodyText;
  std::string noticeImageUrl;
  std::string artKind;
  std::string fillUrl;
  std::string factsLine;
  int pageCount{0};
  // Hero only: extra left room for the text block, in dp, so it clears the
  // menu floating over the art.
  float textInset{0};
  int pageIndex{0};

  // Backdrop crossfade: `front` is the layer on show, -1 for none.
  int front{-1};
  std::string frontUrl;
  std::string loadingUrl;
  float backT{1};
  // How each backdrop layer draws its image ("cover" or "posterOnBlur"),
  // and what the load in flight will be.
  std::array<std::string, 2> backKind;
  std::string loadingKind;
  std::string loadingFillUrl;
  // The fill goes with the poster on show; one that arrives before its
  // poster waits in `pendingFill`.
  std::string frontFillUrl;
  std::string fillShownUrl;
  std::string fillLoadingUrl;
  std::string pendingFillUrl;
  Ptr<StageImage> pendingFill;
  bool fillFades{false};
  float fillSigma{0};
  // Height of the notice band above the hero; 0 with no notice.
  float band{0};
  // Logo: the URL drawn, and its width over its height; 0 while not loaded.
  std::string logoShownUrl;
  float logoAspect{0};
  // Notice fade: 0 hidden, 1 shown. `noticeShown` is what it fades towards.
  float noticeT{0};
  bool noticeShown{false};
  std::string noticeLoadedUrl;

  Ptr<IImageLoadRequest> backRequest;
  Ptr<IImageLoadListener> backListener;
  Ptr<IImageLoadRequest> logoRequest;
  Ptr<IImageLoadListener> logoListener;
  Ptr<IImageLoadRequest> noticeRequest;
  Ptr<IImageLoadListener> noticeListener;
  Ptr<IImageLoadRequest> fillRequest;
  Ptr<IImageLoadListener> fillListener;
  std::vector<Ptr<IImageLoadRequest>> prefetches;
  Ptr<IImageLoadListener> prefetchListener;

  Ptr<ITask> debounceTask;
  apmf::iface::com::amazon::apmf::Uuid debounceId{};
  bool debouncePending{false};

  Ptr<IAnimator> backAnimator;
  Ptr<IAnimatorListener> backAnimatorListener;
  Ptr<ISubscription> backAnimatorSubscription;
  Ptr<IAnimator> noticeAnimator;
  Ptr<IAnimatorListener> noticeAnimatorListener;
  Ptr<ISubscription> noticeAnimatorSubscription;
  std::uint32_t backGen{0};
  std::uint32_t noticeGen{0};

  Ptr<IViewLifecycleListener> lifecycleListener;
  Ptr<ISubscription> lifecycleSubscription;

  Size size{0, 0};
  bool fullyDrawnSent{false};
  bool parked{false};
};

// Native view manager for <AstraStage>; see src/AstraStageSpec.ts.
struct AstraStageViewManager
    : apmf::ApmfBase<AstraStageViewManager, IViewManager, IPropsDelegate,
                     ILayoutDelegate, IContextDelegate> {
  AstraStageViewManager(View<IViewModule> viewModule,
                        View<IGraphicsModule> graphicsModule);

  Ptr<IView> makeView();
  Ptr<IPropsRegistry> registerProps(View<IPropsRegistryBuilder> builder);
  void updateProps(View<IView> view, View<IJsObject> props);
  void updateLayout(View<IView> view, View<ILayout> layout);
  void updateContext(View<IContext> context);

  // Called from the listeners and tasks this manager installs.
  void onImageLoaded(IView* key, StageSlot slot, std::string const& url,
                     View<StageImage> image);
  void onImageFailed(IView* key, StageSlot slot, std::string const& url);
  void onAnimFrame(IView* key, StageSlot slot, std::uint32_t gen, float t);
  void onAnimEnd(IView* key, StageSlot slot, std::uint32_t gen);
  void onDebounced(IView* key);
  void drawScrim(IView* key, View<ICanvas> canvas);
  void onMounted(IView* key);
  void onUnmounted(IView* key);

 private:
  StageState* find(IView* key);
  float scaleOf(StageState const& s) const;
  bool showsBackdrop(StageState const& s) const;
  bool isHero(StageState const& s) const;
  void layout(StageState& s);
  void layoutFull(StageState& s, float k);
  void layoutStrip(StageState& s, float k);
  void layoutCompact(StageState& s, float k);
  float layoutNotice(StageState& s, float k);
  void layoutHero(StageState& s, float k);
  void layoutDots(StageState& s, float k);
  float layoutPills(StageState& s, float k, float x, float centerY);
  void hideItemViews(StageState& s);
  void applyBack(StageState& s);
  void scheduleLoads(StageState& s);
  void loadBackdrop(StageState& s);
  void finishCrossfade(StageState& s);
  void loadLogo(StageState& s);
  void loadNoticeImage(StageState& s);
  void loadFill(StageState& s);
  void showFill(StageState& s, View<StageImage> image, std::string const& url);
  void clearFill(StageState& s);
  void restack(StageState& s, std::array<IView*, 3> order);
  void prefetch(StageState& s);
  void fadeNotice(StageState& s, bool show);
  void animate(StageState& s, StageSlot slot, float from, float to, int ms);
  void sendFullyDrawn(StageState& s);
  void cancelAll(StageState& s);
  void park(IView* key);
  void sweepParked();
  Ptr<ITextLayout> text(std::string const& label, float fontPx, Color color,
                        bool bold, int maxLines, float width,
                        float lineHeight = 0);

  Ptr<IViewModule> viewModule_;
  Ptr<IGraphicsModule> graphicsModule_;
  Ptr<IContext> context_;
  std::unordered_map<IView*, std::unique_ptr<StageState>> stages_;
  std::deque<IView*> parked_;
};

}  // namespace astrahome
