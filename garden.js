/* حديقتي — مشهد ثلاثي الأبعاد: جزيرة، شجرة تكبر مع الصلاة، رفيق له إكسسوارات، وأغراض للحديقة.
   كله رسم بالكود (Three.js) بدون ملفات خارجية. ما فيه أي بيانات هنا — الحالة تجي من index.html */
import * as THREE from 'three';

const G = {}; window.garden3d = G;
let renderer, scene, cam, sunL, hemi, fillL, lampL, sky, starPts, sunMesh, moonMesh, clouds = [];
let dyn, treeG, petG, itemsG, fxG, state = null, running = false, built = false, tPrev = 0, T = 0;
let yaw = 0.5, yawT = 0.5, pitch = 0.33, dist = 13.5, dragging = false, lastX = 0, lastY = 0, idleSpin = true, idleAt = 0;
const anim = []; // {fn(t,dt)}
const M = {}; // shared materials
const tmpM = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), tmpV = new THREE.Vector3(), tmpS = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);

/* ---------- utils ---------- */
function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const hash = s => { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
const lerp = (a, b, t) => a + (b - a) * t;
const col = (a, b, t) => new THREE.Color(a).lerp(new THREE.Color(b), t);
function canvasTex(w, h, draw, repeat) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat); } t.anisotropy = 4; return t; }
function noiseTex(base, spots, n, size = 256, rep = 1, seed = 7) { const r = rng(seed); return canvasTex(size, size, (g, w, h) => { g.fillStyle = base; g.fillRect(0, 0, w, h); for (let i = 0; i < n; i++) { g.fillStyle = spots[(r() * spots.length) | 0]; g.globalAlpha = .12 + r() * .25; const s = 2 + r() * 10; g.beginPath(); g.ellipse(r() * w, r() * h, s, s * (.4 + r()), r() * 3, 0, 7); g.fill(); } g.globalAlpha = 1; }, rep); }
function displace(geo, amp, freq, seed = 1) { const p = geo.attributes.position, v = new THREE.Vector3(); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const n = Math.sin(v.x * freq + seed) * Math.cos(v.y * freq * 1.3 + seed * 2) + Math.sin(v.z * freq * .8 + seed * 3) * .6; v.multiplyScalar(1 + n * amp); p.setXYZ(i, v.x, v.y, v.z); } geo.computeVertexNormals(); return geo; }
const mesh = (g, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true; return o; };
const std = (color, rough = .8, metal = 0, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...extra });
function alongY(geo, from, to) { const d = tmpV.copy(to).sub(from), len = d.length(); const m = new THREE.Mesh(geo); m.position.copy(from).addScaledVector(d, .5); m.quaternion.setFromUnitVectors(UP, d.normalize()); m.scale.y = len; return m; }

/* ---------- init ---------- */
function init() {
  if (built) return true;
  const cv = document.createElement('canvas'); cv.className = 'g3d'; cv.setAttribute('aria-label', 'حديقتي');
  try { renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: false, powerPreference: 'high-performance' }); } catch (e) { return false; }
  G.el = cv;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  scene = new THREE.Scene();
  cam = new THREE.PerspectiveCamera(36, 1, .1, 200);
  hemi = new THREE.HemisphereLight(0xcfe8ff, 0x55703a, 1.1); scene.add(hemi);
  sunL = new THREE.DirectionalLight(0xfff1d6, 3); sunL.castShadow = true; sunL.shadow.mapSize.set(1536, 1536);
  const sc = sunL.shadow.camera; sc.left = -7; sc.right = 7; sc.top = 9; sc.bottom = -4; sc.near = 1; sc.far = 40; sunL.shadow.bias = -.0006; sunL.shadow.normalBias = .03; sunL.shadow.radius = 4;
  scene.add(sunL, sunL.target);
  fillL = new THREE.DirectionalLight(0x9fc4ff, .5); fillL.position.set(-6, 4, 7); scene.add(fillL);
  lampL = new THREE.PointLight(0xffb45e, 0, 9, 1.6); scene.add(lampL);
  buildMaterials(); buildSky(); buildIsland();
  dyn = new THREE.Group(); scene.add(dyn);
  // سحب المشهد بالإصبع
  cv.style.touchAction = 'pan-y';
  cv.addEventListener('pointerdown', e => { dragging = true; lastX = e.clientX; lastY = e.clientY; idleSpin = false; try { cv.setPointerCapture(e.pointerId); } catch (_) { } });
  cv.addEventListener('pointermove', e => { if (!dragging) return; yawT += (e.clientX - lastX) * .008; pitch = Math.min(.75, Math.max(.12, pitch + (e.clientY - lastY) * .004)); lastX = e.clientX; lastY = e.clientY; });
  const up = () => { dragging = false; idleAt = T; }; cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  new ResizeObserver(resize).observe(cv);
  built = true; return true;
}
function resize() { if (!renderer || !G.el) return; const w = G.el.clientWidth, h = G.el.clientHeight; if (!w || !h) return; renderer.setSize(w, h, false); cam.aspect = w / h; cam.fov = w / h < .9 ? 40 : 34; cam.updateProjectionMatrix(); }

