export const APP_VERSION = '2.0.0';
export const BUILD_NUMBER = '20261216.04';
export const BUILD_DATE = '2026-12-16';

// Physical-device testing confirmed that this Fire TV/Vega HLS/fMP4 path
// rejects a DTS-HD remux. Keep the diagnostic switch available for isolated
// tests, but never advertise unverified DTS in a production build.
export const ENABLE_UNVERIFIED_DTS_REMUX_TRIAL = false;

// Shown as a QR code on About, in What's New and on the one-time support card.
export const KOFI_URL = 'https://ko-fi.com/astrafiretv';

// Shown as a QR code on the rating card. The page on watchastra.com forwards
// to the Amazon review form for Astra (ASIN B0H7QLTPWZ) in the viewer's store.
export const REVIEW_URL = 'https://watchastra.com/review';

// Stage notice layer on Home: off in this build, and its provider returns
// nothing. NOTICE_VISIBLE_MS is how long a notice stays before it hides.
export const NOTICE_ENABLED = false;
export const NOTICE_VISIBLE_MS = 15000;
