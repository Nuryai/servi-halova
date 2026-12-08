// Зал «Тюнлюк» v4: кино-облёт из Blender, 1920×1080.
// Вперёд — играет прямое видео, назад — обратное видео (плавно, без перемотки по кадрам).
// Колесо / свайп / перетаскивание — к следующей или прошлой картине; колесо во время полёта продлевает полёт.
// У картины — «живая картина»: шейдер поверх того же кадра видео (моргание, вода, свечение камня, блёстки).
// Гребень у витрины можно крутить живым 3D.
// three.js (2 МБ) грузится только у витрины с гребнем; оживление картин — свой маленький WebGL.

const FPS = 30;
// телефон стоя: своё лёгкое видео — середина кадра 608×1080 (то, что и так видно), 540×960
const TEL = innerHeight > innerWidth && innerWidth < 820;
const CROP = TEL ? { w: 608, x0: 656 } : { w: 1920, x0: 0 };
const FW = CROP.w, FH = 1080;
const qx = x => (x * 1920 - CROP.x0) / CROP.w;   // доля кадра 1920 → доля видео

// что оживает в каждой картине (координаты — доли картины, y сверху вниз)
const ZHIVO = {
  "glaza-v-ornamente": { eye: [0.376, 0.52, 0.075, 0.04], eye2: [0.583, 0.489, 0.075, 0.04], blinkEvery: 2.6 },
  "glaz-ot-sglaza": { eye: [0.655, 0.375, 0.13, 0.026], blinkEvery: 3.0, glow: [0.19, 0.17, 0.09], glowC: [0.15, 0.35, 0.9] },
  "oni": { water: 0.76, beam: 1 },
  "shirmayy-darak": { glow: [0.435, 0.37, 0.05], glowC: [0.9, 0.08, 0.25] },
  "zhenshchina-v-uborah": { spark: [0.37, 0.17, 0.2, 0.13] },
};

