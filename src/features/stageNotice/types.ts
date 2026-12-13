/** One notice for the top of the Home stage. */
export interface NoticeContent {
  id: string;
  title: string;
  body?: string;
  imageUrl?: string;
  /** What VoiceView reads, once, when the notice appears. */
  a11yLabel: string;
}

/**
 * Where notice content comes from.
 *
 * Rule: a request for a notice carries nothing about the viewer, their
 * server or their library. `getNotice` takes no arguments so that no such
 * detail can be passed in.
 */
export interface NoticeProvider {
  getNotice(): Promise<NoticeContent | null>;
}
