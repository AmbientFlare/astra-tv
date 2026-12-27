import {ShakaPlayer} from '../src/w3cmedia/shakaplayer/ShakaPlayer';

const mockPlayers: any[] = [];
let mockConfigure = jest.fn();
let mockLoad = async () => undefined;
jest.mock('@amazon-devices/react-native-w3cmedia/dist/headless', () => ({}));
jest.mock('../src/services/logging/trace', () => ({trace: jest.fn()}));
jest.mock('../src/w3cmedia/polyfills/DocumentPolyfill', () => ({
  __esModule: true,
  default: {install: jest.fn()},
}));
jest.mock('../src/w3cmedia/polyfills/ElementPolyfill', () => ({
  __esModule: true,
  default: {install: jest.fn()},
}));
jest.mock('../src/w3cmedia/polyfills/TextDecoderPolyfill', () => ({
  __esModule: true,
  default: {install: jest.fn()},
}));
jest.mock('../src/w3cmedia/polyfills/W3CMediaPolyfill', () => ({
  __esModule: true,
  default: {install: jest.fn()},
}));
jest.mock('../src/w3cmedia/polyfills/MiscPolyfill', () => ({
  __esModule: true,
  default: {install: jest.fn()},
}));
jest.mock('../src/w3cmedia/polyfills/DOMParserPolyfill', () => ({
  __esModule: true,
  default: {install: jest.fn()},
}));

jest.mock('../src/w3cmedia/shakaplayer/dist/shaka-player.compiled', () => ({
  __esModule: true,
  default: {
    polyfill: {installAll: jest.fn()},
    config: {AutoShowText: {ALWAYS: 1}},
    net: {
      NetworkingEngine: {
        unregisterScheme: jest.fn(),
        registerScheme: jest.fn(),
        PluginPriority: {APPLICATION: 1},
        RequestType: {MANIFEST: 0},
      },
      HttpFetchPlugin: {isSupported: () => true, parse: jest.fn()},
    },
    Player: jest.fn().mockImplementation(() => {
      const handlers = new Map<string, (event: any) => void>();
      const filters: any[] = [];
      const player = {
        filters,
        updateStartTime: jest.fn(),
        addEventListener: jest.fn((event, callback) => {
          handlers.set(event, callback);
        }),
        removeEventListener: jest.fn((event) => {
          handlers.delete(event);
        }),
        emit: (event: any) => handlers.get('error')?.(event),
        configure: mockConfigure,
        setTextTrackVisibility: jest.fn(),
        load: jest.fn(() => mockLoad()),
        unload: jest.fn(async () => undefined),
        detach: jest.fn(async () => undefined),
        destroy: jest.fn(async () => undefined),
        getNetworkingEngine: () => ({
          clearAllRequestFilters: jest.fn(),
          clearAllResponseFilters: jest.fn(),
          registerRequestFilter: jest.fn(),
          registerResponseFilter: (filter: any) => filters.push(filter),
        }),
      };
      mockPlayers.push(player);
      return player;
    }),
  },
}));

