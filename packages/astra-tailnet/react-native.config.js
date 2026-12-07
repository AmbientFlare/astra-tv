module.exports = {
  dependency: {
    platforms: {
      kepler: {
        autolink: {
          AstraTailnet: {
            libraryName: 'libAstraTailnet.so',
            linkDynamic: true,
            provider: 'application',
            components: [],
            turbomodules: ['AstraTailnet'],
          },
        },
      },
    },
  },
};
