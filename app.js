/* ============================================================
   Atlante della docenza — app
   three.js scenes + information design
   ============================================================ */
import * as THREE from 'three';
import { OrbitControls } from './vendor/OrbitControls.js';

/* ---------------- data ---------------- */
let DATA = window.__DATA__;
if (!DATA) {
  try { DATA = await fetch('./data.json').then(r => r.json()); }
  catch (e) {
    document.getElementById('loading').innerHTML =
      'Impossibile caricare i dati. Avvia un server locale: <code>python -m http.server</code>';
    throw e;
  }
}

const $ = (sel, el = document) => el.querySelector(sel);
const $$ = (sel, el = document) => Array.from(el.querySelectorAll(sel));
const it = new Intl.NumberFormat('it-IT');
const nf1 = new Intl.NumberFormat('it-IT', { maximumFractionDigits: 1 });
const fmtPct = (v, d = 0) => v == null ? '—' : `${d ? nf1.format(v) : Math.round(v)}%`;

const SEV = [
  { key: 'good', label: 'contenuto', color: '#48d5a4' },
  { key: 'warn', label: 'moderato', color: '#efc95a' },
  { key: 'bad', label: 'alto', color: '#f68e4c' },
  { key: 'crit', label: 'critico', color: '#ff5f5f' },
];
const sevOf = n => SEV[Math.max(0, Math.min(3, n))];
const band = (v, t) => v == null ? null : (v < t[0] ? 0 : v < t[1] ? 1 : v < t[2] ? 2 : 3);

const ROLE_META = {
  ordinario: { label: 'Ordinari', short: 'ORD', color: '#a79bff' },
  associato: { label: 'Associati', short: 'ASS', color: '#8f8bf7' },
  ricercatore_ti: { label: 'Ricercatori TI', short: 'RIC', color: '#6f8df7' },
  rtt: { label: 'Tenure track', short: 'RTT', color: '#5aa9e6' },
  rtd_a: { label: 'RTD-A', short: 'RTD-A', color: '#4fb3c9' },
  rtd_b: { label: 'RTD-B', short: 'RTD-B', color: '#48c6b0' },
  rtd: { label: 'RTD', short: 'RTD', color: '#48c6b0' },
  contratto: { label: 'A contratto', short: 'CON', color: '#f0b45f' },
  onorario: { label: 'Alma Mater / emeriti', short: 'ONO', color: '#c9a227' },
  altro_ateneo: { label: 'Altro ateneo', short: 'ALT', color: '#9aa3b2' },
  other: { label: 'Altro', short: 'ALT', color: '#9aa3b2' },
  unknown: { label: 'Non indicato', short: '?', color: '#6b7280' },
};

function roleLabel(r) { return (ROLE_META[r] || ROLE_META.unknown).label; }
function roleColor(r) { return (ROLE_META[r] || ROLE_META.unknown).color; }

function statusOf(t) {
  const l = t.laureaSame, p = t.phdSame;
  if (l === 1 && p === 1) return 'both';
  if (l === 1 || p === 1) return 'one';
  if (l === 0 || p === 0) return 'none';
  return 'unknown';
}
const STATUS = {
  both: { label: 'Laurea e PhD a Bologna', color: '#ff5f5f', short: 'entrambi' },
  one: { label: 'Laurea o PhD a Bologna', color: '#f0b45f', short: 'uno dei due' },
  none: { label: 'Formazione altrove', color: '#48d5a4', short: 'altrove' },
  unknown: { label: 'Formazione non verificabile', color: '#5d6675', short: 'non noto' },
};

/* ---------------- derived metrics ---------------- */
function enrich(course) {
  const m = course.metrics;
  const coverage = m.n_docenti ? (100 * m.any_known) / m.n_docenti : 0;
  const sev = {
    inbreeding: band(m.inbreeding_any, [25, 40, 55]),
    laurea: band(m.inbreeding_laurea, [25, 40, 55]),
    phd: band(m.inbreeding_phd, [25, 40, 55]),
    contract: band(m.contract_share, [15, 30, 45]),
    ratio: m.contract_assoc_ratio == null ? null : band(m.contract_assoc_ratio, [0.5, 1, 2]),
    fragility: band(m.fragility_index, [25, 40, 55]),
  };
  const confidence = coverage >= 45 ? 'alta' : coverage >= 30 ? 'media' : 'bassa';
  const nStruct = m.n_ordinari + m.n_associati + m.n_ricercatori_ti;
  return { ...course, coverage, sev, confidence, nStruct };
}

const ALL_COURSES = DATA.universities.flatMap((u, ui) =>
  u.courses.map(c => ({ ...enrich(c), uniIndex: ui, uniName: u.name })));

/* statistiche sui docenti unici (un docente può insegnare in più corsi) */
const UNIQUE = new Map();
ALL_COURSES.forEach(c => c.teachers.forEach(t => {
  if (!UNIQUE.has(t.slug)) UNIQUE.set(t.slug, t);
}));
const UNIQUE_TEACHERS = [...UNIQUE.values()];
const TOTAL_TEACHERS = UNIQUE_TEACHERS.length;
const TOT_DOC = UNIQUE_TEACHERS.length;
const TOT_KNOWN = UNIQUE_TEACHERS.filter(t => t.laureaSame !== null || t.phdSame !== null).length;
const TOT_SAME = UNIQUE_TEACHERS.filter(t => t.laureaSame === 1 || t.phdSame === 1).length;
const AVG_INBREEDING = TOT_KNOWN ? (100 * TOT_SAME) / TOT_KNOWN : 0;
const TOT_CONTR = UNIQUE_TEACHERS.filter(t => t.role === 'contratto').length;

function verdictFor(c) {
  if (c.coverage < 25) {
    return { key: 'neutral', text: 'Dato non conclusivo', note: `Copertura della formazione troppo bassa (${fmtPct(c.coverage)}): servono più curricula per un giudizio affidabile.` };
  }
  if (c.metrics.n_docenti < 15) {
    return { key: 'neutral', text: 'Campione ridotto', note: 'Il numero di docenti è troppo piccolo per trarre conclusioni stabili.' };
  }
  const s = c.sev.fragility;
  return {
    key: sevOf(s).key,
    text: ['Situazione sotto controllo', 'Da monitorare', 'Situazione critica', 'Situazione molto critica'][s],
    note: [
      'Gli indicatori restano sotto le soglie di attenzione.',
      'Uno o più indicatori superano la soglia di attenzione: va seguito nel tempo.',
      'Inbreeding e/o precariato sono elevati: il corso dipende in modo strutturale dal proprio bacino interno.',
      'Inbreeding molto alto e forte ricorso a contratti: il ricambio scientifico è quasi assente.',
    ][s],
  };
}

const sevClass = k => (k === 'neutral' ? 'neutral' : k);
const pctWidth = v => `${Math.max(2, Math.min(100, v || 0))}%`;

/* ---------------- tooltip ---------------- */
const TIP = $('#tooltip');
function tipShow(html, x, y) {
  TIP.innerHTML = html;
  TIP.classList.add('show');
  TIP.setAttribute('aria-hidden', 'false');
  const pad = 14;
  const r = TIP.getBoundingClientRect();
  let left = x + pad, top = y + pad;
  if (left + r.width > innerWidth - 8) left = x - r.width - pad;
  if (top + r.height > innerHeight - 8) top = y - r.height - pad;
  TIP.style.left = `${Math.max(8, left)}px`;
  TIP.style.top = `${Math.max(8, top)}px`;
}
function tipHide() {
  TIP.classList.remove('show');
  TIP.setAttribute('aria-hidden', 'true');
}

/* ============================================================
   3D infra
   ============================================================ */
const disposables = [];

function makeLabel(text, opts = {}) {
  const { color = '#8b93a2', size = 0.32, weight = 500, bg = null, pad = 14 } = opts;
  const dpr = 2;
  const font = `${weight} ${44 * dpr}px ui-sans-serif, system-ui, sans-serif`;
  const cv = document.createElement('canvas');
  const ctx = cv.getContext('2d');
  ctx.font = font;
  const w = Math.ceil(ctx.measureText(text).width) + pad * 2 * dpr;
  cv.width = w; cv.height = 68 * dpr;
  const c = cv.getContext('2d');
  if (bg) { c.fillStyle = bg; c.fillRect(0, 0, cv.width, cv.height); }
  c.font = font;
  c.fillStyle = color;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(text, cv.width / 2, cv.height / 2);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false });
  const sp = new THREE.Sprite(mat);
  const h = size;
  sp.scale.set((cv.width / cv.height) * h, h, 1);
  disposables.push(tex, mat);
  return sp;
}

