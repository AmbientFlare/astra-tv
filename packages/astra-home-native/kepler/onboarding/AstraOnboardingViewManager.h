#pragma once
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IJsObject.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/ILayout.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/ILayoutDelegate.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IPropsDelegate.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IPropsRegistry.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IPropsRegistryBuilder.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IViewManager.h>

#include <array>

#include "ChoicePanel.h"
namespace astrahome {
using namespace apmf::iface::com::amazon::kepler::uitoolkit::react;
// One onboarding page, from the `model` prop (src/screens/Onboarding/
// encode.ts lists the records). Focus counts over choices, fields and
// buttons in the order the records came.
struct OnboardingField {
  std::string label, value;
  bool masked{false};
};
struct OnboardingButton {
  std::string label;
  bool primary{true};
};
struct OnboardingSide {
  std::string kind;
  std::vector<std::string> f;  // the fields after the kind
};
enum class EntryKind { Choice, Field, Button };
struct OnboardingPageData {
  std::string title, subtitle, step;
  std::vector<onboarding::Choice> choices;
  std::vector<OnboardingField> fields;
  std::vector<OnboardingButton> buttons;
  std::vector<OnboardingSide> sides;
  std::vector<std::pair<EntryKind, std::size_t>> order;
  bool valid{false};
};
OnboardingPageData parseOnboardingModel(std::string const&);

// A page and everything it puts on screen. Two of these swap on a page
// change, so the old page can slide out while the new one slides in.
struct PageLayer {
  Ptr<IView> box;  // moves and fades as a whole
  player::DrawLayer draw;
  std::vector<std::unique_ptr<player::TextSlot>> text;
  OnboardingPageData data;
  std::string page;
  int focus{0};
  onboarding::ChoiceList list;
  // Laid out in dp; an empty Rect is "none".
  std::vector<Rect> entries;  // per focus index
  std::vector<Rect> fieldBoxes, buttonBoxes;
  Rect card{0, 0, 0, 0};  // the side card; none on a centred page
  Rect still{0, 0, 0, 0}, captionBox{0, 0, 0, 0}, preview{0, 0, 0, 0},
      qr{0, 0, 0, 0}, code{0, 0, 0, 0};
  bool captionBackground{false};
  int qrSize{0};
  std::string qrBits;
  Point statusIcon{0, 0};
  Color statusColor{0, 0, 0, 0};
  float progress{-1};
  bool hero{false};
};
struct OnboardingViewState {
  Ptr<IView> root;
  player::DrawLayer backdrop;
  std::array<std::unique_ptr<PageLayer>, 2> layers;
  int current{0};
  bool hasPage{false};
  std::string modelText, page;
  int focus{0}, direction{0};
  player::Palette palette;
  bool paletteLoaded{false};
  // The accent shapes are drawn in, easing toward the page's accent.
  Color accent{0, 0, 0, 0}, accentFrom{0, 0, 0, 0}, accentTo{0, 0, 0, 0};
  bool accentSet{false};
  player::PlayerAnim accentAnim;
  float pageT{1};
  player::PlayerAnim pageAnim;
  Rect focusFrom{0, 0, 0, 0}, focusTo{0, 0, 0, 0};
  float focusT{1};
  player::PlayerAnim focusAnim;
  player::LifecycleHook hook;
  Size size{0, 0};
};
struct AstraOnboardingViewManager
    : apmf::ApmfBase<AstraOnboardingViewManager, IViewManager, IPropsDelegate,
                     ILayoutDelegate> {
  AstraOnboardingViewManager(View<IViewModule>, View<IGraphicsModule>);
  Ptr<IView> makeView();
  Ptr<IPropsRegistry> registerProps(View<IPropsRegistryBuilder>);
  void updateProps(View<IView>, View<IJsObject>);
  void updateLayout(View<IView>, View<ILayout>);

 private:
  void layout(OnboardingViewState&, PageLayer&);
  void drawBackdrop(OnboardingViewState&, View<ICanvas>);
  void drawPage(OnboardingViewState&, PageLayer&, View<ICanvas>);
  void turnPage(OnboardingViewState&);
  void applyPageFrame(OnboardingViewState&, float t);
  void glideFocus(OnboardingViewState&, Rect from);
  void easeAccent(OnboardingViewState&);
  void redraw(OnboardingViewState&);
  Rect focusRect(OnboardingViewState const&) const;
  Color targetAccent(OnboardingViewState const&) const;
  Ptr<IViewModule> vm_;
  Ptr<IGraphicsModule> graphics_;
  player::Painter painter_;
  player::ViewStates<OnboardingViewState> states_;
};
}  // namespace astrahome
