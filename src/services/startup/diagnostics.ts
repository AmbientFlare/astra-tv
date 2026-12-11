import {bootstrapTelemetry, emit} from '../telemetry';
import {getContainerSupport} from '../mediaCapabilities';
import {getNativeParsingSupport} from '../mediaCapabilities/nativeParsing';
import {flattenHdrSupport, getHdrSupport} from '../mediaCapabilities/hdr';
import {
  flattenDeliveryRouteSupport,
  getDeliveryRouteSupport,
} from '../mediaCapabilities/deliveryRoute';

/**
 * Telemetry and crash reports, then the platform capability probes, which
 * always run. App runs this once the launch has drawn: the native parsing
 * probe loads the whole Shaka bundle, and none of it decides anything the
 * first screen shows.
 */
export const startDiagnostics = (): void => {
  // The probes run for every viewer, telemetry on or off: the player reads
  // their answers. Telemetry only decides whether they are also sent.
  void bootstrapTelemetry()
    .catch(() => undefined)
    .then(async () => {
      // Observational only -- nothing branches on this. It answers whether
      // Vega's MSE takes MPEG-TS natively or whether Shaka is transmuxing
      // every segment in JS on the path HEVC currently takes. Emitted after
      // bootstrap so the gate has been decided; a probe failure is reported
      // in the event rather than thrown, so this cannot affect startup.
      const support = await getContainerSupport();
      emit('media.containers', {
        ...support.results,
        probeSucceeded: support.probeSucceeded,
        controlsFailed: support.controlsFailed,
        alwaysTrue: support.alwaysTrue,
      });
      const nativeParsing = await getNativeParsingSupport();
      emit('media.nativeParsing', {...nativeParsing});
      // Asks whether the platform accepts an HDR10 decode configuration at
      // all. Astra tone-maps every HDR source to SDR on the server on the
      // strength of a sink rejection observed on the direct-play path,
      // which is disabled; this asks about the MSE path actually in use.
      // Read `hdrFieldsIgnored` before anything else -- if the platform
      // ignores transferFunction, the HDR results carry no information.
      emit('media.hdr', flattenHdrSupport(await getHdrSupport()));
      // Crosses container x resolution x level, because a 4K HEVC stream
      // over MPEG-TS differs from a working 1080p one in all three at once
      // and each implies a different fix. Read `controlsFailed`,
      // `levelFieldIgnored` and `mp2tUnanswerable` before any cell: a
      // platform that will not describe mp2t is not the same as one that
      // rejects it.
      emit(
        'media.deliveryRoute',
        flattenDeliveryRouteSupport(await getDeliveryRouteSupport()),
      );
    })
    .catch(() => {
      // Diagnostics must never reject into application startup.
    });
};
