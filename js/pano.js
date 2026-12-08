// Зал «Тюнлюк» v3: фото-панорамы из Cycles (качество рендера, без «мыла»)
// + живое поверх: свет ниш зажигается по очереди, пыль в лунном луче, перелёты, гребень в 3D.
import * as THREE from "three";
import { RoomEnvironment } from "../lib/environments/RoomEnvironment.js";
import { GLTFLoader } from "../lib/loaders/GLTFLoader.js";

// Blender (x,y,z) -> three (x, z, -y)
const B = (x, y, z) => new THREE.Vector3(x, z, -y);
const R_ART = 4.74;
const ANG = { "oni": 30, "shirmayy-darak": 90, "zhenshchina-v-uborah": 150, "glaz-ot-sglaza": 210, "glaza-v-ornamente": 330 };
const ART_Z = { "glaz-ot-sglaza": 1.35 };
const POINTS = {
  vhod: { pos: B(0, -2.6, 1.6), img: "pano/vhod.jpg", dark: "pano/vhod-temno.jpg" },
  a: { pos: B(2.0 * Math.cos(Math.PI / 6), 2.0 * Math.sin(Math.PI / 6), 1.6), img: "pano/a.jpg" },
  b: { pos: B(-2.0 * Math.cos(Math.PI / 6), 2.0 * Math.sin(Math.PI / 6), 1.6), img: "pano/b.jpg" },
};
const COMB = B(0, 0, 1.3);
const ease = k => k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;

