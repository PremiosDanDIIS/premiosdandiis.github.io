/**
 * La estatuilla: figura sentada ante su portátil, con las manos entrelazadas bajo la
 * barbilla, sobre peana lacada con placa grabada. Todo se modela con primitivas.
 *
 * Su orientación la gobierna un sistema de segundo orden subamortiguado
 *     θ'' = ωn² (r − θ) − 2 ζ ωn θ'
 * con ζ = 0,30 y ωn = 6 rad/s. Arrastrarla equivale a un escalón; pulsarla, a un impulso.
 */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const ZETA = 0.3;
const WN = 6;
const YAW_EQ = -0.38;   // vista de tres cuartos
const PITCH_EQ = 0.04;
const TAU = Math.PI * 2;

export function iniciarEstatuilla(canvas, { onTelemetria, leyenda = 'DanDIIS' } = {}) {
  const reducido = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const escena = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const sala = new RoomEnvironment();
  escena.environment = pmrem.fromScene(sala, 0.04).texture;
  escena.environmentIntensity = 0.9;
  sala.dispose?.();
  pmrem.dispose();

  const camara = new THREE.PerspectiveCamera(28, 1, 0.1, 60);
  const mirada = new THREE.Vector3(0, -0.05, 0);

  /* ── Luces ── */
  const foco = new THREE.SpotLight(0xffefd2, 120, 30, Math.PI / 10, 0.65, 1.3);
  foco.position.set(1.4, 8.5, 3.6);
  foco.target.position.set(0, 0, 0);
  escena.add(foco, foco.target);

  const contra = new THREE.DirectionalLight(0xffd690, 1.6);
  contra.position.set(-3.5, 2.5, -4);
  escena.add(contra);

  /* ── Materiales ── */
  const oro = new THREE.MeshPhysicalMaterial({
    color: 0xf3c662, metalness: 1, roughness: 0.2, clearcoat: 0.35, clearcoatRoughness: 0.2,
  });
  const laca = new THREE.MeshPhysicalMaterial({
    color: 0x0f0d0a, metalness: 0.25, roughness: 0.42, clearcoat: 1, clearcoatRoughness: 0.1, envMapIntensity: 0.45,
  });

  const satinado = new THREE.MeshPhysicalMaterial({
    color: 0xe0b259, metalness: 1, roughness: 0.36, clearcoat: 0.15, clearcoatRoughness: 0.4,
  });

  /* ── Geometría ── */
  const pivote = new THREE.Group();
  escena.add(pivote);
  const { grupo: trofeo, alto: altoTotal } = construirEstatuilla({ oro, satinado, laca, leyenda });
  pivote.add(trofeo);
  trofeo.position.y = -altoTotal / 2 - 0.05;

  /* ── Polvo en suspensión bajo el foco ── */
  const puntoTex = texturaRadial([[0, 'rgba(255,255,255,1)'], [0.25, 'rgba(255,255,255,0.6)'], [1, 'rgba(255,255,255,0)']]);
  const N_POLVO = reducido ? 60 : 180;
  const polvo = crearPuntos(N_POLVO, puntoTex, 0.05);
  const pPos = polvo.geometry.attributes.position.array;
  const pCol = polvo.geometry.attributes.color.array;
  const pDatos = [];
  for (let i = 0; i < N_POLVO; i++) {
    pPos[i * 3] = (Math.random() - 0.5) * 6.4;
    pPos[i * 3 + 1] = -2.2 + Math.random() * 5;
    pPos[i * 3 + 2] = -2.5 + Math.random() * 4;
    pDatos.push({ v: 0.04 + Math.random() * 0.12, fase: Math.random() * TAU, f: 0.6 + Math.random() * 1.6, b: 0.25 + Math.random() * 0.75 });
  }
  escena.add(polvo);

  /* ── Chispas (respuesta al impulso) ── */
  const N_CHISPAS = 160;
  const chispas = crearPuntos(N_CHISPAS, puntoTex, 0.1);
  const cPos = chispas.geometry.attributes.position.array;
  const cCol = chispas.geometry.attributes.color.array;
  const cVel = new Float32Array(N_CHISPAS * 3);
  const cVida = new Float32Array(N_CHISPAS);
  escena.add(chispas);

  function estallar() {
    if (reducido) return;
    for (let i = 0; i < N_CHISPAS; i++) {
      const u = Math.random() * TAU;
      const v = Math.acos(2 * Math.random() - 1);
      const r = 2.2 + Math.random() * 3.2;
      cPos[i * 3] = (Math.random() - 0.5) * 0.6;
      cPos[i * 3 + 1] = 0.35 + (Math.random() - 0.5) * 0.8;
      cPos[i * 3 + 2] = (Math.random() - 0.5) * 0.3;
      cVel[i * 3] = Math.sin(v) * Math.cos(u) * r;
      cVel[i * 3 + 1] = Math.abs(Math.cos(v)) * r * 0.9 + 1.2;
      cVel[i * 3 + 2] = Math.sin(v) * Math.sin(u) * r * 0.6;
      cVida[i] = 0.7 + Math.random() * 0.3;
    }
  }

  /* ── Dinámica ── */
  const yaw = { th: YAW_EQ + 1.4, w: 0, base: 0 }; // entra girando: primera respuesta libre
  const pitch = { th: PITCH_EQ, w: 0 };
  const puntero = { x: 0, y: 0 };
  let arrastre = null;

  function integrar(eje, ref, dt) {
    const a = WN * WN * (ref - eje.th) - 2 * ZETA * WN * eje.w;
    eje.w += a * dt;
    eje.th += eje.w * dt;
  }

  /* ── Interacción ── */
  const reposo = () => {
    // Al soltar, vuelve a la orientación de equilibrio equivalente más próxima.
    yaw.base = TAU * Math.round((yaw.th - YAW_EQ) / TAU);
  };

  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    arrastre = { id: e.pointerId, x0: e.clientX, y0: e.clientY, t0: performance.now(), th0: yaw.th, ph0: pitch.th, ux: e.clientX, uy: e.clientY, ut: performance.now(), movido: false };
    canvas.setPointerCapture(e.pointerId);
  });

  canvas.addEventListener('pointermove', (e) => {
    if (!arrastre || e.pointerId !== arrastre.id) return;
    const dx = e.clientX - arrastre.x0;
    const dy = e.clientY - arrastre.y0;
    if (!arrastre.movido && Math.hypot(dx, dy) > 5) {
      arrastre.movido = true;
      canvas.classList.add('is-dragging');
    }
    if (!arrastre.movido) return;
    const ahora = performance.now();
    const dt = Math.max((ahora - arrastre.ut) / 1000, 1 / 240);
    const nuevoYaw = arrastre.th0 + dx * 0.012;
    const nuevoPitch = clamp(arrastre.ph0 + dy * 0.005, -0.55, 0.55);
    // Velocidad estimada (filtrada) para el lanzamiento al soltar.
    yaw.w = 0.6 * yaw.w + 0.4 * ((nuevoYaw - yaw.th) / dt);
    pitch.w = 0.6 * pitch.w + 0.4 * ((nuevoPitch - pitch.th) / dt);
    yaw.th = nuevoYaw;
    pitch.th = nuevoPitch;
    arrastre.ut = ahora;
  });

  const soltar = (e) => {
    if (!arrastre || e.pointerId !== arrastre.id) return;
    const fueClic = !arrastre.movido && performance.now() - arrastre.t0 < 400 && e.type === 'pointerup';
    canvas.classList.remove('is-dragging');
    arrastre = null;
    if (fueClic) {
      impulso(e.clientX);
    } else {
      yaw.w = clamp(yaw.w, -22, 22);
      pitch.w = clamp(pitch.w, -6, 6);
      reposo();
    }
  };
  canvas.addEventListener('pointerup', soltar);
  canvas.addEventListener('pointercancel', soltar);

  function impulso(clientX) {
    const r = canvas.getBoundingClientRect();
    const lado = clientX == null ? 1 : (clientX < r.left + r.width / 2 ? 1 : -1);
    yaw.w += lado * 11;
    pitch.w -= 1.2;
    estallar();
  }

  canvas.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); impulso(null); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); yaw.w -= 4; }
    else if (e.key === 'ArrowRight') { e.preventDefault(); yaw.w += 4; }
  });

  window.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    puntero.x = (e.clientX / window.innerWidth) * 2 - 1;
    puntero.y = (e.clientY / window.innerHeight) * 2 - 1;
  }, { passive: true });

  /* ── Tamaño ── */
  function ajustar() {
    const { width, height } = canvas.getBoundingClientRect();
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    camara.aspect = width / height;
    const tanMedio = Math.tan(THREE.MathUtils.degToRad(camara.fov / 2));
    const dV = 3.55 / 2 / tanMedio;
    const dH = 2.5 / 2 / (tanMedio * camara.aspect);
    const d = Math.max(dV, dH);
    camara.position.set(0, d * 0.11, d);
    camara.lookAt(mirada);
    camara.updateProjectionMatrix();
  }
  new ResizeObserver(ajustar).observe(canvas);
  ajustar();

  /* ── Bucle ── */
  const color = new THREE.Color();
  const oroPolvo = new THREE.Color(0xf6d79a);
  const oroChispa = new THREE.Color(0xffd27a);
  let visible = true, enPantalla = true, rafId = 0, tPrevio = 0, tTele = 0, primerCuadro = true;

  function cuadro(tms) {
    rafId = 0;
    const t = tms / 1000;
    const dt = Math.min(t - tPrevio, 1 / 20);
    tPrevio = t;

    // Referencias: equilibrio + seguimiento suave del cursor + leve vaivén.
    const vaiven = reducido ? 0 : 0.06 * Math.sin(t * 0.45);
    const refYaw = yaw.base + YAW_EQ + puntero.x * 0.26 + vaiven;
    const refPitch = PITCH_EQ + puntero.y * 0.09;

    if (!arrastre || !arrastre.movido) {
      const n = Math.max(1, Math.ceil(dt / (1 / 240)));
      const h = dt / n;
      for (let i = 0; i < n; i++) {
        integrar(yaw, refYaw, h);
        integrar(pitch, refPitch, h);
      }
    }
    pivote.rotation.set(pitch.th, yaw.th, 0, 'YXZ');

    // Polvo: cae despacio y solo brilla dentro del haz.
    for (let i = 0; i < N_POLVO; i++) {
      const d = pDatos[i];
      if (!reducido) {
        pPos[i * 3 + 1] -= d.v * dt;
        pPos[i * 3] += Math.sin(t * 0.3 + d.fase) * 0.02 * dt;
        if (pPos[i * 3 + 1] < -2.3) pPos[i * 3 + 1] = 2.8;
      }
      const x = pPos[i * 3];
      const haz = Math.exp(-(x * x) / 1.6);
      const brillo = d.b * haz * (0.55 + 0.45 * Math.sin(t * d.f + d.fase)) * 0.9;
      color.copy(oroPolvo).multiplyScalar(brillo);
      pCol[i * 3] = color.r; pCol[i * 3 + 1] = color.g; pCol[i * 3 + 2] = color.b;
    }
    polvo.geometry.attributes.position.needsUpdate = true;
    polvo.geometry.attributes.color.needsUpdate = true;

    // Chispas
    let vivas = false;
    for (let i = 0; i < N_CHISPAS; i++) {
      if (cVida[i] <= 0) continue;
      vivas = true;
      cVel[i * 3 + 1] -= 4.2 * dt;
      const roz = 1 - 1.1 * dt;
      cVel[i * 3] *= roz; cVel[i * 3 + 1] *= roz; cVel[i * 3 + 2] *= roz;
      cPos[i * 3] += cVel[i * 3] * dt;
      cPos[i * 3 + 1] += cVel[i * 3 + 1] * dt;
      cPos[i * 3 + 2] += cVel[i * 3 + 2] * dt;
      cVida[i] = Math.max(0, cVida[i] - dt / 1.7);
      const k = Math.pow(cVida[i], 1.4) * 1.6;
      color.copy(oroChispa).multiplyScalar(k);
      cCol[i * 3] = color.r; cCol[i * 3 + 1] = color.g; cCol[i * 3 + 2] = color.b;
    }
    if (vivas) {
      chispas.geometry.attributes.position.needsUpdate = true;
      chispas.geometry.attributes.color.needsUpdate = true;
    }

    renderer.render(escena, camara);

    if (primerCuadro) {
      primerCuadro = false;
      canvas.classList.add('is-ready');
    }
    if (onTelemetria && t - tTele > 0.1) {
      tTele = t;
      onTelemetria(THREE.MathUtils.radToDeg(yaw.th - refYaw));
    }
    programar();
  }

  function programar() {
    if (!rafId && visible && enPantalla) {
      rafId = requestAnimationFrame(cuadro);
    }
  }

  new IntersectionObserver(([entrada]) => {
    enPantalla = entrada.isIntersecting;
    if (enPantalla) { tPrevio = performance.now() / 1000; programar(); }
  }).observe(canvas);

  document.addEventListener('visibilitychange', () => {
    visible = document.visibilityState === 'visible';
    if (visible) { tPrevio = performance.now() / 1000; programar(); }
  });

  tPrevio = performance.now() / 1000;
  programar();

  return { impulso: () => impulso(null) };
}

