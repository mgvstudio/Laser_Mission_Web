import * as THREE from 'three';

/* ================= Marca AWS ================= */
const FONT = '"Amazon Ember", system-ui, sans-serif';
try {
  await Promise.race([
    Promise.all([document.fonts.load('400 24px "Amazon Ember"'), document.fonts.load('700 24px "Amazon Ember"')]),
    new Promise((r) => setTimeout(r, 2500)),
  ]);
} catch (e) {}
const C = { bg: '#161e2d', wall: '#232f3e', surface: '#232f3e', ink: '#ff9900', accent: '#ff9900', sand: '#ffc46b', teal: '#0f8a94',
  text: '#ffffff', laser: '#ff3347', cyan: '#2bd4ff', ok: '#35e0a1', dead: '#8a1c28' };
const PLAYER_COLORS = [C.accent, C.sand, C.cyan, C.ok, '#8a5cff', C.teal, '#ffffff', '#ffb000'];

/* ================= Reglas ================= */
const WAVES = 3, WAVE_LEN = 45, COUNTDOWN = 5;
const TITLES = ['Base de Datos Empresarial', 'Infraestructura en la Nube', 'Agentes IA', 'Aplicaciones Críticas'];
const PX = [0.14, 0.38, 0.62, 0.86], PY = [1.05, 1.4, 1.05, 1.4];
const ST = { idle: 0, threat: 1, secured: 2, breached: 3 };
const PH = { lobby: 0, countdown: 1, running: 2, result: 3 };

const $ = (id) => document.getElementById(id);
const store = {
  get(k, d) { try { const v = sessionStorage.getItem(k); return v == null ? d : v; } catch (e) { return d; } },
  set(k, v) { try { sessionStorage.setItem(k, v); } catch (e) {} },
};

/* ================= Escena ================= */
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.xr.enabled = true;
renderer.domElement.id = 'scene';
document.body.prepend(renderer.domElement);
const canvas = renderer.domElement;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(72, innerWidth / innerHeight, 0.03, 60);
scene.add(camera);
const shared = new THREE.Group();   // área calibrada: X a lo largo de la pared, Y arriba, Z hacia los jugadores
const roomF = new THREE.Group();    // marco del cuarto: se alinea tocando dos marcas físicas; el área vive dentro de él
scene.add(roomF);
roomF.add(shared);
const SCREEN_BG = new THREE.Color(0x0f1620);

function basic(color, opts = {}) { return new THREE.MeshBasicMaterial({ color, ...opts }); }
function additive(color, opacity = 1) {
  return new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false });
}
function rr(x, X, Y, W, H, r) {
  x.beginPath(); x.moveTo(X + r, Y); x.arcTo(X + W, Y, X + W, Y + H, r); x.arcTo(X + W, Y + H, X, Y + H, r);
  x.arcTo(X, Y + H, X, Y, r); x.arcTo(X, Y, X + W, Y, r); x.closePath();
}
function fit(x, text, weight, max, width) {
  let s = max;
  x.font = `${weight} ${s}px ${FONT}`;
  while (x.measureText(text).width > width && s > 14) { s -= 2; x.font = `${weight} ${s}px ${FONT}`; }
}
function wrap(x, text, X, Y, maxW, lh) {
  let line = '', y = Y;
  for (const w of text.split(' ')) {
    const t = line ? line + ' ' + w : w;
    if (x.measureText(t).width > maxW && line) { x.fillText(line, X, y); line = w; y += lh; } else line = t;
  }
  if (line) { x.fillText(line, X, y); y += lh; }
  return y;
}
/** Panel = lienzo 2D sobre un plano 3D. */
function makePanel(wpx, hpx, wm, hm) {
  const cv = document.createElement('canvas');
  cv.width = wpx; cv.height = hpx;
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(wm, hm), new THREE.MeshBasicMaterial({ map: tex, transparent: true }));
  return { cv, x: cv.getContext('2d'), tex, mesh, key: '' };
}
const logoImg = new Image();
logoImg.src = 'img/aws-logo-white.png';
/** Dibuja el logo a una altura fija (el logo de AWS es casi cuadrado). */
function drawLogo(x, X, Y, h) { if (logoImg.complete && logoImg.naturalWidth) x.drawImage(logoImg, X, Y, h * logoImg.naturalWidth / logoImg.naturalHeight, h); }
let logoTex = null;
logoImg.onload = () => { bannerP.key = ''; menuP.key = ''; hudP.key = ''; logoTex = new THREE.Texture(logoImg); logoTex.colorSpace = THREE.SRGBColorSpace; logoTex.needsUpdate = true; applyArea(); };

/* ================= Sonido sintetizado ================= */
let ac = null;
function audio() {
  if (!ac) { try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) {} }
  if (ac && ac.state === 'suspended') ac.resume();
  startMusic();
}

/* ================= Voz narrada y música de fondo (audio/*.mp3, generados con ElevenLabs) ================= */
let voiceEl = null, musicEl = null, musicTry = 0, voiceBusyUntil = 0;
function startMusic() {
  const now = performance.now();
  if (now < musicTry) return;
  musicTry = now + 1500;   // audio() se llama cada cuadro: reintenta solo cada 1.5 s hasta que el navegador deje reproducir
  try {
    if (!musicEl) { musicEl = new Audio('audio/m_laser.mp3'); musicEl.loop = true; musicEl.volume = 0.28; }
    if (musicEl.paused) musicEl.play().catch(() => {});
  } catch (e) {}
}
// prio = true: interrumpe la frase que esté sonando; si no, se omite cuando ya se está hablando
function speak(id, prio) {
  try {
    if (!prio && performance.now() < voiceBusyUntil) return;
    if (voiceEl) voiceEl.pause();
    voiceEl = new Audio(`audio/l_${id}.mp3`); voiceEl.volume = 1;
    voiceBusyUntil = performance.now() + 6000;
    voiceEl.play().catch(() => {});
    if (musicEl) musicEl.volume = 0.1;   // baja la música mientras habla
    voiceEl.onended = () => { voiceBusyUntil = 0; if (musicEl) musicEl.volume = 0.28; };
  } catch (e) {}
}
function tone(freq, dur, type = 'sine', vol = 0.2, when = 0, slideTo = null) {
  if (!ac) return;
  const t = ac.currentTime + when, o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(ac.destination); o.start(t); o.stop(t + dur + 0.02);
}
const sfx = {
  alarm() { for (let i = 0; i < 4; i++) tone(i % 2 ? 390 : 520, 0.12, 'square', 0.12, i * 0.12); },
  secure() { tone(660, 0.12, 'triangle', 0.2); tone(880, 0.12, 'triangle', 0.2, 0.1); tone(1320, 0.3, 'triangle', 0.2, 0.2); },
  beep() { tone(880, 0.12, 'sine', 0.25); },
  go() { tone(1320, 0.4, 'sine', 0.25); tone(1980, 0.4, 'sine', 0.12); },
  siren() { tone(300, 0.8, 'sawtooth', 0.1, 0, 900); },
  win() { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.3, 'square', 0.09, i * 0.16)); },
  lose() { tone(220, 0.9, 'sawtooth', 0.14, 0, 60); },
  click() { tone(1500, 0.06, 'sine', 0.2); },
  breach() { tone(110, 0.6, 'square', 0.14); },
  join() { tone(660, 0.1, 'sine', 0.2); tone(990, 0.2, 'sine', 0.2, 0.1); },
};

/* ================= Estado ================= */
const me = { id: store.get('lm_id', '') || Math.random().toString(36).slice(2, 10), name: 'Jugador', room: 'AWS' };
store.set('lm_id', me.id);
let mode = 'menu';                 // menu | screen | xr
let xrType = null, calibrated = false, calStep = -1, calA = new THREE.Vector3(), calMsg = '';
let refStep = -1, refDone = false, areaPlaced = false; const refA = new THREE.Vector3();
let xrFrame = null, wallSnap = false, wallAlign = false, planeCount = 0, spectator = false;
let state = lobbyState(3.5, 4.4);  // estado de la misión (lo escribe el anfitrión)
let roster = {}, hostId = null, isHost = true, online = false, clockOffset = 0, gotOffset = false, netMsg = '';
let localHitCool = 0, flash = 0, prevRosterCount = 0;
const hitCool = {};                // anfitrión: enfriamiento de impactos por jugador

function lobbyState(W, D) {
  return { phase: PH.lobby, t0: 0, base: 0, seed: 0, wave: 0, integrity: 100, progress: 0, secured: 0, planned: 0, success: false, W, D,
    panels: [0, 1, 2, 3].map(() => ({ s: ST.idle, sec: 0, tl: 0 })), sc: {}, area: null, ref: false, side: 0, lap: 0, flipAt: 0 };
}
const serverNow = () => Date.now() + clockOffset;
const clock = () => (serverNow() - state.t0) / 1000;

/* ================= Láseres: deterministas por reloj + semilla ================= */
function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
// la última fila de postes queda 75 cm delante de los círculos de salida: nadie empieza dentro de un láser
// filas más separadas (≈1.3 m con el área por defecto) y cada lado con su propio desfase, para que no se vean alineadas
// 4 filas × 2 lados = 8 postes (3 filas = 6 postes si el área es corta, para que quepa una persona entre filas)
const rowsFor = (D) => (D >= 4 ? 4 : 3);
const POST_SHIFT = [[0, 0.2], [-0.14, 0.1], [0.12, -0.08], [-0.05, 0.15]];   // [izquierda, derecha] por fila
const postZ = (k, D, side = 0) => 0.45 + (Math.max(1.5, D - 1.3) - 0.45) * (k / (rowsFor(D) - 1)) + POST_SHIFT[k][side] * Math.min(1, (D - 2.4) / 1.2 + 0.3);
const beams = [];
const FLOOR_H = 0.07;
const SEG = WAVE_LEN / 4, SEG_WARN = 1.6;   // 4 cambios por oleada (cada ~11 s): los láseres cambian de lugar y de tipo, y avisan 1.6 s antes de encenderse
let beamSeg = 0;
function evalBeams(t, wave, seed, W, D) {
  beams.length = 0;
  if (wave <= 0) return;
  const tw = Math.max(0, t - (wave - 1) * WAVE_LEN);   // tiempo dentro de la oleada: el cambio de oleada también es un cambio con aviso
  const R = rowsFor(D), seg = Math.min(3, Math.floor(tw / SEG)), ts = tw - seg * SEG;
  beamSeg = (wave - 1) * 4 + seg;
  const r = mulberry32(seed + wave * 977 + seg * 7919), ni = (n) => Math.floor(r() * n);
  const speed = 1 + 0.05 * wave, n = Math.min(R * 2, 4 + wave);   // 5, 6 y 7 rayos según la oleada
  const warn = ts < SEG_WARN, off = ts > SEG - 0.35;              // aviso al aparecer, apagados un instante antes del cambio
  const perm = [...Array(R).keys()];
  for (let i = R - 1; i > 0; i--) { const j = ni(i + 1), x = perm[i]; perm[i] = perm[j]; perm[j] = x; }
  const first = [];
  const hs = [0.28, 0.45, 1.45, 1.62];
  const seqBase = r() * 6;
  for (let i = 0; i < n; i++) {
    // por fila: máximo un rayo que se mueve y uno que parpadea (siempre se puede pasar)
    const k = perm[i % R], mover = i < R ? (first[k] = ni(3) > 0) : !first[k];
    let st = 2, a, b;
    if (mover) {
      const type = ni(4);   // 0 sube y baja derecho · 1 y 2 se inclina · 3 cruza en diagonal a la fila de al lado
      const k2 = type === 3 ? (k + 1 < R ? k + 1 : k - 1) : k;
      const f = (0.07 + r() * 0.07) * speed, pa = r() * 6.28, pb = r() * 6.28;
      const ha = 0.25 + 1.4 * (0.5 + 0.5 * Math.sin(6.2832 * f * ts + pa));
      const hb = type === 0 ? ha : 0.25 + 1.4 * (0.5 + 0.5 * Math.sin(6.2832 * f * 1.13 * ts + pb));
      a = [0, ha, postZ(k, D, 0)]; b = [W, hb, postZ(k2, D, 1)];
    } else {
      const h = hs[ni(4)], tilt = ni(3) === 0 ? (ni(2) ? 0.25 : -0.25) : 0;   // a veces fijo e inclinado
      // EN ORDEN: los que parpadean se encienden uno tras otro, de la pared hacia la salida (fila 1, 2, 3, 4…)
      const period = 6 - 0.3 * wave, o = seqBase + (R - 1 - k) * period / R, ph = ((ts + o) % period) / period; r();
      st = ph < 0.3 ? 1 : ph < 0.55 ? 2 : 0;   // 30% aviso, 25% encendido, 45% apagado
      const lo = h < 1;
      a = [0, lo ? h + Math.max(0, tilt) : h - Math.max(0, tilt), postZ(k, D, 0)];
      b = [W, lo ? h + Math.max(0, -tilt) : h - Math.max(0, -tilt), postZ(k, D, 1)];
    }
    if (off) st = 0; else if (warn && st === 2) st = 1;
    beams.push({ a, b, st });
  }
  // LÁSERES DE PISO: van pegados al suelo (7 cm) y parpadean en orden contrario, de la salida hacia la pared.
  // No se pueden saltar: hay que cruzar cuando están apagados.
  const floors = Math.min(R, wave >= 2 ? 2 : 1), fPeriod = 5.2 - 0.3 * wave;
  for (let i = 0; i < floors; i++) {
    const k = perm[(i * 2 + 1) % R], diag = ni(3) === 0 && R > 1, k2 = diag ? (k + 1 < R ? k + 1 : k - 1) : k;
    const ph = ((ts + seqBase + k * fPeriod / R) % fPeriod) / fPeriod;
    let st = ph < 0.3 ? 1 : ph < 0.58 ? 2 : 0;
    if (off) st = 0; else if (warn && st === 2) st = 1;
    beams.push({ a: [0, FLOOR_H, postZ(k, D, 0)], b: [W, FLOOR_H, postZ(k2, D, 1)], st, floor: 1 });
  }
}
function segDist(p, a, b) {
  const abx = b[0] - a[0], aby = b[1] - a[1], abz = b[2] - a[2];
  const l2 = abx * abx + aby * aby + abz * abz;
  let u = l2 < 1e-6 ? 0 : ((p[0] - a[0]) * abx + (p[1] - a[1]) * aby + (p[2] - a[2]) * abz) / l2;
  u = Math.max(0, Math.min(1, u));
  return Math.hypot(a[0] + abx * u - p[0], a[1] + aby * u - p[1], a[2] + abz * u - p[2]);
}
function beamHit(p, radius) {
  for (const b of beams) if (b.st === 2 && segDist(p, b.a, b.b) < radius) return true;
  return false;
}
/** ¿El jugador (cabeza, manos, torso, piernas) toca un láser? pose en coordenadas del área. */
function touching(pose) {
  if (!pose || !pose.c) return false;
  const h = pose.h;
  // radios ajustados: rozar un rayo no cuenta, hay que cruzarlo de verdad
  if (beamHit(h, 0.10) || beamHit(pose.l, 0.045) || beamHit(pose.r, 0.045)) return true;
  if (beamHit([h[0], h[1] - 0.32, h[2]], 0.12) || beamHit([h[0], h[1] - 0.7, h[2]], 0.13)) return true;
  if (beamHit([h[0], FLOOR_H, h[2]], 0.12)) return true;   // pies: láser de piso (estás parado sobre él)
  return h[1] > 0.9 && beamHit([h[0], 0.35, h[2]], 0.11);
}

