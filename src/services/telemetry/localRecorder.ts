import {getItem, setItem} from '../storageAdapter';
import type {TelemetryEvent} from './envelope';

const PREFIX = 'astra.diagnostics.local.v1.';
const SLOTS = 64;
const LIMIT = 8192;
const INTERVAL = 30000;

// Dedicated keys only. No network transport, server address or authentication.
export class LocalRecorder {
  readonly counters = {queued: 0, sent: 0, dropped: 0, failed: 0};
  private lines: string[] = [];
  private size = 0;
  private slot?: number;
  private writing?: Promise<void>;
  private timer?: ReturnType<typeof setTimeout>;
  private stopped = false;

  enqueue(event: TelemetryEvent, urgent = false) {
    if (this.stopped) return;
    const line = JSON.stringify(event) + '\n';
    if (line.length > LIMIT) {
      this.counters.dropped++;
      return;
    }
    if (this.size + line.length > LIMIT) this.flush();
    if (this.size + line.length > LIMIT) {
      this.counters.dropped++;
      return;
    }
    this.lines.push(line);
    this.size += line.length;
    this.counters.queued++;
    if (urgent) this.flush();
    else if (this.timer === undefined) {
      this.timer = setTimeout(() => this.flush(), INTERVAL);
    }
  }

  flush(): Promise<void> {
    if (this.timer !== undefined) clearTimeout(this.timer);
    this.timer = undefined;
    if (this.writing) return this.writing;
    if (!this.lines.length) return Promise.resolve();
    this.writing = this.drain();
    return this.writing;
  }

  private async drain() {
    try {
      do {
        await this.write();
      } while (this.lines.length && this.timer === undefined);
    } finally {
      this.writing = undefined;
    }
  }

  private async write() {
    const batch = this.lines;
    this.lines = [];
    this.size = 0;
    try {
      if (this.slot === undefined) {
        const cursor = Number(await getItem(PREFIX + 'next'));
        this.slot =
          Number.isInteger(cursor) && cursor >= 0 && cursor < SLOTS
            ? cursor
            : 0;
      }
      await setItem(PREFIX + this.slot, batch.join(''));
      this.slot = (this.slot + 1) % SLOTS;
      await setItem(PREFIX + 'next', String(this.slot));
    } catch {
      this.counters.failed++;
      this.counters.dropped += batch.length;
    } finally {
      this.counters.queued -= batch.length;
    }
  }

  stop() {
    this.stopped = true;
    this.flush();
  }
}

// Read only on explicit diagnostic review. Stream pages in chronological
// order so review never loads the entire ring into the app heap.
export async function readLocalPages(visit: (page: string) => Promise<void>) {
  const cursor = Number(await getItem(PREFIX + 'next'));
  if (!Number.isInteger(cursor) || cursor < 0 || cursor >= SLOTS) return;
  for (let i = 0; i < SLOTS; i++) {
    const page = await getItem(PREFIX + ((cursor + i) % SLOTS));
    if (page && page.length <= LIMIT) await visit(page);
  }
}
