// @ts-nocheck
/*
 * Copyright 2022 - 2025 Amazon.com, Inc. or its affiliates. All rights reserved.
 *
 * AMAZON PROPRIETARY/CONFIDENTIAL
 *
 * You may not use this file except in compliance with the terms and
 * conditions set forth in the accompanying LICENSE.TXT file.
 *
 * THESE MATERIALS ARE PROVIDED ON AN "AS IS" BASIS. AMAZON SPECIFICALLY
 * DISCLAIMS, WITH RESPECT TO THESE MATERIALS, ALL WARRANTIES, EXPRESS,
 * IMPLIED, OR STATUTORY, INCLUDING THE IMPLIED WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE, AND NON-INFRINGEMENT.
 */

// @ts-nocheck
import {HTMLMediaElement} from '@amazon-devices/react-native-w3cmedia/dist/headless';
import {Platform} from 'react-native';
import {PlayerInterface} from '../PlayerInterface';
import shaka from './dist/shaka-player.compiled';

// import polyfills
import Document from '../polyfills/DocumentPolyfill';
import DOMParserPolyfill from '../polyfills/DOMParserPolyfill';
import Element from '../polyfills/ElementPolyfill';
import MiscPolyfill from '../polyfills/MiscPolyfill';
import TextDecoderPolyfill from '../polyfills/TextDecoderPolyfill';
import W3CMediaPolyfill from '../polyfills/W3CMediaPolyfill';
import {BufferOperationTracker} from '../bufferOperationTracker';
import {
  describeUnprobedVariants,
  UNPROBED_SOURCE_MAX_BANDWIDTH,
} from '../hlsUnprobedVariant';
import {
  byteOffsetOfLine,
  trimHlsMediaPlaylistForResume,
} from '../hlsResumePlaylist';
import {trace} from '../../services/logging/trace';
import {shakaFailure} from '../../services/playbackHealth';

// install polyfills
Document.install();
Element.install();
TextDecoderPolyfill.install();
W3CMediaPolyfill.install();
MiscPolyfill.install();
DOMParserPolyfill.install();

const playerName: string = 'shaka';
const playerVersion: string = '4.8.5';
/** Longest a cancel waits for in-flight native appends before unloading. */
const CANCEL_APPEND_SETTLE_MS = 3000;

export interface ShakaPlayerSettings {
  secure: boolean;
  abrEnabled: boolean;
  abrMaxWidth?: number;
  abrMaxHeight?: number;
  preferredVideoHdrLevel?: 'AUTO' | 'PQ' | 'HLG';
  hlsSequenceMode?: boolean;
  hlsIgnoreManifestTimestampsInSegmentsMode?: boolean;
  hlsResumePositionSeconds?: number;
  /**
   * Attributes to add to master-playlist variants that name no codecs. Video
   * only: see hlsUnprobedVariant for why Jellyfin leaves them off.
   */
  hlsUnprobedAttributes?: Readonly<Record<string, string>>;
  /**
   * Bitrate-aware buffer goals, in seconds. Supplied by the caller so the
   * media buffer targets a fixed byte budget instead of a fixed duration --
   * see services/playbackHealth/bufferBudget.
   */
  bufferingGoalSeconds?: number;
  rebufferingGoalSeconds?: number;
  bufferBehindSeconds?: number;
  onError?: (error: {
    code?: number;
    category?: number;
    severity?: number;
    httpStatus?: number;
    requestType?: number;
    source: 'shaka' | 'mse';
  }) => void;
  onTimelineReady?: (start: {
    requestedSeconds: number;
    skippedSeconds: number;
  }) => void;
}

export class ShakaPlayer implements PlayerInterface {
  player: shaka.Player;
  private setting_: ShakaPlayerSettings;
  private mediaElement: HTMLMediaElement | null;
  private bufferOperations: BufferOperationTracker;
  private appendHooksCleanup: (() => void) | null = null;
  private lifecycleQueue: Promise<void> = Promise.resolve();
  private shakaErrorListener: ((event: any) => void) | null = null;
  private loadSettled = false;
  private loadCancelled = false;
  private cancellationPromise: Promise<void> | null = null;

  static readonly enableNativeParsing = false;
  static readonly enableNativeXmlParsing = false;

