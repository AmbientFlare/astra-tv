import type {ITimeValue} from '@amazon-devices/kepler-media-controls';
import {KeplerMediaControlHandler} from '@amazon-devices/react-native-w3cmedia';

const seconds = (time: ITimeValue) =>
  time.seconds + (time.nanoseconds ?? 0) / 1000000000;

/** KMC owns transport keys; their duplicate D-pad events must be ignored. */
export class SeekMediaControlHandler extends KeplerMediaControlHandler {
  constructor(
    private readonly skip: (delta?: number, direction?: 1 | -1) => void,
    private readonly seek: (position: number) => void,
    /** Rewind and Fast forward taps; without it they take one skip step. */
    private readonly transportTap?: (direction: 1 | -1) => void,
  ) {
    super();
  }

  async handleFastForward(): Promise<void> {
    this.tap(1);
  }

  async handleRewind(): Promise<void> {
    this.tap(-1);
  }

  private tap(direction: 1 | -1): void {
    if (this.transportTap) {
      this.transportTap(direction);
    } else {
      this.skip(undefined, direction);
    }
  }

  async handleSkipForward(delta: ITimeValue): Promise<void> {
    this.skip(seconds(delta));
  }

  async handleSkipBackward(delta: ITimeValue): Promise<void> {
    this.skip(-seconds(delta));
  }

  async handleSeek(position: ITimeValue): Promise<void> {
    this.seek(seconds(position));
  }

  async handleStartOver(): Promise<void> {
    this.seek(0);
  }
}
