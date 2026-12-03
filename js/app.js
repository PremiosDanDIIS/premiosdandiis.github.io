/**
 * Interfaz: categorías, propuestas, formularios y pequeños detalles.
 * Todo el texto que procede de los usuarios se inserta con textContent (nunca innerHTML).
 *
 * Acceso, según la clave que acepte el servidor:
 *   - sin clave: solo la parte pública y un aviso de acceso restringido;
 *   - comité (data-comite): categorías clásicas y formulario. No ve las propuestas ajenas;
 *   - administración (data-admin): además, todas las propuestas y nominaciones.
 * El contenido reservado llega en la respuesta del servidor; la página no lo contiene.
 */
import { CONFIG } from './config.js';
import * as api from './api.js';
import { lanzarConfeti } from './confeti.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

const AUTOR_LS = 'dandiis.autor';
const reducido = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const estado = {
  rol: '',                 // '' | 'comite' | 'admin'
  items: [],               // propuestas (solo con rol admin)
  total: 0,                // número de propuestas (lo único que ve el comité)
  clasicas: [],            // categorías clásicas (las envía el servidor con la clave)
  sugerencias: [],
  fase: 'cargando',        // 'cargando' | 'listo' | 'bloqueado' | 'error'
  codigoError: '',
  errorRefresco: false,
  orden: 'nominaciones',
  abiertas: new Set(),     // tarjetas con la lista de nominaciones desplegada
  recientes: new Set(),    // elementos recién creados (se resaltan una vez)
  cargadoEn: 0,
};
let idx = indexar([]);
const esAdmin = () => estado.fase === 'listo' && estado.rol === 'admin';

/** Categorías clásicas que admiten nominaciones (la calculada no). */
function nominables() {
  return estado.clasicas.filter((c) => !c.calculado);
}

/* ══════════════════════════════════════════════════════════════════════
   Arranque
   ══════════════════════════════════════════════════════════════════════ */

export function iniciarApp() {
  rellenarTextosFijos();
  iniciarNavegacion();
  iniciarAparicion();
  iniciarBrilloTarjetas();
  iniciarPestanas();
  iniciarContadores();
  iniciarSugerencias();
  iniciarFormularios();
  iniciarListado();
  iniciarAcceso();

  renderTodo();
  cargar();

  // Solo la vista de administración se actualiza sola: el comité no ve propuestas.
  setInterval(() => {
    if (document.visibilityState === 'visible' && esAdmin()) cargar();
  }, Math.max(30, CONFIG.REFRESCO_S) * 1000);

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && esAdmin() && Date.now() - estado.cargadoEn > 60_000) cargar();
  });
}

export function romano(n) {
  const tabla = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
  let s = '';
  for (const [v, r] of tabla) while (n >= v) { s += r; n -= v; }
  return s;
}

function rellenarTextosFijos() {
  $$('[data-edicion]').forEach((n) => { n.textContent = `${romano(CONFIG.EDICION)} edición`; });
  $$('[data-anio]').forEach((n) => { n.textContent = String(CONFIG.ANIO); });
  const ed = $('[data-cifra="ediciones"]');
  if (ed) ed.textContent = String(CONFIG.EDICIONES_CELEBRADAS);
  $$('[data-modo-local]').forEach((n) => { n.hidden = api.modo !== 'local'; });

  const cena = fechaLocal(CONFIG.FECHA_CENA);
  if (!cena) {
    $$('[data-fecha-cena]').forEach((n) => { n.textContent = String(CONFIG.ANIO); });
    return;
  }
  const vispera = new Date(cena.getFullYear(), cena.getMonth(), cena.getDate() - 1);
  const diaMes = (d) => d.toLocaleDateString('es-ES', { day: 'numeric', month: 'long' });
  $$('[data-fecha-cena]').forEach((n) => { n.textContent = diaMes(cena); });
  const textos = { plazo: `Hasta el ${diaMes(vispera)}`, vispera: diaMes(vispera), cena: diaMes(cena) };
  $$('[data-cuando]').forEach((n) => { n.textContent = textos[n.dataset.cuando] ?? n.textContent; });

  const cuenta = $('#cuenta-atras');
  if (cuenta) {
    const dias = Math.round((inicioDia(cena) - inicioDia(new Date())) / 86_400_000);
    cuenta.textContent =
      dias > 1 ? `Faltan ${dias} días para la cena.` :
      dias === 1 ? 'La cena es mañana. Último día de plazo.' :
      dias === 0 ? 'La cena es hoy. El plazo, por tanto, ha concluido.' :
      'La cena ya se celebró. Las propuestas quedan para la historia.';
    cuenta.hidden = false;
  }
}

/** 'AAAA-MM-DD' (opcionalmente con hora) → fecha local, o null. */
function fechaLocal(texto) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(texto || ''));
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isNaN(d.getTime()) ? null : d;
}

/* ══════════════════════════════════════════════════════════════════════
   Datos
   ══════════════════════════════════════════════════════════════════════ */

let cargaEnCurso = null;

