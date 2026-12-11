// Native views for Home, drawn in C++ through the Vega UI toolkit.
module.exports = {
  dependency: {
    platforms: {
      kepler: {
        autolink: {
          AstraHomeNative: {
            uiComponentName: '/com.astra.tv.homenative',
            linkDynamic: true,
            provider: 'application',
            components: [
              'AstraCardArt',
              'AstraStage',
              'AstraPlayerChrome',
              'AstraSeekBar',
              'AstraPlayerOptions',
              'AstraRail',
              'AstraGuideGrid',
              'AstraPressTarget',
              'AstraKeyPace',
            ],
            turbomodules: [],
          },
        },
      },
    },
  },
};
