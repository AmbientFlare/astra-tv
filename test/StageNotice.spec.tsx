import {act, renderHook} from '@testing-library/react-native';
import {NOTICE_ENABLED, NOTICE_VISIBLE_MS} from '../src/config/app';
import {nullNoticeProvider} from '../src/features/stageNotice/nullProvider';
import type {
  NoticeContent,
  NoticeProvider,
} from '../src/features/stageNotice/types';
import {
  __resetNoticeLaunchState,
  useStageNotice,
} from '../src/features/stageNotice/useStageNotice';

const content: NoticeContent = {id: 'b1', title: 'Hello', a11yLabel: 'Hello'};

const ready = (): NoticeProvider => ({
  getNotice: jest.fn().mockResolvedValue(content),
});

/** Lets resolved promises run. */
const flush = () => act(async () => {});

const mount = (
  provider: NoticeProvider,
  extra: Partial<Parameters<typeof useStageNotice>[0]> = {},
) =>
  renderHook(() =>
    useStageNotice({enabled: true, provider, homeReady: true, ...extra}),
  );

describe('useStageNotice', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    __resetNoticeLaunchState();
  });
  afterEach(() => jest.useRealTimers());

  it('ships turned off', () => {
    expect(NOTICE_ENABLED).toBe(false);
  });

  it('does nothing at all when turned off', async () => {
    const provider = ready();
    const {result} = mount(provider, {enabled: false});
    await flush();
    // The async act() flush itself leaves one timer; the hook adds none.
    const baseline = jest.getTimerCount();
    act(() => result.current.notifyFocusMove());
    expect(provider.getNotice).not.toHaveBeenCalled();
    expect(result.current.notice).toBeNull();
    expect(jest.getTimerCount()).toBe(baseline);
  });

  it('waits for Home to be ready before asking for content', async () => {
    const provider = ready();
    const {rerender} = renderHook(
      ({homeReady}: {homeReady: boolean}) =>
        useStageNotice({enabled: true, provider, homeReady}),
      {initialProps: {homeReady: false}},
    );
    await flush();
    expect(provider.getNotice).not.toHaveBeenCalled();
    rerender({homeReady: true});
    await flush();
    expect(provider.getNotice).toHaveBeenCalledTimes(1);
  });

  it('shows nothing with the null provider', async () => {
    const {result} = mount(nullNoticeProvider);
    await flush();
    act(() => result.current.notifyFocusMove());
    expect(result.current.notice).toBeNull();
  });

  it('shows on the first focus move, then hides after the set time', async () => {
    const onShown = jest.fn();
    const onHidden = jest.fn();
    const {result} = mount(ready(), {onShown, onHidden});
    await flush();
    expect(result.current.notice).toBeNull();
    act(() => result.current.notifyFocusMove());
    expect(result.current.notice).toEqual(content);
    expect(onShown).toHaveBeenCalledTimes(1);
    expect(onShown).toHaveBeenCalledWith('b1');

    act(() => jest.advanceTimersByTime(NOTICE_VISIBLE_MS - 1));
    expect(result.current.notice).toEqual(content);
    act(() => jest.advanceTimersByTime(1));
    expect(result.current.notice).toBeNull();
    expect(onHidden).toHaveBeenCalledWith('b1');
  });

  it('never comes back in the same launch', async () => {
    const onShown = jest.fn();
    const first = mount(ready(), {onShown});
    await flush();
    act(() => first.result.current.notifyFocusMove());
    act(() => jest.advanceTimersByTime(NOTICE_VISIBLE_MS));
    act(() => first.result.current.notifyFocusMove());
    expect(first.result.current.notice).toBeNull();
    first.unmount();

    const second = mount(ready(), {onShown});
    await flush();
    act(() => second.result.current.notifyFocusMove());
    expect(second.result.current.notice).toBeNull();
    expect(onShown).toHaveBeenCalledTimes(1);
  });

  it('counts leaving Home while shown as shown', async () => {
    const onHidden = jest.fn();
    const first = mount(ready(), {onHidden});
    await flush();
    act(() => first.result.current.notifyFocusMove());
    act(() => first.result.current.notifyLeaveHome());
    expect(first.result.current.notice).toBeNull();
    expect(onHidden).toHaveBeenCalledWith('b1');
    first.unmount();

    const second = mount(ready());
    await flush();
    act(() => second.result.current.notifyFocusMove());
    expect(second.result.current.notice).toBeNull();
  });

  it('skips content that arrives after the first focus move', async () => {
    let resolve: (c: NoticeContent) => void = () => {};
    const slow: NoticeProvider = {
      getNotice: () => new Promise((r) => (resolve = r)),
    };
    const {result} = mount(slow);
    act(() => result.current.notifyFocusMove());
    resolve(content);
    await flush();
    act(() => result.current.notifyFocusMove());
    expect(result.current.notice).toBeNull();
  });

  it('treats a failing provider as no content', async () => {
    const failing: NoticeProvider = {
      getNotice: jest.fn().mockRejectedValue(new Error('offline')),
    };
    const {result} = mount(failing);
    await flush();
    act(() => result.current.notifyFocusMove());
    expect(result.current.notice).toBeNull();
  });
});
