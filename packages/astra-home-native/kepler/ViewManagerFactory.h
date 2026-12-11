#pragma once

#include <apmf/apmf_base.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IViewManagerFactory.h>
#include <apmf/ptr.h>
#include <apmf/string_view.h>

namespace astrahome {

using namespace apmf::iface::com::amazon::kepler::uitoolkit::react;

// Called by the UI toolkit once per native component name used from JS.
struct ViewManagerFactory
    : apmf::ApmfBase<ViewManagerFactory, IViewManagerFactory> {
  apmf::Ptr<IViewManager> makeViewManager(apmf::StringView name);
};

}  // namespace astrahome