function buildMaterials() {
  M.bark = std(0xffffff, .95, 0, { map: canvasTex(128, 256, (g, w, h) => { g.fillStyle = '#9a7350'; g.fillRect(0, 0, w, h); const r = rng(3); for (let i = 0; i < 160; i++) { g.strokeStyle = ['#6e4c30', '#b08a62', '#5a3c26', '#c09a70'][(r() * 4) | 0]; g.globalAlpha = .5; g.lineWidth = 1 + r() * 3; const x = r() * w; g.beginPath(); g.moveTo(x, r() * h); g.bezierCurveTo(x + r() * 8 - 4, r() * h, x + r() * 8 - 4, r() * h, x + r() * 10 - 5, r() * h); g.stroke(); } }, 1) });
  M.bark.map.wrapS = M.bark.map.wrapT = THREE.RepeatWrapping; M.bark.map.repeat.set(2, 2);
  M.grass = std(0xffffff, .95, 0, { map: noiseTex('#5aa33c', ['#3f8a2c', '#79bd4a', '#4c9634', '#8fcc5a', '#356f25'], 2600, 512, 3, 11) });
  M.soil = std(0xffffff, 1, 0, { map: noiseTex('#7a5a3c', ['#5b4029', '#946f4a', '#4a3320', '#a58258'], 1400, 256, 2, 5), flatShading: true });
  M.rock = std(0x8d8f93, .95, 0, { flatShading: true });
  M.wood = std(0xffffff, .85, 0, { map: noiseTex('#b07a45', ['#8f5f31', '#c99056', '#7a4f28'], 500, 128, 1, 9) });
  M.woodDark = std(0x6d4526, .9);
  M.gold = std(0xffc94a, .25, .85, { emissive: 0x4a3200, emissiveIntensity: .25 });
  M.white = std(0xfbfbf8, .7); M.black = std(0x15171c, .35); M.pink = std(0xf6a5b8, .6);
  M.glassEye = new THREE.MeshPhysicalMaterial({ color: 0x0b0b10, roughness: .05, clearcoat: 1, clearcoatRoughness: .05 });
  M.water = new THREE.MeshPhysicalMaterial({ color: 0x3fa7c9, roughness: .08, metalness: .1, transmission: 0, clearcoat: 1, transparent: true, opacity: .82 });
  M.leafCard = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .75, side: THREE.DoubleSide, alphaTest: .5, map: canvasTex(64, 96, (g, w, h) => { g.clearRect(0, 0, w, h); const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#f4ffe0'); gr.addColorStop(1, '#cfe9a8'); g.fillStyle = gr; g.beginPath(); g.moveTo(w / 2, 2); g.bezierCurveTo(w * 1.05, h * .3, w * .95, h * .75, w / 2, h - 2); g.bezierCurveTo(w * .05, h * .75, -w * .05, h * .3, w / 2, 2); g.fill(); g.strokeStyle = 'rgba(60,110,40,.55)'; g.lineWidth = 2; g.beginPath(); g.moveTo(w / 2, 6); g.lineTo(w / 2, h - 4); g.stroke(); g.lineWidth = 1; for (let i = 1; i < 6; i++) { const y = h * i / 6.5 + 6; g.beginPath(); g.moveTo(w / 2, y); g.lineTo(w * .82, y - 10); g.moveTo(w / 2, y); g.lineTo(w * .18, y - 10); g.stroke(); } }) });
  M.petal = std(0xffffff, .6, 0, { side: THREE.DoubleSide });
}

/* ---------- sky ---------- */
const PH = {
  day: { top: '#3f8fe0', mid: '#8fc8f5', bot: '#dff3ff', sun: 0xfff3da, sunI: 3.2, hemiS: 0xcfe8ff, hemiG: 0x5c7a3c, hemiI: 1.15, exp: 1.05, fog: 0xcfe9fb, stars: 0 },
  dawn: { top: '#33508f', mid: '#f0a27b', bot: '#ffe2b8', sun: 0xffc08a, sunI: 2.2, hemiS: 0xffd3b0, hemiG: 0x4a5a3a, hemiI: .85, exp: 1, fog: 0xffd9bd, stars: .25 },
  sunset: { top: '#3a3f86', mid: '#f07f5a', bot: '#ffd08a', sun: 0xff9a55, sunI: 2.4, hemiS: 0xffb99a, hemiG: 0x4a4a3a, hemiI: .8, exp: 1, fog: 0xffc6a0, stars: .2 },
  night: { top: '#0b1236', mid: '#1f3a78', bot: '#3d5fa3', sun: 0xbfd0ff, sunI: 2.1, hemiS: 0x8fa8ea, hemiG: 0x35506a, hemiI: 1.25, exp: 1.35, fog: 0x2a4380, stars: 1 }
};
function buildSky() {
  const geo = new THREE.SphereGeometry(90, 32, 16);
  sky = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ side: THREE.BackSide, fog: false, depthWrite: false })); scene.add(sky);
  const r = rng(42), pos = [];
  for (let i = 0; i < 420; i++) { const a = r() * 6.283, y = .12 + r() * .88, rr = Math.sqrt(1 - y * y); pos.push(Math.cos(a) * rr * 80, y * 80, Math.sin(a) * rr * 80); }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  starPts = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false })); scene.add(starPts);
  sunMesh = new THREE.Mesh(new THREE.SphereGeometry(3.2, 24, 16), new THREE.MeshBasicMaterial({ color: 0xfff2c0, fog: false })); scene.add(sunMesh);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: canvasTex(128, 128, (g, w) => { const gr = g.createRadialGradient(w / 2, w / 2, 4, w / 2, w / 2, w / 2); gr.addColorStop(0, 'rgba(255,240,190,.9)'); gr.addColorStop(.35, 'rgba(255,220,150,.35)'); gr.addColorStop(1, 'rgba(255,220,150,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, w); }), transparent: true, depthWrite: false, fog: false })); halo.scale.setScalar(26); sunMesh.add(halo);
  moonMesh = new THREE.Mesh(new THREE.SphereGeometry(2.6, 24, 16), new THREE.MeshBasicMaterial({ fog: false, map: canvasTex(128, 64, (g, w, h) => { g.fillStyle = '#f4f1e2'; g.fillRect(0, 0, w, h); const q = rng(8); for (let i = 0; i < 26; i++) { g.fillStyle = 'rgba(170,170,160,.35)'; g.beginPath(); g.arc(q() * w, q() * h, 2 + q() * 7, 0, 7); g.fill(); } }) })); scene.add(moonMesh);
  const ct = canvasTex(256, 128, (g, w, h) => { const q = rng(21); for (let i = 0; i < 22; i++) { const x = 40 + q() * (w - 80), y = 50 + q() * 40, s = 18 + q() * 30; const gr = g.createRadialGradient(x, y, 2, x, y, s); gr.addColorStop(0, 'rgba(255,255,255,.95)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); } });
  for (let i = 0; i < 6; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: ct, transparent: true, opacity: .9, depthWrite: false, fog: false })); s.scale.set(22 + r() * 14, 9 + r() * 5, 1); s.position.set(-40 + r() * 80, 12 + r() * 16, -38 - r() * 20); s.userData.v = .25 + r() * .4; scene.add(s); clouds.push(s); }
}
function setPhase(name, sunFrac) {
  const p = PH[name] || PH.day;
  sky.material.map = canvasTex(8, 256, (g, w, h) => { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, p.top); gr.addColorStop(.52, p.mid); gr.addColorStop(.7, p.bot); gr.addColorStop(1, p.bot); g.fillStyle = gr; g.fillRect(0, 0, w, h); }); sky.material.needsUpdate = true;
  scene.fog = new THREE.Fog(p.fog, 30, 95);
  hemi.color.set(p.hemiS); hemi.groundColor.set(p.hemiG); hemi.intensity = p.hemiI; renderer.toneMappingExposure = p.exp;
  sunL.color.set(p.sun); sunL.intensity = p.sunI; starPts.material.opacity = p.stars;
  const night = name === 'night', f = night ? .35 : Math.min(.95, Math.max(.05, sunFrac));
  const az = lerp(-1.1, 1.1, f), el = night ? .9 : Math.max(.16, Math.sin(Math.PI * f)) * 1.05;
  const dir = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el) * .5 + .45).normalize();
  sunL.position.copy(dir).multiplyScalar(18); sunL.target.position.set(0, 1, 0);
  const far = new THREE.Vector3(Math.sin(az) * .9, Math.max(.12, Math.sin(Math.PI * f) * .55), -1).normalize().multiplyScalar(70);
  sunMesh.visible = !night; moonMesh.visible = night; sunMesh.position.copy(far); moonMesh.position.set(-22, 34, -60);
  sunMesh.material.color.set(name === 'day' ? 0xfff6d0 : 0xffc27a);
  clouds.forEach(c => { c.material.opacity = night ? .18 : name === 'day' ? .9 : .7; c.material.color.set(night ? 0x8fa3d9 : name === 'day' ? 0xffffff : 0xffd9c2); });
  fillL.intensity = night ? .25 : .5;
  G.night = night; G.dusk = name !== 'day';
}

/* ---------- island ---------- */
const groundY = (x, z) => .09 * Math.sin(x * .9 + 1) * Math.cos(z * .8) + .05 * Math.sin(x * 2.1 + z * 1.7);
function buildIsland() {
  const isl = new THREE.Group(); scene.add(isl);
  // الصخر تحت
  const prof = [[0, -3.4], [.7, -3.1], [1.5, -2.5], [2.5, -1.7], [3.4, -1.0], [4.1, -.45], [4.45, -.12], [4.5, 0]].map(([x, y]) => new THREE.Vector2(x, y));
  const rockG = new THREE.LatheGeometry(prof, 40); const rp = rockG.attributes.position, q = rng(5);
  for (let i = 0; i < rp.count; i++) { const y = rp.getY(i); if (y < -.05) { const k = 1 + (q() - .5) * .22; rp.setX(i, rp.getX(i) * k); rp.setZ(i, rp.getZ(i) * k); rp.setY(i, y + (q() - .5) * .25); } }
  rockG.computeVertexNormals(); const rock = mesh(rockG, M.soil); isl.add(rock);
  // سطح العشب
  const top = new THREE.CircleGeometry(4.5, 72, 0, Math.PI * 2); top.rotateX(-Math.PI / 2);
  const tp = top.attributes.position; for (let i = 0; i < tp.count; i++) { const x = tp.getX(i), z = tp.getZ(i), d = Math.hypot(x, z); tp.setY(i, groundY(x, z) * Math.min(1, (4.5 - d) * 1.2)); }
  top.computeVertexNormals(); const g = mesh(top, M.grass); g.castShadow = false; isl.add(g);
  // حافة عشب نازلة
  const rim = mesh(new THREE.TorusGeometry(4.44, .1, 8, 72), std(0x3f7d2c, 1)); rim.rotation.x = Math.PI / 2; rim.position.y = -.07; rim.scale.y = 1; isl.add(rim);
  // خصل عشب
  const blade = new THREE.ConeGeometry(.022, .17, 3); blade.translate(0, .085, 0);
  const N = 2600, im = new THREE.InstancedMesh(blade, std(0xffffff, .9), N), r = rng(77), c = new THREE.Color();
  for (let i = 0; i < N; i++) { const a = r() * 6.283, d = Math.sqrt(r()) * 4.3, x = Math.cos(a) * d, z = Math.sin(a) * d; tmpQ.setFromEuler(new THREE.Euler((r() - .5) * .5, r() * 6.28, (r() - .5) * .5)); const s = .6 + r() * 1.1; tmpM.compose(tmpV.set(x, groundY(x, z) - .01, z), tmpQ, tmpS.set(s, s * (.7 + r() * .8), s)); im.setMatrixAt(i, tmpM); c.setHSL(.26 + r() * .07, .5 + r() * .2, .38 + r() * .2); im.setColorAt(i, c); }
  im.receiveShadow = true; isl.add(im);
  // صخور صغيرة
  for (let i = 0; i < 9; i++) { const a = r() * 6.283, d = 3.2 + r() * 1.1, s = .12 + r() * .22; const rk = mesh(displace(new THREE.DodecahedronGeometry(s, 0), .15, 3, i), M.rock, Math.cos(a) * d, s * .35, Math.sin(a) * d); rk.rotation.set(r() * 3, r() * 3, r() * 3); rk.scale.y = .7; isl.add(rk); }
  // صخور معلقة تحت الجزيرة
  for (let i = 0; i < 5; i++) { const a = r() * 6.283, d = 4.8 + r() * 1.6, s = .25 + r() * .35; const rk = mesh(displace(new THREE.DodecahedronGeometry(s, 0), .2, 2, i + 20), M.soil, Math.cos(a) * d, -1.2 - r() * 1.8, Math.sin(a) * d); rk.userData.bob = r() * 6; anim.push(t => { rk.position.y += Math.sin(t * .6 + rk.userData.bob) * .0012; rk.rotation.y += .002; }); isl.add(rk); }
  G.island = isl;
}

