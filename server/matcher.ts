// Pure matcher: opaque string ids, no IO. Caller acts on returned values.
export type Pair = [string, string];

export class Matcher {
  private waiting = new Set<string>(); // insertion-ordered FIFO
  private partner = new Map<string, string>(); // active pairs, both directions
  private last = new Map<string, string>(); // last partner, to block back-to-back rematch

  // Queue id; returns a pair if matched immediately. No-op if already queued/paired.
  join(id: string): Pair | null {
    if (this.waiting.has(id) || this.partner.has(id)) return null;
    // Only one candidate can be excluded (last partner), so the scan visits <= 2 entries: O(1).
    for (const w of this.waiting) {
      if (w === this.last.get(id)) continue;
      this.waiting.delete(w);
      this.partner.set(id, w).set(w, id);
      this.last.set(id, w).set(w, id);
      return [w, id];
    }
    this.waiting.add(id);
    return null;
  }

  partnerOf(id: string): string | undefined { return this.partner.get(id); }

  // Leave queue/call. Returns the abandoned partner (now idle) or null.
  leave(id: string): string | null {
    this.waiting.delete(id);
    const p = this.partner.get(id) ?? null;
    if (p !== null) { this.partner.delete(id); this.partner.delete(p); }
    return p;
  }

  // Drop the current partner and requeue.
  next(id: string): { left: string | null; pair: Pair | null } {
    const left = this.leave(id);
    return { left, pair: this.join(id) };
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
