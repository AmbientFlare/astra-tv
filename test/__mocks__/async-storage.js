// The app stores everything through @amazon-devices/react-native-async-storage
// __async-storage. Tests predate it and set up their in-memory store as the
// AsyncStorage export of the react-native-kepler mock (often with their own
// jest.mock factory), so this hands that same object over: one store per test
// file, whichever of the two modules a test or the app imports.
module.exports = {
  __esModule: true,
  get default() {
    return require('@amazon-devices/react-native-kepler').AsyncStorage;
  },
};