function baseScene(container, opts = {}) {
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x0a0c10, 0.022);

  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 200);
  camera.position.set(opts.camX || 9, opts.camY || 8, opts.camZ || 12);

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  container.appendChild(renderer.domElement);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.06;
  controls.enablePan = false;
  controls.minDistance = opts.minD || 6;
  controls.maxDistance = opts.maxD || 34;
  controls.minPolarAngle = 0.18;
  controls.maxPolarAngle = Math.PI * 0.49;
  controls.autoRotate = !!opts.autoRotate;
  controls.autoRotateSpeed = opts.autoRotateSpeed || 0.35;
  controls.target.set(0, opts.targetY || 1.2, 0);

  const hemi = new THREE.HemisphereLight(0xbfd4ff, 0x080a0e, 1.15);
  scene.add(hemi);
  const dir = new THREE.DirectionalLight(0xffe9cf, 2.0);
  dir.position.set(6, 12, 8);
  scene.add(dir);
  const rim = new THREE.PointLight(0xf0b45f, 40, 40, 2);
  rim.position.set(-8, 4, -6);
  scene.add(rim);

  function resize() {
    const w = container.clientWidth, h = container.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.fov = w / h < 0.95 ? 60 : 42;
    camera.updateProjectionMatrix();
  }
  const ro = new ResizeObserver(resize);
  ro.observe(container);
  resize();

  const raycaster = new THREE.Raycaster();
  raycaster.params.Points.threshold = 0.4;
  const pointer = new THREE.Vector2(-10, -10);
  let hoverCb = null, clickCb = null, moveCb = null;

  const dom = renderer.domElement;
  function onPointerMove(e) {
    const r = dom.getBoundingClientRect();
    pointer.x = ((e.clientX - r.left) / r.width) * 2 - 1;
    pointer.y = -((e.clientY - r.top) / r.height) * 2 + 1;
    moveCb && moveCb(e);
  }
  function onPointerLeave() { hoverCb && hoverCb(null); tipHide(); pointer.set(-10, -10); }
  function onClick() { clickCb && clickCb(); }
  dom.addEventListener('pointermove', onPointerMove);
  dom.addEventListener('pointerleave', onPointerLeave);
  dom.addEventListener('click', onClick);

  let raf = 0, alive = true;
  const clock = new THREE.Clock();
  const updaters = [];

  function loop() {
    if (!alive) return;
    raf = requestAnimationFrame(loop);
    const dt = Math.min(clock.getDelta(), 0.05);
    updaters.forEach(u => u(dt));
    controls.update();
    if (hoverCb) {
      raycaster.setFromCamera(pointer, camera);
      hoverCb(raycaster);
    }
    renderer.render(scene, camera);
  }
  loop();

  return {
    scene, camera, renderer, controls, raycaster, updaters,
    setHover(fn) { hoverCb = fn; },
    setClick(fn) { clickCb = fn; },
    onMove(fn) { moveCb = fn; },
    dispose() {
      alive = false;
      cancelAnimationFrame(raf);
      ro.disconnect();
      dom.removeEventListener('pointermove', onPointerMove);
      dom.removeEventListener('pointerleave', onPointerLeave);
      dom.removeEventListener('click', onClick);
      controls.dispose();
      scene.traverse(o => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) {
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          mats.forEach(m => { if (m.map) m.map.dispose(); m.dispose(); });
        }
      });
      renderer.dispose();
      dom.remove();
      tipHide();
    }
  };
}

function addFloorGrid(scene, w = 16, h = 10, div = 16) {
  const grid = new THREE.GridHelper(Math.max(w, h), div, 0x2a3342, 0x1b2230);
  grid.material.opacity = 0.55;
  grid.material.transparent = true;
  grid.scale.set(w / Math.max(w, h), 1, h / Math.max(w, h));
  scene.add(grid);
  return grid;
}

/* ---------------- scene: scatter rischio ---------------- */
function mountScatter(el, courses) {
  const v = baseScene(el, { camX: 0, camY: 9, camZ: 14, targetY: 2.9, minD: 9, maxD: 30, autoRotate: true, autoRotateSpeed: 0.22 });
  const { scene, camera, controls, raycaster } = v;
  camera.position.set(7.6, 8.0, 13.2);
  controls.target.set(-1.1, 2.9, 0);

  const X = val => (Math.min(val, 65) / 65 - 0.5) * 12;
  const Y = val => 0.22 + (val / 100) * 5.9;
  const Z = val => (Math.min(val, 140) / 140 - 0.5) * 8;

  const grid = new THREE.GridHelper(14, 14, 0x28313f, 0x171e28);
  grid.material.transparent = true; grid.material.opacity = 0.45;
  scene.add(grid);

  const th = new THREE.Mesh(
    new THREE.PlaneGeometry(12, 8),
    new THREE.MeshBasicMaterial({ color: 0xf0b45f, transparent: true, opacity: 0.03, side: THREE.DoubleSide, depthWrite: false })
  );
  th.rotation.x = -Math.PI / 2; th.position.y = Y(40);
  scene.add(th);
  const thLine = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-6, Y(40), 4.2), new THREE.Vector3(6, Y(40), 4.2)]),
    new THREE.LineDashedMaterial({ color: 0xf0b45f, transparent: true, opacity: 0.35, dashSize: 0.22, gapSize: 0.16 })
  );
  thLine.computeLineDistances();
  scene.add(thLine);

  // cornice degli assi
  const frameMat = new THREE.LineBasicMaterial({ color: 0x394454, transparent: true, opacity: 0.85 });
  const AX = -6.1, AZ = 4.15, TOP = 6.25;
  const mk = pts => new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), frameMat);
  scene.add(mk([new THREE.Vector3(AX, 0.01, AZ), new THREE.Vector3(6.1, 0.01, AZ)]));
  scene.add(mk([new THREE.Vector3(AX, 0.01, AZ), new THREE.Vector3(AX, TOP, AZ)]));
  scene.add(mk([new THREE.Vector3(AX, 0.01, AZ), new THREE.Vector3(AX, 0.01, -4.2)]));

  const focusLabel = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false }));
  focusLabel.visible = false;
  scene.add(focusLabel);

  const meshes = [];
  courses.forEach(c => {
    const m = c.metrics;
    const x = X(m.contract_share), y = Y(m.inbreeding_any), z = Z(m.n_docenti);
    const r = 0.14 + Math.sqrt(m.n_docenti) * 0.03;
    const color = sevOf(c.sev.fragility).color;
    const geo = new THREE.SphereGeometry(r, 24, 18);
    const mat = new THREE.MeshStandardMaterial({
      color, emissive: new THREE.Color(color), emissiveIntensity: 0.42,
      roughness: 0.32, metalness: 0.1
    });
    const s = new THREE.Mesh(geo, mat);
    s.position.set(x, y, z);
    s.userData = { course: c, baseY: y };
    scene.add(s);
    meshes.push(s);

    const lg = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(x, 0.02, z), new THREE.Vector3(x, y, z)]);
    const lm = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.3 });
    scene.add(new THREE.Line(lg, lm));
    disposables.push(lg, lm);

    const sh = new THREE.Mesh(
      new THREE.CircleGeometry(r * 1.3, 24),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.13, depthWrite: false })
    );
    sh.rotation.x = -Math.PI / 2;
    sh.position.set(x, 0.02, z);
    scene.add(sh);

    s.userData.r = r;
  });

  // etichette degli assi
  const axLabel = (text, x, y, z, color = '#77839a', size = 0.3) => {
    const l = makeLabel(text, { color, size });
    l.position.set(x, y, z);
    scene.add(l);
  };
  axLabel('INBREEDING %', -6.1, TOP + 0.45, 4.15, '#9aa6b8', 0.3);
  axLabel('CONTRATTI %', 0.2, 0.22, 4.95, '#9aa6b8', 0.3);
  axLabel('N. DOCENTI', -6.35, 0.22, -4.9, '#77839a', 0.26);
  [0, 25, 50, 75, 100].forEach(t => {
    axLabel(String(t), -6.62, Y(t), 4.15, '#6b7687', 0.3);
  });
  [0, 30, 60].forEach(t => {
    axLabel(String(t), (t / 65 - 0.5) * 12, 0.16, 4.6, '#6b7687', 0.3);
  });

  v.setHover(rc => {
    rc.setFromCamera(pointerOf(v), camera);
    const hit = rc.intersectObjects(meshes, false)[0];
    meshes.forEach(s => { s.material.emissiveIntensity = 0.42; });
    focusLabel.visible = false;
    if (!hit) { tipHide(); el.style.cursor = 'grab'; return; }
    hit.object.material.emissiveIntensity = 1.1;
    el.style.cursor = 'pointer';
    const c = hit.object.userData.course;
    focusLabel.visible = true;
    focusLabel.position.set(hit.object.position.x, hit.object.position.y + hit.object.userData.r + 0.34, hit.object.position.z);
    focusLabel.material.map.dispose();
    focusLabel.material.dispose();
    const nl = makeLabel(shortName(c.name, c.level), { color: '#ffffff', size: 0.42 });
    focusLabel.material = nl.material;
    focusLabel.scale.copy(nl.scale);
    tipShow(`<div class="tt-title">${c.name}</div>
      <div class="tt-row"><span>inbreeding</span><b>${fmtPct(c.metrics.inbreeding_any)}</b></div>
      <div class="tt-row"><span>contratti</span><b>${fmtPct(c.metrics.contract_share)}</b></div>
      <div class="tt-row"><span>docenti</span><b>${c.metrics.n_docenti}</b></div>
      <div class="tt-note">${c.level === 'magistrale' ? 'magistrale' : 'triennale'} · ${c.campus || ''} · clic per aprire</div>`, v._mx, v._my);
  });

  v.onMove(e => { v._mx = e.clientX; v._my = e.clientY; });
  v.setClick(() => {
    const rc = raycaster;
    rc.setFromCamera(pointerOf(v), camera);
    const hit = rc.intersectObjects(meshes, false)[0];
    if (hit) location.hash = `#/corso/${hit.object.userData.course.id}`;
  });

  v.updaters.push(() => {
    const t = performance.now() / 1400;
    meshes.forEach(s => { s.position.y = s.userData.baseY + Math.sin(t + s.userData.baseY) * 0.03; });
  });

  return v;
}

/* pointer condiviso: OrbitControls usa il DOM, noi riusiamo le coordinate */
const _pointer = new THREE.Vector2(-10, -10);
function pointerOf(v) {
  const dom = v.renderer.domElement;
  const r = dom.getBoundingClientRect();
  const x = (v._mx == null ? -100 : v._mx), y = (v._my == null ? -100 : v._my);
  _pointer.x = ((x - r.left) / r.width) * 2 - 1;
  _pointer.y = -((y - r.top) / r.height) * 2 + 1;
  return _pointer;
}

