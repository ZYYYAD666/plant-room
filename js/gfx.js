/* Loading, materials and lighting. Light was baked in three layers (lamps, candles, television) that the shader mixes live. */
import * as THREE from 'three';
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), mix = (a, b, t) => a + (b - a) * t, smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const u = v => ({ value: v });

/* ── files ── */
export const loader = { got: 0, total: 27e6, on: null };
async function bytes(url) {
  const r = await fetch(url); if (!r.ok) throw new Error(url + ' ' + r.status); if (!r.body) return new Uint8Array(await r.arrayBuffer());
  const rd = r.body.getReader(), parts = []; let n = 0; for (; ;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; loader.got += value.length; loader.on?.(); }
  const out = new Uint8Array(n); n = 0; for (const p of parts) { out.set(p, n); n += p.length; } return out;
}
export const json = async url => JSON.parse(new TextDecoder().decode(await bytes(url)));
async function picture(url) { const src = URL.createObjectURL(new Blob([await bytes(url)], { type: 'image/jpeg' })), im = new Image(); im.src = src; await im.decode(); URL.revokeObjectURL(src); return im; }
export async function tex(url, { srgb = false, wrap = THREE.RepeatWrapping, aniso = 4 } = {}) { const t = new THREE.Texture(await picture(url)); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.wrapS = t.wrapT = wrap; t.anisotropy = aniso; t.needsUpdate = true; return t; }
export async function texArray(urls, size, srgb) {
  const px = new Uint8Array(size * size * 4 * urls.length), c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d', { willReadFrequently: true }); g.setTransform(1, 0, 0, -1, 0, size);
  const ims = await Promise.all(urls.map(picture)); ims.forEach((im, k) => { g.drawImage(im, 0, 0, size, size); px.set(g.getImageData(0, 0, size, size).data, k * size * size * 4); });
  const t = new THREE.DataArrayTexture(px, size, size, urls.length); t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; t.onUpdate = () => { t.source.data.data = null; }; return t;
}
const TYPES = { u16: Uint16Array, u32: Uint32Array, i8: Int8Array, u8: Uint8Array }, NAMES = { p: 'aP', n: 'aN', u: 'aU', l: 'aL', c: 'aC', x: 'aX', j: 'aJ', w: 'aW' };
export function geometry(m) { // unpack one mesh from its base64 block
  const s = atob(m.data), b = new Uint8Array(s.length); for (let i = 0; i < b.length; i++) b[i] = s.charCodeAt(i); m.data = null; const g = new THREE.BufferGeometry(); let far = 0;
  for (const [k, [t, comps, norm, off, n]] of Object.entries(m.at)) { const a = new TYPES[t](b.buffer, off, n); if (k === 'i') g.setIndex(new THREE.BufferAttribute(a, 1)); else g.setAttribute(NAMES[k], new THREE.BufferAttribute(a, comps, !!norm)); if (k === 'p') for (let i = 0; i < n; i += 4) far = Math.max(far, a[i], a[i + 1], a[i + 2]); }
  const p = m.at.p, A = new Uint16Array(b.buffer, p[3], p[4]), hi = [0, 0, 0]; for (let i = 0; i < A.length; i += 4) for (let j = 0; j < 3; j++) hi[j] = Math.max(hi[j], A[i + j]); const h = hi.map(v => v * m.k / 2); g.boundingSphere = new THREE.Sphere(V3(...m.lo.map((v, j) => v + h[j])), Math.hypot(...h) * 1.15 + .05); g.boundingBox = new THREE.Box3(V3(...m.lo), V3(...m.lo.map((v, j) => v + 2 * h[j]))); return g;
}