/* ---------- tree ---------- */
const STAGE_NAMES = ['بذرة', 'نبتة', 'شتلة', 'شجيرة', 'شجرة صغيرة', 'شجرة', 'شجرة كبيرة', 'شجرة عملاقة'];
function buildTree(st) {
  const g = new THREE.Group(), r = rng(hash(st.kid || 'x') + st.stage * 13), stage = st.stage, health = st.health;
  const leafA = col(0xb9a13a, 0x3f9a3a, health), leafB = col(0xd6c05a, 0x7cc84a, health), leafC = col(0x8d7a2a, 0x2c7a34, health);
  const cards = [], blobs = [], tips = [];
  const leafMat = std(0xffffff, .85);
  function blob(p, rad) { const geo = displace(new THREE.SphereGeometry(rad, 18, 12), .22, 2.2 / rad * .6, r() * 9); const m = mesh(geo, leafMat.clone(), p.x, p.y, p.z); m.material.color.copy(leafC).lerp(leafA, r() * .5).multiplyScalar(.82); m.rotation.set(r() * 3, r() * 3, r() * 3); const pv = new THREE.Group(); pv.add(m); const ph = r() * 6; anim.push(t => { m.position.x = p.x + Math.sin(t * .9 + ph) * .03 * rad; m.rotation.z += Math.sin(t * 1.1 + ph) * .0006; }); g.add(pv); blobs.push({ p: p.clone(), rad }); const n = Math.round(70 * rad / .5); for (let i = 0; i < n; i++) { const a = r() * 6.283, b = Math.acos(2 * r() - 1), rr = rad * (.86 + r() * .3); cards.push({ x: p.x + Math.sin(b) * Math.cos(a) * rr, y: p.y + Math.cos(b) * rr * .95, z: p.z + Math.sin(b) * Math.sin(a) * rr, s: 1 + r() * 1.1 }); } }
  if (stage === 0) { // بذرة في تراب
    const mound = mesh(new THREE.SphereGeometry(.42, 20, 12, 0, 6.283, 0, 1.4), M.soil, 0, -.05, 0); mound.scale.y = .45; g.add(mound);
    const stem = mesh(new THREE.CylinderGeometry(.02, .03, .22, 6), std(0x6fbf4a, .7), 0, .22, 0); g.add(stem);
    for (const s of [-1, 1]) { const l = mesh(new THREE.SphereGeometry(.09, 12, 8), std(0x7cc84a, .7), s * .08, .34, 0); l.scale.set(1, .25, .6); l.rotation.z = s * .5; g.add(l); anim.push(t => { l.rotation.z = s * (.5 + Math.sin(t * 2) * .08); }); }
  } else if (stage <= 2) {
    const h = stage === 1 ? .7 : 1.5, rad = stage === 1 ? .035 : .06;
    const stem = mesh(new THREE.CylinderGeometry(rad * .6, rad, h, 8), stage === 1 ? std(0x6fbf4a, .7) : M.bark, 0, h / 2, 0); g.add(stem);
    const n = stage === 1 ? 5 : 3;
    if (stage === 1) for (let i = 0; i < n; i++) { const a = i / n * 6.283, y = h * (.45 + i * .11); const l = mesh(new THREE.SphereGeometry(.16, 12, 8), std(leafB, .7), Math.cos(a) * .14, y, Math.sin(a) * .14); l.scale.set(1, .18, .55); l.rotation.set(0, -a, .5); g.add(l); }
    else { blob(new THREE.Vector3(0, h + .15, 0), .42); blob(new THREE.Vector3(.25, h - .1, .1), .3); blob(new THREE.Vector3(-.22, h - .05, -.12), .3); tips.push(new THREE.Vector3(0, h, 0)); }
  } else {
    const H = 1.5 + .42 * (stage - 3), R = .13 + .045 * (stage - 3), depthMax = Math.min(3, stage - 2);
    function branch(from, dir, len, rad, depth) {
      const to = from.clone().addScaledVector(dir, len);
      const geo = new THREE.CylinderGeometry(rad * .68, rad, 1, depth === depthMax ? 14 : 8, 1); const b = alongY(geo, from, to); b.material = M.bark; b.castShadow = true; b.receiveShadow = true; g.add(b);
      const joint = mesh(new THREE.SphereGeometry(rad * .7, 8, 6), M.bark, to.x, to.y, to.z); g.add(joint);
      if (depth === 0) { blob(to.clone().addScaledVector(dir, .15), .5 + r() * .25 + stage * .03); tips.push(to.clone()); return; }
      const n = depth === depthMax ? 3 + (stage > 5 ? 1 : 0) : 2 + (r() > .5 ? 1 : 0);
      for (let i = 0; i < n; i++) { const a = i / n * 6.283 + r() * .9, tilt = .55 + r() * .35; const d = new THREE.Vector3(Math.cos(a) * Math.sin(tilt), Math.cos(tilt), Math.sin(a) * Math.sin(tilt)).lerp(dir, .25).normalize(); branch(to, d, len * (.62 + r() * .12), rad * .62, depth - 1); }
      if (depth === depthMax) blob(to.clone().add(new THREE.Vector3(0, len * .75, 0)), .6 + stage * .05);
    }
    // جذور
    for (let i = 0; i < 5; i++) { const a = i / 5 * 6.283 + .3; const rt = alongY(new THREE.CylinderGeometry(R * .25, R * .55, 1, 6), new THREE.Vector3(Math.cos(a) * R * .5, .12, Math.sin(a) * R * .5), new THREE.Vector3(Math.cos(a) * R * 3.2, -.05, Math.sin(a) * R * 3.2)); rt.material = M.bark; rt.castShadow = true; g.add(rt); }
    branch(new THREE.Vector3(0, 0, 0), new THREE.Vector3(.04, 1, .02).normalize(), H, R, depthMax);
  }
  // أوراق مفصلة
  if (cards.length) { const lg = new THREE.PlaneGeometry(.2, .3); const im = new THREE.InstancedMesh(lg, M.leafCard, cards.length), c = new THREE.Color(); cards.forEach((k, i) => { tmpQ.setFromEuler(new THREE.Euler(r() * 6.28, r() * 6.28, r() * 6.28)); tmpM.compose(tmpV.set(k.x, k.y, k.z), tmpQ, tmpS.setScalar(k.s)); im.setMatrixAt(i, tmpM); c.copy(leafA).lerp(leafB, r()).lerp(leafC, r() * .4); im.setColorAt(i, c); }); im.castShadow = true; g.add(im); }
  // ثمار اليوم (كل صلاة في وقتها ثمرة)
  G._fruits = [];
  const fruitMat = new THREE.MeshPhysicalMaterial({ color: 0xe8402a, roughness: .25, clearcoat: 1, clearcoatRoughness: .15, emissive: 0x7a1a08, emissiveIntensity: G.night ? .9 : .15 });
  for (let i = 0; i < Math.min(st.fruits, 8) && blobs.length; i++) { const b = blobs[(i * 2 + 1) % blobs.length], a = 1.57 + (i - 2) * .55; const p = new THREE.Vector3(b.p.x + Math.cos(a) * b.rad * .8, b.p.y - b.rad * .62, b.p.z + Math.sin(a) * b.rad * .8 + .1); const f = new THREE.Group(); f.position.copy(p); const body = mesh(new THREE.SphereGeometry(.15, 18, 14), fruitMat); body.scale.y = .95; f.add(body, mesh(new THREE.CylinderGeometry(.008, .012, .12, 5), M.woodDark, 0, .15, 0)); const lf = mesh(new THREE.SphereGeometry(.05, 8, 6), std(0x4fae3e, .7), .04, .19, 0); lf.scale.set(1, .2, .6); f.add(lf); anim.push(t => { if (!f.userData.drop) f.rotation.z = Math.sin(t * 1.3 + i) * .08; }); G._fruits.push(f); g.add(f); }
  // أزهار
  const nb = Math.min(st.flowers, 14);
  for (let i = 0; i < nb && blobs.length; i++) { const b = blobs[i % blobs.length], a = r() * 6.283, e = r() * 1.2; const fl = flower(.09, 0xffe6f0, 0xffc83d); fl.position.set(b.p.x + Math.cos(a) * Math.cos(e) * b.rad * 1.04, b.p.y + Math.sin(e) * b.rad * 1.04, b.p.z + Math.sin(a) * Math.cos(e) * b.rad * 1.04); fl.lookAt(b.p.clone().multiplyScalar(-1).add(fl.position.clone().multiplyScalar(2))); g.add(fl); }
  // فوانيس الحفظ (كل سورة فانوس صغير)
  for (let i = 0; i < Math.min(st.lanterns, 8) && blobs.length; i++) { const b = blobs[(i * 2) % blobs.length], a = 1.57 + (i - 3.5) * .5; const l = miniLantern(); l.scale.setScalar(1.5); l.position.set(b.p.x + Math.cos(a) * b.rad * .55, b.p.y - b.rad - .28, b.p.z + Math.sin(a) * b.rad * .55); anim.push(t => { l.rotation.z = Math.sin(t * 1.2 + i) * .1; }); g.add(l); }
  g.userData.top = (stage < 3 ? [.5, .9, 1.9][stage] : 1.5 + .42 * (stage - 3) + 1.7);
  return g;
}
function flower(s, petal, center) { const g = new THREE.Group(), pm = M.petal.clone(); pm.color.set(petal); for (let i = 0; i < 5; i++) { const p = mesh(new THREE.SphereGeometry(s, 10, 8), pm); p.scale.set(1, .25, .6); const a = i / 5 * 6.283; p.position.set(Math.cos(a) * s * .9, 0, Math.sin(a) * s * .9); p.rotation.y = -a; g.add(p); } g.add(mesh(new THREE.SphereGeometry(s * .45, 10, 8), std(center, .5), 0, s * .1, 0)); return g; }
function miniLantern() { const g = new THREE.Group(); g.add(mesh(new THREE.CylinderGeometry(.004, .004, .22, 4), M.woodDark, 0, .2, 0)); const glow = new THREE.MeshStandardMaterial({ color: 0xffd98a, emissive: 0xffb347, emissiveIntensity: G.night ? 2.4 : G.dusk ? 1.3 : .5, roughness: .4 }); g.add(mesh(new THREE.CylinderGeometry(.05, .06, .11, 6), glow)); g.add(mesh(new THREE.ConeGeometry(.075, .06, 6), M.gold, 0, .085, 0)); g.add(mesh(new THREE.CylinderGeometry(.065, .05, .02, 6), M.gold, 0, -.065, 0)); return g; }

