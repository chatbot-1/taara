export interface Sample { offset: number; rtt: number }

/**
 * NTP-style clock sync. Slow round trips are the ones that got stuck in a
 * queue, so only the fastest few are trusted.
 */
export class ClockSync {
  private samples: Sample[] = [];
  /** Used until fresh samples arrive after a reset, so time never jumps back to zero. */
  private held = 0;
  private known = false;
  constructor(private readonly keep = 40) {}

  add(t0: number, serverTime: number, t1: number): void {
    const rtt = t1 - t0;
    if (!Number.isFinite(serverTime) || !(rtt >= 0)) return;
    this.samples.push({ rtt, offset: serverTime - (t0 + t1) / 2 });
    this.known = true;
    if (this.samples.length > this.keep) this.samples.shift();
  }

  /** False until the first reply: before that, server time is a guess. */
  get ready(): boolean { return this.known; }

  get size(): number { return this.samples.length; }

  private best(): Sample[] {
    return [...this.samples].sort((a, b) => a.rtt - b.rtt).slice(0, 5);
  }

  /** Add this to local time to get server time. */
  get offset(): number {
    const b = this.best().map((s) => s.offset).sort((x, y) => x - y);
    return b.length ? b[Math.floor(b.length / 2)]! : this.held;
  }

  /** Worst-case error in ms: half of the fastest round trip. */
  get errorMs(): number {
    return this.samples.length ? this.best()[0]!.rtt / 2 : Infinity;
  }

  reset(): void { this.held = this.offset; this.samples = []; }
}
