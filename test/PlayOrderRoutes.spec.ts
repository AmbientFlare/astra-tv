import {
  detailPlayOrder,
  nextPlayerPlayOrder,
} from '../src/navigation/playOrderRoutes';

const order = {ids: ['a', 'b']};

describe('detailPlayOrder', () => {
  it('gives the order for the item the page was opened for', () => {
    expect(detailPlayOrder('a', 'a', order)).toBe(order);
  });

  it('gives none for another item, such as a trailer', () => {
    expect(detailPlayOrder('a', 'trailer', order)).toBeUndefined();
  });

  it('gives none when the page has no order', () => {
    expect(detailPlayOrder('a', 'a')).toBeUndefined();
  });
});

describe('nextPlayerPlayOrder', () => {
  it('extending the ids keeps the same source instance', () => {
    const source = {next: jest.fn(), restart: jest.fn(), known: jest.fn()};
    const next = nextPlayerPlayOrder({ids: ['a'], source}, ['b', 'c']);
    expect(next?.ids).toEqual(['b', 'c']);
    expect(next?.source).toBe(source);
  });

  it('no ids keeps the current order', () => {
    expect(nextPlayerPlayOrder(order)).toBe(order);
  });

  it('no current and no ids gives none', () => {
    expect(nextPlayerPlayOrder()).toBeUndefined();
  });
});
