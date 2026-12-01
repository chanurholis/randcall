/** One JSON line per event on stdout. Never pass IPs, deviceIds, SDP, chat or secrets. */
export function log(level: 'info' | 'error', msg: string, extra: object = {}) {
  if (process.env.LOG_LEVEL === 'silent' || process.env.NODE_ENV === 'test' || process.env.NODE_TEST_CONTEXT) return;
  console.log(JSON.stringify({ ts: new Date().toISOString(), level, msg, ...extra }));
}