// mallas de los rayos (núcleo + resplandor)
const beamGeo = new THREE.CylinderGeometry(1, 1, 1, 10, 1, true);
const coreMat = basic(0xffe0e0), glowMat = additive(0xff3347, 0.4), warnMat = additive(0xf3c49b, 0.9);
const BEAM_COLORS = [0xf64f40, 0xff2bd0, 0xff7a1a, 0xb04dff];   // rojo de peligro + variantes
const beamMeshes = [];
for (let i = 0; i < 14; i++) {
  const core = new THREE.Mesh(beamGeo, coreMat), glow = new THREE.Mesh(beamGeo, glowMat);
  core.visible = glow.visible = false; core.frustumCulled = glow.frustumCulled = false;
  shared.add(core, glow);
  beamMeshes.push({ core, glow });
}
const _va = new THREE.Vector3(), _vb = new THREE.Vector3(), _dir = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
function drawBeams(show) {
  const blink = 0.5 + 0.5 * Math.sin(performance.now() / 55);
  glowMat.color.setHex(BEAM_COLORS[beamSeg % BEAM_COLORS.length]);   // cada cambio de láseres trae otro color
  for (let i = 0; i < 14; i++) {
    const m = beamMeshes[i], b = beams[i];
    const on = !!(show && b && b.st > 0);
    m.core.visible = on; m.glow.visible = on && b.st === 2;
    if (!on) continue;
    _va.fromArray(b.a); _vb.fromArray(b.b); _dir.subVectors(_vb, _va);
    const len = _dir.length();
    m.core.position.copy(_va).addScaledVector(_dir, 0.5);
    m.core.quaternion.setFromUnitVectors(_up, _dir.normalize());
    if (b.st === 1) { m.core.material = warnMat; m.core.scale.set(0.003, len, 0.003); warnMat.opacity = 0.35 + 0.6 * blink; }
    else {
      m.core.material = coreMat; m.core.scale.set(0.007, len, 0.007);
      m.glow.position.copy(m.core.position); m.glow.quaternion.copy(m.core.quaternion);
      m.glow.scale.set(0.03 + 0.006 * blink, len, 0.03 + 0.006 * blink);
    }
  }
}

/* ================= Área: postes, marcas del piso, tarjetas, cartel ================= */
const areaG = new THREE.Group();
shared.add(areaG);
const roomG = new THREE.Group();     // sala virtual (solo en pantalla / VR; en realidad mixta se ve tu cuarto)
shared.add(roomG);
const panelsP = TITLES.map(() => makePanel(440, 270, 0.44, 0.27));
panelsP.forEach((p) => shared.add(p.mesh));
const bannerP = makePanel(1600, 560, 1.6, 0.56);
shared.add(bannerP.mesh);

function box(w, h, d, mat, x, y, z, parent = areaG) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z); parent.add(m); return m;
}
function applyArea() {
  const W = state.W, D = state.D;
  areaG.clear(); roomG.clear();
  const dark = basic(0x0b1220), cyan = basic(0x2bd4ff), red = basic(0xff3347), cyanAdd = additive(0x2bd4ff, 0.9);
  // postes con tira de luz y emisores
  // cada poste es distinto: altura, forma, color de la tira y emisores (siempre en las alturas donde pegan los rayos)
  const POST_H = [[2.3, 1.85], [1.9, 2.4], [2.15, 1.75], [1.8, 2.25]], STRIP = [0x2bd4ff, 0xf3c49b, 0x35e0a1, 0x8a5cff];
  for (let k = 0; k < rowsFor(D); k++) for (const s of [0, 1]) {
    const x = s ? W : 0, inward = s ? -1 : 1, z = postZ(k, D, s), ph = POST_H[k][s];
    const post = s
      ? new THREE.Mesh(new THREE.BoxGeometry(0.1, ph, 0.1), dark)
      : new THREE.Mesh(new THREE.CylinderGeometry(0.045 + 0.01 * k, 0.045 + 0.01 * k, ph, 12), dark);
    post.position.set(x, ph / 2, z); areaG.add(post);
    const stripMat = k === 0 ? cyan : basic(STRIP[k]);
    const strip = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, ph - 0.1, 8), stripMat); strip.position.set(x + inward * 0.05, ph / 2, z); areaG.add(strip);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.06, 14, 10), stripMat); cap.position.set(x, ph + 0.02, z); areaG.add(cap);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.17, 0.06, 16), dark); base.position.set(x, 0.03, z); areaG.add(base);
    for (const y of [FLOOR_H, 0.3, 1.65]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.03, 12, 8), red); e.position.set(x + inward * 0.055, y, z); areaG.add(e); }
  }
  // perímetro y marcas en el piso
  const y = 0.006, t = 0.02;
  box(W, 0.004, t, cyanAdd, W / 2, y, 0); box(W, 0.004, t, cyanAdd, W / 2, y, D);
  box(t, 0.004, D, cyanAdd, 0, y, D / 2); box(t, 0.004, D, cyanAdd, W, y, D / 2);
  const slots = Math.max(2, Math.min(4, Math.floor(W / 0.9)));
  for (let i = 0; i < slots; i++) for (const [r0, r1] of [[0.40, 0.42], [0.29, 0.30]]) {
    const ring = new THREE.Mesh(new THREE.RingGeometry(r0, r1, 48), cyanAdd);
    ring.rotation.x = -Math.PI / 2; ring.position.set(W * (i + 0.5) / slots, y, D - 0.55); areaG.add(ring);
  }
  for (let i = 0; i < 3; i++) for (const j of [1, 2]) {       // flechas hacia la pared
    const cx = W * j / 3, z = D * 0.62 - i * 0.32;
    for (const s of [-1, 1]) { const b = box(0.3, 0.004, 0.025, cyanAdd, cx + s * 0.1, y, z + 0.075); b.rotation.y = s * 0.62; }
  }
  // marca AWS: logotipo en el piso de la zona de salida y franja naranja de la marca en cada poste
  if (logoTex) {
    const lw = Math.min(0.9, W * 0.3), lh = lw * (logoTex.image ? logoTex.image.height / logoTex.image.width : 0.6);
    const logo = new THREE.Mesh(new THREE.PlaneGeometry(lw, lh), new THREE.MeshBasicMaterial({ map: logoTex, transparent: true, opacity: 0.92, depthWrite: false }));
    logo.rotation.x = -Math.PI / 2; logo.position.set(W / 2, 0.008, D - 0.12); areaG.add(logo);
    const tag = new THREE.Mesh(new THREE.PlaneGeometry(lw * 0.5, lh * 0.5), logo.material);
    tag.rotation.x = -Math.PI / 2; tag.position.set(W / 2, 0.008, 0.22); areaG.add(tag);
  }
  const brand = basic(0xff9900);
  for (let k = 0; k < rowsFor(D); k++) for (const sd of [0, 1]) {
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.09, 16), brand);
    band.position.set(sd ? W : 0, 1.0, postZ(k, D, sd)); areaG.add(band);
  }
  // tarjetas y cartel
  panelsP.forEach((p, i) => p.mesh.position.set(W * PX[i], PY[i], 0.12));
  bannerP.mesh.position.set(W / 2, 2.2, 0.06);
  // sala virtual
  const wall = basic(0x1b2636), floor = basic(0x121a26);
  const f = new THREE.Mesh(new THREE.PlaneGeometry(W + 6, D + 6), floor); f.rotation.x = -Math.PI / 2; f.position.set(W / 2, -0.002, D / 2); roomG.add(f);
  const back = new THREE.Mesh(new THREE.PlaneGeometry(W + 6, 3.4), wall); back.position.set(W / 2, 1.7, -0.02); roomG.add(back);
  const front = new THREE.Mesh(new THREE.PlaneGeometry(W + 6, 3.4), wall); front.position.set(W / 2, 1.7, D + 3); front.rotation.y = Math.PI; roomG.add(front);
  for (const s of [0, 1]) {
    const side = new THREE.Mesh(new THREE.PlaneGeometry(D + 6, 3.4), basic(0x18222f));
    side.position.set(s ? W + 3 : -3, 1.7, D / 2); side.rotation.y = s ? -Math.PI / 2 : Math.PI / 2; roomG.add(side);
  }
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(W + 6, D + 6), basic(0x101823)); ceil.rotation.x = Math.PI / 2; ceil.position.set(W / 2, 3.4, D / 2); roomG.add(ceil);
  box(W + 6, 0.03, 0.03, cyan, W / 2, 3.3, 0.02, roomG);       // tira de neón en el techo, como en el diseño
  panelsP.forEach((p) => { p.key = ''; }); bannerP.key = '';
}