/* ── Utilidades ───────────────────────────────────────────────────────── */

function clamp(v, a, b) { return Math.min(b, Math.max(a, v)); }

function texturaRadial(paradas, tam = 128) {
  const c = document.createElement('canvas');
  c.width = c.height = tam;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(tam / 2, tam / 2, 0, tam / 2, tam / 2, tam / 2);
  for (const [p, col] of paradas) grad.addColorStop(p, col);
  g.fillStyle = grad;
  g.fillRect(0, 0, tam, tam);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function crearPuntos(n, mapa, tam) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  const mat = new THREE.PointsMaterial({
    size: tam, map: mapa, vertexColors: true, transparent: true, depthWrite: false,
    blending: THREE.AdditiveBlending, sizeAttenuation: true,
  });
  const p = new THREE.Points(geo, mat);
  p.frustumCulled = false;
  return p;
}

/* ── Modelo ───────────────────────────────────────────────────────────── */

const ARRIBA = new THREE.Vector3(0, 1, 0);
const v3 = (x, y, z) => new THREE.Vector3(x, y, z);

/** Cápsula entre dos puntos: extremidades y travesaños. */
function miembro(a, b, radio, mat) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const m = new THREE.Mesh(new THREE.CapsuleGeometry(radio, dir.length(), 10, 28), mat);
  m.position.copy(a).addScaledVector(dir, 0.5);
  m.quaternion.setFromUnitVectors(ARRIBA, dir.normalize());
  return m;
}

