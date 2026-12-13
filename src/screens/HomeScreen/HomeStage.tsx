import React, {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useState,
} from 'react';
import {View} from 'react-native';
import {AstraStage, stageHeight, variantForHeader} from '@astra/home-native';
import type {StageNoticeLike} from '@astra/home-native';
import {formatClockTime} from '../../services/jellyfin/liveTv';
import type {HomeHeaderStyle, SpoilerProtection} from '../../services/storage';
import {HomeRowModel} from './rows';
import {toStageItem} from './stageItem';

export interface HomeStageHandle {
  show(row: HomeRowModel, column: number): void;
}

interface HomeStageProps {
  header: HomeHeaderStyle;
  nextUpIds: ReadonlySet<string>;
  badges: boolean;
  spoiler: SpoilerProtection;
  accent: string;
  notice: StageNoticeLike | null;
  onFullyDrawn(): void;
}

const NO_PREFETCH: string[] = [];

export const HomeStage = forwardRef<HomeStageHandle, HomeStageProps>(
  function HomeStage(
    {header, nextUpIds, badges, spoiler, accent, notice, onFullyDrawn},
    ref,
  ) {
    const [selection, setSelection] = useState<{
      row: HomeRowModel;
      column: number;
    } | null>(null);
    const [clock, setClock] = useState(() => formatClockTime(Date.now()));

    useEffect(() => {
      if (header !== 'compact') {
        return;
      }
      const refresh = () => setClock(formatClockTime(Date.now()));
      refresh();
      const timer = setInterval(refresh, 15_000);
      return () => clearInterval(timer);
    }, [header]);

    useImperativeHandle(
      ref,
      () => ({
        show: (row, column) =>
          setSelection((old) =>
            old?.row === row && old.column === column ? old : {row, column},
          ),
      }),
      [],
    );

    const stageItem = (item: HomeRowModel['items'][number]) =>
      toStageItem(item, {
        spoiler,
        badges,
        isNextUp: selection?.row.id === 'continue' && nextUpIds.has(item.id),
      });
    const item = selection?.row.items[selection.column];
    const variant = variantForHeader(header);
    const prefetch =
      !selection || header === 'compact'
        ? NO_PREFETCH
        : selection.row.items
            .slice(Math.max(0, selection.column - 2), selection.column + 3)
            .filter((neighbor) => neighbor !== item)
            .flatMap((neighbor) => stageItem(neighbor).backdropUrl ?? []);

    if (!item) {
      return <View style={{height: stageHeight(variant)}} />;
    }

    return (
      <AstraStage
        item={stageItem(item)}
        prefetchUrls={prefetch}
        variant={variant}
        accent={accent}
        notice={notice}
        clockText={header === 'compact' ? clock : undefined}
        onFullyDrawn={onFullyDrawn}
      />
    );
  },
);