/* ---------- íconos ---------- */
function icon(x, kind, cx, cy, s, color) {
  x.save(); x.translate(cx, cy); x.strokeStyle = color; x.fillStyle = color; x.lineWidth = s * 0.09; x.lineJoin = 'round'; x.lineCap = 'round';
  if (kind === 0) {            // base de datos
    for (const yy of [-0.55, -0.18, 0.18]) { x.beginPath(); x.ellipse(0, yy * s, 0.7 * s, 0.22 * s, 0, 0, Math.PI); x.stroke(); }
    x.beginPath(); x.ellipse(0, -0.55 * s, 0.7 * s, 0.22 * s, 0, 0, Math.PI * 2); x.stroke();
    x.beginPath(); x.moveTo(-0.7 * s, -0.55 * s); x.lineTo(-0.7 * s, 0.55 * s); x.ellipse(0, 0.55 * s, 0.7 * s, 0.22 * s, 0, Math.PI, 0, true); x.lineTo(0.7 * s, -0.55 * s); x.stroke();
  } else if (kind === 1) {     // nube
    x.beginPath(); x.arc(-0.35 * s, 0.1 * s, 0.34 * s, Math.PI * 0.5, Math.PI * 1.5); x.arc(0.02 * s, -0.2 * s, 0.42 * s, Math.PI * 1.1, Math.PI * 1.9);
    x.arc(0.42 * s, 0.12 * s, 0.32 * s, Math.PI * 1.5, Math.PI * 0.5); x.closePath(); x.stroke();
  } else if (kind === 2) {     // agentes
    const n = [[0, -0.1], [-0.6, 0.5], [0.6, 0.5], [0, -0.78]];
    x.beginPath(); for (const i of [1, 2, 3]) { x.moveTo(0, -0.1 * s); x.lineTo(n[i][0] * s, n[i][1] * s); } x.stroke();
    n.forEach((p, i) => { x.beginPath(); x.arc(p[0] * s, p[1] * s, (i ? 0.16 : 0.24) * s, 0, Math.PI * 2); x.fillStyle = '#161e2d'; x.fill(); x.stroke(); });
  } else if (kind === 3) {     // escudo
    x.beginPath(); x.moveTo(0, -0.8 * s); x.lineTo(0.6 * s, -0.55 * s); x.lineTo(0.6 * s, 0.05 * s); x.quadraticCurveTo(0.5 * s, 0.6 * s, 0, 0.85 * s);
    x.quadraticCurveTo(-0.5 * s, 0.6 * s, -0.6 * s, 0.05 * s); x.lineTo(-0.6 * s, -0.55 * s); x.closePath(); x.stroke();
    x.beginPath(); x.moveTo(-0.25 * s, 0.02 * s); x.lineTo(-0.05 * s, 0.24 * s); x.lineTo(0.3 * s, -0.2 * s); x.stroke();
  } else if (kind === 4) {     // alerta
    x.beginPath(); x.moveTo(0, -0.8 * s); x.lineTo(0.85 * s, 0.65 * s); x.lineTo(-0.85 * s, 0.65 * s); x.closePath(); x.stroke();
    x.beginPath(); x.moveTo(0, -0.3 * s); x.lineTo(0, 0.2 * s); x.stroke(); x.beginPath(); x.arc(0, 0.42 * s, 0.07 * s, 0, Math.PI * 2); x.fill();
  } else {                     // palomita
    x.lineWidth = s * 0.18; x.beginPath(); x.moveTo(-0.55 * s, 0); x.lineTo(-0.15 * s, 0.4 * s); x.lineTo(0.6 * s, -0.45 * s); x.stroke();
  }
  x.restore();
}

function drawPanel(i) {
  const p = panelsP[i], ps = state.panels[i];
  const key = ps.s + '|' + Math.round(ps.sec * 25) + '|' + Math.ceil(ps.tl);
  if (key === p.key) return;
  p.key = key;
  const x = p.x, W = 440, H = 270;
  const col = ps.s === ST.threat ? C.laser : ps.s === ST.secured ? C.ok : ps.s === ST.breached ? C.dead : 'rgba(43,212,255,.45)';
  x.clearRect(0, 0, W, H);
  rr(x, 5, 5, W - 10, H - 10, 22); x.fillStyle = 'rgba(22,30,45,.92)'; x.fill(); x.lineWidth = 6; x.strokeStyle = col; x.stroke();
  icon(x, ps.s === ST.secured ? 5 : i, 80, 105, 48, ps.s === ST.secured ? C.ok : ps.s === ST.breached ? C.dead : C.cyan);
  if (ps.s === ST.threat) icon(x, 4, 385, 52, 28, C.laser);
  x.fillStyle = C.text; x.textAlign = 'left'; x.textBaseline = 'middle'; x.font = `700 31px ${FONT}`;
  const words = TITLES[i].split(' '); const half = Math.ceil(words.length / 2);
  x.fillText(words.slice(0, half).join(' '), 150, 86); x.fillText(words.slice(half).join(' '), 150, 124);
  x.textAlign = 'center'; x.font = `700 23px ${FONT}`;
  x.fillStyle = ps.s === ST.threat ? C.sand : col;
  x.fillText(ps.s === ST.threat ? 'AMENAZA · mantén tu control aquí' : ps.s === ST.secured ? 'ASEGURADO' : ps.s === ST.breached ? 'VULNERADO' : 'En vigilancia', W / 2, 186);
  x.fillStyle = 'rgba(255,255,255,.15)'; rr(x, 30, 215, 380, 18, 9); x.fill();
  const v = ps.s === ST.secured ? 1 : ps.s === ST.threat ? ps.sec : 0;
  if (v > 0) { x.fillStyle = C.ok; rr(x, 30, 215, Math.max(18, 380 * v), 18, 9); x.fill(); }
  if (ps.s === ST.threat) { x.fillStyle = C.text; x.font = `700 24px ${FONT}`; x.textAlign = 'right'; x.fillText(Math.ceil(Math.max(0, ps.tl)) + ' s', 345, 52); }
  p.tex.needsUpdate = true;
}

function drawBanner(clk) {
  const p = bannerP, s = state;
  let title = 'LASER MISSION', sub = 'Protege los datos. Evita las amenazas.', accent = C.cyan, waveTxt = calibrated ? 'Área lista' : '';
  if (s.phase === PH.countdown) { title = '¡PREPÁRATE!'; sub = 'La misión comienza en ' + Math.ceil(Math.max(0, -clk)); accent = C.sand; waveTxt = ''; }
  else if (s.phase === PH.running) { waveTxt = `OLEADA ${s.wave} / ${WAVES} · ${Math.ceil(Math.max(0, WAVE_LEN - (clk - (s.wave - 1) * WAVE_LEN)))} s · VUELTA ${(s.lap || 0) + 1}`; sub = s.side ? 'Botones del OTRO LADO: cruza hacia la zona de salida.' : 'Botones en ESTA PARED: cruza los láseres.'; }
  else if (s.phase === PH.result) { title = s.success ? 'MISIÓN CUMPLIDA' : 'MISIÓN FALLIDA'; sub = s.success ? 'Los datos están protegidos.' : 'Los datos fueron vulnerados.'; accent = s.success ? C.ok : C.laser; waveTxt = ''; }
  if (placing) {
    title = wallSnap ? 'PARED DETECTADA' : 'COLOCA EL ÁREA'; accent = wallSnap ? C.ok : C.sand;
    sub = wallSnap ? 'Los postes se ajustan a esta pared. Gatillo = fijar aquí' : 'Mira una pared, o camina y gira. Gatillo = fijar · Grip = cancelar';
    waveTxt = `${s.W.toFixed(1)} m × ${s.D.toFixed(1)} m` + (wallSnap ? ' · palanca = fondo' : ' · palanca = tamaño');
  }
  const nPl = Math.max(1, Object.keys(roster).length), sala = `SALA ${me.room} · ${nPl} JUGADOR${nPl > 1 ? 'ES' : ''}${online ? '' : ' · SIN CONEXIÓN'}`;
  const key = [title, sub, Math.round(s.progress * 100), waveTxt, Math.round(s.integrity), logoImg.complete, sala].join('|');
  if (key === p.key) return;
  p.key = key;
  const x = p.x, W = 1600, H = 560;
  x.clearRect(0, 0, W, H);
  rr(x, 8, 8, W - 16, H - 16, 40); x.fillStyle = 'rgba(22,30,45,.93)'; x.fill(); x.lineWidth = 8; x.strokeStyle = accent; x.stroke();
  drawLogo(x, 70, 30, 100);
  x.textBaseline = 'middle'; x.textAlign = 'right'; x.fillStyle = C.sand; x.font = `700 40px ${FONT}`; x.fillText('AWS AI SECURITY', W - 70, 62);
  x.fillStyle = C.cyan; x.font = `700 30px ${FONT}`; x.fillText(sala, W - 70, 108);
  x.textAlign = 'left'; x.fillStyle = C.text; fit(x, title, 800, 120, W - 140); x.fillText(title, 70, 196);
  x.fillStyle = accent; x.font = `400 46px ${FONT}`; x.fillText(sub, 70, 296);
  x.fillStyle = 'rgba(255,255,255,.14)'; rr(x, 70, 364, 1100, 44, 22); x.fill();
  if (s.progress > 0) { x.fillStyle = accent; rr(x, 70, 364, Math.max(44, 1100 * s.progress), 44, 22); x.fill(); }
  x.fillStyle = C.text; x.font = `800 64px ${FONT}`; x.textAlign = 'center'; x.fillText(Math.round(s.progress * 100) + '%', 1330, 388);
  x.textAlign = 'left'; x.fillStyle = C.sand; x.font = `700 36px ${FONT}`; x.fillText(waveTxt, 70, 482);
  x.textAlign = 'right'; x.fillStyle = C.text; x.font = `700 28px ${FONT}`; x.fillText(`VIDA ${Math.round(s.integrity)}%`, 990, 482);
  x.fillStyle = 'rgba(255,255,255,.14)'; rr(x, 1010, 470, 520, 24, 12); x.fill();
  x.fillStyle = s.integrity > 50 ? C.ok : s.integrity > 25 ? C.sand : C.laser;
  if (s.integrity > 0) { rr(x, 1010, 470, Math.max(24, 520 * s.integrity / 100), 24, 12); x.fill(); }
  p.tex.needsUpdate = true;
}

/* ================= HUD de cabeza y destello ================= */
const hudP = makePanel(420, 170, 0.23, 0.093);
hudP.mesh.position.set(-0.15, 0.11, -0.6);
hudP.mesh.material.depthTest = false; hudP.mesh.renderOrder = 50;
camera.add(hudP.mesh);
const flashMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ color: 0xff1a26, transparent: true, opacity: 0, depthTest: false }));
flashMesh.position.z = -0.25; flashMesh.renderOrder = 60;
camera.add(flashMesh);
// Marcador de vida: la vida es del equipo. Cada impacto de láser quita 20 y cada botón vulnerado quita 8; en 0 se pierde la misión.
const HIT_COST = 20, BREACH_COST = 8;
function drawHud(clk) {
  const s = state, mine = s.sc[me.id] || { s: 0, h: 0 };
  const l1 = s.phase === PH.running ? `OLEADA ${s.wave}/${WAVES} · ${Math.ceil(Math.max(0, WAVE_LEN - (clk - (s.wave - 1) * WAVE_LEN)))} s` : 'PREPÁRATE ' + Math.ceil(Math.max(0, -clk));
  const life = Math.max(0, Math.round(s.integrity)), left = Math.ceil(life / HIT_COST), danger = life <= 25;
  const blink = danger && Math.floor(performance.now() / 300) % 2 === 0;
  const key = [l1, life, Math.round(s.progress * 100), mine.s, mine.h, s.side, blink, logoImg.complete].join('|');
  if (key === hudP.key) return;
  hudP.key = key;
  const x = hudP.x, col = life > 50 ? C.ok : life > 25 ? C.sand : C.laser;
  x.clearRect(0, 0, 420, 170);
  rr(x, 3, 3, 414, 164, 18); x.fillStyle = blink ? 'rgba(90,8,14,.9)' : 'rgba(22,30,45,.85)'; x.fill(); x.lineWidth = danger ? 6 : 4; x.strokeStyle = danger ? C.laser : C.cyan; x.stroke();
  x.textBaseline = 'middle'; x.textAlign = 'left'; x.fillStyle = C.text; x.font = `700 24px ${FONT}`; x.fillText(l1, 18, 26);
  drawLogo(x, 359, 12, 26);
  // vida en 10 bloques + porcentaje
  x.fillStyle = col; x.font = `800 26px ${FONT}`; x.fillText('VIDA', 18, 62);
  for (let i = 0; i < 10; i++) { x.fillStyle = i < Math.ceil(life / 10) ? col : 'rgba(255,255,255,.15)'; rr(x, 92 + i * 24, 50, 20, 24, 5); x.fill(); }
  x.fillStyle = C.text; x.textAlign = 'right'; x.font = `800 26px ${FONT}`; x.fillText(life + '%', 402, 62); x.textAlign = 'left';
  x.fillStyle = danger ? C.laser : C.sand; x.font = `700 22px ${FONT}`;
  x.fillText(life <= 0 ? 'SIN VIDA' : danger ? `¡CUIDADO! Pierdes con ${left} impacto${left === 1 ? '' : 's'}` : `Pierdes con ${left} impactos más`, 18, 96);
  x.fillStyle = 'rgba(255,255,255,.15)'; rr(x, 18, 114, 384, 10, 5); x.fill();
  if (s.progress > 0) { x.fillStyle = C.cyan; rr(x, 18, 114, Math.max(10, 384 * Math.min(1, s.progress)), 10, 5); x.fill(); }
  x.fillStyle = C.text; x.font = `700 21px ${FONT}`;
  x.fillText((s.side ? '↩ Botones: OTRO LADO' : 'Botones: PARED ↪') + ` · ✔ ${mine.s} · ✖ ${mine.h}`, 18, 146);
  hudP.tex.needsUpdate = true;
}