const settings = {
  secure: true,
  abrEnabled: false,
  abrMaxWidth: 3840,
  abrMaxHeight: 2160,
};
const content = {uri: 'https://server/video.m3u8', startTime: 0};
describe('actual Shaka wrapper error and cancellation channels', () => {
  beforeEach(() => {
    mockPlayers.length = 0;
    mockConfigure = jest.fn();
    mockLoad = async () => undefined;
  });
  it('removes the global append hook and partial player on configuration failure', async () => {
    const previous = Reflect.get(global, 'MediaSource');
    const original = jest.fn();
    class Source {}
    Object.assign(Source.prototype, {addSourceBuffer: original});
    Object.assign(global, {MediaSource: Source});
    const wrapper = new ShakaPlayer(null, settings);
    mockConfigure.mockImplementationOnce(() => {
      throw new Error('bad configuration');
    });
    try {
      await expect(wrapper.load(content, false)).rejects.toThrow(
        'bad configuration',
      );
      expect(Source.prototype).toHaveProperty('addSourceBuffer', original);
      expect(mockPlayers[0].removeEventListener).toHaveBeenCalledTimes(1);
      expect(mockPlayers[0].destroy).toHaveBeenCalledTimes(1);
      await wrapper.unload();
      expect(mockPlayers[0].destroy).toHaveBeenCalledTimes(1);
    } finally {
      Object.assign(global, {MediaSource: previous});
    }
  });
  it.each([false, true])(
    'resets the requested start only for a trimmed media playlist (decoder failure %s)',
    async (failDecode) => {
      const onTimelineReady = jest.fn();
      const wrapper = new ShakaPlayer(null, {
        ...settings,
        hlsResumePositionSeconds: 996,
        onTimelineReady,
      });
      const decoder = Reflect.get(global.window, 'TextDecoder');
      const {TextDecoder} = require('util');
      const Decoder = failDecode
        ? class {
            decode() {
              throw new Error('unavailable decoder');
            }
          }
        : TextDecoder;
      Object.assign(global.window, {TextDecoder: Decoder});
      try {
        mockLoad = async () => {
          const player = mockPlayers[0];
          const filter = player.filters[player.filters.length - 1];
          const manifest = (text: string) => {
            const response = {data: Uint8Array.from(Buffer.from(text)).buffer};
            filter(0, response);
            return Buffer.from(response.data).toString();
          };
          manifest('#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1000\nmain.m3u8');
          expect(player.updateStartTime).not.toHaveBeenCalled();
          const result = manifest(
            [
              '#EXTM3U',
              '#EXT-X-MEDIA-SEQUENCE:0',
              ...Array.from(
                {length: 180},
                (_, i) => '#EXTINF:6.0,\r\n' + i + '.ts?name=é',
              ),
              '#EXT-X-ENDLIST',
            ].join('\r\n'),
          );
          expect(result).toContain('#EXT-X-MEDIA-SEQUENCE:166');
          expect(result).toContain('\n166.ts?name=é');
          expect(result).not.toContain('\n0.ts');
          expect(player.updateStartTime).toHaveBeenCalledWith(0);
          expect(onTimelineReady).toHaveBeenCalledWith({
            requestedSeconds: 996,
            skippedSeconds: 996,
          });
        };
        await wrapper.load({...content, startTime: 996}, false);
      } finally {
        Object.assign(global.window, {TextDecoder: decoder});
        await wrapper.unload();
      }
    },
  );

  it('trims every later copy of the media playlist, without moving the timeline again', async () => {
    const onTimelineReady = jest.fn();
    const wrapper = new ShakaPlayer(null, {
      ...settings,
      hlsResumePositionSeconds: 996,
      onTimelineReady,
    });
    const decoder = Reflect.get(global.window, 'TextDecoder');
    Object.assign(global.window, {TextDecoder: require('util').TextDecoder});
    const fetchPlaylist = () => {
      const {filters} = mockPlayers[0];
      const text = [
        '#EXTM3U',
        '#EXT-X-MEDIA-SEQUENCE:0',
        ...Array.from({length: 180}, (_, i) => `#EXTINF:6.0,\n${i}.ts`),
        '#EXT-X-ENDLIST',
      ].join('\n');
      const response = {data: Uint8Array.from(Buffer.from(text)).buffer};
      filters[filters.length - 1](0, response);
      return Buffer.from(response.data).toString();
    };
    try {
      let duringLoad: string[] = [];
      mockLoad = async () => {
        duringLoad = [fetchPlaylist(), fetchPlaylist()];
      };
      await wrapper.load({...content, startTime: 996}, false);
      // Shaka drops and fetches the playlist again when it changes variant.
      for (const playlist of [...duringLoad, fetchPlaylist()]) {
        expect(playlist).toContain('#EXT-X-MEDIA-SEQUENCE:166');
        expect(playlist).not.toContain('\n0.ts');
      }
      expect(mockPlayers[0].updateStartTime).toHaveBeenCalledTimes(1);
      expect(onTimelineReady).toHaveBeenCalledTimes(1);
    } finally {
      Object.assign(global.window, {TextDecoder: decoder});
      await wrapper.unload();
    }
  });

  it('forwards only numeric error metadata after load and removes the listener on release', async () => {
    const onError = jest.fn();
    const wrapper = new ShakaPlayer(null, {...settings, onError});
    await wrapper.load(content, false);
    mockPlayers[0].emit({
      detail: {
        code: 1002,
        category: 1,
        severity: 2,
        data: ['https://server?api_key=secret'],
      },
    });
    expect(onError).toHaveBeenCalledWith({
      source: 'shaka',
      code: 1002,
      category: 1,
      severity: 2,
    });
    expect(JSON.stringify(onError.mock.calls)).not.toContain('secret');
    await wrapper.unload();
    expect(mockPlayers[0].removeEventListener).toHaveBeenCalledWith(
      'error',
      expect.any(Function),
    );
    mockPlayers[0].emit({detail: {code: 1002}});
    expect(onError).toHaveBeenCalledTimes(1);
  });
  it('rejects startup once and destroys a partial player after load failure', async () => {
    const onError = jest.fn();
    const failure = {code: 4001, category: 4, severity: 2};
    mockLoad = async () => {
      mockPlayers[0].emit({detail: failure});
      throw failure;
    };
    const wrapper = new ShakaPlayer(null, {...settings, onError});
    await expect(wrapper.load(content, false)).rejects.toBe(failure);
    expect(onError).not.toHaveBeenCalled();
    expect(mockPlayers[0].destroy).toHaveBeenCalledTimes(1);
    await wrapper.unload();
    expect(mockPlayers[0].destroy).toHaveBeenCalledTimes(1);
  });
  it('cancels before native/Shaka construction without creating an orphan player', async () => {
    const wrapper = new ShakaPlayer(null, settings);
    const load = wrapper.load(content, false);
    await Promise.all([
      expect(load).rejects.toThrow('cancelled'),
      wrapper.cancelLoad(),
    ]);
    await wrapper.unload();
    expect(mockPlayers).toHaveLength(0);
  });
  it('interrupts a pending load immediately rather than waiting behind it', async () => {
    let fail!: (error: Error) => void;
    mockLoad = () =>
      new Promise((_resolve, reject) => {
        fail = reject;
      });
    const wrapper = new ShakaPlayer(null, settings);
    const load = wrapper.load(content, false);
    for (let n = 0; n < 15; n++) await Promise.resolve();
    mockPlayers[0].unload.mockImplementation(async () => {
      fail(new Error('cancelled'));
    });
    await Promise.all([
      expect(load).rejects.toThrow('cancelled'),
      wrapper.cancelLoad(),
    ]);
    await wrapper.unload();
    expect(mockPlayers[0].unload).toHaveBeenCalledTimes(1);
    expect(mockPlayers[0].destroy).toHaveBeenCalledTimes(1);
  });

  const appendingBuffer = () => {
    const listeners = new Map<string, () => void>();
    return {
      updating: true,
      addEventListener: (event: string, fn: () => void) => {
        listeners.set(event, fn);
      },
      removeEventListener: (event: string) => {
        listeners.delete(event);
      },
      emit: (event: string) => listeners.get(event)?.(),
    };
  };
  const startNativeAppend = (wrapper: ShakaPlayer) => {
    const source = appendingBuffer();
    (wrapper as any).bufferOperations.track(source, () => undefined, true);
    return source;
  };
  const flush = async () => {
    for (let i = 0; i < 5; i += 1) {
      await Promise.resolve();
    }
  };

  it('does not unload Shaka while a native append is still in flight', async () => {
    const wrapper = new ShakaPlayer(null, settings);
    await wrapper.load(content, false);
    const source = startNativeAppend(wrapper);
    const cancelled = wrapper.cancelLoad();
    await flush();
    expect(mockPlayers[0].unload).not.toHaveBeenCalled();
    source.updating = false;
    source.emit('updateend');
    await cancelled;
    expect(mockPlayers[0].unload).toHaveBeenCalledTimes(1);
  });

  it('unloads anyway once a stalled append outlasts the cancel bound', async () => {
    jest.useFakeTimers();
    try {
      const wrapper = new ShakaPlayer(null, settings);
      await wrapper.load(content, false);
      startNativeAppend(wrapper);
      const cancelled = wrapper.cancelLoad();
      await flush();
      expect(mockPlayers[0].unload).not.toHaveBeenCalled();
      jest.advanceTimersByTime(3000);
      await cancelled;
      expect(mockPlayers[0].unload).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
    }
  });
});
