import {
  IMAGE_SIZE_STEP,
  imagePixels,
  sizedImageUrl,
} from '../src/services/jellyfin/imageSize';

const poster =
  'https://media.example.com/Items/m1/Images/Primary?fillWidth=360&quality=90&tag=t1&ApiKey=token-123';

const params = (url: string) => new URL(url).searchParams;

describe('imagePixels', () => {
  it('asks for twice the drawn size, the TV being 2 px to the dp', () => {
    expect(imagePixels(120)).toBe(240);
    expect(imagePixels(160)).toBe(320);
  });

  it('rounds up to the next step so nearby sizes share a cached copy', () => {
    expect(IMAGE_SIZE_STEP).toBe(40);
    expect(imagePixels(52)).toBe(120);
    expect(imagePixels(90)).toBe(200);
    expect(imagePixels(114)).toBe(240);
    expect(imagePixels(130)).toBe(280);
  });
});

describe('sizedImageUrl', () => {
  it('asks for a card drawn 160 x 90 dp at 320 x 200 px', () => {
    const url = sizedImageUrl(poster, 160, 90);
    expect(params(url).get('fillWidth')).toBe('320');
    expect(params(url).get('fillHeight')).toBe('200');
  });

  it('asks for a square box when only one size is given', () => {
    const url = sizedImageUrl(poster, 70);
    expect(params(url).get('fillWidth')).toBe('160');
    expect(params(url).get('fillHeight')).toBe('160');
  });

  it('replaces every size the url already asked for', () => {
    const url = sizedImageUrl(
      'https://media.example.com/Items/b1/Images/Backdrop/0?fillWidth=1280&maxWidth=1280&maxHeight=720&fillHeight=720&quality=85',
      195,
    );
    expect(params(url).getAll('fillWidth')).toEqual(['400']);
    expect(params(url).getAll('fillHeight')).toEqual(['400']);
    expect(params(url).get('maxWidth')).toBeNull();
    expect(params(url).get('maxHeight')).toBeNull();
  });

  it('keeps the tag, quality and token', () => {
    const url = sizedImageUrl(poster, 100, 150);
    expect(params(url).get('tag')).toBe('t1');
    expect(params(url).get('quality')).toBe('90');
    expect(params(url).get('ApiKey')).toBe('token-123');
    expect(
      url.startsWith('https://media.example.com/Items/m1/Images/Primary?'),
    ).toBe(true);
  });

  it('leaves a url that is not a server picture alone', () => {
    const other = 'https://cdn.example.com/art/sample.jpg?w=999';
    expect(sizedImageUrl(other, 100)).toBe(other);
  });
});