/* ================= Menú 3D (rayo del control o clic) ================= */
const menuP = makePanel(1000, 720, 1.0, 0.72);
menuP.mesh.visible = false;
scene.add(menuP.mesh);
let buttons = [], moveAsk = 0, pressLock = 0;   // moveAsk: hasta cuándo vale la confirmación de MOVER; pressLock: pausa tras fijar
const score = (p) => Math.max(0, p.s * 100 - p.h * 15);
function drawMenu() {
  const s = state, lines = [];
  let title = 'AI SECURITY · LASER MISSION';
  buttons = [];
  const players = Object.entries(roster);
  const mixed = mode === 'xr' && xrType === 'immersive-ar', multi = players.length > 1;
  if (wallAlign) {
    title = 'ALINEAR CON LA PARED';
    lines.push('Mira de frente la pared donde están los láseres (la misma que eligió el administrador) y aprieta el gatillo.');
    lines.push('Tus lentes usan el escaneo del cuarto para reconocerla. Grip = cancelar.');
    if (calMsg) lines.push(calMsg);
  } else if (refStep >= 0) {
    title = 'ALINEAR LENTES';
    lines.push(`Paso ${refStep + 1} de 2`);
    lines.push(refStep === 0 ? 'Toca con la punta de tu control la MARCA 1 del piso y aprieta el gatillo.'
      : 'Ahora toca la MARCA 2 y aprieta el gatillo.');
    lines.push('Las marcas son dos cintas en el piso, a 1 m o más entre sí. Todos los jugadores tocan las mismas, en el mismo orden. Grip = cancelar.');
    if (calMsg) lines.push(calMsg);
  } else if (calStep >= 0) {
    title = 'CALIBRAR ÁREA';
    title = 'ELIGE TU ESPACIO';
    lines.push(`Paso ${calStep + 1} de ${isHost ? 3 : 2}`);
    lines.push(calStep === 0 ? 'Toca con la punta del control, en el piso, una ESQUINA del fondo del área (junto a la pared) y aprieta el gatillo.'
      : calStep === 1 ? (isHost ? 'Ahora la otra esquina del fondo y aprieta el gatillo. La línea amarilla es el ancho.'
        : 'Ahora la otra esquina del fondo y aprieta el gatillo. El área queda del lado donde estás parado.')
        : 'Por último camina hacia atrás hasta donde termina tu espacio y aprieta el gatillo: ahí quedará la zona de salida.');
    lines.push('Con 2 jugadores, los dos tocan las MISMAS dos esquinas (pon una cinta en cada una). Botón lateral (grip) = cancelar.');
    if (calMsg) lines.push(calMsg);
  } else if (s.phase === PH.result) {
    lines.push(s.success ? 'MISIÓN CUMPLIDA · datos protegidos' : 'MISIÓN FALLIDA · los datos fueron vulnerados');
    Object.values(s.sc).sort((a, b) => score(b) - score(a)).forEach((p, i) => lines.push(`${i + 1}. ${p.n}  ·  ${score(p)} pts  (${p.s} asegurados, ${p.h} impactos)`));
    lines.push(`Integridad final ${Math.round(s.integrity)}% · Progreso ${Math.round(s.progress * 100)}%`);
  } else {
    lines.push(`Sala ${me.room} · ${players.length || 1} jugador${players.length > 1 ? 'es' : ''}${online ? '' : ' · sin conexión (modo individual)'}`);
    players.forEach(([id, p]) => lines.push(`• ${p.name}${id === me.id ? ' (tú)' : ''}${id === hostId ? ' · administrador' : ''}${p.pose && p.pose.c ? ' · listo' : ' · sin calibrar'}`));
    if (isHost) {
      lines.push('Eres el ADMINISTRADOR: tú decides el tamaño y comienzas la misión.');
      if (!calibrated) lines.push('Coloca el área: COLOCAR la pone frente a ti (gatillo = fijar); MARCAR ESQUINAS la pone exacta tocando el piso con el control.');
      else lines.push(`Espacio: ${s.W.toFixed(1)} m × ${s.D.toFixed(1)} m. ` + (spotSaved ? 'Posición FIJA y guardada: al volver a entrar aparece aquí mismo.' : roomAnchor ? 'Posición FIJA en este lugar.' : 'Puedes moverlo cuando quieras.'));
      if (mixed && multi) lines.push('Con 2 jugadores cada quien coloca el área en sus lentes, en el MISMO lugar: usen MARCAR ESQUINAS con las mismas dos esquinas.');
      if (calibrated) lines.push(multi && players.some(([, p]) => !(p.pose && p.pose.c)) ? 'Falta que el otro jugador coloque su área (puedes comenzar sin esperarlo).' : 'Todo listo. Aprieta COMENZAR MISIÓN.');
    } else {
      if (mixed && !calibrated) lines.push('Coloca el área en tus lentes, en el MISMO lugar que el administrador. Lo más exacto: MARCAR ESQUINAS y tocar con el control las mismas dos esquinas del fondo que tocó él.');
      else if (!mixed && !s.area) lines.push('Esperando a que el administrador coloque el área…');
      else lines.push('Listo' + (roomAnchor ? ' · posición fija' : '') + `. Espacio ${s.W.toFixed(1)} m × ${s.D.toFixed(1)} m. El administrador comienza la misión.`);
    }
    if (netMsg) lines.push(netMsg);
  }
  if (calStep < 0 && refStep < 0 && !wallAlign) {
    const moveLabel = !calibrated ? 'COLOCAR EL ÁREA' : performance.now() < moveAsk ? '¿MOVER? APRIETA OTRA VEZ' : 'MOVER EL ÁREA';
    if (isHost) {
      if (mode === 'xr') buttons.push({ id: 'quick', label: moveLabel, x: 40, y: 512, w: mixed ? 450 : 920, h: 80, color: C.teal, on: true });
      if (mixed) buttons.push({ id: 'cal', label: 'MARCAR ESQUINAS', x: 510, y: 512, w: 450, h: 80, color: '#2a3a4e', on: true });
      buttons.push({ id: 'start', label: s.phase === PH.result ? 'OTRA MISIÓN' : 'COMENZAR MISIÓN', x: 40, y: 608, w: 920, h: 84, color: C.ink, on: calibrated });
    } else if (mixed) {
      buttons.push({ id: 'quick', label: moveLabel, x: 40, y: 608, w: 450, h: 84, color: C.teal, on: true });
      buttons.push({ id: 'cal', label: 'MARCAR ESQUINAS', x: 510, y: 608, w: 450, h: 84, color: '#2a3a4e', on: true });
    }
  }
  const key = title + lines.join('|') + buttons.map((b) => b.label + b.on).join('|') + logoImg.complete;
  if (key === menuP.key) return;
  menuP.key = key;
  const x = menuP.x;
  x.clearRect(0, 0, 1000, 720);
  rr(x, 6, 6, 988, 708, 30); x.fillStyle = 'rgba(22,30,45,.96)'; x.fill(); x.lineWidth = 6; x.strokeStyle = C.cyan; x.stroke();
  x.fillStyle = C.wall; rr(x, 12, 12, 976, 100, 24); x.fill();
  drawLogo(x, 40, 27, 70);
  x.textBaseline = 'middle'; x.textAlign = 'left'; x.fillStyle = C.sand; fit(x, title, 700, 36, 680); x.fillText(title, 280, 62);
  x.fillStyle = C.text; x.font = `400 30px ${FONT}`; x.textBaseline = 'top';
  let y = 140;
  for (const l of lines) y = wrap(x, l, 40, y, 920, 40) + 4;
  x.textBaseline = 'middle'; x.textAlign = 'center';
  for (const b of buttons) {
    rr(x, b.x, b.y, b.w, b.h, 16); x.globalAlpha = b.on ? 1 : 0.35; x.fillStyle = b.color; x.fill(); x.lineWidth = 3; x.strokeStyle = C.sand; x.stroke();
    x.fillStyle = C.text; x.font = `700 32px ${FONT}`; x.fillText(b.label, b.x + b.w / 2, b.y + b.h / 2 + 2); x.globalAlpha = 1;
  }
  menuP.tex.needsUpdate = true;
}
const ray = new THREE.Raycaster();
function menuHit(origin, dir) {
  if (!menuP.mesh.visible) return null;
  ray.set(origin, dir);
  const h = ray.intersectObject(menuP.mesh, false)[0];
  if (!h || !h.uv) return null;
  const px = h.uv.x * 1000, py = (1 - h.uv.y) * 720;
  return { point: h.point, button: buttons.find((b) => px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h) || null };
}
function pressButton(b) {
  if (!b || performance.now() < pressLock) return;
  if (!b.on) { tone(200, 0.1, 'square', 0.08); return; }
  sfx.click();
  if (b.id === 'cal') {
    if (!calibrated || performance.now() < moveAsk) { moveAsk = 0; calStep = 0; calMsg = ''; }
    else moveAsk = performance.now() + 4000;   // ya está colocada: pide confirmar, igual que MOVER
  }
  else if (b.id === 'quick') {
    if (!calibrated || performance.now() < moveAsk) { moveAsk = 0; startPlacing(); }
    else moveAsk = performance.now() + 4000;
  }
  else if (b.id === 'ref') { refStep = 0; calMsg = ''; }
  else if (b.id === 'wall') { wallAlign = true; calMsg = ''; }
  else if (b.id === 'start') hostStart();
  menuP.key = '';
}
const cursor = new THREE.Mesh(new THREE.SphereGeometry(0.008, 10, 8), basic(0x2bd4ff, { depthTest: false }));
cursor.renderOrder = 70; cursor.visible = false;
scene.add(cursor);
const _f = new THREE.Vector3(), _cp = new THREE.Vector3(), _q = new THREE.Quaternion();
function followMenu(dt) {
  camera.getWorldPosition(_cp);
  _f.set(0, 0, -1).applyQuaternion(camera.getWorldQuaternion(_q)); _f.y = 0;
  if (_f.lengthSq() < 1e-4) _f.set(0, 0, -1);
  _f.normalize();
  const goal = _cp.clone().addScaledVector(_f, 0.95); goal.y = _cp.y - 0.12;
  const m = menuP.mesh;
  if (m.userData.fresh || m.position.distanceTo(goal) > 0.35) m.userData.moving = true;
  if (m.userData.fresh) { m.position.copy(goal); m.userData.fresh = false; }
  if (m.userData.moving) { m.position.lerp(goal, Math.min(1, dt * 3)); if (m.position.distanceTo(goal) < 0.03) m.userData.moving = false; }
  m.lookAt(_cp.x, m.position.y, _cp.z);
}

/* ================= Avatares de los otros jugadores ================= */
const avatars = {};
function nameSprite(text) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 64;
  const x = c.getContext('2d'); x.font = `700 40px ${FONT}`; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.lineWidth = 8; x.strokeStyle = 'rgba(0,16,30,.9)'; x.strokeText(text, 128, 34); x.fillStyle = '#fff'; x.fillText(text, 128, 34);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthTest: false }));
  s.scale.set(0.4, 0.1, 1);
  return s;
}
function syncAvatars() {
  const seen = new Set();
  for (const [id, p] of Object.entries(roster)) {
    if (id === me.id) continue;
    seen.add(id);
    let a = avatars[id];
    if (!a) {
      const col = new THREE.Color(PLAYER_COLORS[p.color % PLAYER_COLORS.length]);
      a = { g: new THREE.Group(), name: p.name };
      a.head = new THREE.Mesh(new THREE.SphereGeometry(0.11, 16, 12), basic(col));
      a.visor = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.07, 0.06), basic(0xf6f1e6)); a.visor.position.set(0, 0.01, -0.09); a.head.add(a.visor);
      a.l = new THREE.Mesh(new THREE.SphereGeometry(0.04, 10, 8), basic(col)); a.r = a.l.clone();
      a.tag = nameSprite(p.name);
      a.head.visible = a.l.visible = a.r.visible = false; // solo se muestra el nombre/número, sin bolitas
      a.g.add(a.head, a.l, a.r, a.tag);
      shared.add(a.g); avatars[id] = a;
    }
    const pose = p.pose, vis = !!(pose && pose.c) && calibrated;
    a.g.visible = vis;
    if (!vis) continue;
    a.head.position.lerp(_va.fromArray(pose.h), 0.35);
    if (pose.q) a.head.quaternion.slerp(_q.fromArray(pose.q), 0.35);
    a.l.position.lerp(_va.fromArray(pose.l), 0.35); a.r.position.lerp(_va.fromArray(pose.r), 0.35);
    a.tag.position.copy(a.head.position); a.tag.position.y += 0.26;
  }
  for (const id of Object.keys(avatars)) if (!seen.has(id)) { shared.remove(avatars[id].g); delete avatars[id]; }
}