function cargar({ conDialogo = false } = {}) {
  if (cargaEnCurso) return cargaEnCurso;
  const boton = $('#actualizar');
  boton?.classList.add('is-spinning');

  cargaEnCurso = (async () => {
    try {
      const datos = conDialogo ? await conClave(() => api.listar()) : await api.listar();
      estado.rol = datos.rol;
      estado.items = datos.rol === 'admin' ? datos.items.filter(esElementoValido) : [];
      estado.total = datos.rol === 'admin' ? contarPropuestas(estado.items) : datos.total;
      estado.clasicas = datos.clasicas;
      estado.sugerencias = datos.sugerencias;
      estado.fase = 'listo';
      estado.errorRefresco = false;
      estado.cargadoEn = Date.now();
    } catch (e) {
      if (e.codigo === 'clave') {
        estado.fase = 'bloqueado';
        api.guardarClave('');
        olvidarContenido();
      } else if (estado.fase === 'listo') {
        estado.errorRefresco = true;
      } else {
        estado.fase = 'error';
        estado.codigoError = e.codigo || '';
        olvidarContenido();
      }
    } finally {
      renderTodo();
      boton?.classList.remove('is-spinning');
      cargaEnCurso = null;
    }
  })();
  return cargaEnCurso;
}

function esElementoValido(i) {
  return i && typeof i.id === 'string' && ['categoria', 'candidato'].includes(i.tipo);
}

function contarPropuestas(items) {
  return items.filter((i) => i.tipo === 'categoria' || i.tipo === 'candidato').length;
}

/** Sin acceso, no se conserva nada del contenido reservado (ni en memoria ni en la página). */
function olvidarContenido() {
  estado.rol = '';
  estado.total = 0;
  estado.items = [];
  estado.clasicas = [];
  estado.sugerencias = [];
  estado.abiertas.clear();
}

function indexar(items) {
  const categorias = [];
  const candidatos = new Map();
  for (const it of items) {
    if (it.tipo === 'categoria') categorias.push(it);
    else if (it.tipo === 'candidato') {
      if (!candidatos.has(it.ref)) candidatos.set(it.ref, []);
      candidatos.get(it.ref).push(it);
    }
  }
  const validas = new Set([...nominables().map((c) => c.id), ...categorias.map((c) => c.id)]);
  for (const ref of Array.from(candidatos.keys())) if (!validas.has(ref)) candidatos.delete(ref);
  const nNominaciones = Array.from(candidatos.values()).reduce((s, l) => s + l.length, 0);
  return { categorias, candidatos, nNominaciones };
}

const candidatosDe = (id) => idx.candidatos.get(id) || [];

function puntuacion(cat) {
  return candidatosDe(cat.id).length;
}

function rankingNominaciones() {
  const tabla = new Map();
  for (const lista of idx.candidatos.values()) {
    for (const c of lista) {
      const clave = normalizar(c.titulo);
      if (!clave) continue;
      const e = tabla.get(clave) || { puntos: 0, formas: new Map() };
      e.puntos += 1;
      e.formas.set(c.titulo, (e.formas.get(c.titulo) || 0) + 1);
      tabla.set(clave, e);
    }
  }
  return Array.from(tabla.values())
    .map((e) => ({ nombre: formaMasComun(e.formas), puntos: e.puntos }))
    .sort((a, b) => b.puntos - a.puntos || a.nombre.localeCompare(b.nombre, 'es'));
}

/* ══════════════════════════════════════════════════════════════════════
   Renderizado
   ══════════════════════════════════════════════════════════════════════ */

function renderTodo() {
  idx = indexar(estado.items);
  renderAcceso();
  conservarFoco(() => {
    renderClasicas();
    renderPropuestas();
  });
  renderSelector();
  renderNombres();
  renderCifras();
  estado.recientes.clear();
}

/** Muestra el aviso de acceso restringido o, con acceso, las secciones de cada rol. */
function renderAcceso() {
  const abierto = estado.fase === 'listo';
  const admin = esAdmin();
  $$('[data-comite]').forEach((s) => { s.hidden = !abierto; });
  $$('[data-admin], [data-solo-admin]').forEach((s) => { s.hidden = !admin; });
  if (abierto && !estado.clasicas.length) $('#categorias').hidden = true;
  $('#sugerencia').hidden = !estado.sugerencias.length;

  const sesion = $('#sesion');
  sesion.hidden = !abierto || api.modo === 'local';
  $('.sesion-rol', sesion).textContent = admin ? 'Administración' : 'Comité';

  const panel = $('#acceso');
  panel.hidden = abierto;
  if (abierto) return;

  const boton = $('#acceso-entrar');
  const nota = $('#acceso-estado');
  boton.disabled = estado.fase === 'cargando';
  boton.textContent =
    estado.fase === 'cargando' ? 'Comprobando acceso…' :
    estado.fase === 'error' ? 'Reintentar' :
    'Introducir la clave del comité';
  nota.hidden = estado.fase !== 'error';
  nota.textContent = estado.codigoError === 'bloqueado'
    ? mensajeError({ codigo: 'bloqueado' })
    : 'No ha sido posible contactar con el servidor. Puede reintentarlo; si el problema persiste, cabe atribuirlo al servidor.';
}