/* ── one shader for everything solid ── */
export const NL = 7; // point lights that make highlights, per room
export const S = { uTime: u(0), uSway: u(0), uLamp: u(new THREE.Vector2(1, 1)), uCandle: u(1), uTv: u(new THREE.Color(0, 0, 0)), uEye: u(V3()), uLights: u(Array.from({ length: NL * 2 }, () => new THREE.Vector4(0, -9, 0, 0))), uScreen: u(new THREE.Vector4()), uScreenZ: u(new THREE.Vector2()), uEnvL: u(null), uEnvS: u(null), uBoxL: u([V3(), V3()]), uBoxS: u([V3(), V3()]), uDoorX: u(2.67),
  uBreathe: u(0), uMelt: u(0), uFold: u(0), uFlow: u(0), uPat: u(0), uPatId: u(0), uPatA: u(new THREE.Color()), uPatB: u(new THREE.Color()), uGlow: u(0) };
export const LAMPC = [1, .60, .27], CANDC = [1, .47, .16];
const VERT = /* glsl */`
precision highp float; uniform mat4 modelMatrix, viewMatrix, projectionMatrix; uniform vec3 uLo, uEye; uniform float uK, uTime, uBreathe, uMelt, uFold;
in vec4 aP; in vec4 aN; in vec2 aU; out vec3 vR; out vec3 vW, vN; out vec2 vU; out float vA;
#ifdef BAKED
in vec2 aL; out vec2 vL;
#endif
#ifdef SHELL
in vec4 aC, aX; out vec4 vC; out vec3 vX; flat out float vLay;
#endif
#ifdef PLANT
in vec4 aX; out float vT;
#endif
#ifdef SKIN
in vec4 aJ, aW; uniform mat4 uBone[25];
#endif
/* The room itself moves: a slow swell shared by every surface, so nothing tears apart. */
vec3 alive(vec3 w) {
  float t = uTime, k = smoothstep(.35, 1.6, distance(w, uEye));
  w += k * uBreathe * .045 * vec3(sin(t * .57 + w.y * 1.7 + w.z * 1.1), .55 * sin(t * .43 + w.x * 1.3 + w.z * .9), sin(t * .61 + w.x * 1.5 + w.y * 1.2));
  float up = smoothstep(.05, 1.6, w.y); w.y -= k * uMelt * up * (.16 + .20 * (.5 + .5 * sin(w.x * 3.1 + w.z * 2.3 + t * .21))) * (.8 + .2 * sin(t * .4)); w.x += k * uMelt * .05 * sin(w.y * 5. + t * .8);
  float s = sin(w.y * 2.6 - t * .9), q = sign(s) * smoothstep(0., .35, abs(s)); w.x += k * uFold * .13 * q; w.z += k * uFold * .07 * sin(w.x * 4. + t * 1.3); return w; }
void main() {
  vec3 p = aP.xyz * uK + uLo, n = aN.xyz;
#ifdef SKIN
  mat4 m = uBone[int(aJ.x)] * aW.x + uBone[int(aJ.y)] * aW.y + uBone[int(aJ.z)] * aW.z + uBone[int(aJ.w)] * aW.w; p = (m * vec4(p, 1.)).xyz; n = mat3(m) * n;
#endif
  vA = aN.w; vU = aU;
#ifdef BAKED
  vL = aL;
#endif
#ifdef SHELL
  vC = aC; vX = aX.xyz; vLay = aP.w; vU = aU / 4096.;
#endif
#ifdef PLANT
  vT = aX.x / 255.;
#endif
  vec4 w = modelMatrix * vec4(p, 1.); vN = mat3(modelMatrix) * n; vR = w.xyz; w.xyz = alive(w.xyz); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
export const PATTERN = /* glsl */`
float h21(vec2 p) { p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + 1.), f.x), f.y); }
float fb(vec2 p) { return vn(p) * .55 + vn(p * 2.03 + 7.1) * .29 + vn(p * 4.1 + 3.7) * .16; }
mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
/* The patterns people draw afterwards. x: line strength, y: which of the two colours, z: relief. p is in metres on the surface. */
vec3 weave(int id, vec2 p, float t) {
  if (id == 1) { // mescaline cacti: crisp tiled rosettes
    p *= 3.2; vec2 c = floor(p), f = fract(p) - .5; f *= rot(t * .10 * (mod(c.x + c.y, 2.) * 2. - 1.)); float a = atan(f.y, f.x), r = length(f), s = 0.; for (int i = 0; i < 3; i++) { float k = float(i); s = max(s, smoothstep(.030, .0, abs(r - .12 - k * .13 - .035 * cos(a * (6. + 2. * k) + t * .5)))); } float d = abs(abs(f.x) + abs(f.y) - .47); s = max(s, smoothstep(.028, 0., d)); return vec3(s, step(.27, r) , s * .6 + .4 * smoothstep(.45, .0, r)); }
  if (id == 2) { // the vine: overlapping scales sliding past each other
    p *= 7.; p += vec2(sin(p.y * .42 + t * .6), cos(p.x * .37 - t * .5)) * 1.1; p.y += t * .35; vec2 q = p; q.x += .5 * mod(floor(q.y), 2.); vec2 f = vec2(fract(q.x) - .5, fract(q.y)); float d = length(f * vec2(1., .75)); float e = smoothstep(.05, .0, abs(d - .46)); float k = h21(floor(q)); return vec3(max(e, .35 * smoothstep(.3, 0., d)), k, e); }
  if (id == 3) { // the sage: pages, zips and combs
    p *= rot(.5 + .25 * sin(t * .3)); float r = floor(p.y * 9.); p.x += t * (.5 + .4 * mod(r, 2.)) * (mod(r, 2.) * 2. - 1.); float c = smoothstep(.12, .0, abs(fract(p.x * 12.) - .5) - .22), z = smoothstep(.10, 0., abs(fract(p.y * 9.) - .5) - .38); return vec3(max(1. - z, c * .55), mod(r, 2.), 1. - z); }
  if (id == 4) { // petals opening inside petals
    p *= 2.4; p += .25 * vec2(fb(p + t * .10), fb(p - t * .08 + 4.)); vec2 c = floor(p), f = fract(p) - .5; float a = atan(f.y, f.x) + t * .12, r = length(f), s = 0., q = 0.; for (int i = 0; i < 4; i++) { float k = fract(float(i) * .25 + t * .045), w = .5 * k * (.62 + .38 * abs(cos(a * 2.5 + float(i) * .8))); s = max(s, smoothstep(.022, 0., abs(r - w)) * smoothstep(0., .2, k) * smoothstep(1., .75, k)); q += step(r, w); } return vec3(s, mod(q, 2.), s); }
  if (id == 5) { // spotted caps, swelling and shrinking
    p *= 5.; vec2 i = floor(p), f = fract(p); float d = 9.; for (int y = -1; y < 2; y++) for (int x = -1; x < 2; x++) { vec2 g = vec2(x, y), o = vec2(h21(i + g), h21(i + g + 9.1)); d = min(d, length(g + .5 + .36 * sin(t * .4 + 6.28 * o) - f)); } float s = smoothstep(.06, 0., abs(d - .27 - .07 * sin(t * .7))); return vec3(max(s, .5 * smoothstep(.25, .15, d)), step(.27, d), s); }
  p *= 1.7; vec2 q = vec2(fb(p + t * .06), fb(p + 5.2 - t * .05)); vec2 r = vec2(fb(p + 3.2 * q + vec2(1.7, 9.2) + t * .08), fb(p + 3.2 * q + vec2(8.3, 2.8) - t * .07)); float f = fb(p + 3.4 * r), l = abs(fract(f * 9. - t * .12) - .5) * 2.; return vec3(smoothstep(.72, 1., l), fract(f * 3.), l); } // mushrooms: contour lines that never settle
