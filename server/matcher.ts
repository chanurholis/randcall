// Pure matcher: opaque string ids, no IO. Caller acts on returned values.
export type Pair = [string, string];
export type Pref = { lang?: string; country?: string };
type E = { pref: Pref; since: number };
export const FALLBACK_MS = 10_000;

export class Matcher {
  private waiting = new Map<string, { pref: Pref; since: number }>(); // insertion-ordered FIFO
  private partner = new Map<string, string>(); // active pairs, both directions
  private last = new Map<string, string>(); // last partner, to block back-to-back rematch

  private now: () => number;
  constructor(now: () => number = Date.now) { this.now = now; }

  // Preference = same lang/country as the other side's own (a side's pref is also its own attributes).
  // A side's pref stops applying after FALLBACK_MS in queue.
  private ok(x: E, y: E, t: number) {
    const f = (a: E, b: E) => t - a.since >= FALLBACK_MS || ((!a.pref.lang || a.pref.lang === b.pref.lang) && (!a.pref.country || a.pref.country === b.pref.country));
    return f(x, y) && f(y, x);
  }

  private pair(a: string, b: string) { // a = earlier waiter
    this.waiting.delete(a); this.waiting.delete(b);
    this.partner.set(a, b).set(b, a);
    this.last.set(a, b).set(b, a);
    return [a, b] as Pair;
  }

  // Queue id; returns a pair if matched immediately. No-op if already queued/paired.
  join(id: string, pref: Pref = {}): Pair | null {
    if (this.waiting.has(id) || this.partner.has(id)) return null;
    const t = this.now(), me = { pref, since: t };
    // ponytail: scan is O(queue) only while prefs block matches; index by lang if queues get long.
    for (const [w, e] of this.waiting) {
      if (w !== this.last.get(id) && this.ok(me, e, t)) return this.pair(w, id);
    }
    this.waiting.set(id, me);
    return null;
  }

  // Pair waiters whose fallback has expired; call periodically. ponytail: O(n^2) worst case, fine for small queues.
  tick(): Pair[] {
    const t = this.now(), out: Pair[] = [];
    for (const [a, ea] of [...this.waiting]) {
      if (!this.waiting.has(a)) continue;
      for (const [b, eb] of this.waiting) {
        if (b !== a && b !== this.last.get(a) && this.ok(ea, eb, t)) { out.push(this.pair(a, b)); break; }
      }
    }
    return out;
  }

  get queued() { return this.waiting.size; }
  partnerOf(id: string): string | undefined { return this.partner.get(id); }

  // Leave queue/call. Returns the abandoned partner (now idle) or null.
  leave(id: string): string | null {
    this.waiting.delete(id);
    const p = this.partner.get(id) ?? null;
    if (p !== null) { this.partner.delete(id); this.partner.delete(p); }
    return p;
  }

  // Drop the current partner and requeue.
  next(id: string, pref: Pref = {}): { left: string | null; pair: Pair | null } {
    const left = this.leave(id);
    return { left, pair: this.join(id, pref) };
  }

  // Same as leave, plus forget history so the maps don't grow.
  disconnect(id: string): string | null {
    const p = this.leave(id);
    const l = this.last.get(id);
    this.last.delete(id);
    if (l !== undefined && this.last.get(l) === id) this.last.delete(l);
    return p;
  }
}
