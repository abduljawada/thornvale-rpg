import qrcode from 'qrcode-generator';

/**
 * Booth demo mode. Turn it on with `?demo` in the URL or `VITE_DEMO=1` at build time.
 * - F9 resets to a fresh game for the next visitor (saves, AI session, language).
 * - After `idle` seconds with no input it resets on its own and shows the attract screen.
 * - `VITE_DEMO_QR_URL` (build time) puts a QR code on the title and attract screens.
 */
const params = new URLSearchParams(location.search);
const env = import.meta.env;
const on = (v: string | null | undefined) => v != null && !['0', 'false', 'off', 'no'].includes(v.trim().toLowerCase());

const idleSeconds = Number(params.get('idle') ?? env.VITE_DEMO_IDLE_SECONDS ?? 150);

export const DEMO = {
  enabled: params.has('demo') ? on(params.get('demo')) : on(env.VITE_DEMO || null),
  idleMs: (Number.isFinite(idleSeconds) && idleSeconds > 0 ? idleSeconds : 150) * 1000,
  resetKey: 'F9',
  qrUrl: String(env.VITE_DEMO_QR_URL ?? '').trim(),
};

/** The QR code for `url` as an SVG data URL, or '' if it cannot be encoded. */
export function qrDataUrl(url: string): string {
  if (!url) return '';
  try {
    const qr = qrcode(0, 'M');
    qr.addData(url);
    qr.make();
    return `data:image/svg+xml;utf8,${encodeURIComponent(qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true }))}`;
  } catch {
    return '';
  }
}
