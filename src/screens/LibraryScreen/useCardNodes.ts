import React, {useRef} from 'react';

/**
 * The grid's card views by their place in the list, and handles that look up
 * the focused card and the first card at the moment they are used.
 *
 * The grid used to point a handle at the focused card as it drew, so every
 * focus move drew the whole grid again just to move it. On the stick that
 * draw took long enough that a held key ran ahead of it.
 */
export interface CardNodes {
  /** The ref for the card at this place: the same function every draw. */
  refFor: (index: number) => (node: any) => void;
  /** Where focus is in the list, read when a new list starts. */
  focusedIndexRef: React.MutableRefObject<number>;
  /** The card at the focused place, or null while it is not drawn. */
  focusedCardRef: React.MutableRefObject<any>;
  /** The card at the top of the list, or null while it is not drawn. */
  firstCardRef: React.MutableRefObject<any>;
  /** The card at a place in the list, or null while it is not drawn. */
  nodeAt: (index: number) => any;
}

/** A handle that reads its card when used. Setting it does nothing. */
const lookup = (find: () => any): React.MutableRefObject<any> => ({
  get current() {
    return find() ?? null;
  },
  set current(_ignored: any) {},
});

export const useCardNodes = (focusedIndex: number): CardNodes => {
  const focusedIndexRef = useRef(focusedIndex);
  focusedIndexRef.current = focusedIndex;
  const made = useRef<CardNodes | null>(null);
  if (!made.current) {
    const nodes = new Map<number, any>();
    const refs = new Map<number, (node: any) => void>();
    made.current = {
      refFor: (index) => {
        let ref = refs.get(index);
        if (!ref) {
          // React lets go of every old ref before it sets the new ones, so a
          // card that moved place never clears the card that took its old one.
          ref = (node: any) => {
            if (node) {
              nodes.set(index, node);
            } else {
              nodes.delete(index);
            }
          };
          refs.set(index, ref);
        }
        return ref;
      },
      focusedIndexRef,
      focusedCardRef: lookup(() => nodes.get(focusedIndexRef.current)),
      firstCardRef: lookup(() => nodes.get(0)),
      nodeAt: (index) => nodes.get(index) ?? null,
    };
  }
  return made.current;
};
