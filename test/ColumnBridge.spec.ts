import {act, renderHook} from '@testing-library/react-native';
import {useColumnBridge} from '../src/screens/SearchScreen/useColumnBridge';

const target = () => ({requestTVFocus: jest.fn()});

describe('useColumnBridge', () => {
  it('the strip by the letters passes focus on to the pane', () => {
    const {result} = renderHook(() => useColumnBridge());
    const key = target();
    const pane = target();
    act(() => result.current.onKeyFocus(key));
    act(() => result.current.toPane(pane));
    expect(pane.requestTVFocus).toHaveBeenCalledTimes(1);
    expect(key.requestTVFocus).not.toHaveBeenCalled();
  });

  // Whatever way focus reached the pane (Done sends it there directly),
  // one Left takes it back to the letters.
  it('the strip by the pane hands focus back to the last key used', () => {
    const {result} = renderHook(() => useColumnBridge());
    const key = target();
    act(() => result.current.onKeyFocus(key));
    act(() => result.current.returnToKey());
    expect(key.requestTVFocus).toHaveBeenCalledTimes(1);
  });

  it('with nothing in the pane, Right stays on the key', () => {
    const {result} = renderHook(() => useColumnBridge());
    const key = target();
    act(() => result.current.onKeyFocus(key));
    act(() => result.current.toPane(null));
    expect(key.requestTVFocus).toHaveBeenCalledTimes(1);
  });
});
