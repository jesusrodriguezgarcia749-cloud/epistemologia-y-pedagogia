import { anotar } from "./bitacora-dia.js?v=2026123001";
// tareas.js — «Tareas» de Epistemología y Pedagogía: tareas digitales del Parcial 2 (cuentan en el
// catálogo de tareas como dig-{id}), juegos de práctica y la Arena en vivo.
// · Cuadros comparativos: en equipo (grupos/{g}/equipos/{e}/atlas/{id}) o individual (alumnos/{a}/atlas/{ind}).
// · Arena en vivo: grupos/{g}/arena/sala (la controla el docente) y .../sala/jugadores/{alumno}.
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";
import { getFirestore, doc, getDoc, getDocFromServer, setDoc, updateDoc, onSnapshot, FieldPath, collection, getDocs, query, orderBy, serverTimestamp, increment } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";
import { firebaseConfig } from "./firebase-config.js";
import { TEMAS_TAREAS, TAREAS_DIG, califica, catalogoId, CUADROS, sugerirCuadro, MIN_PALABRAS_CELDA, QUE_PARADIGMA, PARADIGMAS_OP, QUE_ORIENTA, FUENTES_NEM, DE_DONDE_NEM, ARENA, COEV, COEV_NIV, TR_VER, TR_MIN_ARG, trLente, trPuntos, PRUEBA_ID, PRUEBA_NOMBRE, varianteDe, respuestasDe, AUTORES_T4, QUIEN_AVANZA, OBSTACULOS, QUE_OBSTACULO, NEURO_OP, NEUROMITOS } from "./tareas-datos.js?v=2026120102";
import { cierreDe, prorrogaDe, estaAbierta } from "./cierre-tareas.js?v=2026120701";
import { docCuadro } from "./cuadro-word.js?v=2026110601";
import { RUTAS, sugerirRuta, MIN_SALIDA, MIN_BITACORA, bitacoraCompleta, bitacoraAvance } from "./ruta-datos.js?v=2026111002";
import { brillar, descubrir, miCielo, estadoAutor, misionPorFecha, autoresEn, recordarAlumno, olvidarAlumno, cieloLocal, encendidas, rango, TOTAL_ESTRELLAS, BRILLA, NOVA, TIPOS_PARA_ENCENDER, NOMBRE_TIPO, CLAVES_AUTOR } from "./cielo.js";
import { formacionDe, formaciones, formacionDeTarea, abiertas as inscAbiertas, equipoDe, tareasDeFormacion, enEquipo } from "./equipos.js";