/* ---------- pets ---------- */
const FUR = {
  cat: { def: ['#e29a4a', '#b86a22', '#fff3e0'], gray: ['#9aa1ab', '#5f6672', '#f2f2f2'], white: ['#f7f4ee', '#d9d2c4', '#ffffff'], black: ['#2b2b33', '#15151b', '#f0f0f0'] },
  rabbit: { def: ['#f3efe8', '#d8cfc0', '#ffffff'], gray: ['#a9a39b', '#7b756d', '#f0ede8'], white: ['#c98f5a', '#9b6a3c', '#fbefe0'], black: ['#3a3536', '#1f1c1d', '#e9e4e0'] },
  chick: { def: ['#ffd84a', '#f2b824', '#fff3b0'], gray: ['#f7f1e0', '#e2d7b8', '#ffffff'], white: ['#ffb45e', '#e98a2a', '#ffe1b8'], black: ['#7a5a3c', '#5b4029', '#e8d2b4'] }
};
function furMat(c1, c2, seed, stripes) { return std(0xffffff, .92, 0, { map: canvasTex(256, 256, (g, w, h) => { g.fillStyle = c1; g.fillRect(0, 0, w, h); const r = rng(seed); if (stripes) { g.strokeStyle = c2; g.globalAlpha = .55; for (let i = 0; i < 9; i++) { g.lineWidth = 6 + r() * 8; g.beginPath(); const y = i * h / 9 + r() * 10; g.moveTo(0, y); g.bezierCurveTo(w * .3, y + 14, w * .6, y - 14, w, y + 6); g.stroke(); } } g.globalAlpha = .16; for (let i = 0; i < 2600; i++) { g.strokeStyle = r() > .5 ? c2 : '#ffffff'; g.lineWidth = 1; const x = r() * w, y = r() * h; g.beginPath(); g.moveTo(x, y); g.lineTo(x + r() * 3 - 1.5, y + 4 + r() * 5); g.stroke(); } g.globalAlpha = 1; }) }); }
function eye(R, iris) { const g = new THREE.Group(); const sc = mesh(new THREE.SphereGeometry(R, 20, 16), std(0xffffff, .25)); g.add(sc); const ir = mesh(new THREE.SphereGeometry(R * .72, 20, 16), new THREE.MeshPhysicalMaterial({ color: iris, roughness: .15, clearcoat: 1 }), 0, 0, R * .42); ir.castShadow = false; g.add(ir); const pu = mesh(new THREE.SphereGeometry(R * .42, 16, 12), M.glassEye, 0, 0, R * .78); pu.castShadow = false; pu.scale.z = .5; g.add(pu); const hl = mesh(new THREE.SphereGeometry(R * .16, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff }), R * .28, R * .32, R * 1.02); hl.castShadow = false; g.add(hl); const lid = { g }; anim.push(t => { const k = (t * .7 + R * 50) % 4.2; g.scale.y = k < .12 ? Math.max(.08, Math.abs(k - .06) / .06) : 1; }); return g; }
function buildPet(st) {
  const kind = FUR[st.pet] ? st.pet : 'cat', pal = FUR[kind][st.col] || FUR[kind].def, g = new THREE.Group(), seed = hash(st.kid + kind);
  const fur = furMat(pal[0], pal[1], seed, kind === 'cat'), light = furMat(pal[2], pal[0], seed + 1, false);
  const A = { head: new THREE.Group(), R: .3, neckY: .55, neckR: .2, backZ: -.3, backY: .5, eyeY: .05, eyeX: .12, eyeZ: .26 };
  if (kind === 'cat') {
    const body = mesh(new THREE.CapsuleGeometry(.27, .36, 8, 18), fur, 0, .44, -.05); body.rotation.x = Math.PI / 2; body.scale.set(1, 1, 1.05); g.add(body);
    const chest = mesh(new THREE.SphereGeometry(.2, 16, 12), light, 0, .42, .2); chest.scale.set(.85, 1, .7); g.add(chest);
    for (const [x, z] of [[-.15, .2], [.15, .2], [-.16, -.25], [.16, -.25]]) { g.add(mesh(new THREE.CapsuleGeometry(.075, .2, 6, 10), fur, x, .17, z)); const paw = mesh(new THREE.SphereGeometry(.085, 12, 8), light, x, .05, z + .03); paw.scale.set(1, .6, 1.25); g.add(paw); }
    const tail = new THREE.Group(); tail.position.set(0, .5, -.42); const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, .18, -.16), new THREE.Vector3(.04, .42, -.2), new THREE.Vector3(.1, .62, -.1), new THREE.Vector3(.12, .7, .02)]); tail.add(mesh(new THREE.TubeGeometry(curve, 20, .055, 10), fur)); tail.add(mesh(new THREE.SphereGeometry(.06, 10, 8), light, .12, .7, .02)); g.add(tail); anim.push(t => { tail.rotation.z = Math.sin(t * 1.6) * .28; tail.rotation.x = Math.sin(t * .9) * .08; });
    A.head.position.set(0, .82, .22); A.R = .29; const hd = mesh(new THREE.SphereGeometry(.29, 28, 22), fur); hd.scale.set(1.08, .95, 1); A.head.add(hd);
    const muzzle = mesh(new THREE.SphereGeometry(.13, 16, 12), light, 0, -.08, .21); muzzle.scale.set(1.25, .8, .8); A.head.add(muzzle);
    for (const s of [-1, 1]) { const ear = mesh(new THREE.ConeGeometry(.11, .2, 4), fur, s * .17, .27, 0); ear.rotation.set(-.1, s * .5 + Math.PI / 4, s * -.25); A.head.add(ear); const inner = mesh(new THREE.ConeGeometry(.065, .13, 4), M.pink, s * .168, .255, .025); inner.rotation.copy(ear.rotation); A.head.add(inner); const ck = mesh(new THREE.SphereGeometry(.08, 10, 8), light, s * .17, -.1, .14); ck.scale.set(1, .7, .7); A.head.add(ck); for (let i = -1; i <= 1; i++) { const w = mesh(new THREE.CylinderGeometry(.004, .002, .26, 4), M.white, s * .25, -.08 + i * .03, .2); w.rotation.z = Math.PI / 2 + s * i * .18; w.rotation.y = s * -.35; w.castShadow = false; A.head.add(w); } }
    const nose = mesh(new THREE.SphereGeometry(.03, 10, 8), std(0xe77a8c, .4), 0, -.045, .315); nose.scale.set(1.2, .8, .8); A.head.add(nose);
    for (const s of [-1, 1]) { const e = eye(.062, kind === 'cat' && pal === FUR.cat.black ? 0xf2c230 : 0x6fbf5a); e.position.set(s * .115, .045, .235); e.rotation.y = s * .22; A.head.add(e); }
    A.eyeX = .115; A.eyeY = .045; A.eyeZ = .3; A.neckY = .62; A.neckR = .21; A.neckZ = .12; A.backY = .7; A.backZ = -.12;
  } else if (kind === 'rabbit') {
    const body = mesh(new THREE.SphereGeometry(.33, 24, 18), fur, 0, .38, -.04); body.scale.set(.95, 1.05, 1.1); g.add(body);
    const belly = mesh(new THREE.SphereGeometry(.24, 16, 12), light, 0, .36, .16); belly.scale.set(.85, 1, .6); g.add(belly);
    for (const s of [-1, 1]) { const foot = mesh(new THREE.SphereGeometry(.11, 12, 10), light, s * .17, .06, .14); foot.scale.set(.8, .5, 1.7); g.add(foot); const hand = mesh(new THREE.SphereGeometry(.07, 10, 8), fur, s * .16, .42, .27); hand.scale.set(.8, 1.2, .8); g.add(hand); }
    g.add(mesh(new THREE.SphereGeometry(.11, 14, 10), M.white, 0, .3, -.38));
    A.head.position.set(0, .84, .1); A.R = .27; const hd = mesh(new THREE.SphereGeometry(.27, 28, 22), fur); hd.scale.set(1.02, .95, .98); A.head.add(hd);
    for (const s of [-1, 1]) { const ear = new THREE.Group(); ear.position.set(s * .1, .22, -.02); const e1 = mesh(new THREE.CapsuleGeometry(.065, .34, 6, 12), fur, 0, .22, 0); e1.scale.z = .55; ear.add(e1); const e2 = mesh(new THREE.CapsuleGeometry(.038, .28, 6, 10), M.pink, 0, .22, .028); e2.scale.z = .3; ear.add(e2); ear.rotation.z = s * -.18; A.head.add(ear); anim.push(t => { ear.rotation.x = Math.sin(t * 1.1 + s) * .07 - .08; ear.rotation.z = s * (-.18 - Math.max(0, Math.sin(t * .5 + s * 2)) * .12); }); const ck = mesh(new THREE.SphereGeometry(.1, 12, 10), light, s * .11, -.09, .17); ck.scale.set(1, .8, .8); A.head.add(ck); for (let i = -1; i <= 1; i++) { const w = mesh(new THREE.CylinderGeometry(.003, .002, .22, 4), M.white, s * .24, -.09 + i * .028, .17); w.rotation.z = Math.PI / 2 + s * i * .16; w.rotation.y = s * -.3; w.castShadow = false; A.head.add(w); } const e = eye(.055, 0x5a3a22); e.position.set(s * .125, .04, .215); e.rotation.y = s * .35; A.head.add(e); }
    const nose = mesh(new THREE.SphereGeometry(.028, 10, 8), std(0xf08a9c, .4), 0, -.04, .268); A.head.add(nose);
    const teeth = mesh(new THREE.BoxGeometry(.04, .035, .01), M.white, 0, -.14, .235); A.head.add(teeth);
    A.eyeX = .125; A.eyeY = .04; A.eyeZ = .275; A.neckY = .62; A.neckR = .2; A.neckZ = .05; A.backY = .62; A.backZ = -.24;
    anim.push(t => { const k = (t % 5); g.position.y = k < .5 ? Math.sin(k / .5 * Math.PI) * .22 : 0; });
  } else { // chick
    const body = mesh(new THREE.SphereGeometry(.33, 24, 18), fur, 0, .4, -.02); body.scale.set(1, .95, 1.08); g.add(body);
    const belly = mesh(new THREE.SphereGeometry(.24, 16, 12), light, 0, .36, .14); belly.scale.set(.9, .9, .7); g.add(belly);
    const tailF = mesh(new THREE.ConeGeometry(.1, .22, 6), fur, 0, .5, -.36); tailF.rotation.x = -1; g.add(tailF);
    for (const s of [-1, 1]) { const wing = new THREE.Group(); wing.position.set(s * .29, .46, -.02); const wm = mesh(new THREE.SphereGeometry(.17, 14, 10), fur, 0, -.08, 0); wm.scale.set(.35, 1, .8); wing.add(wm); g.add(wing); anim.push(t => { const f = (t % 6) < .9 ? Math.sin(t * 22) * .5 + .5 : 0; wing.rotation.z = s * (.12 + f * .7); }); const leg = mesh(new THREE.CylinderGeometry(.018, .018, .14, 6), std(0xf28c28, .6), s * .11, .07, .02); g.add(leg); for (let i = -1; i <= 1; i++) { const toe = mesh(new THREE.CapsuleGeometry(.014, .08, 4, 6), std(0xf28c28, .6), s * .11 + i * .035, .012, .07); toe.rotation.x = Math.PI / 2; toe.rotation.z = i * -.4; g.add(toe); } }
    A.head.position.set(0, .8, .12); A.R = .24; A.head.add(mesh(new THREE.SphereGeometry(.24, 26, 20), fur));
    const beak = mesh(new THREE.ConeGeometry(.055, .12, 8), std(0xf28c28, .45), 0, -.03, .27); beak.rotation.x = Math.PI / 2; beak.scale.y = 1; A.head.add(beak);
    for (let i = 0; i < 3; i++) { const tf = mesh(new THREE.ConeGeometry(.03, .1, 5), fur, (i - 1) * .04, .26, -.02); tf.rotation.z = (i - 1) * -.35; A.head.add(tf); }
    for (const s of [-1, 1]) { const e = eye(.045, 0x2a1a10); e.position.set(s * .11, .05, .195); e.rotation.y = s * .4; A.head.add(e); const ck = mesh(new THREE.SphereGeometry(.035, 10, 8), std(0xff9a8a, .7, 0, { transparent: true, opacity: .6 }), s * .16, -.04, .16); ck.scale.z = .3; ck.castShadow = false; A.head.add(ck); }
    A.eyeX = .11; A.eyeY = .05; A.eyeZ = .245; A.neckY = .6; A.neckR = .2; A.neckZ = .06; A.backY = .6; A.backZ = -.26;
    anim.push(t => { const k = t % 3.4; g.rotation.x = k < .5 ? Math.sin(k / .5 * Math.PI) * .25 : 0; });
  }
  g.add(A.head);
  anim.push(t => { A.head.rotation.y = Math.sin(t * .6) * .22; A.head.rotation.z = Math.sin(t * .43) * .06; A.head.rotation.x = Math.sin(t * .8) * .04; g.scale.y = 1 + Math.sin(t * 2.2) * .012; });
  accessories(g, A, st);
  return g;
}