/** Extremidad troncocónica con extremos redondeados (r1 en a, r2 en b). */
function miembroCono(a, b, r1, r2, mat) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const g = new THREE.Group();
  const cono = new THREE.Mesh(new THREE.CylinderGeometry(r2, r1, dir.length(), 32, 1, true), mat);
  cono.position.copy(a).addScaledVector(dir, 0.5);
  cono.quaternion.setFromUnitVectors(ARRIBA, dir.clone().normalize());
  g.add(cono, esfera(a, [r1, r1, r1], mat), esfera(b, [r2, r2, r2], mat));
  return g;
}

function esfera(pos, escala, mat) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 28), mat);
  m.position.copy(pos);
  m.scale.set(...escala);
  return m;
}

function caja(tam, pos, mat) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(...tam), mat);
  m.position.copy(pos);
  return m;
}

function barra(a, b, radio, mat) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const m = new THREE.Mesh(new THREE.CylinderGeometry(radio, radio, dir.length(), 20), mat);
  m.position.copy(a).addScaledVector(dir, 0.5);
  m.quaternion.setFromUnitVectors(ARRIBA, dir.normalize());
  return m;
}

/**
 * Figura sentada a una mesa, con el portátil abierto, sobre peana cilíndrica.
 * Origen en la base de la peana; la figura mira hacia +z.
 */
