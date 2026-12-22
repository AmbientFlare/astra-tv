#pragma once

#include "PlayerDraw.h"

#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IContext.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IContextDelegate.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IJsObject.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/ILayout.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/ILayoutDelegate.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IPropsDelegate.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IPropsRegistry.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IPropsRegistryBuilder.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IViewManager.h>

namespace astrahome {

using namespace apmf::iface::com::amazon::kepler::uitoolkit::react;

// The prompt `model` prop, decoded. TS builds the string
// (src/screens/PlayerScreen/overlay/promptProps.ts):
//
//   kind US title US subtitle RS body1 US body2 ... RS button1 US button2 ...
//
// US is 0x1F and RS is 0x1E. Inside a field, backslash is `\\`, US is `\u`
// and RS is `\r`, so a field never holds a separator. An empty section has
// no entries. '' means no prompt.
struct PromptData {
  std::string kind;
  std::string title;
  std::string subtitle;
  std::vector<std::string> body;
  std::vector<std::string> buttons;
};

// Parses the prop; false for '' or anything without a known kind.
bool parsePrompt(std::string const& text, PromptData& out);

// Everything one <AstraPlayerPrompt> draws, keyed by its root view.
struct PromptState {
  static constexpr std::size_t kMaxBody = 3;
  static constexpr std::size_t kMaxButtons = 3;

  Ptr<IView> root;
  Ptr<IView> backdrop;
  Ptr<IView> card;
  Ptr<IView> track;
  Ptr<IView> drainFill;
  player::DrawLayer buttonLayer;
  player::TextSlot title;
  player::TextSlot subtitle;
  player::TextSlot body[kMaxBody];
  player::TextSlot label[kMaxButtons];

  // Props, as JS last sent them.
  std::string modelText;
  int focusIndex{-1};
  float progressMs{0};
  player::Palette palette;
  bool paletteLoaded{false};

  // What is drawn. `data` stays while the card fades out.
  PromptData data;
  bool active{false};  // a prompt is wanted (the model is not '')
  float fadeT{0};
  float drain{1};      // the Up next line, 1 full to 0 empty
  float drainMs{0};    // the duration the running drain was started with
  bool settled{false};  // the first props were applied without a fade

  // Where the buttons were laid out, in px relative to the buttonLayer.
  struct Slot {
    float x, y, w, h, r;
  };
  std::vector<Slot> slots;
  float trackW{0};

  player::PlayerAnim fadeAnim;
  player::PlayerAnim drainAnim;
  player::LifecycleHook hook;

  Size size{0, 0};
  bool parked{false};
};

// Native view manager for <AstraPlayerPrompt>; see
// src/AstraPlayerPromptSpec.ts.
struct AstraPlayerPromptViewManager
    : apmf::ApmfBase<AstraPlayerPromptViewManager, IViewManager,
                     IPropsDelegate, ILayoutDelegate, IContextDelegate> {
  AstraPlayerPromptViewManager(View<IViewModule> viewModule,
                               View<IGraphicsModule> graphicsModule);

  Ptr<IView> makeView();
  Ptr<IPropsRegistry> registerProps(View<IPropsRegistryBuilder> builder);
  void updateProps(View<IView> view, View<IJsObject> props);
  void updateLayout(View<IView> view, View<ILayout> layout);
  void updateContext(View<IContext> context);

 private:
  void layout(PromptState& s);
  void applyOpacity(PromptState& s);
  void fade(PromptState& s, bool on);
  // Drains the line from where it is to empty over `ms`.
  void startDrain(PromptState& s, float ms);
  void stopDrain(PromptState& s);
  void drawButtons(PromptState& s, View<ICanvas> canvas);
  void setDrain(PromptState& s, float fraction);
  void onMounted(IView* key);
  void onUnmounted(IView* key);

  Ptr<IViewModule> viewModule_;
  Ptr<IGraphicsModule> graphicsModule_;
  Ptr<IContext> context_;
  player::Painter painter_;
  player::ViewStates<PromptState> states_;
};

}  // namespace astrahome