/* ================= Entrada: controles XR y modo pantalla ================= */
const controllers = [0, 1].map((i) => {
  const c = renderer.xr.getController(i), grip = renderer.xr.getControllerGrip(i);
  const dot = new THREE.Mesh(new THREE.SphereGeometry(0.012, 10, 8), basic(0x2bd4ff)); dot.position.z = -0.05; c.add(dot);
  const line = new THREE.Mesh(new THREE.CylinderGeometry(0.0015, 0.0015, 2, 6), additive(0x2bd4ff, 0.7));
  line.rotation.x = Math.PI / 2; line.position.z = -1.05; c.add(line);
  c.userData = { grip, line, source: null };
  c.addEventListener('connected', (e) => { c.userData.source = e.data; });
  c.addEventListener('disconnected', () => { c.userData.source = null; });
  c.addEventListener('selectstart', () => onSelect(c));
  c.addEventListener('squeezestart', () => {
    if (placing) { placing = false; menuP.key = ''; bannerP.key = ''; }   // cancelar
    else if (wallAlign) { wallAlign = false; calMsg = ''; menuP.key = ''; }
    else if (refStep >= 0) { refStep = -1; calMsg = ''; menuP.key = ''; }
    else if (calStep >= 0) { calStep = -1; menuP.key = ''; }
  });
  scene.add(c, grip);
  return c;
});
function buzz(c, amp, ms) { try { c.userData.source?.gamepad?.hapticActuators?.[0]?.pulse(amp, ms); } catch (e) {} }
const tipWorld = (c, out) => c.localToWorld(out.set(0, 0, -0.05));
const _o = new THREE.Vector3(), _d = new THREE.Vector3();
function onSelect(c) {
  audio();
  if (placing) { confirmPlacing(c); return; }
  if (wallAlign) { confirmWallAlign(c); return; }
  if (refStep >= 0) { captureRef(c); return; }
  if (calStep >= 0) { captureCorner(c); return; }
  c.getWorldPosition(_o); _d.set(0, 0, -1).transformDirection(c.matrixWorld);
  const h = menuHit(_o, _d);
  if (h && h.button) { pressButton(h.button); buzz(c, 0.5, 50); }
}
// marcas visibles mientras eliges el espacio
const calMarks = [0, 1].map(() => new THREE.Mesh(new THREE.SphereGeometry(0.04, 16, 12), basic(0xf3c49b, { depthTest: false })));
const calLines = [0, 1].map(() => new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 1, 8), basic(0xf3c49b, { depthTest: false })));
[...calMarks, ...calLines].forEach((m) => { m.renderOrder = 80; m.visible = false; scene.add(m); });
const calB = new THREE.Vector3();
const r4 = (n) => Math.round(n * 10000) / 10000;
/** El administrador publica dónde está el área (dentro del marco del cuarto): los demás lentes la ven moverse. */
function writeArea() {
  areaPlaced = true;
  if (isHost) state.area = { p: shared.position.toArray().map(r4), q: shared.quaternion.toArray().map(r4) };
}
const _iq = new THREE.Quaternion();
/** Coloca el área dada en coordenadas del mundo (se convierte al marco del cuarto). */
function setAreaWorld(pos, quat) {
  roomF.updateMatrixWorld(true);
  shared.position.copy(roomF.worldToLocal(pos.clone()));
  shared.quaternion.copy(_iq.copy(roomF.quaternion).invert().multiply(quat));
  writeArea();
}
/** Alinear lentes: tocar la marca 1 y la marca 2 (dos cintas en el piso). Todos los lentes quedan con el mismo marco. */
function captureRef(c) {
  const p = tipWorld(c, new THREE.Vector3());
  buzz(c, 0.6, 80);
  if (refStep === 0) { refA.copy(p); refStep = 1; sfx.secure(); menuP.key = ''; return; }
  const a = new THREE.Vector3(refA.x, 0, refA.z), b = new THREE.Vector3(p.x, 0, p.z);
  if (a.distanceTo(b) < 0.5) { calMsg = 'Las dos marcas están muy cerca (mínimo 50 cm).'; menuP.key = ''; return; }
  const x = b.clone().sub(a).normalize(), z = new THREE.Vector3().crossVectors(x, _up);
  // el administrador conserva el área donde ya la tenía
  shared.updateMatrixWorld(true);
  const keepP = shared.getWorldPosition(new THREE.Vector3()), keepQ = shared.getWorldQuaternion(new THREE.Quaternion());
  roomF.position.copy(a);
  roomF.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, _up, z));
  refDone = true; refStep = -1; calMsg = '';
  if (isHost) { state.ref = true; if (areaPlaced) setAreaWorld(keepP, keepQ); }
  pinRoom();
  sfx.go(); menuP.key = ''; menuP.mesh.userData.fresh = true;
}
function resetFrame() { roomF.position.set(0, 0, 0); roomF.quaternion.identity(); refDone = false; refStep = -1; areaPlaced = false; wallAlign = false; wallSnap = false; dropAnchor(); spot = null; anchorWait = false; }

/* ---------- Posición fija en el espacio real (anclas de WebXR) ----------
 * Sin ancla, el área vive en las coordenadas de los lentes y "se mueve" cuando estos se recentran o pierden el rastreo.
 * Con ancla, el marco del cuarto queda amarrado al lugar físico y se corrige en cada cuadro.
 * Si los lentes lo permiten (Meta Quest), el ancla se guarda: al volver a entrar a la misma sala el área aparece sola ahí. */
let roomAnchor = null, anchorSeq = 0, anchorPending = false, anchorWait = false, anchorWaitT = 0, spotSaved = false, spot = null;
const spotKey = () => 'lm_spot_' + me.room;
function readSpot() { try { return JSON.parse(localStorage.getItem(spotKey()) || 'null'); } catch (e) { return null; } }
function dropAnchor() {
  anchorSeq++; anchorPending = false; spotSaved = false;
  if (roomAnchor) { try { roomAnchor.delete(); } catch (e) {} roomAnchor = null; }
}
/** Marca la posición actual como la definitiva: se llama al fijar el área o al alinear los lentes. */
function pinRoom() {
  {   // el marco del cuarto pasa a ser el área misma: el ancla queda justo ahí
    shared.updateMatrixWorld(true);
    roomF.position.copy(shared.getWorldPosition(new THREE.Vector3())); roomF.quaternion.copy(shared.getWorldQuaternion(new THREE.Quaternion()));
    shared.position.set(0, 0, 0); shared.quaternion.identity(); writeArea();
  }
  spot = { u: '', p: shared.position.toArray().map(r4), q: shared.quaternion.toArray().map(r4), W: state.W, D: state.D, ref: refDone };
  dropAnchor(); anchorWait = false;
  anchorPending = mode === 'xr' && xrType === 'immersive-ar';
  menuP.key = '';
}
/** El anfitrión vuelve a publicar la posición marcada (p. ej. después de recibir el estado viejo de la sala). */
function applySpot() {
  if (!spot) return;
  if (isHost) { if (state.phase !== PH.running) { state.W = spot.W; state.D = spot.D; } state.ref = !!spot.ref; }
  shared.position.fromArray(spot.p); shared.quaternion.fromArray(spot.q);
  writeArea(); applyArea();
}
function trackAnchor(frame) {
  if (mode !== 'xr' || !frame) return;
  const ref = renderer.xr.getReferenceSpace(), busy = placing || wallAlign || refStep >= 0 || calStep >= 0;
  if (!ref || busy) return;
  if (anchorWait && performance.now() - anchorWaitT > 3500) {   // la posición guardada no aparece (otro cuarto, o se perdió): se coloca de nuevo
    try { localStorage.removeItem(spotKey()); } catch (e) {}
    dropAnchor(); anchorWait = false; spot = null; calibrated = false; roomF.position.set(0, 0, 0); roomF.quaternion.identity();
    startPlacing(); menuP.key = '';
    return;
  }
  if (anchorPending) {
    anchorPending = false;
    if (!frame.createAnchor || typeof XRRigidTransform === 'undefined') return;
    const seq = ++anchorSeq, mine = spot, session = renderer.xr.getSession(), old = (readSpot() || {}).u;
    const P = roomF.position, Q = roomF.quaternion;
    frame.createAnchor(new XRRigidTransform({ x: P.x, y: P.y, z: P.z, w: 1 }, { x: Q.x, y: Q.y, z: Q.z, w: Q.w }), ref).then((a) => {
      if (seq !== anchorSeq) { try { a.delete(); } catch (e) {} return null; }
      roomAnchor = a; menuP.key = '';
      return a.requestPersistentHandle ? a.requestPersistentHandle() : null;
    }).then((uuid) => {
      if (!uuid || seq !== anchorSeq || !mine) return;
      if (old && old !== uuid && session && session.deletePersistentAnchor) session.deletePersistentAnchor(old).catch(() => {});
      mine.u = uuid;
      try { localStorage.setItem(spotKey(), JSON.stringify(mine)); spotSaved = true; menuP.key = ''; } catch (e) {}
    }).catch((e) => { console.warn('[Laser] ancla', e); });
    return;
  }
  if (!roomAnchor) return;
  if (frame.trackedAnchors && !frame.trackedAnchors.has(roomAnchor)) return;
  const pose = frame.getPose(roomAnchor.anchorSpace, ref);
  if (!pose) return;
  roomF.position.copy(pose.transform.position); roomF.quaternion.copy(pose.transform.orientation);
  anchorWait = false;
}
/** Al entrar: si esta sala ya tenía una posición guardada en estos lentes, el área aparece ahí sin volver a colocarla. */
async function restoreSpot(session) {
  const saved = readSpot();
  if (!saved || !saved.u || !session.restorePersistentAnchor) return false;
  try {
    const a = await Promise.race([session.restorePersistentAnchor(saved.u), new Promise((_, no) => setTimeout(() => no(new Error('tiempo')), 4000))]);
    if (renderer.xr.getSession() !== session) return false;
    anchorSeq++; roomAnchor = a; spot = saved; spotSaved = true; anchorWait = true; anchorWaitT = performance.now();
    refDone = !!saved.ref; calibrated = true;
    applySpot();
    return true;
  } catch (e) {
    try { localStorage.removeItem(spotKey()); } catch (e2) {}   // el ancla ya no existe (otro cuarto, o se borró el escaneo)
    return false;
  }
}
/** Invitados en pantalla / VR: el área está donde la puso el administrador (el espacio es virtual).
 *  En realidad mixta NO: cada lente coloca el área en su propio cuarto (mismo lugar físico) y solo comparte tamaño, láseres y jugadores. */
function followHostArea(dt) {
  if (mode === 'xr' && xrType === 'immersive-ar') return;
  if (isHost || placing || !state.area) return;
  _va.fromArray(state.area.p); _q.fromArray(state.area.q);
  if (shared.position.distanceTo(_va) > 1.5) { shared.position.copy(_va); shared.quaternion.copy(_q); }
  else { shared.position.lerp(_va, Math.min(1, dt * 8)); shared.quaternion.slerp(_q, Math.min(1, dt * 8)); }
  areaPlaced = true;
  calibrated = true;
}
function placeArea(origin, x, z, width, depth) {
  setAreaWorld(new THREE.Vector3(origin.x, floorY, origin.z), new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, _up, z)));
  calibrated = true; calStep = -1;
  if (isHost && state.phase !== PH.running) {
    if (width) state.W = Math.min(7, Math.max(2, width));
    if (depth) state.D = Math.min(7, Math.max(2.4, depth));
  }
  applyArea();
  pinRoom();
  sfx.go(); menuP.key = ''; menuP.mesh.userData.fresh = true;
}
/**
 * Tú eliges el espacio con 3 puntos: dos extremos de la pared del fondo (en cualquier orden) = ancho,
 * y un tercer punto hasta donde llega el área = fondo (ahí queda la zona de salida).
 */