  constructor(
    mediaElement: HTMLMediaElement | null,
    setting: ShakaPlayerSettings,
  ) {
    this.mediaElement = mediaElement;
    this.setting_ = setting;
    this.bufferOperations = new BufferOperationTracker((error: any) => {
      this.setting_.onError?.({
        code: typeof error?.code === 'number' ? error.code : undefined,
        category:
          typeof error?.category === 'number' ? error.category : undefined,
        severity:
          typeof error?.severity === 'number' ? error.severity : undefined,
        source: 'mse',
      });
    });
  }

  private enqueueLifecycle<T>(operation: () => Promise<T>): Promise<T> {
    const next = this.lifecycleQueue.then(operation, operation);
    this.lifecycleQueue = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  }

  /** Wait for SourceBuffer work already handed to the native pipeline. */
  async waitForAppendComplete(): Promise<void> {
    await this.bufferOperations.waitForComplete();
  }

  private wrapSourceBuffer(sourceBuffer: any): void {
    if (!sourceBuffer || sourceBuffer.__astraAppendGate) {
      return;
    }

    sourceBuffer.__astraAppendGate = true;
    const originalAppendBuffer = sourceBuffer.appendBuffer?.bind(sourceBuffer);
    const originalRemove = sourceBuffer.remove?.bind(sourceBuffer);
    const originalAbort = sourceBuffer.abort?.bind(sourceBuffer);

    if (originalAppendBuffer) {
      sourceBuffer.appendBuffer = (data: ArrayBuffer | ArrayBufferView) => {
        this.bufferOperations.track(
          sourceBuffer,
          () => originalAppendBuffer(data),
          true,
        );
      };
    }

    if (originalRemove) {
      sourceBuffer.remove = (start: number, end: number) => {
        this.bufferOperations.track(
          sourceBuffer,
          () => originalRemove(start, end),
          false,
        );
      };
    }

    if (originalAbort) {
      sourceBuffer.abort = () => {
        this.bufferOperations.track(sourceBuffer, () => originalAbort(), false);
      };
    }
  }

  private installAppendHooks(): void {
    const constructors = [
      global.MediaSource,
      global.window?.MediaSource,
      global.ManagedMediaSource,
      global.window?.ManagedMediaSource,
    ].filter(Boolean);
    const restorers: Array<() => void> = [];

    Array.from(new Set(constructors)).forEach((MediaSourceConstructor: any) => {
      const prototype = MediaSourceConstructor.prototype;
      const addSourceBuffer =
        prototype?.__astraOriginalAddSourceBuffer ?? prototype?.addSourceBuffer;
      if (typeof addSourceBuffer !== 'function') {
        return;
      }

      prototype.__astraOriginalAddSourceBuffer = addSourceBuffer;

      const player = this;
      const wrappedAddSourceBuffer = function (...args: any[]) {
        const sourceBuffer = addSourceBuffer.apply(this, args);
        player.wrapSourceBuffer(sourceBuffer);
        return sourceBuffer;
      };
      prototype.addSourceBuffer = wrappedAddSourceBuffer;
      restorers.push(() => {
        if (prototype.addSourceBuffer === wrappedAddSourceBuffer) {
          prototype.addSourceBuffer = addSourceBuffer;
          delete prototype.__astraOriginalAddSourceBuffer;
        }
      });
    });

    this.appendHooksCleanup = () => {
      restorers.forEach((restore) => restore());
      this.appendHooksCleanup = null;
    };
  }

  // Custom callbacks {{{
  // This whole section is a port from shakaplayer demo app
  /**
   * A prefix retrieved in a manifest response filter and used in a subsequent
   * license request filter.  Necessary for VDMS content.
   *
   * @type {string}
   */
  private lastUplynkPrefix: string = '';

  /**
   * A response filter for VDMS Uplynk manifest responses.
   * This allows us to get the license prefix that is necessary
   * to later generate a proper license response.
   *
   * @param {shaka.net.NetworkingEngine.RequestType} type
   * @param {shaka.extern.Response} response
   */
  uplynkResponseFilter(
    type: shaka.net.NetworkingEngine.RequestType,
    response: shaka.extern.Response,
  ): void {
    console.log(`sample:shaka: in the response filter type = ${type}`);
    if (type === shaka.net.NetworkingEngine.RequestType.MANIFEST) {
      console.log('sample:shaka: in the response filter MANIFEST');
      // Parse a custom header that contains a value needed to build a proper
      // license server URL.
      if (response.headers['x-uplynk-prefix']) {
        this.lastUplynkPrefix = response.headers['x-uplynk-prefix'];
        console.log(
          `sample:shaka: in the response filter update Prefix to ${this.lastUplynkPrefix}`,
        );
      } else {
        this.lastUplynkPrefix = '';
      }
    }
  }

