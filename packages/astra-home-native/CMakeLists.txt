cmake_minimum_required(VERSION 3.25)

project(AstraHomeNative VERSION 1.0 LANGUAGES CXX C)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)
set(CMAKE_EXPORT_COMPILE_COMMANDS ON)

set(LIB_NAME astrahomenative)
set(IDL_NAME ${LIB_NAME}-idl)

find_package(Apmf REQUIRED)
find_package(Kepler REQUIRED)
kepler_add_idl_import_library(
  ${IDL_NAME}
  PACKAGES
  com.amazon.kepler.uitoolkit.graphics
  com.amazon.kepler.uitoolkit.view
  com.amazon.kepler.uitoolkit.react
)

kepler_add_library(${LIB_NAME} SHARED
  kepler/ViewManagerFactory.cpp
  kepler/card/AstraCardArtViewManager.cpp
  kepler/guide/AstraGuideGridViewManager.cpp
  kepler/onboarding/AstraOnboardingViewManager.cpp
  kepler/onboarding/ChoicePanel.cpp
  kepler/pace/AstraKeyPaceViewManager.cpp
  kepler/press/AstraPressTargetViewManager.cpp
  kepler/rail/AstraRailViewManager.cpp
  kepler/player/AstraPlayerButtonsViewManager.cpp
  kepler/player/AstraPlayerChaptersViewManager.cpp
  kepler/player/AstraPlayerChromeViewManager.cpp
  kepler/player/AstraPlayerOptionsViewManager.cpp
  kepler/settings/AstraSettingsViewManager.cpp
  kepler/splash/AstraSplashViewManager.cpp
  kepler/player/AstraPlayerPromptViewManager.cpp
  kepler/player/AstraSeekBarViewManager.cpp
  kepler/player/PlayerDraw.cpp
  kepler/stage/AstraStageViewManager.cpp
)
# The UI toolkit finds a component by loading <component path>.so.
set_target_properties(${LIB_NAME} PROPERTIES
  PREFIX ""
  OUTPUT_NAME "com.astra.tv.homenative"
)
target_link_libraries(${LIB_NAME} PRIVATE ${IDL_NAME})

kepler_install_components(${LIB_NAME} IN_PROCESS "/com.astra.tv.homenative")