function captureCorner(c) {
  const p = tipWorld(c, new THREE.Vector3());
  buzz(c, 0.6, 80);
  if (calStep === 0) { calA.copy(p); calStep = 1; sfx.secure(); menuP.key = ''; return; }
  if (calStep === 1) {
    if (Math.hypot(p.x - calA.x, p.z - calA.z) < 1.5) { calMsg = 'Los dos puntos están muy cerca (mínimo 1.5 m).'; menuP.key = ''; return; }
    calB.copy(p); calMsg = '';
    if (!isHost) {   // invitado: mismas 2 esquinas que el administrador; el tamaño lo pone él y el área queda del lado donde estás parado
      let ga = new THREE.Vector3(calA.x, 0, calA.z);
      const gb = new THREE.Vector3(calB.x, 0, calB.z), head = camera.getWorldPosition(new THREE.Vector3()); head.y = 0;
      const gx = gb.clone().sub(ga).normalize(), gz = new THREE.Vector3().crossVectors(gx, _up);
      if (head.sub(ga).dot(gz) < 0) { ga = gb; gx.negate(); gz.negate(); }
      placeArea(ga, gx, gz, 0, 0);
      return;
    }
    calStep = 2; sfx.secure(); menuP.key = ''; return;
  }
  let a = new THREE.Vector3(calA.x, 0, calA.z), b = new THREE.Vector3(calB.x, 0, calB.z);
  const p3 = new THREE.Vector3(p.x, 0, p.z), len = a.distanceTo(b);
  let x = b.clone().sub(a).normalize(), z = new THREE.Vector3().crossVectors(x, _up);
  let depth = p3.clone().sub(a).dot(z);
  if (depth < 0) { a = b; x.negate(); z.negate(); depth = -depth; }   // el área queda del lado del tercer punto
  if (depth < 2) { calMsg = 'El fondo está muy cerca de la pared (mínimo 2 m). Marca el tercer punto más lejos.'; menuP.key = ''; return; }
  placeArea(a, x, z, len, depth);
}
/** Un solo toque: el área aparece frente a ti, contigo parado en la zona de salida. */
function quickCalibrate() {
  const head = camera.getWorldPosition(new THREE.Vector3());
  const f = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.getWorldQuaternion(new THREE.Quaternion()));
  f.y = 0; if (f.lengthSq() < 1e-4) f.set(0, 0, -1); f.normalize();
  const x = new THREE.Vector3().crossVectors(f, _up).normalize(), z = f.clone().negate();
  const origin = head.clone().addScaledVector(f, state.D - 0.55).addScaledVector(x, -state.W / 2);
  placeArea(origin, x, z, 0, 0);
}
/* ---------- Paredes del cuarto escaneadas por los lentes (WebXR plane-detection) ---------- */
const _wm = new THREE.Matrix4(), _wn = new THREE.Vector3(), _wh = new THREE.Vector3(), _wp = new THREE.Vector3(), _w0 = new THREE.Vector3();
/** Devuelve la pared a la que estás mirando: centro en el piso, ejes y ancho. null si no hay. */
function gazeWall() {
  const f = xrFrame, ref = renderer.xr.getReferenceSpace();
  planeCount = 0;
  if (!f || !f.detectedPlanes || !ref) return null;
  const head = camera.getWorldPosition(new THREE.Vector3());
  const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.getWorldQuaternion(new THREE.Quaternion()));
  let best = null;
  for (const pl of f.detectedPlanes) {
    planeCount++;
    if (pl.orientation && pl.orientation !== 'vertical') continue;
    const pose = f.getPose(pl.planeSpace, ref);
    if (!pose) continue;
    _wm.fromArray(pose.transform.matrix);
    _wn.set(0, 1, 0).transformDirection(_wm);                 // la normal del plano es su eje Y
    if (Math.abs(_wn.y) > 0.3) continue;
    _wn.y = 0; _wn.normalize();
    _wh.crossVectors(_up, _wn).normalize();                   // dirección horizontal a lo largo de la pared
    _w0.setFromMatrixPosition(_wm);
    let mn = Infinity, mx = -Infinity;
    for (const pt of pl.polygon) { const d = _wp.set(pt.x, pt.y, pt.z).applyMatrix4(_wm).sub(_w0).dot(_wh); if (d < mn) mn = d; if (d > mx) mx = d; }
    if (mx - mn < 1.2) continue;                              // muy angosta: no sirve como pared de juego
    const denom = dir.dot(_wn);
    if (Math.abs(denom) < 1e-3) continue;
    const t = _wp.copy(_w0).sub(head).dot(_wn) / denom;
    if (t < 0.3 || t > 12) continue;
    const u = _wp.copy(head).addScaledVector(dir, t).sub(_w0).dot(_wh);
    if (u < mn - 0.3 || u > mx + 0.3) continue;
    if (!best || t < best.t) best = { t, n: _wn.clone(), h: _wh.clone(), p0: _w0.clone(), mn, mx };
  }
  if (!best) return null;
  const z = best.n; if (head.clone().sub(best.p0).dot(z) < 0) z.negate();   // hacia ti
  const x = new THREE.Vector3().crossVectors(_up, z).normalize();
  const center = best.p0.clone().addScaledVector(best.h, (best.mn + best.mx) / 2); center.y = 0;
  return { center, x, z, width: best.mx - best.mn };
}
/** El marco del cuarto queda pegado a esa pared: como la pared es la misma para todos, todos los lentes coinciden. */
function applyWallFrame(w) {
  roomF.position.copy(w.center);
  roomF.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(w.x, _up, w.z));
}
function confirmWallAlign(c) {
  const w = gazeWall();
  if (!w) { calMsg = planeCount ? 'Mira de frente la pared del juego y vuelve a apretar.' : 'Tus lentes no tienen paredes escaneadas. Usa las 2 marcas, o escanea el cuarto en Configuración > Entorno.'; menuP.key = ''; return; }
  applyWallFrame(w);
  refDone = true; wallAlign = false; calMsg = '';
  pinRoom();
  sfx.go(); if (c) buzz(c, 0.7, 100);
  menuP.key = ''; menuP.mesh.userData.fresh = true;
}
let placing = false, sizeDirty = 0;
const _po = new THREE.Vector3(), _pf = new THREE.Vector3(), _px = new THREE.Vector3(), _pz = new THREE.Vector3(), _pq = new THREE.Quaternion(), _pm = new THREE.Matrix4();
function startPlacing() { placing = true; calStep = -1; shared.userData.snap = true; bannerP.key = ''; sfx.click(); }
/** Mientras colocas: el área aparece frente a ti (tú en la zona de salida) y sigue tu mirada. La palanca cambia el tamaño. */
function updatePlacing(dt) {
  const wall = mode === 'xr' && xrType === 'immersive-ar' ? gazeWall() : null;
  if (wallSnap !== !!wall) { wallSnap = !!wall; bannerP.key = ''; }
  if (wall) {
    applyWallFrame(wall);
    if (isHost) {
      const w = Math.min(7, Math.max(2, wall.width - 0.1));
      if (Math.abs(w - state.W) > 0.05) { state.W = w; sizeDirty = 1; }
      let ay = 0;
      for (const c of controllers) { const a = c.userData.source && c.userData.source.gamepad ? c.userData.source.gamepad.axes : null; if (a && a.length >= 4 && Math.abs(a[3]) > Math.abs(ay)) ay = a[3]; }
      if (Math.abs(ay) > 0.3) { state.D = Math.min(7, Math.max(2.4, state.D - ay * dt * 1.2)); sizeDirty += dt; }
      if (sizeDirty > 0.12) { sizeDirty = 0; applyArea(); }
    }
    shared.position.set(-state.W / 2, floorY, 0.03); shared.quaternion.identity(); shared.userData.snap = true;
    writeArea();
    return;
  }
  camera.getWorldPosition(_po);
  _pf.set(0, 0, -1).applyQuaternion(camera.getWorldQuaternion(_pq)); _pf.y = 0;
  if (_pf.lengthSq() < 1e-4) _pf.set(0, 0, -1);
  _pf.normalize();
  _px.crossVectors(_pf, _up).normalize(); _pz.copy(_pf).negate();
  _po.addScaledVector(_pf, state.D - 0.55).addScaledVector(_px, -state.W / 2); _po.y = floorY;
  _pq.setFromRotationMatrix(_pm.makeBasis(_px, _up, _pz));
  roomF.updateMatrixWorld(true); roomF.worldToLocal(_po); _pq.premultiply(_iq.copy(roomF.quaternion).invert());
  if (shared.userData.snap) { shared.position.copy(_po); shared.quaternion.copy(_pq); shared.userData.snap = false; }
  else { shared.position.lerp(_po, Math.min(1, dt * 6)); shared.quaternion.slerp(_pq, Math.min(1, dt * 6)); }
  // palanca del control: izquierda / derecha = ancho, adelante / atrás = fondo (solo el anfitrión cambia el tamaño)
  if (isHost) {
    let ax = 0, ay = 0;
    for (const c of controllers) {
      const a = c.userData.source && c.userData.source.gamepad ? c.userData.source.gamepad.axes : null;
      if (a && a.length >= 4) { if (Math.abs(a[2]) > Math.abs(ax)) ax = a[2]; if (Math.abs(a[3]) > Math.abs(ay)) ay = a[3]; }
    }
    if (Math.abs(ax) > 0.3) { state.W = Math.min(7, Math.max(2, state.W + ax * dt * 1.2)); sizeDirty += dt; }
    if (Math.abs(ay) > 0.3) { state.D = Math.min(7, Math.max(2.4, state.D - ay * dt * 1.2)); sizeDirty += dt; }
    if (sizeDirty > 0.12) { sizeDirty = 0; applyArea(); }
  }
  writeArea();   // los otros jugadores ven el área moverse mientras la acomodas
}
function confirmPlacing(c) {
  placing = false; calibrated = true; sizeDirty = 0; pressLock = performance.now() + 1200; moveAsk = 0;
  writeArea();
  applyArea();
  pinRoom();
  sfx.go(); if (c) buzz(c, 0.7, 100);
  menuP.key = ''; menuP.mesh.userData.fresh = true; bannerP.key = '';
}
function setLine(m, from, to) {
  const d = to.clone().sub(from), len = d.length();
  m.visible = len > 0.01;
  if (!m.visible) return;
  m.position.copy(from).addScaledVector(d, 0.5);
  m.quaternion.setFromUnitVectors(_up, d.normalize());
  m.scale.set(1, len, 1);
}
function updateCalMarks() {
  if (refStep === 1 && mode === 'xr') {
    const c0 = controllers.find((k) => k.userData.source) || controllers[0];
    calMarks[0].visible = true; calMarks[0].position.copy(refA); calMarks[1].visible = false; calLines[1].visible = false;
    setLine(calLines[0], refA, tipWorld(c0, new THREE.Vector3()));
    return;
  }
  const on = calStep >= 1 && mode === 'xr';
  calMarks[0].visible = on; calMarks[1].visible = on && calStep === 2;
  calLines[0].visible = calLines[1].visible = false;
  if (!on) return;
  const c = controllers.find((k) => k.userData.source) || controllers[0];
  const tip = tipWorld(c, new THREE.Vector3());
  calMarks[0].position.copy(calA);
  if (calStep === 1) setLine(calLines[0], calA, tip);
  else { calMarks[1].position.copy(calB); setLine(calLines[0], calA, calB); setLine(calLines[1], calA.clone().add(calB).multiplyScalar(0.5), tip); }
}
let floorY = 0;

/* ---------- Siempre en el piso ----------
 * El área no debe flotar: en cada cuadro se apoya en el piso real y se mantiene derecha.
 * El piso sale de (1) el piso escaneado por los lentes, (2) el piso de los lentes (local-floor),
 * y (3) si un control baja más que ese "piso", el piso real está más abajo: se corrige solo al tocar el suelo con el control. */
let groundY = null, groundT = 0, floorDrop = 0, lowT = 0;
const _gp = new THREE.Vector3(), _ge = new THREE.Euler();
function detectedFloor(frame, ref, headY) {
  if (!frame.detectedPlanes) return null;
  let labeled = null, lowest = null;
  for (const pl of frame.detectedPlanes) {
    if (pl.orientation && pl.orientation !== 'horizontal') continue;
    const pose = frame.getPose(pl.planeSpace, ref);
    if (!pose) continue;
    const y = pose.transform.position.y;
    if (y > headY - 0.8) continue;                                    // techo o repisas
    if (pl.semanticLabel === 'floor') labeled = labeled === null ? y : Math.min(labeled, y);
    if (lowest === null || y < lowest) lowest = y;
  }
  if (labeled !== null) return labeled;
  return lowest !== null && Math.abs(lowest - floorY) < 0.35 ? lowest : null;   // sin etiqueta: solo si de verdad está a nivel de piso (no una mesa)
}
function upright(o) {
  _ge.setFromQuaternion(o.quaternion, 'YXZ');
  if (Math.abs(_ge.x) > 1e-4 || Math.abs(_ge.z) > 1e-4) { _ge.x = 0; _ge.z = 0; o.quaternion.setFromEuler(_ge); }
}
function keepOnFloor(frame, dt) {
  const ref = renderer.xr.getReferenceSpace();
  const headY = camera.getWorldPosition(_gp).y;
  groundT -= dt;
  if (frame && ref && groundT <= 0) { groundT = 0.5; groundY = detectedFloor(frame, ref, headY); }
  if (groundY === null) {
    let low = Infinity;
    for (const c of controllers) if (c.userData.source) low = Math.min(low, c.getWorldPosition(_gp).y);
    if (low < floorY + floorDrop - 0.04 && low > headY - 2.3) { lowT += dt; if (lowT > 0.25) floorDrop = low - 0.03 - floorY; } else lowT = 0;
  }
  const target = groundY !== null ? groundY : floorY + floorDrop;
  upright(roomF); upright(shared);
  roomF.updateMatrixWorld(true);
  const dy = target - shared.getWorldPosition(_gp).y;
  if (Math.abs(dy) > 0.002) roomF.position.y += dy;
}