/* ---------------- scene: skyline corsi ---------------- */
function mountSkyline(el, courses, metric = 'fragility') {
  const v = baseScene(el, { camX: 10, camY: 8.8, camZ: 14, targetY: 2.3, minD: 9, maxD: 45 });
  const { scene, camera, controls } = v;
  const n = courses.length;
  const big = n > 22;
  camera.position.set(big ? 13 : 10.2, big ? 15 : 8.8, big ? 21 : 14);
  controls.target.set(0, big ? 1.2 : 2.1, 0);

  scene.fog = new THREE.FogExp2(0x0a0c10, 0.018);
  const cols = big ? Math.min(6, Math.ceil(Math.sqrt(n * 1.25))) : Math.min(5, Math.max(3, Math.ceil(Math.sqrt(n))));
  const rows = Math.ceil(n / cols);
  const sx = big ? 3.1 : 2.55, sz = big ? 3.1 : 2.75;
  const offX = ((cols - 1) * sx) / 2, offZ = ((rows - 1) * sz) / 2;

  addFloorGrid(scene, cols * sx + 2, rows * sz + 2, Math.max(cols, rows) * 2);

  const bars = [];
  const H = big ? 4.4 : 5.4;
  const VAL = {
    fragility: c => c.metrics.fragility_index,
    inbreeding: c => c.metrics.inbreeding_any,
    contract: c => c.metrics.contract_share,
  };
  const niceMax = (vals, floor) => {
    const mx = Math.max(...vals, floor);
    return Math.ceil(mx / 10) * 10;
  };
  let scaleMax = niceMax(courses.map(VAL[metric]), metric === 'contract' ? 30 : 50);
  let scaleLab = makeLabel(`0–${scaleMax}`, { color: '#5a6474', size: 0.24 });
  scaleLab.position.set(-offX - 1.25, 0.55, -offZ - 0.4);
  scene.add(scaleLab);
  const setScaleLabel = max => {
    const pos = scaleLab.position.clone();
    scene.remove(scaleLab);
    scaleLab.material.map.dispose();
    scaleLab.material.dispose();
    scaleLab = makeLabel(`0–${max}`, { color: '#5a6474', size: 0.24 });
    scaleLab.position.copy(pos);
    scene.add(scaleLab);
  };

  courses.forEach((c, i) => {
    const col = i % cols, row = Math.floor(i / cols);
    const x = col * sx - offX, z = row * sz - offZ;
    const val = VAL[metric](c) || 0;
    const h = Math.max(0.12, (val / scaleMax) * H);
    const color = sevOf((metric === 'fragility' ? c.sev.fragility : metric === 'inbreeding' ? c.sev.inbreeding : c.sev.contract)).color;

    const geo = new THREE.BoxGeometry(big ? 0.85 : 1.05, 1, big ? 0.85 : 1.05);
    geo.translate(0, 0.5, 0);
    const mat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(color), emissive: new THREE.Color(color), emissiveIntensity: 0.10,
      roughness: 0.42, metalness: 0.28, transparent: true, opacity: 0.92
    });
    const bar = new THREE.Mesh(geo, mat);
    bar.position.set(x, 0, z);
    bar.scale.y = 0.05;
    bar.userData = { course: c, target: h, val, metric };
    scene.add(bar);
    bars.push(bar);

    // tappeto luminoso
    const plate = new THREE.Mesh(
      new THREE.PlaneGeometry(1.35, 1.35),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.10, side: THREE.DoubleSide, depthWrite: false })
    );
    plate.rotation.x = -Math.PI / 2;
    plate.position.set(x, 0.02, z);
    scene.add(plate);

    const num = makeLabel(String(i + 1).padStart(2, '0'), { color: '#dfe5ee', size: big ? 0.5 : 0.34 });
    num.position.set(x, h + 0.32, z);
    scene.add(num);
    bar.userData.num = num;
  });


  v.setHover(rc => {
    rc.setFromCamera(pointerOf(v), camera);
    const hit = rc.intersectObjects(bars, false)[0];
    bars.forEach(b => { b.material.emissiveIntensity = 0.10; });
    if (!hit) { tipHide(); el.style.cursor = 'grab'; return; }
    hit.object.material.emissiveIntensity = 0.45;
    el.style.cursor = 'pointer';
    const c = hit.object.userData.course;
    tipShow(`<div class="tt-title">${c.name}</div>
      <div class="tt-row"><span>fragilità</span><b>${nf1.format(c.metrics.fragility_index)}</b></div>
      <div class="tt-row"><span>inbreeding</span><b>${fmtPct(c.metrics.inbreeding_any)}</b></div>
      <div class="tt-row"><span>contratti</span><b>${fmtPct(c.metrics.contract_share)}</b></div>
      <div class="tt-row"><span>docenti</span><b>${c.metrics.n_docenti}</b></div>
      <div class="tt-note">clic per il dettaglio del corso</div>`, v._mx, v._my);
  });
  v.onMove(e => { v._mx = e.clientX; v._my = e.clientY; });
  v.setClick(() => {
    const rc = v.raycaster;
    rc.setFromCamera(pointerOf(v), camera);
    const hit = rc.intersectObjects(bars, false)[0];
    if (hit) location.hash = `#/corso/${hit.object.userData.course.id}`;
  });

  v.updaters.push(dt => {
    bars.forEach(b => {
      const t = b.userData.target;
      b.scale.y += (t - b.scale.y) * Math.min(1, dt * 6);
      b.material.opacity = 0.9;
      if (b.userData.num) b.userData.num.position.y = b.scale.y + 0.3;
    });
  });

  v.setMetric = (m, coursesNow) => {
    scaleMax = niceMax(coursesNow.map(VAL[m]), m === 'contract' ? 30 : 50);
    setScaleLabel(scaleMax);
    bars.forEach((b, i) => {
      const c = coursesNow[i];
      const val = VAL[m](c) || 0;
      b.userData.target = Math.max(0.12, (val / scaleMax) * H);
      const color = sevOf(m === 'fragility' ? c.sev.fragility : m === 'inbreeding' ? c.sev.inbreeding : c.sev.contract).color;
      b.material.color.set(color);
      b.material.emissive.set(color);
    });
  };

  return v;
}

const SHORT_OVERRIDE = {
  'design del prodotto industriale': 'Design prodotto',
  'ingegneria informatica': 'Ing. informatica',
  'architettura-ingegneria': 'Architettura-ing.',
  'scienze della comunicazione': 'Sc. comunicazione',
};
function shortName(s, level) {
  const base = s.replace(/\s*\(.*?\)\s*/g, '').trim();
  const short = SHORT_OVERRIDE[base.toLowerCase()] || base;
  const cut = short.length > 20 ? short.slice(0, 19) + '…' : short;
  return level === 'magistrale' ? `${cut} (LM)` : level === 'laurea' ? `${cut} (L)` : cut;
}

/* ---------------- scene: costellazione docenti ---------------- */
function mountFaculty(el, course) {
  const v = baseScene(el, { camX: 0, camY: 10, camZ: 13, targetY: 1.1, minD: 8, maxD: 28 });
  const { scene, camera, controls } = v;
  camera.position.set(0.8, 10.2, 13.2);
  controls.target.set(0, 0.9, 0);

  const allFamilies = [
    { key: 'strutturati', label: 'STRUTTURATI', roles: ['ordinario', 'associato', 'ricercatore_ti'] },
    { key: 'track', label: 'TENURE TRACK / RTD', roles: ['rtt', 'rtd_a', 'rtd_b', 'rtd'] },
    { key: 'contratto', label: 'A CONTRATTO', roles: ['contratto'] },
    { key: 'altro', label: 'ALTRO', roles: ['onorario', 'altro_ateneo', 'other', 'unknown'] },
  ];
  const families = allFamilies.filter(f => course.teachers.some(t => f.roles.includes(t.role)));
  const statuses = ['both', 'one', 'none', 'unknown'];
  const SX = 3.0, SZ = 2.5;
  const offX = ((families.length - 1) * SX) / 2;
  const offZ = ((statuses.length - 1) * SZ) / 2;

  const grid = new THREE.GridHelper(families.length * SX + 2.2, 16, 0x263041, 0x161d27);
  grid.material.transparent = true; grid.material.opacity = 0.4;
  scene.add(grid);

  // piastrelle delle celle
  families.forEach((f, xi) => {
    statuses.forEach((s, zi) => {
      const tile = new THREE.Mesh(
        new THREE.PlaneGeometry(SX * 0.9, SZ * 0.82),
        new THREE.MeshBasicMaterial({ color: STATUS[s].color, transparent: true, opacity: 0.022, side: THREE.DoubleSide, depthWrite: false })
      );
      tile.rotation.x = -Math.PI / 2;
      tile.position.set(xi * SX - offX, 0.015, zi * SZ - offZ);
      scene.add(tile);
      const edges = new THREE.LineSegments(
        new THREE.EdgesGeometry(new THREE.PlaneGeometry(SX * 0.9, SZ * 0.82)),
        new THREE.LineBasicMaterial({ color: 0x3a4556, transparent: true, opacity: 0.35 })
      );
      edges.rotation.x = -Math.PI / 2;
      edges.position.set(xi * SX - offX, 0.02, zi * SZ - offZ);
      scene.add(edges);
    });
  });

  // etichette famiglie (fronte)
  families.forEach((f, xi) => {
    const l = makeLabel(f.label, { color: '#9aa6b8', size: 0.27 });
    l.position.set(xi * SX - offX, 0.18, offZ + SZ * 0.72);
    scene.add(l);
    const n = course.teachers.filter(t => f.roles.includes(t.role)).length;
    const c = makeLabel(String(n), { color: '#5f6b7d', size: 0.24 });
    c.position.set(xi * SX - offX, 0.18, offZ + SZ * 0.72 + 0.34);
    scene.add(c);
  });

  // etichette stati (lato)
  statuses.forEach((s, zi) => {
    const l = makeLabel(STATUS[s].short.toUpperCase(), { color: s === 'unknown' ? '#7c8798' : STATUS[s].color, size: 0.23 });
    l.position.set(-offX - 2.15, 0.18, zi * SZ - offZ);
    scene.add(l);
  });

  const groups = new Map();
  course.teachers.forEach(t => {
    const fam = families.find(f => f.roles.includes(t.role)) || families[families.length - 1];
    const st = statusOf(t);
    const k = `${fam.key}|${st}`;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(t);
  });

  const targets = [];
  groups.forEach((list, k) => {
    const [fk, st] = k.split('|');
    const xi = families.findIndex(f => f.key === fk);
    const zi = statuses.indexOf(st);
    const cx = xi * SX - offX, cz = zi * SZ - offZ;
    const count = list.length;
    list.forEach((t, i) => {
      const ring = Math.floor(i / 8);
      const inRing = i % 8;
      const ang = (inRing / 8) * Math.PI * 2 + ring * 0.42;
      const rad = count === 1 ? 0 : 0.22 + ring * 0.34;
      const x = cx + Math.cos(ang) * rad;
      const z = cz + Math.sin(ang) * rad * 0.76;
      const y = 0.3 + ring * 0.24 + (i % 3) * 0.05;

      const color = STATUS[st].color;
      const geo = new THREE.SphereGeometry(0.135, 20, 14);
      const mat = new THREE.MeshStandardMaterial({
        color, emissive: new THREE.Color(color), emissiveIntensity: 0.7,
        roughness: 0.28, metalness: 0.08
      });
      const sp = new THREE.Mesh(geo, mat);
      sp.position.set(x, y, z);
      sp.userData = { teacher: t, status: st, baseY: y };
      scene.add(sp);
      targets.push(sp);

      const lg = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(x, 0.03, z), new THREE.Vector3(x, y, z)]);
      const lm = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.18 });
      scene.add(new THREE.Line(lg, lm));
      disposables.push(lg, lm);
    });
  });

  v.setHover(rc => {
    rc.setFromCamera(pointerOf(v), camera);
    const hit = rc.intersectObjects(targets, false)[0];
    targets.forEach(t => { t.material.emissiveIntensity = 0.7; });
    if (!hit) { tipHide(); el.style.cursor = 'grab'; return; }
    hit.object.material.emissiveIntensity = 1.6;
    el.style.cursor = 'pointer';
    const t = hit.object.userData.teacher;
    const st = hit.object.userData.status;
    tipShow(`<div class="tt-title">${t.name}</div>
      <div class="tt-row"><span>ruolo</span><b>${t.roleLabel || roleLabel(t.role)}</b></div>
      <div class="tt-row"><span>formazione</span><b>${STATUS[st].label}</b></div>
      ${t.ssd ? `<div class="tt-row"><span>SSD</span><b>${t.ssd}</b></div>` : ''}
      <div class="tt-note">clic per aprire il profilo unibo</div>`, v._mx, v._my);
  });
  v.onMove(e => { v._mx = e.clientX; v._my = e.clientY; });
  v.setClick(() => {
    const rc = v.raycaster;
    rc.setFromCamera(pointerOf(v), camera);
    const hit = rc.intersectObjects(targets, false)[0];
    if (hit && hit.object.userData.teacher.profile)
      window.open(hit.object.userData.teacher.profile, '_blank', 'noopener');
  });

  v.updaters.push(() => {
    const t = performance.now() / 1000;
    targets.forEach((s, i) => { s.position.y = s.userData.baseY + Math.sin(t * 1.3 + i) * 0.025; });
  });

  return v;
}

