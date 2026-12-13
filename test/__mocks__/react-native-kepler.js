// Off the device, @amazon-devices/react-native-kepler 4.x is an interface-only
// stub, so every export the app imports needs a stand-in here.
const React = require('react');
const {TextInput, View} = require('react-native');

const store = new Map();

module.exports = {
  AsyncStorage: {
    getItem: jest.fn(async key => (store.has(key) ? store.get(key) : null)),
    setItem: jest.fn(async (key, value) => {
      store.set(key, value);
    }),
    removeItem: jest.fn(async key => {
      store.delete(key);
    }),
    multiRemove: jest.fn(async keys => {
      keys.forEach(key => store.delete(key));
    }),
    getAllKeys: jest.fn(async () => [...store.keys()]),
    clear: jest.fn(async () => store.clear()),
  },
  TextInput,
  TVFocusGuideView: React.forwardRef((props, ref) =>
    React.createElement(View, {...props, ref}),
  ),
  useKeplerBackHandler: jest.fn(() => ({
    addEventListener: jest.fn(() => ({remove: jest.fn()})),
    exitApp: jest.fn(),
  })),
  useTVEventHandler: jest.fn(),
  usePreventHideSplashScreen: jest.fn(),
  useHideSplashScreenCallback: jest.fn(() => () => undefined),
};
