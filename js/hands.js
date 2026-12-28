/* Your hands. One rigged right hand, drawn twice (the left is its mirror image), posed by joint angles.
   Hand space: fingers point to -z, the palm faces -x, the thumb is up. */
import * as THREE from 'three';
import { geometry, material, uni as u, cube6, V3, clamp, mix, smooth } from './gfx.js';
const _a = new THREE.Matrix4(), _b = new THREE.Matrix4(), _q = new THREE.Quaternion(), Q = () => new THREE.Quaternion();
/* finger: [first joint, second, third, spread] x index, middle, ring, little; thumb: [across the palm, towards it, middle joint, last joint] */
export const POSE = {
  idle: [.34, .46, .28, .03, .44, .56, .32, .0, .54, .64, .36, -.02, .62, .66, .38, -.05, .42, .12, .20, .20],
  open: [.10, .16, .10, .10, .06, .16, .10, .0, .10, .18, .12, -.06, .16, .20, .14, -.14, -.05, -.10, .05, .05],
  dish: [.22, .26, .16, .16, .16, .26, .18, .02, .20, .28, .20, -.10, .26, .32, .22, -.24, -.10, -.05, .15, .25],
  rim: [.30, .34, .22, .10, .26, .34, .24, .0, .30, .38, .26, -.08, .36, .42, .28, -.18, .30, .55, .30, .25],
  wrap: [.42, .62, .40, .03, .46, .66, .42, .0, .52, .70, .44, -.03, .58, .72, .46, -.08, .55, .10, .20, .25],
  pinch: [.78, .62, .28, .0, .70, .78, .42, .0, .80, .90, .50, .0, .88, .95, .55, .0, .70, .20, .30, .30],
  grip: [.153, .771, .942, -.12, .114, 1.321, .762, .04, .094, 1.435, .665, .06, .087, 1.287, .829, .03, 1.211, -.347, .395, .80], // solved so that the fingers wrap the remote and the thumb rests on its keys
  point: [.12, .12, .08, .0, 1.05, 1.30, .70, .0, 1.15, 1.35, .75, .0, 1.15, 1.30, .75, .0, .75, .25, .45, .40],
};
export class Hands {
  constructor(m, map, nor, cloth, clothN) {
    const g = geometry(m), rig = m.rig, J = rig.joints.map(p => V3(...p)), ix = Object.fromEntries(rig.names.map((n, i) => [n, i])); this.J = J; const F = ['index', 'middle', 'ring', 'pinky'];
    this.ch = F.map((f, k) => { const id = ['proximal', 'intermediate', 'distal'].map(s => ix[`${f}-finger-phalanx-${s}`]), tip = ix[`${f}-finger-tip`], n = V3(...rig.rig[k].n), d = J[tip].clone().sub(J[id[0]]).normalize(); return { id, tip, n, ax: n.clone().cross(d).normalize(), pad: J[tip].clone().addScaledVector(n, -.0045).addScaledVector(V3(...rig.rig[k].d), .002) }; });
    { const id = ['thumb-metacarpal', 'thumb-phalanx-proximal', 'thumb-phalanx-distal'].map(n => ix[n]), tip = ix['thumb-tip'], n = V3(...rig.rig[4].n), d = V3(...rig.rig[4].d); this.th = { id, tip, n, ax: n.clone().cross(d).normalize(), pad: J[tip].clone().addScaledVector(n, -.006).addScaledVector(d, .003) }; }
    const p = g.attributes.aP, v = V3(); let px = 9; for (let i = 0; i < p.count; i++) { v.set(p.getX(i), p.getY(i), p.getZ(i)).multiplyScalar(m.k); v.x += m.lo[0]; v.y += m.lo[1]; v.z += m.lo[2]; if (Math.abs(v.y + .012) < .012 && Math.abs(v.z + .004) < .012) px = Math.min(px, v.x); } this.palm = V3(px, -.012, -.006); this.wrist = J[ix.wrist].clone();
    this.solvePinch(); const sl = this.sleeve(); this.h = [1, -1].map(s => {
      const bones = Array.from({ length: 25 }, () => new THREE.Matrix4()), cube = cube6(), skin = material('SKIN SKINC', { uLo: u(V3(...m.lo)), uK: u(m.k), uC: u(map), uN: u(nor), uBone: u(bones), uCube: u(cube), uTint: u(new THREE.Color(.80, .74, .70)) }, { F0: '.028', SPECK: '.8', NSCALE: '1.5', PATK: '.25' }), cl = material('PROP TWO', { uLo: u(V3()), uK: u(1), uC: u(cloth), uN: u(clothN), uCube: u(cube), uTint: u(new THREE.Color('#a8481c')) }, { F0: '.02', SPECK: '.25', ENVK: '.4', PATK: '.25', NSCALE: '2.' });
      const o = new THREE.Group(), hand = new THREE.Mesh(g, skin), sleeve = new THREE.Mesh(sl, cl); hand.frustumCulled = sleeve.frustumCulled = false; sleeve.position.copy(this.wrist); o.add(hand, sleeve); o.visible = false; return { o, hand, sleeve, bones, cube, s, p: V3(.24, -.5, -.36), q: Q(), pose: [...POSE.idle], M: new THREE.Matrix4() }; });
  }
  sleeve() { // a rust-coloured cuff and sleeve with soft folds
    const nu = 72, nv = 46, P = [], U = [], I = [], ln = .46; for (let j = 0; j <= nv; j++) { const t = Math.pow(j / nv, 1.25), z = -.006 + t * ln, cuff = z < .046; for (let i = 0; i <= nu; i++) { const a = i / nu * 6.2832, f = cuff ? 0 : smooth(.046, .09, z), r = (cuff ? .0385 + .0016 * smooth(0, .004, z + .006) * smooth(.050, .044, z) : .041 + .024 * smooth(.04, .42, z)) + f * (.0030 * Math.sin(z * 62 + Math.sin(a * 2 + 1) * 1.8) + .0022 * Math.sin(z * 118 + a * 3 + Math.sin(z * 30) * 2) + .0018 * Math.sin(a * 5 + z * 24)) - (z > .044 && z < .051 ? .0022 : 0); P.push(Math.cos(a) * r * .92, Math.sin(a) * r * 1.05, z); U.push(i / nu * 2.2, z * 6); if (i < nu && j < nv) { const k = j * (nu + 1) + i; I.push(k, k + nu + 1, k + nu + 2, k, k + nu + 2, k + 1); } } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); const n = g.attributes.normal; for (let j = 0; j <= nv; j++) { const a = j * (nu + 1), b = a + nu; for (const k of ['x', 'y', 'z']) { const G = 'get' + k.toUpperCase(), W = 'set' + k.toUpperCase(), m = (n[G](a) + n[G](b)) / 2; n[W](a, m); n[W](b, m); } }
    const A = (src, c, w) => { const o = new Float32Array(src.count * c).fill(w); for (let i = 0; i < src.count; i++) for (let k = 0; k < 3; k++) o[i * c + k] = src.array[i * 3 + k]; return new THREE.BufferAttribute(o, c); }; const o = new THREE.BufferGeometry(); o.setIndex(I); o.setAttribute('aP', A(g.attributes.position, 4, 0)); o.setAttribute('aN', A(n, 4, 1)); o.setAttribute('aU', new THREE.Float32BufferAttribute(U, 2)); o.boundingSphere = new THREE.Sphere(V3(), 1); return o;
  }
  bend(pose, out) { // joint angles -> bone matrices
    const { J } = this, turn = (m, at, ax, a) => { _a.makeTranslation(at.x, at.y, at.z); m.multiply(_a).multiply(_b.makeRotationAxis(ax, a)); return m.multiply(_a.makeTranslation(-at.x, -at.y, -at.z)); }; for (const m of out) m.identity();
    this.ch.forEach((c, k) => { const m = new THREE.Matrix4(), q = pose; turn(m, J[c.id[0]], c.n, q[k * 4 + 3]); for (let j = 0; j < 3; j++) { turn(m, J[c.id[j]], c.ax, q[k * 4 + j]); out[c.id[j]].copy(m); } out[c.tip].copy(m); });
    const t = this.th, m = new THREE.Matrix4(); turn(m, J[t.id[0]], Hands.Z, pose[16]); turn(m, J[t.id[0]], t.ax, pose[17]); out[t.id[0]].copy(m); turn(m, J[t.id[1]], t.ax, pose[18]); out[t.id[1]].copy(m); turn(m, J[t.id[2]], t.ax, pose[19]); out[t.id[2]].copy(m); out[t.tip].copy(m); return out;
  }
  solvePinch() { // let the thumb find the index finger
    const bones = Array.from({ length: 25 }, () => new THREE.Matrix4()), P = POSE.pinch, a = V3(), b = V3(), cost = p => { this.bend(p, bones); a.copy(this.ch[0].pad).applyMatrix4(bones[this.ch[0].tip]); b.copy(this.th.pad).applyMatrix4(bones[this.th.tip]); return Math.abs(a.distanceTo(b) - .007) + .004 * Math.abs(p[19] - .3) + .004 * Math.abs(p[18] - .3); }; let best = cost(P), cur = [...P], r = 1; const rnd = () => { r = (r * 16807) % 2147483647; return r / 2147483647 - .5; }; for (let i = 0; i < 700; i++) { const q = [...cur], k = .5 * (1 - i / 700) + .02; for (const j of [16, 17, 18, 19]) q[j] = clamp(q[j] + rnd() * k, j < 18 ? -.3 : 0, j === 16 ? 1.5 : 1.0); for (const j of [0, 1]) q[j] = clamp(q[j] + rnd() * k * .4, .4, 1.1); const c = cost(q); if (c < best) { best = c; cur = q; } }
    for (let i = 0; i < 20; i++) P[i] = cur[i]; cost(P); this.pin = a.clone().add(b).multiplyScalar(.5); this.gap = a.distanceTo(b);
  }
  /* move a hand towards a target given in camera space (written for the right hand) */
  move(k, dt, p, q, pose, rate, cam, probes, shake = 0, t = 0) {
    const h = this.h[k], f = 1 - Math.exp(-dt * rate), fp = 1 - Math.exp(-dt * Math.min(rate, 16)); h.p.lerp(p, f); h.q.slerp(q, f); for (let i = 0; i < 20; i++) h.pose[i] += (pose[i] - h.pose[i]) * fp; const ps = shake ? h.pose.map((v, i) => v + shake * .10 * Math.sin(t * (7 + i % 5) + i * 1.7)) : h.pose; this.bend(ps, h.bones); const s = h.s, o = h.o;
    // the forearm leads back to an elbow just out of view
    const wr = V3().copy(this.wrist).applyQuaternion(h.q).add(h.p), el = V3(.30, -.56, .06).sub(wr).normalize().applyQuaternion(_q.copy(h.q).invert()); _q.setFromUnitVectors(Hands.Z, el); const ang = 2 * Math.acos(clamp(_q.w, -1, 1)); if (ang > .95) _q.slerp(Hands.I, 1 - .95 / ang); h.sleeve.quaternion.copy(_q);
    o.position.set(h.p.x * s, h.p.y, h.p.z).applyQuaternion(cam.quaternion).add(cam.position); o.quaternion.copy(cam.quaternion).multiply(_q.set(h.q.x, h.q.y * s, h.q.z * s, h.q.w)); o.scale.set(s, 1, 1); o.updateMatrixWorld(true); probes.at(o.position, h.cube);
  }
  point(k, v, out) { return out.copy(v).applyMatrix4(this.h[k].o.matrixWorld); }
}
Hands.Z = V3(0, 0, 1); Hands.I = Q();
/* a hand turned so that its palm looks along n and its fingers point along f (camera space, right hand) */
export function facing(n, f, out) { const x = n.clone().normalize().negate(), z = f.clone().negate(); z.addScaledVector(x, -z.dot(x)).normalize(); const y = z.clone().cross(x); return out.setFromRotationMatrix(_a.makeBasis(x, y, z)); }