/* ============================================================
   views
   ============================================================ */
const app = $('#app');
let currentView = null;

function clearView() {
  if (currentView && currentView.dispose) currentView.dispose();
  currentView = null;
  app.innerHTML = '';
  tipHide();
}

function setNav(key) {
  $$('#mainnav a').forEach(a => a.classList.toggle('active', a.dataset.nav === key));
}

function head(kicker, title, desc) {
  return `<div class="sec-head">
    <div><span class="kicker">${kicker}</span><h2>${title}</h2></div>
    ${desc ? `<p>${desc}</p>` : ''}
  </div>`;
}

function kpi(label, value, sub, accent = false) {
  return `<div class="kpi ${accent ? 'is-accent' : ''}">
    <div class="lab">${label}</div>
    <div class="val">${value}</div>
    <div class="sub">${sub || ''}</div>
  </div>`;
}

/* ---------------- home ---------------- */
function renderHome() {
  clearView();
  setNav('home');

  const byFrag = [...ALL_COURSES].sort((a, b) => b.metrics.fragility_index - a.metrics.fragility_index);
  const worst = byFrag[0];
  const best = byFrag[byFrag.length - 1];
  const highCoverage = ALL_COURSES.filter(c => c.coverage >= 30);
  const avgFrag = ALL_COURSES.reduce((a, c) => a + c.metrics.fragility_index, 0) / ALL_COURSES.length;
  const inbredCourses = ALL_COURSES.filter(c => c.metrics.inbreeding_any >= 55).length;

  app.innerHTML = `
  <section class="hero wrap">
    <div class="hero-grid">
      <div>
        <h1>La qualità di un corso<br/>si legge anche da<br/><span class="em">chi lo insegna</span>.</h1>
        <p class="lede">
          Un atlante dell'<strong>academic inbreeding</strong> e della composizione della docenza nei corsi
          dell'Università di Bologna: chi ha studiato dove insegna, quanti contratti reggono la didattica,
          e quanto questo rende un corso strutturalmente fragile.
        </p>
      </div>
      <aside class="hero-aside">
        <strong>Il campione</strong>
        <dl>
          <dt>atenei</dt><dd>${DATA.universities.length}</dd>
          <dt>corsi</dt><dd>${ALL_COURSES.length}</dd>
          <dt>docenti unici</dt><dd>${it.format(TOTAL_TEACHERS)}</dd>
          <dt>curricula utili</dt><dd>${it.format(TOT_KNOWN)} su ${it.format(TOT_DOC)}</dd>
          <dt>schede AlmaLaurea</dt><dd>${ALL_COURSES.filter(c => c.alma).length} su ${ALL_COURSES.length}</dd>
          <dt>aggiornato</dt><dd>${new Date(DATA.generatedAt).toLocaleDateString('it-IT')}</dd>
        </dl>
      </aside>
    </div>

    <div class="dist" aria-label="Distribuzione dei verdetti">
      ${['crit', 'bad', 'warn', 'good', 'neutral'].map(k => {
        const n = ALL_COURSES.filter(c => verdictFor(c).key === k).length;
        return n ? `<i class="${k}" style="flex:${n}" title="${n} corsi"></i>` : '';
      }).join('')}
    </div>
    <div class="dist-legend">
      ${[['crit', 'molto critica'], ['bad', 'critica'], ['warn', 'da monitorare'], ['good', 'sotto controllo'], ['neutral', 'dato non conclusivo']].map(([k, lab]) => {
        const n = ALL_COURSES.filter(c => verdictFor(c).key === k).length;
        return `<span><i class="dot ${k}"></i>${lab} <b class="mono">${n}</b></span>`;
      }).join('')}
    </div>

    <div class="kpis">
      ${kpi('Inbreeding medio', fmtPct(AVG_INBREEDING), 'docenti con laurea o PhD a Bologna', true)}
      ${kpi('Corsi sopra soglia', `${inbredCourses}<small>/${ALL_COURSES.length}</small>`, 'inbreeding ≥ 55%')}
      ${kpi('Quota contratti', fmtPct((100 * TOT_CONTR) / TOT_DOC), 'sul totale degli incarichi')}
      ${kpi('Indice medio di fragilità', nf1.format(avgFrag), 'scala 0–100')}
    </div>
  </section>

  <section class="section wrap">
    ${head('Mappa del rischio', 'Dove si concentra la fragilità',
      'Ogni sfera è un corso. Più in alto l\'inbreeding, più a destra il ricorso ai contratti, più grande la dimensione del corpo docente. Il colore sintetizza l\'indice di fragilità.')}
    <div class="scene" id="scene-scatter"><div class="scene-badge">scatter 3D · trascina e ruota</div><div class="scene-hint">hover = dettaglio · click = corso</div></div>
    <div class="legend">
      ${SEV.map(s => `<span><i class="dot ${s.key}"></i>${s.label}</span>`).join('')}
      <span style="color:var(--faint)">soglia di attenzione: inbreeding 40% · contratti 30%</span>
    </div>
  </section>

  <section class="section wrap">
    ${head('Classifica', 'I corsi più esposti',
      'I dieci corsi con l\'indice di fragilità più alto. La barra grigia mostra la copertura dei curricula: se è corta, il dato va letto con cautela.')}
    <div class="cards" style="grid-template-columns:1fr">
      ${byFrag.slice(0, 10).map(c => courseRow(c)).join('')}
    </div>
    <p style="margin-top:16px"><a class="backlink" href="#/ateneo/0">Vedi tutti i ${ALL_COURSES.length} corsi →</a></p>
  </section>

  <section class="section wrap">
    ${head('Atenei', 'Le università analizzate',
      'L\'archivio è multi-ateneo: ogni università raccoglie i propri corsi di laurea, con lo stesso set di indicatori.')}
    <div class="cards">
      ${DATA.universities.map((u, i) => uniCard(u, i)).join('')}
    </div>
  </section>

  <section class="section wrap">
    ${head('Sintesi', 'Che cosa dicono i numeri',
      'Tre letture trasversali del campione, da verificare corso per corso.')}
    <div class="analysis" style="max-width:860px">
      <div class="finding"><div class="idx">01</div><div>
        <b>L'inbreeding è la norma, non l'eccezione.</b> Il ${fmtPct(AVG_INBREEDING)} dei docenti con formazione verificabile
        ha conseguito almeno un titolo a Bologna. Nei corsi più esposti — ${worst.name}, ${fmtPct(worst.metrics.inbreeding_any)} —
        il corpo docente si riproduce quasi integralmente al proprio interno.
      </div></div>
      <div class="finding"><div class="idx">02</div><div>
        <b>I contratti non compensano, amplificano.</b> Dove l'inbreeding è alto, spesso lo è anche la quota di professori a contratto:
        è il caso di ${worst.name} (${fmtPct(worst.metrics.contract_share)} di contratti, rapporto ${worst.metrics.contract_assoc_ratio ?? '—'} con gli associati).
      </div></div>
      <div class="finding"><div class="idx">03</div><div>
        <b>Il dato migliore del campione è ${best.name}</b> (fragilità ${nf1.format(best.metrics.fragility_index)}, inbreeding ${fmtPct(best.metrics.inbreeding_any)}),
        ma la copertura dei curricula è del ${fmtPct(best.coverage)}: la differenza con gli altri corsi è reale solo in parte.
      </div></div>
    </div>
  </section>`;

  const sc = mountScatter($('#scene-scatter'), ALL_COURSES);
  currentView = { dispose: () => sc.dispose() };
}

