/**
 * Confeti dorado, discreto, para celebrar una propuesta registrada.
 */
const COLORES = ['#f3dca0', '#d4af66', '#b98f45', '#efe8da', '#e6c27a'];
const reducido = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

let lienzo, ctx, piezas = [], animando = false, ultimo = 0;

export function lanzarConfeti(x, y, cantidad = 70) {
  if (reducido) return;
  lienzo ??= document.getElementById('confeti');
  if (!lienzo) return;
  ctx ??= lienzo.getContext('2d');
  ajustar();

  for (let i = 0; i < cantidad; i++) {
    const ang = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 0.9;
    const vel = 260 + Math.random() * 420;
    piezas.push({
      x, y,
      vx: Math.cos(ang) * vel,
      vy: Math.sin(ang) * vel,
      w: 4 + Math.random() * 5,
      h: 7 + Math.random() * 8,
      rot: Math.random() * Math.PI,
      vrot: (Math.random() - 0.5) * 14,
      bal: Math.random() * Math.PI * 2,
      color: COLORES[(Math.random() * COLORES.length) | 0],
      vida: 1,
      dur: 1.6 + Math.random() * 1.1,
    });
  }
  if (!animando) {
    animando = true;
    ultimo = performance.now();
    requestAnimationFrame(paso);
  }
}

function ajustar() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = window.innerWidth, h = window.innerHeight;
  if (lienzo.width !== w * dpr || lienzo.height !== h * dpr) {
    lienzo.width = w * dpr;
    lienzo.height = h * dpr;
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function paso(t) {
  const dt = Math.min((t - ultimo) / 1000, 1 / 30);
  ultimo = t;
  ctx.clearRect(0, 0, lienzo.width, lienzo.height);

  for (const p of piezas) {
    p.vy += 900 * dt;                 // gravedad
    p.vx *= 1 - 1.6 * dt;             // rozamiento del aire
    p.vy *= 1 - 1.2 * dt;
    p.bal += dt * 6;
    p.x += (p.vx + Math.sin(p.bal) * 30) * dt;
    p.y += p.vy * dt;
    p.rot += p.vrot * dt;
    p.vida -= dt / p.dur;

    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, p.vida * 1.6));
    ctx.translate(p.x, p.y);
    ctx.rotate(p.rot);
    ctx.scale(1, Math.cos(p.bal));    // efecto de giro sobre sí mismo
    ctx.fillStyle = p.color;
    ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
    ctx.restore();
  }
  piezas = piezas.filter((p) => p.vida > 0 && p.y < window.innerHeight + 40);

  if (piezas.length) requestAnimationFrame(paso);
  else {
    animando = false;
    ctx.clearRect(0, 0, lienzo.width, lienzo.height);
  }
}