function renderClasicas() {
  const cont = $('#clasicas');
  cont.replaceChildren(...estado.clasicas.map((c) => (c.calculado ? tarjetaCalculada(c) : tarjeta({ ...c, clasica: true }))));
}

function renderPropuestas() {
  const cont = $('#lista-propuestas');
  const resumen = $('#resumen');
  cont.setAttribute('aria-busy', String(estado.fase === 'cargando'));

  if (!esAdmin()) {
    resumen.textContent = '';
    cont.replaceChildren();
    return;
  }

  const nCat = idx.categorias.length;
  const nNom = idx.nNominaciones;
  resumen.textContent =
    `${nCat} ${nCat === 1 ? 'categoría propuesta' : 'categorías propuestas'} · ${nNom} ${nNom === 1 ? 'nominación' : 'nominaciones'}` +
    (estado.errorRefresco ? ' · no se pudo actualizar' : '');

  if (!nCat) {
    cont.replaceChildren(
      el('div', { class: 'empty-state' },
        el('p', { class: 'big' }, 'Todavía no se ha propuesto ninguna categoría.'),
        el('p', {}, 'El plazo está abierto; la inspiración, al parecer, aún no.'),
      ),
    );
    return;
  }

  const orden = [...idx.categorias].sort((a, b) =>
    estado.orden === 'nominaciones'
      ? puntuacion(b) - puntuacion(a) || fechaDe(b) - fechaDe(a)
      : fechaDe(b) - fechaDe(a),
  );
  cont.replaceChildren(
    ...orden.map((cat) =>
      tarjeta({
        id: cat.id,
        kicker: `Propuesta · ${haceCuanto(cat.fecha)}`,
        titulo: cat.titulo,
        descripcion: cat.texto,
        autor: cat.autor,
      }),
    ),
  );
}

function tarjeta({ id, kicker, titulo, descripcion, autor, clasica }) {
  if (!esAdmin()) return tarjetaComite({ id, kicker, titulo, descripcion });
  const cands = [...candidatosDe(id)].sort((a, b) => fechaDe(a) - fechaDe(b));
  const abierta = estado.abiertas.has(id) && cands.length > 0;
  const listaId = `nominaciones-${id}`;

  const art = el('article', {
    class: `award ${clasica ? 'award--clasica' : 'award--propuesta'}${abierta ? ' is-open' : ''}${estado.recientes.has(id) ? ' is-new' : ''}`,
    id: clasica ? null : `prop-${id}`,
  });
  const principal = el('div', { class: 'award-main' },
    el('p', { class: 'award-kicker' }, kicker),
    el('h3', { class: 'award-title' }, titulo),
    descripcion ? el('p', { class: 'award-desc' }, descripcion) : null,
    clasica ? null : el('p', { class: 'award-meta' }, autor ? `Propone: ${autor}` : 'Propuesta anónima'),
  );

  const alternar = el('button', {
    type: 'button',
    class: 'award-toggle',
    'aria-expanded': String(abierta),
    'aria-controls': listaId,
    'data-foco': `alternar:${id}`,
    disabled: cands.length === 0,
    onclick: () => {
      if (estado.abiertas.has(id)) estado.abiertas.delete(id);
      else estado.abiertas.add(id);
      renderTodo();
    },
  }, textoNominaciones(cands.length), el('span', { class: 'chev', 'aria-hidden': 'true' }));

  const botones = el('div', { class: 'award-buttons' }, botonNominar(id));
  principal.append(el('div', { class: 'award-actions' }, alternar, botones));
  art.append(el('div', { class: 'award-glow', 'aria-hidden': 'true' }), principal);

  if (cands.length) {
    const lista = el('ol', { class: 'nominees', id: listaId, hidden: !abierta });
    for (const c of cands) {
      lista.append(el('li', { class: `nominee${estado.recientes.has(c.id) ? ' is-new' : ''}` },
        el('div', { class: 'nominee-row' },
          el('span', { class: 'nominee-name' }, c.titulo),
        ),
        c.texto ? el('p', { class: 'nominee-why' }, c.texto) : null,
        el('p', { class: 'nominee-by' }, `${c.autor ? `— ${c.autor}` : '— Anónimo'} · ${haceCuanto(c.fecha)}`),
      ));
    }
    art.append(lista);
  }
  return art;
}

/** Tarjeta de categoría clásica para el comité: sin nominaciones a la vista. */
function tarjetaComite({ id, kicker, titulo, descripcion }) {
  return el('article', { class: 'award award--clasica' },
    el('div', { class: 'award-glow', 'aria-hidden': 'true' }),
    el('div', { class: 'award-main' },
      el('p', { class: 'award-kicker' }, kicker),
      el('h3', { class: 'award-title' }, titulo),
      descripcion ? el('p', { class: 'award-desc' }, descripcion) : null,
      el('div', { class: 'award-actions' },
        el('span', { class: 'award-reserva' }, 'Nominaciones reservadas'),
        el('div', { class: 'award-buttons' }, botonNominar(id)),
      ),
    ),
  );
}

