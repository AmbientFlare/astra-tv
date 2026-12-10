/**
 * Sizes for server pictures. The layout is 960x540 dp on a 1920x1080 TV, so
 * a picture asked for at twice its drawn size is as sharp as the screen can
 * show; anything bigger only costs the stick memory to fetch and decode.
 */

/** Screen pixels to a dp on the 1080p TV. */
export const PX_PER_DP = 2;

/**
 * Requests snap up to a multiple of this many pixels, so pictures drawn at
 * nearly the same size ask for the same one and share the server's cached
 * copy.
 */
export const IMAGE_SIZE_STEP = 40;

/** The pixels to ask for to draw `dp` sharp: twice it, rounded up a step. */
export const imagePixels = (dp: number) =>
  Math.ceil((dp * PX_PER_DP) / IMAGE_SIZE_STEP) * IMAGE_SIZE_STEP;

const SIZE_PARAM =
  /^(?:fillwidth|fillheight|maxwidth|maxheight|width|height)=/i;

/**
 * A server picture asked for at the size it is drawn: a box `dpWidth` by
 * `dpHeight` dp (square when no height is given) that the picture covers.
 * The tag, quality and token are kept. A url that is not a server picture
 * comes back as it was.
 */
export const sizedImageUrl = (
  url: string,
  dpWidth: number,
  dpHeight: number = dpWidth,
): string => {
  if (!url.includes('/Images/')) {
    return url;
  }
  const fragmentIndex = url.indexOf('#');
  const fragment = fragmentIndex === -1 ? '' : url.slice(fragmentIndex);
  const bare = fragmentIndex === -1 ? url : url.slice(0, fragmentIndex);
  const queryIndex = bare.indexOf('?');
  const path = queryIndex === -1 ? bare : bare.slice(0, queryIndex);
  const kept = (queryIndex === -1 ? '' : bare.slice(queryIndex + 1))
    .split('&')
    .filter((param) => param && !SIZE_PARAM.test(param));
  const size = `fillWidth=${imagePixels(dpWidth)}&fillHeight=${imagePixels(
    dpHeight,
  )}`;
  return `${path}?${[...kept, size].join('&')}${fragment}`;
};