/* ---------- accessories ---------- */
function accessories(g, A, st) {
  const eq = st.eq || {}, R = A.R, H = A.head, kc = new THREE.Color(st.color || '#0f8b8d');
  switch (eq.head) {
    case 'kufi': { const c = mesh(new THREE.CylinderGeometry(R * .7, R * .82, R * .5, 28), std(0xfdfdf8, .8), 0, R * .78, 0); H.add(c); const top = mesh(new THREE.SphereGeometry(R * .7, 24, 10, 0, 6.283, 0, 1.2), std(0xfdfdf8, .8), 0, R * 1.0, 0); top.scale.y = .25; H.add(top); for (let i = 0; i < 16; i++) { const a = i / 16 * 6.283; const d = mesh(new THREE.OctahedronGeometry(R * .05), M.gold, Math.cos(a) * R * .78, R * .72, Math.sin(a) * R * .78); H.add(d); } const band = mesh(new THREE.TorusGeometry(R * .81, R * .018, 6, 40), M.gold, 0, R * .56, 0); band.rotation.x = Math.PI / 2; H.add(band); break; }
    case 'straw': { const straw = std(0xffffff, .9, 0, { map: canvasTex(128, 128, (g2, w, h) => { g2.fillStyle = '#e3c27a'; g2.fillRect(0, 0, w, h); g2.strokeStyle = '#b8944c'; g2.lineWidth = 2; for (let i = 0; i < 26; i++) { g2.beginPath(); g2.moveTo(0, i * 5); g2.lineTo(w, i * 5 + 3); g2.stroke(); } g2.globalAlpha = .4; for (let i = 0; i < 26; i++) { g2.beginPath(); g2.moveTo(i * 5, 0); g2.lineTo(i * 5 + 3, h); g2.stroke(); } }, 3) }); const brim = mesh(new THREE.CylinderGeometry(R * 1.55, R * 1.6, R * .06, 36), straw, 0, R * .7, 0); brim.rotation.z = .06; H.add(brim); const crown = mesh(new THREE.CylinderGeometry(R * .68, R * .8, R * .55, 28), straw, 0, R * .98, 0); H.add(crown); const band = mesh(new THREE.CylinderGeometry(R * .81, R * .82, R * .16, 28), std(0xc0392b, .7), 0, R * .82, 0); H.add(band); break; }
    case 'crown': { const ring = mesh(new THREE.CylinderGeometry(R * .62, R * .6, R * .3, 28, 1, true), M.gold, 0, R * .88, 0); ring.material.side = THREE.DoubleSide; H.add(ring); for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283; H.add(mesh(new THREE.ConeGeometry(R * .13, R * .34, 4), M.gold, Math.cos(a) * R * .6, R * 1.18, Math.sin(a) * R * .6)); const gem = mesh(new THREE.SphereGeometry(R * .07, 10, 8), new THREE.MeshPhysicalMaterial({ color: [0xe0245e, 0x2f6fdb, 0x1f9d55][i % 3], roughness: .1, clearcoat: 1, emissive: [0x5a0a20, 0x0a2060, 0x0a4020][i % 3], emissiveIntensity: .5 }), Math.cos(a) * R * .63, R * .88, Math.sin(a) * R * .63); H.add(gem); H.add(mesh(new THREE.SphereGeometry(R * .055, 8, 6), M.gold, Math.cos(a) * R * .6, R * 1.37, Math.sin(a) * R * .6)); } break; }
    case 'bow': { const bm = std(0xe2557b, .55); const b = new THREE.Group(); b.position.set(R * .5, R * .92, R * .2); b.rotation.z = -.5; for (const s of [-1, 1]) { const w = mesh(new THREE.ConeGeometry(R * .26, R * .46, 16), bm, s * R * .24, 0, 0); w.rotation.z = s * Math.PI / 2; w.scale.z = .5; b.add(w); const tl = mesh(new THREE.BoxGeometry(R * .13, R * .4, R * .03), bm, s * R * .1, -R * .26, 0); tl.rotation.z = s * .3; b.add(tl); } b.add(mesh(new THREE.SphereGeometry(R * .1, 12, 10), bm)); H.add(b); break; }
    case 'cap': { const cm = std(kc, .7); const dome = mesh(new THREE.SphereGeometry(R * 1.03, 28, 14, 0, 6.283, 0, 1.35), cm, 0, R * .22, 0); H.add(dome); const visor = mesh(new THREE.CylinderGeometry(R * .7, R * .7, R * .05, 24, 1, false, -1.1, 2.2), cm, 0, R * .5, R * .75); visor.scale.z = 1.1; visor.rotation.x = .15; H.add(visor); H.add(mesh(new THREE.SphereGeometry(R * .09, 10, 8), M.white, 0, R * 1.24, 0)); break; }
    case 'flowers': { const ring = mesh(new THREE.TorusGeometry(R * .78, R * .05, 8, 36), std(0x3f8a2c, .8), 0, R * .62, 0); ring.rotation.x = Math.PI / 2 + .12; H.add(ring); const cols = [0xff8fab, 0xffffff, 0xffd166, 0xc9a7ff]; for (let i = 0; i < 9; i++) { const a = i / 9 * 6.283; const f = flower(R * .14, cols[i % 4], 0xffc83d); f.position.set(Math.cos(a) * R * .78, R * .66 + Math.sin(a) * R * .09, Math.sin(a) * R * .78); f.rotation.set(Math.sin(a) * .9, 0, -Math.cos(a) * .9); H.add(f); } break; }
  }
  if (eq.face === 'glasses' || eq.face === 'sun') { const sun = eq.face === 'sun', fm = sun ? M.black : std(0x7a4a2a, .4, .3); const gg = new THREE.Group(); gg.position.set(0, A.eyeY, A.eyeZ + R * .06); for (const s of [-1, 1]) { const rim = mesh(new THREE.TorusGeometry(R * .27, R * .035, 8, 28), fm, s * A.eyeX * 1.08, 0, 0); gg.add(rim); const lens = mesh(new THREE.CircleGeometry(R * .26, 24), new THREE.MeshPhysicalMaterial({ color: sun ? 0x101418 : 0xbfe6ff, roughness: .05, transparent: true, opacity: sun ? .92 : .22, clearcoat: 1 }), s * A.eyeX * 1.08, 0, 0); lens.castShadow = false; gg.add(lens); const arm = mesh(new THREE.CylinderGeometry(R * .025, R * .025, R * .9, 6), fm, s * (A.eyeX * 1.08 + R * .3), 0, -R * .42); arm.rotation.x = Math.PI / 2; arm.rotation.z = s * -.12; gg.add(arm); } gg.add(mesh(new THREE.CylinderGeometry(R * .025, R * .025, A.eyeX * 2.16 - R * .5, 6), fm).rotateZ(Math.PI / 2)); H.add(gg); }
  const nz = A.neckZ || 0;
  switch (eq.neck) {
    case 'collar': { const c = mesh(new THREE.TorusGeometry(A.neckR, .028, 8, 32), std(0xc0392b, .6), 0, A.neckY, nz); c.rotation.x = Math.PI / 2 + .25; g.add(c); const bell = mesh(new THREE.SphereGeometry(.05, 14, 10), M.gold, 0, A.neckY - .07, nz + A.neckR + .01); g.add(bell); anim.push(t => { bell.position.x = Math.sin(t * 3) * .012; }); break; }
    case 'scarf': { const sm = std(0xffffff, .9, 0, { map: canvasTex(64, 64, (g2, w, h) => { g2.fillStyle = '#' + kc.getHexString(); g2.fillRect(0, 0, w, h); g2.fillStyle = 'rgba(255,255,255,.75)'; for (let i = 0; i < 4; i++) g2.fillRect(i * 16, 0, 7, h); }, 4) }); const s = mesh(new THREE.TorusGeometry(A.neckR + .01, .06, 10, 32), sm, 0, A.neckY, nz); s.rotation.x = Math.PI / 2 + .2; s.scale.z = 1; g.add(s); const end = mesh(new THREE.BoxGeometry(.11, .3, .035), sm, .12, A.neckY - .18, nz + A.neckR + .02); end.rotation.z = .15; g.add(end); anim.push(t => { end.rotation.x = Math.sin(t * 1.8) * .12; }); break; }
    case 'bowtie': { const bm = std(0x2f3a8f, .55); for (const s of [-1, 1]) { const w = mesh(new THREE.ConeGeometry(.07, .13, 14), bm, s * .065, A.neckY - .03, nz + A.neckR + .03); w.rotation.z = s * Math.PI / 2; w.scale.z = .5; g.add(w); } g.add(mesh(new THREE.SphereGeometry(.03, 10, 8), bm, 0, A.neckY - .03, nz + A.neckR + .035)); break; }
    case 'medal': { const rb = mesh(new THREE.TorusGeometry(A.neckR, .022, 6, 32), std(0x2f6fdb, .7), 0, A.neckY, nz); rb.rotation.x = Math.PI / 2 + .35; g.add(rb); const md = new THREE.Group(); md.position.set(0, A.neckY - .13, nz + A.neckR + .03); const disc = mesh(new THREE.CylinderGeometry(.075, .075, .016, 28), M.gold); disc.rotation.x = Math.PI / 2; md.add(disc); const sh = new THREE.Shape(); for (let i = 0; i < 10; i++) { const a = Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? .02 : .048; i ? sh.lineTo(Math.cos(a) * rr, Math.sin(a) * rr) : sh.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); } const stg = mesh(new THREE.ExtrudeGeometry(sh, { depth: .008, bevelEnabled: false }), std(0xfff2b0, .3, .6), 0, 0, .008); md.add(stg); g.add(md); anim.push(t => { md.rotation.z = Math.sin(t * 2) * .08; }); break; }
  }
  switch (eq.back) {
    case 'bag': { const bm = std(kc, .75); const bag = new THREE.Group(); bag.position.set(0, A.backY - .12, A.backZ - .14); const body = mesh(new THREE.CapsuleGeometry(.13, .12, 6, 14), bm); body.scale.set(1.15, 1, .75); bag.add(body); const pocket = mesh(new THREE.BoxGeometry(.2, .12, .05), std(kc.clone().multiplyScalar(.75), .75), 0, -.06, -.1); bag.add(pocket); bag.add(mesh(new THREE.SphereGeometry(.018, 8, 6), M.gold, 0, -.02, -.13)); for (const s of [-1, 1]) { const strap = mesh(new THREE.TorusGeometry(.17, .018, 6, 20, Math.PI), std(0x3a2a1a, .8), s * .1, .02, .12); strap.rotation.y = Math.PI / 2; bag.add(strap); } g.add(bag); break; }
    case 'cape': { const cg = new THREE.PlaneGeometry(.52, .62, 10, 10); const cm = std(0xc0392b, .65, 0, { side: THREE.DoubleSide }); const cape = mesh(cg, cm, 0, A.backY - .2, A.backZ - .06); cape.rotation.x = .28; const base = cg.attributes.position.array.slice(); anim.push(t => { const p = cg.attributes.position; for (let i = 0; i < p.count; i++) { const x = base[i * 3], y = base[i * 3 + 1]; const k = (.31 - y) / .62; p.setZ(i, -Math.abs(x) * .35 - k * (.12 + Math.sin(t * 2.4 + x * 6 + y * 4) * .05 * k * 2)); } p.needsUpdate = true; cg.computeVertexNormals(); }); g.add(cape); const clasp = mesh(new THREE.SphereGeometry(.03, 10, 8), M.gold, 0, A.backY + .08, (A.neckZ || 0) + A.neckR); g.add(clasp); break; }
  }
}