const app = initializeApp(firebaseConfig), db = getFirestore(app), auth = getAuth(app);
const SESSION_KEY = 'ep_sesion_alumno';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const slug = n => n.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9\s-]/g, '').replace(/\s+/g, '-');
const lsGet = k => { try { return localStorage.getItem(k); } catch { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch { /* */ } };
const palabras = t => (String(t || '').trim().match(/\S+/g) || []).length;
const barajar = a => { const c = [...a]; for (let i = c.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [c[i], c[j]] = [c[j], c[i]]; } return c; };
const punto = t => /\.$/.test(t) ? t : t + '.';
const fechaHora = ts => { const d = ts && ts.toDate ? ts.toDate() : typeof ts === 'number' ? new Date(ts) : null; return d ? d.toLocaleString('es-MX', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : ''; };
let sesion = null; try { sesion = JSON.parse(sessionStorage.getItem(SESSION_KEY) || 'null'); } catch { sesion = null; }
// Juegos de práctica en vivo: el maestro ve en su Monitor quién entró, en qué pregunta va y el ranking del día.
// No cuenta para calificación. Se guarda en grupos/{g}/alumnos/{a}/atlas/tarea-juego-{id}.
let JUEGO = null, JUEGO_NOMBRE = '';
function reportarJuego(d) {
  if (!sesion || !JUEGO) return;
  setDoc(doc(db, 'grupos', sesion.grupoId, 'alumnos', sesion.alumnoId, 'atlas', 'tarea-juego-' + JUEGO),
    { ...d, juego: JUEGO, nombre: sesion.nombre, pinVerificado: sesion.pin, ultimoMs: Date.now(), ultimo: serverTimestamp() }, { merge: true }).catch(() => {});
}
// Preguntas que el alumno falló hoy en el juego (para «Las más falladas» del Monitor). La lista se reemplaza completa.
const textoItem = (x, html) => String(html || (x && (x.q || x.n || x.t || x.p || x.pregunta || x.nombre)) || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 180);
// Además de la pregunta, guarda la respuesta correcta (r), lo que eligió el alumno (e) y la explicación (x),
// para el resumen y el repaso de las falladas del Monitor.
const sinHTML = h => String(h || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 160);
function registrarFallo(x, html, extra = {}) {
  if (!sesion || !JUEGO) return;
  const t = textoItem(x, html); if (!t) return;
  const f = new Date().toLocaleDateString('en-CA'), k = `jv_fallos_${sesion.alumnoId}_${JUEGO}_${f}`;
  let m = {}; try { m = JSON.parse(lsGet(k) || '{}'); } catch { /* */ }
  const prev = typeof m[t] === 'number' ? { n: m[t] } : (m[t] || { n: 0 });
  m[t] = { n: (prev.n || 0) + 1, r: sinHTML(extra.r) || prev.r || '', e: sinHTML(extra.e) || prev.e || '', x: sinHTML(extra.x || (x && x.x)) || prev.x || '' };
  lsSet(k, JSON.stringify(m));
  reportarJuego({ fallosHoy: { fecha: f, l: Object.entries(m).map(([tt, o]) => ({ t: tt, n: o.n || 1, r: o.r || '', e: o.e || '', x: o.x || '' })) } });
}
const textoOpcion = (P, v) => { const o = (P && P.opciones || []).find(z => z.v === v); return o ? o.t : ''; };
// La mejor ronda del día (para el ranking en vivo): 100 puntos por acierto, o los puntos del modo reto.
function hoyDe(marca, info) {
  const f = new Date().toLocaleDateString('en-CA'), k = `jv_hoy_${JUEGO}_${f}`; let prev = -1;
  try { prev = Number(localStorage.getItem(k) || -1); } catch { /* */ }
  if (marca > prev) { try { localStorage.setItem(k, String(marca)); } catch { /* */ } return { hoy: { fecha: f, marca, ...info } }; }
  return {};
}
recordarAlumno(sesion);
// ---- Por qué no se pudo guardar: distingue «sin internet» de «tu sesión ya no es válida»
// (por ejemplo, si el maestro corrigió el nombre del alumno, su registro cambió y la sesión vieja ya no sirve).
async function diagnosticar(e) {
  const code = (e && e.code) || '';
  if (!navigator.onLine || code === 'unavailable' || code === 'deadline-exceeded') return { tipo: 'red', txt: 'Sin conexión a internet. Lo que escribiste sigue en tu teléfono; se enviará cuando regrese la señal.' };
  if (code === 'permission-denied' && sesion) {
    try {
      const s = await getDoc(doc(db, 'grupos', sesion.grupoId, 'alumnos', sesion.alumnoId));
      if (!s.exists()) return { tipo: 'sesion', txt: 'Tu maestro corrigió tu nombre en la lista y tu sesión quedó vieja. Toca «Salir y volver a entrar» y entra con tu nombre como aparece ahora y tu mismo PIN. No pierdes nada: lo que escribiste está guardado en tu teléfono.' };
      const pin = s.data().pin;
      if (String(pin) === String(sesion.pin) && pin !== sesion.pin) { sesion.pin = pin; try { sessionStorage.setItem(SESSION_KEY, JSON.stringify(sesion)); } catch { /* */ } return { tipo: 'reintentar', txt: 'Reintentando…' }; }
      if (String(pin) !== String(sesion.pin)) return { tipo: 'sesion', txt: 'Tu PIN cambió. Toca «Salir y volver a entrar» y entra con el PIN nuevo que te dé tu maestro. Lo que escribiste está guardado en tu teléfono.' };
    } catch { return { tipo: 'red', txt: 'No hay conexión con el servidor. Revisa tu internet; lo que escribiste sigue aquí.' }; }
    return { tipo: 'otro', txt: 'El servidor rechazó el guardado. Avísale a tu maestro y toma captura de esta pantalla.' };
  }
  return { tipo: 'otro', txt: `No se pudo guardar (${code || (e && e.message) || 'error'}). Revisa tu internet e inténtalo de nuevo.` };
}
const BTN_REENTRAR = '<button type="button" class="btn-at" data-reentrar>Salir y volver a entrar</button>';
document.addEventListener('click', ev => {
  if (!ev.target.closest('[data-reentrar]')) return;
  try { sessionStorage.removeItem(SESSION_KEY); } catch { /* */ } olvidarAlumno(); sesion = null; location.reload();
});
let EQS = null, GDATA = {}, ESTADO = {}, unsubGrupo = null, detener = null;
// Una tarea está cerrada si el docente la cerró o si ya pasó su fecha límite (grupos/{g}.tareasDig.{id}.cierre).
// Desde el 19 de noviembre, cada tarea cierra sola a las 23:59 del día de su clase (ver cierre-tareas.js); el docente
// puede cambiar la fecha o darle prórroga a un alumno.
const cierreEf = id => prorrogaDe(ESTADO[id], sesion && sesion.alumnoId) || cierreDe(ESTADO[id], TAREAS_DIG[id]);
const vencida = id => { const c = cierreEf(id); return !!c && Date.now() > Date.parse(c); };
const abierta = id => estaAbierta(ESTADO[id], TAREAS_DIG[id], sesion && sesion.alumnoId);
const cierreTxt = id => { const c = cierreEf(id); return c ? new Date(c).toLocaleString('es-MX', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }) : ''; };

// ======================================================= acceso y equipo
async function cargarGruposEn(sel) {
  try { const sn = await getDocs(query(collection(db, 'grupos'), orderBy('nombre'))); sel.innerHTML = '<option value="">— Elige tu grupo —</option>' + sn.docs.map(d => `<option value="${d.id}">${esc(d.data().nombre)}</option>`).join(''); }
  catch { sel.innerHTML = '<option value="">No se pudieron cargar los grupos</option>'; }
}
function formAcceso(cont, alEntrar, titulo = 'Entra con tu nombre y PIN') {
  cont.innerHTML = `<div class="ma-login cl-login"><h3>${titulo}</h3>
    <form id="cl-form"><label for="cl-grupo">Tu grupo</label><select id="cl-grupo"><option value="">Cargando grupos…</option></select>
    <label for="cl-nombre">Tu nombre completo</label><input id="cl-nombre" type="text" autocomplete="name" placeholder="Como te registró tu docente">
    <label for="cl-pin">PIN</label><input id="cl-pin" type="text" inputmode="numeric" placeholder="4 dígitos">
    <button type="submit" class="btn-at">Entrar</button><p class="ma-error" id="cl-error" hidden></p></form></div>`;
  cargarGruposEn($('#cl-grupo'));
  $('#cl-form').addEventListener('submit', async e => {
    e.preventDefault(); const err = $('#cl-error'); err.hidden = true;
    const g = $('#cl-grupo').value, n = $('#cl-nombre').value.trim(), pin = $('#cl-pin').value.trim();
    if (!g || !n || !pin) { err.textContent = 'Completa grupo, nombre y PIN.'; err.hidden = false; return; }
    try {
      const id = slug(n), s = await getDoc(doc(db, 'grupos', g, 'alumnos', id));
      if (!s.exists() || String(s.data().pin) !== pin) { err.textContent = 'No encontramos ese nombre y PIN en el grupo elegido. Verifica con tu docente.'; err.hidden = false; return; }
      sesion = { grupoId: g, alumnoId: id, nombre: s.data().nombre, pin: s.data().pin }; recordarAlumno(sesion);
      try { sessionStorage.setItem(SESSION_KEY, JSON.stringify(sesion)); } catch { /* */ }
      EQS = null; escucharGrupo(); alEntrar();
    } catch (e2) { err.textContent = 'No se pudo entrar: ' + (e2.message || e2); err.hidden = false; }
  });
}
// Los equipos van por «formaciones»: cada tarea en equipo usa una (ver equipos.js).
async function cargarEquipos(forzar) {
  if (EQS && !forzar) return;
  const [g, sn] = await Promise.all([getDoc(doc(db, 'grupos', sesion.grupoId)), getDocs(collection(db, 'grupos', sesion.grupoId, 'equipos'))]);
  GDATA = g.exists() ? g.data() : {}; EQS = sn.docs.map(d => ({ id: d.id, ...d.data() }));
}
async function equipo(tareaId) {
  try { await cargarEquipos(); } catch { return null; }
  return equipoDe(EQS, formacionDeTarea(GDATA, tareaId), sesion.alumnoId);
}
// une al alumno al equipo del código; si se pasa la tarea, el código debe ser de sus equipos
async function unirseCodigo(codigo, tareaId) {
  codigo = String(codigo || '').trim().toUpperCase();
  if (!/^[A-Z0-9]{4}$/.test(codigo)) throw new Error('El código de equipo tiene 4 letras o números.');
  await cargarEquipos(true);
  const t = EQS.find(e => (e.codigo || '').toUpperCase() === codigo);
  if (!t) throw new Error(`No hay un equipo con el código ${codigo} en tu grupo.`);
  const fid = formacionDe(t), F = formaciones(GDATA)[fid] || {};
  if (tareaId && formacionDeTarea(GDATA, tareaId) !== fid) throw new Error(`El código ${codigo} es de otros equipos («${F.nombre}»), no de los de esta tarea. Revisa el código con tu maestro.`);
  const integ = t.integrantes || [];
  if (integ.includes(sesion.alumnoId)) return t;
  if (!inscAbiertas(GDATA, fid)) throw new Error('Las inscripciones a estos equipos están cerradas. Pídele a tu maestro que te agregue.');
  if (t.max && integ.length >= t.max) throw new Error(`«${t.nombre}» ya está completo (${t.max} integrantes). Elige otro equipo.`);
  const previo = equipoDe(EQS, fid, sesion.alumnoId);   // en la misma formación solo se está en un equipo
  if (previo) { const vi = previo.integrantes || [], vn = previo.nombres || [], k = vi.indexOf(sesion.alumnoId);
    await updateDoc(doc(db, 'grupos', sesion.grupoId, 'equipos', previo.id), { integrantes: vi.filter((_, i) => i !== k), nombres: vn.filter((_, i) => i !== k), ultimoAutor: sesion.alumnoId, ultimoPin: sesion.pin }); }
  await updateDoc(doc(db, 'grupos', sesion.grupoId, 'equipos', t.id), { integrantes: [...integ, sesion.alumnoId], nombres: [...(t.nombres || []), sesion.nombre], ultimoAutor: sesion.alumnoId, ultimoPin: sesion.pin });
  await cargarEquipos(true);
  return EQS.find(e => e.id === t.id) || t;
}
// estado de cada tarea (abierta/cerrada) que pone el docente en grupos/{g}.tareasDig
function escucharGrupo() {
  if (unsubGrupo) unsubGrupo();
  if (!sesion) return;
  unsubGrupo = onSnapshot(doc(db, 'grupos', sesion.grupoId), sn => {
    ESTADO = (sn.exists() && sn.data().tareasDig) || {};
    ULT_GRUPO = sn.exists() ? sn.data() : {};
    window.dispatchEvent(new CustomEvent('estado-tareas', { detail: ULT_GRUPO }));
  }, () => {});
}
// Cada 30 s se revisa si alguna tarea llegó a su hora de cierre (sin esperar cambios en Firestore).
let ULT_GRUPO = {};
setInterval(() => { if (Object.keys(TAREAS_DIG).some(id => cierreEf(id))) window.dispatchEvent(new CustomEvent('estado-tareas', { detail: ULT_GRUPO })); }, 30000);

// ======================================================= portada: temas que se despliegan
async function estadoDe(a) {
  if (!sesion || !califica(a)) return null;
  const g = sesion.grupoId, al = sesion.alumnoId, eq = enEquipo(a) ? await equipo(a.id) : null;
  const out = { avance: '', entregado: null, cal: null };
  try { const c = await getDoc(doc(db, 'grupos', g, 'alumnos', al, 'tareas', catalogoId(a.id))); if (c.exists() && c.data().calificacion !== undefined && c.data().calificacion !== null) out.cal = c.data().calificacion; } catch { /* */ }
  try {
    if (a.tipo === 'ruta') {
      const R = RUTAS[a.id], s = await getDoc(doc(db, 'grupos', g, 'alumnos', al, 'atlas', R.ind));
      if (s.exists()) { const sg = sugerirRuta(R, s.data()); out.avance = `${sg.hechas} de ${sg.total} estaciones${bitacoraCompleta(R, s.data()) ? ' · 🎤 bitácora lista' : ''}`; out.entregado = s.data().entregado || null; }
    }
    if (a.tipo === 'cuadro') {
      const A = CUADROS[a.id], s = await getDoc(eq ? doc(db, 'grupos', g, 'equipos', eq.id, 'atlas', A.id) : doc(db, 'grupos', g, 'alumnos', al, 'atlas', A.ind));
      if (s.exists()) { out.avance = sugerirCuadro(A, s.data().celdas).detalle; out.entregado = s.data().entregado || null; }
      if (eq) { const si = await getDoc(doc(db, 'grupos', g, 'alumnos', al, 'atlas', A.ind)); // la hizo individual con prórroga
        if (si.exists() && Object.values(si.data().celdas || {}).some(v => String(v || '').trim())) { out.avance = '👤 Individual · ' + sugerirCuadro(A, si.data().celdas).detalle; out.entregado = si.data().entregado || out.entregado; } }
    }
  } catch { /* */ }
  return out;
}
function insignia(a, st) {
  if (a.tipo === 'practica') return '<span class="tq tq-practica">Práctica · sin calificación</span>';
  if (a.tipo === 'coev' || a.tipo === 'vivo') return '<span class="tq tq-practica">En vivo · en clase</span>';
  if (a.tipo === 'pronto') return '<span class="tq tq-pronto">Próximamente</span>';
  if (!st) return `<span class="tq">${abierta(a.id) ? 'Tarea' + (cierreTxt(a.id) ? ` · cierra ${esc(cierreTxt(a.id))}` : '') : '🔒 Cerrada'}</span>`;
  if (st.cal !== null) return `<span class="tq tq-cal">Calificada: <b>${st.cal}</b></span>`;
  if (st.entregado) return `<span class="tq tq-ent">Entregada ✓ ${esc(fechaHora(st.entregado.t))}</span>`;
  if (!abierta(a.id)) return '<span class="tq tq-cerr">🔒 Cerrada</span>';
  return st.avance ? '<span class="tq tq-prog">En progreso</span>' : '<span class="tq tq-pend">Pendiente</span>';
}
function tarjetaCielo() {
  const n = encendidas(cieloLocal()), R = rango(n);
  return `<a class="tq-cielo" href="laboratorio.html#constelacion">🌌 <b>Mi cielo:</b> ${n} de ${TOTAL_ESTRELLAS} estrellas · ${R.ico} ${esc(R.nombre)} <em>Ver →</em></a>`;
}
async function portada() {
  const d0 = new Date(), hoy = `${d0.getFullYear()}-${String(d0.getMonth() + 1).padStart(2, '0')}-${String(d0.getDate()).padStart(2, '0')}`;
  const actual = [...TEMAS_TAREAS].reverse().find(t => t.fecha <= hoy) || TEMAS_TAREAS[0];
  const deHoy = TEMAS_TAREAS.find(t => t.fecha === hoy), proxima = deHoy ? null : TEMAS_TAREAS.find(t => t.fecha > hoy);
  const marcaHoy = t => t === deHoy ? '<span class="tq-hoy">★ Hoy</span>' : t === proxima ? '<span class="tq-hoy prox">Próxima clase</span>' : '';
  $('#cl-acceso').innerHTML = (sesion ? `<div class="tq-quien">👤 <b>${esc(sesion.nombre)}</b> · aquí ves tu avance y tus calificaciones <button type="button" class="ma-link" id="tq-salir">Salir</button></div>`
    : `<div class="tq-quien">Entra con tu nombre y PIN para ver tu avance, entregar y conocer tus calificaciones. <button type="button" class="btn-at" id="tq-entrar">Entrar</button></div>`)
    + tarjetaCielo();
  if (sesion) $('#tq-salir').addEventListener('click', () => { try { sessionStorage.removeItem(SESSION_KEY); } catch { /* */ } olvidarAlumno(); sesion = null; EQS = null; if (unsubGrupo) unsubGrupo(); portada(); });
  else $('#tq-entrar').addEventListener('click', () => formAcceso($('#cl-acceso'), portada));
  $('#cl-sesiones').innerHTML = TEMAS_TAREAS.map((t, i) => `<details class="tq-tema${t === deHoy || t === proxima ? ' tq-destacada' : ''}" data-tema="${i}" ${t === actual || t === proxima ? 'open' : ''}><summary><span class="tq-num">${esc(t.tema)}</span><span>${marcaHoy(t)}<b>${esc(t.titulo)}</b><small>${esc(t.fechaTexto)} · ${t.acts.filter(califica).length} tarea${t.acts.filter(califica).length === 1 ? '' : 's'}</small></span></summary>
    <div class="cl-cards">${t.acts.map(a => `<a class="cl-card ${a.tipo === 'pronto' ? 'cl-pronto' : ''}" href="${a.tipo === 'pronto' ? '#' : '#' + (a.tipo === 'vivo' ? a.vivo : a.id)}" data-act="${a.id}"><span class="cl-ico">${a.icono}</span><b>${esc(a.nombre)}</b><small>${esc(a.modo)}</small><p>${esc(a.desc)}</p><span class="cl-estado" data-st="${a.id}">${insignia(a, null)}</span><p class="cl-avance" data-av="${a.id}"></p></a>`).join('')}</div></details>`).join('');
  // La misión de la semana vive dentro de la clase actual (o la próxima)
  const iM = TEMAS_TAREAS.indexOf(deHoy || actual), cajaM = $(`.tq-tema[data-tema="${iM}"] .cl-cards`);
  if (cajaM) cajaM.insertAdjacentHTML('afterbegin', `<a class="cl-card cl-mision" href="#mision"><span class="cl-ico">🔭</span><b>Misión de la semana</b><small>Práctica · enciende estrellas</small><p id="mi-tarjeta-txt">Descubre a los autores del tema con su gancho para recordarlos y enciende sus estrellas.</p><span class="cl-estado"><span class="tq tq-practica">Práctica · sin calificación</span></span></a>`);
  textoMision();
  $$('.cl-pronto').forEach(x => x.addEventListener('click', e => e.preventDefault()));
  if (sesion) {
    escucharGrupo();
    for (const a of Object.values(TAREAS_DIG).filter(califica)) estadoDe(a).then(st => { const s = $(`[data-st="${a.id}"]`), v = $(`[data-av="${a.id}"]`); if (s) s.innerHTML = insignia(a, st); if (v) v.textContent = st && st.avance ? st.avance : ''; });
    tareasNormales();
  }
}
// Tareas que el docente dejó a mano (no digitales): se acomodan en el tema de su fecha.
async function tareasNormales() {
  let cat = [];
  try { const sn = await getDocs(collection(db, 'grupos', sesion.grupoId, 'tareas_catalogo')); cat = sn.docs.map(d => ({ id: d.id, ...d.data() })).filter(t => t.parcial === 'p2' && !t.id.startsWith('dig-')).sort((a, b) => (a.fecha || '').localeCompare(b.fecha || '')); } catch { return; }
  if (!cat.length) return;
  const fechaTxt = f => { if (!f) return ''; const [y, m, d] = f.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString('es-MX', { weekday: 'short', day: 'numeric', month: 'long' }); };
  const sueltas = [];
  for (const t of cat) {
    let cal = null;
    try { const c = await getDoc(doc(db, 'grupos', sesion.grupoId, 'alumnos', sesion.alumnoId, 'tareas', t.id)); if (c.exists() && c.data().calificacion !== undefined && c.data().calificacion !== null) cal = c.data().calificacion; } catch { /* */ }
    const html = `<div class="cl-card cl-normal"><span class="cl-ico">📝</span><b>${esc(t.nombre)}</b><small>Tarea en clase o en papel</small><p>${t.fecha ? `Fecha: ${esc(fechaTxt(t.fecha))}. ` : ''}Se entrega como indique tu maestro.</p><span class="cl-estado">${cal !== null ? `<span class="tq tq-cal">Calificada: <b>${cal}</b></span>` : '<span class="tq tq-pend">Sin calificar todavía</span>'}</span></div>`;
    const i = t.fecha ? TEMAS_TAREAS.map((x, k) => [x, k]).filter(([x]) => x.fecha <= t.fecha).map(([, k]) => k).pop() : undefined;
    const caja = i !== undefined ? $(`.tq-tema[data-tema="${i}"] .cl-cards`) : null;
    if (caja) caja.insertAdjacentHTML('beforeend', html); else sueltas.push(html);
  }
  if (sueltas.length) $('#cl-sesiones').insertAdjacentHTML('beforeend', `<details class="tq-tema" open><summary><span class="tq-num">📝</span><span><b>Otras tareas del parcial</b><small>Las que tu maestro dejó en clase o en papel</small></span></summary><div class="cl-cards">${sueltas.join('')}</div></details>`);
}

// ======================================================= navegación
function ruta() {
  const id = location.hash.slice(1).split('=')[0];
  if (detener) { detener(); detener = null; }
  const mu = location.hash.match(/^#unir-([A-Z0-9]{4})$/i);
  if (mu) return unirPorQR(mu[1].toUpperCase());
  if (id === 'mision') { $('#cl-sesiones').hidden = true; $('#cl-acceso').hidden = true; $('#cl-actividad').innerHTML = '<a class="cl-volver" href="#">← Todas las tareas</a><h2 class="cl-h2">🔭 Misión de la semana</h2><div id="cl-cuerpo"></div>'; actMision($('#cl-cuerpo')); window.scrollTo({ top: 0 }); return; }
  if (id === 'tribunal') { $('#cl-sesiones').hidden = true; $('#cl-acceso').hidden = true; $('#cl-actividad').innerHTML = '<a class="cl-volver" href="#">← Todas las tareas</a><h2 class="cl-h2">⚖️ Tribunal de la ciencia</h2><div id="cl-cuerpo"></div>'; actTribunal($('#cl-cuerpo')); window.scrollTo({ top: 0 }); return; }
  if (id === 'arena') { $('#cl-sesiones').hidden = true; $('#cl-acceso').hidden = true; $('#cl-actividad').innerHTML = '<a class="cl-volver" href="#">← Todas las tareas</a><h2 class="cl-h2">⚡ Arena en vivo</h2><div id="cl-cuerpo"></div>'; actArena($('#cl-cuerpo')); window.scrollTo({ top: 0 }); return; }
  const a = TAREAS_DIG[id];
  if (!a || a.tipo === 'pronto') { try { sessionStorage.removeItem('ruta_origen'); } catch { /* */ } $('#cl-sesiones').hidden = false; $('#cl-acceso').hidden = false; $('#cl-actividad').innerHTML = ''; portada(); return; }
  $('#cl-sesiones').hidden = true; $('#cl-acceso').hidden = true;
  const c = $('#cl-actividad');
  let origen = null; try { origen = sessionStorage.getItem('ruta_origen'); } catch { /* */ }
  const volver = origen && TAREAS_DIG[origen] && origen !== a.id ? `<a class="cl-volver rt-volver" href="#${origen}">← Volver a la ${esc(TAREAS_DIG[origen].nombre.split(':')[0].toLowerCase())}</a>` : '<a class="cl-volver" href="#">← Todas las tareas</a>';
  if (a.tipo === 'ruta') { try { sessionStorage.setItem('ruta_origen', a.id); } catch { /* */ } }
  c.innerHTML = `${volver}<p class="cl-fecha">Tema ${esc(a.tema)} · ${esc(a.titulo)} · ${esc(a.fechaTexto)}</p><h2 class="cl-h2">${a.icono} ${esc(a.nombre)}</h2>
    ${a.tipo === 'ruta' ? '<p class="cl-vale">📌 Cuenta como una tarea del Parcial 2.</p>' : a.tipo === 'coev' ? '<p class="cl-vale">🗣️ Cuenta en tu participación.</p>' : califica(a) ? '<p class="cl-vale">📌 Cuenta como una tarea del Parcial 2.</p>' : '<p class="cl-vale cl-vale-p">🎯 Práctica para repasar: no lleva calificación.</p>'}<div id="cl-cuerpo"></div>`;
  if (a.tipo === 'practica' && !sesion) {   // para que el maestro lo vea en el Monitor y salga en el ranking
    JUEGO = null; $('#cl-acceso').innerHTML = '';
    formAcceso($('#cl-cuerpo'), () => ruta(), '🎮 Entra con tu nombre y PIN para jugar: así tu maestro ve tu avance y sales en el ranking');
    window.scrollTo({ top: 0 }); return;
  }
  JUEGO = a.tipo === 'practica' ? a.id : null; JUEGO_NOMBRE = a.nombre || a.titulo || ''; if (JUEGO) reportarJuego({ estado: 'menu', entroMs: Date.now() });
  if (a.tipo === 'cuadro') actCuadro($('#cl-cuerpo'), a);
  else if (a.tipo === 'ruta') actRuta($('#cl-cuerpo'), a);
  else if (a.tipo === 'coev') actCoev($('#cl-cuerpo'));
  else ({ 'que-paradigma': actQueParadigma, 'quien-lo-dijo': actQuienLoDijo, 'quien-avanza': actQuienAvanza, 'que-obstaculo': actQueObstaculo, neuromito: actNeuromito, 'que-orienta': actQueOrienta, 'de-donde-nem': actDeDondeNem })[a.id]($('#cl-cuerpo'));
  window.scrollTo({ top: 0 });
}
// El QR de un equipo abre tareas.html#unir-CODIGO (vía unir.html): entra, se une y va a su tarea.
const hrefTarea = a => '#' + a.id;
function unirPorQR(codigo) {
  $('#cl-sesiones').hidden = true; $('#cl-acceso').hidden = true;
  const c = $('#cl-actividad');
  c.innerHTML = `<a class="cl-volver" href="#">← Todas las tareas</a><h2 class="cl-h2">👥 Unirme a mi equipo</h2><div id="cl-cuerpo"></div>`;
  const cuerpo = $('#cl-cuerpo');
  const hacer = async () => {
    cuerpo.innerHTML = `<p class="atlas-ayuda">Uniéndote al equipo con el código <b>${esc(codigo)}</b>…</p>`;
    try {
      const t = await unirseCodigo(codigo);
      const d0 = new Date(), hoy = `${d0.getFullYear()}-${String(d0.getMonth() + 1).padStart(2, '0')}-${String(d0.getDate()).padStart(2, '0')}`;
      const ts = tareasDeFormacion(GDATA, formacionDe(t), TAREAS_DIG).sort((x, y) => x.fecha.localeCompare(y.fecha));
      const abiertasT = ts.filter(a => !(((GDATA.tareasDig || {})[a.id] || {}).abierta === false));
      const destino = [...abiertasT].reverse().find(a => a.fecha <= hoy) || abiertasT[0] || ts[ts.length - 1];
      cuerpo.innerHTML = `<div class="cl-unido"><p class="cl-unido-ok">✅ ¡Listo, ${esc(sesion.nombre.split(' ')[0])}! Ya eres parte de <b>«${esc(t.nombre)}»</b>.</p>
        <p>Integrantes: ${esc((t.nombres || []).join(', '))}</p>
        ${destino ? `<a class="btn-at cl-ir" href="${hrefTarea(destino)}">Ir a ${esc(destino.nombre)} →</a>` : '<p class="atlas-ayuda">Tu maestro todavía no asigna una tarea a estos equipos. Te avisará en clase.</p>'}
        ${ts.length > 1 ? `<p class="cl-otras">Este equipo también es para: ${ts.filter(a => a !== destino).map(a => `<a href="${hrefTarea(a)}">${esc(a.nombre)}</a>`).join(' · ')}</p>` : ''}</div>`;
      history.replaceState(null, '', location.pathname + '#');
    } catch (e) {
      cuerpo.innerHTML = `<div class="cl-sin-eq"><p class="ma-msg mal">${esc(e.message || e)}</p><a class="btn-ruta" href="#">Ver mis tareas</a></div>`;
    }
  };
  if (sesion) hacer(); else formAcceso(cuerpo, () => { escucharGrupo(); hacer(); }, `Vas a unirte al equipo <b>${esc(codigo)}</b>. Entra con tu nombre y PIN`);
}

// ---- barra común: entregar tarea y aviso de tarea cerrada
function barraEntrega(cont, a, { entregado, alEntregar, faltan = () => [], comprobar = null }) {
  const zona = $('[data-entrega]', cont);
  let verif = '';
  const verificar = async () => {
    if (!comprobar) return;
    verif = '<p class="rt-estado">Comprobando con el servidor…</p>'; pintar();
    try { verif = await comprobar(); } catch (e) { const d = await diagnosticar(e); verif = `<div class="aviso mal">${esc(d.txt)} ${d.tipo === 'sesion' ? BTN_REENTRAR : ''}</div>`; }
    pintar();
  };
  const pintar = () => {
    const ab = abierta(a.id), fl = faltan();
    zona.innerHTML = !ab ? `<div class="cl-cerrada">🔒 ${vencida(a.id) ? `Esta tarea cerró el ${esc(cierreTxt(a.id))}` : 'Tu maestro cerró esta tarea'}: ya no se guardan cambios.${entregado() ? ` Entregada el ${esc(punto(fechaHora(entregado().t)))}` : ''}</div>`
      : entregado() ? `<div class="cl-entregada">✅ Entregada el ${esc(entregado().por ? fechaHora(entregado().t) + ' por ' + entregado().por + '.' : punto(fechaHora(entregado().t)))} Aún puedes corregir mientras la tarea siga abierta.${comprobar ? ' <button type="button" class="btn-ruta" data-verif>🔎 Comprobar que le llegó a mi maestro</button>' : ''}</div>`
      : `<div class="cl-entregar"><span>¿Ya terminaron? Envíen la tarea para que su maestro la califique.${cierreTxt(a.id) ? ` <b>Cierra: ${esc(cierreTxt(a.id))}.</b>` : ''}${fl.length ? `<br><small>Todavía falta: ${esc(fl.slice(0, 6).join(' · '))}${fl.length > 6 ? ` y ${fl.length - 6} más` : ''}.</small>` : '<br><small>✓ Todo lleno.</small>'}</span><button type="button" class="btn-at" data-entregar>📤 Enviar tarea al maestro</button></div>`;
    if (entregado() && verif) zona.insertAdjacentHTML('beforeend', `<div class="cl-verif">${verif}</div>`);
    const v = $('[data-verif]', zona); if (v) v.addEventListener('click', verificar);
    const b = $('[data-entregar]', zona); if (b) b.addEventListener('click', async () => {
      if (!confirm(fl.length ? `Todavía falta: ${fl.join(', ')}.\n\n¿Enviar así? Podrás seguir corrigiendo mientras la tarea siga abierta.` : '¿Enviar la tarea? Podrás seguir corrigiendo mientras tu maestro no la cierre.')) return;
      b.disabled = true; b.textContent = 'Enviando…';
      try { await alEntregar(); pintar(); verificar(); return; }
      catch (e) { const d = await diagnosticar(e); if (d.tipo === 'reintentar') { try { await alEntregar(); pintar(); verificar(); return; } catch { /* */ } } alert('No se pudo enviar. ' + d.txt); if (d.tipo === 'sesion') zona.insertAdjacentHTML('beforeend', BTN_REENTRAR); b.disabled = false; b.textContent = '📤 Enviar tarea al maestro'; return; }
    });
    $$('textarea, input:not([type=hidden])', cont).forEach(t => { if (!t.closest('[data-entrega]')) t.readOnly = !ab; });
  };
  window.addEventListener('estado-tareas', pintar);
  pintar();
  return pintar;
}

// ======================================================= 1. CUADRO COMPARATIVO (en equipo o individual, en vivo)
function actCuadro(cont, a) {
  const entrar = async () => {
    escucharGrupo();
    cont.innerHTML = '<p class="atlas-ayuda">Buscando a tu equipo…</p>';
    const eq = a.individual ? null : await equipo(a.id);
    // Con prórroga (por ejemplo, faltó el día del trabajo en equipo) puede hacerla individual.
    if (eq && prorrogaDe(ESTADO[a.id], sesion.alumnoId)) {
      cont.innerHTML = `<div class="cl-sin-eq"><p><b>Tu maestro te abrió esta tarea.</b> Si no estuviste cuando tu equipo la hizo, hazla <b>individual</b>: se guarda en tu cuenta y cuenta para tu calificación.</p>
        <button type="button" class="btn-at" id="cl-ind">Hacerla individual</button><p class="cl-o">o</p><button type="button" class="btn-ruta" id="cl-eq">Ver la de mi equipo (${esc(eq.nombre)})</button></div>`;
      $('#cl-ind').addEventListener('click', () => cuadro(cont, null, a));
      $('#cl-eq').addEventListener('click', () => cuadro(cont, eq, a));
      return;
    }
    if (eq) return cuadro(cont, eq, a);
    if (a.individual) return cuadro(cont, null, a);
    cont.innerHTML = `<div class="cl-sin-eq"><p><b>Todavía no estás en un equipo.</b> Escribe el código de 4 letras de tu equipo (o escanea el QR que proyecta tu maestro).</p>
      <form id="cl-unir" class="ma-unir"><div><input id="cl-cod" maxlength="4" autocomplete="off" placeholder="ABCD" aria-label="Código del equipo"><button class="btn-at" type="submit">Unirme</button></div></form>
      <p class="ma-msg mal" id="cl-unir-msg" hidden></p><p class="cl-o">o</p><button type="button" class="btn-ruta" id="cl-solo">Hacerla solo (se guarda en tu cuenta)</button></div>`;
    $('#cl-unir').addEventListener('submit', async e => { e.preventDefault(); try { cuadro(cont, await unirseCodigo($('#cl-cod').value, a.id), a); } catch (er) { const m = $('#cl-unir-msg'); m.textContent = er.message || er; m.hidden = false; } });
    $('#cl-solo').addEventListener('click', () => cuadro(cont, null, a));
  };
  if (sesion) entrar(); else formAcceso(cont, entrar, 'Entra con tu nombre y PIN para trabajar en esta tarea');
}
function cuadro(cont, eq, a) {
  const A = CUADROS[a.id], claves = A.filas.flatMap(([f]) => A.columnas.map(([c]) => `${f}_${c}`)), V = varianteDe(A, eq, sesion.alumnoId), R = respuestasDe(A, V);
  let S = { celdas: {}, por: {}, entregado: null }, clave = false, pend = new Map(), vuelo = new Map(), pendT = null, existe = false, ultima = '';
  const ref = eq ? doc(db, 'grupos', sesion.grupoId, 'equipos', eq.id, 'atlas', A.id) : doc(db, 'grupos', sesion.grupoId, 'alumnos', sesion.alumnoId, 'atlas', A.ind);
  cont.innerHTML = `<div class="ma-barra"><span>${eq ? `👥 <b>${esc(eq.nombre)}</b>: ${esc((eq.nombres || []).join(', '))}` : `👤 <b>${esc(sesion.nombre)}</b> (individual)`}</span><span class="ma-estado" id="cu-estado"></span>
      <button type="button" class="btn-ruta" id="cu-word">⬇ Descargar en Word</button></div>
    ${V ? `<div class="cu-afirma"><span>${V.ico}</span><div><small>${eq ? (A.sorteo || 'La afirmación que le tocó a su equipo por sorteo') : (A.sorteoInd || 'Tu afirmación')}</small><b>${esc(V.afirmacion)}</b></div></div>` : ''}
    <div data-entrega></div>
    <p class="atlas-ayuda">${A.ayuda}${eq ? ' Repártanse el trabajo en el equipo.' : ''} Se guarda solo${eq ? ' y todos ven al instante lo que escriben los demás' : ''}.</p>
    ${A.ejemplo ? `<div class="cu-ej-aviso"><b>💡 Debajo de cada espacio hay un ejemplo</b> resuelto con otro caso: <i>${esc(A.ejemplo.caso)}</i>. ${eq ? 'Úsenlo para ver qué se pide y cuánto escribir, pero <b>no lo copien</b>: contesten con ' + (V ? 'lo que les tocó' : 'sus propias ideas') : 'Úsalo para ver qué se pide y cuánto escribir, pero <b>no lo copies</b>: contesta con ' + (V ? 'lo que te tocó' : 'tus propias ideas')}.</div>` : ''}
    <p class="cu-progreso" id="cu-progreso"></p>
    <div class="cu-clave" id="cu-clave" hidden><b>🔑 Su maestro liberó la clave.</b> <button type="button" class="btn-at" id="cu-ver-clave" aria-pressed="false">Comparar con la clave</button></div>
    <div class="cu-tabla ${A.columnas.length === 1 ? 'cu-1col' : ''}">${A.filas.map(([f, t, ayuda, inv]) => `<section class="cu-fila ${inv ? 'cu-inv' : ''}"><h3>${inv ? '<span class="cu-tag">🔎 Investiga</span>' : ''}${esc(t)}<small>${esc(ayuda)}</small></h3>
      <div class="cu-celdas">${A.columnas.map(([c, nc], ci) => `<label class="cu-celda cu-${c}"><span>${esc(nc)} <small class="ma-autor" data-autor="${f}_${c}"></small></span><textarea data-k="${f}_${c}" rows="3"></textarea>
        ${A.ejemplo && A.ejemplo.celdas[`${f}_${c}`] ? `<p class="cu-ej"><b>💡 Ejemplo</b> ${esc(A.ejemplo.celdas[`${f}_${c}`])}</p>` : ''}
        ${A.sinClave ? '' : `<p class="cu-resp" data-resp="${f}_${c}" hidden><b>${inv || V ? 'Respuesta posible' : 'Según el compendio'}:</b> ${esc(R[f][ci])}</p>`}</label>`).join('')}</div>
      ${inv ? `<label class="cu-fuente"><span>📚 Fuente: ¿de dónde lo sacaron? <small class="ma-autor" data-autor="${f}_fuente"></small></span><input data-k="${f}_fuente" type="text" placeholder="Autor o sitio, título y enlace (URL)"></label>` : ''}</section>`).join('')}</div>`;
  const estado = (t, c = '') => { const e = $('#cu-estado'); if (e) { e.textContent = t; e.className = 'ma-estado ' + c; } };
  const pintar = () => {
    const act = document.activeElement;
    $$('[data-k]', cont).forEach(t => { const v = S.celdas[t.dataset.k] || ''; if (t !== act && t.value !== v) t.value = v; });
    $$('[data-autor]', cont).forEach(s => { const au = eq && S.por[s.dataset.autor]; s.textContent = au ? `✍️ ${au}` : ''; });
    const pal = k => ((S.celdas[k] || '').trim().match(/\S+/g) || []).length;
    const n = claves.filter(k => pal(k) >= MIN_PALABRAS_CELDA).length, inv = A.filas.filter(x => x[3]), fu = inv.filter(([f]) => (S.celdas[`${f}_fuente`] || '').trim()).length;
    $$('[data-k]', cont).forEach(t => { const k = t.dataset.k; if (!k.endsWith('_fuente')) t.classList.toggle('cu-corta', pal(k) > 0 && pal(k) < MIN_PALABRAS_CELDA); });
    $('#cu-progreso').innerHTML = `<b>${n} de ${claves.length}</b> celdas llenas · <b>${fu} de ${inv.length}</b> fuentes <span class="ma-barra-p"><i style="width:${Math.round(100 * n / claves.length)}%"></i></span><small class="cu-regla">Una celda cuenta cuando tiene al menos ${MIN_PALABRAS_CELDA} palabras. ${inv.length ? `Las celdas valen 8 puntos y ${inv.length === 1 ? 'la fuente de investigación' : `las ${inv.length} fuentes de investigación`}, 2.` : ''}</small>`;
  };
  const aplicar = d => { const c = { celdas: { ...(d.celdas || {}) }, por: { ...(d.por || {}) }, entregado: d.entregado || null }; [...vuelo.values(), ...pend.values()].forEach(([r, v]) => { c[r[0]][r[1]] = v; }); return c; };
  const firma = () => eq ? { ultimoAutor: sesion.alumnoId, ultimoPin: sesion.pin, ultimoNombre: sesion.nombre } : { pinVerificado: sesion.pin, nombre: sesion.nombre };
  const flush = async () => {
    clearTimeout(pendT); pendT = null; if (!pend.size) return;
    const lote = [...pend.values()]; pend.forEach((v, k) => vuelo.set(k, v)); pend.clear();
    try {
      if (!eq) {
        await setDoc(ref, { celdas: S.celdas, ...firma(), ultimoCambio: ultima, actualizado: serverTimestamp() }, { merge: true });
      } else {
        if (!existe) { const s0 = await getDoc(ref); if (!s0.exists()) await setDoc(ref, { celdas: {}, por: {}, ...firma(), actualizado: serverTimestamp() }); existe = true; }
        const args = []; lote.forEach(([r, v]) => args.push(new FieldPath(...r), v));
        args.push(new FieldPath('aportes', sesion.alumnoId), sesion.nombre);   // quién aportó (para el cero automático)
        args.push('ultimoAutor', sesion.alumnoId, 'ultimoPin', sesion.pin, 'ultimoNombre', sesion.nombre, 'ultimoCambio', ultima, 'actualizado', serverTimestamp());
        await updateDoc(ref, ...args);
      }
      lote.forEach(([r]) => vuelo.delete(r.join('|')));
      if (!pend.size) estado(eq ? 'Guardado y compartido con tu equipo ✓' : 'Guardado en tu cuenta ✓', 'ok'); repEntrega();
    } catch (er) {
      lote.forEach(([r, v]) => { const k = r.join('|'); vuelo.delete(k); if (!pend.has(k)) pend.set(k, [r, v]); });
      const d = await diagnosticar(er);
      if (d.tipo === 'sesion') { estado('⚠️ ' + d.txt, 'mal'); const e = $('#cu-estado'); if (e && !$('[data-reentrar]', e.parentNode)) e.insertAdjacentHTML('afterend', BTN_REENTRAR); return; }
      estado(d.tipo === 'reintentar' ? 'Reintentando…' : '⚠️ ' + d.txt + ' Reintentando…', 'mal'); pendT = setTimeout(flush, d.tipo === 'reintentar' ? 300 : 4000);
    }
  };
  $$('[data-k]', cont).forEach(t => t.addEventListener('input', () => {
    if (!abierta(a.id)) return;
    const k = t.dataset.k; S.celdas[k] = t.value; S.por[k] = sesion.nombre;
    const [f, c] = k.split('_'); ultima = `escribe ${A.filas.find(x => x[0] === f)[1].toLowerCase()} (${c === 'fuente' ? 'la fuente' : A.columnas.find(x => x[0] === c)[1]})`;
    pend.set('celdas|' + k, [['celdas', k], t.value]); pend.set('por|' + k, [['por', k], sesion.nombre]);
    estado('Guardando…'); clearTimeout(pendT); pendT = setTimeout(flush, 700); pintar();
  }));
  const subs = []; let repEntrega = () => {};
  estado('Conectando…');
  subs.push(onSnapshot(ref, sn => { existe = sn.exists(); S = aplicar(sn.exists() ? sn.data() : {}); if (!pend.size && !vuelo.size) estado(eq ? 'Sincronizado con tu equipo ✓' : 'Guardado en tu cuenta ✓', 'ok'); pintar(); repEntrega(); }, () => estado('Sin conexión. Revisa tu internet.', 'mal')));
  const verClave = d => { clave = !A.sinClave && !!((d.claves || {})[A.clave]); $('#cu-clave').hidden = !clave; if (!clave) $$('.cu-resp', cont).forEach(p => { p.hidden = true; }); };
  const onEstado = e => verClave(e.detail || {});
  window.addEventListener('estado-tareas', onEstado);
  getDoc(doc(db, 'grupos', sesion.grupoId)).then(s => verClave(s.exists() ? s.data() : {})).catch(() => {});
  $('#cu-ver-clave').addEventListener('click', e => { const on = e.currentTarget.getAttribute('aria-pressed') !== 'true'; e.currentTarget.setAttribute('aria-pressed', String(on)); e.currentTarget.textContent = on ? 'Ocultar la clave' : 'Comparar con la clave'; $$('.cu-resp', cont).forEach(p => { p.hidden = !on; }); });
  const palK = (c, k) => ((c[k] || '').trim().match(/\S+/g) || []).length;
  const nombreK = k => { const [f, c] = k.split('_'); const fi = A.filas.find(x => x[0] === f); const co = A.columnas.find(x => x[0] === c); return `${fi ? fi[1] : f}${A.columnas.length > 1 && co ? ` (${co[1]})` : ''}`; };
  const faltanDe = c => [...claves.filter(k => palK(c, k) < MIN_PALABRAS_CELDA).map(nombreK), ...A.filas.filter(x => x[3] && !(c[`${x[0]}_fuente`] || '').trim()).map(x => `fuente de ${x[1]}`)];
  repEntrega = barraEntrega(cont, a, {
    faltan: () => faltanDe(S.celdas),
    comprobar: async () => {
      await flush();
      const sn = await getDocFromServer(ref), d = sn.exists() ? sn.data() : {};
      if (!d.entregado) return '<div class="aviso mal"><strong>Tu maestro todavía NO la tiene como entregada.</strong> Vuelve a tocar «Enviar».</div>';
      const fl = faltanDe(d.celdas || {}), n = claves.length - claves.filter(k => palK(d.celdas || {}, k) < MIN_PALABRAS_CELDA).length;
      return `<div class="aviso ${fl.length ? 'mal' : 'ok'}"><strong>${fl.length ? '✓ Tu maestro ya tiene la tarea, pero falta:' : '✓ Confirmado: tu maestro ya tiene la tarea completa.'}</strong> ${n} de ${claves.length} celdas llenas en el servidor.
        ${fl.length ? `<ul class="rt-verif">${fl.map(t => `<li class="mal">❌ ${esc(t)}</li>`).join('')}</ul>` : ''}<small>Comprobado ${esc(punto(fechaHora(Date.now())))}</small></div>`;
    },
    entregado: () => S.entregado,
    alEntregar: async () => {
      await flush();
      const en = { t: serverTimestamp(), por: sesion.nombre };
      if (eq) { if (!existe) await setDoc(ref, { celdas: {}, por: {}, ...firma(), actualizado: serverTimestamp() }, { merge: true }); await updateDoc(ref, { entregado: en, ...firma(), ultimoCambio: 'entregó la tarea', actualizado: serverTimestamp() }); }
      else await setDoc(ref, { celdas: S.celdas, entregado: en, ...firma(), actualizado: serverTimestamp() }, { merge: true });
      S.entregado = { t: Date.now(), por: sesion.nombre };
    },
  });
  $('#cu-word').addEventListener('click', async () => {
    await flush();
    const { D, archivo } = await docCuadro({ A, V, R, S, eq, nombre: sesion.nombre, conClave: clave });
    D.descargar(archivo);
  });
  pintar();
  const salir = () => flush();
  window.addEventListener('beforeunload', salir);
  detener = () => { subs.forEach(u => u()); window.removeEventListener('estado-tareas', onEstado); window.removeEventListener('estado-tareas', repEntrega); window.removeEventListener('beforeunload', salir); flush(); };
}

// ======================================================= JUEGOS DE PRÁCTICA del 3.2 (segunda parte)
// Motor común: niveles, modo reto con reloj, mejor marca, repaso de fallos y tabla para estudiar.
// Aviso pequeño bajo la explicación: qué estrella se encendió o ganó brillo, y si subió de rango.
function avisoBrillo(r, nombre) {
  const nombreDe = id => (nombre && nombre(id)) || id;
  if (!r || !r.progreso || !r.progreso.length) return '';
  const linea = x => {
    const n = esc(nombreDe(x.id)), a = x.ahora;
    if (x.nueva) return `🌟 <b>¡Encendiste la estrella de ${n}!</b>`;
    if (a.est === 'nova' && x.antes.est !== 'nova') return `💥 <b>¡${n} es supernova!</b>`;
    if (a.est === 'brilla' && x.antes.est !== 'brilla') return `✨ <b>${n} ya brilla</b>`;
    if (!a.encendida) return x.tipo === 'pista' ? `💡 ${n}: acierto con pista, medio brillo <small>(con pista no cuenta como forma nueva)</small>` : `✦ <b>${n}</b>: chispa ${a.tipos} de ${TIPOS_PARA_ENCENDER} <small>(${x.tipoNuevo ? `ya acertaste ${NOMBRE_TIPO[x.tipo] || 'aquí'}` : `otra vez ${NOMBRE_TIPO[x.tipo] || 'aquí'}`}; acierta sobre él en otra forma —su frase, su idea, su concepto, su ejemplo, la Arena…— para encenderla)</small>`;
    return `✦ ${n} +${x.tipo === 'pista' ? '½' : '1'} brillo <small>(${Math.min(a.pts, NOVA)}/${NOVA})</small>`;
  };
  return `<div class="ci-aviso ${r.nuevas.length ? 'nueva' : ''}">${r.progreso.map(linea).join('<br>')}<small>Tu cielo: ${r.total} de ${TOTAL_ESTRELLAS} encendidas</small></div>${r.subeRango ? `<div class="ci-rango">${r.subeRango.ico} <b>¡Subiste de rango: ${esc(r.subeRango.nombre)}!</b></div>` : ''}`;
}
function juegoPreguntas(cont, C) {
  const SEG = C.seg || 15;
  let reto = lsGet('clase_' + C.clave + '_reto') === '1', nuevasRonda = new Set(), N = null, items = [], i = 0, bien = 0, pts = 0, racha = 0, mejorRacha = 0, fallos = [], reloj = null, t0 = 0, malos = 0;
  const parar = () => { clearInterval(reloj); reloj = null; };
  detener = parar;
  const mejor = id => lsGet(`clase_${C.clave}_mejor_${id}`) || '—';
  const inicio = () => {
    parar();
    cont.innerHTML = `<p class="atlas-ayuda">${C.intro}</p>
      <div class="ap-niveles">${C.niveles.map(nv => `<button type="button" class="ap-nivel" data-n="${nv.id}"><span>${nv.ico}</span><b>${nv.n}</b><small>${esc(nv.desc)}</small><em>Tu mejor marca: ${mejor(nv.id)}</em></button>`).join('')}</div>
      <label class="ap-reto"><input type="checkbox" id="ap-reto" ${reto ? 'checked' : ''}> ⏱ <b>Modo reto:</b> ${SEG} segundos por pregunta; respondiendo rápido ganas más puntos y sumas racha.</label>
      <button type="button" class="btn-ruta" id="ap-estudiar">📚 ${esc(C.estudiar.boton)}</button>`;
    $('#ap-reto').addEventListener('change', e => { reto = e.target.checked; lsSet('clase_' + C.clave + '_reto', reto ? '1' : '0'); });
    $$('.ap-nivel', cont).forEach(b => b.addEventListener('click', () => { N = C.niveles.find(x => x.id === b.dataset.n); nueva(); }));
    $('#ap-estudiar').addEventListener('click', estudiar);
    reportarJuego({ estado: 'menu' });
  };
  const nueva = () => { items = barajar(C.items.filter(N.filtro)).slice(0, N.preg); nuevasRonda = new Set(); i = 0; bien = 0; pts = 0; racha = 0; mejorRacha = 0; fallos = []; malos = 0;
    reportarJuego({ estado: 'jugando', nivel: N.n, nivelId: N.id, i: 0, n: C.termina ? 0 : items.length, bien: 0, malos: 0, pts: 0, reto }); pregunta(); };
  const marcador = () => `${C.cabecera ? C.cabecera(bien, malos) : ''}<div class="ap-marcador"><span>${N.ico} ${N.n} · ${C.termina ? `pregunta ${i + 1}` : `${Math.min(i + 1, items.length)} de ${items.length}`}</span><span>✅ ${bien}</span>${reto ? `<span>⭐ ${pts} pts · 🔥 racha ${racha}</span>` : ''}</div>`;
  const terminado = () => i >= items.length || (C.termina && C.termina(bien, malos));
  const pregunta = () => {
    parar();
    if (terminado()) return fin();
    const x = items[i], P = C.preparar(x);
    cont.innerHTML = `<div id="ap-mk">${marcador()}</div>${reto ? '<div class="ap-tiempo"><i id="ap-t"></i></div>' : ''}
      <div class="ap-carta jp-carta">${P.carta}</div>
      <div class="jp-opciones ${P.clase || ''}">${P.opciones.map(o => `<button type="button" class="ap-bot jp-op" data-v="${esc(o.v)}" ${o.style ? `style="${o.style}"` : ''}>${o.t}</button>`).join('')}</div>
      ${C.pista && C.pista(x) ? `<button type="button" class="jp-pista-b" id="jp-pista">💡 Pista <small>(el acierto vale medio)</small></button><div class="jp-pista-caja" id="jp-pista-t" hidden></div>` : ''}
      <div id="ap-fb" aria-live="polite"></div>`;
    const bp = $('#jp-pista'); if (bp) bp.addEventListener('click', () => { P.pista = true; bp.hidden = true; const t = $('#jp-pista-t'); t.hidden = false; t.innerHTML = C.pista(x); });
    $$('.jp-op', cont).forEach(b => b.addEventListener('click', () => responder(b.dataset.v, P)));
    if (reto) { t0 = Date.now(); reloj = setInterval(() => { const q = Math.max(0, SEG - (Date.now() - t0) / 1000), b = $('#ap-t'); if (b) b.style.width = (100 * q / SEG) + '%'; if (q <= 0) { parar(); responder(null, P); } }, 100); }
  };
  const responder = (v, P) => {
    const q = reto ? Math.max(0, SEG - (Date.now() - t0) / 1000) : 0; parar();
    const x = items[i], ok = v !== null && P.correctas.includes(v);
    $$('.jp-op', cont).forEach(b => { b.disabled = true; if (P.correctas.includes(b.dataset.v)) b.classList.add('ok'); else if (b.dataset.v === v) b.classList.add('mal'); });
    if (ok) { bien++; racha++; mejorRacha = Math.max(mejorRacha, racha); if (reto) pts += 100 + Math.round(10 * q); } else { malos++; racha = 0; fallos.push(x); registrarFallo(x, P && P.carta, { r: (P && P.correctas || []).map(c => sinHTML(textoOpcion(P, c))).join(' / '), e: v === null ? 'Se le acabó el tiempo' : textoOpcion(P, v) }); }
    anotar(db, sesion, { id: 'juego-' + JUEGO, nombre: 'Juego · ' + (JUEGO_NOMBRE || JUEGO) }, { t: textoItem(x, P && P.carta), r: (P && P.correctas || []).map(c => sinHTML(textoOpcion(P, c))).join(' / '), e: v === null ? 'Se le acabó el tiempo' : textoOpcion(P, v), x: x && x.x }, ok);
    reportarJuego({ estado: 'jugando', i: i + 1, bien, malos, pts });
    const tit = v === null ? '⏱ Se acabó el tiempo.' : ok ? (C.bien ? C.bien(x, bien) : '¡Correcto!') : (C.mal ? C.mal(x, malos) : 'No es esa.');
    $('#ap-fb').innerHTML = `<div class="aviso ${ok ? 'ok' : 'mal'}"><strong>${tit}</strong>${C.explicar(x, ok)}</div><div id="jp-extra"></div><button class="btn-at" id="ap-sig" type="button">${terminado() || i + 1 >= items.length ? 'Ver resultado' : 'Siguiente →'}</button>`;
    if (C.despues) C.despues(x, v, $('#jp-extra'));
    const pb = $('#jp-pista'); if (pb) pb.hidden = true;
    if (!ok && C.tarjeta) $('#jp-extra').insertAdjacentHTML('beforeend', C.tarjeta(x));
    if (ok && C.estrellas) { const ex = $('#jp-extra'); brillar(db, sesion, C.estrellas(x), C.tipo ? C.tipo(x) : C.clave, { pista: !!P.pista }).then(r => { r.nuevas.forEach(id => nuevasRonda.add(id)); if (ex && ex.isConnected) ex.insertAdjacentHTML('beforeend', avisoBrillo(r, C.nombreAutor)); }).catch(() => {}); }
    $('#ap-mk').innerHTML = marcador();
    if (C.escena) C.escena(ok, bien, malos);
    $('#ap-sig').addEventListener('click', () => { i++; pregunta(); }); $('#ap-sig').focus({ preventScroll: true });
  };
  const fin = async () => {
    parar();
    if (C.alTerminar) { try { C.alTerminar(bien, Math.min(i, items.length)); } catch { /* */ } }
    if (C.escenaFinal) { const e = C.escenaFinal(bien, malos); if (e) { cont.innerHTML = ''; await e; } }
    const marca = reto ? pts : bien, clave = `clase_${C.clave}_mejor_${N.id}`, previa = Number((lsGet(clave) || '0').split(/[ /]/)[0]) || 0, record = marca > previa;
    if (record) lsSet(clave, reto ? `${pts} pts` : `${bien}/${Math.min(i, items.length)}`);
    reportarJuego({ estado: 'termino', i: Math.min(i, items.length), n: Math.min(i, items.length), bien, malos, pts, reto, nivel: N.n, nivelId: N.id, rondas: increment(1), [`mejor_${N.id}`]: lsGet(clave) || '', ...hoyDe(reto ? pts : bien * 100, { bien, n: Math.min(i, items.length), nivel: N.n, reto }) });
    const tot = encendidas(cieloLocal()), Rg = rango(tot);
    const cielo = C.estrellas ? `<a class="ci-fin" href="laboratorio.html#constelacion"><span>🌌</span><div><b>${nuevasRonda.size ? `¡${nuevasRonda.size} estrella${nuevasRonda.size === 1 ? '' : 's'} nueva${nuevasRonda.size === 1 ? '' : 's'} en esta ronda!` : 'Tu cielo'}</b><small>${tot} de ${TOTAL_ESTRELLAS} encendidas · ${Rg.ico} ${esc(Rg.nombre)}${Rg.sig ? ` · te faltan ${Rg.sig.faltan} para ${Rg.sig.ico} ${esc(Rg.sig.nombre)}` : ''}</small></div><em>Ver mi cielo →</em></a>` : '';
    cont.innerHTML = `<div class="resumen">${C.final ? C.final(bien, malos) : ''}${cielo}<h3>${N.ico} ${N.n}: ${bien} acierto${bien === 1 ? '' : 's'} de ${Math.min(i, items.length)}</h3>
      <p>${reto ? `⭐ <b>${pts} puntos</b> · mejor racha: ${mejorRacha}. ` : ''}${record ? '🏅 ¡Nueva mejor marca!' : ''}</p>
      <p>${!fallos.length ? '¡Sin errores! Ya dominas este nivel.' : 'Estudia los que fallaste:'}</p>
      ${fallos.length ? `<ul class="ap-fallos">${fallos.map(x => `<li>${C.repaso(x)}</li>`).join('')}</ul>` : ''}
      <div class="ap-fin-bot"><button class="btn-at" id="ap-otra" type="button">Otra ronda</button>${C.niveles.length > 1 ? '<button class="btn-ruta" id="ap-niv" type="button">Cambiar de nivel</button>' : ''}<button class="btn-ruta" id="ap-est" type="button">📚 Estudiar</button></div></div>`;
    $('#ap-otra').addEventListener('click', nueva); const bn = $('#ap-niv'); if (bn) bn.addEventListener('click', inicio); $('#ap-est').addEventListener('click', estudiar);
  };
  const estudiar = () => {
    parar(); reportarJuego({ estado: 'estudiando' });
    const E = C.estudiar; let f = E.filtros[0][0], qq = '';
    cont.innerHTML = `<button type="button" class="ma-link" id="ap-volver">← Volver al juego</button>
      <p class="atlas-ayuda">${E.intro}</p>
      ${E.filtros.length > 1 ? `<div class="atlas-zoom" id="ap-filtros">${E.filtros.map(([k, n]) => `<button type="button" class="chip-at" data-f="${k}" aria-pressed="${k === f}">${n}</button>`).join('')}</div>` : ''}
      <input id="ap-buscar" class="ap-buscar" type="search" placeholder="Buscar…" aria-label="Buscar">
      <p class="ap-cuenta" id="ap-cuenta"></p><div class="ap-tabla ${E.clase || ''}" id="ap-tabla"></div>`;
    const sin = t => String(t).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    const pintar = () => {
      const fn = E.filtros.find(x => x[0] === f)[2];
      const xs = C.items.filter(x => fn(x) && (!qq || sin(E.texto(x)).includes(sin(qq))));
      $('#ap-cuenta').textContent = `${xs.length} ${xs.length === 1 ? E.uno : E.varios}`;
      $('#ap-tabla').innerHTML = xs.map(E.fila).join('') || '<p class="atlas-ayuda">No hay resultados.</p>';
    };
    $$('#ap-filtros .chip-at').forEach(b => b.addEventListener('click', () => { f = b.dataset.f; $$('#ap-filtros .chip-at').forEach(x => x.setAttribute('aria-pressed', String(x === b))); pintar(); }));
    $('#ap-buscar').addEventListener('input', e => { qq = e.target.value.trim(); pintar(); });
    $('#ap-volver').addEventListener('click', inicio);
    pintar(); window.scrollTo({ top: 0 });
  };
  inicio();
}

// ======================================================= 🧭 ¿QUÉ PARADIGMA ES? (práctica)
// Si el ejemplo no nombra a nadie, se enciende el autor que mejor representa esa respuesta.
const REPRESENTA = { par: { P: 'comte', I: 'weber', S: 'habermas' }, lin: { L: 'descartes', S: 'bertalanffy' } };
function actQueParadigma(cont) {
  cargarLab();
  const nom = (g, c) => (PARADIGMAS_OP[g].find(x => x[0] === c) || [])[1];
  juegoPreguntas(cont, {
    clave: 'paradigma', seg: 15,
    intro: 'Aparece el título de una tesis, un fragmento o una idea de un autor: ¿desde qué <b>paradigma</b> está planteado? Al responder verás por qué. También hay una ronda de <b>pensamiento lineal o sistémico</b> con el caso de Kevin. Te sirve para tu cuadro y para la pregunta 4 de tu proyecto.',
    niveles: [
      { id: 'paradigmas', n: 'Paradigmas', ico: '🧭', preg: 12, desc: 'Títulos de tesis y fragmentos: ¿positivista, interpretativo o sociocrítico?', filtro: x => x.g === 'par' && x.niv <= 2 },
      { id: 'lineal', n: '¿Lineal o sistémica?', ico: '🔄', preg: 8, desc: 'El caso de Kevin, Descartes, Bertalanffy y la escuela como sistema.', filtro: x => x.g === 'lin' },
      { id: 'experto', n: 'Experto', ico: '🏆', preg: 16, desc: 'Todo mezclado, con los autores y los tres intereses de Habermas.', filtro: () => true },
    ],
    items: QUE_PARADIGMA,
    estrellas: x => { const a = autoresEn(x.q, x.x); return a.length ? a : [REPRESENTA[x.g][x.c]]; }, tipo: () => 'paradigma', nombreAutor,
    preparar: x => ({ carta: `<span class="ap-emo">${x.e}</span><b class="jp-q">${esc(x.q)}</b>`, opciones: PARADIGMAS_OP[x.g].map(([k, n, col]) => ({ v: k, t: esc(n), style: `--c:${col}` })), correctas: [x.c], clase: 'jp-infl' }),
    mal: x => `No: es ${nom(x.g, x.c).toLowerCase()}.`,
    explicar: x => `<p class="ap-dato">${esc(x.x)}</p>`,
    repaso: x => `${x.e} <b>${esc(x.q)}</b> → ${esc(nom(x.g, x.c))}. <span class="ap-dato">${esc(x.x)}</span>`,
    estudiar: { boton: 'Estudiar los paradigmas', intro: 'Todos los ejemplos del juego con su paradigma y su explicación (compendio, 3.1 a 3.3).', uno: 'ejemplo', varios: 'ejemplos', texto: x => x.q + ' ' + nom(x.g, x.c),
      filtros: [['todos', 'Todos', () => true], ['P', 'Positivista', x => x.g === 'par' && x.c === 'P'], ['I', 'Interpretativo', x => x.g === 'par' && x.c === 'I'], ['S', 'Sociocrítico', x => x.g === 'par' && x.c === 'S'], ['L', 'Lineal', x => x.g === 'lin' && x.c === 'L'], ['Y', 'Sistémica', x => x.g === 'lin' && x.c === 'S']],
      fila: x => { const o = PARADIGMAS_OP[x.g].find(y => y[0] === x.c); return `<div class="ap-fila" style="border-left-color:${o[2]}"><span class="ap-fe">${x.e}</span><div><b>${esc(x.q)}</b> <small class="ap-tag">${esc(o[1])}</small><p class="ap-dato">${esc(x.x)}</p></div></div>`; } },
  });
}

// ======================================================= 🎮 Juegos de 5 minutos con opciones de color (desde el 9 de nov)
function juegoOpciones(cont, { clave, intro, OP, items, niveles, estrellas, boton, introEst, uno, varios, alTerminar }) {
  cargarLab();
  const op = c => OP.find(x => x[0] === c) || ['', '', '#888'];
  juegoPreguntas(cont, {
    clave, seg: 15, intro, niveles, items, estrellas, tipo: () => clave.replace(/-/g, ''), nombreAutor, alTerminar,
    preparar: x => ({ carta: `<span class="ap-emo">${x.e}</span><b class="jp-q">${esc(x.q)}</b>`, opciones: OP.map(([k, n, col]) => ({ v: k, t: esc(n), style: `--c:${col}` })), correctas: [x.c], clase: 'jp-infl' }),
    mal: x => `No: es ${op(x.c)[1]}.`,
    explicar: x => `<p class="ap-dato">${esc(x.x)}</p>`,
    repaso: x => `${x.e} <b>${esc(x.q)}</b> → ${esc(op(x.c)[1])}. <span class="ap-dato">${esc(x.x)}</span>`,
    estudiar: { boton, intro: introEst, uno, varios, texto: x => x.q + ' ' + op(x.c)[1],
      filtros: [['todos', 'Todos', () => true], ...OP.map(([k, n]) => [k, n, x => x.c === k])],
      fila: x => `<div class="ap-fila" style="border-left-color:${op(x.c)[2]}"><span class="ap-fe">${x.e}</span><div><b>${esc(x.q)}</b> <small class="ap-tag">${esc(op(x.c)[1])}</small><p class="ap-dato">${esc(x.x)}</p></div></div>` },
  });
}
function actQuienAvanza(cont) {
  juegoOpciones(cont, { clave: 'quien-avanza', OP: AUTORES_T4, items: QUIEN_AVANZA,
    intro: 'Aparece una idea sobre cómo avanza la ciencia: ¿es del <b>Círculo de Viena</b>, de <b>Popper</b>, <b>Kuhn</b>, <b>Lakatos</b>, <b>Feyerabend</b> o <b>Morin</b>? Cinco minutos para calentar antes de leer el cierre del Tema 4.',
    niveles: [{ id: 'basico', n: 'Básico', ico: '🎮', preg: 10, desc: 'Las ideas centrales de cada autor.', filtro: x => x.niv === 1 }, { id: 'experto', n: 'Experto', ico: '🏆', preg: 15, desc: 'Todo mezclado, con los principios de Morin y las heurísticas de Lakatos.', filtro: () => true }],
    estrellas: x => [x.c], boton: 'Estudiar las ideas', introEst: 'Todas las ideas del juego con su autor (compendio, 4.1 a 4.6).', uno: 'idea', varios: 'ideas' });
}
function actQueObstaculo(cont, extra = {}) {
  juegoOpciones(cont, { ...extra, clave: 'que-obstaculo', OP: OBSTACULOS, items: QUE_OBSTACULO,
    intro: 'Frases que se oyen en la escuela y en la vida: ¿qué <b>obstáculo epistemológico</b> de Bachelard hay detrás? Te sirve para «Mi inercia mental» y para la pregunta 7 de tu proyecto.',
    niveles: [{ id: 'basico', n: 'Básico', ico: '🎮', preg: 8, desc: 'Un ejemplo claro de cada obstáculo.', filtro: x => x.niv === 1 }, { id: 'experto', n: 'Experto', ico: '🏆', preg: 14, desc: 'Todo mezclado, con casos del aula.', filtro: () => true }],
    estrellas: () => ['bachelard'], boton: 'Estudiar los obstáculos', introEst: 'Los cinco obstáculos epistemológicos de Bachelard con sus ejemplos (compendio, 5.1).', uno: 'frase', varios: 'frases' });
}
function actNeuromito(cont) {
  juegoOpciones(cont, { clave: 'neuromito', OP: NEURO_OP, items: NEUROMITOS,
    intro: 'Lo que se dice del cerebro en las escuelas: ¿es un <b>neuromito</b> o tiene <b>evidencia</b>? Te sirve para «Analiza un producto neuro» y para el examen.',
    niveles: [{ id: 'basico', n: 'Básico', ico: '🎮', preg: 10, desc: 'Los neuromitos más famosos y lo que sí sabemos.', filtro: x => x.niv === 1 }, { id: 'experto', n: 'Experto', ico: '🏆', preg: 16, desc: 'Todo mezclado: Hebb, Dunlosky, Dehaene, el estrés, el cerebro adolescente…', filtro: () => true }],
    estrellas: x => { const a = autoresEn(x.q, x.x); return a.length ? a : ['dehaene']; }, boton: 'Estudiar la tabla', introEst: 'Neuromitos y hallazgos con evidencia (compendio, Tema 7).', uno: 'idea', varios: 'ideas' });
}

function actQueOrienta(cont) {
  juegoOpciones(cont, { clave: 'que-orienta', OP: PARADIGMAS_OP.par, items: QUE_ORIENTA,
    intro: 'Un test vocacional, un relato de vida, una barrera en la escuela, el salario por año de estudio: ¿desde qué <b>paradigma</b> se mira a la persona? Es la tabla de 8.3 y la lectura de 9.3. Cinco minutos antes de leer los Temas 8 y 9.',
    niveles: [{ id: 'basico', n: 'Básico', ico: '🎮', preg: 8, desc: 'Un caso claro de cada paradigma.', filtro: x => x.niv === 1 }, { id: 'experto', n: 'Experto', ico: '🏆', preg: 14, desc: 'Todo mezclado: el modelo del déficit, Super, la reproducción…', filtro: () => true }],
    estrellas: x => { const a = autoresEn(x.q, x.x); return a.length ? a : [REPRESENTA.par[x.c]]; }, boton: 'Estudiar los casos', introEst: 'Las formas de orientar y de pensar la economía de la educación, con su paradigma (compendio, 8.1 a 8.3 y 9.3).', uno: 'caso', varios: 'casos' });
}
function actDeDondeNem(cont) {
  juegoOpciones(cont, { clave: 'de-donde-nem', OP: FUENTES_NEM, items: DE_DONDE_NEM,
    intro: 'Aparece un elemento de la <b>Nueva Escuela Mexicana</b>: ¿de qué idea del curso viene? Es la tabla de conexiones de 10.2. Cinco minutos para calentar.',
    niveles: [{ id: 'basico', n: 'Básico', ico: '🎮', preg: 8, desc: 'Los elementos centrales del plan.', filtro: x => x.niv === 1 }, { id: 'experto', n: 'Experto', ico: '🏆', preg: 14, desc: 'Todo mezclado, con casos del aula.', filtro: () => true }],
    estrellas: x => { const a = autoresEn(x.q, x.x); return a.length ? a : [{ complejo: 'morin', saberes: 'sousa', critico: 'freire', investigador: 'stenhouse', inclusion: 'booth' }[x.c]]; }, boton: 'Estudiar las conexiones', introEst: 'Cada elemento de la NEM con su fundamento (compendio, 10.2).', uno: 'elemento', varios: 'elementos' });
}

// ======================================================= 🧭 CLASE AUTOGUIADA (ruta de estaciones)
// Cada estación se desbloquea al terminar la anterior; la bitácora de la conferencia va aparte y está siempre abierta.
const mdRuta = t => mdTxt(t).replace(/\n/g, '<br>');
function actRuta(cont, a) {
  const entrar = () => { escucharGrupo(); rutaVista(cont, a, RUTAS[a.id]); };
  if (sesion) entrar(); else formAcceso(cont, entrar, 'Entra con tu nombre y PIN para empezar tu clase');
}
async function rutaVista(cont, a, R) {
  const E = R.estaciones, ref = doc(db, 'grupos', sesion.grupoId, 'alumnos', sesion.alumnoId, 'atlas', R.ind);
  let S = { hechas: {}, saltadas: {}, checks: {}, salida: {}, bitacora: {} }, actual = null, tGuardar = null, pendiente = {};
  cont.innerHTML = '<p class="atlas-ayuda">Cargando tu clase…</p>';
  // Copia de respaldo en el teléfono: si algo no alcanzó a guardarse en la nube, no se pierde al recargar.
  const LKEY = `ep_ruta_${sesion.grupoId}_${sesion.alumnoId}_${R.ind}`;
  const leerLocal = () => { try { return JSON.parse(localStorage.getItem(LKEY) || 'null'); } catch { return null; } };
  const respaldar = () => { try { localStorage.setItem(LKEY, JSON.stringify({ hechas: S.hechas, saltadas: S.saltadas, checks: S.checks, salida: S.salida, bitacora: S.bitacora })); } catch { /* sin espacio */ } };
  // Ojo: «entregado» NO se respalda en el teléfono; solo cuenta si quedó en la nube (antes, una entrega fallida aparecía como hecha).
  let nube = null;
  try { const s = await getDoc(ref); if (s.exists()) { nube = s.data(); S = { ...S, ...nube }; } } catch { /* sin conexión: empieza con lo del teléfono */ }
  ['hechas', 'saltadas', 'checks', 'salida', 'bitacora'].forEach(k => { S[k] = S[k] || {}; });
  // Si el maestro le corrigió el nombre, el respaldo del teléfono quedó con el registro viejo: se adopta.
  if (!leerLocal()) { try { const pre = `ep_ruta_${sesion.grupoId}_`, suf = `_${R.ind}`;
    for (const k of Object.keys(localStorage).filter(k => k.startsWith(pre) && k.endsWith(suf) && k !== LKEY)) {
      const viejo = k.slice(pre.length, -suf.length); const sv = await getDoc(doc(db, 'grupos', sesion.grupoId, 'alumnos', viejo));
      if (!sv.exists()) { localStorage.setItem(LKEY, localStorage.getItem(k)); localStorage.removeItem(k); break; } } } catch { /* sin conexión */ } }
  const L = leerLocal(), falta = {};
  if (L) ['hechas', 'saltadas', 'checks', 'salida', 'bitacora'].forEach(k => Object.entries(L[k] || {}).forEach(([c, v]) => {
    const ya = S[k][c]; if (v && (ya === undefined || ya === null || ya === '' || (typeof v === 'string' && typeof ya === 'string' && v.length > ya.length))) { S[k][c] = v; (falta[k] = falta[k] || {})[c] = v; }
  }));
  // Reparación: si la entrega quedó en la nube pero no la marca del boleto, se completa sola.
  const EST_SAL = E.find(x => x.tipo === 'salida');
  if (S.entregado && EST_SAL && !S.hechas[EST_SAL.id]) { S.hechas[EST_SAL.id] = (S.entregado.t && S.entregado.t.toMillis ? S.entregado.t.toMillis() : S.entregado.t) || Date.now(); (falta.hechas = falta.hechas || {})[EST_SAL.id] = S.hechas[EST_SAL.id]; }
  const avisar = (txt, mal, html) => { const m = $('#rt-guardado', cont); if (m) { if (html) m.innerHTML = html; else m.textContent = txt; m.className = 'rt-guardado' + (mal ? ' mal' : ''); } };
  let reintentoT = null;
  const guardar = async (parcial, otra) => {
    if (!abierta(a.id)) { avisar('🔒 La clase está cerrada: ya no se guardan cambios.', true); return false; }
    respaldar();
    try { await setDoc(ref, { ...parcial, nombre: sesion.nombre, pinVerificado: sesion.pin, actualizado: serverTimestamp() }, { merge: true }); avisar('✓ Guardado en la nube'); return true; }
    catch (e) {
      const d = await diagnosticar(e);
      if (d.tipo === 'reintentar' && !otra) return guardar(parcial, true);
      avisar('', true, `⚠️ ${esc(d.txt)} ${d.tipo === 'sesion' ? BTN_REENTRAR : '<button type="button" class="ma-link" data-reint>Reintentar</button>'}`);
      const r = $('[data-reint]', cont); if (r) r.onclick = () => guardar(parcial);
      if (d.tipo === 'red') { clearTimeout(reintentoT); reintentoT = setTimeout(() => guardar(parcial), 8000); }
      return false;
    }
  };
  // Textos: se juntan y se guardan cada segundo
  const guardarTexto = (grupo, k, v) => {
    S[grupo][k] = v; pendiente[grupo] = { ...(pendiente[grupo] || {}), [k]: v }; avisar('Guardando…');
    clearTimeout(tGuardar); tGuardar = setTimeout(() => { const p = pendiente; pendiente = {}; guardar(p); }, 900);
  };
  const desbloqueada = i => i === 0 || !!S.hechas[E[i - 1].id] || !!S.saltadas[E[i - 1].id];
  const marcar = async (id, extra = {}) => { if (!S.hechas[id]) { S.hechas[id] = Date.now(); Object.assign(S, extra); await guardar({ hechas: { [id]: S.hechas[id] }, ...extra }); } pintarMapa(); };
  const siguienteDe = id => { const i = E.findIndex(e => e.id === id); return E[i + 1] || null; };
  const botonSiguiente = id => { const n = siguienteDe(id); return n ? `<button type="button" class="btn-at rt-sig" data-ir="${n.id}">Siguiente estación: ${n.ico} ${esc(n.titulo)} →</button>` : ''; };
  const enlazarIr = r => $$('[data-ir]', r).forEach(b => b.addEventListener('click', () => abrir(b.dataset.ir)));

  cont.innerHTML = `<div class="rt-cab"><p>${R.intro}</p>
      <div class="rt-barra" aria-hidden="true"><i id="rt-barra"></i></div><p class="rt-cuenta"><span id="rt-cuenta"></span> <span class="rt-guardado" id="rt-guardado"></span></p>
      <p class="rt-cierre" id="rt-cierre"></p></div>
    <ol class="rt-mapa" id="rt-mapa"></ol>
    ${R.bitacora ? `<button type="button" class="rt-bit-tarjeta" id="rt-bit-ir"><span>${R.bitacora.ico}</span><div><b>${esc(R.bitacora.titulo)}</b><small id="rt-bit-est"></small></div><em>Abrir →</em></button>` : ''}
    <section class="rt-estacion" id="rt-est" aria-live="polite"></section>`;
  if (R.bitacora) $('#rt-bit-ir', cont).addEventListener('click', () => abrir('conferencia'));
  if (Object.keys(falta).length) guardar(falta); else if (!L) respaldar();
  function pintarMapa() {
    const n = E.filter(e => S.hechas[e.id]).length;
    $('#rt-barra', cont).style.width = (100 * n / E.length) + '%';
    $('#rt-cuenta', cont).innerHTML = S.entregado ? `✅ <b>Clase entregada.</b> ${n} de ${E.length} estaciones.` : `<b>${n} de ${E.length}</b> estaciones terminadas.`;
    $('#rt-cierre', cont).innerHTML = !abierta(a.id) ? `🔒 ${vencida(a.id) ? `Esta clase cerró el ${esc(cierreTxt(a.id))}` : 'Tu maestro cerró esta clase'}: puedes repasarla, pero ya no se guardan cambios.` : cierreTxt(a.id) ? `⏰ Tienes hasta el <b>${esc(cierreTxt(a.id))}</b>.` : '';
    $('#rt-mapa', cont).innerHTML = E.map((e, i) => { const h = !!S.hechas[e.id], ab = desbloqueada(i), sal = !h && S.saltadas[e.id];
      return `<li><button type="button" class="rt-paso ${h ? 'hecha' : ab ? 'abierta' : 'bloq'} ${actual === e.id ? 'actual' : ''}" data-est="${e.id}" ${ab ? '' : 'disabled'}>
        <span class="rt-num">${h ? '✓' : i + 1}</span><span class="rt-ico">${e.ico}</span><span class="rt-tx"><b>${esc(e.titulo)}</b><small>${h ? 'Terminada' : sal ? 'Pendiente: la saltaste' : ab ? `≈ ${e.min} min` : '🔒 Termina la anterior'}</small></span></button></li>`; }).join('');
    $$('[data-est]', cont).forEach(b => b.addEventListener('click', () => abrir(b.dataset.est)));
    if (!R.bitacora) return;
    const bn = bitacoraAvance(R, S);
    $('#rt-bit-est', cont).textContent = bitacoraCompleta(R, S) ? '✓ Completa · cuenta como participación' : `${bn} de ${R.bitacora.campos.length} respuestas · ${R.bitacora.extra ? 'siempre abierta' : ''}`;
  }
  function abrir(id, quieto) {
    if (detener) { detener(); detener = null; }
    actual = id; pintarMapa();
    const zona = $('#rt-est', cont);
    if (id === 'conferencia' && R.bitacora) bitacora(zona);
    else { const e = E.find(x => x.id === id); zona.innerHTML = `<p class="rt-kicker">Estación ${E.indexOf(e) + 1} de ${E.length} · ≈ ${e.min} min</p><h3 class="rt-h3">${e.ico} ${esc(e.titulo)}</h3><p class="atlas-ayuda">${e.desc}</p><div class="rt-cuerpo"></div>`;
      const c = $('.rt-cuerpo', zona);
      ({ juego: juego, leccion: leccion, cuadro: estCuadro, salida: salida })[e.tipo](c, e); }
    if (!quieto) zona.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  // ---- estación de juego
  function juego(c, e) {
    c.innerHTML = `<div class="rt-listo" id="rt-listo" ${S.hechas[e.id] ? '' : 'hidden'}>✅ <b>¡Estación completada!</b> ${botonSiguiente(e.id)}</div><div id="rt-juego"></div>`;
    enlazarIr(c);
    actQueObstaculo($('#rt-juego', c), { alTerminar: async (bien, total) => { await marcar(e.id, { juego: { bien, total } }); const l = $('#rt-listo', c); if (l) { l.hidden = false; } } });
  }
  // ---- mini-lección: tarjetas con pregunta de comprobación
  function leccion(c, e) {
    const key = i => `${e.id}_${i}`, ok = i => !!(S.checks[key(i)] && S.checks[key(i)].ok);
    let i = e.tarjetas.findIndex((_, k) => !ok(k)); if (i < 0) i = 0;
    const pintar = () => {
      const T = e.tarjetas[i], hecha = ok(i), ops = barajar(T.ops.map((t, k) => [t, k]));
      c.innerHTML = `<div class="rt-puntos">${e.tarjetas.map((_, k) => `<button type="button" class="rt-punto ${ok(k) ? 'ok' : ''} ${k === i ? 'act' : ''}" data-k="${k}" ${k <= i || ok(k) || (k > 0 && ok(k - 1)) ? '' : 'disabled'} aria-label="Tarjeta ${k + 1}">${k + 1}</button>`).join('')}</div>
        <article class="rt-tarjeta"><p class="rt-tk">${esc(T.k)}</p><h4>${esc(T.t)}</h4>${T.texto.map(p => `<p>${mdRuta(p)}</p>`).join('')}
          ${T.ej ? `<div class="rt-ej"><b>Ejemplo</b> ${mdRuta(T.ej)}</div>` : ''}
          ${T.video ? `<details class="rt-video"><summary>Ver video (opcional)</summary><div class="rt-marco" data-v="${esc(T.video.id)}" data-cc="${T.video.cc ? 1 : ''}"></div><small>${esc(T.video.pie)} Si no carga, <a href="https://www.youtube.com/watch?v=${esc(T.video.id)}" target="_blank" rel="noopener">ábrelo en YouTube</a> o sigue sin él.</small></details>` : ''}</article>
        <div class="rt-check"><p class="rt-q">🤔 ${esc(T.q)}</p><div class="rt-ops">${ops.map(([t, k]) => `<button type="button" class="rt-op ${hecha && k === T.c ? 'ok' : ''}" data-op="${k}" ${hecha ? 'disabled' : ''}>${esc(t)}</button>`).join('')}</div><div id="rt-fb">${hecha ? `<div class="aviso ok"><strong>¡Correcto!</strong> ${mdRuta(T.x)}</div>` : ''}</div>
          <div class="rt-nav">${i > 0 ? '<button type="button" class="btn-ruta" id="rt-ant">← Anterior</button>' : ''}<span id="rt-adelante">${hecha ? avanzar() : ''}</span></div></div>`;
      $$('.rt-punto', c).forEach(b => b.addEventListener('click', () => { i = +b.dataset.k; pintar(); }));
      const an = $('#rt-ant', c); if (an) an.addEventListener('click', () => { i--; pintar(); });
      const v = $('.rt-video', c); if (v) v.addEventListener('toggle', () => { const m = $('.rt-marco', v); if (v.open && !m.firstChild) m.innerHTML = `<iframe src="https://www.youtube-nocookie.com/embed/${m.dataset.v}?rel=0${m.dataset.cc ? '&cc_load_policy=1&cc_lang_pref=es&hl=es' : ''}" title="Video" allow="encrypted-media; picture-in-picture" allowfullscreen loading="lazy"></iframe>`; });
      enlazar();
      $$('.rt-op', c).forEach(b => b.addEventListener('click', async () => {
        const k = +b.dataset.op, prev = S.checks[key(i)] || { intentos: 0 }, n = (prev.intentos || 0) + 1;
        if (k === T.c) {
          S.checks[key(i)] = { ok: true, intentos: n };
          $$('.rt-op', c).forEach(x => { x.disabled = true; }); b.classList.add('ok');
          $('#rt-fb', c).innerHTML = `<div class="aviso ok"><strong>${n === 1 ? '¡Correcto a la primera!' : '¡Correcto!'}</strong> ${mdRuta(T.x)}</div>`;
          const todas = e.tarjetas.every((_, q) => ok(q));
          await guardar({ checks: { [key(i)]: S.checks[key(i)] } });
          if (todas) await marcar(e.id);
          $('#rt-adelante', c).innerHTML = avanzar(); enlazar(); pintarPuntos();
        } else {
          S.checks[key(i)] = { ok: false, intentos: n }; b.classList.add('mal'); b.disabled = true;
          $('#rt-fb', c).innerHTML = `<div class="aviso mal"><strong>Todavía no.</strong> Vuelve a leer la tarjeta y prueba otra opción.</div>`;
          guardar({ checks: { [key(i)]: S.checks[key(i)] } });
        }
      }));
    };
    const avanzar = () => i < e.tarjetas.length - 1 ? '<button type="button" class="btn-at" id="rt-sigt">Siguiente tarjeta →</button>' : (e.tarjetas.every((_, q) => ok(q)) ? `<span class="rt-fin">✅ ¡Mini-lección terminada!</span> ${botonSiguiente(e.id)}` : '<span class="rt-fin">Te falta contestar alguna tarjeta: búscala en los números de arriba.</span>');
    const enlazar = () => { const b = $('#rt-sigt', c); if (b) b.onclick = () => { i++; pintar(); window.scrollTo({ top: $('#rt-est', cont).offsetTop - 20, behavior: 'smooth' }); }; enlazarIr(c); };
    const pintarPuntos = () => $$('.rt-punto', c).forEach(b => { const k = +b.dataset.k; b.classList.toggle('ok', ok(k)); b.disabled = !(k <= i || ok(k) || (k > 0 && ok(k - 1))); });
    pintar();
  }
  // ---- estación que manda a una actividad de la plataforma y revisa si ya la hizo
  async function detectar(e) {
    const g = sesion.grupoId, al = sesion.alumnoId, A = CUADROS[e.act], escribio = d => !!d && Object.values(d.celdas || {}).some(v => String(v || '').trim());
    try {
      if (TAREAS_DIG[e.act].individual) { const s = await getDoc(doc(db, 'grupos', g, 'alumnos', al, 'atlas', A.ind)); return s.exists() && escribio(s.data()); }
      const eq = await equipo(e.act);
      if (eq) { const s = await getDoc(doc(db, 'grupos', g, 'equipos', eq.id, 'atlas', A.id)); if (!s.exists()) return false; const d = s.data(); return !!((d.aportes || {})[al]) || d.ultimoAutor === al || Object.values(d.por || {}).includes(sesion.nombre); }
      const s = await getDoc(doc(db, 'grupos', g, 'alumnos', al, 'atlas', A.ind)); return s.exists() && escribio(s.data());
    } catch { return false; }
  }
  async function estCuadro(c, e) {
    const act = TAREAS_DIG[e.act];
    const pintar = (estado) => {
      const h = !!S.hechas[e.id];
      c.innerHTML = `<div class="rt-act"><span class="rt-act-ico">${act.icono}</span><div><b>${esc(act.nombre)}</b><small>${esc(act.modo)} · cuenta también como su propia tarea</small></div>
          <a class="btn-at" href="#${act.id}">Abrir la actividad →</a></div>
        <p class="rt-estado">${h ? '✅ <b>Listo:</b> ya escribiste en esta actividad.' : estado === 'buscando' ? 'Revisando si ya escribiste…' : estado === 'no' ? '⏳ Todavía no encuentro nada escrito tuyo. Ábrela, escribe y vuelve aquí.' : ''}</p>
        <div class="rt-nav">${h ? botonSiguiente(e.id) : `<button type="button" class="btn-ruta" id="rt-rev">🔄 Ya la hice: revisar</button>${S.saltadas[e.id] ? '' : '<button type="button" class="ma-link" id="rt-saltar">Seguir sin terminarla (tu maestro verá que falta)</button>'}`}</div>`;
      enlazarIr(c);
      const r = $('#rt-rev', c); if (r) r.addEventListener('click', revisar);
      const sl = $('#rt-saltar', c); if (sl) sl.addEventListener('click', async () => { if (!confirm('¿Seguir sin terminarla? Puedes regresar después; mientras, tu maestro la verá como pendiente.')) return; S.saltadas[e.id] = Date.now(); await guardar({ saltadas: { [e.id]: S.saltadas[e.id] } }); pintarMapa(); const n = siguienteDe(e.id); if (n) abrir(n.id); });
    };
    const revisar = async () => { pintar('buscando'); if (await detectar(e)) { await marcar(e.id); pintar(); } else pintar('no'); };
    if (S.hechas[e.id]) pintar(); else revisar();
  }
  // ---- boleto de salida y entrega
  function salida(c, e) {
    const listo = () => e.preguntas.every(([k]) => palabras(S.salida[k]) >= MIN_SALIDA);
    c.innerHTML = e.preguntas.map(([k, q], n) => `<label class="rt-campo"><span><b>${n + 1}.</b> ${esc(q)}</span><textarea rows="4" data-s="${k}">${esc(S.salida[k] || '')}</textarea><small class="rt-pal" data-p="${k}"></small></label>`).join('')
      + `<div class="rt-entrega" id="rt-entrega"></div>`;
    const cuentas = () => { e.preguntas.forEach(([k]) => { const n = palabras(S.salida[k]), el = $(`[data-p="${k}"]`, c); el.textContent = `${n} palabra${n === 1 ? '' : 's'}${n < MIN_SALIDA ? ` · mínimo ${MIN_SALIDA}` : ' ✓'}`; el.classList.toggle('ok', n >= MIN_SALIDA); }); if (!S.entregado || !$('#rt-verif', c)) entrega(); };
    const entrega = (verif) => {
      const z = $('#rt-entrega', c), faltan = E.filter(x => x.id !== e.id && !S.hechas[x.id]);
      z.innerHTML = S.entregado ? `<div class="cl-entregada">✅ Entregaste tu clase el ${esc(punto(fechaHora(S.entregado.t)))} Puedes seguir mejorando tus respuestas mientras esté abierta.</div>
          <button type="button" class="btn-ruta" id="rt-verif">🔎 Comprobar que le llegó a mi maestro</button><div id="rt-verif-res">${verif || ''}</div>`
        : `<button type="button" class="btn-at" id="rt-entregar" ${listo() && abierta(a.id) ? '' : 'disabled'}>📤 Enviar mi clase al maestro</button><small>${!listo() ? `Contesta las tres preguntas (mínimo ${MIN_SALIDA} palabras cada una) para poder enviar.` : faltan.length ? `Ojo: te falta: ${faltan.map(x => x.titulo).join(' · ')}.` : '¡Todo listo! Toca el botón para enviarla.'}</small>`;
      const v = $('#rt-verif', c); if (v) v.addEventListener('click', comprobar);
      const b = $('#rt-entregar', c); if (b) b.addEventListener('click', async () => {
        if (faltan.length && !confirm(`Te falta: ${faltan.map(x => x.titulo).join(', ')}.\n\n¿Enviar así? Puedes volver a completarlo mientras la clase siga abierta.`)) return;
        b.disabled = true; b.textContent = 'Enviando…'; clearTimeout(tGuardar); const p = pendiente; pendiente = {};
        const t = Date.now(), salida0 = { ...S.salida };
        // Todo en una sola escritura: respuestas del boleto + estación terminada + entrega.
        if (await guardar({ ...p, salida: salida0, hechas: { [e.id]: t }, entregado: { t } })) { S.entregado = { t }; S.hechas[e.id] = t; pintarMapa(); entrega(); comprobar(); }
        else { Object.assign(pendiente, p); entrega(); }
      });
    };
    // Lee la entrega DIRECTO del servidor (no de la memoria del teléfono) y dice qué recibió el maestro y qué falta.
    const comprobar = async () => {
      const r = $('#rt-verif-res', c); if (!r) return; r.innerHTML = '<p class="rt-estado">Comprobando con el servidor…</p>';
      try {
        const sn = await getDocFromServer(ref), d = sn.exists() ? sn.data() : {}, h = d.hechas || {}, sal = d.salida || {};
        if (!d.entregado) { r.innerHTML = '<div class="aviso mal"><strong>Tu maestro todavía NO la tiene.</strong> Vuelve a tocar «Enviar».</div>'; S.entregado = null; entrega(); return; }
        const li = [...E.map(x => [!!h[x.id], `${x.ico} ${x.titulo}`]),
          ...e.preguntas.map(([k], n) => [palabras(sal[k]) >= MIN_SALIDA, `Boleto, pregunta ${n + 1}: ${palabras(sal[k])} palabras`]),
          ...(R.bitacora ? [[bitacoraCompleta(R, d), `${R.bitacora.ico} ${R.bitacora.titulo} (participación)`]] : [])];
        const mal = li.filter(([ok]) => !ok);
        r.innerHTML = `<div class="aviso ${mal.length ? 'mal' : 'ok'}"><strong>${mal.length ? `✓ Tu maestro ya tiene tu clase, pero le falta${mal.length === 1 ? '' : 'n'} ${mal.length}:` : '✓ Confirmado: tu maestro ya tiene tu clase completa.'}</strong>
          <ul class="rt-verif">${li.map(([ok, t]) => `<li class="${ok ? 'ok' : 'mal'}">${ok ? '✅' : '❌'} ${esc(t)}</li>`).join('')}</ul>
          <small>Comprobado ${esc(punto(fechaHora(Date.now())))}</small></div>`;
      } catch (er) { const d = await diagnosticar(er); r.innerHTML = `<div class="aviso mal">${esc(d.txt)} ${d.tipo === 'sesion' ? BTN_REENTRAR : ''}</div>`; }
    };
    $$('[data-s]', c).forEach(t => { t.readOnly = !abierta(a.id); t.addEventListener('input', () => { guardarTexto('salida', t.dataset.s, t.value); cuentas(); }); });
    cuentas();
  }
  // ---- bitácora de la conferencia (participación)
  function bitacora(zona) {
    const B = R.bitacora;
    zona.innerHTML = `<p class="rt-kicker">Estación extra · cuenta como participación</p><h3 class="rt-h3">${B.ico} ${esc(B.titulo)}</h3><p class="atlas-ayuda">${B.desc}</p>
      ${B.campos.map(([k, t, ay]) => `<label class="rt-campo"><span><b>${esc(t)}</b><small>${esc(ay)}</small></span><textarea rows="${k === 'tema' ? 1 : 3}" data-b="${k}">${esc(S.bitacora[k] || '')}</textarea><small class="rt-pal" data-p="${k}"></small></label>`).join('')}
      <p class="rt-estado" id="rt-bit-ok"></p>`;
    const cuentas = () => { B.campos.forEach(([k]) => { const n = palabras(S.bitacora[k]), min = k === 'tema' ? 2 : MIN_BITACORA, el = $(`[data-p="${k}"]`, zona); el.textContent = `${n} palabra${n === 1 ? '' : 's'}${n < min ? ` · mínimo ${min}` : ' ✓'}`; el.classList.toggle('ok', n >= min); });
      $('#rt-bit-ok', zona).innerHTML = bitacoraCompleta(R, S) ? '✅ <b>Bitácora completa.</b> Tu maestro la registrará como participación.' : ''; pintarMapa(); };
    $$('[data-b]', zona).forEach(t => { t.readOnly = !abierta(a.id); t.addEventListener('input', () => { guardarTexto('bitacora', t.dataset.b, t.value); cuentas(); }); });
    cuentas();
  }
  window.addEventListener('estado-tareas', () => { if ($('#rt-mapa', cont)) pintarMapa(); });
  pintarMapa();
  const primera = E.find((e, i) => desbloqueada(i) && !S.hechas[e.id]);
  abrir(primera ? primera.id : E[E.length - 1].id, true);
}

// ======================================================= ⚡ ARENA EN VIVO (alumno)
// El docente controla grupos/{g}/arena/sala: {estado, ronda, set, idx, orden[], dur}.
// Cada alumno guarda sus respuestas en .../sala/jugadores/{alumno}: r.{idx} = {o (índice original; 0 es la correcta), ms}.
const AR_FORMAS = [['▲', '#C0503F'], ['◆', '#2E6FA8'], ['●', '#D9A441'], ['■', '#3F7A4F']];
const arPuntos = (r, dur) => r && r.o === 0 ? Math.round(500 + 500 * Math.max(0, 1 - (r.ms || 0) / ((dur || 20) * 1000))) : 0;
const arTotal = (j, S) => Object.entries((j && j.ronda === S.ronda && j.r) || {}).reduce((s, [, r]) => s + arPuntos(r, S.dur), 0);
function actArena(cont) {
  if (!sesion) { formAcceso(cont, () => actArena(cont), 'Entra con tu nombre y PIN para jugar en la Arena'); return; }
  const g = sesion.grupoId, salaRef = doc(db, 'grupos', g, 'arena', 'sala'), yoRef = doc(db, 'grupos', g, 'arena', 'sala', 'jugadores', sesion.alumnoId);
  let S = null, YO = null, J = [], visto = { clave: '', t: 0 }, reloj = null;
  const brillados = new Set(), avisos = {}, anotadas = new Set(); cargarLab();
  const subs = [];
  const parar = () => { clearInterval(reloj); reloj = null; };
  detener = () => { parar(); subs.forEach(u => u()); };
  const unirme = async () => { try { await setDoc(yoRef, { nombre: sesion.nombre, pinVerificado: sesion.pin, ronda: S.ronda, r: {}, unido: serverTimestamp() }); } catch (e) { cont.innerHTML = `<p class="ma-msg mal">No se pudo entrar a la Arena: ${esc(e.message || e)}</p>`; } };
  const lugar = () => { const ts = J.filter(j => j.ronda === S.ronda && j.id !== PRUEBA_ID).map(j => ({ id: j.id, n: j.nombre, p: arTotal(j, S) })).sort((a, b) => b.p - a.p); return { pos: ts.findIndex(x => x.id === sesion.alumnoId) + 1, de: ts.length, top: ts.slice(0, 5), mio: arTotal(YO, S) }; };
  const pintar = () => {
    parar();
    if (!S || !S.estado || S.estado === 'cerrada') { cont.innerHTML = '<div class="ar-espera"><span>⚡</span><b>La Arena está cerrada</b><p>Cuando tu maestro la abra, esta pantalla cambiará sola. No cierres la página.</p></div>'; return; }
    if (!YO || YO.ronda !== S.ronda) { cont.innerHTML = '<p class="atlas-ayuda">Entrando a la Arena…</p>'; unirme(); return; }
    const P = (ARENA[S.set] || { preguntas: [] }).preguntas[S.idx], L = lugar();
    if (S.estado === 'espera') { cont.innerHTML = `<div class="ar-espera"><span>✅</span><b>¡Estás dentro, ${esc(sesion.nombre.split(' ')[0])}!</b><p>${esc((ARENA[S.set] || {}).titulo || '')}</p><p class="ar-num">${L.de} jugador${L.de === 1 ? '' : 'es'} en la sala</p><p>Mira la pantalla del salón: el juego empieza cuando tu maestro lo indique.</p></div>`; return; }
    if (S.estado === 'pregunta' && P) {
      const clave = S.ronda + ':' + S.idx; if (visto.clave !== clave) visto = { clave, t: performance.now() };
      const mia = (YO.r || {})[S.idx];
      if (mia) { cont.innerHTML = `<div class="ar-espera"><span>📨</span><b>Respuesta enviada</b><p>Espera a que se acabe el tiempo…</p></div>`; return; }
      cont.innerHTML = `<div class="ar-cab"><span>Pregunta ${S.idx + 1} de ${S.n}</span><span>⭐ ${L.mio} pts</span></div><div class="ap-tiempo"><i id="ar-t"></i></div>
        <p class="ar-q">${esc(P.q)}</p><div class="ar-ops">${S.orden.map((o, k) => `<button type="button" class="ar-op" data-o="${o}" style="--c:${AR_FORMAS[k][1]}"><span>${AR_FORMAS[k][0]}</span>${esc(P.o[o])}</button>`).join('')}</div>`;
      const dur = (S.dur || 20) * 1000;
      const fin = () => { parar(); $$('.ar-op', cont).forEach(b => { b.disabled = true; }); const t = $('#ar-t'); if (t) t.style.width = '0'; if (!$('.ar-tarde', cont)) cont.insertAdjacentHTML('beforeend', '<p class="ar-tarde">⏱ ¡Se acabó el tiempo!</p>'); };
      reloj = setInterval(() => { const q = dur - (performance.now() - visto.t), t = $('#ar-t'); if (t) t.style.width = Math.max(0, 100 * q / dur) + '%'; if (q <= 0) fin(); }, 100);
      $$('.ar-op', cont).forEach(b => b.addEventListener('click', async () => {
        const ms = Math.round(performance.now() - visto.t); if (ms > dur) return fin();
        $$('.ar-op', cont).forEach(x => { x.disabled = true; x.classList.toggle('ar-yo', x === b); }); parar();
        try { await updateDoc(yoRef, new FieldPath('r', String(S.idx)), { o: Number(b.dataset.o), ms }, 'pinVerificado', sesion.pin); }
        catch (e) { cont.insertAdjacentHTML('beforeend', `<p class="ma-msg mal">No se pudo enviar: ${esc(e.message || e)}</p>`); }
      }));
      return;
    }
    if (S.estado === 'revela' && P) {
      const mia = (YO.r || {})[S.idx], ok = mia && mia.o === 0, gan = arPuntos(mia, S.dur), cl = S.ronda + ':' + S.idx;
      if (mia && !anotadas.has(cl)) { anotadas.add(cl); anotar(db, sesion, { id: 'arena-' + S.set, nombre: 'Arena en vivo · ' + ((ARENA[S.set] || {}).titulo || S.set) }, { t: P.q, r: P.o[0], e: P.o[mia.o], x: P.x }, ok); }
      if (ok && !brillados.has(cl)) { brillados.add(cl); brillar(db, sesion, autoresEn(P.q, P.o[0], P.x), 'arena').then(r => { avisos[cl] = avisoBrillo(r, nombreAutor); const c = $('#ar-cielo', cont); if (c) c.innerHTML = avisos[cl]; }).catch(() => {}); }
      const ms = x => x && (x.toMillis ? x.toMillis() : typeof x === 'number' ? x : 0);
      if (!mia && ms(YO.unido) && S.t0 && ms(YO.unido) > S.t0) { cont.innerHTML = `<div class="ar-espera"><span>👋</span><b>Llegaste a media pregunta</b><p>Ya estás dentro de la Arena. En la siguiente pregunta juegas: mira la pantalla del salón.</p><p class="ap-dato">La respuesta de esta era: <b>${esc(P.o[0])}</b></p></div>`; return; }
      cont.innerHTML = `<div class="ar-res ${ok ? 'ok' : 'mal'}"><span>${ok ? '✅' : mia ? '❌' : '⏱'}</span><b>${ok ? `¡Correcto! +${gan}` : mia ? 'Incorrecto' : 'No respondiste a tiempo'}</b>
        <p>La respuesta era: <b>${esc(P.o[0])}</b></p><p class="ap-dato">${esc(P.x)}</p>
        <p class="ar-num">⭐ ${L.mio} puntos · ${L.pos ? `vas en el lugar <b>${L.pos}</b> de ${L.de}` : '👁 fuera de concurso'}</p><div id="ar-cielo">${avisos[cl] || ''}</div></div>`;
      return;
    }
    if (S.estado === 'fin') {
      cont.innerHTML = `<div class="ar-res ok"><span>🏁</span><b>¡Terminó la Arena!</b><p class="ar-num">Hiciste <b>${L.mio} puntos</b> · ${L.pos ? `quedaste en el lugar <b>${L.pos}</b> de ${L.de}` : '👁 fuera de concurso'}</p>
        <ol class="ar-podio">${L.top.map((x, k) => `<li class="${x.id === sesion.alumnoId ? 'yo' : ''}"><span>${['🥇', '🥈', '🥉', '4.º', '5.º'][k]}</span>${esc(x.n)}<b>${x.p}</b></li>`).join('')}</ol></div>`;
    }
  };
  subs.push(onSnapshot(salaRef, sn => { S = sn.exists() ? sn.data() : null; pintar(); }, () => { cont.innerHTML = '<p class="ma-msg mal">Sin conexión. Revisa tu internet.</p>'; }));
  subs.push(onSnapshot(yoRef, sn => { YO = sn.exists() ? sn.data() : null; pintar(); }, () => {}));
  subs.push(onSnapshot(collection(db, 'grupos', g, 'arena', 'sala', 'jugadores'), sn => { J = sn.docs.map(d => ({ id: d.id, ...d.data() })); if (S && (S.estado === 'espera' || S.estado === 'revela' || S.estado === 'fin')) pintar(); }, () => {}));
}

// ======================================================= ⚖️ TRIBUNAL DE LA CIENCIA (alumno)
// El docente controla grupos/{g}/arena/tribunal: {estado: cerrada|espera|caso|sentencia|fin, ronda, casos[], idx, dur}.
// Cada alumno escribe .../tribunal/jugadores/{alumno}: v.{casoId} = {l (su toga), v (si|no|dep), arg}.
const mdTxt = t => esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\*(.+?)\*/g, '<em>$1</em>');
function actTribunal(cont) {
  if (!sesion) { formAcceso(cont, () => actTribunal(cont), 'Entra con tu nombre y PIN para ser juez del Tribunal'); return; }
  const g = sesion.grupoId, salaRef = doc(db, 'grupos', g, 'arena', 'tribunal'), yoRef = doc(db, 'grupos', g, 'arena', 'tribunal', 'jugadores', sesion.alumnoId);
  let S = null, YO = null, J = [], pintado = '', t0 = 0, reloj = null, borrador = { v: '', arg: '' };
  const subs = [], brillados = new Set(), avisos = {};
  const parar = () => { clearInterval(reloj); reloj = null; };
  detener = () => { parar(); subs.forEach(u => u()); };
  const autor = id => (LAB.autores.find(a => a.id === id) || { nombre: id, frase: '' });
  const lenteDe = id => LAB.lentes.find(l => l.id === id) || { nombre: id, pregunta: '' };
  const casoDe = id => LAB.casos.find(c => c.id === id);
  const total = j => Object.entries((j && j.ronda === S.ronda && j.v) || {}).reduce((t, [c, r]) => t + (S.revelados || []).includes(c) * trPuntos(r, casoDe(c)), 0);
  const lugar = () => { const ts = J.filter(j => j.ronda === S.ronda && j.id !== PRUEBA_ID).map(j => ({ id: j.id, n: j.nombre, p: total(j) })).sort((a, b) => b.p - a.p); return { pos: ts.findIndex(x => x.id === sesion.alumnoId) + 1, de: ts.length, top: ts.slice(0, 5), mio: total(YO) }; };
  const unirme = async () => { try { await setDoc(yoRef, { nombre: sesion.nombre, pinVerificado: sesion.pin, ronda: S.ronda, v: {}, unido: serverTimestamp() }); } catch (e) { cont.innerHTML = `<p class="ma-msg mal">No se pudo entrar al Tribunal: ${esc(e.message || e)}</p>`; } };
  const enviar = async (caso, l) => {
    const m = $('#tr-msg');
    if (!borrador.v) { m.textContent = 'Elige tu veredicto.'; m.className = 'ma-msg mal'; return; }
    try { await updateDoc(yoRef, new FieldPath('v', caso.id), { l, v: borrador.v, arg: borrador.arg.trim() }, 'pinVerificado', sesion.pin); m.textContent = `✓ Voto registrado${palabras(borrador.arg) >= TR_MIN_ARG ? ' con argumento' : ''}. Puedes corregirlo mientras el Tribunal delibera.`; m.className = 'ma-msg ok'; }
    catch (e) { const d = await diagnosticar(e); m.innerHTML = '⚠️ No se pudo enviar. ' + esc(d.txt) + (d.tipo === 'sesion' ? ' ' + BTN_REENTRAR : ''); m.className = 'ma-msg mal'; }
  };
  const pintar = () => {
    if (!LAB) return;
    if (!S || !S.estado || S.estado === 'cerrada') { parar(); pintado = ''; cont.innerHTML = '<div class="ar-espera"><span>⚖️</span><b>El Tribunal está en receso</b><p>Cuando tu maestro abra la sesión, esta pantalla cambiará sola. No cierres la página.</p></div>'; return; }
    if (!YO || YO.ronda !== S.ronda) { pintado = ''; cont.innerHTML = '<p class="atlas-ayuda">Entrando al Tribunal…</p>'; unirme(); return; }
    const caso = casoDe((S.casos || [])[S.idx]), l = trLente(sesion.alumnoId, S.idx), A = autor(l), Lt = lenteDe(l), mio = caso && (YO.v || {})[caso.id];
    const clave = `${S.estado}:${S.ronda}:${S.idx}`;
    if (S.estado === 'espera') { pintado = clave; const L = lugar(); cont.innerHTML = `<div class="ar-espera"><span>✅</span><b>¡Estás en la sala, ${esc(sesion.nombre.split(' ')[0])}!</b><p>En cada caso te pondrán la toga de un autor: tendrás que juzgar <b>como él</b> si algo es ciencia, aunque tú pienses distinto.</p><p class="ar-num">${L.de} juez${L.de === 1 ? '' : 'es'} en la sala</p></div>`; return; }
    if (S.estado === 'caso' && caso) {
      if (pintado === clave) { const e = $('#tr-estado'); if (e) e.innerHTML = mio ? `🗳️ Tu voto: <b>${esc((TR_VER.find(x => x[0] === mio.v) || [])[2] || '')}</b>` : 'Aún no votas'; return; }
      pintado = clave; parar(); t0 = performance.now(); borrador = { v: mio ? mio.v : '', arg: mio ? mio.arg || '' : '' };
      cont.innerHTML = `<div class="tr-toga" style="--c:${(LAB.familias[A.fam] || {}).color || '#2E4A85'}"><span>⚖️</span><div><small>Caso ${S.idx + 1} de ${S.casos.length} · hoy tu toga es de</small><b>${esc(A.nombre)}</b><em>${esc(Lt.pregunta)}</em></div></div>
        <div class="ap-tiempo"><i id="tr-t"></i></div>
        <article class="tr-caso"><h3>${esc(caso.titulo)}</h3><p>${mdTxt(caso.texto)}</p></article>
        <p class="tr-frase">Recuerda cómo piensa ${esc(A.nombre.split(' ').pop())}: <i>«${esc(A.frase)}»</i></p>
        <p class="tr-pide">Según <b>${esc(A.nombre)}</b>, ¿esto es ciencia?</p>
        <div class="tr-ver">${TR_VER.map(([k, ico, t, c]) => `<button type="button" data-v="${k}" style="--c:${c}" aria-pressed="${borrador.v === k}"><span>${ico}</span>${t}</button>`).join('')}</div>
        <label class="de-lbl">Tu argumento como ${esc(A.nombre)} <small>(${TR_MIN_ARG} palabras o más: +50 puntos)</small><textarea id="tr-arg" rows="3" placeholder="Para ${esc(A.nombre.split(' ').pop())} esto ${'(no) es ciencia porque…'}">${esc(borrador.arg)}</textarea></label>
        <p class="ap-cuenta" id="tr-cuenta"></p>
        <button type="button" class="btn-at" id="tr-enviar">🗳️ Dictar mi voto</button><p class="ma-msg" id="tr-msg" ${mio ? '' : 'hidden'}>${mio ? '✓ Ya votaste. Puedes corregir tu voto mientras el Tribunal delibera.' : ''}</p><p class="tr-estado" id="tr-estado"></p>`;
      const cuenta = () => { const n = palabras(borrador.arg); $('#tr-cuenta').textContent = n >= TR_MIN_ARG ? `✓ ${n} palabras: tu argumento suma 50 puntos` : `${n} de ${TR_MIN_ARG} palabras para el bono`; };
      $$('.tr-ver button', cont).forEach(b => b.addEventListener('click', () => { borrador.v = b.dataset.v; $$('.tr-ver button', cont).forEach(x => x.setAttribute('aria-pressed', String(x === b))); }));
      $('#tr-arg').addEventListener('input', e => { borrador.arg = e.target.value; cuenta(); }); cuenta();
      $('#tr-enviar').addEventListener('click', () => { $('#tr-msg').hidden = false; enviar(caso, l); });
      const dur = (S.dur || 90) * 1000;
      reloj = setInterval(() => { const q = dur - (performance.now() - t0), t = $('#tr-t'); if (t) t.style.width = Math.max(0, 100 * q / dur) + '%'; if (q <= 0) { parar(); if (!$('.ar-tarde', cont)) cont.insertAdjacentHTML('beforeend', '<p class="ar-tarde">⏱ Se acabó el tiempo de deliberar: si ya votaste, espera la sentencia.</p>'); } }, 200);
      return;
    }
    parar(); pintado = clave;
    if (S.estado === 'sentencia' && caso) {
      const rL = mio ? mio.l : l, [ver, exp] = caso.v[rL] || [], ok = mio && mio.v === ver, pts = trPuntos(mio, caso), L = lugar(), V = TR_VER.find(x => x[0] === ver) || [];
      if (ok && !brillados.has(clave)) { brillados.add(clave); brillar(db, sesion, [rL], 'tribunal').then(r => { avisos[clave] = avisoBrillo(r, nombreAutor); const c = $('#tr-cielo', cont); if (c) c.innerHTML = avisos[clave]; }).catch(() => {}); }
      cont.innerHTML = `<div class="ar-res ${ok ? 'ok' : 'mal'}"><span>${ok ? '⚖️' : mio ? '❌' : '⏱'}</span><b>${ok ? `¡Juzgaste como ${esc(autor(rL).nombre)}! +${pts}` : mio ? `${esc(autor(rL).nombre)} habría dicho otra cosa${pts ? ` · +${pts} por argumentar` : ''}` : 'No votaste en este caso'}</b>
        <p>Veredicto de ${esc(autor(rL).nombre)}: <b>${V[1] || ''} ${esc(V[2] || '')}</b></p><p class="ap-dato">${mdTxt(exp || '')}</p>
        ${caso.nota ? `<p class="tr-nota">💡 ${mdTxt(caso.nota)}</p>` : ''}
        <p class="ar-num">⭐ ${L.mio} puntos · ${L.pos ? `vas en el lugar <b>${L.pos}</b> de ${L.de}` : '👁 fuera de concurso'}</p><div id="tr-cielo">${avisos[clave] || ''}</div></div>`;
      return;
    }
    if (S.estado === 'fin') {
      const L = lugar();
      cont.innerHTML = `<div class="ar-res ok"><span>🏛️</span><b>¡Se levanta la sesión!</b><p class="ar-num">Hiciste <b>${L.mio} puntos</b> · ${L.pos ? `quedaste en el lugar <b>${L.pos}</b> de ${L.de}` : '👁 fuera de concurso'}</p>
        <ol class="ar-podio">${L.top.map((x, k) => `<li class="${x.id === sesion.alumnoId ? 'yo' : ''}"><span>${['🥇', '🥈', '🥉', '4.º', '5.º'][k]}</span>${esc(x.n)}<b>${x.p}</b></li>`).join('')}</ol>
        <p><a href="laboratorio.html#ciencia">Repasa todos los casos en el Laboratorio → ¿Esto es ciencia? ↗</a></p></div>`;
    }
  };
  cont.innerHTML = '<p class="atlas-ayuda">Preparando la sala…</p>';
  cargarLab().then(() => {
    if (!LAB) { cont.innerHTML = '<p class="ma-msg mal">No se pudieron cargar los casos. Revisa tu conexión.</p>'; return; }
    subs.push(onSnapshot(salaRef, sn => { S = sn.exists() ? sn.data() : null; pintar(); }, () => { cont.innerHTML = '<p class="ma-msg mal">Sin conexión. Revisa tu internet.</p>'; }));
    subs.push(onSnapshot(yoRef, sn => { YO = sn.exists() ? sn.data() : null; if (S) pintar(); }, () => {}));
    subs.push(onSnapshot(collection(db, 'grupos', g, 'arena', 'tribunal', 'jugadores'), sn => { J = sn.docs.map(d => ({ id: d.id, ...d.data() })); if (S && S.estado !== 'caso') pintar(); }, () => {}));
  });
}

// ======================================================= 🔭 MISIÓN DE LA SEMANA: descubre → practica → enciende
// Pocos autores (los del tema), cada uno con su gancho de memoria (data/laboratorio.json: autores[].gancho, misiones[]).
// Una estrella se enciende al acertar sobre el autor en dos formas distintas; con pista vale medio.
const famColor = a => ((LAB && LAB.familias[a.fam]) || {}).color || '#2E4A85';
function tarjetaAutor(a, mini) {
  const g = a.gancho;
  if (!g) return `<div class="gt-tarjeta ${mini ? 'mini' : ''}" style="--c:${famColor(a)}"><span class="gt-ico">✦</span><div><small>${mini ? 'Era…' : 'Autor'}</small><b>${esc(a.nombre)}</b><p>«${esc(a.frase)}»</p>${(a.ideas || [])[0] ? `<p class="gt-aula">💡 ${mdTxt(a.ideas[0].t)}: ${mdTxt(a.ideas[0].x)}</p>` : ''}</div></div>`;
  return `<div class="gt-tarjeta ${mini ? 'mini' : ''}" style="--c:${famColor(a)}"><span class="gt-ico">${g.ico}</span><div><small>${mini ? 'Era… recuérdalo así:' : 'Su gancho'}</small><b>${esc(a.nombre)}</b><em>«${esc(g.img)}» · palabra llave: <strong>${esc(g.llave)}</strong></em>
    <p>${esc(g.idea)}</p>${mini ? '' : `<p class="gt-aula">🏫 ${esc(g.aula)}</p>`}<p class="gt-rec">🧠 ${esc(g.recuerda)}</p></div></div>`;
}
const pistaDe = (a, tipo) => a.gancho ? (tipo === 'gancho' ? `Su palabra llave: <b>${esc(a.gancho.llave)}</b>` : `Piensa en… <b>${a.gancho.ico} ${esc(a.gancho.img)}</b>`) : `Es de la corriente: <b>${esc(((LAB.familias[a.fam]) || {}).nombre || '')}</b>`;
let RE_NOMBRES = null;
const tapar = t => { RE_NOMBRES = RE_NOMBRES || new RegExp(`(${Object.values(CLAVES_AUTOR).flat().map(k => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})\\p{L}*`, 'gu'); return String(t || '').replace(RE_NOMBRES, '[este autor]').replace(/\*\*?/g, ''); };
const EST_TXT = { apagada: ['🌑', 'Sin descubrir'], descubierta: ['👀', 'Descubierta'], chispa: ['✨', 'Chispa'], encendida: ['🌟', 'Encendida'], brilla: ['💫', 'Brilla'], nova: ['💥', 'Supernova'] };
async function misionActiva() {
  if (sesion) { try { const g = await getDoc(doc(db, 'grupos', sesion.grupoId)); const m = g.exists() && g.data().cieloMision; if (m && m !== 'auto') return m; } catch { /* */ } }
  return misionPorFecha();
}
async function textoMision() {
  const el = $('#mi-tarjeta-txt'); if (!el) return;
  await cargarLab(); if (!LAB || !LAB.misiones) return;
  const mid = await misionActiva(), M = LAB.misiones.find(m => m.id === mid) || LAB.misiones[0], S = await miCielo(db, sesion);
  const on = M.autores.filter(id => estadoAutor(S, id).encendida).length;
  if ($('#mi-tarjeta-txt')) $('#mi-tarjeta-txt').innerHTML = `<b>${esc(M.titulo)}</b> · ${on} de ${M.autores.length} estrellas encendidas. Descubre a cada autor con su gancho y enciéndelo.`;
}
function itemsMision(M) {
  const out = [];
  M.autores.map(id => LAB.autores.find(a => a.id === id)).filter(Boolean).forEach(a => {
    out.push({ a, tipo: 'frase', q: `«${a.frase}»`, ico: '💬', pre: '¿Quién lo dijo?' });
    if (a.gancho) out.push({ a, tipo: 'gancho', q: `${a.gancho.ico} «${a.gancho.img}»`, ico: '🧠', pre: '¿De quién es este gancho?' });
    (a.ideas || []).forEach(x => out.push({ a, tipo: 'idea', q: `${tapar(x.t)}: ${tapar(x.x)}`, ico: '💡', pre: '¿De quién es esta idea?' }));
    (a.conceptos || []).forEach(c => out.push({ a, tipo: 'concepto', q: `«${tapar(c.t)}»: ${tapar(c.d)}`, ico: '🔑', pre: '¿Qué autor propuso este concepto?' }));
    if (a.aula) out.push({ a, tipo: 'aula', q: tapar(a.gancho ? a.gancho.aula : a.aula), ico: '🏫', pre: '¿Qué autor está detrás de este ejemplo?' });
    if ((a.obras || [])[0]) out.push({ a, tipo: 'obra', q: a.obras[0], ico: '📖', pre: '¿Quién escribió…?' });
  });
  return out;
}
async function actMision(cont, elegida) {
  cont.innerHTML = '<p class="atlas-ayuda">Preparando la misión…</p>';
  await cargarLab(); if (!LAB || !LAB.misiones) { cont.innerHTML = '<p class="ma-msg mal">No se pudo cargar la misión. Revisa tu conexión.</p>'; return; }
  const activa = await misionActiva(), M = LAB.misiones.find(m => m.id === (elegida || activa)) || LAB.misiones[0];
  const A = id => LAB.autores.find(a => a.id === id);
  let S = await miCielo(db, sesion);
  const inicio = async () => {
    if (detener) { detener(); detener = null; }
    S = await miCielo(db, sesion);
    const est = id => estadoAutor(S, id), on = M.autores.filter(id => est(id).encendida).length, porDesc = M.autores.filter(id => est(id).est === 'apagada');
    cont.innerHTML = `${LAB.misiones.length > 1 ? `<div class="atlas-zoom mi-chips">${LAB.misiones.map(m => `<button type="button" class="chip-at" data-m="${m.id}" aria-pressed="${m.id === M.id}">${m.id === activa ? '⭐ ' : ''}${esc(m.titulo.split('·')[0].trim())}</button>`).join('')}</div>` : ''}
      <div class="mi-cab"><b>${esc(M.titulo)}</b><p>${esc(M.desc)}</p><div class="cp-barra mi-barra"><i style="width:${Math.round(100 * on / M.autores.length)}%"></i></div><small>${on} de ${M.autores.length} estrellas encendidas</small></div>
      <ol class="mi-pasos"><li><b>1. Descubre</b> a cada autor con su gancho: una imagen para no olvidarlo.</li><li><b>2. Practica</b>: frases, ideas, conceptos y ejemplos. Para encender una estrella hay que acertar sobre el autor en <b>${TIPOS_PARA_ENCENDER} formas distintas</b>: adivinar no alcanza.</li><li><b>3. Brilla</b>: cada acierto le suma brillo (con 💡 pista vale medio).</li></ol>
      <div class="mi-btns"><button type="button" class="btn-at" id="mi-desc">1️⃣ Descubrir${porDesc.length ? ` (${porDesc.length} sin descubrir)` : ' de nuevo'}</button><button type="button" class="btn-ruta" id="mi-prac">2️⃣ Practicar y encender</button></div>
      <div class="mi-autores">${M.autores.map(id => { const a = A(id), e = est(id), [ico, t] = EST_TXT[e.est]; return `<button type="button" class="mi-autor est-${e.est}" data-id="${id}" style="--c:${famColor(a)}"><span>${a.gancho ? a.gancho.ico : '✦'}</span><b>${esc(a.nombre)}</b><small>${ico} ${t}${!e.encendida && e.tipos ? ` · ${e.tipos} de ${TIPOS_PARA_ENCENDER}` : e.encendida ? ` · brillo ${Math.min(e.pts, NOVA)}/${NOVA}` : ''}</small></button>`; }).join('')}</div>
      <p class="atlas-ayuda">Toca un autor para ver su tarjeta. Su ficha completa está en el <a href="laboratorio.html#constelacion">Laboratorio → Constelación</a>, junto con los ${LAB.autores.length} autores del curso, para quien quiera estudiar más.</p>`;
    $$('.mi-chips [data-m]', cont).forEach(b => b.addEventListener('click', () => actMision(cont, b.dataset.m)));
    $('#mi-desc').addEventListener('click', () => descubre(porDesc.length ? porDesc : M.autores, 0));
    $('#mi-prac').addEventListener('click', practica);
    $$('.mi-autor', cont).forEach(b => b.addEventListener('click', () => descubre([b.dataset.id], 0)));
  };
  const volver = '<button type="button" class="ma-link" id="mi-volver">← Volver a la misión</button>';
  const descubre = (lista, k) => {
    if (k >= lista.length) return inicio();
    const a = A(lista[k]); descubrir(db, sesion, a.id);
    cont.innerHTML = `${volver}<p class="mi-n">Autor ${k + 1} de ${lista.length}</p>${tarjetaAutor(a)}
      <button type="button" class="btn-at" id="mi-listo">¡Lo tengo! Ponme a prueba →</button>`;
    $('#mi-volver').addEventListener('click', inicio);
    $('#mi-listo').addEventListener('click', () => {
      // comprobación inmediata: una forma distinta de la tarjeta (su frase o un concepto), entre los autores de la misión
      const conceptos = (a.conceptos || []), usarC = conceptos.length && Math.random() < .5, c = usarC ? conceptos[Math.floor(Math.random() * conceptos.length)] : null;
      const x = usarC ? { a, tipo: 'concepto', ico: '🔑', pre: '¿Qué autor propuso este concepto?', q: `«${tapar(c.t)}»: ${tapar(c.d)}` } : { a, tipo: 'frase', ico: '💬', pre: '¿Quién lo dijo?', q: `«${a.frase}»` };
      const ops = barajar([a, ...barajar(M.autores.filter(id => id !== a.id).map(A)).slice(0, 3)]);
      cont.innerHTML = `${volver}<p class="mi-n">Autor ${k + 1} de ${lista.length} · ¿lo recuerdas?</p><div class="ap-carta jp-carta"><span class="ap-emo">${x.ico}</span><small class="jp-pista">${x.pre}</small><b class="jp-q">${esc(x.q)}</b></div>
        <div class="jp-opciones jp-autores">${ops.map(o => `<button type="button" class="ap-bot jp-op" data-v="${o.id}" style="--c:${famColor(o)}">${esc(o.nombre)}</button>`).join('')}</div><div id="ap-fb"></div>`;
      $('#mi-volver').addEventListener('click', inicio);
      $$('.jp-op', cont).forEach(b => b.addEventListener('click', () => {
        const ok = b.dataset.v === a.id;
        $$('.jp-op', cont).forEach(o => { o.disabled = true; if (o.dataset.v === a.id) o.classList.add('ok'); else if (o === b) o.classList.add('mal'); });
        $('#ap-fb').innerHTML = `<div class="aviso ${ok ? 'ok' : 'mal'}"><strong>${ok ? '¡Eso es!' : `Era ${esc(a.nombre)}.`}</strong>${a.gancho ? `<p class="ap-dato">🧠 ${esc(a.gancho.recuerda)}</p>` : ''}</div><div id="jp-extra"></div><button type="button" class="btn-at" id="mi-sig">${k + 1 < lista.length ? 'Siguiente autor →' : 'Ver mi misión'}</button>`;
        if (ok) { const ex = $('#jp-extra'); brillar(db, sesion, [a.id], x.tipo).then(r => { if (ex.isConnected) ex.innerHTML = avisoBrillo(r, nombreAutor); }).catch(() => {}); }
        $('#mi-sig').addEventListener('click', () => descubre(lista, k + 1));
      }));
    });
    window.scrollTo({ top: 0 });
  };
  const practica = () => {
    cont.innerHTML = `${volver}<div id="mi-juego"></div>`;
    $('#mi-volver').addEventListener('click', inicio);
    const opsDe = a => barajar([a, ...barajar(M.autores.filter(id => id !== a.id).map(A)).slice(0, 3)]);
    juegoPreguntas($('#mi-juego'), {
      clave: 'mision-' + M.id, seg: 20,
      intro: `Preguntas solo de los ${M.autores.length} autores de la misión, de muchas formas. Recuerda: una estrella se enciende cuando aciertas sobre ese autor en <b>${TIPOS_PARA_ENCENDER} formas distintas</b>. Si fallas, verás su tarjeta: léela, porque vuelve a salir.`,
      niveles: [
        { id: 'mision', n: 'Misión', ico: '🔭', preg: 10, desc: 'Ganchos, frases, ideas, conceptos y ejemplos.', filtro: () => true },
        { id: 'sin', n: 'Sin ganchos', ico: '🏆', preg: 12, desc: 'Solo ideas, conceptos y ejemplos en el aula: aquí se ve si de verdad lo sabes.', filtro: x => ['idea', 'concepto', 'aula'].includes(x.tipo) },
      ],
      items: itemsMision(M),
      preparar: x => ({ carta: `<span class="ap-emo">${x.ico}</span><small class="jp-pista">${x.pre}</small><b class="jp-q">${esc(x.q)}</b>`, opciones: opsDe(x.a).map(o => ({ v: o.id, t: esc(o.nombre), style: `--c:${famColor(o)}` })), correctas: [x.a.id], clase: 'jp-autores' }),
      mal: x => `No: es de ${esc(x.a.nombre)}.`,
      bien: x => `¡Correcto! ${esc(x.a.nombre)}.`,
      explicar: (x, ok) => ok && x.a.gancho ? `<p class="ap-dato">🧠 ${esc(x.a.gancho.recuerda)}</p>` : '',
      tarjeta: x => tarjetaAutor(x.a, true),
      pista: x => pistaDe(x.a, x.tipo),
      estrellas: x => [x.a.id], tipo: x => x.tipo, nombreAutor,
      repaso: x => `${x.a.gancho ? x.a.gancho.ico + ' ' : ''}<b>${esc(x.a.nombre)}</b>: ${esc(x.q).slice(0, 140)}`,
      estudiar: { boton: 'Ver las tarjetas', intro: 'Las tarjetas de los autores de la misión. Su ficha completa está en el Laboratorio.', uno: 'autor', varios: 'autores', texto: x => x.a.nombre + ' ' + (x.a.gancho ? x.a.gancho.img + ' ' + x.a.gancho.llave : ''),
        filtros: [['todos', 'Todos', x => x.tipo === 'frase']], fila: x => tarjetaAutor(x.a) },
    });
  };
  inicio();
}

// ======================================================= 🗣️ COEVALUACIÓN DE LAS EXPOSICIONES (alumno)
// El docente pone en grupos/{g}.coev = {equipo, abierta}; cada alumno califica en alumnos/{a}/atlas/tarea-coev-{equipo}.
function actCoev(cont) {
  if (!sesion) { formAcceso(cont, () => actCoev(cont), 'Entra con tu nombre y PIN para evaluar las exposiciones'); return; }
  const g = sesion.grupoId; let C = {}, eqs = [], mia = null, unsubMia = null, autorDe = {};
  const subs = [];
  detener = () => { subs.forEach(u => u()); if (unsubMia) unsubMia(); };
  const pintar = async () => {
    const id = C.equipo, eq = eqs.find(e => e.id === id);
    if (!C.abierta || !eq) { cont.innerHTML = '<div class="ar-espera"><span>🗣️</span><b>Esperando la siguiente exposición</b><p>Cuando tu maestro indique qué equipo expone, aquí aparecerá la rúbrica para evaluarlo. No cierres la página.</p></div>'; return; }
    if (!(id in autorDe)) { try { const s = await getDoc(doc(db, 'grupos', g, 'equipos', id, 'atlas', CUADROS['ficha-autor'].id)); autorDe[id] = s.exists() ? ((s.data().celdas || {}).autor_ficha || '') : ''; } catch { autorDe[id] = ''; } }
    if ((eq.integrantes || []).includes(sesion.alumnoId)) { cont.innerHTML = `<div class="ar-espera"><span>🎤</span><b>¡Expone tu equipo, «${esc(eq.nombre)}»!</b><p>Tus compañeros los están evaluando. ¡Mucho éxito!</p></div>`; return; }
    const ref = doc(db, 'grupos', g, 'alumnos', sesion.alumnoId, 'atlas', 'tarea-coev-' + id);
    if (!mia || mia._eq !== id) { try { const s = await getDoc(ref); mia = { ...(s.exists() ? s.data() : {}), _eq: id }; } catch { mia = { _eq: id }; } }
    const cal = mia.cal || {};
    cont.innerHTML = `<div class="co-cab"><span>Expone</span><b>${esc(eq.nombre)}</b>${autorDe[id] ? `<small>${esc(autorDe[id])}</small>` : ''}</div>
      <p class="atlas-ayuda">Califica cada aspecto de 1 a 4 y déjales una pregunta. Puedes corregir mientras la evaluación esté abierta. Tu evaluación es anónima para el equipo.</p>
      ${COEV.map(([k, t, d]) => `<div class="co-crit"><p><b>${esc(t)}</b><small>${esc(d)}</small></p><div class="co-niv">${COEV_NIV.map(([n, nn]) => `<button type="button" data-k="${k}" data-n="${n}" aria-pressed="${cal[k] === n}"><b>${n}</b><small>${nn}</small></button>`).join('')}</div></div>`).join('')}
      <label class="de-lbl">Tu pregunta para el equipo<textarea id="co-preg" rows="2" placeholder="¿Qué diría tu autor sobre…?">${esc(mia.pregunta || '')}</textarea></label>
      <button type="button" class="btn-at" id="co-enviar">📤 Enviar mi evaluación</button><p class="ma-msg" id="co-msg" ${mia.t ? '' : 'hidden'}>${mia.t ? '✓ Evaluación enviada. Puedes corregirla.' : ''}</p>`;
    $$('.co-niv button', cont).forEach(b => b.addEventListener('click', () => { cal[b.dataset.k] = Number(b.dataset.n); mia.cal = cal; $$(`.co-niv button[data-k="${b.dataset.k}"]`, cont).forEach(x => x.setAttribute('aria-pressed', String(x === b))); }));
    $('#co-enviar').addEventListener('click', async () => {
      const m = $('#co-msg'), faltan = COEV.filter(([k]) => !cal[k]);
      if (faltan.length) { m.textContent = `Te falta calificar: ${faltan.map(x => x[1].toLowerCase()).join(', ')}.`; m.className = 'ma-msg mal'; m.hidden = false; return; }
      mia.pregunta = $('#co-preg').value.trim();
      try { await setDoc(ref, { pinVerificado: sesion.pin, nombre: sesion.nombre, equipo: id, cal, pregunta: mia.pregunta, t: serverTimestamp() }); mia.t = Date.now(); m.textContent = '✓ Evaluación enviada. Puedes corregirla mientras siga abierta.'; m.className = 'ma-msg ok'; m.hidden = false; }
      catch (e) { const d = await diagnosticar(e); m.innerHTML = '⚠️ No se pudo enviar. ' + esc(d.txt) + (d.tipo === 'sesion' ? ' ' + BTN_REENTRAR : ''); m.className = 'ma-msg mal'; m.hidden = false; }
    });
  };
  subs.push(onSnapshot(doc(db, 'grupos', g), sn => { const n = (sn.exists() && sn.data().coev) || {}; const cambio = n.equipo !== C.equipo || n.abierta !== C.abierta; C = n; GDATA = sn.exists() ? sn.data() : {}; if (cambio) pintar(); }, () => {}));
  subs.push(onSnapshot(collection(db, 'grupos', g, 'equipos'), sn => { eqs = sn.docs.map(d => ({ id: d.id, ...d.data() })); pintar(); }, () => {}));
}

// ======================================================= 💬 ¿QUIÉN LO DIJO? (práctica, con los 55 autores de la Constelación)
let LAB = null, LAB_P = null;
const cargarLab = () => LAB_P || (LAB_P = fetch('data/laboratorio.json').then(r => r.json()).then(d => (LAB = d)).catch(() => { LAB_P = null; return null; }));
const nombreAutor = id => { const a = LAB && LAB.autores.find(x => x.id === id); return a ? a.nombre : id; };
async function actQuienLoDijo(cont) {
  cont.innerHTML = '<p class="atlas-ayuda">Cargando a los autores…</p>';
  try { LAB = LAB || await cargarLab(); if (!LAB) throw 0; } catch { cont.innerHTML = '<p class="ma-msg mal">No se pudieron cargar los autores.</p>'; return; }
  const A = LAB.autores, F = LAB.familias, tema = (a, n) => (a.temas || []).some(t => n.includes(t.split('.')[0]));
  const items = [...A.map(a => ({ tipo: 'frase', a })), ...A.filter(a => (a.obras || []).length).map(a => ({ tipo: 'obra', a }))];
  const distractores = a => { const misma = barajar(A.filter(x => x.id !== a.id && x.fam === a.fam)), otras = barajar(A.filter(x => x.id !== a.id && x.fam !== a.fam)); return [...misma, ...otras].slice(0, 3); };
  juegoPreguntas(cont, {
    clave: 'quien', seg: 15,
    intro: 'Aparece una frase (o una obra) y eliges quién la dijo o la escribió. Son los <b>55 pensadores de la Constelación</b> del Laboratorio. Empieza por el Tema 4, que es el de mañana… y del examen.',
    niveles: [
      { id: 'tema4', n: 'Tema 4', ico: '🔭', preg: 10, desc: 'Positivismo lógico, Popper, Kuhn, Lakatos, Feyerabend, Morin y compañía.', filtro: x => x.tipo === 'frase' && tema(x.a, ['4']) },
      { id: 'temas14', n: 'Temas 1 a 4', ico: '📚', preg: 15, desc: 'Todos los autores del repaso: de Platón a Morin.', filtro: x => x.tipo === 'frase' && tema(x.a, ['1', '2', '3', '4']) },
      { id: 'experto', n: 'Experto', ico: '🏆', preg: 20, desc: 'Los 55 autores, y también por sus obras.', filtro: () => true },
    ],
    items,
    estrellas: x => [x.a.id], tipo: x => x.tipo, nombreAutor, tarjeta: x => tarjetaAutor(x.a, true),
    pista: x => pistaDe(x.a, x.tipo),
    preparar: x => { const ops = barajar([x.a, ...distractores(x.a)]); return { carta: x.tipo === 'frase' ? `<span class="ap-emo">💬</span><b class="jp-q">«${esc(x.a.frase)}»</b>` : `<span class="ap-emo">📖</span><small class="jp-pista">¿Quién escribió…?</small><b class="jp-q">${esc(x.a.obras[0])}</b>`, opciones: ops.map(a => ({ v: a.id, t: esc(a.nombre), style: `--c:${(F[a.fam] || {}).color || '#3E5BA8'}` })), correctas: [x.a.id], clase: 'jp-infl jp-autores' }; },
    mal: x => `No: es de ${esc(x.a.nombre)}.`,
    explicar: x => `<p class="ap-orig"><b>${esc(x.a.nombre)}</b> (${esc(x.a.vida || '')}) · ${esc((F[x.a.fam] || {}).nombre || '')}</p><p class="ap-dato">${esc((x.a.obras || [])[0] || '')}${x.tipo === 'obra' ? ` · «${esc(x.a.frase)}»` : ''} · Temas ${esc((x.a.temas || []).join(', '))}. <a href="laboratorio.html" target="_blank" rel="noopener">Ver su ficha en la Constelación ↗</a></p>`,
    repaso: x => `<b>${esc(x.a.nombre)}</b>: ${x.tipo === 'frase' ? `«${esc(x.a.frase)}»` : esc(x.a.obras[0])}`,
    estudiar: { boton: 'Estudiar a los autores', intro: 'Los 55 pensadores con su frase, su obra principal y los temas donde aparecen. Su ficha completa está en el Laboratorio → Constelación.', uno: 'autor', varios: 'autores', texto: x => x.a.nombre + ' ' + x.a.frase,
      filtros: [['todos', 'Todos', x => x.tipo === 'frase'], ['t4', 'Tema 4', x => x.tipo === 'frase' && tema(x.a, ['4'])], ...Object.entries(F).map(([k, f]) => [k, f.nombre, x => x.tipo === 'frase' && x.a.fam === k])],
      fila: x => `<div class="ap-fila" style="border-left-color:${(F[x.a.fam] || {}).color || '#3E5BA8'}"><span class="ap-fe">✦</span><div><b>${esc(x.a.nombre)}</b> <small class="ap-tag">${esc(x.a.vida || '')} · Temas ${esc((x.a.temas || []).join(', '))}</small><p class="ap-orig">«${esc(x.a.frase)}»</p><p class="ap-dato">${esc((x.a.obras || [])[0] || '')}</p></div></div>` },
  });
}

// 🧪 tareas.html?prueba=GRUPO: el docente (con su sesión del panel abierta en este navegador) entra como alumno de prueba.
function bandaPrueba() {
  let b = $('#banda-prueba');
  if (!sesion || !sesion.prueba) { if (b) b.remove(); return; }
  if (!b) { b = document.createElement('div'); b.id = 'banda-prueba'; b.className = 'banda-prueba'; document.body.prepend(b); }
  b.innerHTML = `🧪 <b>Modo prueba del docente</b><span>No apareces en listas, calificaciones ni podios.</span><button type="button" id="bp-salir">Salir</button>`;
  $('#bp-salir').addEventListener('click', () => { try { sessionStorage.removeItem(SESSION_KEY); } catch { /* */ } olvidarAlumno(); sesion = null; EQS = null; if (unsubGrupo) unsubGrupo(); bandaPrueba(); location.hash = ''; portada(); });
}
async function arrancar() {
  const g = new URLSearchParams(location.search).get('prueba');
  if (g) {
    const u = await new Promise(r => { let hecho = false; const off = onAuthStateChanged(auth, x => { if (hecho) return; hecho = true; r(x); setTimeout(() => off && off(), 0); }); setTimeout(() => { if (!hecho) { hecho = true; r(null); } }, 6000); });
    history.replaceState(null, '', location.pathname + location.hash);
    if (u && u.email !== 'coordinacion@ites.local') {
      sesion = { grupoId: g, alumnoId: PRUEBA_ID, nombre: PRUEBA_NOMBRE, pin: 'docente', prueba: true };
      try { sessionStorage.setItem(SESSION_KEY, JSON.stringify(sesion)); } catch { /* */ }
      recordarAlumno(sesion); EQS = null;
    } else {
      $('#cl-acceso').insertAdjacentHTML('afterbegin', '<p class="ma-msg mal">Para probar como alumno, primero entra al Panel docente en este mismo navegador.</p>');
    }
  }
  bandaPrueba();
  window.addEventListener('hashchange', ruta);
  ruta();
}
arrancar();
