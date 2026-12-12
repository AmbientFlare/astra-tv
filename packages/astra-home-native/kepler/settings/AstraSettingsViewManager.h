#pragma once
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IContext.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IContextDelegate.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IJsObject.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/ILayout.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/ILayoutDelegate.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IPropsDelegate.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IPropsRegistry.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IPropsRegistryBuilder.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IViewManager.h>

#include "../player/PlayerDraw.h"
namespace astrahome {
using namespace apmf::iface::com::amazon::kepler::uitoolkit::react;
// Only rows in the viewport get native text slots. Other sections have
// one title and summary each, never a hidden tree of settings.
struct SectionLabel {
  std::string icon, title, summary;
};
struct RowPosition {
  size_t index;
  float y;
};
struct SettingsRow {
  std::string group, title, value, kind, tag, swatch;
  bool disabled{false};
};
struct SettingsData {
  std::string title, hint, server, address, connection, subtitle, color, size,
      style;
  std::vector<SectionLabel> sections;
  std::vector<SettingsRow> rows;
  bool valid{false};
};
SettingsData parseSettingsModel(std::string const&);
struct SettingsState {
  Ptr<IView> root;
  player::DrawLayer draw;
  std::vector<std::unique_ptr<player::TextSlot>> text;
  std::string modelText;
  SettingsData data;
  int section{0}, focusRow{-1};
  std::vector<RowPosition> visible;
  size_t first{0};
  player::LifecycleHook hook;
  Size size{0, 0};
  player::Palette palette;
  bool paletteLoaded{false};
};
struct AstraSettingsViewManager
    : apmf::ApmfBase<AstraSettingsViewManager, IViewManager, IPropsDelegate,
                     ILayoutDelegate, IContextDelegate> {
  AstraSettingsViewManager(View<IViewModule>, View<IGraphicsModule>);
  Ptr<IView> makeView();
  Ptr<IPropsRegistry> registerProps(View<IPropsRegistryBuilder>);
  void updateProps(View<IView>, View<IJsObject>);
  void updateLayout(View<IView>, View<ILayout>);
  void updateContext(View<IContext>);

 private:
  void layout(SettingsState&);
  void draw(SettingsState&, View<ICanvas>);
  Ptr<IViewModule> vm_;
  Ptr<IContext> context_;
  Ptr<IGraphicsModule> graphics_;
  player::Painter painter_;
  player::ViewStates<SettingsState> states_;
};
}  // namespace astrahome