  /**
   * A license request filter for VDMS Uplynk license requests.
   *
   * @param {shaka.net.NetworkingEngine.RequestType} type
   * @param {shaka.extern.Request} request
   */
  uplynkRequestFilter(
    type: shaka.net.NetworkingEngine.RequestType,
    request: shaka.extern.Request,
  ): void {
    console.log(`sample:shaka: in the request filter type = ${type}`);
    if (type === shaka.net.NetworkingEngine.RequestType.LICENSE) {
      console.log('sample:shaka: in the request filter LICENSE');
      // Modify the license request URL based on our cookie.
      if (request.uris[0].includes('wv') && this.lastUplynkPrefix) {
        console.log('sample:shaka: in the request filter LICENSE WV');
        request.uris[0] = this.lastUplynkPrefix.concat('/wv');
      } else if (request.uris[0].includes('ck') && this.lastUplynkPrefix) {
        request.uris[0] = this.lastUplynkPrefix.concat('/ck');
      } else if (request.uris[0].includes('pr') && this.lastUplynkPrefix) {
        console.log('sample:shaka: in the request filter LICENSE PR');
        request.uris[0] = this.lastUplynkPrefix.concat('/pr');
      }
    }
    console.log('sample:shaka: in the request filter END');
  }

  /**
   * @param {!Map.<string, string>} headers
   * @param {shaka.net.NetworkingEngine.RequestType} requestType
   * @param {shaka.extern.Request} request
   * @private
   */
  addLicenseRequestHeaders_(
    headers: Map<string, string>,
    requestType: shaka.net.NetworkingEngine.RequestType,
    request: shaka.extern.Request,
  ) {
    if (requestType !== shaka.net.NetworkingEngine.RequestType.LICENSE) {
      return;
    }

    // Add these to the existing headers.  Do not clobber them!
    // For PlayReady, there will already be headers in the request.
    headers.forEach((value, key) => {
      request.headers[key] = value;
    });
  }

  /**
   * @param {!Map.<string, string>} headers
   * @param {shaka.net.NetworkingEngine.RequestType} requestType
   * @param {shaka.extern.Request} request
   * @private
   */
  addManifestRequestHeaders_(
    headers: Map<string, string>,
    requestType: shaka.net.NetworkingEngine.RequestType,
    request: shaka.extern.Request,
  ) {
    if (
      requestType === shaka.net.NetworkingEngine.RequestType.MANIFEST ||
      requestType === shaka.net.NetworkingEngine.RequestType.SEGMENT
    ) {
      // Add these to the existing headers.  Do not clobber them!
      headers.forEach((value, key) => {
        request.headers[key] = value;
      });
    }
  }

  async nativeParsePlaylist(
    manifest: ArrayBuffer,
    absoluteuri: string,
  ): Promise<Array<shaka.hls.Playlist>> {
    console.log('shaka: nativeParsePlaylist+');
    const playlist = await global.parseHlsManifest(
      playerName,
      playerVersion,
      absoluteuri,
      manifest,
      shaka,
    );
    console.log('shaka: nativeParsePlaylist-');
    return playlist;
  }

  nativeParseFromString(
    manifest: ArrayBuffer,
    expectedRoot: string,
  ): Array<shaka.hls.Playlist> {
    console.log('shaka: nativeParseFromString+');
    console.log('shaka: nativeParseFromString: expectedRoot ', expectedRoot);
    const playlist = global.nativeParseFromString(manifest, expectedRoot);
    console.log('shaka: nativeParseFromString-');
    return playlist;
  }
  // End custom callbacks }}}

  async load(content: any, _autoplay: boolean): Promise<void> {
    this.loadCancelled = false;
    return this.enqueueLifecycle(() => this.loadInternal(content, _autoplay));
  }

