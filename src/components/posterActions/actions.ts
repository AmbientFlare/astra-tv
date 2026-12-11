import {t} from '../../i18n';
import type {JellyfinMediaItem} from '../../services/jellyfin/types';
import {formatRuntimeShort} from '../../utils/duration';
import {hasVersions} from '../versionPicker/versions';

export type PosterActionId =
  | 'resume'
  | 'play'
  | 'restart'
  | 'markWatched'
  | 'markUnwatched'
  | 'favorite'
  | 'unfavorite'
  | 'details'
  | 'version'
  | 'resumeNext';

export interface PosterAction {
  id: PosterActionId;
  label: string;
}

const PLAYABLE_TYPES = ['Movie', 'Episode', 'Video', 'MusicVideo'];

const action = (id: PosterActionId, label: string): PosterAction => ({
  id,
  label,
});

const favoriteAction = (item: JellyfinMediaItem) =>
  item.isFavorite
    ? action('unfavorite', t('poster.unfavorite'))
    : action('favorite', t('poster.favorite'));

/**
 * The actions offered on a focused poster, in display order. A show is offered
 * its next episode (`nextUp`) and never a watched toggle.
 */
export const posterActions = (
  item: JellyfinMediaItem,
  nextUp?: JellyfinMediaItem | null,
): PosterAction[] => {
  if (item.type === 'Series') {
    return [
      ...(nextUp
        ? [
            action(
              'resumeNext',
              t('poster.resumeNext', {
                season: nextUp.parentIndexNumber ?? 1,
                episode: nextUp.indexNumber ?? 1,
              }),
            ),
          ]
        : []),
      favoriteAction(item),
      action('details', t('poster.details')),
    ];
  }

  if (!PLAYABLE_TYPES.includes(item.type)) {
    return [action('details', t('poster.details'))];
  }

  const resume = item.resumePositionTicks ?? 0;
  const inProgress = resume > 0;
  const timeLeft = formatRuntimeShort(
    Math.max(0, (item.runTimeTicks ?? 0) - resume),
  );

  return [
    inProgress
      ? action(
          'resume',
          timeLeft
            ? t('poster.resume', {time: timeLeft})
            : t('poster.resumePlain'),
        )
      : action('play', t('poster.play')),
    ...(inProgress ? [action('restart', t('poster.restart'))] : []),
    item.isPlayed
      ? action('markUnwatched', t('poster.markUnwatched'))
      : action('markWatched', t('poster.markWatched')),
    favoriteAction(item),
    action('details', t('poster.details')),
    ...(hasVersions(item) ? [action('version', t('poster.version'))] : []),
  ];
};
