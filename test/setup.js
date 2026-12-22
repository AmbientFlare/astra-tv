// The Vega preset's requestAnimationFrame calls jest.now(), which this
// version of Jest does not have, so any animation that runs in a test throws.
global.requestAnimationFrame = (callback) =>
  setTimeout(() => callback(Date.now()), 0);

// FlashList's recycling and native layout calculations are outside the
// behavior these component tests exercise. Render it as a FlatList so RNTL
// gets a predictable, inspectable tree while preserving the list ref methods
// used by Home's focus restoration.
jest.mock('@shopify/flash-list', () => {
  const React = require('react');
  const {FlatList} = require('react-native');
  const FlashList = React.forwardRef((props, forwardedRef) => {
    const listRef = React.useRef(null);
    React.useImperativeHandle(forwardedRef, () => ({
      scrollToOffset: (...args) => listRef.current?.scrollToOffset?.(...args),
      scrollToIndex: (...args) => listRef.current?.scrollToIndex?.(...args),
      recordInteraction: (...args) =>
        listRef.current?.recordInteraction?.(...args),
      getNativeScrollRef: () => listRef.current?.getNativeScrollRef?.(),
    }));
    // FlashList measures its own rows; FlatList needs to be told what to do
    // with an index it has not laid out yet, which in a test is all but row 0.
    return React.createElement(FlatList, {
      onScrollToIndexFailed: () => undefined,
      ...props,
      ref: listRef,
    });
  });
  FlashList.displayName = 'FlashListTestMock';
  return {FlashList};
});