  private async loadInternal(content: any, _autoplay: boolean): Promise<void> {
    await this.waitForAppendComplete();
    if (this.loadCancelled) {
      throw Object.assign(new Error('Playback load cancelled'), {
        name: 'PlaybackCancelledError',
      });
    }
    // Configuration and network filter setup can throw before player.load.
    // Keep the global MediaSource hook inside the same ownership boundary.
    try {
      this.configurePlayer(content);
      await this.internalLoad(content);
      await this.waitForAppendComplete();
    } catch (error) {
      const player = this.player;
      this.player = null;
      if (player && this.shakaErrorListener) {
        player.removeEventListener?.('error', this.shakaErrorListener);
        this.shakaErrorListener = null;
      }
      this.appendHooksCleanup?.();
      if (player) {
        try {
          await player.destroy?.();
        } catch (destroyError) {
          console.warn(
            '[Astra] Failed to destroy Shaka after load failure:',
            destroyError,
          );
        }
      }
      throw error;
    }
    console.log('shakaplayer: load() OUT');
  }

  private configurePlayer(content: any): void {
    this.installAppendHooks();

    // Native HLS parsing setup
    if (ShakaPlayer.enableNativeParsing) {
      if (
        global.registerNativePlayerUtils &&
        shaka.hls.HlsParser.setNativeFunctions
      ) {
        console.log('shakaplayer: registerNativePlayerUtils found');
        if (!global.isNativeHlsParserSupported) {
          const ret = global.registerNativePlayerUtils();
          console.log('shaka: native functions registered: ' + ret);
        }
        if (
          global.isNativeHlsParserSupported &&
          global.parseHlsManifest &&
          global.nativeShakaHlsCreateSegments
        ) {
          const nativeHlsParserSupported = global.isNativeHlsParserSupported(
            playerName,
            playerVersion,
          );
          if (nativeHlsParserSupported) {
            console.log('shaka: setting native functions');
            shaka.hls.HlsParser.setNativeFunctions(this.nativeParsePlaylist);
          } else {
            console.log(
              'shaka: nativeHlsParser not supported for player version',
            );
          }
        } else {
          console.log(
            'shaka: native func not set even after register, skipping it',
          );
        }
      } else {
        console.log(
          `shakaplayer: native offload not enabled!registerNativePlayerUtils: ${!!global.registerNativePlayerUtils},setNativeFunctions: ${!!shaka
            .hls.HlsParser.setNativeFunctions}`,
        );
      }
    } else {
      console.log('shaka: native playlist parsing is disabled');
    }

    // Native XML parsing setup for DASH content
    if (ShakaPlayer.enableNativeXmlParsing) {
      if (
        global.registerNativePlayerUtils &&
        shaka.util.XmlUtils.setNativeFunctions
      ) {
        if (!global.isNativeXmlParserSupported) {
          console.log('shaka: isNativeXmlParserSupported not registered.');
        }
        if (global.isNativeXmlParserSupported && global.nativeParseFromString) {
          const isNativeXmlParserSupported = global.isNativeXmlParserSupported(
            playerName,
            playerVersion,
          );
          if (isNativeXmlParserSupported) {
            console.log('shaka: setting DASH native functions');
            shaka.util.XmlUtils.setNativeFunctions(this.nativeParseFromString);
          } else {
            console.log(
              'shaka: nativeXMLParser not supported for player version',
            );
          }
        } else {
          console.log(
            'shaka: native func not set even after register, skipping it',
          );
        }
      } else {
        console.log(
          `shakaplayer: DASH native offload not enabled!registerNativePlayerUtils: ${!!global.registerNativePlayerUtils},DASH::setNativeFunctions: ${!!shaka
            .util.XmlUtils.setNativeFunctions}`,
        );
      }
    } else {
      console.log('shaka: native Xml playlist parsing is disabled');
    }

    shaka.polyfill.installAll();
    console.log('shakaplayer: unregistering scheme http and https');
    shaka.net.NetworkingEngine.unregisterScheme('http');
    shaka.net.NetworkingEngine.unregisterScheme('https');

    console.log('shakaplayer: registering scheme http and https');
    const httpFetchPluginSupported = shaka.net.HttpFetchPlugin.isSupported();
    console.log(`httpfetchplugin supported? ${httpFetchPluginSupported}`);

    shaka.net.NetworkingEngine.registerScheme(
      'http',
      shaka.net.HttpFetchPlugin.parse,
      shaka.net.NetworkingEngine.PluginPriority.APPLICATION,
      true,
    );

    shaka.net.NetworkingEngine.registerScheme(
      'https',
      shaka.net.HttpFetchPlugin.parse,
      shaka.net.NetworkingEngine.PluginPriority.APPLICATION,
      true,
    );

    console.log('shakaplayer: creating');
    this.player = new shaka.Player(this.mediaElement);
    this.loadSettled = false;
    this.shakaErrorListener = (event: any) => {
      if (!this.loadSettled) return;
      const detail = event?.detail ?? event;
      this.setting_.onError?.(shakaFailure(detail));
    };
    this.player.addEventListener?.('error', this.shakaErrorListener);
    console.log('shakaplayer: loading');

    // Registering the Custom filters for uplynk test streams.
    const netEngine = this.player.getNetworkingEngine();
    netEngine.clearAllRequestFilters();
    netEngine.clearAllResponseFilters();
    netEngine.registerRequestFilter(this.uplynkRequestFilter);
    netEngine.registerResponseFilter(this.uplynkResponseFilter);

    const unprobedAttributes = this.setting_.hlsUnprobedAttributes;
    if (unprobedAttributes) {
      netEngine.registerResponseFilter((type, response) => {
        if (
          type !== shaka.net.NetworkingEngine.RequestType.MANIFEST ||
          !response?.data
        ) {
          return;
        }

        try {
          const playlist = describeUnprobedVariants(
            new global.window.TextDecoder('utf-8').decode(response.data),
            unprobedAttributes,
            UNPROBED_SOURCE_MAX_BANDWIDTH,
          );
          if (!playlist) {
            return;
          }
          // A master playlist is a few hundred ASCII bytes.
          const bytes = new Uint8Array(playlist.length);
          for (let index = 0; index < playlist.length; index += 1) {
            bytes[index] = playlist.charCodeAt(index);
          }
          response.data = bytes.buffer;
          trace('manifest.unprobed', 'described the variant');
        } catch (error) {
          console.warn(
            '[Astra] Could not describe an unprobed variant:',
            error,
          );
        }
      });
    }

    if (
      this.setting_.hlsResumePositionSeconds &&
      this.setting_.hlsResumePositionSeconds > 0
    ) {
      const loadingPlayer = this.player;
      let resumePlaylistTrimmed = false;
      netEngine.registerResponseFilter((type, response) => {
        if (
          resumePlaylistTrimmed ||
          this.player !== loadingPlayer ||
          this.loadSettled ||
          type !== shaka.net.NetworkingEngine.RequestType.MANIFEST ||
          !response?.data
        ) {
          return;
        }

        try {
          const decodeStart = Date.now();
          const body = new global.window.TextDecoder('utf-8').decode(
            response.data,
          );
          const decodeMs = Date.now() - decodeStart;
          trace(
            'manifest.decode',
            `bytes=${response.data.byteLength} ms=${decodeMs}`,
          );

          const trimStart = Date.now();
          const trimmed = trimHlsMediaPlaylistForResume(
            body,
            this.setting_.hlsResumePositionSeconds!,
          );
          trace(
            'manifest.trim',
            `applied=${trimmed ? 'yes' : 'no'} skippedSegments=${
              trimmed?.skippedSegments ?? 0
            } ms=${Date.now() - trimStart}`,
          );
          if (!trimmed) {
            return;
          }

          const encodeStart = Date.now();
          // The trim only rewrites a short header and drops a prefix of
          // segments: the rest is a verbatim suffix of what Jellyfin already
          // sent. Rebuilding all of it character by character cost 1,323 ms on
          // device for a 1.33 M-character playlist (and 5,008 ms before that,
          // when it also allocated two 1.3 M-element JS arrays). Copying the
          // untouched suffix with Uint8Array.set is a native memcpy instead.
          const sourceBytes = new Uint8Array(response.data);
          const cutOffset = trimmed.suffixCopyable
            ? byteOffsetOfLine(sourceBytes, trimmed.firstKeptLineIndex)
            : -1;

          let encoded: ArrayBuffer;
          let encodeMode: string;
          if (cutOffset >= 0) {
            const headerText = trimmed.header;
            const headerBytes = new Uint8Array(headerText.length);
            for (let index = 0; index < headerText.length; index += 1) {
              headerBytes[index] = headerText.charCodeAt(index);
            }
            const suffix = sourceBytes.subarray(cutOffset);
            const out = new Uint8Array(headerBytes.length + suffix.length);
            out.set(headerBytes, 0);
            out.set(suffix, headerBytes.length);
            encoded = out.buffer;
            encodeMode = 'copy';
          } else {
            // CRLF sources are normalised by the trim, so their bytes no
            // longer match the original and the suffix cannot be copied.
            const playlistText = trimmed.playlist;
            const playlistBytes = new Uint8Array(playlistText.length);
            for (let index = 0; index < playlistText.length; index += 1) {
              playlistBytes[index] = playlistText.charCodeAt(index);
            }
            encoded = playlistBytes.buffer;
            encodeMode = 'rebuild';
          }
          // The bundled Shaka player reads its start time after manifest
          // filtering. A trimmed playlist is relative to its first segment.
          loadingPlayer.updateStartTime(0);
          response.data = encoded;
          resumePlaylistTrimmed = true;
          this.setting_.onTimelineReady?.({
            requestedSeconds: this.setting_.hlsResumePositionSeconds!,
            skippedSeconds: trimmed.skippedDurationSeconds,
          });
          trace(
            'manifest.encode',
            `mode=${encodeMode} chars=${trimmed.playlist.length} ms=${
              Date.now() - encodeStart
            }`,
          );
          console.info('[Astra] Trimmed Jellyfin HLS resume playlist:', {
            skippedDurationSeconds: trimmed.skippedDurationSeconds,
            skippedSegments: trimmed.skippedSegments,
          });
        } catch (error) {
          console.warn('[Astra] Unable to trim HLS resume playlist:', error);
        }
      });
    }

    // This filter is needed for Axinom streams.
    if (Object.prototype.hasOwnProperty.call(content, 'drm_license_header')) {
      let header_map: Map<string, string> = new Map();

      content.drm_license_header.map((values) => {
        console.log(
          `sample:shaka: got License header TAG: ${values[0]} DATA: ${values[1]}`,
        );
        header_map.set(values[0] as string, values[1] as string);
      });

      const filter = (
        type: shaka.net.NetworkingEngine.RequestType,
        request: shaka.extern.Request,
      ): void => {
        return this.addLicenseRequestHeaders_(header_map, type, request);
      };
      netEngine.registerRequestFilter(filter);
    }

    if (Object.prototype.hasOwnProperty.call(content, 'manifest_header')) {
      let header_map: Map<string, string> = new Map();

      content.manifest_header.map((values) => {
        console.log(
          `sample:shaka: got Manifest header TAG: ${values[0]} DATA: ${values[1]}`,
        );
        header_map.set(values[0] as string, values[1] as string);
      });

      const filter = (
        type: shaka.net.NetworkingEngine.RequestType,
        request: shaka.extern.Request,
      ): void => {
        return this.addManifestRequestHeaders_(header_map, type, request);
      };
      netEngine.registerRequestFilter(filter);
    }
    // Need capabilities query support on native side about max
    // resolution supported by native side and dynamically
    // populate 'Max resolution' setting for ABR.
    if (!Platform.isTV) {
      console.log(
        'shakaplayer: For non-TV devices, max resolution is capped to FHD.',
      );
      this.setting_.abrMaxWidth = Math.min(
        1919,
        this.setting_.abrMaxWidth as number,
      );
      this.setting_.abrMaxHeight = Math.min(
        1079,
        this.setting_.abrMaxHeight as number,
      );
    }

    console.log(
      `ABR Max Resolution: ${this.setting_.abrMaxWidth} x ${this.setting_.abrMaxHeight}`,
    );

    const playerConfig: any = {
      streaming: {
        lowLatencyMode: false,
        inaccurateManifestTolerance: 0,
        // A near-zero rebuffer threshold causes one-second play/buffer loops
        // on high-bitrate HLS after a seek or track switch. Keep enough media
        // queued for stable restart without overcommitting this 1 GB device.
        //
        // These are derived from the stream's bitrate so the buffer costs
        // roughly the same bytes on a 2 Mbps episode and a 25 Mbps movie. The
        // fallbacks are the previous fixed values.
        //
        // bufferBehind is set explicitly rather than left at Shaka's 30s
        // default: at 25 Mbps that default retains ~90 MB behind the playhead,
        // and its eviction pass is the leading suspect for the full-buffer
        // collapses observed on high-bitrate Dolby Vision titles.
        rebufferingGoal: this.setting_.rebufferingGoalSeconds ?? 2,
        bufferingGoal: this.setting_.bufferingGoalSeconds ?? 10,
        bufferBehind: this.setting_.bufferBehindSeconds ?? 10,
        alwaysStreamText: true,
        retryParameters: {
          maxAttempts: 3,
        },
      },
      manifest: {
        dash: {
          disableXlinkProcessing: true,
        },
        hls: {
          // Vega's MP4 demuxer can pass overlapping decode timestamps from
          // adjacent Jellyfin fMP4 fragments through to the hardware decoder.
          // Sequence mode places each fragment directly after the previous
          // one, avoiding the repeated/backward DTS at fragment boundaries.
          // Callers opt in because cleartext music also shares this player.
          sequenceMode: this.setting_.hlsSequenceMode ?? false,
          // In segments mode, Jellyfin's fMP4 media timestamps are more
          // trustworthy than Shaka's duration-derived correction on Vega.
          // Opting in prevents large timestampOffset adjustments while still
          // retaining the source's natural audio/video cadence.
          ignoreManifestTimestampsInSegmentsMode:
            this.setting_.hlsIgnoreManifestTimestampsInSegmentsMode ?? false,
        },
      },
      abr: {
        enabled: this.setting_.abrEnabled,
        restrictions: {
          minWidth: 320,
          minHeight: 240,
          maxWidth: this.setting_.abrMaxWidth,
          maxHeight: this.setting_.abrMaxHeight,
        },
      },
      autoShowText: shaka.config.AutoShowText.ALWAYS,
    };

    if (this.setting_.preferredVideoHdrLevel) {
      playerConfig.preferredVideoHdrLevel =
        this.setting_.preferredVideoHdrLevel;
    }

    if (content.vcodec) {
      playerConfig.preferredVideoCodecs = [content.vcodec];
    }
    if (content.acodec) {
      playerConfig.preferredAudioCodecs = [content.acodec];
    }

    this.player.configure(playerConfig);

    // Separating the drm configuration since Shaka seems to call drm operations even if they are not needed when drm configuration is present.
    if (content.drm_scheme !== null && content.drm_scheme !== '') {
      console.log(
        `shakaplayer: loading with ${content.drm_scheme} and ${content.drm_license_uri} and ${content.secure}`,
      );
      let signal_secure: string = 'SW_SECURE_CRYPTO';
      let audio_not_secure: string = 'SW_SECURE_CRYPTO';
      if (content.drm_scheme === 'com.microsoft.playready') {
        signal_secure = '150';
      }

      if (content.secure === 'true') {
        if (content.drm_scheme === 'com.microsoft.playready') {
          signal_secure = '3000';
        } else {
          signal_secure = 'HW_SECURE_ALL';
        }
      }

      console.log(
        `shakaplayer: loading with ${content.drm_scheme} and ${content.drm_license_uri} and ${signal_secure}`,
      );

      // For some reason, shaka does not like to use drm_scheme as a key for the map passed as object to configure call.
      // We are forced to create the map and then pass to configure call as in below.
      let server_map: Map<string, string> = {};
      server_map[content.drm_scheme as string] =
        content.drm_license_uri as string;
      this.player.configure('drm.servers', server_map);

      this.player.configure({
        drm: {
          advanced: {
            'com.widevine.alpha': {
              videoRobustness: signal_secure,
              audioRobustness: audio_not_secure,
              persistentStateRequired: false,
            },
            'com.microsoft.playready': {
              videoRobustness: signal_secure,
              audioRobustness: audio_not_secure,
              persistentStateRequired: false,
            },
          },
          preferredKeySystems: [content.drm_scheme],
        },
      });
    }
  }