function construirEstatuilla({ oro, satinado, laca, leyenda }) {
  const g = new THREE.Group();
  const add = (...m) => { g.add(...m); };

  /* Peana */
  const ALTO_PEANA = 0.77;
  const reborde = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.82, 0.12, 128), laca);
  reborde.position.y = 0.06;
  const cuerpo = new THREE.Mesh(new THREE.CylinderGeometry(0.74, 0.74, 0.62, 128), laca);
  cuerpo.position.y = 0.12 + 0.31;
  const tapa = new THREE.Mesh(new THREE.CylinderGeometry(0.715, 0.74, 0.03, 128), laca);
  tapa.position.y = 0.755;
  const filete = (radio, y, grosor) => {
    const m = new THREE.Mesh(new THREE.TorusGeometry(radio, grosor, 12, 160), oro);
    m.rotation.x = Math.PI / 2;
    m.position.y = y;
    return m;
  };
  const placa = crearPlaca(leyenda);
  placa.position.y = 0.43;
  add(reborde, cuerpo, tapa, filete(0.74, 0.74, 0.016), filete(0.805, 0.12, 0.012), placa);

  /* Silla */
  const ySilla = 1.4;
  add(caja([0.66, 0.05, 0.52], v3(0, ySilla, -0.16), satinado));
  for (const x of [-0.29, 0.29]) {
    for (const z of [-0.38, 0.06]) add(barra(v3(x, ALTO_PEANA, z), v3(x, ySilla - 0.02, z), 0.022, satinado));
    add(barra(v3(x, ySilla, -0.4), v3(x, 2.02, -0.4), 0.022, satinado));          // respaldo
    add(barra(v3(x, 1.02, -0.38), v3(x, 1.02, 0.06), 0.013, satinado));            // travesaños
  }
  add(caja([0.64, 0.2, 0.035], v3(0, 1.9, -0.4), satinado));

  /* Mesa */
  const yMesa = 1.7;
  const ESPESOR = 0.045;
  add(caja([1.42, ESPESOR, 0.56], v3(0, yMesa, 0.3), satinado));
  for (const x of [-0.64, 0.64]) add(barra(v3(x, ALTO_PEANA, 0.3), v3(x, yMesa - ESPESOR / 2, 0.3), 0.02, satinado));

  /* Portátil: base sobre la mesa y pantalla abierta (vemos su dorso) */
  const yTeclado = yMesa + ESPESOR / 2;
  add(caja([0.66, 0.022, 0.4], v3(0, yTeclado + 0.011, 0.3), satinado));
  const bisagra = new THREE.Group();
  bisagra.position.set(0, yTeclado + 0.022, 0.5);
  bisagra.rotation.x = 0.22;
  const pantalla = caja([0.66, 0.42, 0.018], v3(0, 0.21, 0.009), oro);
  const logo = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.004, 40), laca);
  logo.rotation.x = Math.PI / 2;
  logo.position.set(0, 0.23, 0.02);
  bisagra.add(pantalla, logo);
  add(bisagra);

  /* Figura */
  // Pelvis y piernas
  add(miembro(v3(-0.12, 1.52, -0.17), v3(0.12, 1.52, -0.17), 0.14, oro));
  for (const s of [-1, 1]) {
    add(miembroCono(v3(0.125 * s, 1.52, -0.12), v3(0.105 * s, 1.52, 0.4), 0.105, 0.082, oro));  // muslo
    add(miembroCono(v3(0.105 * s, 1.52, 0.4), v3(0.095 * s, 0.86, 0.42), 0.08, 0.06, oro));     // pierna
    const zapato = esfera(v3(0.1 * s, 0.81, 0.47), [0.058, 0.045, 0.11], oro);
    add(zapato);
  }

  // Torso (americana): perfil de revolución, ensanchado en los hombros e inclinado hacia la mesa.
  const INCL = 0.18;
  const perfil = [
    [0, -0.02], [0.15, 0], [0.152, 0.12], [0.16, 0.32], [0.172, 0.52], [0.183, 0.68],
    [0.186, 0.76], [0.165, 0.84], [0.11, 0.895], [0.05, 0.915], [0, 0.92],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  const torso = new THREE.Group();
  torso.position.set(0, 1.5, -0.17);
  torso.rotation.x = INCL;
  const tronco = new THREE.Mesh(new THREE.LatheGeometry(perfil, 64), oro);
  tronco.scale.set(2.02, 1, 1.1);
  torso.add(tronco);
  add(torso);
  const enTorso = (x, y) => v3(x, 1.5 + y * Math.cos(INCL), -0.17 + y * Math.sin(INCL));

  // Corbata: una lengüeta estrecha sobre el pecho, en oro satinado.
  const corbata = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.046, 0.42, 4, 1).rotateY(Math.PI / 4), satinado);
  corbata.scale.set(1, 1, 0.35);
  const soporteCorbata = new THREE.Group();
  soporteCorbata.position.copy(enTorso(0, 0.62));
  soporteCorbata.rotation.x = INCL;
  corbata.position.z = 0.19;
  soporteCorbata.add(corbata);
  add(soporteCorbata);

  // Cuello y cabeza, ligeramente inclinada hacia el portátil
  add(miembroCono(enTorso(0, 0.84), v3(0, 2.5, 0.03), 0.07, 0.058, oro));
  const cabeza = new THREE.Group();
  cabeza.position.set(0, 2.62, 0.05);
  cabeza.rotation.x = 0.3;
  cabeza.add(
    esfera(v3(0, 0.01, -0.01), [0.132, 0.16, 0.152], oro),           // cráneo
    esfera(v3(0, -0.06, 0.035), [0.108, 0.115, 0.118], oro),         // mandíbula
    esfera(v3(0, 0.05, -0.03), [0.138, 0.13, 0.15], oro),            // pelo
  );
  add(cabeza);

  // Brazos: codos sobre el portátil, manos entrelazadas bajo la barbilla
  for (const s of [-1, 1]) {
    const hombro = enTorso(0.33 * s, 0.77);
    const codo = v3(0.25 * s, 1.8, 0.21);
    const muneca = v3(0.065 * s, 2.3, 0.17);
    add(esfera(hombro, [0.095, 0.09, 0.1], oro));
    add(miembroCono(hombro, codo, 0.088, 0.07, oro));
    add(miembroCono(codo, muneca, 0.068, 0.05, oro));
    add(esfera(v3(0.035 * s, 2.345, 0.18), [0.056, 0.074, 0.05], oro));    // mano
  }
  add(miembro(v3(0, 2.36, 0.19), v3(0, 2.43, 0.17), 0.026, oro));           // dedos

  /* Sombra de contacto */
  const sombra = new THREE.Mesh(
    new THREE.PlaneGeometry(3.4, 3.4),
    new THREE.MeshBasicMaterial({ map: texturaRadial([[0, 'rgba(0,0,0,0.55)'], [0.45, 'rgba(0,0,0,0.18)'], [1, 'rgba(0,0,0,0)']]), transparent: true, depthWrite: false }),
  );
  sombra.rotation.x = -Math.PI / 2;
  sombra.position.y = 0.002;
  add(sombra);

  return { grupo: g, alto: 2.81 };
}