function botonNominar(id) {
  return el('button', {
    type: 'button',
    class: 'btn-mini',
    'data-foco': `nominar:${id}`,
    onclick: () => irANominar(id),
  }, 'Nominar');
}

/** Premio sin candidaturas: se calcula a partir de todas las nominaciones. */
function tarjetaCalculada(c) {
  const art = el('article', { class: 'award award--calculado' },
    el('div', { class: 'award-glow', 'aria-hidden': 'true' }),
    el('p', { class: 'award-kicker' }, c.kicker),
    el('h3', { class: 'award-title' }, c.titulo),
    c.descripcion ? el('p', { class: 'award-desc' }, c.descripcion) : null,
  );

  if (!esAdmin()) {
    art.append(el('p', { class: 'ranking-note' }, 'El recuento se dará a conocer durante la gala. Hasta entonces, solo la organización conoce las nominaciones.'));
    return art;
  }

  const ranking = rankingNominaciones().slice(0, 5);
  if (!ranking.length) {
    art.append(el('p', { class: 'ranking-note' }, 'Sin nominaciones registradas. El premio se declara provisionalmente desierto.'));
    return art;
  }
  const max = ranking[0].puntos;
  const ol = el('ol', { class: 'ranking', 'aria-label': `Recuento provisional: ${c.kicker}` });
  ranking.forEach((r, i) => {
    const barra = el('span', { class: 'barra', 'aria-hidden': 'true' });
    barra.style.setProperty('--w', String(r.puntos / max));
    ol.append(el('li', {},
      el('span', { class: 'pos' }, `${i + 1}.`),
      el('span', { class: 'nombre', title: r.nombre }, r.nombre),
      el('span', { class: 'puntos' }, `${r.puntos}`),
      barra,
    ));
  });
  art.append(ol, el('p', { class: 'ranking-note' }, 'Recuento provisional: cada nominación suma un punto, sea cual sea la categoría.'));
  return art;
}

function textoNominaciones(n) {
  if (!n) return 'Sin nominaciones';
  return n === 1 ? '1 nominación' : `${n} nominaciones`;
}

function renderSelector() {
  const sel = $('#nom-ref');
  const actual = sel.value;
  const hijos = [el('option', { value: '', disabled: true }, 'Seleccione una categoría…')];
  if (nominables().length) {
    hijos.push(el('optgroup', { label: 'Categorías clásicas' },
      ...nominables().map((c) => el('option', { value: c.id }, `${c.kicker} ${c.titulo}`))));
  }
  if (esAdmin() && idx.categorias.length) {
    const propuestas = [...idx.categorias].sort((a, b) => a.titulo.localeCompare(b.titulo, 'es'));
    hijos.push(el('optgroup', { label: 'Propuestas de esta edición' },
      ...propuestas.map((c) => el('option', { value: c.id }, recortar(c.titulo, 80)))));
  }
  sel.replaceChildren(...hijos);
  sel.value = $$('option', sel).some((o) => o.value === actual && actual) ? actual : '';
}

function renderNombres() {
  const formas = new Map();
  for (const lista of idx.candidatos.values()) {
    for (const c of lista) {
      const k = normalizar(c.titulo);
      if (!k) continue;
      if (!formas.has(k)) formas.set(k, new Map());
      const m = formas.get(k);
      m.set(c.titulo, (m.get(c.titulo) || 0) + 1);
    }
  }
  const nombres = Array.from(formas.values()).map(formaMasComun).sort((a, b) => a.localeCompare(b, 'es'));
  $('#nombres-usados').replaceChildren(...nombres.map((n) => el('option', { value: n })));
}

const cifrasPrevias = new Map();
function renderCifras() {
  const nodo = $('[data-cifra="propuestas"]');
  if (!nodo) return;
  if (estado.fase !== 'listo') { nodo.textContent = '—'; return; }
  const valor = esAdmin() ? idx.categorias.length + idx.nNominaciones : estado.total;
  const previo = cifrasPrevias.get(nodo) ?? 0;
  cifrasPrevias.set(nodo, valor);
  if (reducido || previo === valor) { nodo.textContent = String(valor); return; }
  const t0 = performance.now();
  const dur = 900;
  const paso = (t) => {
    const k = Math.min(1, (t - t0) / dur);
    const e = 1 - Math.pow(1 - k, 3);
    nodo.textContent = String(Math.round(previo + (valor - previo) * e));
    if (k < 1) requestAnimationFrame(paso);
  };
  requestAnimationFrame(paso);
}

/* ══════════════════════════════════════════════════════════════════════
   Acciones
   ══════════════════════════════════════════════════════════════════════ */