  private async internalLoad(content: any) {
    const loadStart = Date.now();
    trace('shaka.load.start', `startTime=${content.startTime ?? 0}`);
    await this.player.load(content.uri, content.startTime);
    this.loadSettled = true;
    trace('shaka.load.done', `ms=${Date.now() - loadStart}`);
    console.log('shakaplayer: setTextTrackVisibility');
    this.player.setTextTrackVisibility(true);
    console.log('shakaplayer: loaded');
  }
  play(): void {
    this.mediaElement?.play();
  }
  pause(): void {
    this.mediaElement?.pause();
  }
  async seekBack(): Promise<void> {
    if (this.bufferOperations.hasPendingOperations()) {
      await this.waitForAppendComplete();
    }
    const mediaElement = this.mediaElement;
    if (!mediaElement) {
      return;
    }
    const time = mediaElement.currentTime;
    console.log('shakaplayer: seekBack to ', time - 10);
    if (this.mediaElement === mediaElement) {
      mediaElement.currentTime = time - 10;
    }
  }
  async seekFront(): Promise<void> {
    if (this.bufferOperations.hasPendingOperations()) {
      await this.waitForAppendComplete();
    }
    const mediaElement = this.mediaElement;
    if (!mediaElement) {
      return;
    }
    const time = mediaElement.currentTime;
    console.log('shakaplayer: seekFront to ', time + 10);
    if (this.mediaElement === mediaElement) {
      mediaElement.currentTime = time + 10;
    }
  }