/* ---------- garden items ---------- */
function buildItems(st) {
  const g = new THREE.Group(), on = st.items || {}, r = rng(99);
  if (on.path) for (let i = 0; i < 7; i++) { const z = 4.0 - i * .52, x = Math.sin(i * .9) * .35 + .6 - i * .1; const s = mesh(new THREE.CylinderGeometry(.24 + r() * .06, .26, .06, 7), std(0xb9b4a8, .95, 0, { flatShading: true }), x, groundY(x, z) + .02, z); s.rotation.y = r() * 3; s.scale.z = .8; g.add(s); }
  if (on.fence) for (let i = 0; i <= 16; i++) { const a = Math.PI * 1.08 + i / 16 * Math.PI * .84, x = Math.cos(a) * 4.05, z = Math.sin(a) * 4.05; const post = mesh(new THREE.CylinderGeometry(.05, .06, .62, 6), M.wood, x, .3, z); g.add(post); g.add(mesh(new THREE.ConeGeometry(.06, .1, 6), M.wood, x, .66, z)); if (i < 16) { const a2 = Math.PI * 1.08 + (i + 1) / 16 * Math.PI * .84; for (const y of [.22, .46]) { const rail = alongY(new THREE.CylinderGeometry(.025, .025, 1, 5), new THREE.Vector3(x, y, z), new THREE.Vector3(Math.cos(a2) * 4.05, y, Math.sin(a2) * 4.05)); rail.material = M.wood; rail.castShadow = true; g.add(rail); } } }
  if (on.pond) { const P = new THREE.Group(); P.position.set(-2.25, .0, 1.45); const bed = mesh(new THREE.CylinderGeometry(.95, .8, .12, 32), std(0x3a4a52, .9), 0, -.02, 0); P.add(bed); const w = mesh(new THREE.CircleGeometry(.88, 40), M.water, 0, .055, 0); w.rotation.x = -Math.PI / 2; w.castShadow = false; P.add(w); for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283, s = .13 + r() * .08; const rk = mesh(displace(new THREE.DodecahedronGeometry(s, 0), .12, 3, i), M.rock, Math.cos(a) * .97, .05, Math.sin(a) * .97); rk.scale.y = .7; rk.rotation.y = r() * 3; P.add(rk); } for (let i = 0; i < 3; i++) { const lp = mesh(new THREE.CylinderGeometry(.16, .16, .012, 18, 1, false, .3, 5.7), std(0x3f9a3a, .6), Math.cos(i * 2.2) * .4, .065, Math.sin(i * 2.2) * .4); lp.rotation.y = i; P.add(lp); if (i === 0) { const f = flower(.06, 0xffc0d8, 0xffe066); f.position.set(lp.position.x, .1, lp.position.z); P.add(f); } } const rings = []; for (let i = 0; i < 2; i++) { const ring = new THREE.Mesh(new THREE.RingGeometry(.1, .12, 32), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .5, depthWrite: false })); ring.rotation.x = -Math.PI / 2; ring.position.set(.25 - i * .5, .062, -.2 + i * .3); P.add(ring); rings.push(ring); } anim.push(t => { rings.forEach((rg, i) => { const k = ((t * .5 + i * .5) % 1); rg.scale.setScalar(.6 + k * 3.2); rg.material.opacity = .5 * (1 - k); }); }); const fish = mesh(new THREE.SphereGeometry(.07, 12, 8), std(0xff8a3a, .4, .2)); fish.scale.set(.5, .35, 1.4); P.add(fish); anim.push(t => { fish.position.set(Math.cos(t * .7) * .5, .03, Math.sin(t * .7) * .5); fish.rotation.y = -t * .7; }); g.add(P); }
  if (on.lantern) { const L = new THREE.Group(); L.position.set(2.95, 0, .1); L.add(mesh(new THREE.CylinderGeometry(.04, .06, 1.7, 8), M.woodDark, 0, .85, 0)); L.add(mesh(new THREE.CylinderGeometry(.11, .14, .08, 8), M.woodDark, 0, .04, 0)); const arm = mesh(new THREE.TorusGeometry(.2, .02, 6, 14, Math.PI * .5), M.woodDark, -.2, 1.68, 0); L.add(arm); const lan = new THREE.Group(); lan.position.set(-.4, 1.52, 0); const glow = new THREE.MeshStandardMaterial({ color: 0xffe2a0, emissive: 0xffa940, emissiveIntensity: G.night ? 3 : G.dusk ? 1.6 : .4, roughness: .4, transparent: true, opacity: .95 }); lan.add(mesh(new THREE.CylinderGeometry(.1, .12, .24, 6), glow)); lan.add(mesh(new THREE.ConeGeometry(.16, .12, 6), M.gold, 0, .18, 0)); lan.add(mesh(new THREE.CylinderGeometry(.13, .1, .04, 6), M.gold, 0, -.14, 0)); for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283 + .52; lan.add(mesh(new THREE.CylinderGeometry(.008, .008, .25, 4), M.gold, Math.cos(a) * .115, 0, Math.sin(a) * .115)); } L.add(lan); anim.push(t => { lan.rotation.z = Math.sin(t * 1.1) * .06; glow.emissiveIntensity = (G.night ? 3 : G.dusk ? 1.6 : .4) * (1 + Math.sin(t * 9) * .05); }); g.add(L); G.lampPos = new THREE.Vector3(2.55, 1.5, .1); }
  if (on.bench) { const B = new THREE.Group(); B.position.set(2.35, 0, -2.0); B.rotation.y = -.75; for (let i = 0; i < 4; i++) B.add(mesh(new THREE.BoxGeometry(1.25, .045, .12), M.wood, 0, .42, -.2 + i * .135)); for (let i = 0; i < 3; i++) B.add(mesh(new THREE.BoxGeometry(1.25, .11, .04), M.wood, 0, .58 + i * .14, -.3)); for (const x of [-.52, .52]) { B.add(mesh(new THREE.BoxGeometry(.07, .42, .07), M.woodDark, x, .21, .2)); B.add(mesh(new THREE.BoxGeometry(.07, .95, .07), M.woodDark, x, .47, -.3)); B.add(mesh(new THREE.BoxGeometry(.07, .05, .56), M.woodDark, x, .56, -.05)); } g.add(B); }
  if (on.swing) { const S = new THREE.Group(); S.position.set(-2.55, 0, -1.55); S.rotation.y = .7; for (const x of [-.75, .75]) for (const z of [-.45, .45]) { const leg = alongY(new THREE.CylinderGeometry(.045, .05, 1, 8), new THREE.Vector3(x, 0, z), new THREE.Vector3(x, 1.9, 0)); leg.material = M.wood; leg.castShadow = true; S.add(leg); } const bar = mesh(new THREE.CylinderGeometry(.045, .045, 1.7, 8), M.wood, 0, 1.9, 0); bar.rotation.z = Math.PI / 2; S.add(bar); const sw = new THREE.Group(); sw.position.y = 1.9; for (const x of [-.26, .26]) sw.add(mesh(new THREE.CylinderGeometry(.012, .012, 1.35, 5), std(0xd8c9a8, .9), x, -.675, 0)); sw.add(mesh(new THREE.BoxGeometry(.66, .05, .24), std(0xc0392b, .7), 0, -1.36, 0)); S.add(sw); anim.push(t => { sw.rotation.x = Math.sin(t * 1.5) * .28; }); g.add(S); }
  if (on.birdhouse) { const H2 = new THREE.Group(); H2.position.set(1.05, 0, -2.95); H2.add(mesh(new THREE.CylinderGeometry(.04, .05, 1.5, 8), M.woodDark, 0, .75, 0)); H2.add(mesh(new THREE.BoxGeometry(.42, .36, .36), std(0xf3e2c0, .8), 0, 1.66, 0)); const roof = mesh(new THREE.ConeGeometry(.4, .28, 4), std(0xc0392b, .7), 0, 1.98, 0); roof.rotation.y = Math.PI / 4; H2.add(roof); const hole = mesh(new THREE.CircleGeometry(.07, 18), M.black, 0, 1.7, .185); hole.castShadow = false; H2.add(hole); const perch = mesh(new THREE.CylinderGeometry(.012, .012, .14, 5), M.woodDark, 0, 1.58, .24); perch.rotation.x = Math.PI / 2; H2.add(perch); const bird = new THREE.Group(); const bb = mesh(new THREE.SphereGeometry(.07, 14, 10), std(0x4aa3e0, .7)); bb.scale.set(.9, .9, 1.2); bird.add(bb); bird.add(mesh(new THREE.SphereGeometry(.05, 12, 8), std(0x4aa3e0, .7), 0, .06, .06)); const bk = mesh(new THREE.ConeGeometry(.015, .04, 6), std(0xf2a03a, .5), 0, .055, .115); bk.rotation.x = Math.PI / 2; bird.add(bk); bird.add(mesh(new THREE.SphereGeometry(.009, 6, 4), M.black, .025, .075, .095)); bird.add(mesh(new THREE.SphereGeometry(.009, 6, 4), M.black, -.025, .075, .095)); bird.position.set(0, 1.66, .28); H2.add(bird); anim.push(t => { bird.rotation.y = Math.sin(t * .8) * .6; bird.position.y = 1.66 + Math.abs(Math.sin(t * 3)) * .012; }); g.add(H2); }
  if (on.mushrooms) for (let i = 0; i < 5; i++) { const x = -1.2 + r() * .9, z = 2.6 + r() * .7, s = .6 + r() * .7; const mg = new THREE.Group(); mg.position.set(x, groundY(x, z), z); mg.scale.setScalar(s); mg.add(mesh(new THREE.CylinderGeometry(.04, .055, .16, 8), std(0xf4ecd8, .8), 0, .08, 0)); const cap = mesh(new THREE.SphereGeometry(.13, 16, 10, 0, 6.283, 0, 1.5), std(0xd9412b, .55), 0, .14, 0); cap.scale.y = .75; mg.add(cap); for (let k = 0; k < 5; k++) { const a = k * 1.3; const dot = mesh(new THREE.SphereGeometry(.018, 6, 5), M.white, Math.cos(a) * .075, .215 - (k % 2) * .02, Math.sin(a) * .075); dot.castShadow = false; mg.add(dot); } g.add(mg); }
  if (on.flowerbed) { const cols = [0xff8fab, 0xffd166, 0xc9a7ff, 0xffffff, 0xff7b54]; for (let i = 0; i < 16; i++) { const a = .15 + i / 16 * 1.25, d = 3.5 + (i % 3) * .28, x = Math.cos(a) * d, z = Math.sin(a) * d; const fg = new THREE.Group(); fg.position.set(x, groundY(x, z), z); const h = .22 + r() * .2; fg.add(mesh(new THREE.CylinderGeometry(.012, .016, h, 5), std(0x3f8a2c, .8), 0, h / 2, 0)); const f = flower(.07, cols[i % 5], 0xffc83d); f.position.y = h; f.rotation.x = .5; f.rotation.y = r() * 6; fg.add(f); const lf = mesh(new THREE.SphereGeometry(.06, 8, 6), std(0x4c9634, .8), .05, h * .4, 0); lf.scale.set(1, .2, .5); fg.add(lf); const ph = r() * 6; anim.push(t => { fg.rotation.z = Math.sin(t * 1.4 + ph) * .07; }); g.add(fg); } }
  if (on.butterflies) for (let i = 0; i < 5; i++) { const b = new THREE.Group(), wm = new THREE.MeshStandardMaterial({ color: [0xff8fab, 0x6ec6ff, 0xffd166, 0xc9a7ff, 0xff9a55][i], side: THREE.DoubleSide, roughness: .6, emissive: 0x222222 }); const wings = []; for (const s of [-1, 1]) { const w = new THREE.Group(); const sh = new THREE.Shape(); sh.moveTo(0, 0); sh.bezierCurveTo(.02, .1, .14, .12, .13, .03); sh.bezierCurveTo(.15, -.05, .05, -.09, 0, 0); const wg = new THREE.Mesh(new THREE.ShapeGeometry(sh), wm); wg.rotation.x = -Math.PI / 2; wg.scale.x = s; w.add(wg); b.add(w); wings.push([w, s]); } b.add(mesh(new THREE.CapsuleGeometry(.008, .06, 4, 6), M.black).rotateX(Math.PI / 2)); const ph = i * 1.7, rad = 1.6 + i * .45, hy = 1 + i * .35; anim.push(t => { const a = t * (.35 + i * .05) + ph; b.position.set(Math.cos(a) * rad, hy + Math.sin(t * 1.7 + ph) * .3, Math.sin(a) * rad * .8 + .6); b.rotation.y = -a; wings.forEach(([w, s]) => { w.rotation.z = s * (Math.sin(t * 16 + ph) * .7 + .5); }); }); g.add(b); }
  return g;
}