function irANominar(id) {
  activarPestana('candidato');
  const sel = $('#nom-ref');
  sel.value = id;
  sel.closest('.field')?.classList.remove('is-invalid');
  $('#proponer').scrollIntoView({ behavior: reducido ? 'auto' : 'smooth', block: 'start' });
  setTimeout(() => $('#nom-titulo').focus({ preventScroll: true }), reducido ? 0 : 450);
}

/* ── Clave ── */

let dialogoPendiente = null;

async function conClave(fn) {
  for (let intento = 0; intento < 5; intento++) {
    try {
      return await fn();
    } catch (e) {
      if (e.codigo !== 'clave') throw e;
      const habiaClave = Boolean(api.leerClave());
      api.guardarClave('');
      const ok = await pedirClave(habiaClave);
      if (!ok) throw e;
      if (estado.fase === 'bloqueado') setTimeout(() => cargar(), 0);
    }
  }
  throw new api.ErrorApi('clave');
}

function pedirClave(incorrecta) {
  if (dialogoPendiente) return dialogoPendiente;
  const dlg = $('#dialogo-clave');
  const form = $('#form-clave');
  const input = $('#clave');
  const cancelar = $('#clave-cancelar');
  $('#clave-error').hidden = !incorrecta;
  input.value = '';

  dialogoPendiente = new Promise((resolve) => {
    const cerrar = (ok) => {
      form.removeEventListener('submit', alEnviar);
      cancelar.removeEventListener('click', alCancelar);
      dlg.removeEventListener('cancel', alCancelar);
      if (dlg.open) dlg.close();
      dialogoPendiente = null;
      resolve(ok);
    };
    const alEnviar = (ev) => {
      ev.preventDefault();
      const v = input.value.trim();
      if (!v) { input.focus(); return; }
      api.guardarClave(v);
      cerrar(true);
    };
    const alCancelar = (ev) => { ev?.preventDefault(); cerrar(false); };
    form.addEventListener('submit', alEnviar);
    cancelar.addEventListener('click', alCancelar);
    dlg.addEventListener('cancel', alCancelar);
    dlg.showModal();
    input.focus();
  });
  return dialogoPendiente;
}

function mensajeError(e) {
  switch (e && e.codigo) {
    case 'clave': return 'Se necesita la clave del comité para continuar.';
    case 'datos': return 'Revise los campos obligatorios.';
    case 'ref': return 'La categoría ya no está disponible. Actualice el listado e inténtelo de nuevo.';
    case 'saturado': return 'El servidor está recibiendo demasiadas propuestas a la vez. Espere un minuto; la inspiración colectiva tiene estos picos.';
    case 'lleno': return 'Se ha alcanzado el número máximo de propuestas. Al parecer, había mucho que premiar.';
    case 'bloqueado': return 'Demasiados intentos fallidos con la clave. Vuelva a intentarlo en unos minutos.';
    case 'cerrado': return 'El plazo de presentación ha concluido. Como establecen las bases, no habrá ampliación.';
    default: return 'No ha sido posible enviar la propuesta. Inténtelo de nuevo en unos minutos.';
  }
}

/* ══════════════════════════════════════════════════════════════════════
   Formularios
   ══════════════════════════════════════════════════════════════════════ */

function iniciarPestanas() {
  const tabs = $$('[role="tab"]');
  tabs.forEach((t, i) => {
    t.addEventListener('click', () => activarPestana(t.id.replace('tab-', ''), true));
    t.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      e.preventDefault();
      const sig = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
      activarPestana(sig.id.replace('tab-', ''), true);
    });
  });
  $$('[data-pestana]').forEach((a) => a.addEventListener('click', () => activarPestana(a.dataset.pestana)));
  new ResizeObserver(() => moverIndicador()).observe($('.tabs'));
  document.fonts?.ready.then(moverIndicador);
  moverIndicador();
}

function activarPestana(nombre, foco = false) {
  for (const t of $$('[role="tab"]')) {
    const activa = t.id === `tab-${nombre}`;
    t.setAttribute('aria-selected', String(activa));
    t.tabIndex = activa ? 0 : -1;
    $(`#${t.getAttribute('aria-controls')}`).hidden = !activa;
    if (activa && foco) t.focus();
  }
  moverIndicador();
}

function moverIndicador() {
  const activa = $('[role="tab"][aria-selected="true"]');
  const ind = $('.tabs-indicator');
  if (!activa || !ind) return;
  ind.style.width = `${activa.offsetWidth}px`;
  ind.style.transform = `translateX(${activa.offsetLeft}px)`;
}

function iniciarContadores() {
  for (const c of $$('.counter[data-para]')) enlazarContador(document.getElementById(c.dataset.para), c);
  document.addEventListener('input', (e) => {
    if (e.target instanceof Element) e.target.closest('.field')?.classList.remove('is-invalid');
  });
}

function enlazarContador(campo, contador, { conReset = true } = {}) {
  const max = Number(campo.getAttribute('maxlength')) || 0;
  const act = () => {
    const n = Array.from(campo.value).length;
    contador.textContent = `${n} / ${max}`;
    contador.classList.toggle('is-near', n > max * 0.85);
  };
  campo.addEventListener('input', act);
  if (conReset) campo.form?.addEventListener('reset', () => setTimeout(act, 0));
  act();
}

