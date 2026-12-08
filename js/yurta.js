// Зал «Тюнлюк»: юрта-галерея из Blender (свет запечён в текстуры) + живое: картины, гребень, луч, пыль, звёзды.
import * as THREE from "three";
import { OrbitControls } from "../lib/controls/OrbitControls.js";
import { RoomEnvironment } from "../lib/environments/RoomEnvironment.js";
import { GLTFLoader } from "../lib/loaders/GLTFLoader.js";

const EYE = 1.62;
const HOME = { pos: new THREE.Vector3(0, 1.7, 3.55), target: new THREE.Vector3(0, 1.5, 0) };
const TOP = 7.2; // высота тюнлюка

export function createZal(canvas, works, hooks) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.toneMappingExposure = 1.0;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x050307);
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.18;

  const camera = new THREE.PerspectiveCamera(55, 1, 0.05, 120);
  camera.position.set(0, 6.2, 0.6);
  const controls = new OrbitControls(camera, canvas);
  controls.target.copy(HOME.target);
  controls.enableDamping = true; controls.dampingFactor = 0.07;
  controls.enablePan = false;
  controls.minDistance = 0.8; controls.maxDistance = 3.9;
  controls.minPolarAngle = 0.5; controls.maxPolarAngle = 1.92;
  controls.rotateSpeed = 0.5; controls.zoomSpeed = 0.6;
  controls.enabled = false;

  const manager = new THREE.LoadingManager();
  manager.onProgress = (u, a, b) => hooks.progress?.(a / b);
  manager.onLoad = () => hooks.loaded?.();
  const tl = new THREE.TextureLoader(manager);
  const tex = (u, srgb = true) => {
    const t = tl.load(u); if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = renderer.capabilities.getMaxAnisotropy(); t.flipY = false; return t;
  };
  const texUp = (u, srgb = true) => { const t = tex(u, srgb); t.flipY = true; return t; };

  // ---------- состояние ----------
  const items = [], clickables = [], backs = [], baked = []; let domeMat = null;
  const combPivot = new THREE.Group(); combPivot.position.set(0, 1.3, 0); scene.add(combPivot);
  combPivot.userData.comb = true; clickables.push(combPivot);

  // ---------- зал из Blender ----------
  const loader = new GLTFLoader(manager);
  loader.load("zal/zal.glb", g => {
    const root = g.scene; scene.add(root); root.updateMatrixWorld(true);
    const kart = {};
    root.traverse(o => {
      const name = (o.name || "");
      const grp = name.match(/^B_(\w+)/);
      if (grp && o.isMesh && grp[1] === "dome") {
        // купол: тёмный войлок, чуть светлее у тюнлюка (луна)
        o.material = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { dim: { value: 1 } },
          vertexShader: "varying float vY; void main(){ vY=position.y; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }",
          fragmentShader: "uniform float dim; varying float vY; void main(){ float k=smoothstep(3.4,7.2,vY); vec3 c=mix(vec3(0.045,0.026,0.035),vec3(0.07,0.07,0.1),k*k); gl_FragColor=vec4(c*dim,1.); }" });
        domeMat = o.material;
      } else if (grp && o.isMesh) {
        o.material = new THREE.MeshBasicMaterial({ map: tex(`zal/${grp[1]}.jpg`), side: THREE.DoubleSide, toneMapped: false });
        baked.push(o.material);
      } else if (name.startsWith("Kartina_")) {
        kart[name.slice(8)] = o;
      } else if (name === "LED_pol" && o.isMesh) {
        o.material = new THREE.MeshBasicMaterial({ color: 0xffb478, toneMapped: false });
      } else if (name === "Steklo" && o.isMesh) {
        o.material = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.03, metalness: 0, transparent: true, opacity: 0.16, envMapIntensity: 2.2, side: THREE.DoubleSide, depthWrite: false, clearcoat: 1 });
        o.renderOrder = 5; o.userData.comb = true;
      } else if (name === "Latun_kolco" && o.isMesh) {
        o.material = new THREE.MeshStandardMaterial({ color: 0xc8954a, metalness: 1, roughness: 0.28, envMapIntensity: 1.6 });
      }
    });
    // гребень из сцены убираем — ставим свой, вращающийся
    root.traverse(o => { if (/darak|ýy|Şirma/i.test(o.name) && o.isMesh) o.visible = false; });
    for (const w of works) {
      const node = kart[w.id]; if (!node) continue;
      const p = new THREE.Vector3(); node.getWorldPosition(p);
      node.visible = false;
      buildPainting(w, p);
    }
    setLangAll();
  });

  // ---------- картины ----------
  const linenN = null;
  function buildPainting(w, p) {
    const n = new THREE.Vector3(-p.x, 0, -p.z).normalize(); // к центру зала
    const anchor = new THREE.Group(); anchor.position.copy(p); anchor.lookAt(p.clone().add(n)); scene.add(anchor);
    const art = new THREE.Group(); anchor.add(art);
    const map = texUp(w.img), nmap = texUp(w.img.replace(".jpg", "_n.jpg"), false);
    const front = new THREE.MeshStandardMaterial({ map, normalMap: nmap, normalScale: new THREE.Vector2(0.8, 0.8), roughness: 0.6 });
    const edge = new THREE.MeshStandardMaterial({ map, roughness: 0.7 });
    const back = labelBack(w);
    const box = new THREE.Mesh(new THREE.BoxGeometry(w.w, w.h, 0.035), [edge, edge, edge, edge, front, back]);
    art.add(box);
    for (const [bw, bh, x, y] of [[w.w - 0.02, 0.06, 0, w.h / 2 - 0.04], [w.w - 0.02, 0.06, 0, -w.h / 2 + 0.04], [0.06, w.h - 0.02, w.w / 2 - 0.04, 0], [0.06, w.h - 0.02, -w.w / 2 + 0.04, 0], [0.05, w.h - 0.1, 0, 0]]) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, 0.03), new THREE.MeshStandardMaterial({ color: 0xb48a5a, roughness: 0.8 }));
      b.position.set(x, y, -0.033); art.add(b);
    }
    art.traverse(o => { o.userData.work = w; }); clickables.push(art);
    // тёплый софит только на картину (стены уже освещены в Blender)
    const sp = p.clone().addScaledVector(n, 2.0); sp.y = 4.3;
    const spot = new THREE.SpotLight(0xffc690, 14, 9, Math.atan((Math.max(w.w, w.h) * 0.8) / 2.6), 0.5, 1.4);
    spot.position.copy(sp); spot.target.position.copy(p); scene.add(spot, spot.target);
    const it = { work: w, anchor, art, normal: n, spot, base: 14, angle: Math.atan2(p.z, p.x) }; items.push(it); addPlate(it);
  }

  function labelBack(w) {
    const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95 });
    m.userData.draw = lang => {
      const c = document.createElement("canvas"); c.width = 1024; c.height = Math.round(1024 * w.h / w.w); const g = c.getContext("2d");
      g.fillStyle = "#cdbb9c"; g.fillRect(0, 0, c.width, c.height);
      for (let i = 0; i < 9000; i++) { g.fillStyle = `rgba(80,60,30,${Math.random() * 0.08})`; g.fillRect(Math.random() * c.width, Math.random() * c.height, 2, 2); }
      const lw = 420, lh = 200, x = c.width * 0.5, y = c.height * 0.6;
      g.fillStyle = "#f3ead8"; g.fillRect(x, y, lw, lh); g.strokeStyle = "#8c6a48"; g.strokeRect(x + 6, y + 6, lw - 12, lh - 12);
      g.fillStyle = "#2a1a14"; g.font = "34px Lora"; g.fillText("Servi Halova", x + 28, y + 56);
      g.font = "italic 30px Lora"; g.fillText(cut(w.title[lang], 22), x + 28, y + 104);
      g.font = "24px Manrope"; g.fillText(`${w.tech[lang]} · ${typeof w.size === "string" ? w.size : w.size[lang]}`.slice(0, 34), x + 28, y + 150);
      g.font = "64px Caveat, Lora"; g.fillStyle = "rgba(40,30,30,.75)"; g.save(); g.translate(c.width * 0.18, c.height * 0.3); g.rotate(-0.08); g.fillText("Halova", 0, 0); g.restore();
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
      m.map?.dispose(); m.map = t; m.needsUpdate = true;
    };
    backs.push(m); return m;
  }
  const cut = (s, n) => s.length > n ? s.slice(0, n - 1) + "…" : s;

  // ---------- гребень под стеклом ----------
  const combSpin = new THREE.Group(); combPivot.add(combSpin);
  loader.load("models/greben.glb", g => {
    const m = g.scene; const box = new THREE.Box3().setFromObject(m); const s = 0.34 / Math.max(...box.getSize(new THREE.Vector3()).toArray());
    m.scale.setScalar(s); m.position.sub(box.getCenter(new THREE.Vector3()).multiplyScalar(s));
    m.traverse(o => { if (!o.isMesh) return; const mt = o.material;
      if (mt.metalness > 0.5) mt.envMapIntensity = 2.4;
      else o.material = new THREE.MeshPhysicalMaterial({ color: 0xd0123a, roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.05, emissive: 0x3a0010, envMapIntensity: 1.8 });
    });
    combSpin.add(m);
  });
  const combLight = new THREE.SpotLight(0xcfe0ff, 22, 9, 0.2, 0.6, 1.2); combLight.position.set(0.2, 7, 0.1); combLight.target = combPivot; scene.add(combLight);
  const combWarm = new THREE.PointLight(0xffb070, 0.6, 2); combWarm.position.set(0.5, 1.1, 0.6); scene.add(combWarm);

  // ---------- лунный луч из тюнлюка ----------
  const beamLen = TOP + 0.4;
  const bg = new THREE.CylinderGeometry(0.85, 1.55, beamLen, 64, 24, true); bg.translate(0, beamLen / 2, 0);
  const beamMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { t: { value: 0 }, k: { value: 1 } },
    vertexShader: "varying vec3 vP; varying vec3 vN; varying vec3 vV; void main(){ vP=position; vec4 mv=modelViewMatrix*vec4(position,1.); vN=normalize(normalMatrix*normal); vV=normalize(-mv.xyz); gl_Position=projectionMatrix*mv; }",
    fragmentShader: `uniform float t; uniform float k; varying vec3 vP; varying vec3 vN; varying vec3 vV;
      float h(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5);}
      float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
      void main(){ float y=vP.y/${beamLen.toFixed(2)}; float rim=pow(abs(dot(vN,vV)),1.4);
        float a=atan(vP.z,vP.x); float s=0.65+0.35*n(vec2(a*6.,y*3.-t*0.15));
        float fade=smoothstep(0.0,0.25,y)*smoothstep(1.0,0.82,y);
        gl_FragColor=vec4(0.62,0.74,1.0, rim*fade*s*0.085*k); }`,
  });
  const beam = new THREE.Mesh(bg, beamMat); beam.position.set(0, 0, 0); scene.add(beam);

  // пыль в луче
  const N = 900, dp = new Float32Array(N * 3), dv = new Float32Array(N);
  for (let i = 0; i < N; i++) { const r = Math.sqrt(Math.random()) * 1.25, a = Math.random() * 6.283; dp[i * 3] = Math.cos(a) * r; dp[i * 3 + 1] = Math.random() * TOP; dp[i * 3 + 2] = Math.sin(a) * r; dv[i] = Math.random(); }
  const dgeo = new THREE.BufferGeometry(); dgeo.setAttribute("position", new THREE.BufferAttribute(dp, 3)); dgeo.setAttribute("seed", new THREE.BufferAttribute(dv, 1));
  const dust = new THREE.Points(dgeo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { t: { value: 0 }, px: { value: renderer.getPixelRatio() }, form: { value: 0 } },
    vertexShader: `attribute float seed; uniform float t; uniform float px; uniform float form; varying float a; void main(){ vec3 p=position; p.y=mod(p.y - t*0.035*(0.3+seed), ${TOP.toFixed(1)}); p.x+=sin(t*0.21+seed*30.)*0.18; p.z+=cos(t*0.17+seed*20.)*0.18;
      vec4 mv=modelViewMatrix*vec4(p,1.);
      float th=seed*6.2832*7.; vec2 e; if(seed<0.72){ float s=sign(sin(th)); e=vec2(cos(th)*0.75, s*0.34*pow(abs(sin(th)),0.9)); } else { float r=0.16*fract(seed*13.); e=vec2(cos(th),sin(th))*r+vec2(0.,0.); }
      vec4 c=viewMatrix*vec4(0.,3.1,0.,1.); vec3 tgt=c.xyz+vec3(e*1.15,0.); mv.xyz=mix(mv.xyz,tgt,form*smoothstep(0.,1.,form)); gl_PointSize=px*(1.2+seed*2.2)*(5./-mv.z); a=(0.35+0.45*sin(t*0.8+seed*50.))*smoothstep(0.,1.2,p.y); gl_Position=projectionMatrix*mv; }`,
    fragmentShader: "varying float a; void main(){ float d=length(gl_PointCoord-.5); if(d>.5) discard; gl_FragColor=vec4(.85,.9,1.,a*(1.-d*2.)*0.7); }",
  }));
  scene.add(dust);

  // звёздное небо над тюнлюком (медленно плывёт)
  const sky = new THREE.Mesh(new THREE.SphereGeometry(60, 48, 24), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, uniforms: { t: { value: 0 } },
    vertexShader: "varying vec3 vD; uniform float t; void main(){ float c=cos(t*0.01), s=sin(t*0.01); vD=mat3(c,0.,s, 0.,1.,0., -s,0.,c)*normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }",
    fragmentShader: `varying vec3 vD; uniform float t;
      float h(vec3 p){return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453);}
      void main(){ vec3 d=normalize(vD); vec3 col=mix(vec3(0.004,0.006,0.02),vec3(0.02,0.03,0.07),d.y);
        vec3 g=floor(d*220.); float r=h(g); float star=step(0.9975,r)*(0.6+0.4*sin(t*2.+r*80.));
        vec3 f=fract(d*220.)-.5; star*=smoothstep(0.35,0.0,length(f));
        float moon=smoothstep(0.9993,0.9997,dot(d,normalize(vec3(0.05,1.,0.03))));
        gl_FragColor=vec4(col+star*vec3(1.,.95,.9)*1.4+moon*vec3(0.85,0.9,1.)*2.,1.); }`,
  }));
  sky.position.y = TOP; sky.renderOrder = -1; scene.add(sky);

  // ---------- глаз-оберег (göz monjuk) в полу, в лунном пятне ----------
  const eye = new THREE.Group(); eye.position.set(0, 0.0, 1.05); scene.add(eye);
  const glass = (r, h, col, y, rough = 0.06) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 72), new THREE.MeshPhysicalMaterial({ color: col, roughness: rough, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.6 })); m.position.y = y; eye.add(m); return m; };
  glass(0.205, 0.016, 0x0d2a6e, 0.01); glass(0.15, 0.018, 0xf2efe6, 0.012); glass(0.105, 0.02, 0x5f9fd8, 0.014); glass(0.05, 0.022, 0x07070a, 0.016, 0.02);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.215, 0.012, 12, 96), new THREE.MeshStandardMaterial({ color: 0xc8954a, metalness: 1, roughness: 0.25, envMapIntensity: 1.8 }));
  ring.rotation.x = Math.PI / 2; ring.position.y = 0.012; eye.add(ring);
  const eyeLight = new THREE.PointLight(0xbcd2ff, 0.5, 1.2); eyeLight.position.set(0, 0.6, 1.05); scene.add(eyeLight);

  // ---------- тень-орнамент от тюнлюка на полу (медленно плывёт за луной) ----------
  function ornamentTex() {
    const c = document.createElement("canvas"); c.width = c.height = 1024; const g = c.getContext("2d");
    const grd = g.createRadialGradient(512, 512, 60, 512, 512, 512); grd.addColorStop(0, "rgba(0,0,0,.0)"); grd.addColorStop(0.75, "rgba(0,0,0,.0)"); grd.addColorStop(1, "rgba(0,0,0,.0)");
    g.translate(512, 512); g.strokeStyle = "#fff"; g.lineCap = "round";
    // дуги-перекладины тюнлюка: крест-накрест
    g.lineWidth = 16;
    for (const rot of [0, Math.PI / 2]) { g.save(); g.rotate(rot); for (const o of [-170, 0, 170]) { g.beginPath(); g.moveTo(-460, o); g.quadraticCurveTo(0, o + (o === 0 ? 0 : o * 0.15), 460, o); g.stroke(); } g.restore(); }
    // гёль в центре и ромбы по кругу
    g.lineWidth = 7;
    const diamond = (x, y, s) => { g.beginPath(); g.moveTo(x - s, y); g.lineTo(x, y - s * 0.8); g.lineTo(x + s, y); g.lineTo(x, y + s * 0.8); g.closePath(); g.stroke(); };
    diamond(0, 0, 120); diamond(0, 0, 70); diamond(0, 0, 28);
    for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2 + Math.PI / 8; diamond(Math.cos(a) * 300, Math.sin(a) * 300, 34); }
    g.lineWidth = 10; g.beginPath(); g.arc(0, 0, 470, 0, Math.PI * 2); g.stroke();
    const t = new THREE.CanvasTexture(c); return t;
  }
  const orn = new THREE.Mesh(new THREE.CircleGeometry(1.45, 96), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { map: { value: ornamentTex() }, k: { value: 1 } },
    vertexShader: "varying vec2 vU; void main(){ vU=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }",
    fragmentShader: "uniform sampler2D map; uniform float k; varying vec2 vU; void main(){ float l=texture2D(map,vU).r; float r=length(vU-.5)*2.; float edge=smoothstep(1.,.55,r); gl_FragColor=vec4(0.,0.,0.,l*0.42*edge*k); }",
  }));
  orn.rotation.x = -Math.PI / 2; orn.position.set(0.05, 0.02, 0.05); orn.renderOrder = 1; scene.add(orn);

  // ---------- её ч/б портрет на холстине у входа ----------
  const portrait = new THREE.Group(); portrait.position.set(0, 0, 4.78); portrait.lookAt(0, 0, 0); scene.add(portrait);
  const pg = new THREE.PlaneGeometry(1.35, 1.8, 30, 40); const pp = pg.attributes.position;
  for (let i = 0; i < pp.count; i++) { const x = pp.getX(i), y = pp.getY(i); pp.setZ(i, Math.sin(x * 7) * 0.012 + (0.9 - y) * 0.015 * Math.sin(x * 3 + 1)); }
  pg.computeVertexNormals();
  const cloth = new THREE.Mesh(pg, new THREE.MeshStandardMaterial({ map: texUp("img/portret-bw.jpg"), roughness: 0.95, side: THREE.DoubleSide }));
  cloth.position.y = 2.05; portrait.add(cloth);
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 1.6, 16), new THREE.MeshStandardMaterial({ color: 0x3a2618, roughness: 0.5 }));
  rod.rotation.z = Math.PI / 2; rod.position.set(0, 2.97, 0.01); portrait.add(rod);
  for (const s of [-1, 1]) { const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.9, 6), new THREE.MeshStandardMaterial({ color: 0x8b7a66 })); cord.position.set(s * 0.6, 3.4, 0.01); cord.rotation.z = s * 0.45; portrait.add(cord); }
  portrait.traverse(o => { o.userData.artist = true; }); clickables.push(portrait);
  const pSpot = new THREE.SpotLight(0xffd6a8, 16, 8, 0.36, 0.55, 1.4); pSpot.position.set(0, 4.3, 2.6); pSpot.target = cloth; scene.add(pSpot);

  // ---------- глаза в тёмных простенках: еле светятся и следят за зрителем ----------
  const wallEyes = [];
  for (const deg of [0, 180]) {
    const a = THREE.MathUtils.degToRad(deg); const R = 5.04 - 0.035;
    const p = new THREE.Vector3(Math.cos(a) * R, 2.25, -Math.sin(a) * R);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.26), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { look: { value: new THREE.Vector2() }, k: { value: 0 }, t: { value: 0 } },
      vertexShader: "varying vec2 vU; void main(){ vU=uv*2.-1.; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }",
      fragmentShader: `uniform vec2 look; uniform float k; uniform float t; varying vec2 vU;
        void main(){ vec2 p=vU*vec2(1.,0.42); float lid=abs(p.y)-0.42*(1.-p.x*p.x); // миндалина
          float blink=smoothstep(0.96,1.,sin(t*0.37)*0.5+0.5); lid+=blink*0.4*(1.-p.x*p.x);
          float rim=smoothstep(0.02,0.0,abs(lid))*0.9; float inside=step(lid,0.);
          float pupil=smoothstep(0.13,0.1,length((vU-look*vec2(0.35,0.25))*vec2(1.,1.)))*inside;
          vec3 brass=vec3(0.78,0.58,0.3); vec3 saffron=vec3(0.95,0.68,0.2);
          float a=(rim*0.55+pupil)*k; gl_FragColor=vec4(mix(brass,saffron,pupil)*1.2,a); }`,
    }));
    m.position.copy(p); m.lookAt(0, 2.25, 0); scene.add(m); wallEyes.push(m);
  }

  // ---------- её слова на стенах (3 языка) ----------
  const QUOTES = [
    { deg: 60, text: { ru: ["«Пишу свои мысли", "на холсте —", "и показываю»"], tk: ["«Pikirlerimi", "kenebe ýazýaryn —", "we görkezýärin»"], en: ["“I write my thoughts", "on canvas —", "and show them”"] }, sign: true },
    { deg: 120, text: { ru: ["«Туркменка", "инопланетного", "происхождения»"], tk: ["«Gelip çykyşy", "başga planetadan", "türkmen gyzy»"], en: ["“A Turkmen", "of alien", "origin”"] } },
  ];
  const quotes = [];
  for (const q of QUOTES) {
    const a = THREE.MathUtils.degToRad(q.deg), R = 5.04 - 0.05;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.0), new THREE.MeshBasicMaterial({ transparent: true, toneMapped: false, depthWrite: false }));
    m.position.set(Math.cos(a) * R, 1.95, -Math.sin(a) * R); m.lookAt(0, 1.95, 0); m.userData.q = q; scene.add(m); quotes.push(m);
  }
  function drawQuotes() {
    for (const m of quotes) {
      const q = m.userData.q, c = document.createElement("canvas"); c.width = 1200; c.height = 800; const g = c.getContext("2d");
      g.fillStyle = "#c9b089"; g.textAlign = "center"; g.font = "italic 92px Lora, Georgia, serif";
      q.text[lang].forEach((ln, i) => g.fillText(ln, 600, 230 + i * 118));
      if (q.sign) { g.font = "italic 50px Lora, Georgia, serif"; g.fillStyle = "#a8916d"; g.fillText("Servi Halova", 600, 690); }
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
      m.material.map?.dispose(); m.material.map = t; m.material.needsUpdate = true;
    }
  }

  // ---------- латунные этикетки у ниш ----------
  const plates = [];
  function plateTex(w, l) {
    const c = document.createElement("canvas"); c.width = 640; c.height = 300; const g = c.getContext("2d");
    const gr = g.createLinearGradient(0, 0, 640, 300); gr.addColorStop(0, "#b9893f"); gr.addColorStop(0.5, "#e1bd73"); gr.addColorStop(1, "#a8782f"); g.fillStyle = gr; g.fillRect(0, 0, 640, 300);
    g.strokeStyle = "rgba(60,35,10,.5)"; g.lineWidth = 4; g.strokeRect(14, 14, 612, 272);
    g.fillStyle = "#2a1a0c"; g.font = "italic 44px Lora"; g.fillText(cut(w.title[l], 22), 40, 100);
    g.font = "28px Manrope"; g.fillText("Servi Halova", 40, 160); g.fillText(`${w.tech[l]}`, 40, 205);
    g.font = "24px Manrope"; g.fillStyle = "rgba(42,26,12,.75)"; g.fillText(typeof w.when === "string" ? w.when : (w.when?.[l] || ""), 40, 250);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
  }
  function addPlate(it) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.122, 0.006), [0, 0, 0, 0, 0, 0].map((_, i) => i === 4 ? new THREE.MeshStandardMaterial({ metalness: 0.85, roughness: 0.32, envMapIntensity: 1.5 }) : new THREE.MeshStandardMaterial({ color: 0xb8873e, metalness: 1, roughness: 0.3 })));
    m.position.set(it.work.w / 2 + 0.2, -it.work.h / 2 + 0.06, -0.01);
    it.anchor.add(m); m.userData.work = it.work; clickables.push(m); plates.push({ m, w: it.work });
  }

  // ---------- полёты камеры ----------
  let focus = null, lang = "ru", tourOn = false, tourIdx = 0, tourTimer = 0;
  const tw = [];
  function tween(dur, fn, done, tag) { if (tag) for (let i = tw.length - 1; i >= 0; i--) if (tw[i].tag === tag) tw.splice(i, 1); tw.push({ t0: performance.now(), dur, fn, done, tag }); }
  const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  function flyTo(pos, target, dur = 1400, done) {
    const p0 = camera.position.clone(), t0 = controls.target.clone();
    tween(dur, k => { const e = ease(k); camera.position.lerpVectors(p0, pos, e); controls.target.lerpVectors(t0, target, e); }, done, "cam");
  }
  let dim = 1, dimTo = 1; // зал притушается, когда смотрим одну картину
  const rot = { x: 0, y: 0, vx: 0, vy: 0 };

  function viewFor(it, extra = 0) {
    const c = it.anchor.position.clone();
    const portrait = camera.aspect < 0.8;
    const W = canvas.clientWidth;
    const fw = portrait ? 1 : (W - 440) / W, fh = portrait ? 0.42 : 0.86;
    const tan = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const dist = Math.max((it.work.w + 0.4) / (camera.aspect * fw), (it.work.h + 0.4) / fh) / tan * (portrait ? 1.15 : 1.25) + 0.6 + extra;
    const pos = c.clone().addScaledVector(it.normal, dist); pos.y = Math.max(EYE - 0.1, c.y);
    return { pos, c };
  }
  function focusWork(it) {
    if (focus?.item === it) return;
    stopTour(); unfocusArt();
    focus = { kind: "work", item: it }; controls.enabled = false; dimTo = 0.38;
    rot.x = rot.y = rot.vx = rot.vy = 0;
    const { pos, c } = viewFor(it); flyTo(pos, c, 1400);
    tween(1100, k => { it.art.position.z = 0.55 * ease(k); it.spot.intensity = it.base * (1 + 0.6 * ease(k)); });
    const du = dust.material.uniforms.form; tween(2600, k => { du.value = Math.sin(Math.PI * Math.min(1, k * 1.05)) ; }, () => du.value = 0, "dust");
    hooks.focus?.(it.work);
  }
  function focusComb() {
    stopTour(); unfocusArt(); focus = { kind: "comb" }; controls.enabled = false; dimTo = 0.55;
    rot.x = rot.y = 0;
    flyTo(new THREE.Vector3(0, 1.45, camera.aspect < 0.8 ? 1.5 : 1.05), new THREE.Vector3(0, 1.3, 0), 1200);
    hooks.focus?.(null, true);
  }
  function unfocusArt() {
    if (focus?.kind === "work") {
      const it = focus.item, z0 = it.art.position.z, qx = it.art.rotation.x, qy = it.art.rotation.y;
      tween(900, k => { const e = ease(k); it.art.position.z = z0 * (1 - e); it.art.rotation.x = qx * (1 - e); it.art.rotation.y = qy * (1 - e); it.spot.intensity = it.base * (1.6 - 0.6 * e); });
    }
    focus = null; dimTo = 1;
  }
  function back() {
    unfocusArt();
    flyTo(HOME.pos.clone(), HOME.target.clone(), 1200, () => { controls.enabled = true; });
    hooks.focus?.(null);
  }
  function flip() {
    if (focus?.kind === "work") { const y0 = rot.y; const tgt = Math.abs(((y0 % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI) - Math.PI) < 1.5 ? Math.round(y0 / (2 * Math.PI)) * 2 * Math.PI : Math.round((y0 - Math.PI) / (2 * Math.PI)) * 2 * Math.PI + Math.PI; tween(1000, k => { rot.y = y0 + (tgt - y0) * ease(k); }); }
    if (focus?.kind === "comb") { const y0 = rot.y; tween(1000, k => { rot.y = y0 + Math.PI * ease(k); }); }
  }

  // ---------- экскурсия: камера сама обходит картины ----------
  function tourOrder() { return [...items].sort((a, b) => b.angle - a.angle); }
  function tourStep() {
    if (!tourOn) return;
    const list = tourOrder(); const it = list[tourIdx % list.length];
    const { pos, c } = viewFor(it, 1.2); pos.y = EYE;
    controls.enabled = false;
    flyTo(pos, c, 3200, () => { if (tourOn) tourTimer = setTimeout(() => { tourIdx++; tourStep(); }, 5200); });
    hooks.tour?.(it.work, tourIdx % list.length, list.length);
  }
  function startTour() { if (focus) { unfocusArt(); hooks.focus?.(null); } tourOn = true; tourIdx = 0; dimTo = 0.7; tourStep(); }
  function stopTour() { if (!tourOn) return; tourOn = false; clearTimeout(tourTimer); dimTo = focus ? dimTo : 1; hooks.tour?.(null); if (!focus) controls.enabled = true; }

  // ---------- указатель ----------
  const ray = new THREE.Raycaster(); const ndc = new THREE.Vector2();
  let down = null, dragging = false, hoverObj = null;
  canvas.addEventListener("pointerdown", e => { down = { x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY }; dragging = false; if (tourOn) { stopTour(); } });
  canvas.addEventListener("pointermove", e => {
    if (down) {
      const dx = e.clientX - down.lx, dy = e.clientY - down.ly; down.lx = e.clientX; down.ly = e.clientY;
      if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) dragging = true;
      if (focus && dragging) { rot.vy = dx * 0.008; rot.vx = dy * 0.006; rot.y += rot.vy; rot.x = THREE.MathUtils.clamp(rot.x + rot.vx, -0.7, 0.7); }
    } else {
      const h = pick(e); if (h !== hoverObj) { hoverObj = h; canvas.classList.toggle("look", !!h); hooks.hover?.(h?.userData.work || (h?.userData.comb ? "comb" : h?.userData.artist ? "artist" : null)); }
    }
  });
  addEventListener("pointerup", e => {
    if (down && !dragging && e.target === canvas) {
      const h = pick(e);
      if (h?.userData.work) focusWork(items.find(i => i.work === h.userData.work));
      else if (h?.userData.comb) focusComb();
      else if (h?.userData.artist) { stopTour(); hooks.artist?.(); }
    }
    down = null;
  });
  function pick(e) {
    const r = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    scene.updateMatrixWorld(); ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObjects(clickables, true)[0];
    if (!hit) return null; let o = hit.object; while (o && !o.userData.work && !o.userData.comb && !o.userData.artist) o = o.parent; return o;
  }

  // ---------- размер и сдвиг под панель ----------
  let off = { right: 0, bottom: 0 };
  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.fov = w / h < 0.8 ? 68 : 55;
    const ox = focus ? off.right / 2 : 0, oy = focus ? off.bottom / 2 : 0;
    if (ox || oy) camera.setViewOffset(w, h, ox, oy, w, h); else camera.clearViewOffset();
    camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(canvas); addEventListener("resize", resize); resize();

  // ---------- цикл ----------
  const clock = new THREE.Clock();
  const tmpC = new THREE.Color();
  renderer.setAnimationLoop(() => {
    const t = clock.getElapsedTime(), now = performance.now();
    for (let i = tw.length - 1; i >= 0; i--) { const a = tw[i]; const k = Math.min(1, (now - a.t0) / a.dur); a.fn(k); if (k >= 1) { tw.splice(i, 1); a.done?.(); } }
    beamMat.uniforms.t.value = t; dust.material.uniforms.t.value = t; sky.material.uniforms.t.value = t;
    dim += (dimTo - dim) * 0.05; tmpC.setScalar(dim); for (const m of baked) m.color.copy(tmpC); if (domeMat) domeMat.uniforms.dim.value = dim; for (const q of quotes) q.material.opacity = 0.35 + dim * 0.65;
    beamMat.uniforms.k.value = 0.5 + dim * 0.5;
    orn.rotation.z = t * 0.004; orn.material.uniforms.k.value = 0.6 + dim * 0.4;
    for (const m of wallEyes) {
      const u = m.material.uniforms; u.t.value = t + m.position.x;
      const toCam = camera.position.clone().sub(m.position).normalize();
      const fwd = new THREE.Vector3(); m.getWorldDirection(fwd);
      const facing = Math.max(0, fwd.dot(camera.getWorldDirection(new THREE.Vector3()).negate()));
      u.k.value += ((focus ? 0.15 : 0.25 + facing * 0.6) - u.k.value) * 0.04;
      const loc = toCam.clone().applyQuaternion(m.quaternion.clone().invert());
      u.look.value.set(THREE.MathUtils.clamp(loc.x * 1.6, -1, 1), THREE.MathUtils.clamp(loc.y * 2, -1, 1));
    }
    combSpin.rotation.y = (focus?.kind === "comb" ? 0 : t * 0.45) + (focus?.kind === "comb" ? rot.y : 0);
    combSpin.position.y = Math.sin(t * 0.8) * 0.012;
    if (focus?.kind === "comb") combSpin.rotation.x = rot.x * 0.6; else combSpin.rotation.x *= 0.9;
    if (focus?.kind === "work") {
      const a = focus.item.art;
      if (!down) { rot.vy *= 0.94; rot.y += rot.vy; rot.x *= 0.96; }
      a.rotation.y = rot.y + Math.sin(t * 0.6) * 0.03; a.rotation.x = rot.x + Math.sin(t * 0.45) * 0.015;
    }
    for (const it of items) if (focus?.item !== it) { const tz = hoverObj?.userData.work === it.work ? 0.12 : 0; it.art.position.z += (tz - it.art.position.z) * 0.08; }
    if (!focus && !tourOn && controls.enabled) controls.update(); else camera.lookAt(controls.target);
    renderer.render(scene, camera);
  });

  function setLangAll() { drawQuotes(); backs.forEach(m => m.userData.draw(lang)); plates.forEach(({ m, w }) => { const f = m.material[4]; f.map?.dispose(); f.map = plateTex(w, lang); f.needsUpdate = true; }); }
  return {
    // вход: камера опускается из-под тюнлюка по спирали
    intro() {
      const p0 = camera.position.clone(), t0 = controls.target.clone();
      tween(4200, k => { const e = ease(k); const a = (1 - e) * 2.4; const r = THREE.MathUtils.lerp(0.6, HOME.pos.z, e);
        camera.position.set(Math.sin(a) * r, THREE.MathUtils.lerp(p0.y, HOME.pos.y, e), Math.cos(a) * r);
        controls.target.lerpVectors(t0, HOME.target, e); }, () => { if (!focus && !tourOn) controls.enabled = true; }, "cam");
    },
    focusId(id) { if (id === "comb") return focusComb(); const it = items.find(i => i.work.id === id); if (it) focusWork(it); },
    back, flip, startTour, stopTour,
    get touring() { return tourOn; },
    setLang(l) { lang = l; setLangAll(); },
    setOffset(o) { off = o; resize(); },
    get focus() { return focus; },
  };
}