// --- modo pantalla: W A S D, arrastrar para mirar, C agacharse, Espacio saltar ---
const keys = {};
let yaw = 0, pitch = 0, eye = 1.6, vy = 0, dragging = false, dragMoved = 0, lastX = 0, lastY = 0;
const pos = new THREE.Vector3();
addEventListener('keydown', (e) => { keys[e.code] = true; if (e.code === 'Space') e.preventDefault(); });
addEventListener('keyup', (e) => { keys[e.code] = false; });
canvas.addEventListener('pointerdown', (e) => { if (mode !== 'screen') return; audio(); dragging = true; dragMoved = 0; lastX = e.clientX; lastY = e.clientY; });
addEventListener('pointermove', (e) => {
  if (mode !== 'screen' || !dragging) return;
  const dx = e.clientX - lastX, dy = e.clientY - lastY; lastX = e.clientX; lastY = e.clientY; dragMoved += Math.abs(dx) + Math.abs(dy);
  yaw -= dx * 0.004; pitch = Math.max(-1.2, Math.min(1.2, pitch - dy * 0.004));
});
addEventListener('pointerup', (e) => {
  if (mode !== 'screen' || !dragging) return;
  dragging = false;
  if (dragMoved > 6) return;
  const r = canvas.getBoundingClientRect();
  ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
  const h = menuHit(ray.ray.origin.clone(), ray.ray.direction.clone());
  if (h && h.button) pressButton(h.button);
});
function screenMove(dt) {
  const sp = (keys.ShiftLeft ? 3.2 : 1.9) * dt, f = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0), s = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0);
  pos.x += (-Math.sin(yaw) * f + Math.cos(yaw) * s) * sp; pos.z += (-Math.cos(yaw) * f - Math.sin(yaw) * s) * sp;
  const crouch = keys.KeyC || keys.ControlLeft;
  const target = crouch ? 0.85 : 1.6;
  if (keys.Space && vy === 0 && eye >= target - 0.01) vy = 3.3;
  if (vy !== 0) { eye += vy * dt; vy -= 9.8 * dt; if (eye <= target) { eye = target; vy = 0; } }
  else eye += (target - eye) * Math.min(1, dt * 10);
  camera.position.set(pos.x, eye, pos.z);
  camera.rotation.set(pitch, yaw, 0, 'YXZ');
}

/* ================= Pose local (en coordenadas del área) ================= */
const _h = new THREE.Vector3(), _l = new THREE.Vector3(), _r = new THREE.Vector3(), _hq = new THREE.Quaternion(), _sq = new THREE.Quaternion();
const r3 = (v) => [Math.round(v.x * 1000) / 1000, Math.round(v.y * 1000) / 1000, Math.round(v.z * 1000) / 1000];
let myPose = { c: 0, h: [0, 0, 0], l: [0, 0, 0], r: [0, 0, 0] };
function updatePose() {
  camera.getWorldPosition(_h); camera.getWorldQuaternion(_hq);
  if (mode === 'xr') { tipWorld(controllers[0], _l); tipWorld(controllers[1], _r); }
  else {  // manos simuladas al frente
    _l.set(-0.2, -0.28, -0.42).applyQuaternion(_hq).add(_h); _r.set(0.2, -0.28, -0.42).applyQuaternion(_hq).add(_h);
  }
  shared.updateMatrixWorld();
  shared.worldToLocal(_h); shared.worldToLocal(_l); shared.worldToLocal(_r);
  _sq.copy(shared.getWorldQuaternion(_iq)).invert().multiply(_hq);
  myPose = { c: calibrated ? 1 : 0, h: r3(_h), l: r3(_l), r: r3(_r), q: [_sq.x, _sq.y, _sq.z, _sq.w].map((n) => Math.round(n * 1000) / 1000) };
}

/* ================= Red: sala por sondeo ================= */
let syncing = false, lastSyncOk = 0;
async function sync() {
  if (syncing || mode === 'menu') return;
  syncing = true;
  const t0 = Date.now();
  try {
    const res = await fetch('api.php', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ room: me.room, id: me.id, name: me.name, pose: myPose, spec: spectator ? 1 : undefined, state: isHost && online && !spectator ? state : undefined }) });
    const d = await res.json();
    const t1 = Date.now();
    if (!d.ok) { netMsg = d.error === 'full' ? 'La sala está llena.' : 'Error de la sala.'; throw new Error(d.error); }
    const off = d.now - (t0 + t1) / 2;
    clockOffset = gotOffset ? clockOffset * 0.85 + off * 0.15 : off; gotOffset = true;
    const wasHost = isHost, wasOnline = online;
    online = true; netMsg = ''; lastSyncOk = t1;
    roster = d.players || {}; hostId = d.host; isHost = !spectator && d.host === me.id;
    // el estado manda desde el servidor, salvo que yo sea el anfitrión y ya lo estuviera llevando
    if (!(isHost && wasHost && wasOnline)) {
      if (d.state) adoptState(d.state);
      if (isHost && spot) applySpot();
      else if (isHost) { /* sala nueva: mi estado local es el bueno */ }
    }
    const n = Object.keys(roster).length;
    if (n > prevRosterCount && prevRosterCount > 0) sfx.join();
    prevRosterCount = n;
  } catch (e) {
    if (Date.now() - lastSyncOk > 4000) {   // sin servidor: modo individual
      if (online) netMsg = 'Se perdió la conexión con la sala.';
      online = false; isHost = !spectator; hostId = me.id;
      roster = spectator ? {} : { [me.id]: { name: me.name, color: 0, pose: myPose } };
    }
  }
  syncing = false;
}
function adoptState(s) {
  if (!s || !Array.isArray(s.panels)) return;
  const area = s.W !== state.W || s.D !== state.D;
  state = s;
  if (area) applyArea();
}
setInterval(sync, 190);
addEventListener('pagehide', () => { try { navigator.sendBeacon('api.php', JSON.stringify({ room: me.room, id: me.id, leave: 1 })); } catch (e) {} });

/* ================= Anfitrión: reglas de la misión ================= */
function allPlayers() {
  const list = [];
  for (const [id, p] of Object.entries(roster)) list.push({ id, name: p.name, pose: id === me.id ? myPose : p.pose });
  if (!roster[me.id]) list.push({ id: me.id, name: me.name, pose: myPose });
  return list;
}
function hostStart() {
  if (!isHost || !calibrated) return;
  const base = 1 + Math.floor(Math.random() * 99999);
  const s = lobbyState(state.W, state.D);
  s.area = state.area; s.ref = state.ref;
  s.phase = PH.countdown; s.t0 = serverNow() + COUNTDOWN * 1000; s.base = base; s.seed = base;
  for (let w = 1; w <= WAVES; w++) s.planned += Math.min(4, w + 1) * 2;   // se planean 2 vueltas por oleada
  for (const p of allPlayers()) s.sc[p.id] = { n: p.name, s: 0, h: 0 };
  state = s;
}
/** Enciende un grupo de botones (amenazas) en el lado actual. */
function newBatch(w, tLeft = 99) {
  const s = state;
  const r = mulberry32(s.seed + 13 + (s.lap || 0) * 101), idx = [0, 1, 2, 3];
  for (let i = 3; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [idx[i], idx[j]] = [idx[j], idx[i]]; }
  s.panels.forEach((p) => { p.s = ST.idle; p.sec = 0; p.tl = 0; });
  for (let k = 0; k < Math.min(4, w + 1); k++) { s.panels[idx[k]].s = ST.threat; s.panels[idx[k]].tl = Math.min(42 - 2 * w, tLeft - 1); }
  s.flipAt = 0;
}
function startWave(w) {
  const s = state;
  s.seed = s.base + w * 7919;
  newBatch(w);
}
function endWave() { for (const p of state.panels) if (p.s === ST.threat) { p.s = ST.breached; state.integrity -= BREACH_COST; } }
const panelZ = (s) => (s.side ? s.D - 0.05 : 0.12);   // lado 0 = pared del fondo · lado 1 = zona de salida
function finish(ok) { state.phase = PH.result; state.success = ok; state.integrity = Math.max(0, state.integrity); state.progress = state.planned ? Math.min(1, state.secured / state.planned) : 0; }
function hostTick(dt) {
  const s = state, now = serverNow();
  if (s.phase === PH.countdown && now >= s.t0) { s.phase = PH.running; s.wave = 1; startWave(1); }
  if (s.phase !== PH.running) return;
  const clk = (now - s.t0) / 1000, w = 1 + Math.floor(clk / WAVE_LEN);
  if (w > WAVES) { endWave(); finish(s.integrity > 0); return; }
  if (w !== s.wave) { endWave(); s.wave = w; startWave(w); }
  const players = allPlayers();
  // tarjetas: se aseguran manteniendo un control cerca (dos jugadores = el doble de rápido)
  s.panels.forEach((p, i) => {
    if (p.s !== ST.threat) return;
    p.tl -= dt;
    const c = [s.W * PX[i], PY[i], panelZ(s)];
    const near = players.filter((pl) => pl.pose && pl.pose.c && (Math.hypot(pl.pose.l[0] - c[0], pl.pose.l[1] - c[1], pl.pose.l[2] - c[2]) < 0.6 || Math.hypot(pl.pose.r[0] - c[0], pl.pose.r[1] - c[1], pl.pose.r[2] - c[2]) < 0.6));
    p.sec += Math.min(near.length, 2) * dt / 1.1;
    if (p.sec >= 1) {
      p.s = ST.secured; p.sec = 1; s.secured++;
      near.forEach((pl) => { (s.sc[pl.id] ||= { n: pl.name, s: 0, h: 0 }).s++; });
    } else if (p.tl <= 0) { p.s = ST.breached; s.integrity -= BREACH_COST; }
  });
  // VUELTA: al terminar todos los botones de un lado, los siguientes aparecen del OTRO lado y hay que volver a cruzar los láseres
  const tLeft = WAVE_LEN - (clk - (w - 1) * WAVE_LEN);
  if (!s.panels.some((p) => p.s === ST.threat) && tLeft > 8) {
    if (!s.flipAt) s.flipAt = now + 1500;                       // 1.5 s para ver el resultado antes del cambio
    else if (now >= s.flipAt) { s.side = s.side ? 0 : 1; s.lap = (s.lap || 0) + 1; newBatch(w, tLeft); }
  }
  // impactos de láser
  for (const pl of players) {
    hitCool[pl.id] = (hitCool[pl.id] || 0) - dt;
    if (hitCool[pl.id] > 0) continue;
    if (touching(pl.pose)) { hitCool[pl.id] = 1.6; (s.sc[pl.id] ||= { n: pl.name, s: 0, h: 0 }).h++; s.integrity -= HIT_COST; }
  }
  s.progress = s.planned ? Math.min(1, s.secured / s.planned) : 0;
  if (s.integrity <= 0) { s.integrity = 0; endWave(); finish(false); }
}

/* ================= Sonidos por cambios de estado ================= */
let lPhase = 0, lWave = 0, lCount = 99, lLap = 0, lLife = 100;
const lStatus = [0, 0, 0, 0];
function detectEvents(clk) {
  const s = state;
  if (s.phase !== lPhase) {
    if (s.phase === PH.running) sfx.go();
    if (s.phase === PH.countdown) speak('preparate', true);
    if (s.phase === PH.result) { (s.success ? sfx.win : sfx.lose)(); speak(s.success ? 'ganar' : 'perder', true); }
    lPhase = s.phase; lCount = 99; menuP.key = ''; menuP.mesh.userData.fresh = true;
  }
  if (s.phase === PH.countdown) { const c = Math.ceil(-clk); if (c !== lCount && c >= 1 && c <= 5) { sfx.beep(); lCount = c; } }
  if (s.wave !== lWave) { if (s.wave > 0 && s.phase === PH.running) { sfx.siren(); if (s.wave > 1) speak('oleada'); } lWave = s.wave; }
  if ((s.lap || 0) !== lLap) { if (s.phase === PH.running && (s.lap || 0) > lLap) { sfx.go(); controllers.forEach((c) => buzz(c, 0.6, 120)); } lLap = s.lap || 0; }
  if (s.phase === PH.running && s.integrity <= 25 && lLife > 25) { sfx.siren(); speak('alerta', true); }   // aviso: queda poca vida
  lLife = s.integrity;
  s.panels.forEach((p, i) => {
    if (p.s !== lStatus[i]) { if (p.s === ST.secured) { sfx.secure(); speak('asegurada'); } else if (p.s === ST.breached) { sfx.breach(); speak('brecha'); } lStatus[i] = p.s; }
  });
}