function courseRow(c) {
  const v = verdictFor(c);
  return `<a class="card" href="#/corso/${c.id}" style="display:grid;grid-template-columns:1.5fr .7fr .5fr;gap:22px;align-items:center;padding:18px 22px">
    <div>
      <div class="overline"><span>${c.level === 'magistrale' ? 'Laurea magistrale' : 'Laurea'} · ${c.campus || '—'}</span><span class="pill ${sevClass(v.key)}">${v.text}</span></div>
      <h3 style="margin-bottom:2px">${c.name}</h3>
      <div class="minirow" style="grid-template-columns:1fr;gap:2px">
        <span>copertura curricula ${fmtPct(c.coverage)} · ${c.metrics.n_docenti} docenti</span>
      </div>
    </div>
    <div>
      <div class="minirow"><span>inbreeding</span><b>${fmtPct(c.metrics.inbreeding_any)}</b></div>
      <div class="bar"><i class="${sevOf(c.sev.inbreeding).key}" style="width:${pctWidth(c.metrics.inbreeding_any)}"></i></div>
      <div class="minirow" style="margin-top:8px"><span>contratti</span><b>${fmtPct(c.metrics.contract_share)}</b></div>
      <div class="bar"><i class="${sevOf(c.sev.contract).key}" style="width:${pctWidth(c.metrics.contract_share)}"></i></div>
    </div>
    <div style="text-align:right">
      <div class="val mono" style="font-size:30px;letter-spacing:-.03em">${nf1.format(c.metrics.fragility_index)}</div>
      <div class="lab" style="font-size:9.5px;color:var(--faint);letter-spacing:.14em">FRAGILITÀ</div>
    </div>
  </a>`;
}

function uniCard(u, i) {
  const courses = ALL_COURSES.filter(c => c.uniIndex === i);
  const nDoc = courses.reduce((a, c) => a + c.metrics.n_docenti, 0);
  const known = courses.reduce((a, c) => a + c.metrics.any_known, 0);
  const same = courses.reduce((a, c) => a + c.metrics.any_same, 0);
  return `<a class="card" href="#/ateneo/${i}">
    <div class="overline"><span>${u.country || 'IT'} · ${u.city || ''}</span><span>${courses.length} corsi</span></div>
    <h3>${u.name}</h3>
    <div class="campus">${it.format(nDoc)} incarichi di docenza · ${it.format(courses.reduce((a, c) => a + c.metrics.n_contratto, 0))} contratti</div>
    <div class="mini" style="margin-top:20px">
      <div class="minirow"><span>inbreeding complessivo</span><b>${fmtPct(known ? (100 * same) / known : 0)}</b></div>
      <div class="bar"><i class="${sevOf(band(known ? (100 * same) / known : 0, [25, 40, 55])).key}" style="width:${pctWidth(known ? (100 * same) / known : 0)}"></i></div>
      <div class="minirow"><span>copertura curricula</span><b>${fmtPct(nDoc ? (100 * known) / nDoc : 0)}</b></div>
      <div class="bar"><i style="width:${pctWidth(nDoc ? (100 * known) / nDoc : 0)}"></i></div>
    </div>
  </a>`;
}

/* ---------------- universities list ---------------- */
function renderUniversities() {
  clearView();
  setNav('uni');
  app.innerHTML = `
  <section class="hero wrap" style="padding-bottom:10px">
    <div class="hero-grid">
      <div>
        <h1 style="font-size:clamp(34px,5vw,60px)">Gli atenei<br/><span class="em">nel campione</span>.</h1>
        <p class="lede">Ogni scheda apre l'atlante dei corsi dell'ateneo. Lo stesso impianto di indicatori è pensato per
        essere applicato a più università, così da confrontare sistemi e non solo corsi.</p>
      </div>
      <aside class="hero-aside">
        <strong>Totale</strong>
        <dl>
          <dt>atenei</dt><dd>${DATA.universities.length}</dd>
          <dt>corsi</dt><dd>${ALL_COURSES.length}</dd>
          <dt>docenti unici</dt><dd>${it.format(TOTAL_TEACHERS)}</dd>
        </dl>
      </aside>
    </div>
  </section>
  <section class="section wrap">
    ${head('Atlante', 'Università analizzate', 'Seleziona un ateneo per vedere lo skyline dei corsi e le schede di dettaglio.')}
    <div class="cards">${DATA.universities.map((u, i) => uniCard(u, i)).join('')}</div>
  </section>`;
}

/* ---------------- university ---------------- */
function renderUniversity(ui) {
  clearView();
  setNav('uni');
  const u = DATA.universities[ui];
  if (!u) return renderHome();

  const courses = ALL_COURSES.filter(c => c.uniIndex === ui)
    .sort((a, b) => b.metrics.fragility_index - a.metrics.fragility_index);
  const nDoc = courses.reduce((a, c) => a + c.metrics.n_docenti, 0);
  const nCon = courses.reduce((a, c) => a + c.metrics.n_contratto, 0);
  const known = courses.reduce((a, c) => a + c.metrics.any_known, 0);
  const same = courses.reduce((a, c) => a + c.metrics.any_same, 0);
  const avgFrag = courses.reduce((a, c) => a + c.metrics.fragility_index, 0) / courses.length;

  app.innerHTML = `
  <div class="wrap">
    <div class="breadcrumb"><a href="#/">Panoramica</a><span>/</span><span>Atenei</span><span>/</span><span style="color:var(--text)">${u.name}</span></div>
    <div class="course-head">
      <div>
        <div class="kicker" style="font-family:var(--mono);font-size:11px;letter-spacing:.18em;color:var(--accent);text-transform:uppercase">${u.city || ''} · ${u.country || 'IT'}</div>
        <h1>${u.name}</h1>
        <div class="sub">${courses.length} corsi di laurea analizzati · ${it.format(nDoc)} incarichi di docenza</div>
      </div>
      <div class="verdict">
        <div class="vlabel">Indice medio di fragilità</div>
        <div class="vtext mono" style="font-size:42px">${nf1.format(avgFrag)}<span style="font-size:14px;color:var(--muted)">/100</span></div>
        <div class="gauge"><i style="width:${pctWidth(avgFrag)}"></i></div>
        <div class="vnote" style="margin-top:10px">Media semplice dei corsi dell'ateneo. Include inbreeding, contratti e precariato.</div>
      </div>
    </div>

    <div class="kpis" style="margin-bottom:30px">
      ${kpi('Inbreeding ateneo', fmtPct(known ? (100 * same) / known : 0), `${it.format(same)} docenti su ${it.format(known)} con formazione nota`, true)}
      ${kpi('Quota contratti', fmtPct(nDoc ? (100 * nCon) / nDoc : 0), 'sul totale degli incarichi')}
      ${kpi('Copertura curricula', fmtPct(nDoc ? (100 * known) / nDoc : 0), 'quota di docenti con formazione verificabile')}
      ${kpi('Corsi critici', `${courses.filter(c => c.metrics.inbreeding_any >= 55).length}`, 'inbreeding ≥ 55%')}
    </div>
  </div>

  <section class="section wrap">
    ${head('Skyline', 'I corsi, uno accanto all\'altro',
      'L\'altezza è la metrica scelta, il colore la sua severità. Serve a vedere il sistema, non il singolo caso: le differenze di altezza sono confrontabili.')}
    <div style="display:flex;justify-content:space-between;gap:16px;flex-wrap:wrap;align-items:center;margin-bottom:14px">
      <div class="seg" id="metric-seg">
        <button data-m="fragility" class="on">Fragilità</button>
        <button data-m="inbreeding">Inbreeding</button>
        <button data-m="contract">Contratti</button>
      </div>
      <div class="legend" style="margin:0">${SEV.map(s => `<span><i class="dot ${s.key}"></i>${s.label}</span>`).join('')}</div>
    </div>
    <div class="scene" id="scene-sky"><div class="scene-badge" id="sky-badge">indice di fragilità</div><div class="scene-hint">hover = dettaglio · click = corso</div></div>
    <div class="skykey" id="skykey">
      ${courses.map((c, i) => `<a href="#/corso/${c.id}">
        <b>${String(i + 1).padStart(2, '0')}</b>
        <span>${c.name} <i style="font-style:normal;color:var(--faint);font-size:10px">${c.level === 'magistrale' ? 'LM' : 'L'}</i></span>
        <em class="mono">${nf1.format(c.metrics.fragility_index)}</em>
      </a>`).join('')}
    </div>
  </section>

  <section class="section wrap">
    ${head('Corsi', 'Schede dei corsi di laurea',
      'Ogni scheda riporta i tre indicatori principali, la copertura dei curricula e il verdetto sintetico.')}
    <div class="cards">
      ${courses.map(c => {
        const v = verdictFor(c);
        return `<a class="card" href="#/corso/${c.id}">
          <div class="overline"><span>${c.level === 'magistrale' ? 'Magistrale' : 'Triennale'} · ${c.campus || '—'}</span><span class="pill ${sevClass(v.key)}">${v.text}</span></div>
          <h3>${c.name}</h3>
          <div class="campus">${c.metrics.n_docenti} docenti · ${c.metrics.n_contratto} contratti · copertura ${fmtPct(c.coverage)}</div>
          <div class="mini">
            <div class="minirow"><span>inbreeding</span><b>${fmtPct(c.metrics.inbreeding_any)}</b></div>
            <div class="bar"><i class="${sevOf(c.sev.inbreeding).key}" style="width:${pctWidth(c.metrics.inbreeding_any)}"></i></div>
            <div class="minirow"><span>contratti</span><b>${fmtPct(c.metrics.contract_share)}</b></div>
            <div class="bar"><i class="${sevOf(c.sev.contract).key}" style="width:${pctWidth(c.metrics.contract_share)}"></i></div>
          </div>
        </a>`;
      }).join('')}
    </div>
  </section>`;

  const sky = mountSkyline($('#scene-sky'), courses, 'fragility');
  const seg = $('#metric-seg');
  seg.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    $$('button', seg).forEach(x => x.classList.toggle('on', x === b));
    const m = b.dataset.m;
    $('#sky-badge').textContent = m === 'fragility' ? 'indice di fragilità' : m === 'inbreeding' ? 'inbreeding %' : 'contratti %';
    $$('#skykey em').forEach((em, i) => {
      const c = courses[i];
      em.textContent = nf1.format(m === 'fragility' ? c.metrics.fragility_index : m === 'inbreeding' ? c.metrics.inbreeding_any : c.metrics.contract_share);
    });
    sky.setMetric(m, courses);
  });
  currentView = { dispose: () => sky.dispose() };
}

