/** Bounded FIFO for events that arrive while paused: keeps the newest `max` in arrival order (97.4). */
export class HeldQueue<T> {
  private items: T[] = [];
  dropped = 0;
  constructor(readonly max: number) {}
  push(item: T): T | undefined {
    this.items.push(item);
    if (this.items.length > this.max) { this.dropped++; return this.items.shift(); }
    return undefined;
  }
  drainAll(): T[] { const out = this.items; this.items = []; return out; }
  get size(): number { return this.items.length; }
}