vec3 iris(float x) { return .5 + .5 * cos(6.2832 * (x + vec3(0., .33, .67))); }`;
const FRAG = /* glsl */`
precision highp float; precision highp sampler2DArray; out vec4 O; in vec3 vW, vN, vR; in vec2 vU; in float vA;
uniform vec3 uEye, uTv, uPatA, uPatB; uniform vec2 uLamp, uScreenZ; uniform vec4 uScreen; uniform float uCandle, uTime, uFlow, uPat, uGlow, uDoorX, uBreathe; uniform int uPatId; uniform vec4 uLights[${NL * 2}]; uniform sampler2D uEnvL, uEnvS; uniform vec3 uBoxL[2], uBoxS[2]; uniform vec3 uTint;
#ifdef SHELL
in vec4 vC; in vec3 vX; flat in float vLay; uniform sampler2DArray uC, uN;
#else
uniform sampler2D uC, uN;
#endif
#ifdef BAKED
in vec2 vL; uniform sampler2D uLm;
#else
uniform vec3 uCube[6];
#endif
#ifdef PLANT
in float vT; uniform float uLift;
#endif
uniform float uShade;
${PATTERN}
const vec3 LAMP = vec3(${LAMPC}), CAND = vec3(${CANDC});
vec3 room(vec3 g, float lamp) { return g.r * LAMP * lamp + g.g * CAND * uCandle + g.b * uTv; }
#ifndef BAKED
vec3 cube(vec3 n) { vec3 q = n * n; return q.x * (n.x > 0. ? uCube[0] : uCube[1]) + q.y * (n.y > 0. ? uCube[2] : uCube[3]) + q.z * (n.z > 0. ? uCube[4] : uCube[5]); }
#endif
float ggx(float nh, float a) { float a2 = a * a; nh = min(nh, 1.); float d = max(nh * nh * (a2 - 1.) + 1., 1e-4); return a2 / (3.1416 * d * d); }
vec3 spec(vec3 n, vec3 v, vec3 l, float a, vec3 f0) { vec3 h = l + v; h /= max(length(h), 1e-4); float nl = max(dot(n, l), 0.), nv = max(dot(n, v), .05), nh = max(dot(n, h), 0.), vh = clamp(dot(v, h), 0., 1.), k = a * .5; return nl * ggx(nh, a) * (f0 + (1. - f0) * pow(1. - vh, 5.)) / (4. * (nl * (1. - k) + k) * (nv * (1. - k) + k)); }
void main() {
  vec3 N = normalize(vN), Ng = N, V = normalize(uEye - vW); if (!gl_FrontFacing) { N = -N; Ng = N; }
  vec3 an = abs(Ng); vec2 sp = an.y > max(an.x, an.z) ? vW.xz : an.x > an.z ? vW.zy : vW.xy; vec2 uv = vU;
  vec2 dx = dFdx(vU), dy = dFdy(vU);
  if (uFlow > .001) { float w = uFlow * .5; uv += w * .045 * vec2(sin(sp.y * 7. + uTime * .7 + 2. * sin(sp.x * 3.)), cos(sp.x * 6. - uTime * .6 + 2. * sin(sp.y * 4.))) * min(1., .012 / max(length(dx) + length(dy), 1e-5)); } // grain that drifts while you watch it
#ifdef SHELL
  vec4 c = textureGrad(uC, vec3(uv, vLay), dx, dy); vec3 m = textureGrad(uN, vec3(uv, vLay), dx, dy).xyz; vec3 alb = c.rgb * vC.rgb; float ro = clamp(m.z * vC.a * 2., .08, 1.), me = vX.x, em = vX.y * 3.;
#else
  vec4 c = textureGrad(uC, uv, dx, dy); vec3 m = textureGrad(uN, uv, dx, dy).xyz; vec3 alb = c.rgb * uTint; float me = 0., em = 0., ro = m.z * 2.;
#ifdef CUT
  if (m.z > .74) discard; // beyond the edge of a leaf
  ro = min(ro, 1.);
#endif
#ifdef BAKED
  me = smoothstep(.47, .53, m.z); ro = m.z > .5 ? m.z * 2. - 1. : m.z * 2.; em = max(vA, 0.) * uShade;
#endif
#endif
  { vec3 p1 = dFdx(vW), p2 = dFdy(vW), a = cross(p2, N), b = cross(N, p1); vec3 T = a * dx.x + b * dy.x, B = a * dx.y + b * dy.y; float s = inversesqrt(max(max(dot(T, T), dot(B, B)), 1e-18)); vec2 q = (m.xy * 2. - 1.) * NSCALE; N = normalize(N + T * s * q.x + B * s * q.y); }
  bool store = vW.x > uDoorX; float lamp = store ? uLamp.y : uLamp.x; vec3 L, g; float rim = store ? 1. : smoothstep(.06, .24, length(max(abs(vR - vec3(uScreen.xy, uScreenZ.x)) - vec3(uScreen.zw * .5, 0.), 0.))); // the set's own frame catches less of its light
#ifdef BAKED
  vec3 q = texture(uLm, vL).rgb; g = q * q * q * 3.; g = min(g, vec3(uShade > 0. ? .35 : 2.4, 2., .34)); g.b *= mix(.10, 1., rim); L = room(g, lamp); { vec4 p0 = uLights[store ? ${NL} : 0]; vec3 ld = normalize(p0.xyz - vW + vec3(0., .4, 0.)); L *= clamp((.30 + max(dot(N, ld), 0.)) / (.30 + max(dot(Ng, ld), 0.)), .35, 2.); }
#else
  g = cube(N); { vec3 dm = vec3(dot(uCube[0] - uCube[1], vec3(1., .7, .5)), dot(uCube[2] - uCube[3], vec3(1., .7, .5)), dot(uCube[4] - uCube[5], vec3(1., .7, .5))); g *= mix(1., .30 + 1.15 * clamp(dot(N, normalize(dm + 1e-5)) * .6 + .4, 0., 1.), .75); }
#ifdef PLANT
  g = mix(g, cube(-Ng), .45 * vT); g *= vA; alb *= 1. + .25 * vT;
#endif
#ifdef SKINC
  L = room(g, lamp); L += vec3(.16, .035, .012) * room(cube(-Ng), lamp) * .6; // light bleeding through skin
#else
  L = room(g, lamp);
#endif
#endif
  vec3 ink = vec3(0.); if (uPat > .001) { // drawn on the surfaces, strongest where the attention is not
    float wv = smoothstep(.15, .75, fb(sp * .7 + uTime * .05)) * (.75 + .25 * sin(uTime * .8 + sp.x * 2.)); vec3 k = weave(uPatId, sp + .25 * uBreathe * sin(uTime * .3 + sp.yx * 2.) * .2, uTime); float a = uPat * wv * PATK; float lum = dot(alb, vec3(.3, .6, .1)); vec3 pc = mix(uPatA, uPatB, k.y) * (.55 + .9 * iris(k.y * .3 + uTime * .05 + sp.x * .15)); alb = mix(alb, pc * (.25 + lum * 1.2), a * (.25 + .65 * k.x)); ink = a * k.x * pc * (.006 + .16 * min(dot(L, vec3(.3, .6, .1)), .6)); N = normalize(N + (k.z - .5) * .25 * a * V); }
  ro = clamp(ro, .10, 1.); float al = ro * ro; { vec3 a = dFdx(N), b = dFdy(N); al = sqrt(min(1., al * al + min(.7 * (dot(a, a) + dot(b, b)), .5))); ro = sqrt(al); } // calm the sparkle
#ifdef MATT
  me = 0.;
#endif
  vec3 f0 = mix(vec3(F0), alb, me), col = alb * (1. - me) * L; float seen = clamp(dot(g, vec3(6., 10., 3.)), 0., 1.);
  { vec3 r = reflect(-V, N); r += vec3(lessThan(abs(r), vec3(1e-4))) * 2e-4; int o = store ? ${NL} : 0; for (int i = 0; i < ${NL}; i++) { vec4 p = uLights[o + i]; if (p.w == 0.) continue; vec3 d = p.xyz - vW; float rad = abs(p.w) * .05; vec3 cr = dot(d, r) * r - d; d += cr * clamp(rad / (length(cr) + 1e-4), 0., 1.); float l2 = dot(d, d), I = p.w > 0. ? p.w * lamp : -p.w * uCandle, a2 = clamp(al + rad / (2. * sqrt(l2)), 0., 1.), nn = al / max(a2, 1e-3); col += spec(N, V, d / sqrt(l2), al, f0) * nn * nn * I / max(l2, .02) * (p.w > 0. ? LAMP : CAND) * seen * SPECK; }
    if (uScreen.z > 0.) { vec3 c0 = vec3(uScreen.xy, uScreenZ.x), d = c0 - vR; float t = d.z / (abs(r.z) < 1e-3 ? 1e-3 : r.z); vec2 h = clamp((vR + r * max(t, 0.)).xy, uScreen.xy - uScreen.zw * .5, uScreen.xy + uScreen.zw * .5); if (r.z > -.05) h = uScreen.xy; d = vec3(h, uScreenZ.x) - vR; float l2 = dot(d, d); if (d.z < 0.) col += spec(N, V, d / sqrt(l2), max(al, .12), f0) * uTv * uScreenZ.y * clamp(-d.z / sqrt(l2), 0., 1.) / max(l2, .05) * SPECK * rim; }
    vec3 lo = store ? uBoxS[0] : uBoxL[0], hi = store ? uBoxS[1] : uBoxL[1], b = max((hi - vW) / r, (lo - vW) / r); vec3 ep = vW + r * max(min(min(b.x, b.y), b.z), 0.) - (store ? vec3((lo.x + hi.x) * .5 - .2, 1.3, 0.) : vec3(-.2, 1.25, .25)); ep = normalize(ep); vec2 eu = vec2(atan(ep.x, -ep.z) / 6.28319 + .5, asin(clamp(ep.y, -1., 1.)) / 3.14159 + .5); vec3 e = store ? textureLod(uEnvS, eu, ro * 6.5).rgb : textureLod(uEnvL, eu, ro * 6.5).rgb; e = e * e * 4.;
    float nv = clamp(dot(N, V), 0., 1.); vec3 F = f0 + (max(vec3(1. - ro), f0) - f0) * pow(1. - nv, 5.); col += e * F * (.18 + .82 * lamp) * mix(.35, 1., seen) * ENVK; }
#ifdef SHELL
  if (em > 1.5) { float k = em - 2.; col += vec3(1., .50, .17) * alb * uCandle * (k * 1.5 + .12); } else
#endif
  col += alb * LAMP * em * lamp * 2.2 * (.55 + .45 * max(dot(Ng, V), 0.));
  col += uGlow * alb * .06 + ink; O = vec4(col.x >= 0. && col.y >= 0. && col.z >= 0. ? min(col, 40.) : vec3(0.), 1.); /* one bad pixel would black out the whole glow */ }`;
export function material(kind, own, d = {}) {
  const def = { NSCALE: '1.', PATK: '1.', F0: '.04', SPECK: '1.', ENVK: '1.', ...d }; for (const k of kind.split(' ')) def[k] = 1;
  return new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, defines: def, uniforms: { ...S, uTint: u(new THREE.Color(1, 1, 1)), uShade: u(0), ...own }, vertexShader: VERT, fragmentShader: FRAG, side: kind.includes('TWO') ? THREE.DoubleSide : THREE.FrontSide });
}
export const uni = u;

/* Ambient light for things that move: blended from a grid of small light probes. */
export class Probes {
  constructor(w) { this.n = w.spots.length; const p = w.probes, c = p[0].length / 6; this.v = new Float32Array(c * 18); for (let i = 0; i < c * 6; i++) for (let k = 0; k < 3; k++) this.v[i * 3 + k] = Math.min(p[k][i], 1.6); const [a, b] = w.grids; this.g = [this.grid(a, this.n), this.grid(b, this.n + a[0] * a[1] * a[2])]; }
  grid(g, at) { return { n: g.slice(0, 3), lo: [g[3], g[5], g[7]], hi: [g[4], g[6], g[8]], at }; }
  spot(i, out) { for (let f = 0; f < 6; f++) out[f].fromArray(this.v, (i * 6 + f) * 3); }
  at(p, out) { const g = this.g[p.x > S.uDoorX.value ? 1 : 0], q = ['x', 'y', 'z'].map((k, j) => { const t = clamp((p[k] - g.lo[j]) / (g.hi[j] - g.lo[j]), 0, 1) * (g.n[j] - 1), i = Math.min(Math.floor(t), g.n[j] - 2); return [i, t - i]; }); for (const o of out) o.set(0, 0, 0);
    for (let c = 0; c < 8; c++) { let w = 1; const ix = q.map(([i, f], j) => { const b = c >> j & 1; w *= b ? f : 1 - f; return i + b; }); if (w < 1e-4) continue; const k = g.at + (ix[0] * g.n[1] + ix[1]) * g.n[2] + ix[2]; for (let f = 0; f < 6; f++) { const o = (k * 6 + f) * 3; out[f].x += w * this.v[o]; out[f].y += w * this.v[o + 1]; out[f].z += w * this.v[o + 2]; } } }
}
export const cube6 = () => Array.from({ length: 6 }, () => V3());

/* ── flames ── */
export function flames(list) {
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('aQ', new THREE.BufferAttribute(new Float32Array([-1, 0, 1, 0, 1, 1, -1, 1]), 2)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('aF', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap((c, i) => [...c, i * 1.7])), 4)); g.instanceCount = list.length;
  const m = new THREE.Mesh(g, new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: { ...S }, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation,
    vertexShader: /* glsl */`precision highp float; uniform mat4 viewMatrix, projectionMatrix; uniform vec3 uEye; uniform float uTime, uMelt; in vec2 aQ; in vec4 aF; out vec2 q; out float s; void main() { q = aQ; s = aF.w; vec3 f = uEye - aF.xyz; vec3 r = normalize(cross(vec3(0., 1., 0.), f)); vec3 p = aF.xyz + r * q.x * .030 + vec3(0., (q.y - .22) * .070, 0.); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); gl_Position.z -= .0004 * gl_Position.w; }`,
    fragmentShader: /* glsl */`precision highp float; uniform float uTime, uCandle; in vec2 q; in float s; out vec4 O; void main() { float t = uTime * 1.6 + s * 9., y = (q.y - .22) / .60, w = .16 * sin(t * 1.9) * y * y + .06 * sin(t * 5.3 + y * 4.) * y, x = (q.x - w) / .36, h = .92 + .10 * sin(t * 2.7) + .05 * sin(t * 7.1), v = y / h, b = v < 0. ? 0. : sqrt(max(v, 0.)) * 1.55 * pow(max(1. - v, 0.), .62), d = b - abs(x) , f = smoothstep(0., .30, d) * step(0., v) * step(v, 1.); float base = smoothstep(.0, .28, v); vec3 c = mix(vec3(.10, .16, .55) * .5, vec3(1., .62, .22) * 5.5, base) * f; c += vec3(1., .85, .55) * 6. * smoothstep(.25, .75, d) * base; float r = length(vec2(q.x, (q.y - .5) * 1.25)); c += vec3(1., .45, .12) * .16 * pow(max(1. - r, 0.), 2.2); O = vec4(c * uCandle, 0.); }` }));
  m.frustumCulled = false; m.renderOrder = 5; return m;
}
/* soft contact shadows under things that can be lifted */
export function shade() { const g = new THREE.PlaneGeometry(1, 1); g.rotateX(-Math.PI / 2); const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { k: u(1) }, vertexShader: 'varying vec2 q; void main() { q = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); gl_Position.z -= .0003 * gl_Position.w; }', fragmentShader: 'uniform float k; varying vec2 q; void main() { float r = length(q); gl_FragColor = vec4(0., 0., 0., k * (.62 * smoothstep(1., .45, r))); }' })); m.renderOrder = 1; return m; }