/* ---------- effects ---------- */
function waterFx() { // رذاذ ماء يسقي الشجرة عند فتح الحديقة بعد صلاة جديدة
  const n = 70, geo = new THREE.SphereGeometry(.035, 6, 5), mat = new THREE.MeshStandardMaterial({ color: 0x8fd6ff, roughness: .1, transparent: true, opacity: .85, emissive: 0x2a6a8f, emissiveIntensity: .4 });
  const im = new THREE.InstancedMesh(geo, mat, n), r = rng(5), P = []; for (let i = 0; i < n; i++) P.push({ x: (r() - .5) * 2.2 - .3, z: (r() - .5) * 2.2 - .5, d: r() * 1.4, v: 2.4 + r() * 1.5 });
  const top = (treeG && treeG.userData.top || 2) + 1.2, t0 = T; fxG.add(im);
  const fn = t => { const e = t - t0; if (e > 3.6) { fxG.remove(im); const i = anim.indexOf(rec); if (i >= 0) anim.splice(i, 1); return; } P.forEach((p, i) => { const k = e - p.d; const y = k < 0 ? -50 : Math.max(.03, top - k * p.v - k * k * 1.5); tmpM.compose(tmpV.set(p.x, y, p.z), tmpQ.identity(), tmpS.set(1, y > .05 ? 1.8 : .3, 1)); im.setMatrixAt(i, tmpM); }); im.instanceMatrix.needsUpdate = true; if (treeG) { const s = 1 + Math.sin(Math.min(1, e / 3) * Math.PI) * .05; treeG.scale.setScalar(s); } };
  const rec = fn; anim.push(rec);
}
function fireflies() { const g = new THREE.Group(); for (let i = 0; i < 14; i++) { const s = new THREE.Mesh(new THREE.SphereGeometry(.03, 6, 5), new THREE.MeshBasicMaterial({ color: 0xfff2a0 })); const ph = i * 2.1, rad = 1.2 + (i % 5) * .6; anim.push(t => { s.position.set(Math.cos(t * .3 + ph) * rad, .6 + (i % 4) * .5 + Math.sin(t * .9 + ph) * .3, Math.sin(t * .25 + ph * 1.3) * rad); s.scale.setScalar(.6 + Math.sin(t * 3 + ph) * .5); }); g.add(s); } return g; }

