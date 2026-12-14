import type {AstraCardArtProps} from '@astra/home-native';
import {metric, validationBuild} from './metrics';

export const cardMetrics: Pick<
  AstraCardArtProps,
  'diagnosticsEnabled' | 'onCardMetrics'
> = validationBuild
  ? {
      diagnosticsEnabled: true,
      onCardMetrics: (event) => metric('card.summary', {...event.nativeEvent}),
    }
  : {};