  getDebugStats() {
    if (!this.player) {
      return undefined;
    }

    try {
      const activeVariant = this.player
        .getVariantTracks?.()
        ?.find((track: {active?: boolean}) => track.active);

      return {
        activeVariant,
        buffered: this.player.getBufferedInfo?.(),
        stats: this.player.getStats?.(),
      };
    } catch (error) {
      console.warn('[Astra] Unable to read Shaka diagnostics:', error);
      return undefined;
    }
  }

  async unload(): Promise<void> {
    return this.enqueueLifecycle(() => this.unloadInternal());
  }

  /** Interrupt an in-flight Shaka load without waiting behind the lifecycle queue. */
  async cancelLoad(): Promise<void> {
    this.loadCancelled = true;
    this.loadSettled = false;
    if (this.cancellationPromise) return this.cancellationPromise;
    const player = this.player;
    if (!player || typeof player.unload !== 'function') return;
    // Shaka's unload tears down the MediaSource and its SourceBuffers. Doing
    // that while the native pipeline is still applying an append crashes
    // inside SourceBufferStateImpl (get_total_buffered_size /
    // highest_end_time) -- the most frequent on-screen crash in Vitals for
    // 1.4.0. Let the native work already handed over finish first, but bound
    // the wait so a stalled append cannot keep the user in the player.
    this.cancellationPromise = this.settleNativeBufferWork(
      CANCEL_APPEND_SETTLE_MS,
    )
      .then(() => player.unload())
      .then(
        () => undefined,
        () => undefined,
      );
    return this.cancellationPromise;
  }

