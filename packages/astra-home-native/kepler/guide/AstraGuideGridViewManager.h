#pragma once

#include <deque>
#include <memory>
#include <string>
#include <unordered_map>
#include <utility>
#include <vector>

#include <apmf/apmf_base.h>
#include <apmf/iface/com/amazon/apmf/ISubscription.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/ICanvas.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/IDrawableLayer.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/IGraphicsModule.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/ITextLayout.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/Size.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/ICommandDispatchDelegate.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IContext.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IContextDelegate.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IJsArray.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IJsObject.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/ILayout.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/ILayoutDelegate.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IPropsDelegate.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IPropsRegistry.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IPropsRegistryBuilder.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IViewManager.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IAccessibilityService.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IFocusChangeListener.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IFocusManager.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IImageLoadRequest.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IImageView.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IUIKeyEvent.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IView.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IViewLifecycleListener.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IViewModule.h>
#include <apmf/ptr.h>
#include <apmf/string_view.h>

namespace astrahome {

using apmf::Ptr;
using apmf::View;
using namespace apmf::iface::com::amazon::kepler::uitoolkit::graphics;
using namespace apmf::iface::com::amazon::kepler::uitoolkit::react;
using namespace apmf::iface::com::amazon::kepler::uitoolkit::view;
using ISubscription = apmf::iface::com::amazon::apmf::ISubscription;

struct GuideCellData {
  std::string id;
  std::string title;
  double start;
  double end;
  bool gap;
};

struct GuideChannelData {
  std::string id;
  std::string label;
  std::string logoUrl;
  std::vector<GuideCellData> cells;
};

struct GuideLogo {
  std::string url;
  Ptr<IImageView> view;
  Ptr<IImageLoadRequest> request;
};

struct GuideDemand {
  int startRow{-1};
  int endRow{-1};
  double startTime{0};
  double endTime{0};

  bool operator==(GuideDemand const& other) const {
    return startRow == other.startRow && endRow == other.endRow &&
           startTime == other.startTime && endTime == other.endTime;
  }
};

struct GuideState {
  Ptr<IView> root;
  Ptr<IView> canvasView;
  Ptr<IDrawableLayer> layer;
  Ptr<IFocusChangeListener> focusListener;
  Ptr<IViewLifecycleListener> lifecycleListener;
  Ptr<ISubscription> focusSubscription;
  Ptr<ISubscription> lifecycleSubscription;

  std::string channelsText;
  std::string cellsText;
  std::string labelsText;
  std::string initialChannelId;
  std::string accent{"#7B61FF"};
  std::vector<GuideChannelData> channels;
  std::vector<std::pair<double, std::string>> labels;
  std::unordered_map<std::string, GuideLogo> logos;
  std::unordered_map<std::string, Ptr<ITextLayout>> textCache;

  Size size{0, 0};
  double dpWidth{0};
  double minTime{0};
  double maxTime{0};
  double now{0};
  double viewStart{0};
  double anchor{0};
  int row{0};
  int top{0};
  bool focused{false};
  // Select was pressed while the grid had focus; it fires on release.
  bool selectArmed{false};
  bool parked{false};
  bool initialChannelFound{false};
  GuideDemand lastDemand;
};

/** One native focus target for the EPG, with a virtualized drawing surface. */
struct AstraGuideGridViewManager
    : apmf::ApmfBase<AstraGuideGridViewManager, IViewManager, IPropsDelegate,
                     ILayoutDelegate, IContextDelegate, ICommandDispatchDelegate> {
  AstraGuideGridViewManager(View<IViewModule> viewModule,
                            View<IGraphicsModule> graphicsModule);

  Ptr<IView> makeView();
  Ptr<IPropsRegistry> registerProps(View<IPropsRegistryBuilder> builder);
  void updateProps(View<IView> view, View<IJsObject> props);
  void updateLayout(View<IView> view, View<ILayout> layout);
  void updateContext(View<IContext> context);
  void dispatchCommand(View<IView> view, apmf::StringView command,
                       View<IJsArray> args);

  void draw(IView* key, View<ICanvas> canvas);
  bool onKey(IView* key, View<IUIKeyEvent> event);
  void onFocus(IView* key, bool focused);
  void onMount(IView* key);
  void onUnmount(IView* key);
  std::string label(IView* key);

 private:
  GuideState* find(IView* key);
  void parseRows(GuideState& state);
  void parseLabels(GuideState& state);
  void updateCursor(GuideState& state);
  void layoutLogos(GuideState& state);
  void removeLogo(GuideState& state, GuideLogo& logo);
  void moveTime(GuideState& state, int direction);
  void emitCell(GuideState& state, char const* event);
  void emitExit(GuideState& state, char const* direction);
  void requireRange(GuideState& state);
  Ptr<ITextLayout> text(GuideState& state, std::string const& label,
                        float width, float size, bool muted);

  Ptr<IViewModule> viewModule_;
  Ptr<IGraphicsModule> graphicsModule_;
  Ptr<IAccessibilityService> accessibility_;
  Ptr<IFocusManager> focusManager_;
  Ptr<IContext> context_;
  std::unordered_map<IView*, std::unique_ptr<GuideState>> states_;
  std::deque<IView*> parked_;
};

}  // namespace astrahome
