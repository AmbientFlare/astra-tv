import {useCallback, useEffect, useRef, useState} from 'react';
import {NOTICE_VISIBLE_MS} from '../../config/app';
import type {NoticeContent, NoticeProvider} from './types';

/*
 * Launch state, kept in memory only so each app launch starts fresh.
 * `requested`: content has been asked for this launch.
 * `ready`: content that arrived in time, if any.
 * `used`: the one chance this launch has been taken (shown or skipped).
 */
let requested = false;
let ready: NoticeContent | null = null;
let used = false;

/** Resets the launch state. For tests only. */
export const __resetNoticeLaunchState = () => {
  requested = false;
  ready = null;
  used = false;
};

interface Options {
  enabled: boolean;
  provider: NoticeProvider;
  /** True once Home has drawn its content. */
  homeReady: boolean;
  onShown?: (id: string) => void;
  onHidden?: (id: string) => void;
}

/**
 * The stage notice layer's rules: at most once per launch, on the first
 * focus move after Home loads, hidden after NOTICE_VISIBLE_MS. Content
 * that is not ready by that first move is skipped for the launch, and
 * leaving Home while it shows counts as shown.
 */
export const useStageNotice = ({
  enabled,
  provider,
  homeReady,
  onShown,
  onHidden,
}: Options) => {
  const [notice, setNotice] = useState<NoticeContent | null>(null);
  const shownRef = useRef<NoticeContent | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const callbacks = useRef({onShown, onHidden});
  callbacks.current = {onShown, onHidden};

  useEffect(() => {
    if (!enabled || !homeReady || requested || used) {
      return;
    }
    requested = true;
    provider
      .getNotice()
      .then((content) => {
        if (!used) {
          ready = content;
        }
      })
      .catch(() => undefined);
  }, [enabled, homeReady, provider]);

  const hide = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    const shown = shownRef.current;
    if (shown) {
      shownRef.current = null;
      setNotice(null);
      callbacks.current.onHidden?.(shown.id);
    }
  }, []);

  const notifyFocusMove = useCallback(() => {
    if (!enabled || !homeReady || used) {
      return;
    }
    used = true;
    const content = ready;
    ready = null;
    if (!content) {
      return;
    }
    shownRef.current = content;
    setNotice(content);
    callbacks.current.onShown?.(content.id);
    timerRef.current = setTimeout(hide, NOTICE_VISIBLE_MS);
  }, [enabled, homeReady, hide]);

  const notifyLeaveHome = hide;

  useEffect(() => hide, [hide]);

  return {notice, notifyFocusMove, notifyLeaveHome};
};