function crearPlaca(leyenda) {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 320;
  const g = c.getContext('2d');
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;

  const dibujar = () => {
    const grad = g.createLinearGradient(0, 0, 0, c.height);
    grad.addColorStop(0, '#f6dc9c');
    grad.addColorStop(0.5, '#e2bb68');
    grad.addColorStop(1, '#c69a4c');
    g.fillStyle = grad;
    g.fillRect(0, 0, c.width, c.height);
    g.strokeStyle = 'rgba(60, 40, 10, 0.55)';
    g.lineWidth = 4;
    g.strokeRect(18, 18, c.width - 36, c.height - 36);
    g.fillStyle = '#3a2a10';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = '400 112px "Instrument Serif", Georgia, serif';
    if ('letterSpacing' in g) g.letterSpacing = '10px';
    g.fillText(leyenda, c.width / 2, c.height / 2 + 6);
    tex.needsUpdate = true;
  };
  dibujar();
  document.fonts?.load('112px "Instrument Serif"').then(dibujar).catch(() => {});

  // Arco de cilindro que abraza el frente de la peana (r = 0,74).
  const geo = new THREE.CylinderGeometry(0.746, 0.746, 0.2, 48, 1, true, -0.43, 0.86);
  const mat = new THREE.MeshStandardMaterial({ map: tex, metalness: 0.85, roughness: 0.32 });
  return new THREE.Mesh(geo, mat);
}
