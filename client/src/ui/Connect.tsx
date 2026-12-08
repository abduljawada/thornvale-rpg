import { useMemo } from 'react';
import { qrDataUrl } from '../demo.ts';

const URL = 'https://linkedin.com/in/ahmed-abduljawad';
const CAPTION = "Let's connect on LinkedIn";

/** A tappable LinkedIn QR, visible during play but parked at the edge of the screen. */
export function LinkedInQr() {
  const src = useMemo(() => qrDataUrl(URL), []);
  if (!src) return null;
  return (
    <a className="connect-qr" href={URL} target="_blank" rel="noreferrer" title={`${CAPTION} ${URL}`}>
      <img src={src} alt={`QR code for ${URL}`} />
      <span>{CAPTION}</span>
      <small>{URL}</small>
    </a>
  );
}
