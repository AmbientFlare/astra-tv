import React from 'react';
import {RoundButton} from '../RoundButton';
import {t} from '../../i18n';

export type TrackButtonId = 'source' | 'audio' | 'subtitles';

/** What a page's focus tracking gives each round button. */
type Tracking = {focused: boolean; onFocus(): void; onBlur(): void};

interface TrackButtonsProps {
  /** Screen name for the test ids: `<prefix>-source-button` and so on. */
  testIDPrefix: string;
  /** The chosen source has more than one audio stream. */
  showAudio: boolean;
  /** The chosen source has at least one subtitle stream. */
  showSubtitles: boolean;
  refs: Record<TrackButtonId, React.Ref<any> | undefined>;
  track(id: TrackButtonId): Tracking;
  onSource(): void;
  onAudio(): void;
  onSubtitles(): void;
}

/** Source (always), Audio and Subtitles (when there is a choice) buttons. */
export const TrackButtons = ({
  testIDPrefix,
  showAudio,
  showSubtitles,
  refs,
  track,
  onSource,
  onAudio,
  onSubtitles,
}: TrackButtonsProps) => (
  <>
    <RoundButton
      icon="☰"
      label={t('detail.source')}
      onPress={onSource}
      ref={refs.source}
      testID={`${testIDPrefix}-source-button`}
      {...track('source')}
    />
    {showAudio ? (
      <RoundButton
        icon="♪"
        label={t('detail.audio')}
        onPress={onAudio}
        ref={refs.audio}
        testID={`${testIDPrefix}-audio-button`}
        {...track('audio')}
      />
    ) : null}
    {showSubtitles ? (
      <RoundButton
        icon="CC"
        label={t('detail.subtitles')}
        onPress={onSubtitles}
        ref={refs.subtitles}
        testID={`${testIDPrefix}-subtitles-button`}
        {...track('subtitles')}
      />
    ) : null}
  </>
);
