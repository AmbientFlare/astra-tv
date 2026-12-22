import {nextInShuffle} from '../src/screens/PlayerScreen/shuffleNext';
import type {ShuffleSource} from '../src/screens/LibraryScreen/shuffleSource';

describe('nextInShuffle repeat', () => {
  it('draws another batch when restart only offers the previous title', async () => {
    const batches = [[], ['previous'], ['deferred', 'next']];
    const source: ShuffleSource = {
      next: jest.fn(async () => batches.shift() ?? []),
      restart: jest.fn(),
    };

    expect(
      await nextInShuffle({
        itemId: 'previous',
        order: ['previous'],
        repeat: true,
        source,
      }),
    ).toEqual({nextId: 'deferred', order: ['deferred', 'next', 'previous']});
    expect(source.restart).toHaveBeenCalledTimes(1);
    expect(source.next).toHaveBeenCalledTimes(3);
  });

  it('ends when the only playable title is the previous one', async () => {
    const batches = [[], ['previous'], []];
    const source: ShuffleSource = {
      next: jest.fn(async () => batches.shift() ?? []),
      restart: jest.fn(),
    };

    expect(
      await nextInShuffle({
        itemId: 'previous',
        order: ['previous'],
        repeat: true,
        source,
      }),
    ).toBeNull();
    expect(source.next).toHaveBeenCalledTimes(3);
  });
});