/* ---------- public ---------- */
let baseAnim = 0;
G.stages = STAGE_NAMES;
G.set = function (st) {
  if (!init()) return false;
  state = st;
  if (!baseAnim) baseAnim = anim.length; anim.length = baseAnim; // نحذف حركات المشهد القديم ونخلّي حركات الجزيرة
  while (dyn.children.length) { const o = dyn.children.pop(); o.traverse(m => { if (m.geometry) m.geometry.dispose(); }); }
  G.lampPos = null;
  setPhase(st.phase || 'day', st.sunFrac == null ? .5 : st.sunFrac);
  treeG = buildTree(st); treeG.position.set(-.35, groundY(-.35, -.55), -.55); dyn.add(treeG);
  petG = buildPet(st); petG.position.set(1.55, groundY(1.55, 1.75) + .0, 1.75); petG.rotation.y = .55; petG.scale.setScalar(1.25); const wrap = new THREE.Group(); wrap.add(petG); dyn.add(wrap);
  itemsG = buildItems(st); dyn.add(itemsG);
  fxG = new THREE.Group(); dyn.add(fxG);
  if (G.night) dyn.add(fireflies());
  if (G.lampPos) { lampL.position.copy(G.lampPos); lampL.intensity = G.night ? 22 : G.dusk ? 9 : 0; } else lampL.intensity = 0;
  dyn.traverse(o => { if (o.isMesh && o.material && o.material.transparent && o.material.opacity < .5) o.castShadow = false; });
  if (st.water) waterFx();
  resize(); return true;
};
G.start = function () { if (!built || running) return; running = true; tPrev = performance.now(); renderer.setAnimationLoop(frame); };
G.stop = function () { running = false; if (renderer) renderer.setAnimationLoop(null); };
G.water = function () { if (built) waterFx(); };
G.pick = function () { // الثمار تطيح من الشجرة وتنط للسلة
  if (!built || !G._fruits) return; const t0 = T;
  G._fruits.forEach((f, i) => { const p0 = f.position.clone(), d = i * .12; f.userData.drop = 1;
    const fn = t => { const e = t - t0 - d; if (e < 0) return; if (e > 1.6) { f.visible = false; return; } const k = Math.min(1, e / .7);
      f.position.set(lerp(p0.x, 1.2, k), e < .7 ? p0.y - k * k * p0.y + Math.sin(k * Math.PI) * .6 : Math.abs(Math.sin((e - .7) * 7)) * .25 * (1.6 - e), lerp(p0.z, 1.4, k)); f.rotation.x += .15; };
    anim.push(fn); }); G._fruits = []; };
G.view = function (y, p, d, cy) { idleSpin = false; idleAt = 1e9; yaw = yawT = y; pitch = p; dist = d; G._cy = cy; };
G.focus = function (what) { idleSpin = false; yawT = what === 'pet' ? .62 : what === 'tree' ? -.15 : .3; idleAt = T; };
function frame(now) {
  const dt = Math.min(.05, (now - tPrev) / 1000); tPrev = now; T += dt;
  if (!dragging && T - idleAt > 6) idleSpin = true; if (idleSpin && !dragging) yawT += dt * .05;
  yaw += (yawT - yaw) * Math.min(1, dt * 5);
  const top = treeG ? treeG.userData.top : 2, cy = Math.min(2.6, .9 + top * .28), d = dist + Math.max(0, top - 3) * 1.1;
  cam.position.set(Math.sin(yaw) * Math.cos(pitch) * d, cy + Math.sin(pitch) * d, Math.cos(yaw) * Math.cos(pitch) * d); if (G._cy != null) { cam.position.y += G._cy - cy; cam.lookAt(G._lx || 0, G._cy, G._lz || 0); } else cam.lookAt(0, cy, 0);
  for (let i = 0; i < anim.length; i++) anim[i](T, dt);
  clouds.forEach(c => { c.position.x += c.userData.v * dt; if (c.position.x > 50) c.position.x = -50; });
  if (G.island) { const b = Math.sin(T * .5) * .06; G.island.position.y = b; dyn.position.y = b; }
  if (starPts.material.opacity > .5) starPts.material.size = 1.5 + Math.sin(T * 2) * .25;
  renderer.render(scene, cam);
}
document.addEventListener('visibilitychange', () => { if (document.hidden) { if (running) { G.stop(); G._was = true; } } else if (G._was) { G._was = false; G.start(); } });
window.dispatchEvent(new Event('garden3d-ready'));