/* ---------------- course ---------------- */
function renderCourse(id) {
  clearView();
  setNav('uni');
  const c = ALL_COURSES.find(x => String(x.id) === String(id));
  if (!c) return renderHome();

  const m = c.metrics;
  const v = verdictFor(c);
  const statusCount = { both: 0, one: 0, none: 0, unknown: 0 };
  c.teachers.forEach(t => statusCount[statusOf(t)]++);
  const inbredN = statusCount.both + statusCount.one;

  const roles = Object.entries(m.by_role).sort((a, b) => b[1] - a[1]);
  const findings = buildFindings(c);

  app.innerHTML = `
  <div class="wrap">
    <div class="breadcrumb">
      <a href="#/">Panoramica</a><span>/</span>
      <a href="#/ateneo/${c.uniIndex}">${c.uniName}</a><span>/</span>
      <span style="color:var(--text)">${c.name}</span>
    </div>

    <div class="course-head">
      <div>
        <div class="kicker" style="font-family:var(--mono);font-size:11px;letter-spacing:.18em;color:var(--accent);text-transform:uppercase">
          ${c.level === 'magistrale' ? 'Laurea magistrale' : 'Laurea'} · ${c.campus || '—'} · ${c.department || ''}
        </div>
        <h1>${c.name}</h1>
        <div class="sub">
          ${m.n_docenti} docenti nel corpo docente · ${m.n_contratto} a contratto · ${m.any_known} curricula con formazione verificabile (${fmtPct(c.coverage)})
        </div>
      </div>
      <div class="verdict">
        <div class="vlabel">Verdetto sintetico</div>
        <div class="vtext" style="color:${v.key === 'neutral' ? 'var(--muted)' : `var(--${v.key})`}">${v.text}</div>
        <div class="vnote">${v.note}</div>
        <div class="gauge"><i style="width:${pctWidth(m.fragility_index)}"></i><b style="left:${pctWidth(m.fragility_index)}"></b></div>
        <div class="vnote" style="margin-top:8px">Indice di fragilità <span class="mono" style="color:var(--text)">${nf1.format(m.fragility_index)}/100</span></div>
      </div>
    </div>

    <div class="kpis" style="margin:24px 0 34px">
      ${kpi('Inbreeding', fmtPct(m.inbreeding_any), `${m.any_same} su ${m.any_known} con formazione nota`, true)}
      ${kpi('Laurea a Bologna', fmtPct(m.inbreeding_laurea), `${m.laurea_same} su ${m.laurea_known} lauree note`)}
      ${kpi('PhD a Bologna', fmtPct(m.inbreeding_phd), `${m.phd_same} su ${m.phd_known} dottorati noti`)}
      ${kpi('Contratti / associati', m.contract_assoc_ratio == null ? '—' : m.contract_assoc_ratio.toFixed(1).replace('.', ','), `${m.n_contratto} contratti · ${m.n_associati} associati`)}
      ${kpi('Quota contratti', fmtPct(m.contract_share), `su ${m.n_docenti} docenti`)}
      ${kpi('Precariato', fmtPct(m.precarity_share), 'non strutturati sul totale')}
    </div>
  </div>

  <section class="section wrap">
    ${head('Mappa della docenza', 'Chi insegna, da dove viene',
      'Ogni punto è un docente. Le colonne sono le famiglie di ruolo, le righe la provenienza della formazione. Il colore dice se laurea e/o PhD sono stati conseguiti a Bologna.')}
    <div class="split">
      <div>
        <div class="scene" id="scene-fac"><div class="scene-badge">costellazione · ogni punto è un docente</div><div class="scene-hint">hover = nome e ruolo · click = profilo unibo</div></div>
        <div class="legend">
          ${Object.entries(STATUS).map(([k, s]) => `<span><i class="dot" style="background:${s.color}"></i>${s.label}</span>`).join('')}
        </div>
      </div>
      <div class="panel">
        <h3>Composizione per ruolo</h3>
        <div class="roles">
          ${roles.map(([r, n]) => `<i style="width:${(100 * n) / m.n_docenti}%;background:${roleColor(r)}" title="${roleLabel(r)}: ${n}"></i>`).join('')}
        </div>
        <div class="rolelist">
          ${roles.map(([r, n]) => `<div><i style="width:9px;height:9px;border-radius:2px;background:${roleColor(r)};display:inline-block"></i><span>${roleLabel(r)}</span><b>${n}</b></div>`).join('')}
        </div>
        <h3 style="margin-top:24px">Provenienza della formazione</h3>
        <div class="roles" style="height:26px">
          ${Object.entries(statusCount).filter(([, n]) => n > 0).map(([k, n]) => `<i style="width:${(100 * n) / m.n_docenti}%;background:${STATUS[k].color}" title="${STATUS[k].label}: ${n}"></i>`).join('')}
        </div>
        <div class="rolelist">
          ${Object.entries(statusCount).filter(([, n]) => n > 0).map(([k, n]) => `<div><i style="width:9px;height:9px;border-radius:50%;background:${STATUS[k].color};display:inline-block"></i><span>${STATUS[k].label}</span><b>${n}</b></div>`).join('')}
        </div>
        <div class="note" style="margin-top:20px;font-size:12px">
          <strong>Copertura ${fmtPct(c.coverage)}</strong> — ${m.n_docenti - m.any_known} docenti non hanno un curriculum
          con formazione leggibile. L'indicatore è calcolato solo su chi ha un dato verificabile.
        </div>
      </div>
    </div>
  </section>

  <section class="section wrap">
    ${head('Lettura', 'Quanto è grave, e perché',
      'Le soglie sono convenzionali e dichiarate nel Metodo. Servono a confrontare i corsi tra loro, non a formulare giudizi sui singoli.')}
    <div class="split">
      <div class="analysis">
        ${findings.map((f, i) => `<div class="finding"><div class="idx">${String(i + 1).padStart(2, '0')}</div><div>${f}</div></div>`).join('')}
      </div>
      <div class="panel">
        <h3>Indicatori a confronto</h3>
        <table class="metric-table">
          <thead><tr><th>Metrica</th><th>Valore</th><th>Soglia</th><th>Stato</th></tr></thead>
          <tbody>
            ${metricRow('Inbreeding (laurea o PhD)', fmtPct(m.inbreeding_any), '40%', c.sev.inbreeding)}
            ${metricRow('Inbreeding laurea', fmtPct(m.inbreeding_laurea), '40%', c.sev.laurea)}
            ${metricRow('Inbreeding PhD', fmtPct(m.inbreeding_phd), '40%', c.sev.phd)}
            ${metricRow('Quota contratti', fmtPct(m.contract_share), '30%', c.sev.contract)}
            ${metricRow('Rapporto contratti/associati', m.contract_assoc_ratio == null ? '—' : m.contract_assoc_ratio.toFixed(1).replace('.', ','), '1,0', c.sev.ratio)}
          </tbody>
        </table>
        <div class="note" style="font-size:12px">
          <strong>Nota di metodo.</strong> Su ${m.n_docenti} docenti, ${m.any_known} hanno una formazione ricostruibile
          (${fmtPct(c.coverage)}). Con coperture sotto il 30% il verdetto è volutamente sospeso.
        </div>
      </div>
    </div>
  </section>

  ${almaSection(c)}

  <section class="section wrap">
    ${head('Registro', 'Tutti i docenti del corso',
      'Filtra per provenienza o ruolo. La riga si espande per mostrare la frase del curriculum da cui è stato ricavato il dato.')}
    <div class="table-tools">
      <label class="search">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
        <input id="q" placeholder="Cerca un nome, un SSD, un dipartimento…" />
      </label>
      <div id="filters" style="display:flex;gap:6px;flex-wrap:wrap">
        <button class="chip on" data-f="all">Tutti</button>
        <button class="chip" data-f="inbred">Formati a Bologna</button>
        <button class="chip" data-f="contratto">A contratto</button>
        <button class="chip" data-f="unknown">Dato mancante</button>
      </div>
    </div>
    <div style="overflow-x:auto;border:1px solid var(--line);border-radius:var(--radius);background:linear-gradient(180deg,var(--panel),var(--bg-2))">
      <table class="teachers" id="ttable">
        <thead><tr><th>Docente</th><th>Ruolo</th><th>SSD / Dipartimento</th><th>Formazione</th></tr></thead>
        <tbody></tbody>
      </table>
    </div>
  </section>`;

  const fac = mountFaculty($('#scene-fac'), c);
  currentView = { dispose: () => fac.dispose() };

  // tabella
  const tbody = $('#ttable tbody');
  let filter = 'all', q = '';
  const rows = c.teachers.map(t => {
    const st = statusOf(t);
    const tr = document.createElement('tr');
    tr.dataset.status = st;
    tr.dataset.role = t.role;
    tr.dataset.search = `${t.name} ${t.roleLabel || ''} ${t.ssd || ''} ${t.dept || ''}`.toLowerCase();
    tr.innerHTML = `
      <td><div class="nm">${t.name}</div></td>
      <td><div class="role">${t.roleLabel || roleLabel(t.role)}</div></td>
      <td><div class="role">${t.ssd ? `<span class="mono" style="font-size:11px">${t.ssd}</span><br/>` : ''}${t.dept || '—'}</div></td>
      <td>
        <span class="tag ${t.laureaSame === 1 ? 'same' : ''}">laurea ${t.laureaSame === 1 ? 'Bologna' : t.laureaSame === 0 ? 'altrove' : 'n.d.'}</span>
        <span class="tag ${t.phdSame === 1 ? 'same' : ''}">PhD ${t.phdSame === 1 ? 'Bologna' : t.phdSame === 0 ? 'altrove' : 'n.d.'}</span>
        ${t.evidence ? `<button class="expander">mostra fonte</button><div class="evidence">“${escapeHtml(t.evidence)}”</div>` : ''}
      </td>`;
    const btn = tr.querySelector('.expander');
    if (btn) btn.addEventListener('click', e => {
      e.preventDefault();
      tr.classList.toggle('open');
      btn.textContent = tr.classList.contains('open') ? 'nascondi fonte' : 'mostra fonte';
    });
    tbody.appendChild(tr);
    return tr;
  });

  function apply() {
    rows.forEach(tr => {
      let ok = true;
      if (filter === 'inbred') ok = tr.dataset.status === 'both' || tr.dataset.status === 'one';
      else if (filter === 'contratto') ok = tr.dataset.role === 'contratto';
      else if (filter === 'unknown') ok = tr.dataset.status === 'unknown';
      if (ok && q) ok = tr.dataset.search.includes(q);
      tr.style.display = ok ? '' : 'none';
    });
  }
  $('#q').addEventListener('input', e => { q = e.target.value.toLowerCase().trim(); apply(); });
  $('#filters').addEventListener('click', e => {
    const b = e.target.closest('.chip');
    if (!b) return;
    $$('.chip', $('#filters')).forEach(x => x.classList.toggle('on', x === b));
    filter = b.dataset.f;
    apply();
  });
}

