/* From rendered room to eye: glow, the trip's lens, then film-like colour. */
import * as THREE from 'three';
import { uni as u, PATTERN, S } from './gfx.js';
const QUAD = 'out vec2 uv; void main() { uv = vec2(gl_VertexID << 1 & 2, gl_VertexID & 2); gl_Position = vec4(uv * 2. - 1., 0., 1.); }';
const pass = (fs, uniforms) => new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: 'precision highp float; ' + QUAD, fragmentShader: 'precision highp float; in vec2 uv; out vec4 O;\n' + fs, uniforms, depthTest: false, depthWrite: false });
export const P = Object.fromEntries('wave trail kal sat hue chroma bloom dbl tunnel fold pulse dim warm cold grain film pat lids cev glitch'.split(' ').map(k => [k, u(0)]));
const common = `uniform float uTime, uAsp, ${Object.keys(P).map(k => 'f_' + k).join(', ')}; uniform int uPatId; uniform vec3 uPatA, uPatB;\n`;
export class Post {
  constructor(r) {
    this.r = r; this.cam = new THREE.Camera(); this.sc = new THREE.Scene(); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3)); this.q = new THREE.Mesh(g); this.q.frustumCulled = false; this.sc.add(this.q);
    const H = { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false }; this.scene = new THREE.WebGLRenderTarget(4, 4, { ...H, depthBuffer: true, samples: 4 }); this.a = new THREE.WebGLRenderTarget(4, 4, H); this.b = new THREE.WebGLRenderTarget(4, 4, H); this.mips = [0, 1, 2, 3, 4].map(() => new THREE.WebGLRenderTarget(4, 4, H)); this.ups = [0, 1, 2, 3].map(() => new THREE.WebGLRenderTarget(4, 4, H));
    const F = Object.fromEntries(Object.entries(P).map(([k, v]) => ['f_' + k, v])); this.U = { ...F, uTime: S.uTime, uAsp: u(1), uPatId: S.uPatId, uPatA: S.uPatA, uPatB: S.uPatB, tS: u(null), tB: u(null), tP: u(null), tC: u(null), tEnv: u(null), uExp: u(3.2), uSeed: u(0), uFresh: u(1) };
    this.down = pass('uniform sampler2D t; uniform vec2 px; uniform float k; void main() { vec3 c = texture(t, uv).rgb * 4.; for (int i = 0; i < 4; i++) { vec2 o = vec2(i & 1, i >> 1) * 2. - 1.; c += texture(t, uv + o * px).rgb * 2. + texture(t, uv + o.xy * vec2(1., 0.) * px * 2.).rgb * .5 + texture(t, uv + o.xy * vec2(0., 1.) * px * 2.).rgb * .5; } c /= 16.; if (k > 0.) { float l = max(c.r, max(c.g, c.b)); c *= smoothstep(k * .25, k, l); c = min(c, 12.); } O = vec4(c, 1.); }', { t: u(null), px: u(new THREE.Vector2()), k: u(0) });
    this.up = pass('uniform sampler2D t, t2; uniform vec2 px; void main() { vec3 c = vec3(0.); for (int y = -1; y < 2; y++) for (int x = -1; x < 2; x++) c += texture(t2, uv + vec2(x, y) * px).rgb * (x == 0 ? 2. : 1.) * (y == 0 ? 2. : 1.); O = vec4(texture(t, uv).rgb + c / 16. * .85, 1.); }', { t: u(null), t2: u(null), px: u(new THREE.Vector2()) });
    this.lens = pass(common + /* glsl */`uniform sampler2D tS, tB, tP, tEnv; uniform float uFresh;
${PATTERN}
vec3 S_(vec2 p) { vec2 q = p / vec2(uAsp, 1.) + .5; q = 1. - abs(1. - mod(q, 2.)); return texture(tS, q).rgb; }
void main() {
  float t = uTime; vec2 p = (uv - .5) * vec2(uAsp, 1.), p0 = p; float r = length(p);
  if (f_wave > .001) { vec2 w = vec2(sin(p.y * 6. + t * .9 + sin(p.x * 3. + t * .5)), cos(p.x * 5. - t * .8 + sin(p.y * 4. - t * .3))); p += f_wave * .017 * w * (.4 + r); }
  if (f_fold > .001) { // pages: the view is cut into strips that slide and turn past each other
    float a = .35 + .5 * sin(t * .17); vec2 d = vec2(cos(a), sin(a)), e = vec2(-d.y, d.x); float n = mix(2.5, 8., f_fold), s = dot(p, d) * n + t * .30, c = floor(s), f = fract(s), g = smoothstep(0., .12, f) * smoothstep(1., .88, f), k = f_fold * smoothstep(-.4, .7, sin(t * .37 + c * .9)); p += e * (h21(vec2(c, 3.)) - .5) * .55 * k * g; p += d * (.5 - f) / n * 1.7 * k * g; }
  float fr = 1.; if (f_glitch > .001) { float row = floor(p.y * 26.); p.x += (h21(vec2(row, floor(t * 11.))) - .5) * .05 * f_glitch; }
  vec2 co = p0 * r * f_chroma * .055 + vec2(.0012, 0.) * f_chroma; vec3 c = f_chroma > .001 ? vec3(S_(p + co).r, S_(p).g, S_(p - co).b) : S_(p);
  if (f_dbl > .001) { vec2 d = vec2(.030 + .010 * sin(t * .5), .008 * sin(t * .33)) * f_dbl; c = mix(c, .5 * (S_(p + d) + S_(p - d)), min(1., f_dbl * 1.6)); }
  if (f_kal > .001) { // the room repeats round the point you look at
    float sg = 6.28318 / (6. + 2. * floor(f_kal * 2.)), a = atan(p.y, p.x) + t * .045; a = abs(mod(a, sg) - sg * .5) + .35 * sin(t * .11); vec2 k = r * (.95 + .12 * sin(t * .23)) * vec2(cos(a), sin(a)); float m = f_kal * smoothstep(mix(.75, .02, f_kal), mix(1.1, .38, f_kal), r + .10 * sin(atan(p0.y, p0.x) * 6. + t * .4)); vec3 q = S_(k); c = mix(c, q * 1.15, m); }
  vec3 b = texture(tB, uv).rgb; c += b * (.10 + .55 * f_bloom);
  if (f_film > .001) { // a life, projected: frames of rooms sliding by on old film
    vec2 q = p0 * vec2(.9, 1.) * 1.15; q.y += t * .42 + .004 * sin(t * 40.); float fr = floor(q.y / .62), fy = fract(q.y / .62); vec2 g = vec2(q.x / .84 + .5, (fy - .06) / .88); float in_ = smoothstep(0., .02, g.x) * smoothstep(1., .98, g.x) * smoothstep(0., .03, g.y) * smoothstep(1., .97, g.y); vec2 e = vec2(fract(h21(vec2(fr, 1.)) + (g.x - .5) * .16 + t * .012), .40 + (g.y - .5) * .24 + .05 * h21(vec2(fr, 5.))); vec3 m = textureLod(tEnv, e, 2.2).rgb; m = m * m * 4.; float l = dot(m, vec3(.35, .5, .15)); m = vec3(1., .74, .42) * l * 1.6 * (.8 + .2 * sin(t * 31.)); float hole = step(abs(abs(q.x) - .475), .018) * step(.25, abs(fract(q.y / .155) - .5)); float scr = step(.996, h21(vec2(floor(q.x * 260.), floor(t * 9.)))) * .25; m = m * in_ + vec3(1., .8, .5) * (hole * .7 + scr * in_); c = mix(c, c * .25 + m * .55, f_film * .85 * smoothstep(1.1, .3, r)); }
  if (f_trail > .001 || f_kal > .001) { vec2 q = p0 * (1. - .006 * f_kal - .0015 * f_trail) * rot(.004 * f_kal * sin(t * .1)); vec3 v = texture(tP, q / vec2(uAsp, 1.) + .5).rgb; float k = f_trail * uFresh; c = mix(c, max(c, v * .975), min(1., k * 1.25)); c = mix(c, v, k * .62); }
  O = vec4(max(c, 0.), 1.); }`, { ...this.U });
    this.final = pass(common + /* glsl */`uniform sampler2D tC, tB; uniform float uExp, uSeed;
${PATTERN}
vec3 agx(vec3 c) { // AgX, the polynomial fit by Benjamin Wrensch
  c = mat3(.842479, .0423283, .0423757, .0784336, .878469, .0784336, .0792237, .0791661, .879142) * c; c = clamp((log2(max(c, 1e-6)) + 12.47393) / 16.5, 0., 1.); vec3 a = c * c, b = a * a; c = 15.5 * b * a - 40.14 * b * c + 31.96 * b - 6.868 * a * c + .4298 * a + .1191 * c - .00232; float l = dot(c, vec3(.2126, .7152, .0722)); c = pow(max(c, 0.), vec3(1.12)); c = l + (c - l) * 1.32; return mat3(1.19688, -.0528969, -.0529716, -.0980209, 1.15190, -.0980434, -.0990297, -.0989612, 1.15107) * c; }
vec3 hue(vec3 c, float a) { float s = sin(a), k = cos(a); const vec3 e = vec3(.57735); return c * k + cross(e, c) * s + e * dot(e, c) * (1. - k); }
void main() {
  float t = uTime; vec2 p = (uv - .5) * vec2(uAsp, 1.); float r = length(p); vec3 c = texture(tC, uv).rgb * uExp;
  c *= 1. + f_pulse * .22 * sin(t * 2.1) * (.6 + .4 * sin(t * .37)); c *= 1. - .55 * f_dim; c *= mix(1., smoothstep(1.05 - .45 * f_tunnel, .12, r), f_tunnel * .92); c *= 1. - .30 * smoothstep(.35, 1.15, r);
  c = mix(c, c * vec3(1.18, 1.02, .72) + vec3(.020, .011, .002) * f_warm, f_warm * .75); c = mix(c, dot(c, vec3(.3, .6, .1)) * vec3(.72, .92, 1.) * .9, f_cold * .55);
  float l0 = dot(c, vec3(.3, .6, .1)); if (f_hue > .001) c = max(hue(c, f_hue * 2.3 * (fb(p * 2.1 + vec2(t * .06, -t * .04)) * 2. - 1. + .45 * sin(t * .19 + log2(l0 + .02) * .7))), 0.); if (f_pat > .001) { float s = fb(p * 1.6 - t * .05) + log2(l0 + .02) * .10; vec3 m = l0 * (.35 + 1.5 * iris(s * 1.4 + t * .03)); c = mix(c, m, f_pat * .42 * smoothstep(.30, .75, fb(p * 1.1 + 7. + t * .05) + .18 * r) * smoothstep(1.6, .3, l0)); } // colour pools and drifts, it does not simply turn c = max(l0 + (c - l0) * (1. + .75 * f_sat), 0.); c *= 1. + .12 * f_sat;
  if (f_lids > .001) { // behind closed eyes
    vec3 k = weave(uPatId, p * (1.1 + .3 * sin(t * .13)) * rot(t * .03) + .3 * vec2(sin(t * .11), t * .05), t * 1.4), k2 = weave(0, p * 1.4 - t * .02, t); float a = atan(p.y, p.x) + t * .06, sg = 1.0472; a = abs(mod(a, sg) - sg * .5); vec3 k3 = weave(uPatId, r * vec2(cos(a), sin(a)) * 1.6 - vec2(t * .10, 0.), t * 1.2); vec3 d = vec3(.055, .014, .008) * (.6 + .8 * fb(p * 2. + t * .1)); d += (mix(uPatA, uPatB, k.y) * iris(k.y * .4 + r - t * .07) * k.x * .55 + mix(uPatB, uPatA, k3.y) * iris(r * 1.5 - t * .1) * k3.x * .9 * smoothstep(.2, .8, f_cev)) * f_cev * smoothstep(1.2, .1, r); d += iris(k2.y + t * .05) * k2.x * .08 * f_cev; float lid = smoothstep(.02, .10, abs(uv.y - .46 - .10 * (1. - 4. * (uv.x - .5) * (uv.x - .5)) * (uv.y > .46 ? 1. : -1.) * (1. - f_lids)) - .62 * (1. - f_lids)); c = mix(c, d, max(lid, smoothstep(.75, 1., f_lids))); }
  c = agx(c); float g = h21(gl_FragCoord.xy * .37 + uSeed) - .5; c += g * (.022 + .16 * f_grain) * (1. - .5 * c); O = vec4(clamp(c, 0., 1.), 1.); }`, { ...this.U });
  }
  size(w, h) { this.scene.setSize(w, h); this.a.setSize(w, h); this.b.setSize(w, h); this.w = w; this.h = h; this.U.uAsp.value = w / h; let x = w, y = h; this.mips.forEach((m, i) => { x = Math.max(2, x >> 1); y = Math.max(2, y >> 1); m.setSize(x, y); this.ups[i]?.setSize(x, y); }); this.U.uFresh.value = 0; }
  run(m, to) { this.q.material = m; this.r.setRenderTarget(to); this.r.render(this.sc, this.cam); }
  frame() {
    const d = this.down.uniforms; let src = this.scene.texture, w = this.w, h = this.h; this.mips.forEach((m, i) => { d.t.value = src; d.px.value.set(1 / w, 1 / h); d.k.value = i ? 0 : .55; this.run(this.down, m); src = m.texture; w = m.width; h = m.height; });
    let hi = this.mips[4]; const q = this.up.uniforms; for (let i = 3; i >= 0; i--) { q.t.value = this.mips[i].texture; q.t2.value = hi.texture; q.px.value.set(1 / hi.width, 1 / hi.height); this.run(this.up, this.ups[i]); hi = this.ups[i]; }
    this.U.tS.value = this.scene.texture; this.U.tB.value = hi.texture; this.U.tP.value = this.b.texture; this.run(this.lens, this.a); this.U.tC.value = this.a.texture; this.U.uSeed.value = Math.random() * 60; this.show();[this.a, this.b] = [this.b, this.a]; this.U.uFresh.value = 1;
  }
  show() { this.run(this.final, null); }
}
