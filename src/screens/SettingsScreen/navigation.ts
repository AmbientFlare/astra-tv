import {useEffect, useRef, useState} from 'react';
import {useTVEventHandler} from '@amazon-devices/react-native-kepler';
import {normalizeKeyEvent} from '../../hooks/useRemoteInput';
import {audioIdleGate} from '../../services/audioIdleGate';
import {t} from '../../i18n';
import type {Panel, Row} from './model';

// A shelf shared only for this process. No preference or route is persisted.
let lastSection = 0;
export function useSettingsFocus() {
  const [section, setSection] = useState(lastSection);
  const [row, setRow] = useState(-1);
  const [panel, setPanel] = useState<Panel>('main');
  const [choice, setChoice] = useState<number | null>(null);
  const origin = useRef(0);
  return {
    section,
    row,
    panel,
    choice,
    setRow,
    setChoice,
    selectSection(index: number) {
      lastSection = index;
      setSection(index);
    },
    openPanel(next: Panel) {
      origin.current = row;
      setPanel(next);
      setRow(0);
    },
    back() {
      if (choice !== null) setChoice(null);
      else if (panel !== 'main') {
        setPanel('main');
        setRow(origin.current);
      } else if (row >= 0) setRow(-1);
      else return false;
      return true;
    },
  };
}

export function useSettingsKeys(
  focus: ReturnType<typeof useSettingsFocus>,
  rows: Row[],
  count: number,
  enabled: boolean,
) {
  const {section, row, choice, setRow, setChoice, selectSection} = focus;
  const [failed, setFailed] = useState(false);
  const saving = useRef(false);
  const active = rows[row];
  const list = active?.list;
  useEffect(() => {
    if (row >= rows.length && enabled) setRow(rows.length - 1);
  }, [enabled, row, rows.length, setRow]);

  const save = (change: Row['activate']) => {
    if (saving.current) return;
    saving.current = true;
    setFailed(false);
    try {
      const result = change();
      if (result) {
        result
          .catch(() => setFailed(true))
          .finally(() => {
            saving.current = false;
          });
      } else saving.current = false;
    } catch {
      setFailed(true);
      saving.current = false;
    }
  };

  useTVEventHandler((event) => {
    if (
      !enabled ||
      event?.eventKeyAction === 1 ||
      event?.eventType?.endsWith('_up') ||
      audioIdleGate.consumeInput()
    )
      return;
    const key = normalizeKeyEvent(event?.eventType?.replace(/_down$/, ''));
    const delta = key === 'up' ? -1 : key === 'down' ? 1 : 0;
    const enter = key === 'select' || key === 'right';
    if (!delta && !enter && key !== 'left') return;
    setFailed(false);
    if (row < 0) {
      if (delta)
        selectSection(Math.max(0, Math.min(count - 1, section + delta)));
      else if (enter) setRow(rows.findIndex((r) => !r.disabled));
      return;
    }
    if (choice !== null && list) {
      if (delta)
        setChoice(
          Math.max(0, Math.min(list.labels.length - 1, choice + delta)),
        );
      else if (key === 'left') setChoice(null);
      else if (key === 'select' && !saving.current) {
        save(() => list.choose(choice));
        setChoice(null);
      }
      return;
    }
    if (delta) {
      let index = row + delta;
      while (rows[index]?.disabled) index += delta;
      if (rows[index]) setRow(index);
      return;
    }
    if (!active || active.disabled) return;
    if (active.step && (key === 'left' || key === 'right')) {
      const step = active.step;
      save(() => step(key === 'left' ? -1 : 1));
    } else if (key === 'left') focus.back();
    else if (enter && list) setChoice(list.selected);
    else if (key === 'select' || (key === 'right' && active.kind === 'action'))
      save(active.activate);
  });

  const visible: Row[] =
    choice !== null && list
      ? list.labels.map((title, index) => ({
          title,
          group: index === 0 ? active.title : undefined,
          value: '',
          kind: index === list.selected ? 'selected' : 'choice',
          activate: () => list.choose(index),
        }))
      : rows;
  return {
    visible,
    focusRow: choice ?? row,
    hint: failed ? t('settings.saveFailed') : active?.hint ?? '',
  };
}
