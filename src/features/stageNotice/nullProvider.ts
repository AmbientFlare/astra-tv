import type {NoticeProvider} from './types';

/** The provider this build ships with: there is never a notice. */
export const nullNoticeProvider: NoticeProvider = {
  getNotice: () => Promise.resolve(null),
};