/* ── Candidaturas de una categoría nueva (hasta api.MAX_CANDIDATOS) ── */

let numCandidato = 0;

function iniciarCandidatos() {
  $('#cat-mas').addEventListener('click', () => anadirCandidato()?.querySelector('input').focus());
  $('#panel-categoria').addEventListener('reset', () => setTimeout(reiniciarCandidatos, 0));
  reiniciarCandidatos();
}

function reiniciarCandidatos() {
  $('#cat-candidatos').replaceChildren();
  anadirCandidato();
}

function anadirCandidato() {
  const lista = $('#cat-candidatos');
  if (lista.children.length >= api.MAX_CANDIDATOS) return null;
  const fila = $('#tpl-candidato').content.firstElementChild.cloneNode(true);
  const n = ++numCandidato;
  const titulo = $('[data-campo="titulo"]', fila);
  const texto = $('[data-campo="texto"]', fila);
  titulo.id = `cand-${n}-titulo`;
  texto.id = `cand-${n}-texto`;
  $('[data-etiqueta="titulo"]', fila).htmlFor = titulo.id;
  $('[data-etiqueta="texto"]', fila).htmlFor = texto.id;
  enlazarContador(texto, $('.counter', fila), { conReset: false });
  $('[data-quitar]', fila).addEventListener('click', () => {
    fila.remove();
    renumerarCandidatos();
    $('#cat-candidatos [data-campo="titulo"]')?.focus();
  });
  lista.append(fila);
  renumerarCandidatos();
  return fila;
}

function renumerarCandidatos() {
  const filas = $$('#cat-candidatos > li');
  filas.forEach((f, i) => {
    $('[data-etiqueta="titulo"]', f).textContent = filas.length > 1 ? `Candidatura ${i + 1}` : 'Candidatura';
    $('[data-quitar]', f).hidden = filas.length === 1;
  });
  $('#cat-mas').hidden = filas.length >= api.MAX_CANDIDATOS;
}

/** Candidaturas rellenas, o null si alguna está a medias (justificación sin nombre). */
function leerCandidatos(form) {
  const candidatos = [];
  let incompleta = null;
  for (const fila of $$('#cat-candidatos > li')) {
    const t = $('[data-campo="titulo"]', fila);
    const x = $('[data-campo="texto"]', fila);
    if (t.value.trim().length >= 2) candidatos.push({ titulo: t.value, texto: x.value });
    else if (t.value.trim() || x.value.trim()) {
      t.closest('.field').classList.add('is-invalid');
      incompleta ??= t;
    }
  }
  if (!incompleta) return candidatos;
  incompleta.focus();
  mostrarEstado(form.querySelector('.form-status'), 'Falta el nombre de alguna candidatura.', 'is-error');
  return null;
}

function iniciarSugerencias() {
  const boton = $('#sugerencia');
  const caja = $('#sugerencia-texto');
  const texto = $('.suggestion-text', caja);
  const usar = $('#usar-sugerencia');
  const bolsa = [];
  let actual = '';
  boton.addEventListener('click', () => {
    if (!estado.sugerencias.length) return;
    if (!bolsa.length) bolsa.push(...barajar([...estado.sugerencias]).filter((s) => s !== actual));
    if (!bolsa.length) bolsa.push(...estado.sugerencias);
    actual = bolsa.pop();
    texto.textContent = actual;
    caja.hidden = false;
    boton.textContent = 'Otra sugerencia';
  });
  usar.addEventListener('click', () => {
    const campo = $('#cat-titulo');
    campo.value = `DanDIIS ${actual.replace(/\.$/, '')}`;
    campo.dispatchEvent(new Event('input'));
    caja.hidden = true;
    boton.textContent = 'Solicitar otra sugerencia a la organización';
    campo.focus();
  });
}

function iniciarFormularios() {
  const autor = leerJSON(AUTOR_LS, '');
  $$('[data-recordar="autor"]').forEach((i) => { i.value = typeof autor === 'string' ? autor : ''; });

  iniciarCandidatos();

  const fCat = $('#panel-categoria');
  fCat.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!validar(fCat)) return;
    const candidatos = leerCandidatos(fCat);
    if (!candidatos) return;
    const f = fCat.elements;
    const datos = {
      tipo: 'categoria',
      titulo: f.titulo.value,
      texto: f.texto.value,
      candidatos,
      autor: f.autor.value,
      web: f.web.value,
    };
    await enviar(fCat, datos, (r) => {
      const n = r.items.filter((i) => i.tipo === 'candidato').length;
      const con = n ? ` con ${n} ${n === 1 ? 'candidatura' : 'candidaturas'}` : '';
      const cat = r.items.find((i) => i.tipo === 'categoria');
      if (esAdmin() && cat) {
        if (n) estado.abiertas.add(cat.id);
        return el('span', {}, `Propuesta registrada${con}. `, el('a', { href: `#prop-${cat.id}` }, 'Verla en el listado'));
      }
      return `Propuesta registrada${con}. Queda bajo custodia de la organización hasta la gala.`;
    });
  });

  const fNom = $('#panel-candidato');
  fNom.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!validar(fNom)) return;
    const f = fNom.elements;
    const datos = {
      tipo: 'candidato',
      ref: f.ref.value,
      titulo: f.titulo.value,
      texto: f.texto.value,
      autor: f.autor.value,
      web: f.web.value,
    };
    await enviar(fNom, datos, () => {
      if (esAdmin()) estado.abiertas.add(datos.ref);
      return 'Nominación registrada. Ni la persona nominada ni el resto del comité lo sabrán hasta la gala.';
    }, { conservar: ['ref'] });
  });
}

