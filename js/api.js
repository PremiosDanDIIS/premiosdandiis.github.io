/**
 * Acceso a datos.
 *
 * - Modo remoto: Google Apps Script (apps-script/Code.gs) sobre una hoja de cálculo privada.
 *   Todas las peticiones son POST con cuerpo text/plain, de modo que el navegador no
 *   necesita una petición CORS previa y la clave nunca viaja en la URL.
 * - Modo local: localStorage. Sirve para probar la página sin backend.
 *
 * Cada elemento tiene la forma { id, fecha, tipo, ref, titulo, texto, autor }, con
 * tipo ∈ { 'categoria', 'candidato', 'apoyo' } y ref = id de la categoría (candidato)
 * o del elemento secundado (apoyo).
 *
 * Las categorías clásicas y las sugerencias no están en la web: el servidor solo las
 * envía a quien presenta una clave válida. Las propuestas, solo con la clave de
 * administración; con la del comité se pueden presentar, pero no consultar.
 */
import { CONFIG } from './config.js';

export const LIMITES = { categoria: 120, candidato: 80, texto: 400, autor: 60 };
export const MAX_CANDIDATOS = 5;
export const modo = CONFIG.ENDPOINT ? 'remoto' : 'local';

const CLAVE_LS = 'dandiis.clave';
const DATOS_LS = 'dandiis.local.v1';

export class ErrorApi extends Error {
  constructor(codigo) {
    super(codigo);
    this.codigo = codigo;
  }
}

/* ── Clave compartida ─────────────────────────────────────────────────── */

export function leerClave() {
  try { return localStorage.getItem(CLAVE_LS) || ''; } catch { return ''; }
}
export function guardarClave(valor) {
  try {
    if (valor) localStorage.setItem(CLAVE_LS, valor);
    else localStorage.removeItem(CLAVE_LS);
  } catch { /* almacenamiento no disponible: la clave se pedirá de nuevo */ }
}

/* ── API pública ──────────────────────────────────────────────────────── */

/**
 * Devuelve { rol, items, total, clasicas, sugerencias }, con rol 'admin' o 'comite'.
 * items solo llega con la clave de administración. Sin clave válida, lanza ErrorApi('clave').
 */
export async function listar() {
  if (modo === 'local') {
    const items = await local.listar();
    return { rol: 'admin', items, total: items.length, clasicas: [], sugerencias: [] };
  }
  const r = await peticion({ accion: 'listar' });
  const rol = r.rol === 'admin' ? 'admin' : 'comite';
  return {
    rol,
    items: rol === 'admin' && Array.isArray(r.items) ? r.items : [],
    total: Number.isFinite(r.total) ? r.total : 0,
    clasicas: Array.isArray(r.clasicas) ? r.clasicas.filter(esClasicaValida) : [],
    sugerencias: Array.isArray(r.sugerencias) ? r.sugerencias.filter((s) => typeof s === 'string' && s) : [],
  };
}

function esClasicaValida(c) {
  return c && typeof c.id === 'string' && typeof c.kicker === 'string' && typeof c.titulo === 'string';
}

/** Devuelve { items, visible }: los elementos creados y si ya son públicos. */
export async function crear(datos) {
  if (modo === 'local') return local.crear(datos);
  const r = await peticion({ accion: 'crear', ...datos });
  return { items: r.items || [], visible: r.visible !== false };
}

async function peticion(cuerpo) {
  let res;
  try {
    res = await fetch(CONFIG.ENDPOINT, {
      method: 'POST',
      body: JSON.stringify({ ...cuerpo, clave: leerClave() }),
      redirect: 'follow',
      cache: 'no-store',
    });
  } catch {
    throw new ErrorApi('red');
  }
  if (!res.ok) throw new ErrorApi('red');
  let datos;
  try { datos = await res.json(); } catch { throw new ErrorApi('interno'); }
  if (!datos || !datos.ok) throw new ErrorApi((datos && datos.error) || 'interno');
  return datos;
}

/* ── Limpieza común (el servidor la repite: no se confía en el cliente) ── */

// Caracteres de control, de formato bidireccional, de anchura cero y etiquetas Unicode.
const INVISIBLES = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F­​-‏‪-‮⁠-⁤⁦-⁩﻿]|[\u{E0000}-\u{E007F}]/gu;

export function limpiar(valor, max) {
  const s = String(valor ?? '').replace(INVISIBLES, '').replace(/\s+/g, ' ').trim();
  return Array.from(s).slice(0, max).join('');
}

/* ── Modo local ───────────────────────────────────────────────────────── */

const local = {
  leer() {
    try { return JSON.parse(localStorage.getItem(DATOS_LS)) || []; } catch { return []; }
  },
  escribir(items) {
    try { localStorage.setItem(DATOS_LS, JSON.stringify(items)); } catch { /* sin espacio */ }
  },
  async listar() {
    await esperar(250);
    return this.leer();
  },
  async crear(d) {
    await esperar(450);
    if (d.web) return { items: [], visible: true }; // trampa para robots
    const items = this.leer();
    const ahora = new Date().toISOString();
    const nuevos = [];
    const categorias = new Set(items.filter((i) => i.tipo === 'categoria').map((i) => i.id));

    if (d.tipo === 'categoria') {
      const titulo = limpiar(d.titulo, LIMITES.categoria);
      if (titulo.length < 3) throw new ErrorApi('datos');
      const id = nuevoId('k');
      nuevos.push({ id, fecha: ahora, tipo: 'categoria', ref: '', titulo, texto: limpiar(d.texto, LIMITES.texto), autor: limpiar(d.autor, LIMITES.autor) });
      for (const cand of (d.candidatos || []).slice(0, MAX_CANDIDATOS)) {
        const candTitulo = limpiar(cand.titulo, LIMITES.candidato);
        if (candTitulo.length >= 2) {
          nuevos.push({ id: nuevoId('n'), fecha: ahora, tipo: 'candidato', ref: id, titulo: candTitulo, texto: limpiar(cand.texto, LIMITES.texto), autor: limpiar(d.autor, LIMITES.autor) });
        }
      }
    } else if (d.tipo === 'candidato') {
      if (!categorias.has(d.ref)) throw new ErrorApi('ref');
      const titulo = limpiar(d.titulo, LIMITES.candidato);
      const texto = limpiar(d.texto, LIMITES.texto);
      if (titulo.length < 2 || texto.length < 3) throw new ErrorApi('datos');
      nuevos.push({ id: nuevoId('n'), fecha: ahora, tipo: 'candidato', ref: d.ref, titulo, texto, autor: limpiar(d.autor, LIMITES.autor) });
    } else {
      throw new ErrorApi('datos');
    }

    this.escribir([...items, ...nuevos]);
    return { items: nuevos, visible: true };
  },
};

function nuevoId(prefijo) {
  const a = new Uint8Array(6);
  crypto.getRandomValues(a);
  return prefijo + Array.from(a, (b) => b.toString(16).padStart(2, '0')).join('');
}

function esperar(ms) {
  return new Promise((r) => setTimeout(r, ms));
}