const VS = `varying vec2 vP; void main(){ vP = uv; gl_Position = vec4(position.xy, 0., 1.); }`;
const FS = `
uniform sampler2D uV; uniform vec4 uFrame; uniform vec2 uRes; uniform float uDpr, uT, uAmt, uAsp, uBlinkEvery, uWater, uBeam;
uniform float uForce; uniform vec2 uQS; uniform vec4 uEye, uEye2, uGlow, uSpark; uniform vec3 uGlowC;
varying vec2 vP;
vec3 S(vec2 f){ return texture2D(uV, vec2(f.x, 1. - f.y)).rgb; }
float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
vec3 blink(vec3 c, vec2 p, vec2 fr, vec4 e, float b){
  if (b < .002) return c;
  vec2 q = (p - e.xy) / e.zw;
  float ax = abs(q.x); if (ax > 1.15) return c;
  float arc = sqrt(max(0., 1. - min(ax, 1.) * min(ax, 1.)));      // овал глаза
  float top = -1.25 * arc, bot = 1.1 * arc;
  float edge = mix(top, bot, b);                                   // край века опускается
  float cov = smoothstep(top - .35, top + .05, q.y) * (1. - smoothstep(edge - .18, edge + .02, q.y)) * (1. - smoothstep(.8, 1.1, ax));
  vec3 lc = vec3(0.);
  for (int i = -2; i <= 2; i++) for (int j = 0; j < 2; j++) {
    vec2 lp = vec2(p.x + float(i) * e.z * .18, e.y - e.w * (1.45 + float(j) * .45));
    lc += S(fr + (lp - p) * uQS); }
  lc = lc / 10. * .92;
  c = mix(c, lc, clamp(cov, 0., 1.));
  float lash = exp(-pow((q.y - edge + .06) / .12, 2.)) * (1. - smoothstep(.7, 1.05, ax)) * smoothstep(.0, .15, b);
  return c * (1. - .5 * lash);
}
void main(){
  vec2 css = vec2(gl_FragCoord.x / uDpr, uRes.y - gl_FragCoord.y / uDpr);
  vec2 fr = (css - uFrame.xy) / uFrame.zw;
  vec2 p = vP, d = vec2(0.);
  if (uWater > 0. && p.y > uWater) { float k = (p.y - uWater) * 4.;
    d.x += sin(p.y * 140. - uT * 2.4) * 0.004 * k; d.y += sin(p.x * 55. + uT * 1.6) * 0.0025 * k; }
  vec3 c = S(fr + d * uAmt * uQS);
  if (uEye.z > 0.) {
    float ph = mod(uT, uBlinkEvery), bl = (smoothstep(0., .12, ph) * (1. - smoothstep(.3, .5, ph)) + smoothstep(.65, .75, ph) * (1. - smoothstep(.85, 1., ph)) * step(.5, fract(floor(uT / uBlinkEvery) * .5))) * uAmt; if (uForce > 0.) bl = uForce;
    c = blink(c, p, fr, uEye, bl);
    if (uEye2.z > 0.) c = blink(c, p, fr, uEye2, bl);
  }
  if (uGlow.z > 0.) { vec2 r = (p - uGlow.xy) * vec2(uAsp, 1.); float pul = .5 + .5 * sin(uT * 2.);
    c += uGlowC * exp(-dot(r, r) / (uGlow.z * uGlow.z)) * (.35 + .65 * pul) * uAmt; }
  if (uBeam > 0.) { float y = smoothstep(.15, .5, c.r - c.b) * step(p.y, uWater);
    c *= 1. + y * .16 * sin(uT * 1.5 + p.x * 4.) * uAmt; }
  if (uSpark.z > 0.) { vec2 q = (p - uSpark.xy) / uSpark.zw;
    if (abs(q.x) < 1. && abs(q.y) < 1.) { vec2 g = floor(p * vec2(80., 110.)); float rn = h(g);
      float tw = pow(max(0., sin(uT * (1.2 + rn * 2.) + rn * 40.)), 30.) * step(.7, rn);
      c += vec3(1., .88, .65) * tw * smoothstep(.3, .65, dot(c, vec3(.3, .6, .1))) * 2.2 * uAmt; } }
  float s = p.x + p.y * .5 - mod(uT * .16, 2.6) + .5;
  c += vec3(1., .8, .5) * exp(-s * s * 40.) * .22 * uAmt * dot(c, vec3(.33));
  gl_FragColor = vec4(c, 1.);
}`;