async function enviar(form, datos, exito, { conservar = [] } = {}) {
  const boton = form.querySelector('[type="submit"]');
  const salida = form.querySelector('.form-status');
  if (boton.disabled) return;
  const etiqueta = boton.textContent;
  boton.disabled = true;
  boton.textContent = 'Enviando…';
  mostrarEstado(salida, '', '');

  try {
    const r = await conClave(() => api.crear(datos));
    const mensaje = exito(r);
    if (esAdmin()) {
      for (const i of r.items) {
        estado.recientes.add(i.id);
        if (i.ref) estado.recientes.add(i.ref);
      }
      estado.items.push(...r.items.filter(esElementoValido));
    } else {
      estado.total += contarPropuestas(r.items);
    }
    if (estado.fase !== 'listo') cargar(); else renderTodo();
    guardarJSON(AUTOR_LS, (datos.autor || '').trim());

    const guardados = Object.fromEntries(conservar.map((n) => [n, form.elements[n].value]));
    const autor = form.elements.autor.value;
    form.reset();
    form.elements.autor.value = autor;
    for (const [n, v] of Object.entries(guardados)) form.elements[n].value = v;
    $$('[data-recordar="autor"]').forEach((i) => { i.value = autor; });

    mostrarEstado(salida, mensaje, 'is-ok');
    const rect = boton.getBoundingClientRect();
    lanzarConfeti(rect.left + rect.width / 2, rect.top + rect.height / 2);
  } catch (e) {
    mostrarEstado(salida, mensajeError(e), 'is-error');
  } finally {
    boton.disabled = false;
    boton.textContent = etiqueta;
  }
}

function validar(form) {
  let primero = null;
  for (const campo of form.querySelectorAll('[required]')) {
    const minimo = campo.minLength > 0 ? campo.minLength : 1;
    const ok = campo.value.trim().length >= minimo;
    campo.closest('.field')?.classList.toggle('is-invalid', !ok);
    if (!ok && !primero) primero = campo;
  }
  if (primero) {
    primero.focus();
    mostrarEstado(form.querySelector('.form-status'), 'Faltan datos obligatorios.', 'is-error');
  }
  return !primero;
}

function mostrarEstado(nodo, contenido, clase) {
  nodo.className = `form-status ${clase}`.trim();
  nodo.replaceChildren(...(contenido ? [contenido] : []));
}

/* ══════════════════════════════════════════════════════════════════════
   Listado, navegación y adornos
   ══════════════════════════════════════════════════════════════════════ */

function iniciarAcceso() {
  $('#acceso-entrar').addEventListener('click', async () => {
    if (estado.fase === 'error') {
      estado.fase = 'cargando';
      renderTodo();
      await cargar();
    } else {
      await cargar({ conDialogo: true });
    }
    if (estado.fase === 'listo') {
      const primera = $$('[data-comite]').find((s) => !s.hidden);
      primera?.scrollIntoView({ behavior: reducido ? 'auto' : 'smooth', block: 'start' });
    }
  });

  // Cerrar el acceso en este navegador (equipos compartidos, o para cambiar de clave).
  $('#sesion').addEventListener('click', () => {
    api.guardarClave('');
    olvidarContenido();
    estado.fase = 'bloqueado';
    renderTodo();
    $('#acceso').scrollIntoView({ behavior: reducido ? 'auto' : 'smooth', block: 'start' });
  });

  // Los enlaces a secciones ocultas llevan, sin acceso, al aviso; con acceso, a ninguna parte.
  document.addEventListener('click', (e) => {
    const a = e.target instanceof Element ? e.target.closest('a[href^="#"]') : null;
    if (!a) return;
    const destino = document.getElementById(decodeURIComponent(a.hash.slice(1)));
    const seccion = destino?.closest('[data-comite], [data-admin]');
    if (!seccion || !seccion.hidden) return;
    e.preventDefault();
    if (estado.fase === 'listo') return;
    $('#acceso').scrollIntoView({ behavior: reducido ? 'auto' : 'smooth', block: 'start' });
    setTimeout(() => $('#acceso-entrar').focus({ preventScroll: true }), reducido ? 0 : 450);
  });
}

