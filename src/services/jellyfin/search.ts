import type {JellyfinPerson} from './types';
import {
  buildUrl,
  getAuthHeaders,
  getJson,
  normalizeServerUrl,
  tokenQuery,
} from './http';
import type {LiveTvChannel, LiveTvSession} from './liveTv';
import {getLiveTvChannels} from './liveTv';

export const searchPeople = async (
  serverUrl: string,
  accessToken: string,
  userId: string,
  term: string,
): Promise<JellyfinPerson[]> => {
  const baseUrl = normalizeServerUrl(serverUrl);
  const response = await getJson<{
    Items?: Array<{
      Id?: string;
      Name?: string;
      Overview?: string;
      ImageTags?: {Primary?: string};
    }>;
  }>(
    buildUrl(baseUrl, '/Persons', {
      SearchTerm: term,
      Limit: 24,
      Fields: 'Overview',
      userId,
    }),
    {headers: getAuthHeaders(accessToken)},
  );
  return (response.Items ?? [])
    .map((person) => ({
      id: person.Id ?? '',
      name: person.Name ?? '',
      hasImage: Boolean(person.ImageTags?.Primary),
      overview: person.Overview,
      imageUrl:
        person.Id && person.ImageTags?.Primary
          ? buildUrl(baseUrl, `/Items/${person.Id}/Images/Primary`, {
              tag: person.ImageTags.Primary,
              fillHeight: 96,
              quality: 90,
              ...tokenQuery(accessToken),
            })
          : undefined,
    }))
    .filter((person) => person.id && person.name);
};

const channelCache = new WeakMap<LiveTvSession, Promise<LiveTvChannel[]>>();
export const searchChannels = async (
  session: LiveTvSession,
  term: string,
): Promise<LiveTvChannel[]> => {
  let all = channelCache.get(session);
  if (!all) {
    all = (async () => {
      const first = await getLiveTvChannels(session, {
        limit: 1000,
        startIndex: 0,
      });
      const channels = [...first.items];
      for (
        let start = first.items.length;
        start < first.totalCount;
        start += 1000
      ) {
        channels.push(
          ...(
            await getLiveTvChannels(session, {limit: 1000, startIndex: start})
          ).items,
        );
      }
      return channels;
    })();
    channelCache.set(session, all);
    all.catch(() => channelCache.delete(session));
  }
  const normalized = term.trim().toLocaleLowerCase();
  return (await all)
    .filter(
      (channel) =>
        channel.name.toLocaleLowerCase().includes(normalized) ||
        (channel.number ?? '').toLocaleLowerCase().includes(normalized),
    )
    .slice(0, 24);
};
