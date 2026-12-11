#pragma once

#include <chrono>
#include <cstdint>
#include <memory>
#include <unordered_map>

#include <apmf/apmf_base.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/graphics/IGraphicsModule.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IContext.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IContextDelegate.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IJsObject.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/ILayout.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/ILayoutDelegate.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IMountDelegate.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IPropsDelegate.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IPropsRegistry.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IPropsRegistryBuilder.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IViewManager.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IView.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IViewModule.h>
#include <apmf/ptr.h>

namespace astrahome {

using apmf::Ptr;
using apmf::View;
using namespace apmf::iface::com::amazon::kepler::uitoolkit::graphics;
using namespace apmf::iface::com::amazon::kepler::uitoolkit::react;
using namespace apmf::iface::com::amazon::kepler::uitoolkit::view;

// One box's pace, shared by its view's delegate and the props map.
struct KeyPaceState {
  int paceMs{0};
  std::chrono::steady_clock::time_point lastMoveAt{};
};

/**
 * <AstraKeyPace>: a plain box that lets UP and DOWN through at most once per
 * pace while focus is inside it. It sees each key before the views inside it
 * do, a scroll view among them, so a held key moves focus a row at a time at
 * a steady pace however fast the key repeats. It never takes focus itself.
 */
struct AstraKeyPaceViewManager
    : apmf::ApmfBase<AstraKeyPaceViewManager, IViewManager, IPropsDelegate,
                     ILayoutDelegate, IContextDelegate, IMountDelegate> {
  AstraKeyPaceViewManager(View<IViewModule> viewModule,
                          View<IGraphicsModule> graphicsModule);

  Ptr<IView> makeView();
  Ptr<IPropsRegistry> registerProps(View<IPropsRegistryBuilder> builder);
  void updateProps(View<IView> view, View<IJsObject> props);
  void updateLayout(View<IView> view, View<ILayout> layout);
  void updateContext(View<IContext> context);
  void mountChild(View<IView> parentView, View<IView> childView,
                  std::int32_t index);
  void unmountChild(View<IView> parentView, View<IView> childView,
                    std::int32_t index);

  void forget(IView* key);

 private:
  Ptr<IViewModule> viewModule_;
  // Each box's pace, found by its view for props.
  std::unordered_map<IView*, std::shared_ptr<KeyPaceState>> boxes_;
};

}  // namespace astrahome