function metricRow(label, value, threshold, sev) {
  const s = sev == null ? null : sevOf(sev);
  return `<tr>
    <td>${label}</td>
    <td class="mono">${value}</td>
    <td class="mono" style="color:var(--faint)">${threshold}</td>
    <td>${s ? `<span class="pill ${s.key}">${s.label}</span>` : '<span class="pill neutral">n.d.</span>'}</td>
  </tr>`;
}

function buildFindings(c) {
  const m = c.metrics;
  const out = [];
  const inbS = sevOf(c.sev.inbreeding);
  out.push(`<b>Inbreeding ${fmtPct(m.inbreeding_any)}</b> (${m.any_same} docenti su ${m.any_known} con formazione nota).
    ${c.sev.inbreeding >= 2
      ? `È un valore <b>${inbS.label}</b>: la maggioranza del corpo docente si è formata nello stesso ateneo in cui insegna, con un ricambio scientifico ridotto.`
      : c.sev.inbreeding === 1
        ? 'È un valore <b>moderato</b>: il fenomeno esiste ma non domina la composizione del corso.'
        : 'È un valore <b>contenuto</b> rispetto al campione: il corso attinge in misura significativa dall\'esterno.'}`);

  out.push(`<b>Rapporto contratti/associati ${m.contract_assoc_ratio == null ? 'non calcolabile' : nf1.format(m.contract_assoc_ratio)}</b>:
    ${m.n_contratto} professori a contratto contro ${m.n_associati} associati.
    ${(m.contract_assoc_ratio || 0) >= 1
      ? `Il corso si regge più su incarichi temporanei che sul corpo associariale: una condizione di <b>dipendenza strutturale</b> dalla docenza esterna.`
      : 'Il corpo associariale resta la componente principale della docenza strutturata.'}`);

  out.push(`<b>Precariato ${fmtPct(m.precarity_share)}</b>: ${m.n_docenti - m.n_tenured} docenti su ${m.n_docenti} non sono strutturati
    (contratti, RTD, tenure track). ${m.n_tenured} strutturati su ${m.n_docenti} è il margine di stabilità su cui il corso può contare.`);

  if (c.coverage < 35) {
    out.push(`<b>Copertura dei curricula ${fmtPct(c.coverage)}</b>: il dato è <b>indicativo</b>, non definitivo.
      ${m.n_docenti - m.any_known} docenti non pubblicano una formazione leggibile. Un corso con copertura bassa può sembrare
      più o meno inbred di quanto sia: il verdetto è sospeso sotto il 25%.`);
  } else {
    out.push(`<b>Copertura dei curricula ${fmtPct(c.coverage)}</b>: sufficiente a leggere l'indicatore, ma non totale.
      Restano ${m.n_docenti - m.any_known} docenti senza formazione verificabile.`);
  }

  if (m.n_docenti < 20) {
    out.push(`<b>Campione ridotto</b>: ${m.n_docenti} docenti. Poiché l'inbreeding è una percentuale, pochi casi spostano il valore di diversi punti: va confrontato con l'intero ateneo, non letto in assoluto.`);
  }
  return out;
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}


/* ---------------- AlmaLaurea ---------------- */
const fmtEuro = v => v == null ? '—' : `${Math.round(v).toLocaleString('it-IT')} €`;

function almaSection(c) {
  const a = c.alma;
  if (!a || a.errore) {
    return `<section class="section wrap">
      ${head('Esiti e condizioni', 'Dati AlmaLaurea', 'Occupazione, retribuzione e qualità delle strutture per i laureati del corso.')}
      <div class="panel" style="max-width:720px">
        <h3>Dati non disponibili</h3>
        <p style="color:var(--muted);font-size:14px;margin:0">
          Per questo corso non è stato possibile associare la scheda AlmaLaurea «Requisiti di trasparenza».
          Può accadere quando il corso è di nuova istituzione, è erogato in più sedi o non compare
          nell'elenco dei corsi aggregati. Il dato non è stimato.
        </p>
      </div>
    </section>`;
  }

  const isLM = c.level === 'magistrale';
  const y = isLM ? '3y' : '1y';
  const yLabel = isLM ? 'a 3 anni' : 'a 1 anno';
  const occ = a.occupazioneQuota?.[y] ?? a.occupazione?.[y];
  const occRate = a.occupazione?.[y];
  const ret = a.retribuzione?.[y];
  const comp = a.competenze?.[y];
  const satLav = a.soddisfazioneLavoro?.[y];

  const sevOcc = occ == null ? null : occ >= 90 ? 0 : occ >= 75 ? 1 : 2;
  const sevRet = ret == null ? null : ret >= 1600 ? 0 : ret >= 1300 ? 1 : 2;
  const sevAule = a.auleAdeguate == null ? null : a.auleAdeguate >= 80 ? 0 : a.auleAdeguate >= 60 ? 1 : 2;
  const sevFuori = a.fuoriCorso == null ? null : a.fuoriCorso <= 15 ? 0 : a.fuoriCorso <= 30 ? 1 : 2;

  const bar = (v, sev, max = 100) => `<div class="bar"><i class="${sev == null ? '' : sevOf(sev).key}" style="width:${v == null ? '0%' : pctWidth((100 * v) / max)}"></i></div>`;
  const pill = (sev, text) => sev == null ? '<span class="pill neutral">n.d.</span>' : `<span class="pill ${sevOf(sev).key}">${text}</span>`;

  return `<section class="section wrap">
    ${head('Esiti e condizioni', 'Che fine fanno i laureati',
      'Dati AlmaLaurea sui laureati del corso, confrontati con le soglie di attenzione. Per le lauree triennali si usa il dato a 1 anno, per le magistrali quello a 3 anni.')}
    <div class="kpis" style="margin-bottom:22px">
      ${kpi('Occupazione ' + yLabel, occ == null ? '—' : fmtPct(occ), occ == null ? 'non pubblicato' : 'quota su forze di lavoro', true)}
      ${kpi('Retribuzione netta', fmtEuro(ret), ret == null ? 'non pubblicato' : 'media mensile ' + yLabel)}
      ${kpi('Aule adeguate', a.auleAdeguate == null ? '—' : fmtPct(a.auleAdeguate), 'sempre o spesso adeguate')}
      ${kpi('Fuori corso', a.fuoriCorso == null ? '—' : fmtPct(a.fuoriCorso), a.inCorso == null ? '' : `${fmtPct(a.inCorso)} in corso`)}
    </div>

    ${a.laureati != null && a.laureati < 10 ? `<div class="note" style="margin-bottom:18px"><strong>Campione molto ridotto.</strong> La scheda AlmaLaurea copre ${a.laureati.toFixed(0)} laureati: occupazione, retribuzione e aule vanno letti come indicativi, non come stime stabili.</div>` : ''}
    <div class="split">
      <div class="panel">
        <h3>Indicatori AlmaLaurea</h3>
        <div class="stack" style="gap:18px">
          <div>
            <div class="minirow"><span>Occupazione ${yLabel}</span><b>${occ == null ? '—' : fmtPct(occ)} ${pill(sevOcc, sevOcc == null ? '' : sevOcc === 0 ? 'alta' : sevOcc === 1 ? 'media' : 'bassa')}</b></div>
            ${bar(occ, sevOcc)}
          </div>
          <div>
            <div class="minirow"><span>Retribuzione netta mensile</span><b>${fmtEuro(ret)} ${pill(sevRet, sevRet == null ? '' : sevRet === 0 ? 'alta' : sevRet === 1 ? 'media' : 'bassa')}</b></div>
            ${bar(ret, sevRet, 2500)}
          </div>
          <div>
            <div class="minirow"><span>Aule adeguate</span><b>${a.auleAdeguate == null ? '—' : fmtPct(a.auleAdeguate)} ${pill(sevAule, sevAule == null ? '' : sevAule === 0 ? 'buone' : sevAule === 1 ? 'medie' : 'critiche')}</b></div>
            ${bar(a.auleAdeguate, sevAule)}
          </div>
          <div>
            <div class="minirow"><span>Laureati fuori corso</span><b>${a.fuoriCorso == null ? '—' : fmtPct(a.fuoriCorso)} ${pill(sevFuori, sevFuori == null ? '' : sevFuori === 0 ? 'contenuto' : sevFuori === 1 ? 'medio' : 'alto')}</b></div>
            ${bar(a.fuoriCorso, sevFuori)}
          </div>
        </div>
      </div>

      <div class="panel">
        <h3>Dettaglio</h3>
        <table class="metric-table">
          <tbody>
            <tr><td>Tasso di occupazione</td><td class="mono">${occRate == null ? '—' : fmtPct(occRate)}</td></tr>
            <tr><td>Prosegue gli studi</td><td class="mono">${a.proseguonoStudi == null ? '—' : fmtPct(a.proseguonoStudi)}</td></tr>
            <tr><td>Soddisfazione per il corso</td><td class="mono">${a.soddisfazioneCorso == null ? '—' : fmtPct(a.soddisfazioneCorso)}</td></tr>
            <tr><td>Competenze usate nel lavoro</td><td class="mono">${comp == null ? '—' : fmtPct(comp)}</td></tr>
            <tr><td>Soddisfazione per il lavoro</td><td class="mono">${satLav == null ? '—' : satLav.toFixed(1).replace('.', ',') + '/10'}</td></tr>
            <tr><td>Laureati / intervistati</td><td class="mono">${a.laureati == null ? '—' : `${a.laureati.toFixed(0)} / ${(a.intervistati ?? 0).toFixed(0)}`}</td></tr>
            <tr><td>Abbandoni</td><td class="mono" style="color:var(--faint)">n.d.</td></tr>
          </tbody>
        </table>
        <div class="note" style="font-size:12px">
          <strong>Abbandoni non disponibili.</strong> AlmaLaurea intervista i laureati: chi abbandona non entra nel campione.
          Il tasso di abbandono richiede il cruscotto ANVUR/MUR e non è confrontabile con questi dati.
          Il «fuori corso» è qui usato come proxy di regolarità degli studi.
        </div>
      </div>
    </div>
  </section>`;
}

