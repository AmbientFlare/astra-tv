jest.mock('../src/services/deviceIdentity', () => ({
  initializeDeviceIdentity: jest.fn(async () => 'test-installation'),
  getDeviceId: () => 'test-installation',
}));

import {getPerson, refreshPerson} from '../src/services/jellyfin';

const mockFetch = (body: unknown) => {
  const calls: {url: string; init?: {method?: string}}[] = [];
  global.fetch = jest.fn(async (url: string, init?: {method?: string}) => {
    calls.push({url, init});
    return {
      ok: true,
      status: 200,
      text: async () => (body === undefined ? '' : JSON.stringify(body)),
    };
  }) as unknown as typeof fetch;
  return calls;
};

const server = 'https://media.example.com';

describe('getPerson', () => {
  it('birth date ignores DateCreated', async () => {
    mockFetch({
      Id: 'p1',
      Name: 'Ada Example',
      DateCreated: '2024-05-01T00:00:00Z',
    });
    const person = await getPerson(server, 'tok', 'p1');
    expect(person.birthDate).toBeUndefined();
  });

  it('uses PremiereDate as the birth date and EndDate as the death date', async () => {
    mockFetch({
      Id: 'p1',
      Name: 'Ada Example',
      PremiereDate: '1950-03-04T00:00:00Z',
      EndDate: '2010-06-07T00:00:00Z',
    });
    const person = await getPerson(server, 'tok', 'p1');
    expect(person.birthDate).toBe('1950-03-04T00:00:00Z');
    expect(person.deathDate).toBe('2010-06-07T00:00:00Z');
  });

  it('no Primary image tag means no imageUrl', async () => {
    mockFetch({Id: 'p1', Name: 'Ada Example', ImageTags: {}});
    const person = await getPerson(server, 'tok', 'p1');
    expect(person.imageUrl).toBeUndefined();
    expect(person.hasImage).toBe(false);
  });

  it('a Primary image tag gives an imageUrl', async () => {
    mockFetch({Id: 'p1', Name: 'Ada Example', ImageTags: {Primary: 'abc'}});
    const person = await getPerson(server, 'tok', 'p1');
    expect(person.imageUrl).toContain('/Items/p1/Images/Primary');
    expect(person.hasImage).toBe(true);
  });

  it('birthplace from ProductionLocations[0]', async () => {
    mockFetch({
      Id: 'p1',
      Name: 'Ada Example',
      ProductionLocations: ['Exampleville, Testland', 'Elsewhere'],
    });
    const person = await getPerson(server, 'tok', 'p1');
    expect(person.birthPlace).toBe('Exampleville, Testland');
  });
});

describe('refreshPerson', () => {
  it('posts to the one person', async () => {
    const calls = mockFetch(undefined);
    await refreshPerson(server, 'tok', 'p1');
    expect(calls).toHaveLength(1);
    expect(calls[0].init?.method).toBe('POST');
    const url = new URL(calls[0].url);
    expect(url.pathname).toBe('/Items/p1/Refresh');
    expect(url.searchParams.get('MetadataRefreshMode')).toBe('FullRefresh');
    expect(url.searchParams.get('ImageRefreshMode')).toBe('FullRefresh');
    expect(url.searchParams.get('ReplaceAllMetadata')).toBe('false');
  });
});