export function createZal(canvas, works, hooks) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.autoClear = false;
  const maxTex = renderer.capabilities.maxTextureSize;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(72, 1, 0.01, 200);
  camera.rotation.order = "YXZ";
  let yaw = 0, pitch = 0, fov = 72, vy = 0, vp = 0;
  let off = { right: 0, bottom: 0 };

  // ---------- панорама: шейдер смешивает «свет выключен» и «свет включён» по зонам ниш ----------
  const loader = new THREE.TextureLoader();
  const blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); blank.needsUpdate = true;
  const U = {
    full: { value: blank }, dark: { value: blank }, next: { value: blank },
    hasDark: { value: 0 }, mixNext: { value: 0 }, g: { value: 1 },
    nDir: { value: Array.from({ length: 5 }, () => new THREE.Vector3()) },
    nW: { value: new Array(5).fill(0.3) }, nL: { value: new Array(5).fill(1) },
    beam: { value: 1 }, dimAll: { value: 0 },
  };
  const sky = new THREE.Mesh(new THREE.SphereGeometry(50, 96, 48), new THREE.ShaderMaterial({
    uniforms: U, side: THREE.BackSide, depthWrite: false,
    vertexShader: `varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `
      uniform sampler2D full, dark, next; uniform float hasDark, mixNext, g, beam, dimAll;
      uniform vec3 nDir[5]; uniform float nW[5], nL[5];
      varying vec3 vD;
      vec2 uvOf(vec3 d){ d = normalize(d); return vec2(0.5 + atan(d.x, -d.z) / 6.2831853, 0.5 + asin(clamp(d.y,-1.,1.)) / 3.1415927); }
      void main(){
        vec3 d = normalize(vD); vec2 uv = uvOf(d);
        vec3 c = texture2D(full, uv).rgb;
        if (hasDark > 0.5) {
          vec3 k = texture2D(dark, uv).rgb;
          // сколько «включено» в этом направлении: общий свет, и поверх — зона каждой ниши
          float a = g;
          for (int i = 0; i < 5; i++) {
            vec3 n = nDir[i];
            float dy = acos(clamp(dot(normalize(d.xz), normalize(n.xz)), -1., 1.));
            float m = (1. - smoothstep(nW[i] * 0.75, nW[i] * 1.25, dy)) * smoothstep(-0.95, -0.35, d.y) * (1. - smoothstep(0.55, 0.85, d.y));
            a = mix(a, nL[i], m);
          }
          // луч луны всегда виден (он и в тёмной панораме)
          c = mix(k, c, a);
        }
        if (mixNext > 0.) c = mix(c, texture2D(next, uv).rgb, mixNext);
        c *= 1. - dimAll;
        gl_FragColor = vec4(c, 1.);
        #include <colorspace_fragment>
      }`,
  }));
  scene.add(sky);

  const tex = url => new Promise(res => loader.load(url, t => { t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = renderer.capabilities.getMaxAnisotropy(); res(t); }));
  const cache = {};
  const getPano = key => cache[key] || (cache[key] = tex(POINTS[key].img));

  let here = "vhod";
  function setNiches() {
    const p = POINTS[here].pos;
    works.forEach((w, i) => {
      if (i > 4) return;
      const a = THREE.MathUtils.degToRad(ANG[w.id]);
      const v = B(R_ART * Math.cos(a), R_ART * Math.sin(a), ART_Z[w.id] || 1.55).sub(p);
      U.nDir.value[i].copy(v);
      U.nW.value[i] = Math.atan2(1.35, Math.hypot(v.x, v.z)); // полширины ниши в радианах
    });
  }

  // ---------- пыль в лунном луче: настоящие точки в 3D, резкие ----------
  const N = 700, pp = new Float32Array(N * 3), ph = new Float32Array(N);
  for (let i = 0; i < N; i++) { const r = Math.sqrt(Math.random()) * 1.0, a = Math.random() * 6.283; pp.set([Math.cos(a) * r, Math.random() * 6.6, Math.sin(a) * r], i * 3); ph[i] = Math.random() * 100; }
  const dg = new THREE.BufferGeometry(); dg.setAttribute("position", new THREE.BufferAttribute(pp, 3)); dg.setAttribute("ph", new THREE.BufferAttribute(ph, 1));
  const DU = { t: { value: 0 }, k: { value: 0 }, px: { value: renderer.getPixelRatio() } };
  const dust = new THREE.Points(dg, new THREE.ShaderMaterial({
    uniforms: DU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `attribute float ph; uniform float t, px; varying float vA;
      void main(){ vec3 p = position; float s = t*0.05 + ph;
        p.y = mod(p.y - t*0.03 + ph*0.1, 6.6); p.x += sin(s*1.7)*0.12; p.z += cos(s*1.3)*0.12;
        vec4 mv = modelViewMatrix*vec4(p,1.); gl_Position = projectionMatrix*mv;
        float tw = 0.55 + 0.45*sin(t*1.3 + ph*7.);
        // ярче в середине луча, гаснет у пола и под куполом
        vA = tw * smoothstep(0.,1.2,p.y) * (1.-smoothstep(5.4,6.6,p.y)) * (1.-length(p.xz));
        gl_PointSize = px * (1.4 + 2.2*fract(ph*3.7)) * (3.2 / -mv.z); }`,
    fragmentShader: `uniform float k; varying float vA;
      void main(){ vec2 c = gl_PointCoord-0.5; float d = length(c); if (d>0.5) discard;
        float a = smoothstep(0.5,0.15,d) * vA * k; gl_FragColor = vec4(vec3(0.82,0.88,1.0)*a, a); }`,
  }));
  scene.add(dust);

  // ---------- гребень: живое 3D, только в режиме «гребень» ----------
  const combScene = new THREE.Scene();
  const pm = new THREE.PMREMGenerator(renderer);
  combScene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
  combScene.environmentIntensity = 0.5;
  const combCam = new THREE.PerspectiveCamera(30, 1, 0.01, 10); combCam.position.set(0, 0, 1.15);
  const combSpin = new THREE.Group(); combScene.add(combSpin);
  new GLTFLoader().load("models/greben.glb", g => {
    const m = g.scene; const box = new THREE.Box3().setFromObject(m); const s = 0.36 / Math.max(...box.getSize(new THREE.Vector3()).toArray());
    m.scale.setScalar(s); m.position.sub(box.getCenter(new THREE.Vector3()).multiplyScalar(s));
    m.traverse(o => { if (!o.isMesh) return; const mt = o.material;
      if (mt.metalness > 0.5) mt.envMapIntensity = 2.2;
      else o.material = new THREE.MeshPhysicalMaterial({ color: 0xd0123a, roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.05, emissive: 0x3a0010, envMapIntensity: 1.6 });
    });
    combSpin.add(m);
  });
  const cl = new THREE.SpotLight(0xcfe0ff, 6, 5, 0.5, 0.6, 1); cl.position.set(0.3, 1.6, 0.6); combScene.add(cl);
  const cw = new THREE.PointLight(0xffb070, 1.2, 3); cw.position.set(-0.6, -0.2, 0.7); combScene.add(cw);
  let combK = 0;

  // ---------- кадр картины: настоящий рендер Cycles поверх, медленный наезд ----------
  const kadr = document.createElement("div"); kadr.id = "kadr";
  kadr.innerHTML = `<img alt=""><img class="clean" alt="">`;
  canvas.parentNode.insertBefore(kadr, canvas.nextSibling);
  const kImg = kadr.querySelector("img"), kClean = kadr.querySelector(".clean");

  // ---------- анимации ----------
  const tw = [];
  function tween(dur, fn, done, tag) { if (tag) for (let i = tw.length - 1; i >= 0; i--) if (tw[i].tag === tag) tw.splice(i, 1); tw.push({ t0: performance.now(), dur, fn, done, tag }); }
  const lerpAng = (a, b, k) => { let d = ((b - a + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI; return a + d * k; };
  function lookTo(y, p, f, dur, done) {
    const y0 = yaw, p0 = pitch, f0 = fov; vy = vp = 0;
    tween(dur, k => { const e = ease(k); yaw = lerpAng(y0, y, e); pitch = p0 + (p - p0) * e; fov = f0 + (f - f0) * e; }, done, "look");
  }
  const dirAngles = v => ({ y: Math.atan2(-v.x, -v.z), p: Math.atan2(v.y, Math.hypot(v.x, v.z)) });
  function artDir(w) { const a = THREE.MathUtils.degToRad(ANG[w.id]); return B(R_ART * Math.cos(a), R_ART * Math.sin(a), ART_Z[w.id] || 1.55).sub(POINTS[here].pos); }
  const baseFov = () => camera.aspect < 0.8 ? 88 : 72;

  let focus = null, tourOn = false, tourI = 0, tourTimer = 0, idle = 0, entered = false;

  function dimOthers(idx, k) { for (let i = 0; i < 5; i++) U.nL.value[i] = i === idx ? 1 : 1 - 0.75 * k; U.g.value = 1 - 0.55 * k; }
  function relight(dur = 900) { const s = U.nL.value.slice(), g0 = U.g.value; tween(dur, k => { for (let i = 0; i < 5; i++) U.nL.value[i] = s[i] + (1 - s[i]) * k; U.g.value = g0 + (1 - g0) * k; }, null, "light"); }

  async function goPoint(key, faceDir) {
    if (key === here) return;
    const t = await getPano(key);
    const from = POINTS[here].pos, to = POINTS[key].pos, v = to.clone().sub(from);
    const a = dirAngles(v);
    lookTo(a.y, -0.12, Math.max(30, fov - 30), 900);
    U.next.value = t;
    setTimeout(() => tween(650, k => { U.mixNext.value = k; }, () => {
      U.full.value = t; U.mixNext.value = 0; U.hasDark.value = POINTS[key].dark ? 1 : 0; here = key; setNiches();
      fov = baseFov() + 14; if (faceDir) { const d = dirAngles(faceDir()); yaw = d.y; pitch = d.p * 0.6; }
      tween(700, k => { fov = baseFov() + 14 * (1 - ease(k)); }, null, "fov");
      markers.forEach(m => m.visible = m.userData.key !== here);
    }), 450);
  }

  function focusWork(w) {
    stopTour(false);
    const i = works.indexOf(w); focus = { kind: "work", w };
    const d = dirAngles(artDir(w));
    if (U.hasDark.value) tween(900, k => dimOthers(i, ease(k)), null, "light");
    lookTo(d.y, d.p, 24, 1300, () => {
      if (focus?.w !== w) return;
      kImg.src = `kadr/${w.id}.jpg`; kClean.src = w.img; kadr.className = "on";
    });
    hooks.focus?.(w);
  }
  function focusComb() {
    stopTour(false); focus = { kind: "comb" }; kadr.className = "";
    const d = dirAngles(COMB.clone().sub(POINTS[here].pos));
    lookTo(d.y, d.p, 30, 1100);
    tween(1100, k => { combK = ease(k); }, null, "comb");
    hooks.focus?.(null, true);
  }
  function back() {
    const was = focus; focus = null; kadr.className = ""; rot.x = rot.y = 0;
    if (was?.kind === "comb") tween(700, k => { combK = 1 - ease(k); }, null, "comb");
    lookTo(yaw, -0.05, baseFov(), 1100);
    if (U.hasDark.value) relight();
    hooks.focus?.(null);
  }
  function flip() { if (focus?.kind === "work") kadr.classList.toggle("clean"); else if (focus?.kind === "comb") { const y0 = rot.y; tween(1100, k => { rot.y = y0 + Math.PI * ease(k); }); } }

  // экскурсия
  const order = () => works.filter(w => ANG[w.id] != null).sort((a, b) => ANG[b.id] - ANG[a.id]);
  function startTour() {
    if (focus) back(); tourOn = true; tourI = 0;
    const go = async () => {
      if (!tourOn) return;
      if (here !== "vhod") await goPoint("vhod");
      const list = order(), w = list[tourI % list.length], d = dirAngles(artDir(w));
      if (U.hasDark.value) tween(1200, k => dimOthers(works.indexOf(w), ease(k) * 0.8), null, "light");
      lookTo(d.y, d.p * 0.8, 38, 2600);
      hooks.tour?.(w, tourI % list.length, list.length);
      tourI++; tourTimer = setTimeout(go, 7200);
    };
    go();
  }
  function stopTour(relook = true) { if (!tourOn) return; tourOn = false; clearTimeout(tourTimer); hooks.tour?.(null); if (U.hasDark.value) relight(); if (relook) lookTo(yaw, pitch, baseFov(), 900); }

  // ---------- точки перехода: светящиеся круги на полу ----------
  const ringTex = (() => { const c = document.createElement("canvas"); c.width = c.height = 128; const x = c.getContext("2d");
    const g = x.createRadialGradient(64, 64, 30, 64, 64, 62); g.addColorStop(0, "rgba(226,171,42,0)"); g.addColorStop(0.75, "rgba(226,171,42,.9)"); g.addColorStop(1, "rgba(226,171,42,0)");
    x.fillStyle = g; x.beginPath(); x.arc(64, 64, 62, 0, 7); x.fill(); return new THREE.CanvasTexture(c); })();
  const markers = Object.entries(POINTS).map(([key, P]) => {
    const m = new THREE.Mesh(new THREE.CircleGeometry(0.22, 48), new THREE.MeshBasicMaterial({ map: ringTex, transparent: true, depthWrite: false, opacity: 0.85 }));
    m.rotation.x = -Math.PI / 2; m.userData.key = key; m.userData.p = P.pos; scene.add(m); return m;
  });
  function placeMarkers() { markers.forEach(m => { m.position.copy(m.userData.p).sub(POINTS[here].pos); m.position.y = -1.58; m.visible = m.userData.key !== here; }); }

  // ---------- мышь / палец ----------
  const rot = { x: 0, y: 0 };
  let down = null, moved = 0, pinch = null;
  const ndc = new THREE.Vector2(), ray = new THREE.Raycaster();
  function pick(e) {
    const r = canvas.getBoundingClientRect(); ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const mk = ray.intersectObjects(markers.filter(m => m.visible))[0]; if (mk) return { key: mk.object.userData.key };
    const dir = ray.ray.direction;
    let best = null, bd = 1e9;
    for (const w of works) { if (ANG[w.id] == null) continue; const v = artDir(w), dist = v.length(); const ang = dir.angleTo(v.normalize()); const lim = Math.atan2(Math.max(w.w, w.h) * 0.62, dist); if (ang < lim && ang < bd) { bd = ang; best = { w }; } }
    if (!best) { const v = COMB.clone().sub(POINTS[here].pos); const dist = v.length(); if (dir.angleTo(v.normalize()) < Math.atan2(0.42, dist)) best = { comb: true }; }
    return best;
  }
  canvas.addEventListener("pointerdown", e => { down = { x: e.clientX, y: e.clientY }; moved = 0; idle = 0; if (tourOn) stopTour(false); canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener("pointermove", e => {
    if (down && !pinch) {
      const dx = e.clientX - down.x, dy = e.clientY - down.y; moved += Math.abs(dx) + Math.abs(dy); down = { x: e.clientX, y: e.clientY };
      const s = THREE.MathUtils.degToRad(fov) / canvas.clientHeight;
      if (focus?.kind === "comb") { rot.y += dx * 0.01; rot.x += dy * 0.01; }
      else if (!focus) { vy = dx * s; vp = dy * s; yaw += vy; pitch = THREE.MathUtils.clamp(pitch + vp, -1.2, 1.35); }
    } else if (!down && entered) {
      const h = pick(e); canvas.classList.toggle("look", !!h);
      hooks.hover?.(h?.w || (h?.comb ? "comb" : null));
    }
  });
  canvas.addEventListener("pointerup", e => {
    if (down && moved < 6) { const h = pick(e);
      if (h?.key) goPoint(h.key); else if (h?.w && !focus) focusWork(h.w); else if (h?.comb && !focus) focusComb(); }
    down = null;
  });
  canvas.addEventListener("wheel", e => { if (focus) return; fov = THREE.MathUtils.clamp(fov + e.deltaY * 0.03, 32, 95); e.preventDefault(); }, { passive: false });
  canvas.addEventListener("touchstart", e => { if (e.touches.length === 2) pinch = { d: Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY), f: fov }; }, { passive: true });
  canvas.addEventListener("touchmove", e => { if (pinch && e.touches.length === 2 && !focus) { const d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY); fov = THREE.MathUtils.clamp(pinch.f * pinch.d / d, 32, 95); } }, { passive: true });
  canvas.addEventListener("touchend", () => { pinch = null; });

  // ---------- размер ----------
  function resize() {
    const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false);
    camera.aspect = w / h;
    const vw = w - off.right, vh = h - off.bottom;
    if (off.right || off.bottom) camera.setViewOffset(w + off.right, h + off.bottom, off.right, off.bottom, w, h); else camera.clearViewOffset();
    camera.updateProjectionMatrix();
    combCam.aspect = vw / vh; combCam.updateProjectionMatrix();
    kadr.style.right = off.right + "px"; kadr.style.bottom = off.bottom + "px";
    DU.px.value = renderer.getPixelRatio();
  }
  addEventListener("resize", resize); resize();

  // ---------- загрузка ----------
  (async () => {
    const big = maxTex >= 4096;
    POINTS.vhod.img = big ? "pano/vhod.jpg" : "pano/vhod-2k.jpg";
    let n = 0; const step = () => hooks.progress?.(++n / 2);
    const [full, dark] = await Promise.all([getPano("vhod").then(t => (step(), t)), tex(POINTS.vhod.dark).then(t => (step(), t))]);
    U.full.value = full; U.dark.value = dark; U.hasDark.value = 1; setNiches(); placeMarkers();
    U.g.value = 0; U.nL.value.fill(0); U.beam.value = 1;
    yaw = 0; pitch = 1.1; fov = baseFov();
    hooks.loaded?.();
    getPano("a"); getPano("b"); // догружаем остальные точки
  })();

  // ---------- кадр ----------
  const clock = new THREE.Clock();
  renderer.setAnimationLoop(() => {
    const dt = Math.min(clock.getDelta(), 0.05), t = clock.elapsedTime; const now = performance.now();
    for (let i = tw.length - 1; i >= 0; i--) { const a = tw[i], k = Math.min(1, (now - a.t0) / a.dur); a.fn(k); if (k >= 1) { tw.splice(i, 1); a.done?.(); } }
    if (!down && !focus && !tourOn && !tw.some(a => a.tag === "look")) {
      yaw += vy; pitch = THREE.MathUtils.clamp(pitch + vp, -1.2, 1.35); vy *= 0.92; vp *= 0.92;
      idle += dt; if (entered && idle > 9) yaw -= dt * 0.025; // сама медленно оглядывается
    }
    camera.rotation.set(pitch, yaw, 0); camera.fov = fov; camera.updateProjectionMatrix();
    DU.t.value = t; DU.k.value = 1;
    dust.position.copy(POINTS[here].pos).multiplyScalar(-1).setY(-1.6);
    markers.forEach(m => { if (m.visible) m.material.opacity = 0.55 + 0.3 * Math.sin(t * 2.2); });
    renderer.clear(); renderer.render(scene, camera);
    U.dimAll.value = combK * 0.62;
    if (combK > 0.001) {
      combSpin.rotation.y = t * 0.5 + rot.y; combSpin.rotation.x = rot.x * 0.6; combSpin.position.y = Math.sin(t * 0.8) * 0.006;
      const vw = innerWidth - off.right, vh = innerHeight - off.bottom;
      renderer.setViewport(0, off.bottom, vw, vh); renderer.setScissor(0, off.bottom, vw, vh); renderer.setScissorTest(true);
      combCam.position.z = 1.15 + (1 - combK) * 2.5;
      renderer.clearDepth(); renderer.render(combScene, combCam);
      renderer.setScissorTest(false); renderer.setViewport(0, 0, innerWidth, innerHeight);
    }
  });

  return {
    // вход: тьма, взгляд вверх в тюнлюк на луну; взгляд опускается — ниши зажигаются по очереди
    intro() {
      entered = true;
      lookTo(0, -0.04, baseFov(), 4200);
      const list = order();
      list.forEach((w, j) => { const i = works.indexOf(w); setTimeout(() => tween(900, k => { U.nL.value[i] = ease(k); }, null, "n" + i), 1500 + j * 480); });
      setTimeout(() => tween(1400, k => { U.g.value = ease(k); }, () => U.hasDark.value = 1, "g"), 1500 + list.length * 480);
    },
    focusId(id) { if (id === "comb") return focusComb(); const w = works.find(x => x.id === id); if (!w) return; if (focus) { focus = null; kadr.className = ""; } focusWork(w); },
    back, flip, startTour, stopTour,
    get touring() { return tourOn; },
    setLang() {},
    setOffset(o) { off = o; resize(); },
    get focus() { return focus; },
  };
}