  private async settleNativeBufferWork(timeoutMs: number): Promise<void> {
    if (!this.bufferOperations.hasPendingOperations()) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        // A failed append is irrelevant here: the load is being abandoned.
        this.waitForAppendComplete().catch(() => undefined),
        new Promise<void>((resolve) => {
          timer = setTimeout(resolve, timeoutMs);
        }),
      ]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  private async unloadInternal(): Promise<void> {
    console.log('shakaplayer:unload');

    const player = this.player;
    this.player = null;
    this.mediaElement = null;

    try {
      await this.waitForAppendComplete();
    } catch (error) {
      console.warn(
        '[Astra] Native buffer observation failed during unload:',
        error,
      );
    }

    if (!player) {
      this.shakaErrorListener = null;
      this.appendHooksCleanup?.();
      return;
    }

    // Clean up native XML parser if enabled
    if (
      ShakaPlayer.enableNativeXmlParsing &&
      global.isNativeXmlParserSupported &&
      global.nativeParseFromString &&
      global.unloadNativeXmlParser
    ) {
      const isNativeXmlParserSupported = global.isNativeXmlParserSupported(
        playerName,
        playerVersion,
      );
      if (isNativeXmlParserSupported) {
        console.log('shakaplayer: unloading native Xml parser');
        global.unloadNativeXmlParser();
        console.log('shakaplayer: unloaded native Xml parser');
      }
    }

    try {
      if (this.cancellationPromise) await this.cancellationPromise;
      if (this.shakaErrorListener) {
        player.removeEventListener?.('error', this.shakaErrorListener);
        this.shakaErrorListener = null;
      }
      await player.detach();
    } finally {
      try {
        // Shaka cleanup is asynchronous. Awaiting destroy is essential before
        // another player attaches to the same Vega media element.
        await player.destroy();
      } finally {
        this.appendHooksCleanup?.();
        this.cancellationPromise = null;
      }
    }
  }
}