export function createZal(canvas, works, hooks) {
  // ---------- два видео: вперёд и назад ----------
  const mk = id => { const v = document.createElement("video"); v.id = id; v.muted = true; v.playsInline = true; v.preload = "auto"; canvas.parentNode.insertBefore(v, canvas); return v; };
  const fwd = mk("kino"), rev = mk("kino-rev");
  const dim = document.createElement("div"); dim.style.cssText = "position:fixed;inset:0;background:#0b0809;opacity:0;pointer-events:none;z-index:0";
  canvas.parentNode.insertBefore(dim, canvas);   // затемнение вместо тяжёлого blur на видео
  const kadr = document.createElement("div"); kadr.id = "kadr"; kadr.innerHTML = `<img class="clean" alt="">`;
  canvas.parentNode.insertBefore(kadr, canvas.nextSibling);
  const kClean = kadr.querySelector(".clean");

  let stops = [], here = 0, goal = 0, busy = false, entered = false, tourOn = false, tourTimer = 0, focus = null, off = { right: 0, bottom: 0 };
  let RD = 0, revReady = false; const revWait = [];                                   // длина обратного видео: время назад = RD - время вперёд
  const T = f => (f - 1) / FPS;
  const workOf = s => works.find(w => w.id === s?.id);
  const showRev = on => rev.classList.toggle("on", on);

  // ---------- холст: свой WebGL для живых картин; three.js подключается к нему же только для гребня ----------
  const DPR = Math.min(devicePixelRatio, TEL ? 1.25 : 1.5);
  const gl = canvas.getContext("webgl2", { alpha: true, antialias: !TEL, premultipliedAlpha: true, powerPreference: "high-performance" });
  let renderer = null, THREE = null, scene, cam, spin, combReady = false;
  let combOn = 0, combTo = 0; const rot = { x: 0, y: 0 };
  async function ensureComb() {   // гребень: three.js, отражения и модель — только когда до него дошли
    if (combReady) return; combReady = true;
    THREE = await import("three");
    const [{ RoomEnvironment }, { GLTFLoader }] = await Promise.all([import("../lib/environments/RoomEnvironment.js"), import("../lib/loaders/GLTFLoader.js")]);
    const r = new THREE.WebGLRenderer({ canvas, context: gl, alpha: true });
    r.setPixelRatio(DPR); r.outputColorSpace = THREE.SRGBColorSpace; r.autoClear = false; r.setSize(innerWidth, innerHeight, false);
    scene = new THREE.Scene(); cam = new THREE.PerspectiveCamera(30, (innerWidth - off.right) / (innerHeight - off.bottom), 0.01, 10); cam.position.set(0, 0, 1.2);
    spin = new THREE.Group(); scene.add(spin);
    scene.environment = new THREE.PMREMGenerator(r).fromScene(new RoomEnvironment(), 0.04).texture; scene.environmentIntensity = 0.5;
    const sl = new THREE.SpotLight(0xcfe0ff, 6, 5, 0.5, 0.6, 1); sl.position.set(0.3, 1.6, 0.6); scene.add(sl);
    const pl = new THREE.PointLight(0xffb070, 1.2, 3); pl.position.set(-0.6, -0.2, 0.7); scene.add(pl);
    r.resetState(); renderer = r;
    new GLTFLoader().load("models/greben.glb", g => {
      const m = g.scene; const box = new THREE.Box3().setFromObject(m); const s = 0.36 / Math.max(...box.getSize(new THREE.Vector3()).toArray());
      m.scale.setScalar(s); m.position.sub(box.getCenter(new THREE.Vector3()).multiplyScalar(s));
      m.traverse(o => { if (!o.isMesh) return; if (o.material.metalness > 0.5) o.material.envMapIntensity = 2.2;
        else o.material = new THREE.MeshPhysicalMaterial({ color: 0xd0123a, roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.05, emissive: 0x3a0010, envMapIntensity: 1.6 }); });
      spin.add(m);
    });
  }

  // живая картина: четырёхугольник картины, внутри — тот же кадр видео с эффектами
  class Vec { constructor(n) { this.a = new Array(n).fill(0); } set(...v) { this.a = v; return this; } fromArray(v) { this.a = [...v]; return this; } }
  const U = { uFrame: { value: new Vec(4) }, uRes: { value: new Vec(2) }, uDpr: { value: DPR }, uT: { value: 0 }, uAmt: { value: 0 },
    uAsp: { value: 1 }, uBlinkEvery: { value: 4 }, uWater: { value: 0 }, uBeam: { value: 0 }, uQS: { value: new Vec(2) }, uForce: { value: 0 },
    uEye: { value: new Vec(4) }, uEye2: { value: new Vec(4) }, uGlow: { value: new Vec(4) }, uSpark: { value: new Vec(4) }, uGlowC: { value: new Vec(3) } };
  const sh = (type, src) => { const o = gl.createShader(type); gl.shaderSource(o, src); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(o)); return o; };
  const prog = gl.createProgram();
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, "attribute vec2 aPos; attribute vec2 aUv; varying vec2 vP; void main(){ vP = aUv; gl_Position = vec4(aPos, 0., 1.); }"));
  gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, "precision highp float;\n" + FS));
  gl.linkProgram(prog);
  const loc = {}; for (const k of [...Object.keys(U), "uV"]) loc[k] = gl.getUniformLocation(prog, k);
  const aPos = gl.getAttribLocation(prog, "aPos"), aUv = gl.getAttribLocation(prog, "aUv");
  const posBuf = gl.createBuffer(), uvBuf = gl.createBuffer(), idxBuf = gl.createBuffer(), quadPos = new Float32Array(8);
  gl.bindBuffer(gl.ARRAY_BUFFER, uvBuf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), gl.STATIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array([0, 3, 1, 1, 3, 2]), gl.STATIC_DRAW);
  const tex = gl.createTexture();
  function uploadFrame() {   // кадр стоит — кладём его в видеокарту один раз
    if (fwd.readyState < 2) return;
    gl.bindTexture(gl.TEXTURE_2D, tex); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, fwd);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  }
  function drawLive() {
    gl.viewport(0, 0, canvas.width, canvas.height); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, posBuf); gl.bufferData(gl.ARRAY_BUFFER, quadPos, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(aPos); gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, uvBuf); gl.enableVertexAttribArray(aUv); gl.vertexAttribPointer(aUv, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(loc.uV, 0);
    for (const k in U) { const v = U[k].value, l = loc[k]; if (!l) continue;
      if (typeof v === "number") gl.uniform1f(l, v); else gl["uniform" + v.a.length + "fv"](l, v.a); }
    gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0);
  }
  let live = null, liveTo = 0, liveAmt = 0;
  if (location.search.includes("dbg")) window.__U = U;   // проверка эффектов
  function frameRect() {   // где кадр 1920×1080 на экране (object-fit: cover)
    const vw = innerWidth - off.right, vh = innerHeight - off.bottom, s = Math.max(vw / FW, vh / FH);
    return { l: (vw - FW * s) / 2, t: (vh - FH * s) / 2, w: FW * s, h: FH * s };
  }
  function placeLive() {
    if (!live) return;
    const r = frameRect(), W = innerWidth, H = innerHeight, q = live.quad;
    q.forEach(([x, y], i) => { quadPos[i * 2] = (r.l + qx(x) * r.w) / W * 2 - 1; quadPos[i * 2 + 1] = 1 - (r.t + y * r.h) / H * 2; });
    U.uFrame.value.set(r.l, r.t, r.w, r.h); U.uRes.value.set(W, H);
    const qw = qx(q[1][0]) - qx(q[0][0]), qh = q[3][1] - q[0][1];
    U.uQS.value.set(qw, qh); U.uAsp.value = (qw * FW) / (qh * FH);
  }
  function startLive(s) {
    const z = ZHIVO[s?.id]; if (!z || !s.quad) return;
    live = s; placeLive(); uploadFrame(); setTimeout(() => { if (live === s) uploadFrame(); }, 150);
    U.uEye.value.fromArray(z.eye || [0, 0, 0, 0]); U.uEye2.value.fromArray(z.eye2 || [0, 0, 0, 0]); U.uBlinkEvery.value = z.blinkEvery || 4;
    U.uGlow.value.fromArray([...(z.glow || [0, 0, 0]), 0]); U.uGlowC.value.fromArray(z.glowC || [0, 0, 0]);
    U.uWater.value = z.water || 0; U.uBeam.value = z.beam || 0; U.uSpark.value.fromArray(z.spark || [0, 0, 0, 0]);
    liveTo = 1;
  }
  function stopLive() { live = null; liveTo = 0; liveAmt = 0; }

  // ---------- полёт ----------
  let fly = null;
  const pos = () => fly?.dir < 0 ? RD - rev.currentTime : fwd.currentTime;
  function goFrame(frame, done, speed = 1) {
    const tgt = T(frame), cur = pos();
    stopLive();
    if (Math.abs(tgt - cur) < 0.02) { fwd.currentTime = tgt; done?.(); return; }
    hooks.fly?.(Math.abs(tgt - cur) / speed);
    if (tgt > cur) {
      fly = { dir: 1, end: tgt, tgt, done }; showRev(false);
      fwd.playbackRate = speed; fwd.play().catch(() => {});
    } else {
      const f = fly = { dir: -1, end: RD - tgt, tgt, done, wait: true };
      const go = () => { if (fly !== f) return; rev.playbackRate = speed; rev.currentTime = RD - cur;
        rev.addEventListener("seeked", () => { if (fly === f) { f.wait = false; showRev(true); rev.play().catch(() => {}); } }, { once: true }); };
      revReady ? go() : revWait.push(go);
    }
  }
  function land() {
    const f = fly; fly = null;
    if (f.dir > 0) { fwd.pause(); if (Math.abs(fwd.currentTime - f.tgt) > 0.04) fwd.currentTime = f.tgt; f.done?.(); }
    else { rev.pause(); fwd.currentTime = f.tgt; fwd.addEventListener("seeked", () => { showRev(false); f.done?.(); }, { once: true }); }
  }
  function arrive(i) {
    here = goal = i; busy = false; const s = stops[i];
    const w = workOf(s);
    hooks.arrive?.(s.id);
    if (w) { hooks.stop?.(w, works.indexOf(w), works.length); startLive(s); }
    else hooks.stop?.(null);
    if (s.id === "comb" && !tourOn) { ensureComb(); focus = { kind: "comb" }; combTo = 1; hooks.focus?.(null, true); }
  }
  function goStop(i, speed = 1) {
    if (!stops.length) return;
    i = Math.max(0, Math.min(stops.length - 1, i));
    if (busy) {   // уже летим: колесо в ту же сторону продлевает полёт
      if (fly && i !== goal && Math.sign(i - goal) === fly.dir && Math.sign(i - here) === fly.dir) {
        goal = i; fly.tgt = T(stops[i].frame); fly.end = fly.dir > 0 ? fly.tgt : RD - fly.tgt; fly.done = () => arrive(i);
        hooks.fly?.(Math.abs(fly.tgt - pos()));
      }
      return;
    }
    leaveFocus(true); hooks.stop?.(null);
    if (i === here && Math.abs(fwd.currentTime - T(stops[i].frame)) < 0.05) return arrive(i);
    busy = true; goal = i; goFrame(stops[i].frame, () => arrive(i), speed);
  }
  function leaveFocus(silent) {
    if (focus?.kind === "comb") combTo = 0;
    if (focus) { focus = null; kadr.className = ""; if (!silent) hooks.focus?.(null); }
  }

  // ---------- ввод ----------
  let wheelAt = 0;
  addEventListener("wheel", e => {
    if (!entered || document.querySelector(".panel.open, .artist.open, .modal.open")) return;
    const now = performance.now(); if (Math.abs(e.deltaY) < 8 || now - wheelAt < 280) return;
    wheelAt = now; stopTour(); goStop((busy ? goal : here) + (e.deltaY > 0 ? 1 : -1));
  }, { passive: true });
  let drag = null;
  canvas.addEventListener("pointerdown", e => { if (!entered) return; drag = { x: e.clientX, y: e.clientY, moved: 0 }; stopTour(); canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener("pointermove", e => {
    look.x = e.clientX / innerWidth - 0.5; look.y = e.clientY / innerHeight - 0.5;
    if (!drag) { if (entered) { const w = workOf(stops[here]); canvas.classList.toggle("look", !!w && !busy); hooks.hover?.(w && !busy && !focus ? w : null); } return; }
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.moved = Math.max(drag.moved, Math.hypot(dx, dy));
    if (focus?.kind === "comb") { rot.y += (e.movementX || 0) * 0.01; rot.x += (e.movementY || 0) * 0.01; }
  });
  canvas.addEventListener("pointerup", e => {
    if (!drag) return; const d = drag; drag = null;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (focus?.kind === "comb") return;
    if (d.moved > 50) { const v = Math.abs(dx) > Math.abs(dy) ? -dx : -dy; goStop((busy ? goal : here) + (v > 0 ? 1 : -1)); return; }   // потянул — к следующей/прошлой
    if (d.moved < 8) { const w = workOf(stops[here]); if (w && !focus && !busy) openWork(w); else if (!focus) goStop(here + 1); }
  });

  function openWork(w) { focus = { kind: "work", w }; kClean.src = w.img; hooks.focus?.(w); }

  // ---------- экскурсия ----------
  function startTour() {
    tourOn = true; leaveFocus();
    const step = () => { if (!tourOn) return;
      const next = here >= stops.length - 1 ? 1 : here + 1;
      busy = false; goStop(next, next < here ? 2.5 : 1);
      const w = workOf(stops[next]); if (w) hooks.tour?.(w, works.indexOf(w), works.length);
      tourTimer = setTimeout(step, (Math.abs(stops[next].frame - stops[here].frame) / FPS / (next < here ? 2.5 : 1)) * 1000 + 5500); };
    step();
  }
  function stopTour() { if (!tourOn) return; tourOn = false; clearTimeout(tourTimer); hooks.tour?.(null); }

  // ---------- размер ----------
  function resize() {
    const w = innerWidth, h = innerHeight;
    for (const v of [fwd, rev]) { v.style.width = (w - off.right) + "px"; v.style.height = (h - off.bottom) + "px"; }
    kadr.style.right = off.right + "px"; kadr.style.bottom = off.bottom + "px";
    if (renderer) { renderer.setSize(w, h, false); cam.aspect = (w - off.right) / (h - off.bottom); cam.updateProjectionMatrix(); }
    else { canvas.width = Math.round(w * DPR); canvas.height = Math.round(h * DPR); }
    placeLive(); dirty = true;
  }
  let dirty = true;
  addEventListener("resize", resize); resize();

  // ---------- загрузка ----------
  // телефон: лёгкое видео целиком в память (1,7 МБ) — потом ни одной подгрузки и подвисания;
  // ПК: видео идёт потоком, старт сразу. Обратное видео грузится следом, в фоне.
  async function blob(url, onp) {
    const r = await fetch(url); const total = +r.headers.get("content-length") || 0;
    const rd = r.body.getReader(), parts = []; let got = 0;
    for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; if (total) onp?.(got / total); }
    return URL.createObjectURL(new Blob(parts, { type: "video/mp4" }));
  }
  (async () => {
    stops = (await (await fetch("kino/stops.json")).json()).stops;
    const small = !TEL && (innerWidth < 820 || innerHeight < 500);
    const name = TEL ? "tel" : small ? "720" : "";
    const url = n => `kino/${n}${name ? "-" + name : ""}.mp4`;
    if (TEL) fwd.src = await blob(url("kino"), p => hooks.progress?.(p));
    else {
      fwd.src = url("kino");
      fwd.addEventListener("progress", () => { if (fwd.duration && fwd.buffered.length) hooks.progress?.(fwd.buffered.end(fwd.buffered.length - 1) / fwd.duration); });
    }
    await new Promise(res => fwd.readyState >= 3 ? res() : fwd.addEventListener("canplay", res, { once: true }));
    fwd.currentTime = 0; hooks.loaded?.();
    rev.src = TEL ? await blob(url("kino-rev")) : url("kino-rev");
    await new Promise(res => rev.readyState >= 2 ? res() : rev.addEventListener("loadeddata", res, { once: true }));
    RD = rev.duration - 2 / FPS;   // = (кадров − 1) / FPS; у обратного файла в конце один лишний кадр
    revReady = true; revWait.splice(0).forEach(f => f());
  })();

  // проверка «долетели?» — и из кадра анимации, и из кадра самого видео (точно, даже если вкладка в фоне)
  function checkFly(t = performance.now() / 1000) {
    if (!fly || fly.wait) return;
    const v = fly.dir > 0 ? fwd : rev;
    if (v.currentTime >= fly.end - 0.03 || v.ended) land();
    else if (v.paused && !v.seeking && t - (fly.kick || 0) > 0.3) { fly.kick = t; v.play().catch(() => {}); }   // браузер иногда не запускает видео с первого раза
  }
  for (const v of [fwd, rev]) {
    if (v.requestVideoFrameCallback) { const cb = () => { checkFly(); v.requestVideoFrameCallback(cb); }; v.requestVideoFrameCallback(cb); }
    v.addEventListener("timeupdate", () => checkFly());
  }

  // ---------- кадр ----------
  const t0 = performance.now();
  const look = { x: 0, y: 0 }, lk = { x: 0, y: 0 }; let zk = 0, zo = "50% 50%";
  const ease = k => k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
  const frame = () => { requestAnimationFrame(frame);
    const t = (performance.now() - t0) / 1000;
    checkFly();
    // лёгкий параллакс у картины: «смотришь» мышкой
    const still = !fly && !busy && !focus;
    const tx = still ? look.x : 0, ty = still ? look.y : 0;
    // у картины камера медленно наезжает — оживление видно крупно; при вылете быстро отъезжает
    const zt = live && still ? 1 : 0; zk += (zt - zk) * (zt ? 0.008 : 0.14);
    if (Math.abs(tx - lk.x) + Math.abs(ty - lk.y) > 0.0005 || Math.abs(zt - zk) > 0.0005) {
      lk.x += (tx - lk.x) * 0.06; lk.y += (ty - lk.y) * 0.06;
      if (live) { const r = frameRect(), q = live.quad; zo = `${r.l + (qx(q[0][0]) + qx(q[1][0])) / 2 * r.w}px ${r.t + (q[0][1] + q[3][1]) / 2 * r.h}px`; }
      const tr = `translate3d(${-lk.x * 18}px,${-lk.y * 12}px,0) scale(${(1.025 + 0.32 * ease(Math.min(1, zk))).toFixed(4)})`;
      for (const el of [fwd, rev, canvas]) { el.style.transformOrigin = zo; el.style.transform = tr; }
    }
    combOn += (combTo - combOn) * 0.08;
    liveAmt += (liveTo - liveAmt) * 0.1;
    if (Math.abs(combTo - combOn) > 0.002 || combOn > 0.002) dim.style.opacity = (combOn * 0.62).toFixed(3);
    const need = combOn > 0.01 || (live && liveAmt > 0.002);
    const clear = () => { gl.viewport(0, 0, canvas.width, canvas.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); };
    if (!need) { if (dirty) { clear(); dirty = false; } return; }
    dirty = true; clear();
    if (live) { U.uT.value = t; U.uAmt.value = liveAmt; drawLive(); }
    if (combOn > 0.01 && renderer) {
      spin.rotation.y = t * 0.5 + rot.y; spin.rotation.x = rot.x * 0.6; spin.position.y = Math.sin(t * 0.8) * 0.006;
      cam.position.z = 1.2 + (1 - combOn) * 2.5;
      const vw = innerWidth - off.right, vh = innerHeight - off.bottom;
      renderer.resetState(); renderer.setViewport(0, off.bottom, vw, vh); renderer.render(scene, cam); renderer.setViewport(0, 0, innerWidth, innerHeight); renderer.resetState();
    }
  };
  requestAnimationFrame(frame);

  return {
    intro() { entered = true; here = 0; busy = true; goFrame(stops[0].frame, () => arrive(0)); },
    focusId(id) {
      const i = stops.findIndex(s => s.id === id); if (i < 0) return;
      stopTour(); if (i === here && !busy) { const w = workOf(stops[i]); if (w) openWork(w); else if (id === "comb") arrive(i); return; }
      if (busy && fly) { fly.done = null; }
      busy = false; leaveFocus(true); hooks.stop?.(null);
      const sp = Math.min(4, Math.max(1.5, Math.abs(stops[i].frame - (stops[here]?.frame || 0)) / FPS / 2));
      busy = true; goal = i; goFrame(stops[i].frame, () => { arrive(i); const w = workOf(stops[i]); if (w) openWork(w); }, sp);
    },
    back() { leaveFocus(true); combTo = 0; kadr.className = ""; if (stops[here] && !live) startLive(stops[here]); },
    flip() { if (focus?.kind === "work") { const on = !kadr.classList.contains("on"); kadr.className = on ? "on clean" : ""; } else if (focus?.kind === "comb") rot.y += Math.PI; },
    next() { goStop((busy ? goal : here) + 1); }, prev() { goStop((busy ? goal : here) - 1); },
    startTour, stopTour,
    get touring() { return tourOn; },
    setLang() {},
    setOffset(o) { off = o; resize(); },
    get focus() { return focus; },
  };
}
