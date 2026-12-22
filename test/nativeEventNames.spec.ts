// Vega delivers a native view's `onFoo` event under the key `topFoo`. A key
// spelt any other way is never matched, so JS silently gets no event.
const mockRegister = jest.fn();
jest.mock(
  '@amazon-devices/react-native-kepler/Libraries/Utilities/registerGeneratedViewConfig',
  () => ({__esModule: true, default: mockRegister}),
  {virtual: true},
);

type Direct = Record<string, {registrationName: string}>;

const eventsOf = (spec: string): Direct => {
  mockRegister.mockClear();
  jest.isolateModules(() => {
    require(`../packages/astra-home-native/src/${spec}`);
  });
  expect(mockRegister).toHaveBeenCalledTimes(1);
  return mockRegister.mock.calls[0][1].directEventTypes;
};

describe('native view event names', () => {
  it.each([
    [
      'AstraRailSpec',
      ['onSelect', 'onExit', 'onExpandedChange', 'onFoldChange'],
    ],
    ['AstraStageSpec', ['onFullyDrawn']],
    ['AstraSplashSpec', ['onShown', 'onHidden']],
    [
      'AstraGuideGridSpec',
      ['onFocusProgram', 'onSelectProgram', 'onNeedRange', 'onExit'],
    ],
  ])('%s registers each event as top + its name', (spec, names) => {
    const expected: Direct = {};
    for (const name of names) {
      expected[`top${name.slice(2)}`] = {registrationName: name};
    }
    expect(eventsOf(spec)).toEqual(expected);
  });
});