function iniciarListado() {
  $('#actualizar').addEventListener('click', () => cargar());
  for (const b of $$('[data-orden]')) {
    b.addEventListener('click', () => {
      estado.orden = b.dataset.orden;
      $$('[data-orden]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      renderTodo();
    });
  }
}

function iniciarNavegacion() {
  const barra = $('#topbar');
  const alDesplazar = () => barra.classList.toggle('is-scrolled', window.scrollY > 8);
  window.addEventListener('scroll', alDesplazar, { passive: true });
  alDesplazar();

  const enlaces = new Map($$('.nav a[href^="#"]').map((a) => [a.getAttribute('href').slice(1), a]));
  const obs = new IntersectionObserver((entradas) => {
    for (const en of entradas) {
      const a = enlaces.get(en.target.id);
      if (a && en.isIntersecting) {
        enlaces.forEach((x) => x.classList.remove('is-active'));
        a.classList.add('is-active');
      }
    }
  }, { rootMargin: '-45% 0px -50% 0px' });
  $$('main > section[id]').forEach((s) => obs.observe(s));
}

function iniciarAparicion() {
  const nodos = $$('.reveal');
  if (reducido || !('IntersectionObserver' in window)) {
    nodos.forEach((n) => n.classList.add('is-visible'));
    return;
  }
  const obs = new IntersectionObserver((entradas) => {
    for (const en of entradas) {
      if (en.isIntersecting) {
        en.target.classList.add('is-visible');
        obs.unobserve(en.target);
      }
    }
  }, { rootMargin: '0px 0px -8% 0px', threshold: 0.05 });
  nodos.forEach((n) => obs.observe(n));
}

function iniciarBrilloTarjetas() {
  document.addEventListener('pointermove', (e) => {
    const t = e.target instanceof Element ? e.target.closest('.award') : null;
    if (!t) return;
    const r = t.getBoundingClientRect();
    t.style.setProperty('--mx', `${e.clientX - r.left}px`);
    t.style.setProperty('--my', `${e.clientY - r.top}px`);
  }, { passive: true });
}

let temporizadorAviso = 0;
function aviso(texto) {
  let n = $('.toast');
  if (!n) {
    n = el('div', { class: 'toast', role: 'status', 'aria-live': 'polite' });
    document.body.append(n);
  }
  n.textContent = texto;
  n.classList.add('is-visible');
  clearTimeout(temporizadorAviso);
  temporizadorAviso = setTimeout(() => n.classList.remove('is-visible'), 5000);
}

/* ══════════════════════════════════════════════════════════════════════
   Utilidades
   ══════════════════════════════════════════════════════════════════════ */

function el(tag, attrs = {}, ...hijos) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') n.addEventListener(k.slice(2), v);
    else if (k === 'class') n.className = v;
    else if (k === 'hidden') n.hidden = Boolean(v);
    else n.setAttribute(k, v === true ? '' : String(v));
  }
  for (const h of hijos.flat()) {
    if (h == null || h === false) continue;
    n.append(h instanceof Node ? h : document.createTextNode(String(h)));
  }
  return n;
}

function conservarFoco(fn) {
  const activo = document.activeElement;
  const clave = activo && activo.dataset ? activo.dataset.foco : null;
  fn();
  if (clave) {
    const nuevo = document.querySelector(`[data-foco="${CSS.escape(clave)}"]`);
    if (nuevo && !nuevo.disabled) nuevo.focus({ preventScroll: true });
  }
}

function normalizar(s) {
  return String(s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

function formaMasComun(formas) {
  return Array.from(formas.entries()).sort((a, b) => b[1] - a[1])[0][0];
}

function fechaDe(i) {
  const t = Date.parse(i.fecha);
  return Number.isNaN(t) ? 0 : t;
}

const rtf = new Intl.RelativeTimeFormat('es', { numeric: 'auto' });
function haceCuanto(fecha) {
  const t = Date.parse(fecha);
  if (Number.isNaN(t)) return 'fecha desconocida';
  const s = Math.round((t - Date.now()) / 1000);
  const a = Math.abs(s);
  if (a < 60) return 'ahora mismo';
  if (a < 3600) return rtf.format(Math.round(s / 60), 'minute');
  if (a < 86400) return rtf.format(Math.round(s / 3600), 'hour');
  if (a < 86400 * 30) return rtf.format(Math.round(s / 86400), 'day');
  return new Date(t).toLocaleDateString('es-ES', { day: 'numeric', month: 'long' });
}

function inicioDia(d) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

function recortar(s, n) {
  const a = Array.from(String(s));
  return a.length > n ? `${a.slice(0, n - 1).join('')}…` : String(s);
}

function barajar(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function leerJSON(clave, defecto) {
  try {
    const v = localStorage.getItem(clave);
    return v == null ? defecto : JSON.parse(v);
  } catch {
    return defecto;
  }
}

function guardarJSON(clave, valor) {
  try { localStorage.setItem(clave, JSON.stringify(valor)); } catch { /* sin almacenamiento */ }
}