/* ---------------- method ---------------- */
function renderMethod() {
  clearView();
  setNav('method');
  app.innerHTML = `
  <div class="wrap method" style="padding-top:40px">
    <span class="kicker" style="font-family:var(--mono);font-size:11px;letter-spacing:.18em;text-transform:uppercase;color:var(--accent)">Metodo</span>
    <h2>Che cosa misuriamo, e che cosa no</h2>
    <p>Tre indicatori compongono la lettura. Sono tutti ricavati da dati pubblici e calcolati sul corpo docente
    elencato nella pagina “Docenti” di ciascun corso di laurea. Nessun dato è stimato o imputato: quando manca, resta mancante.</p>

    <h3>1 · Academic inbreeding</h3>
    <p>Percentuale di docenti che hanno conseguito la <b>laurea</b> e/o il <b>dottorato di ricerca</b> presso l'ateneo
    in cui insegnano attualmente. È la misura della “riproduzione interna” del corpo accademico.</p>
    <div class="formula">inbreeding_laurea = docenti con laurea nell'ateneo / docenti con laurea nota
inbreeding_phd    = docenti con PhD nell'ateneo   / docenti con PhD noto
inbreeding_any    = docenti con almeno un titolo nell'ateneo / docenti con almeno un titolo noto</div>
    <p>La soglia di attenzione è posta al <b>40%</b>, quella critica al <b>55%</b>. Sono soglie convenzionali:
    in letteratura l'Italia mostra tassi di inbreeding tra i più alti d'Europa, quindi un valore del 30% in un ateneo
    italiano non va letto con lo stesso metro di un ateneo statunitense.</p>

    <h3>2 · Rapporto professori a contratto / associati</h3>
    <p>Quanti incarichi a contratto ci sono per ogni professore associato. Misura lo squilibrio tra docenza temporanea
    ed esterna e il nucleo strutturato intermedio dell'ateneo.</p>
    <div class="formula">rapporto = n. professori a contratto / n. professori associati
interpretazione: &lt;0,5 equilibrato · 0,5–1 tensione · 1–2 forte · &gt;2 critico</div>
    <p>Un valore alto non è di per sé negativo — nei corsi professionalizzanti i contratti portano competenze dal mondo del lavoro —
    ma diventa un problema quando è l'<b>unico</b> modo con cui il corso copre la didattica.</p>

    <h3>3 · Quota di contratti e precariato</h3>
    <p>Due misure correlate ma distinte: la quota di contratti sul totale e la quota di <b>non strutturati</b>
    (contratti + RTD + tenure track) sul totale. La seconda fotografa quanto il corso dipende da persone senza stabilità.</p>

    <h3>4 · Indice di fragilità (sintesi)</h3>
    <div class="formula">fragilità = 0,40 × inbreeding_any
           + 0,30 × quota_contratti
           + 0,30 × quota_non_strutturati
classi: &lt;25 contenuto · 25–40 moderato · 40–55 alto · &gt;55 critico</div>
    <p>È un indicatore di <b>struttura</b>, non di qualità didattica o scientifica. Un corso fragile può essere ottimo:
    dice che il suo corpo docente è esposto, non che insegna male.</p>

    <h3>5 · Copertura: il limite da leggere sempre</h3>
    <p>La formazione è ricavata dalla sezione “Formazione” del curriculum pubblico di ateneo, con regole conservative:
    si accetta un titolo solo se nella stessa frase compaiono il tipo di titolo e l'istituzione che lo ha conferito.
    Frasi su insegnamenti, tesi seguite, collegi di dottorato e incarichi vengono scartate.</p>
    <ul>
      <li>Copertura alta (≥45%): indicatore leggibile.</li>
      <li>Copertura media (30–45%): indicatore orientativo.</li>
      <li>Copertura bassa (&lt;30%): verdetto sospeso, il dato può essere distorto dalla selezione dei curricula.</li>
    </ul>
    <div class="note"><strong>Perché la copertura non è al 100%.</strong> Molti professori a contratto non pubblicano un CV,
    altri hanno curricula in PDF o in formato tabellare non leggibile. Il denominatore è quindi “docenti con formazione nota”,
    non “tutti i docenti”: è la scelta che evita di attribuire a Bologna titoli conseguiti altrove.</div>

<h3>6 · Esiti e condizioni dei laureati (AlmaLaurea)</h3>
    <p>Gli indicatori di struttura non dicono se un corso «funziona». Per questo il sito affianca i dati
    <b>AlmaLaurea — Requisiti di trasparenza</b>, ricavati dalla scheda pubblica di ogni corso: occupazione,
    retribuzione, qualità delle aule e regolarità degli studi.</p>
    <div class="formula">occupazione = occupati / intervistati (1, 3, 5 anni dalla laurea)
retribuzione = retribuzione mensile netta media (euro)
aule adeguate = «sempre o quasi sempre adeguate» + «spesso adeguate»
fuori corso = 100 − «laureati in corso» (scheda profilo AlmaLaurea)</div>
    <p>Per le <b>lauree triennali</b> si usa il dato a 1 anno (a 3 anni molti sono iscritti a una magistrale);
    per le <b>magistrali</b> il dato a 3 anni. Le soglie usate nel sito sono: occupazione 90% / 75%;
    retribuzione 1.600 € / 1.300 €; aule adeguate 80% / 60%; fuori corso 15% / 30%.</p>
    <div class="note"><strong>Abbandoni.</strong> AlmaLaurea intervista i <em>laureati</em>: chi abbandona non entra nel campione,
    quindi il tasso di abbandono non è calcolabile da questa fonte. Va preso dal cruscotto ANVUR/MUR.
    Il dato «fuori corso» è mostrato come proxy della regolarità degli studi.</div>

    <h3>7 · Che cosa non misura</h3>
    <ul>
      <li>Qualità della ricerca (citazioni, progetti, ANVUR/VQR).</li>
      <li>Qualità della didattica (valutazioni studenti, tasso di superamento, occupabilità).</li>
      <li>Merito individuale dei docenti: l'analisi è aggregata e non produce giudizi sulle persone.</li>
      <li>Il numero di studenti per docente: richiederebbe i dati di iscrizione, non presenti nelle pagine dei corsi.</li>
    </ul>

    <h3>8 · Fonti e riproducibilità</h3>
    <ul>
      <li><span class="mono">corsi.unibo.it/&lt;livello&gt;/&lt;corso&gt;/docenti</span> — elenco e ruolo dei docenti.</li>
      <li><span class="mono">unibo.it/sitoweb/&lt;docente&gt;/cv</span> — sezione Formazione del curriculum.</li>
      <li><span class="mono">unibo.it/sitoweb/&lt;docente&gt;</span> — qualifica, dipartimento, SSD; “Nota biografica” come fallback.</li>
      <li><span class="mono">statistiche.almalaurea.it/universita/statistiche/trasparenza?codicione=…</span> — esiti occupazionali, retribuzione, aule, soddisfazione.</li>
      <li><span class="mono">almalaurea.it</span> — scheda profilo del corso per laureati in corso / fuori corso.</li>
    </ul>
    <p>Lo scraper (<span class="mono">scraper/unibo_scraper.py</span>) salva una cache locale delle pagine, un database SQLite
    e il JSON che alimenta questo sito. Per aggiungere un ateneo basta estendere il parser e la lista dei corsi:
    lo schema dati è già multi-ateneo.</p>

    <h3>9 · Come leggere il verdetto</h3>
    <table class="metric-table">
      <thead><tr><th>Indicatore</th><th>Contenuto</th><th>Moderato</th><th>Alto</th><th>Critico</th></tr></thead>
      <tbody>
        <tr><td>Inbreeding</td><td class="mono">&lt;25%</td><td class="mono">25–40%</td><td class="mono">40–55%</td><td class="mono">&gt;55%</td></tr>
        <tr><td>Quota contratti</td><td class="mono">&lt;15%</td><td class="mono">15–30%</td><td class="mono">30–45%</td><td class="mono">&gt;45%</td></tr>
        <tr><td>Contratti / associati</td><td class="mono">&lt;0,5</td><td class="mono">0,5–1</td><td class="mono">1–2</td><td class="mono">&gt;2</td></tr>
        <tr><td>Indice di fragilità</td><td class="mono">&lt;25</td><td class="mono">25–40</td><td class="mono">40–55</td><td class="mono">&gt;55</td></tr>
      </tbody>
    </table>
    <p style="margin-top:34px"><a class="backlink" href="#/">← Torna alla panoramica</a></p>
  </div>`;
}

/* ---------------- router ---------------- */
function route() {
  const h = location.hash.replace(/^#\/?/, '');
  const parts = h.split('/').filter(Boolean);
  if (parts[0] === 'ateneo' && parts[1] != null) return renderUniversity(Number(parts[1]));
  if (parts[0] === 'corso' && parts[1] != null) return renderCourse(parts[1]);
  if (parts[0] === 'atenei') return renderUniversities();
  if (parts[0] === 'metodo') return renderMethod();
  return renderHome();
}

window.addEventListener('hashchange', () => { route(); window.scrollTo({ top: 0, behavior: 'instant' }); });

$('#topmeta').innerHTML = `${ALL_COURSES.length} corsi · ${it.format(TOTAL_TEACHERS)} docenti<br/>agg. ${new Date(DATA.generatedAt).toLocaleDateString('it-IT')}`;
$('#footmeta').textContent = `${ALL_COURSES.length} corsi · ${DATA.universities.length} atenei · ${it.format(TOTAL_TEACHERS)} docenti unici`;

route();
setTimeout(() => $('#loading').classList.add('hide'), 150);
