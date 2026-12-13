/**
 * Home is in one of two states: the hero on screen with its More Info pill
 * focused, or the rows moved up with a card focused.
 */
export type HomeState = 'hero' | 'rows';

/** Back on the rows returns to the hero; Back on the hero asks to exit. */
export const homeBack = (state: HomeState): 'toHero' | 'exitPrompt' =>
  state === 'rows' ? 'toHero' : 'exitPrompt';
