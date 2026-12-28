/* What the body is doing. Every bite adds to a plant's level; the level sets how soon it starts, how long it lasts and which
   effects appear at all. Several plants can overlap. */
import { PLANTS, FX } from './plants.js';
import { clamp, smooth, mix } from './gfx.js';
export class Trip {
  constructor() { this.on = new Map(); this.v = Object.fromEntries(FX.map(k => [k, 0])); this.gentle = 1; this.length = 1; this.sum = 0; this.t = 0; this.eased = { ...this.v }; this.onsay = null; this.onend = null; }
  eat(id, amount) { let d = this.on.get(id); if (!d) this.on.set(id, d = { id, p: PLANTS[id], total: 0, level: 0, phase: 0, t: 0, e: 0, lag: [], said: new Set(), next: 6 });
    if (d.phase === 0) { d.total += amount; d.level = d.total; } else d.lag.push([this.t + 16 * this.length, amount]); // later bites take their own time to arrive
    this.plan(d); if (!d.said.has('t')) { d.said.add('t'); this.line(d, 't'); } }
  plan(d) { const [a, b, c, e] = d.p.times, l = clamp(d.level / 5, 0, 1.4), k = this.length; d.len = [a * (1.2 - .5 * Math.min(l, 1)) * k, b * k, c * (.55 + .75 * l) * k, e * (.8 + .5 * l) * k]; }
  stop() { for (const d of this.on.values()) { if (d.phase < 3) { d.phase = 3; d.t = 0; d.from = d.e; } d.len[3] = 5; d.quiet = true; d.lag = []; } }
  line(d, when, exact) { const L = d.p.lines; for (let i = 0; i < L.length; i++) if (L[i][0] === when && !d.said.has(i) && L[i][1] <= d.level + .01) { d.said.add(i); this.onsay?.(d.id, i, L[i][2], when); return true; } return false; }
  step(dt) {
    this.t += dt; const v = this.v; for (const k of FX) v[k] = 0; let strongest = null, best = 0;
    for (const d of [...this.on.values()]) {
      for (const q of d.lag) if (q[0] <= this.t && q[1]) { d.total += q[1]; q[1] = 0; if (d.phase === 3) { d.phase = 1; d.t = d.len[1] * smooth(0, 1, d.e) * .8; } this.plan(d); } d.lag = d.lag.filter(q => q[1]); d.level += clamp(d.total - d.level, -dt * .08, dt * .08);
      d.t += dt; const [a, b, c, e] = d.len, wave = .5 + .5 * Math.sin(this.t * .21 + d.id.length), n = d.phase === 0 ? a : d.phase === 1 ? b : d.phase === 2 ? c : e, q = clamp(d.t / n, 0, 1);
      d.e = d.phase === 0 ? .05 * q * q : d.phase === 1 ? .05 + .95 * smooth(0, 1, q) * (1 - .28 * wave * (1 - q)) : d.phase === 2 ? 1 - .16 * wave * smooth(0, .1, q) : (d.from ?? 1) * (1 - smooth(0, 1, q)) * (1 - .25 * wave * smooth(0, .3, q) * (1 - q));
      if (!d.quiet) { // thoughts: one while nothing happens, a few on the way up, the rest spread over the peak
        const pick = [['n', [.42, .8]], ['o', [.10, .55]], ['p', null], ['d', [.45]]][d.phase], total = d.p.lines.filter(l => l[0] === 'p' && l[1] <= d.level + .01).length, at = pick[1] || Array.from({ length: total }, (_, i) => .03 + .92 * i / Math.max(total, 1)); d.n ||= [0, 0, 0, 0]; if (d.n[d.phase] < at.length && q > at[d.n[d.phase]]) { d.n[d.phase]++; this.line(d, pick[0]); } }
      if (q >= 1) { if (d.phase === 3) { this.on.delete(d.id); if (!d.quiet) this.line(d, 'a'); this.onend?.(d); continue; } if (d.phase === 2) d.from = d.e; d.phase++; d.t = 0; }
      const s = d.e * (d.phase === 0 ? 1 : 1); if (d.e > best) { best = d.e; strongest = d; }
      for (const [k, [w, lo, hi]] of Object.entries(d.p.fx)) { const x = clamp((d.level - lo) / (hi - lo), 0, 1); if (x > 0) v[k] = 1 - (1 - v[k]) * (1 - clamp(w * Math.pow(x, .75) * s, 0, 1)); }
    }
    const g = this.gentle; for (const k of FX) { let x = v[k]; if (g < 1) x *= ['pulse', 'shadow', 'stutter', 'grain', 'vbuzz', 'dbl', 'fold'].includes(k) ? .25 : .6; v[k] = x; this.eased[k] += (x - this.eased[k]) * Math.min(1, dt * 2.5); }
    this.main = strongest; this.sum = best; return this.eased;
  }
}
