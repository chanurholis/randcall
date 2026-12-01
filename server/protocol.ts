export type Msg =
  | { t: 'join'; consent: true; lang?: string; country?: string; deviceId?: string }
  | { t: 'signal'; matchId: string; data: unknown }
  | { t: 'next'; matchId: string }
  | { t: 'report'; matchId: string; reason: string }
  | { t: 'leave' };

const str = (v: unknown) => typeof v === 'string' && v.length > 0 && v.length < 256;

const code = (v: unknown) => v === undefined || (typeof v === 'string' && /^[A-Za-z]{2}$/.test(v));

/** Parse and validate a client message; null if malformed. */
export function parse(raw: string): Msg | null {
  let m: any;
  try { m = JSON.parse(raw); } catch { return null; }
  if (!m || typeof m !== 'object') return null;
  switch (m.t) {
    case 'join': return m.consent === true && code(m.lang) && code(m.country) && (m.deviceId === undefined || (typeof m.deviceId === 'string' && m.deviceId.length <= 64)) ? m : null;
    case 'signal': return str(m.matchId) && m.data !== undefined ? m : null;
    case 'next': return str(m.matchId) ? m : null;
    case 'report': return str(m.matchId) && str(m.reason) ? m : null;
    case 'leave': return m;
    default: return null;
  }
}
