import type {TelemetryEvent} from './envelope';
import schema from './validation-schema.json';

// Validation records have no free text, URLs, session IDs or device identity.
// Never pass crash reports, media descriptions or trace detail to the network.
export function validationEvent(
  build: string,
  ev: string,
  input: Record<string, unknown> = {},
  ts = Date.now(),
): TelemetryEvent | undefined {
  if (!schema.events.includes(ev) || !/^\d{10}$/.test(build)) return undefined;
  const d: Record<string, number | string | boolean> = {};
  for (const key of schema.numbers) {
    const value = input[key];
    if (typeof value === 'number' && Number.isFinite(value)) d[key] = value;
  }
  for (const key of schema.flags) {
    const value = input[key];
    if (typeof value === 'boolean') d[key] = value;
  }
  for (const [key, choices] of Object.entries(schema.enums)) {
    const value = input[key];
    if (typeof value === 'string' && choices.includes(value)) d[key] = value;
  }
  return {v: 1, ts, inst: 'validation', build, ev, d};
}
