#include "ViewManagerFactory.h"

#include "card/AstraCardArtViewManager.h"
#include "guide/AstraGuideGridViewManager.h"
#include "onboarding/AstraOnboardingViewManager.h"
#include "pace/AstraKeyPaceViewManager.h"
#include "player/AstraPlayerButtonsViewManager.h"
#include "player/AstraPlayerChaptersViewManager.h"
#include "player/AstraPlayerChromeViewManager.h"
#include "player/AstraPlayerOptionsViewManager.h"
#include "player/AstraPlayerPromptViewManager.h"
#include "player/AstraSeekBarViewManager.h"
#include "press/AstraPressTargetViewManager.h"
#include "rail/AstraRailViewManager.h"
#include "stage/AstraStageViewManager.h"
#include "settings/AstraSettingsViewManager.h"
#include "splash/AstraSplashViewManager.h"

#include <apmf/component.h>
#include <apmf/iface/com/amazon/apmf/InvalidArgumentError.h>
#include <apmf/process.h>

namespace astrahome {

apmf::Ptr<IViewManager> ViewManagerFactory::makeViewManager(
    apmf::StringView name) {
  auto const viewModule =
      apmf::GetProcessObject()
          ->getComponent("/com.amazon.kepler.uitoolkit.view")
          .TryQueryInterface<IViewModule>();
  auto const graphicsModule =
      apmf::GetProcessObject()
          ->getComponent("/com.amazon.kepler.uitoolkit.graphics")
          .TryQueryInterface<IGraphicsModule>();

  if (name == "AstraCardArt") {
    return apmf::Ptr<AstraCardArtViewManager>::Make(viewModule,
                                                    graphicsModule);
  }
  if (name == "AstraRail") {
    return apmf::Ptr<AstraRailViewManager>::Make(viewModule, graphicsModule);
  }
  if (name == "AstraStage") {
    return apmf::Ptr<AstraStageViewManager>::Make(viewModule, graphicsModule);
  }
  if (name == "AstraGuideGrid") {
    return apmf::Ptr<AstraGuideGridViewManager>::Make(viewModule, graphicsModule);
  }
  if (name == "AstraPressTarget") {
    return apmf::Ptr<AstraPressTargetViewManager>::Make(viewModule,
                                                        graphicsModule);
  }
  if (name == "AstraKeyPace") {
    return apmf::Ptr<AstraKeyPaceViewManager>::Make(viewModule,
                                                    graphicsModule);
  }
  if (name == "AstraPlayerChrome") {
    return apmf::Ptr<AstraPlayerChromeViewManager>::Make(viewModule,
                                                         graphicsModule);
  }
  if (name == "AstraPlayerButtons") {
    return apmf::Ptr<AstraPlayerButtonsViewManager>::Make(viewModule,
                                                          graphicsModule);
  }
  if (name == "AstraPlayerChapters") {
    return apmf::Ptr<AstraPlayerChaptersViewManager>::Make(viewModule,
                                                           graphicsModule);
  }
  if (name == "AstraSeekBar") {
    return apmf::Ptr<AstraSeekBarViewManager>::Make(viewModule,
                                                    graphicsModule);
  }
  if (name == "AstraPlayerOptions") {
    return apmf::Ptr<AstraPlayerOptionsViewManager>::Make(viewModule,
                                                          graphicsModule);
  }
  if (name == "AstraSettings") {
    return apmf::Ptr<AstraSettingsViewManager>::Make(viewModule, graphicsModule);
  }
  if (name == "AstraPlayerPrompt") {
    return apmf::Ptr<AstraPlayerPromptViewManager>::Make(viewModule,
                                                         graphicsModule);
  }
  if (name == "AstraSplash") {
    return apmf::Ptr<AstraSplashViewManager>::Make(viewModule, graphicsModule);
  }
  if (name == "AstraOnboarding") {
    return apmf::Ptr<AstraOnboardingViewManager>::Make(viewModule,
                                                       graphicsModule);
  }
  throw apmf::InvalidArgumentError("Unknown Astra native component");
}

}  // namespace astrahome

APMF_COMPONENT("/com.astra.tv.homenative", astrahome::ViewManagerFactory);