/* ================= Sesión ================= */
function readInputs() {
  me.name = ($('inName').value || 'Jugador').trim().slice(0, 14) || 'Jugador';
  me.room = ($('inRoom').value || 'AWS').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10) || 'AWS';
  store.set('lm_name', me.name); store.set('lm_room', me.room);
}
function enterCommon() {
  readInputs(); audio();
  $('menu').hidden = true;
  prevRosterCount = 0; lastSyncOk = Date.now(); gotOffset = false; online = false; isHost = true;
  state = lobbyState(state.W, state.D);
  roster = { [me.id]: { name: me.name, color: 0, pose: myPose } };
  menuP.mesh.userData.fresh = true; menuP.key = '';
}
function startSpectator() {
  startScreen();
  spectator = true; isHost = false; roster = {};
  $('help').style.display = 'none'; $('spec').style.display = 'block';
}
const _sc = new THREE.Vector3(), _st = new THREE.Vector3();
/** Cámara del espectador: vista elevada desde atrás de la zona de salida, girando suavemente. */
function spectatorCamera(now) {
  shared.updateMatrixWorld(true);
  const sway = Math.sin(now / 7000) * 1.4;
  shared.localToWorld(_sc.set(state.W / 2 + sway, 2.7, state.D + 2.4));
  shared.localToWorld(_st.set(state.W / 2, 1.0, state.D * 0.35));
  camera.position.copy(_sc); camera.lookAt(_st);
}
let specNext = 0;
function updateSpectatorPanel(now, clk) {
  if (now < specNext) return;
  specNext = now + 400;
  const s = state, ps = Object.entries(roster);
  const head = s.phase === PH.running ? `Oleada ${s.wave}/${WAVES} · ${Math.ceil(Math.max(0, WAVE_LEN - (clk - (s.wave - 1) * WAVE_LEN)))} s`
    : s.phase === PH.countdown ? 'Comienza en ' + Math.ceil(Math.max(0, -clk)) : s.phase === PH.result ? (s.success ? 'MISIÓN CUMPLIDA' : 'MISIÓN FALLIDA') : 'En espera';
  const rows = ps.map(([id, p]) => { const sc = s.sc[id] || { s: 0, h: 0 }; return `<div class="r"><b>${p.name.replace(/[<>&]/g, '')}</b><span>${score(sc)} pts · ${sc.s} asegurados · ${sc.h} impactos</span></div>`; }).join('');
  $('spec').innerHTML = `<div class="t">Sala ${me.room} · ${head}</div><div class="t2">Integridad ${Math.round(s.integrity)}% · Progreso ${Math.round(s.progress * 100)}%</div>${rows || '<div class="r"><span>' + (online ? 'Esperando jugadores…' : 'Sin conexión con la sala') + '</span></div>'}`;
}
function startScreen() {
  enterCommon();
  spectator = false;
  mode = 'screen'; speak('bienvenida', true);
  scene.background = SCREEN_BG; roomG.visible = true;
  // área fija frente a ti: no hace falta calibrar
  resetFrame();
  shared.position.set(-state.W / 2, 0, -state.D); shared.quaternion.identity(); writeArea();
  calibrated = true; calStep = -1;
  pos.set(0, 0, -0.55); yaw = 0; pitch = 0; eye = 1.6;
  hudP.mesh.position.set(-0.62, 0.3, -0.6);   // esquina superior izquierda de la pantalla
  $('btnExit').style.display = 'block'; $('help').style.display = 'block';
  applyArea(); onResize();
}
async function startXR(type) {
  enterCommon();
  spectator = false;
  let session;
  try { session = await navigator.xr.requestSession(type, { optionalFeatures: ['local-floor', 'hand-tracking', 'plane-detection', 'anchors'] }); }
  catch (e) { $('menu').hidden = false; $('arStatus').textContent = 'No se pudo iniciar: ' + e.message; return; }
  let ref = 'local-floor';
  try { await session.requestReferenceSpace('local-floor'); } catch (e) { ref = 'local'; }
  floorY = ref === 'local' ? -1.6 : 0;
  renderer.xr.setReferenceSpaceType(ref);
  // Meta Quest: nitidez completa al centro y menos carga en los bordes; 90 Hz si el visor lo permite
  try { renderer.xr.setFoveation(1); } catch (e) {}
  await renderer.xr.setSession(session);
  try { if (session.updateTargetFrameRate && session.supportedFrameRates && [...session.supportedFrameRates].includes(90)) session.updateTargetFrameRate(90); } catch (e) {}
  mode = 'xr'; xrType = type; speak('bienvenida', true);
  hudP.mesh.position.set(-0.15, 0.11, -0.6);
  const mixed = type === 'immersive-ar';
  scene.background = mixed ? null : SCREEN_BG;      // realidad mixta: se ve tu cuarto real alrededor
  roomG.visible = !mixed;
  calibrated = false; calStep = -1; placing = false; resetFrame();
  // posición guardada de esta sala: el área aparece sola donde se marcó; si no hay, el administrador la coloca
  if (mixed && !(await restoreSpot(session))) startPlacing();
  if (!mixed) {   // VR: área frente a ti, sin calibrar
    shared.position.set(-state.W / 2, floorY, -state.D + 0.6); shared.quaternion.identity(); writeArea(); calibrated = true;
  }
  applyArea();
  session.addEventListener('end', () => { leave(); });
}
function leave() {
  try { navigator.sendBeacon('api.php', JSON.stringify({ room: me.room, id: me.id, leave: 1 })); } catch (e) {}
  mode = 'menu'; xrType = null; online = false; placing = false; spectator = false; $('spec').style.display = 'none';
  menuP.mesh.visible = false; cursor.visible = false;
  $('menu').hidden = false; $('btnExit').style.display = 'none'; $('help').style.display = 'none';
  scene.background = SCREEN_BG;
}
async function initMenu() {
  const qsRoom = (new URLSearchParams(location.search).get('sala') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10);   // enlace o QR con la sala ya puesta
  $('inName').value = store.get('lm_name', ''); $('inRoom').value = qsRoom || store.get('lm_room', '');
  const st = $('arStatus'), bAR = $('btnAR'), bVR = $('btnVR');
  bAR.onclick = () => startXR('immersive-ar'); bVR.onclick = () => startXR('immersive-vr');
  $('btnScreen').onclick = startScreen;
  $('btnSpec').onclick = startSpectator;
  $('btnExit').onclick = () => { const s = renderer.xr.getSession(); if (s) s.end(); else leave(); };
  if (!window.isSecureContext) { bAR.disabled = true; st.textContent = 'La realidad mixta necesita abrir la página con https://'; return; }
  if (!navigator.xr) { bAR.disabled = true; st.textContent = 'Este navegador no tiene WebXR. Ábrelo en el navegador de tus lentes Meta Quest. Puedes probar en pantalla.'; return; }
  let ar = false, vr = false;
  try { ar = await navigator.xr.isSessionSupported('immersive-ar'); } catch (e) {}
  try { vr = await navigator.xr.isSessionSupported('immersive-vr'); } catch (e) {}
  bAR.disabled = !ar; bVR.hidden = ar || !vr;
  st.textContent = ar ? 'Realidad mixta lista ✓' : vr ? 'Este visor no tiene realidad mixta; puedes entrar en VR.' : 'Este dispositivo no tiene visor. Puedes probar en pantalla.';
}
function onResize() {
  if (renderer.xr.isPresenting) return;
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
}
addEventListener('resize', onResize);

/* ================= Bucle principal ================= */
function safe(name, fn) { try { fn(); } catch (e) { console.error('[Laser] ' + name, e); } }
let last = performance.now(), lastSeg = -1;
renderer.setAnimationLoop((_t, frame) => {
  xrFrame = frame || null;
  const now = performance.now(), dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  if (mode === 'screen' && !spectator) safe('mover', () => screenMove(dt));
  if (mode === 'menu') {   // fondo del menú: vista lenta de la sala
    camera.position.set(Math.sin(now / 6000) * 0.6, 1.6, 0.4); camera.rotation.set(0, Math.sin(now / 6000) * 0.15, 0);
  }
  safe('pose', updatePose);
  if (mode !== 'menu' && isHost) safe('anfitrion', () => hostTick(dt));
  const s = state, clk = clock(), running = s.phase === PH.running, playing = running || s.phase === PH.countdown;

  if (placing && !isHost && !(mode === 'xr' && xrType === 'immersive-ar')) { placing = false; calibrated = false; menuP.key = ''; bannerP.key = ''; }   // en VR solo el administrador coloca
  safe('ancla', () => trackAnchor(frame));
  if (placing) safe('colocar', () => updatePlacing(dt));
  if (mode !== 'menu') safe('area', () => followHostArea(dt));
  if (mode === 'xr') safe('piso', () => keepOnFloor(frame, dt));
  shared.visible = (calibrated || placing || mode === 'menu') && !(anchorWait && !placing);
  safe('laseres', () => {
    evalBeams(running ? clk : 0, running ? s.wave : 0, s.seed, s.W, s.D);
    drawBeams(running);
    if (running && beamSeg !== lastSeg) { lastSeg = beamSeg; sfx.click(); }   // aviso sonoro: los láseres cambiaron
    // efecto local inmediato al tocar un láser
    localHitCool -= dt;
    if (running && !spectator && localHitCool <= 0 && touching(myPose)) {
      localHitCool = 1.6; flash = 1; sfx.alarm(); controllers.forEach((c) => buzz(c, 1, 250));
    }
  });
  flash = Math.max(0, flash - dt * 2.2);
  flashMesh.material.opacity = flash * 0.45;

  safe('tarjetas', () => {
    for (let i = 0; i < 4; i++) {
      drawPanel(i);
      const pm = panelsP[i].mesh;
      pm.scale.setScalar(s.panels[i].s === ST.threat ? 1 + 0.03 * Math.sin(now / 130) : 1);
      pm.position.set(s.W * PX[i], PY[i], panelZ(s)); pm.rotation.y = s.side ? Math.PI : 0;   // del otro lado miran hacia el campo
    }
    drawBanner(clk);
    syncAvatars();
  });
  safe('eventos', () => detectEvents(clk));

  hudP.mesh.visible = playing && mode !== 'menu' && !spectator;
  if (spectator) { safe('espectador', () => { spectatorCamera(now); updateSpectatorPanel(now, clk); }); }
  if (hudP.mesh.visible) safe('hud', () => drawHud(clk));

  const showMenu = mode !== 'menu' && !placing && !spectator && (calStep >= 0 || refStep >= 0 || wallAlign || s.phase === PH.lobby || s.phase === PH.result);
  menuP.mesh.visible = showMenu;
  cursor.visible = false;
  if (!showMenu) [...calMarks, ...calLines].forEach((m) => { m.visible = false; });
  if (showMenu) safe('menu', () => {
    drawMenu(); followMenu(dt); updateCalMarks();
    if (mode === 'xr' && calStep < 0 && refStep < 0 && !wallAlign) for (const c of controllers) {
      c.getWorldPosition(_o); _d.set(0, 0, -1).transformDirection(c.matrixWorld);
      const h = menuHit(_o, _d);
      if (h) { cursor.visible = true; cursor.position.copy(h.point); }
    }
  });
  controllers.forEach((c) => { c.userData.line.visible = showMenu && calStep < 0 && refStep < 0 && !wallAlign && mode === 'xr'; });
  renderer.render(scene, camera);
});

// vista inicial (fondo del menú)
scene.background = SCREEN_BG;
shared.position.set(-state.W / 2, 0, -state.D);
applyArea();
initMenu();

// para pruebas desde la consola
window.__laser = { get state() { return state; }, get roster() { return roster; }, get isHost() { return isHost; }, get online() { return online; },
  get pose() { return myPose; }, pos, hostStart, startPlacing, confirmPlacing, shared, roomF, get placing() { return placing; }, get calibrated() { return calibrated; }, beams, me, get mode() { return mode; }, set yawPitch(v) { yaw = v[0]; pitch = v[1]; } };
