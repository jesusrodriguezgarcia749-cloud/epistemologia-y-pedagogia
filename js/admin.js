// admin.js — Panel docente de Epistemología y Pedagogía.
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
import {
  getAuth, signInWithEmailAndPassword, onAuthStateChanged, signOut,
  EmailAuthProvider, reauthenticateWithCredential
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";
import {
  getFirestore, collection, doc, setDoc, deleteDoc, addDoc, getDoc, getDocs,
  query, orderBy, serverTimestamp, onSnapshot, updateDoc, deleteField
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";

import { firebaseConfig } from "./firebase-config.js";
import { parcialAsistencia, textoAsistencia, asistenciaHTML, ACTIVIDADES_PARCIAL, calcularParcial, calcularCuatrimestre, calcularCuatrimestreRedondeado, zonaDeDecision, textoCalificacion, NOMBRES_PARCIAL, NOMBRES_REDONDEO, TOPES } from "./calculo.js";
import { reporteGrupo, reporteAlumno, reporteExamenAlumno, reporteExamenGrupo } from "./reporte.js?v=2026120102";
import { resumenGeneral } from "./resumen-tareas.js?v=2026111801";
import { resumenSemana } from "./resumen-semana.js?v=2026112001";
import { vistaRapida } from "./matriz.js?v=2026120102";
import { TEMAS_TAREAS, TAREAS_DIG, califica, catalogoId, nombreCatalogo, CUADROS, sugerirCuadro, MIN_PALABRAS_CELDA, ARENA, COEV, TR_LENTES, TR_VER, TR_MIN_ARG, trPuntos, TR_CASOS_SUGERIDOS, PRUEBA_ID, PRUEBA_NOMBRE, varianteDe, respuestasDe } from "./tareas-datos.js?v=2026120102";
import { cierreDe, parcialDe, esAuto, enReapertura } from "./cierre-tareas.js?v=2026120701";
import { zipDocx, DocITES } from "./docx-ites.js?v=2026102708";
import { wordTaller, numsDe, estadoEntrega, slugArchivo, revisarCitas, textosDe, refsElegidas, hastaDe } from "./taller-word.js?v=2026120701";
import { docCuadro } from "./cuadro-word.js?v=2026110601";
import { RUTAS, sugerirRuta, MIN_SALIDA, bitacoraCompleta, bitacoraAvance } from "./ruta-datos.js?v=2026111002";
import { BASE, enEquipo, formacionDe, formaciones, ordenFormaciones, formacionDeTarea, equiposDe, tareasDeFormacion, urlUnir, qrSvg } from "./equipos.js";

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

// PARCIALES: usado únicamente para todo lo que depende de calculo.js
// (Historial, exportar CSV, resumen del alumno) — el Diagnóstico NO
// participa en ningún cálculo de calificación, así que NO va aquí.
// Las listas de parcial (Tareas, Participación, Asistencia, Uniformes, Examen) abren solas en el parcial en curso.
const parcialDeHoy = (hoy = new Date()) => { const d = hoy.toISOString().slice(0, 10); return d <= '2026-10-15' ? 'p1' : d <= '2026-11-23' ? 'p2' : 'final'; };
document.querySelectorAll('select').forEach(sel => { if ([...sel.options].some(o => o.value === 'p1')) { const p = parcialDeHoy(); if ([...sel.options].some(o => o.value === p)) sel.value = p; } });
const PARCIALES = ['p1', 'p2', 'final'];

// PARCIALES_EXAMEN: usado solo en la sección "Examen en línea" del panel,
// donde SÍ debe aparecer el Diagnóstico como una opción más para
// abrir/cerrar y revisar intentos — pero sin calificación oficial.
const PARCIALES_EXAMEN = ['diag', 'p1', 'p2', 'final'];
const ETIQUETAS_EXAMEN = { diag: 'Examen Diagnóstico', ...NOMBRES_PARCIAL };

const ETIQUETA_ESTADO = { presente: 'Presente', retardo: 'Retardo', justificado: 'Justificado', falta: 'Falta' };
const CICLO_ESTADO = { presente: 'retardo', retardo: 'justificado', justificado: 'falta', falta: 'presente' };

let grupoActivo = null;
let alumnosCache = [];

function on(id, evento, fn) {
  const el = document.getElementById(id);
  if (el) el.addEventListener(evento, fn);
  else console.warn(`[admin] No existe #${id} en este HTML.`);
  return el;
}
function escaparHTML(str) { const div = document.createElement('div'); div.textContent = str; return div.innerHTML; }

function marcarResultado(botonId, msgId, exito, textoExito, textoError) {
  const boton = document.getElementById(botonId);
  if (boton) {
    boton.style.transition = 'background-color .15s ease, color .15s ease';
    boton.style.backgroundColor = exito ? '#4A5D3C' : '#A63D2F';
    boton.style.color = '#fff';
    setTimeout(() => { boton.style.backgroundColor = ''; boton.style.color = ''; }, 1100);
  }
  const msg = document.getElementById(msgId);
  if (msg) { msg.textContent = exito ? textoExito : textoError; msg.hidden = false; setTimeout(() => { msg.hidden = true; }, exito ? 3000 : 6000); }
}

// ---------- LOGIN ----------
onAuthStateChanged(auth, async user => {
  if (user) {
    document.getElementById('login-screen').hidden = true;
    document.getElementById('app-screen').hidden = false;
    await cargarGrupos();
    const select = document.getElementById('grupo-select');
    const guardado = localStorage.getItem('ep_grupo_activo');
    if (guardado && [...select.options].some(o => o.value === guardado)) select.value = guardado;
    if (select.value) {
      grupoActivo = select.value;
      localStorage.setItem('ep_grupo_activo', grupoActivo);
      await cargarAlumnos();
      cargarTabActiva();
    }
  } else {
    document.getElementById('login-screen').hidden = false;
    document.getElementById('app-screen').hidden = true;
  }
});

on('login-form', 'submit', async (e) => {
  e.preventDefault();
  const email = document.getElementById('login-email').value.trim();
  const pass = document.getElementById('login-pass').value;
  const errorEl = document.getElementById('login-error');
  errorEl.hidden = true;
  try {
    await signInWithEmailAndPassword(auth, email, pass);
  } catch (err) {
    const MENSAJES = {
      'auth/user-not-found': 'Ese correo no está dado de alta en Firebase Authentication.',
      'auth/wrong-password': 'La contraseña no coincide con la de ese usuario.',
      'auth/invalid-credential': 'Correo o contraseña incorrectos, o el usuario no existe.',
      'auth/invalid-email': 'Ese correo no tiene un formato válido.',
      'auth/too-many-requests': 'Demasiados intentos fallidos — espera unos minutos.',
      'auth/network-request-failed': 'Falla de conexión a internet.',
    };
    errorEl.textContent = MENSAJES[err.code] || `No se pudo entrar (${err.code || err.message}).`;
    errorEl.hidden = false;
  }
});

on('btn-logout', 'click', () => signOut(auth));

document.querySelectorAll('.tab-btn').forEach(btn => btn.addEventListener('click', () => switchTab(btn.dataset.tab)));
// La Arena y el Tribunal ya no son pestañas: se abren desde su actividad del día (Tareas → Tareas digitales).
let AR_PRESET = null;
document.querySelectorAll('[data-volver-tareas]').forEach(b => b.addEventListener('click', () => switchTab('tareas')));

function switchTab(tab) {
  document.querySelectorAll('.tab-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
  document.body.dataset.tabSuelta = document.querySelector(`.tab-btn[data-tab="${tab}"]`) ? '' : tab;
  document.querySelectorAll('.tab-panel').forEach(p => p.classList.toggle('active', p.id === `tab-${tab}`));
  cargarTabActiva();
}

function cargarTabActiva() {
  const btnActivo = document.querySelector('.tab-btn.active');
  const tab = document.body.dataset.tabSuelta || (btnActivo && btnActivo.dataset.tab);
  if (!tab) return;
  // La tabla en vivo del examen solo escucha mientras esa pestaña está abierta.
  if (tab !== 'enlinea') detenerIntentosEnVivo();
  // Tabla de alumnos contra actividades, arriba de la captura de siempre.
  vistaRapida(tab, { db, grupoActivo, alumnos: alumnosCache, datosDeAlumno });
  if (tab === 'tareas') { cargarCatalogo('tareas'); cargarTareasDig(); }
  if (tab === 'concentrado') cargarConcentrado();
  if (tab === 'equipos') cargarEquiposTab();
  if (tab === 'monitor') iniciarMonitor(); else detenerMonitor();
  if (tab === 'arena') iniciarArena(); else detenerArena();
  if (tab === 'tribunal') iniciarTribunal(); else detenerTribunal();
  if (tab === 'coev') iniciarCoev(); else detenerCoev();
  if (tab === 'participacion') cargarCatalogo('participaciones');
  if (tab === 'proyecto') cargarProyecto();
  if (tab === 'asistencia') cargarAsistencia();
  if (tab === 'uniformes') cargarUniformes();
  if (tab === 'enlinea') { cargarExamenesAbiertos(); cargarIntentos(); }
  if (tab === 'historial') cargarHistorial();
  if (tab === 'avisos') cargarAvisos();
}

// ---------- GRUPOS ----------
async function cargarGrupos() {
  const select = document.getElementById('grupo-select');
  const snap = await getDocs(query(collection(db, 'grupos'), orderBy('nombre')));
  select.innerHTML = '<option value="">— Elige un grupo —</option>';
  snap.forEach(d => { const opt = document.createElement('option'); opt.value = d.id; opt.textContent = d.data().nombre; select.appendChild(opt); });
}

on('btn-nuevo-grupo', 'click', crearGrupo);
on('grupo-select', 'change', async (e) => {
  grupoActivo = e.target.value || null;
  detenerIntentosEnVivo();
  if (grupoActivo) {
    localStorage.setItem('ep_grupo_activo', grupoActivo);
    await cargarAlumnos();
    cargarTabActiva();
  } else {
    localStorage.removeItem('ep_grupo_activo');
    renderAlumnos([]);
  }
});

async function crearGrupo() {
  const nombre = prompt('Nombre del nuevo grupo (ej. "Epistemología y Pedagogía — 7.º Pedagogía"):');
  if (!nombre || !nombre.trim()) return;
  const ref = await addDoc(collection(db, 'grupos'), { nombre: nombre.trim(), creado: serverTimestamp() });
  await cargarGrupos();
  document.getElementById('grupo-select').value = ref.id;
  grupoActivo = ref.id;
  localStorage.setItem('ep_grupo_activo', grupoActivo);
  cargarAlumnos();
}

on('btn-eliminar-grupo', 'click', eliminarGrupo);

async function eliminarGrupo() {
  if (!grupoActivo) { alert('Elige el grupo que quieres eliminar.'); return; }
  const select = document.getElementById('grupo-select');
  const nombreGrupo = select.options[select.selectedIndex].textContent;
  const ok = confirm(`¿ELIMINAR el grupo "${nombreGrupo}"?\n\nSe borrarán TODOS sus alumnos y calificaciones. Esto NO se puede deshacer.`);
  if (!ok) return;
  const pass = prompt('Para confirmar, escribe tu contraseña del panel docente:');
  if (!pass) return;
  try {
    const cred = EmailAuthProvider.credential(auth.currentUser.email, pass);
    await reauthenticateWithCredential(auth.currentUser, cred);
  } catch { alert('Contraseña incorrecta. No se eliminó nada.'); return; }

  const alumnosSnap = await getDocs(collection(db, 'grupos', grupoActivo, 'alumnos'));
  for (const alumnoDoc of alumnosSnap.docs) {
    const base = ['grupos', grupoActivo, 'alumnos', alumnoDoc.id];
    for (const sub of ['tareas', 'participaciones', 'asistencias', 'uniformes', 'examenes', 'externa', 'proyecto', 'intentos', 'actividades']) {
      const subSnap = await getDocs(collection(db, ...base, sub)).catch(() => null);
      if (subSnap) await Promise.all(subSnap.docs.map(d => deleteDoc(doc(db, ...base, sub, d.id))));
    }
    await deleteDoc(doc(db, 'grupos', grupoActivo, 'alumnos', alumnoDoc.id));
  }
  for (const sub of ['avisos', 'config', 'tareas_catalogo', 'participaciones_catalogo']) {
    const subSnap = await getDocs(collection(db, 'grupos', grupoActivo, sub)).catch(() => null);
    if (subSnap) await Promise.all(subSnap.docs.map(d => deleteDoc(doc(db, 'grupos', grupoActivo, sub, d.id))));
  }
  await deleteDoc(doc(db, 'grupos', grupoActivo));
  alert(`Grupo "${nombreGrupo}" eliminado.`);
  grupoActivo = null; alumnosCache = [];
  localStorage.removeItem('ep_grupo_activo');
  await cargarGrupos();
  renderAlumnos([]);
}

function nombreDelGrupo() {
  const select = document.getElementById('grupo-select');
  return select.options[select.selectedIndex]?.textContent || 'Sin grupo';
}

// ---------- ALUMNOS ----------
function slugNombre(nombre) {
  return nombre.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9\s-]/g, '').replace(/\s+/g, '-');
}
function generarPIN() { return String(Math.floor(1000 + Math.random() * 9000)); }

on('form-alumno', 'submit', agregarAlumno);
on('btn-carga-masiva', 'click', cargaMasiva);

// Carga masiva: un nombre completo por renglón. Omite renglones vacíos y
// nombres que ya existen en el grupo (mismo nombre, sin importar acentos).
async function cargaMasiva() {
  if (!grupoActivo) { alert('Primero elige o crea un grupo.'); return; }
  const area = document.getElementById('carga-masiva-texto');
  const res = document.getElementById('carga-masiva-resultado');
  const nombres = area.value.split(/\r?\n/).map(x => x.replace(/\s+/g, ' ').trim()).filter(Boolean);
  if (nombres.length === 0) { alert('Pega al menos un nombre.'); return; }
  const btn = document.getElementById('btn-carga-masiva');
  btn.disabled = true; btn.textContent = 'Agregando…';

  const existentes = new Set();
  try {
    const snap = await getDocs(collection(db, 'grupos', grupoActivo, 'alumnos'));
    snap.docs.forEach(d => existentes.add(slugNombre(d.data().nombre || '')));
  } catch { /* si falla, se intenta de todos modos */ }

  const agregados = [], omitidos = [];
  for (const nombre of nombres) {
    const id = slugNombre(nombre);
    if (!id) { omitidos.push(`${nombre} (nombre no válido)`); continue; }
    if (existentes.has(id)) { omitidos.push(`${nombre} (ya estaba registrado)`); continue; }
    let idFinal = id, sufijo = 2;
    while ((await getDoc(doc(db, 'grupos', grupoActivo, 'alumnos', idFinal))).exists()) { idFinal = `${id}-${sufijo}`; sufijo++; }
    const pin = generarPIN();
    try {
      await setDoc(doc(db, 'grupos', grupoActivo, 'alumnos', idFinal), { nombre, pin, creado: serverTimestamp() });
      agregados.push({ nombre, pin });
      existentes.add(id);
    } catch (err) { omitidos.push(`${nombre} (error: ${err.message || err})`); }
  }

  btn.disabled = false; btn.textContent = 'Agregar todos';
  area.value = '';
  await cargarAlumnos();
  const textoPins = agregados.map(a => `${a.nombre} — PIN ${a.pin}`).join('\n');
  res.innerHTML = `
    <p class="field-hint" style="margin-top:12px;"><strong>${agregados.length}</strong> alumno(s) agregado(s)${omitidos.length ? ` · ${omitidos.length} omitido(s)` : ''}.</p>
    ${agregados.length ? `<table style="width:100%;border-collapse:collapse;font-size:.9rem;"><thead><tr><th style="text-align:left;padding:4px;border-bottom:1px solid #ccc;">Alumno</th><th style="text-align:right;padding:4px;border-bottom:1px solid #ccc;">PIN</th></tr></thead><tbody>${agregados.map(a => `<tr><td style="padding:4px;border-bottom:1px solid #eee;">${escaparHTML(a.nombre)}</td><td style="padding:4px;border-bottom:1px solid #eee;text-align:right;font-weight:700;">${a.pin}</td></tr>`).join('')}</tbody></table>
    <button type="button" id="btn-copiar-pins" class="btn btn-ghost btn-block" style="margin-top:8px;color:inherit;border-color:#ccc;">Copiar lista de PIN</button>` : ''}
    ${omitidos.length ? `<p class="field-hint" style="margin-top:8px;">Omitidos: ${omitidos.map(escaparHTML).join('; ')}</p>` : ''}`;
  document.getElementById('btn-copiar-pins')?.addEventListener('click', async (e) => {
    try { await navigator.clipboard.writeText(textoPins); e.target.textContent = '✓ Copiada'; }
    catch { e.target.textContent = 'No se pudo copiar'; }
  });
}

async function cargarAlumnos() {
  if (!grupoActivo) return;
  const snap = await getDocs(query(collection(db, 'grupos', grupoActivo, 'alumnos'), orderBy('nombre')));
  // OJO: el id del documento va AL FINAL para que siempre gane. Antes iba
  // primero y, si el documento traía guardado un campo "id" (lo dejaba la
  // corrección de nombre), ese id VIEJO lo pisaba: el panel leía el
  // expediente del nombre anterior, ya vacío, y el alumno salía en ceros.
  alumnosCache = snap.docs.map(d => ({ ...d.data(), id: d.id }));
  autoCatalogo();
  renderAlumnos(alumnosCache);
  // Limpieza: se borra ese campo "id" sobrante de los alumnos que lo traigan.
  snap.docs.filter(d => 'id' in d.data()).forEach(d => {
    updateDoc(d.ref, { id: deleteField() }).catch(err => console.warn('No se pudo limpiar el campo id de', d.id, err));
  });
}

function renderAlumnos(lista) {
  const ul = document.getElementById('lista-alumnos');
  const empty = document.getElementById('alumnos-empty');
  ul.innerHTML = '';
  empty.hidden = lista.length > 0;
  lista.forEach(a => {
    const li = document.createElement('li');
    li.className = 'student-row';
    li.innerHTML = `<span class="student-name">${escaparHTML(a.nombre)}</span><span class="student-pin" title="PIN de acceso del alumno">PIN: ${escaparHTML(a.pin || '—')}</span><button type="button" class="btn-editar-student" data-id="${a.id}" title="Corregir el nombre">Editar</button><button type="button" class="btn-delete-student" data-id="${a.id}" title="Eliminar alumno">Eliminar</button>`;
    ul.appendChild(li);
  });
  ul.querySelectorAll('.btn-editar-student').forEach(btn => btn.addEventListener('click', () => editarNombreAlumno(btn.dataset.id)));
  ul.querySelectorAll('.btn-delete-student').forEach(btn => btn.addEventListener('click', () => eliminarAlumno(btn.dataset.id)));
}

async function agregarAlumno(e) {
  e.preventDefault();
  if (!grupoActivo) { alert('Primero elige o crea un grupo.'); return; }
  const input = document.getElementById('input-alumno-nombre');
  const nombre = input.value.trim();
  if (!nombre) return;
  let id = slugNombre(nombre);
  if (!id) { alert('Ese nombre no es válido.'); return; }
  let idFinal = id, sufijo = 2;
  while ((await getDoc(doc(db, 'grupos', grupoActivo, 'alumnos', idFinal))).exists()) { idFinal = `${id}-${sufijo}`; sufijo++; }
  const pin = generarPIN();
  await setDoc(doc(db, 'grupos', grupoActivo, 'alumnos', idFinal), { nombre, pin, creado: serverTimestamp() });
  input.value = '';
  await cargarAlumnos();
  alert(`Alumno agregado.\n\nDale este PIN de acceso:\n\n${nombre} → PIN ${pin}`);
}

// Subcolecciones y documentos que forman el expediente de un alumno. Si al
// corregir el nombre cambia su identificador, todo esto se muda al nuevo.
const SUBCOLECCIONES_ALUMNO = ['tareas', 'participaciones', 'asistencias', 'uniformes', 'examenes', 'externa', 'proyecto', 'intentos', 'actividades'];

// Datos del alumno para guardar, sin el campo "id" (ese es el nombre del
// documento, no un dato; si se guarda, se queda con el valor viejo).
function sinId(alumno) { const { id, ...resto } = alumno; return resto; }

async function editarNombreAlumno(alumnoId) {
  const alumno = alumnosCache.find(a => a.id === alumnoId);
  if (!alumno) return;
  const nuevo = prompt('Corrige el nombre completo del alumno:', alumno.nombre);
  if (nuevo === null) return;
  const nombre = nuevo.trim();
  if (!nombre) { alert('El nombre no puede quedar vacío.'); return; }
  if (nombre === alumno.nombre) return;

  const idNuevo = slugNombre(nombre);
  if (!idNuevo) { alert('Ese nombre no es válido.'); return; }

  // Caso sencillo: cambian acentos o mayúsculas, pero el identificador es el
  // mismo. Se corrige el texto y ya; no hay nada que mudar.
  if (idNuevo === alumnoId) {
    try { await setDoc(doc(db, 'grupos', grupoActivo, 'alumnos', alumnoId), { ...sinId(alumno), nombre, actualizado: serverTimestamp() }); }
    catch (err) { alert('No se pudo guardar: ' + (err.message || err)); return; }
    await cargarAlumnos();
    alert(`Nombre corregido a "${nombre}".`);
    return;
  }

  if ((await getDoc(doc(db, 'grupos', grupoActivo, 'alumnos', idNuevo))).exists()) {
    alert('Ya hay otro alumno con ese nombre en este grupo. Usa un nombre distinto.');
    return;
  }

  // Si el alumno está contestando un examen en este momento, su celular
  // seguiría guardando en el registro viejo y esas respuestas se perderían.
  // Se pide esperar a que entregue.
  try {
    const intentosSnap = await getDocs(collection(db, 'grupos', grupoActivo, 'alumnos', alumnoId, 'intentos'));
    const enCurso = intentosSnap.docs.filter(d => d.data().estado === 'en_curso');
    if (enCurso.length > 0) {
      alert(`${alumno.nombre} tiene un examen EN CURSO (${enCurso.map(d => ETIQUETAS_EXAMEN[d.id] || d.id).join(', ')}).\n\nEspera a que lo entregue y luego corrige el nombre. Si lo cambias ahora, sus respuestas se guardarían en el registro viejo.`);
      return;
    }
  } catch { /* si no se pudo revisar, se sigue con el aviso normal */ }

  const ok = confirm(`¿Cambiar "${alumno.nombre}" por "${nombre}"?\n\nSe moverá todo su expediente: tareas, participaciones, asistencias, exámenes, proyecto e intentos. No se pierde nada.\n\nIMPORTANTE: a partir de ahora el alumno entrará con su nombre corregido. Su PIN sigue siendo el mismo (${alumno.pin || '—'}). Avísale.`);
  if (!ok) return;

  const li = document.querySelector(`.btn-editar-student[data-id="${CSS.escape(alumnoId)}"]`)?.closest('li');
  let barra = null;
  if (li) {
    barra = document.createElement('div');
    barra.className = 'mudanza-barra';
    barra.innerHTML = '<div class="mudanza-track"><div class="mudanza-fill" style="width:0%"></div></div><span class="mudanza-texto">Preparando…</span>';
    li.appendChild(barra);
  }
  const avanzar = (pct, texto) => {
    if (!barra) return;
    barra.querySelector('.mudanza-fill').style.width = `${pct}%`;
    barra.querySelector('.mudanza-texto').textContent = texto;
  };

  const viejo = ['grupos', grupoActivo, 'alumnos', alumnoId];
  const nuevoBase = ['grupos', grupoActivo, 'alumnos', idNuevo];

  try {
    // 1) Se crea primero el alumno nuevo, conservando su PIN.
    avanzar(5, 'Creando el registro nuevo…');
    await setDoc(doc(db, ...nuevoBase), { ...sinId(alumno), nombre, creado: alumno.creado || serverTimestamp(), actualizado: serverTimestamp() });

    // 2) Se copia el expediente completo.
    const copiados = [];
    for (let i = 0; i < SUBCOLECCIONES_ALUMNO.length; i++) {
      const sub = SUBCOLECCIONES_ALUMNO[i];
      avanzar(10 + Math.round(i / SUBCOLECCIONES_ALUMNO.length * 70), `Copiando ${sub}…`);
      const snap = await getDocs(collection(db, ...viejo, sub)).catch(() => null);
      if (!snap) continue;
      for (const d of snap.docs) {
        await setDoc(doc(db, ...nuevoBase, sub, d.id), d.data());
        copiados.push([sub, d.id]);
      }
    }

    // 3) Se verifica que todo haya llegado ANTES de borrar nada.
    avanzar(85, 'Verificando…');
    for (const [sub, id] of copiados) {
      const chk = await getDoc(doc(db, ...nuevoBase, sub, id));
      if (!chk.exists()) throw new Error(`No se copió ${sub}/${id}. No se borró nada: el alumno original sigue completo.`);
    }

    // 4) Hasta aquí, el registro viejo se borra.
    avanzar(92, 'Quitando el registro anterior…');
    for (const sub of SUBCOLECCIONES_ALUMNO) {
      const snap = await getDocs(collection(db, ...viejo, sub)).catch(() => null);
      if (snap) await Promise.all(snap.docs.map(d => deleteDoc(doc(db, ...viejo, sub, d.id))));
    }
    await deleteDoc(doc(db, ...viejo));

    avanzar(100, 'Listo');
    await cargarAlumnos();
    alert(`Nombre corregido a "${nombre}".\n\nSe movieron ${copiados.length} registro(s) de su expediente. Recuérdale que ahora entra con su nombre corregido y el mismo PIN.`);
  } catch (err) {
    if (barra) barra.querySelector('.mudanza-texto').textContent = 'Error';
    alert('No se completó el cambio de nombre: ' + (err.message || err) + '\n\nEl alumno original NO se borró. Vuelve a intentarlo.');
    await cargarAlumnos();
  }
}

async function eliminarAlumno(alumnoId) {
  const alumno = alumnosCache.find(a => a.id === alumnoId);
  if (!alumno) return;
  if (!confirm(`¿Eliminar a "${alumno.nombre}"? No se puede deshacer.`)) return;
  await deleteDoc(doc(db, 'grupos', grupoActivo, 'alumnos', alumnoId));
  await cargarAlumnos();
}

// ---------- TAREAS Y PARTICIPACIÓN ----------
const CONFIG_TIPO = {
  tareas: { catalogo: 'tareas_catalogo', sub: 'tareas', parcialSelect: 'tareas-parcial', nombreInput: 'tarea-nombre', fechaInput: 'tarea-fecha', btnAgregar: 'btn-agregar-tarea', msgNueva: 'tarea-nueva-msg', listaCatalogo: 'tareas-catalogo-lista', emptyCatalogo: 'tareas-catalogo-empty', calificarWrap: 'tarea-calificar', calificarTitulo: 'tarea-calificar-titulo', calificarLista: 'tarea-calificar-lista', btnGuardarCalif: 'btn-guardar-tarea-calif', msgCalif: 'tarea-calif-msg' },
  participaciones: { catalogo: 'participaciones_catalogo', sub: 'participaciones', parcialSelect: 'part-parcial', nombreInput: 'part-nombre', fechaInput: 'part-fecha', btnAgregar: 'btn-agregar-part', msgNueva: 'part-nueva-msg', listaCatalogo: 'part-catalogo-lista', emptyCatalogo: 'part-catalogo-empty', calificarWrap: 'part-calificar', calificarTitulo: 'part-calificar-titulo', calificarLista: 'part-calificar-lista', btnGuardarCalif: 'btn-guardar-part-calif', msgCalif: 'part-calif-msg' },
};
let itemCalificandoId = { tareas: null, participaciones: null };

on('tareas-parcial', 'change', () => { cargarCatalogo('tareas'); vistaRapida('tareas', { db, grupoActivo, alumnos: alumnosCache, datosDeAlumno }); });
on('part-parcial', 'change', () => { cargarCatalogo('participaciones'); vistaRapida('participacion', { db, grupoActivo, alumnos: alumnosCache, datosDeAlumno }); });
on('btn-agregar-tarea', 'click', () => agregarItemCatalogo('tareas'));
on('btn-agregar-part', 'click', () => agregarItemCatalogo('participaciones'));
on('btn-guardar-tarea-calif', 'click', () => guardarCalificaciones('tareas'));
on('btn-guardar-part-calif', 'click', () => guardarCalificaciones('participaciones'));

async function agregarItemCatalogo(tipo) {
  const cfg = CONFIG_TIPO[tipo];
  if (!grupoActivo) { alert('Elige un grupo primero.'); return; }
  const nombre = document.getElementById(cfg.nombreInput).value.trim();
  const fecha = document.getElementById(cfg.fechaInput).value;
  const parcial = document.getElementById(cfg.parcialSelect).value;
  if (!nombre) { alert('Escribe un nombre.'); return; }
  // Aviso importante: en cuanto una tarea entra al catálogo, empieza a contar
  // para la calificación. Quien no la entregue tendrá cero en ella.
  if (tipo === 'tareas') {
    const ok = confirm(`¿Agregar la tarea "${nombre}" al ${parcial === 'p1' ? 'Parcial 1' : parcial === 'p2' ? 'Parcial 2' : 'Examen Final'}?\n\nDesde este momento cuenta para la calificación: a quien no la entregue le contará como cero en el promedio de tareas.`);
    if (!ok) return;
  }
  try {
    await addDoc(collection(db, 'grupos', grupoActivo, cfg.catalogo), { nombre, fecha, parcial, creado: serverTimestamp() });
  } catch (err) { marcarResultado(cfg.btnAgregar, cfg.msgNueva, false, '', 'No se pudo agregar: ' + (err.message || err)); return; }
  document.getElementById(cfg.nombreInput).value = '';
  marcarResultado(cfg.btnAgregar, cfg.msgNueva, true, '✓ Agregada.', '');
  cargarCatalogo(tipo);
}

// ¿Cuántos alumnos ya tienen calificación (o están exentos) en cada tarea del catálogo? Para marcar en la lista
// cuáles ya se calificaron y cuáles faltan. Se lee una vez por alumno.
async function conteoCalificadas() {
  const cuenta = {};
  await Promise.all(alumnosCache.map(async a => {
    try { (await getDocs(collection(db, 'grupos', grupoActivo, 'alumnos', a.id, 'tareas'))).forEach(d => { const x = d.data(); if (x.exento || (x.calificacion !== undefined && x.calificacion !== null && x.calificacion !== '')) cuenta[d.id] = (cuenta[d.id] || 0) + 1; }); } catch { /* */ }
  }));
  return cuenta;
}
// Después de guardar calificaciones, se actualizan las marcas de las dos listas sin cerrar lo que está abierto.
async function refrescarMarcas() {
  const cuenta = await conteoCalificadas(), tot = alumnosCache.length;
  document.querySelectorAll('[data-marca]').forEach(el => { el.innerHTML = marcaCalificada(cuenta[el.dataset.marca] || 0, tot); });
  document.querySelectorAll('[data-btncal]').forEach(el => { const n = cuenta[el.dataset.btncal] || 0; el.textContent = textoBotonCal(n, tot, el.dataset.flecha || ''); el.classList.remove('cal-hecha', 'cal-medio'); const c = claseBotonCal(n, tot); if (c) el.classList.add(c); });
}
// El botón de calificar dice en qué va: «✅ Calificada», «Calificar · 12 de 21» o «Calificar».
const textoBotonCal = (n, total, flecha = '') => !total || !n ? 'Calificar' + flecha : n >= total ? '✅ Calificada' + flecha : `Calificar · ${n} de ${total}` + flecha;
const claseBotonCal = (n, total) => !total || !n ? '' : n >= total ? 'cal-hecha' : 'cal-medio';
const marcaCalificada = (n, total) => !total ? '' : n >= total ? '<span class="cal-marca si">✅ Calificada</span>' : n > 0 ? `<span class="cal-marca medio">🟡 ${n} de ${total} calificados</span>` : '<span class="cal-marca no">⏳ Sin calificar</span>';
async function cargarCatalogo(tipo) {
  const cfg = CONFIG_TIPO[tipo];
  const cont = document.getElementById(cfg.listaCatalogo);
  const empty = document.getElementById(cfg.emptyCatalogo);
  const calificarWrap = document.getElementById(cfg.calificarWrap);
  if (!cont) return;
  cont.innerHTML = '';
  calificarWrap.hidden = true;
  itemCalificandoId[tipo] = null;
  if (!grupoActivo) { empty.hidden = false; empty.textContent = 'Elige un grupo primero.'; return; }
  const parcial = document.getElementById(cfg.parcialSelect).value;
  let items = [];
  try {
    const snap = await getDocs(collection(db, 'grupos', grupoActivo, cfg.catalogo));
    items = snap.docs.map(d => ({ id: d.id, ...d.data() })).filter(x => x.parcial === parcial).sort((a, b) => (a.fecha || '').localeCompare(b.fecha || ''));
  } catch { items = []; }
  empty.hidden = items.length > 0;
  if (items.length === 0) { empty.textContent = 'Sin registros en este parcial todavía.'; return; }
  // Nota de ayuda arriba de la lista, distinta para cada tipo.
  if (tipo === 'participaciones') {
    const nota = document.createElement('p');
    nota.className = 'field-hint';
    nota.style.margin = '0 0 10px';
    nota.textContent = 'La participación se marca con palomita: cuenta cuántas veces participó cada alumno, no con qué calificación. Desde el Parcial 2, 4 participaciones en clase dan 10 puntos; los otros 15 los dan las actividades de repaso que el alumno termina sin errores en el Aula Virtual (en el Parcial 2, solo los Temas 4 a 7; del Tema 4 basta la parte que entra al examen).';
    cont.appendChild(nota);
  }
  // Para tareas, se recuerda cuántas hay: es el denominador del promedio.
  if (tipo === 'tareas') {
    const nota = document.createElement('p');
    nota.className = 'field-hint';
    nota.style.margin = '0 0 10px';
    nota.textContent = `Hay ${items.length} tarea(s) en este parcial. El promedio se saca sobre ese total: lo no entregado cuenta como cero.`;
    cont.appendChild(nota);
  }
  const cuenta = tipo === 'tareas' ? await conteoCalificadas() : null;
  items.forEach(item => {
    const row = document.createElement('button');
    row.type = 'button'; row.className = 'asis-row';
    row.innerHTML = `<span class="student-name">${escaparHTML(item.nombre)}${item.fecha ? ` <small class="res-extra">(${escaparHTML(item.fecha)})</small>` : ''}</span>${cuenta ? `<span data-marca="${escaparHTML(item.id)}">${marcaCalificada(cuenta[item.id] || 0, alumnosCache.length)}</span>` : ''}<span class="asis-estado-label ${cuenta ? claseBotonCal(cuenta[item.id] || 0, alumnosCache.length) : ''}" ${cuenta ? `data-btncal="${escaparHTML(item.id)}" data-flecha=" →"` : ''}>${cuenta ? textoBotonCal(cuenta[item.id] || 0, alumnosCache.length, ' →') : 'Calificar →'}</span>`;
    row.addEventListener('click', () => calificarItem(tipo, item));
    cont.appendChild(row);
  });
}

async function calificarItem(tipo, item) {
  const cfg = CONFIG_TIPO[tipo];
  itemCalificandoId[tipo] = item.id;
  document.getElementById(cfg.calificarWrap).hidden = false;
  document.getElementById(cfg.calificarTitulo).textContent = `Calificar: ${item.nombre}`;
  const cont = document.getElementById(cfg.calificarLista);
  cont.innerHTML = '<p class="empty-inline">Cargando…</p>';
  const valores = {}, comentarios = {}, exentos = {};
  await Promise.all(alumnosCache.map(async (a) => {
    try { const snap = await getDoc(doc(db, 'grupos', grupoActivo, 'alumnos', a.id, cfg.sub, item.id)); valores[a.id] = snap.exists() ? snap.data().calificacion ?? '' : ''; exentos[a.id] = snap.exists() && !!snap.data().exento; comentarios[a.id] = snap.exists() ? (snap.data().comentario || '') : ''; }
    catch { valores[a.id] = ''; comentarios[a.id] = ''; }
  }));

  // La PARTICIPACIÓN se registra con palomita, no con número: lo que cuenta
  // es cuántas veces participó cada quien contra la meta del parcial, no qué
  // tan bien lo hizo. Las TAREAS sí se califican de 0 a 10.
  const esParticipacion = tipo === 'participaciones';

  cont.innerHTML = `<div class="quiz-actions" style="margin-bottom:12px; display:flex; gap:8px;"><button type="button" class="btn btn-ghost-dark btn-small" data-accion="marcar-diez">${esParticipacion ? 'Marcar a todos' : 'Marcar todos con 10'}</button><button type="button" class="btn btn-ghost-dark btn-small" data-accion="limpiar-todos">${esParticipacion ? 'Quitar a todos (nadie participó)' : 'Limpiar todos'}</button></div>`;
  const filasCont = document.createElement('div');
  filasCont.id = `${cfg.calificarLista}-filas`;
  cont.appendChild(filasCont);
  alumnosCache.forEach(a => {
    const row = document.createElement('div');
    row.className = 'ens-row'; row.dataset.alumnoId = a.id;
    if (esParticipacion) {
      const marcado = valores[a.id] !== '' && valores[a.id] !== undefined && valores[a.id] !== null;
      row.innerHTML = `<label class="part-check" style="display:flex; align-items:center; gap:10px; width:100%; cursor:pointer;"><input type="checkbox" class="part-input" ${marcado ? 'checked' : ''} style="width:22px; height:22px; flex:none;"><span class="student-name">${escaparHTML(a.nombre)}</span></label>`;
    } else {
      row.innerHTML = `<span class="student-name">${escaparHTML(a.nombre)}</span><input type="number" min="0" max="10" step="0.1" class="calif-input" value="${valores[a.id] ?? ''}" placeholder="0-10" ${exentos[a.id] ? 'disabled' : ''}><label class="ex-check" title="Falta justificada: esta tarea no le cuenta en el promedio"><input type="checkbox" class="ex-input" ${exentos[a.id] ? 'checked' : ''}> Exento</label><textarea class="proy-comentario" rows="2" placeholder="Comentarios para el alumno: qué salió bien y qué debe corregir (lo verá en Mi progreso)">${escaparHTML(comentarios[a.id] || '')}</textarea>`;
    }
    filasCont.appendChild(row);
    const ex = row.querySelector('.ex-input'); if (ex) ex.addEventListener('change', () => { const i = row.querySelector('.calif-input'); i.disabled = ex.checked; if (ex.checked) i.value = ''; });
  });
  cont.querySelector('[data-accion="marcar-diez"]').addEventListener('click', () => {
    if (esParticipacion) filasCont.querySelectorAll('.part-input').forEach(inp => { inp.checked = true; });
    else filasCont.querySelectorAll('.calif-input:not(:disabled)').forEach(inp => { inp.value = '10'; });
  });
  cont.querySelector('[data-accion="limpiar-todos"]').addEventListener('click', () => {
    if (!confirm('¿Vaciar la captura de todos los alumnos para esta actividad?')) return;
    if (esParticipacion) filasCont.querySelectorAll('.part-input').forEach(inp => { inp.checked = false; });
    else filasCont.querySelectorAll('.calif-input').forEach(inp => { inp.value = ''; });
  });
  document.getElementById(cfg.calificarWrap).scrollIntoView({ behavior: 'smooth', block: 'start' });
}

async function guardarCalificaciones(tipo) {
  const cfg = CONFIG_TIPO[tipo];
  const itemId = itemCalificandoId[tipo];
  if (!grupoActivo || !itemId) { alert('Elige una tarea o actividad primero.'); return; }
  let item;
  try { const snap = await getDoc(doc(db, 'grupos', grupoActivo, cfg.catalogo, itemId)); item = snap.data(); } catch { alert('No se pudo leer la tarea.'); return; }
  const filas = document.querySelectorAll(`#${cfg.calificarLista} .ens-row`);
  const escrituras = [];
  const esParticipacion = tipo === 'participaciones';
  filas.forEach(row => {
    const alumnoId = row.dataset.alumnoId;
    const ref = doc(db, 'grupos', grupoActivo, 'alumnos', alumnoId, cfg.sub, itemId);
    if (esParticipacion) {
      // Palomita puesta = participó. Se guarda con calificación 10 para que
      // los listados y el rubro combinado del Final la cuenten completa.
      const check = row.querySelector('.part-input');
      if (check && check.checked) {
        escrituras.push(setDoc(ref, { parcial: item.parcial, nombre: item.nombre, fecha: item.fecha, calificacion: 10, actualizado: serverTimestamp() }));
      } else {
        escrituras.push(deleteDoc(ref).catch(() => {}));
      }
      return;
    }
    const input = row.querySelector('.calif-input'), ex = row.querySelector('.ex-input'), comentario = (row.querySelector('.proy-comentario')?.value || '').trim();
    if (ex && ex.checked) { escrituras.push(setDoc(ref, { parcial: item.parcial, nombre: item.nombre, fecha: item.fecha, exento: true, ...(comentario ? { comentario } : {}), actualizado: serverTimestamp() })); }
    else if (input.value === '' && !comentario) { escrituras.push(deleteDoc(ref).catch(() => {})); }
    else {
      const calificacion = input.value === '' ? null : parseFloat(input.value);
      escrituras.push(setDoc(ref, { parcial: item.parcial, nombre: item.nombre, fecha: item.fecha, calificacion, comentario, actualizado: serverTimestamp() }));
    }
  });
  try { await Promise.all(escrituras); } catch (err) { marcarResultado(cfg.btnGuardarCalif, cfg.msgCalif, false, '', 'No se pudo guardar: ' + (err.message || err)); return; }
  marcarResultado(cfg.btnGuardarCalif, cfg.msgCalif, true, '✓ Calificaciones guardadas.', '');
  if (tipo === 'tareas') refrescarMarcas();
}

// ---------- ASISTENCIA ----------
let asistenciaEstados = {};
on('asis-fecha', 'change', cargarAsistencia);
on('asis-parcial', 'change', cargarListasAsistencia);
on('asis-parcial', 'change', () => { cargarAsistencia(); vistaRapida('asistencia', { db, grupoActivo, alumnos: alumnosCache, datosDeAlumno }); });
on('btn-guardar-asistencia', 'click', guardarAsistencia);
const _hoy = new Date();
const elFecha = document.getElementById('asis-fecha');
if (elFecha) elFecha.valueAsDate = _hoy;

async function cargarAsistencia() {
  const cont = document.getElementById('asistencia-lista');
  const empty = document.getElementById('asistencia-empty');
  cont.innerHTML = '';
  if (!grupoActivo) { empty.hidden = false; empty.textContent = 'Elige un grupo primero.'; return; }
  if (alumnosCache.length === 0) { empty.hidden = false; empty.textContent = 'Este grupo aún no tiene alumnos.'; return; }
  empty.hidden = true;
  const fecha = document.getElementById('asis-fecha').value;
  asistenciaEstados = {};
  await Promise.all(alumnosCache.map(async (a) => {
    try { const ref = doc(db, 'grupos', grupoActivo, 'alumnos', a.id, 'asistencias', fecha); const snap = await getDoc(ref); asistenciaEstados[a.id] = snap.exists() ? snap.data().estado : 'presente'; }
    catch { asistenciaEstados[a.id] = 'presente'; }
  }));
  renderAsistenciaLista();
  { const c = document.getElementById('asis-listas'); if (c && c.dataset.g !== grupoActivo) { c.dataset.g = grupoActivo; cargarListasAsistencia(); } }
}

function renderAsistenciaLista() {
  const cont = document.getElementById('asistencia-lista');
  cont.innerHTML = '';
  alumnosCache.forEach(a => {
    const estado = asistenciaEstados[a.id] || 'presente';
    const row = document.createElement('button');
    row.type = 'button'; row.className = `asis-row asis-${estado}`;
    row.innerHTML = `<span class="asis-dot"></span><span class="student-name">${escaparHTML(a.nombre)}</span><span class="asis-estado-label">${ETIQUETA_ESTADO[estado]}</span>`;
    row.addEventListener('click', () => { asistenciaEstados[a.id] = CICLO_ESTADO[estado]; renderAsistenciaLista(); });
    cont.appendChild(row);
  });
}

async function guardarAsistencia() {
  if (!grupoActivo) { alert('Elige un grupo primero.'); return; }
  const fecha = document.getElementById('asis-fecha').value;
  const parcial = document.getElementById('asis-parcial').value;
  if (!fecha) { alert('Elige una fecha.'); return; }
  try {
    await Promise.all(alumnosCache.map(a => {
      const ref = doc(db, 'grupos', grupoActivo, 'alumnos', a.id, 'asistencias', fecha);
      return setDoc(ref, { estado: asistenciaEstados[a.id] || 'presente', fecha, parcial: parcialAsistencia({ fecha }) || parcial, actualizado: serverTimestamp() });
    }));
  } catch (err) { marcarResultado('btn-guardar-asistencia', 'asis-msg', false, '', 'No se pudo guardar: ' + (err.message || err)); return; }
  marcarResultado('btn-guardar-asistencia', 'asis-msg', true, '✓ Asistencia guardada.', '');
  cargarListasAsistencia();
}

// ---------- LISTAS DE ASISTENCIA GUARDADAS: cambiar de fecha o eliminar ----------
const MESES_AS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const DIAS_AS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const fechaAs = f => { const [y, m, d] = f.split('-').map(Number); return `${DIAS_AS[new Date(y, m - 1, d).getDay()]} ${d} de ${MESES_AS[m - 1]} de ${y}`; };
let listasAs = {};
async function cargarListasAsistencia() {
  const cont = document.getElementById('asis-listas');
  if (!cont) return;
  if (!grupoActivo || !alumnosCache.length) { cont.innerHTML = ''; return; }
  cont.innerHTML = '<p class="empty-inline">Buscando listas guardadas…</p>';
  listasAs = {};
  await Promise.all(alumnosCache.map(async a => {
    try { const sn = await getDocs(collection(db, 'grupos', grupoActivo, 'alumnos', a.id, 'asistencias'));
      sn.forEach(d => { const x = d.data(), f = x.fecha || d.id; (listasAs[f] ||= []).push({ al: a.id, id: d.id, x }); }); } catch { /* */ }
  }));
  const F = Object.keys(listasAs).sort().reverse();
  cont.innerHTML = F.length ? F.map(f => { const L = listasAs[f], fal = L.filter(r => r.x.estado === 'falta').length, ret = L.filter(r => r.x.estado === 'retardo').length;
    return `<div class="asis-guardada"><span><b>${escaparHTML(fechaAs(f))}</b><br><small>${L.length} alumnos · ${fal} falta${fal === 1 ? '' : 's'} · ${ret} retardo${ret === 1 ? '' : 's'} · cuenta para ${parcialAsistencia({ fecha: f }) === 'final' ? 'el Examen Final' : 'el Parcial 2'}</small></span>
      <span class="asis-g-btns"><button type="button" class="mz-btn" data-as-ver="${f}">Ver</button><button type="button" class="mz-btn" data-as-mover="${f}">Cambiar fecha</button><button type="button" class="mz-btn btn-danger-lite" data-as-borrar="${f}">Eliminar</button></span></div>`; }).join('')
    : '<p class="empty-inline">Todavía no hay listas guardadas en este grupo.</p>';
  cont.querySelectorAll('[data-as-ver]').forEach(b => b.addEventListener('click', () => { document.getElementById('asis-fecha').value = b.dataset.asVer; cargarAsistencia(); document.getElementById('asis-fecha').scrollIntoView({ behavior: 'smooth', block: 'center' }); }));
  cont.querySelectorAll('[data-as-borrar]').forEach(b => b.addEventListener('click', async () => {
    const f = b.dataset.asBorrar, L = listasAs[f];
    if (!confirm(`¿Eliminar la lista del ${fechaAs(f)}? Se borra la asistencia de ${L.length} alumnos de ese día y no se puede deshacer.`)) return;
    b.disabled = true;
    try { await Promise.all(L.map(r => deleteDoc(doc(db, 'grupos', grupoActivo, 'alumnos', r.al, 'asistencias', r.id)))); }
    catch (e) { alert('No se pudo eliminar: ' + (e.message || e)); }
    cargarListasAsistencia(); cargarAsistencia();
  }));
  cont.querySelectorAll('[data-as-mover]').forEach(b => b.addEventListener('click', async () => {
    const f = b.dataset.asMover, L = listasAs[f];
    const nueva = prompt(`Nueva fecha para la lista del ${fechaAs(f)}.\nEscríbela así: año-mes-día, por ejemplo 2026-11-17`, f);
    if (nueva === null) return;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(nueva) || isNaN(Date.parse(nueva))) { alert('Escribe la fecha como año-mes-día, por ejemplo 2026-11-17.'); return; }
    if (nueva === f) return;
    if (listasAs[nueva] && !confirm(`Ya hay una lista el ${fechaAs(nueva)}. ¿Reemplazarla con esta?`)) return;
    b.disabled = true;
    try {
      await Promise.all(L.map(async r => {
        await setDoc(doc(db, 'grupos', grupoActivo, 'alumnos', r.al, 'asistencias', nueva), { ...r.x, fecha: nueva, parcial: parcialAsistencia({ fecha: nueva }), actualizado: serverTimestamp() });
        if (r.id !== nueva) await deleteDoc(doc(db, 'grupos', grupoActivo, 'alumnos', r.al, 'asistencias', r.id));
      }));
    } catch (e) { alert('No se pudo cambiar la fecha: ' + (e.message || e)); }
    cargarListasAsistencia(); cargarAsistencia();
  }));
}

// ---------- UNIFORMES ----------
on('unif-parcial', 'change', cargarUniformes);
on('btn-guardar-uniformes', 'click', guardarUniformes);

async function cargarUniformes() {
  const cont = document.getElementById('uniformes-lista');
  const empty = document.getElementById('uniformes-empty');
  cont.innerHTML = '';
  if (!grupoActivo) { empty.hidden = false; empty.textContent = 'Elige un grupo primero.'; return; }
  if (alumnosCache.length === 0) { empty.hidden = false; empty.textContent = 'Este grupo aún no tiene alumnos.'; return; }
  empty.hidden = true;
  const parcial = document.getElementById('unif-parcial').value;
  const valores = {};
  await Promise.all(alumnosCache.map(async (a) => {
    try { const snap = await getDoc(doc(db, 'grupos', grupoActivo, 'alumnos', a.id, 'uniformes', parcial)); valores[a.id] = snap.exists() ? (snap.data().faltas ?? 0) : 0; }
    catch { valores[a.id] = 0; }
  }));
  alumnosCache.forEach(a => {
    const row = document.createElement('div');
    row.className = 'ens-row'; row.dataset.alumnoId = a.id;
    row.innerHTML = `<span class="student-name">${escaparHTML(a.nombre)}</span><input type="number" min="0" step="1" class="calif-input" value="${valores[a.id]}" placeholder="Faltas">`;
    cont.appendChild(row);
  });
}

async function guardarUniformes() {
  if (!grupoActivo) { alert('Elige un grupo primero.'); return; }
  const parcial = document.getElementById('unif-parcial').value;
  const filas = document.querySelectorAll('#uniformes-lista .ens-row');
  const escrituras = [];
  filas.forEach(row => {
    const alumnoId = row.dataset.alumnoId;
    const input = row.querySelector('.calif-input');
    const faltas = input.value === '' ? 0 : parseInt(input.value, 10);
    escrituras.push(setDoc(doc(db, 'grupos', grupoActivo, 'alumnos', alumnoId, 'uniformes', parcial), { faltas, actualizado: serverTimestamp() }));
  });
  try { await Promise.all(escrituras); } catch (err) { marcarResultado('btn-guardar-uniformes', 'unif-msg', false, '', 'No se pudo guardar: ' + (err.message || err)); return; }
  marcarResultado('btn-guardar-uniformes', 'unif-msg', true, '✓ Uniformes guardados.', '');
}

// ---------- EXAMEN PRÁCTICO (solo Parcial 2) ----------
// La pestaña del examen práctico se captura únicamente desde la vista rápida
// de arriba. El bloque de abajo (una fila por alumno) quedó duplicado, así que
// se oculta en lugar de borrarlo del HTML, para no romper nada que lo busque.
function ocultarCapturaPracticoAntigua() {
  ['practico-lista', 'practico-empty', 'btn-guardar-practico', 'practico-msg']
    .forEach(id => { const el = document.getElementById(id); if (el) el.hidden = true; });
  // El texto de ayuda de esa sección también sobra: la vista rápida trae el suyo.
  const panel = document.getElementById('tab-practico');
  const ayuda = panel && panel.querySelector(':scope > .field-hint');
  if (ayuda) ayuda.hidden = true;
}
document.addEventListener('DOMContentLoaded', ocultarCapturaPracticoAntigua);

async function cargarPractico() {
  const cont = document.getElementById('practico-lista');
  const empty = document.getElementById('practico-empty');
  cont.innerHTML = '';
  if (!grupoActivo) { empty.hidden = false; empty.textContent = 'Elige un grupo primero.'; return; }
  if (alumnosCache.length === 0) { empty.hidden = false; empty.textContent = 'Este grupo aún no tiene alumnos.'; return; }
  empty.hidden = true;
  const valores = {};
  await Promise.all(alumnosCache.map(async (a) => {
    try { const snap = await getDoc(doc(db, 'grupos', grupoActivo, 'alumnos', a.id, 'practico', 'p2')); valores[a.id] = snap.exists() ? snap.data().calificacion : ''; }
    catch { valores[a.id] = ''; }
  }));
  alumnosCache.forEach(a => {
    const row = document.createElement('div');
    row.className = 'ens-row'; row.dataset.alumnoId = a.id;
    row.innerHTML = `<span class="student-name">${escaparHTML(a.nombre)}</span><input type="number" min="0" max="10" step="0.1" class="calif-input" value="${valores[a.id] ?? ''}" placeholder="0-10"><textarea class="proy-comentario" rows="2" placeholder="Comentarios para el alumno: qué salió bien y qué debe corregir (lo verá en Mi progreso)">${escaparHTML(comentarios[a.id] || '')}</textarea>`;
    cont.appendChild(row);
  });
}

async function guardarPractico() {
  if (!grupoActivo) { alert('Elige un grupo primero.'); return; }
  const filas = document.querySelectorAll('#practico-lista .ens-row');
  const escrituras = [];
  filas.forEach(row => {
    const alumnoId = row.dataset.alumnoId;
    const input = row.querySelector('.calif-input');
    const calificacion = input.value === '' ? null : parseFloat(input.value);
    escrituras.push(setDoc(doc(db, 'grupos', grupoActivo, 'alumnos', alumnoId, 'practico', 'p2'), { calificacion, actualizado: serverTimestamp() }));
  });
  try { await Promise.all(escrituras); } catch (err) { marcarResultado('btn-guardar-practico', 'practico-msg', false, '', 'No se pudo guardar: ' + (err.message || err)); return; }
  marcarResultado('btn-guardar-practico', 'practico-msg', true, '✓ Examen práctico guardado.', '');
}

// ---------- PROYECTO: MI PLATO, MI HISTORIA ----------
const ENTREGAS_PROYECTO = ['entrega1', 'entrega2', 'entregaFinal'];
ENTREGAS_PROYECTO.forEach(entrega => { on(`btn-guardar-${entrega}`, 'click', () => guardarEntregaProyecto(entrega)); });

// ---------- CONCENTRADO DE TRABAJOS ----------
// Alumnos (filas) contra trabajos con Word (columnas). Al inicio, resaltado, el proyecto «Pienso, luego investigo»
// por entrega. Cada celda abre una ventana para ver, calificar y pasar al siguiente alumno sin salir de la tabla.
const TIPOS_WORD = ['cuadro'];
const CLASE_NOMBRE_ZIP = 'Epistemología y Pedagogía';
const CT = { cols: [], datos: {}, enCat: new Set(), grupo: null, dlg: null };
// A qué periodo cuenta una tarea según la fecha de su clase (Parcial 2 o Examen Final).
const marcaParcial = (fecha, corta) => { const f = parcialDe(fecha) === 'final'; return `<span class="td-parcial ${f ? 'fin' : 'p2'}" title="Cuenta para ${f ? 'el Examen Final' : 'el Parcial 2'}">${f ? (corta ? 'Final' : 'Cuenta para el Examen Final') : (corta ? 'P2' : 'Cuenta para el Parcial 2')}</span>`; };
// Última vez que el alumno guardó cambios en el taller (T.actualizado), para ver quién corrigió hoy.
const ctEdicion = T => { const t = T && T.actualizado, d = t && t.toDate ? t.toDate() : typeof t === 'number' ? new Date(t) : null; if (!d || isNaN(d)) return null;
  return { hoy: d.toDateString() === new Date().toDateString(), hora: d.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' }), txt: d.toLocaleString('es-MX', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) }; };
const ctFecha = t => { const d = t && t.toDate ? t.toDate() : typeof t === 'number' ? new Date(t) : t ? new Date(t) : null; return d && !isNaN(d) ? d.toLocaleDateString('es-MX', { day: 'numeric', month: 'short' }) : ''; };
const ctNorm = t => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
on('ct-busca', 'input', () => ctFiltrar());
on('ct-recientes', 'change', () => { if (CT.grupo) ctPintarTabla(); });

function ctColumnas() {
  const tareas = TEMAS_TAREAS.flatMap(t => t.acts.filter(a => califica(a) && TIPOS_WORD.includes(a.tipo))
    .map(a => ({ id: a.id, tipo: 'tarea', a, nombre: a.nombre, icono: a.icono, fecha: t.fechaTexto, orden: t.fecha || '' })));
  const rec = document.getElementById('ct-recientes'); if (!rec || rec.checked) tareas.reverse();
  const D = TALLER_DATA;
  const proy = ENTREGAS_PROYECTO.map(k => ({ id: 'mp-' + k, tipo: 'proyecto', ent: k, icono: '📘', nombre: (D && D.entregas[k] && D.entregas[k].nombre) || k, fecha: ((D && D.entregas[k] && D.entregas[k].fecha) || '') }));
  return [...proy, ...tareas];
}

async function cargarConcentrado() {
  const cont = document.getElementById('ct-tabla'); if (!cont) return;
  if (!grupoActivo) { cont.innerHTML = '<p class="empty-inline">Elige un grupo primero.</p>'; return; }
  if (!alumnosCache.length) { cont.innerHTML = '<p class="empty-inline">Este grupo aún no tiene alumnos.</p>'; return; }
  try { TALLER_DATA = TALLER_DATA || await fetch('data/taller.json').then(r => r.json()); LAB_DATA = LAB_DATA || await fetch('data/laboratorio.json').then(r => r.json()); } catch { /* sin taller */ }
  // Siempre fresco: las calificaciones pudieron cambiar en otras pestañas.
  CT.datos = {}; CT.grupo = grupoActivo; CT_MP = null;
  CT.enCat = new Set();
  try { const sn = await getDocs(collection(db, 'grupos', grupoActivo, 'tareas_catalogo')); sn.forEach(d => CT.enCat.add(d.id)); } catch { /* */ }
  ctPintarTabla();
  const g = grupoActivo, pend = CT.cols.filter(c => !CT.datos[c.id]);
  const est = document.getElementById('ct-estado');
  let hechas = 0; est.textContent = pend.length ? `Cargando ${pend.length} trabajos…` : '';
  const una = async c => { try { CT.datos[c.id] = c.tipo === 'proyecto' ? await ctReunirProyecto(c) : await reunirTareaDig(c.a); } catch (e) { CT.datos[c.id] = { error: true, filas: [] }; } if (g !== grupoActivo) return; hechas++; est.textContent = hechas < pend.length ? `Cargando… ${hechas} de ${pend.length}` : ''; ctPintarColumna(c); };
  // de cuatro en cuatro, para no saturar
  const cola = [...pend]; await Promise.all([0, 1, 2, 3].map(async () => { while (cola.length) await una(cola.shift()); }));
}

// Proyecto: una sola lectura del taller sirve para las tres entregas.
let CT_MP = null;
async function ctReunirProyecto(c) {
  if (!CT_MP || CT_MP.g !== grupoActivo) {
    const filas = await Promise.all(alumnosCache.map(async al => {
      let d = null; try { const s = await getDoc(doc(db, 'grupos', grupoActivo, 'alumnos', al.id, 'investigacion', 'taller')); d = s.exists() ? s.data() : null; } catch { /* */ }
      const cal = {}; await Promise.all(ENTREGAS_PROYECTO.map(async k => { try { const s = await getDoc(doc(db, 'grupos', grupoActivo, 'alumnos', al.id, 'proyecto', k)); cal[k] = s.exists() ? s.data() : {}; } catch { cal[k] = {}; } }));
      return { al, d, cal };
    }));
    CT_MP = { g: grupoActivo, filas };
  }
  const D = TALLER_DATA, k = c.ent, tot = D ? D.preguntas.filter(p => p.entrega === k).length : 0;
  return { filas: CT_MP.filas.map(({ al, d, cal }) => {
    const T = (d && d.datos) || {}, es = d && D ? estadoEntrega(T, D, k) : { entregada: false }, av = (((d && d.avance) || {}).respuestas || {})[k] || 0;
    const ca = cal[k] || {};
    const rc = d && d.datos && D && LAB_DATA ? revisarCitas(textosDe(T, D, k).map(([, t]) => t), refsElegidas(T, D, LAB_DATA, hastaDe(D, k))) : null;
    return { al, d, T, es, av, tot, rc, importado: null, cal: ca.calificacion ?? '', comentario: ca.comentario || '', word: d && d.datos ? T : null };
  }) };
}

// Marca en el encabezado si la tarea está en el catálogo (cuenta para la calificación) o no, con botón para agregarla.
// Etiqueta de modalidad: en equipo o individual.
const marcaModo = a => !a ? '' : enEquipo(a) ? '<span class="td-modo td-modo-eq" title="Tarea en equipo">👥 En equipo</span>' : '<span class="td-modo td-modo-ind" title="Tarea individual">👤 Individual</span>';
function ctMarcaCat(c) {
  if (!c || c.tipo !== 'tarea') return '';
  return CT.enCat.has(catalogoId(c.a.id))
    ? '<span class="ct-cat ct-cat-si" title="Está en el catálogo: cuenta para la calificación">✓ En catálogo</span>'
    : `<span class="ct-cat ct-cat-no" title="No está en el catálogo: no cuenta en el promedio">✗ Fuera del catálogo <button type="button" class="ct-cat-btn" data-ctcat="${c.a.id}">Agregar</button></span>`;
}
function ctPintarTabla() {
  CT.cols = ctColumnas();
  const cont = document.getElementById('ct-tabla');
  cont.innerHTML = `<table class="ct-tabla"><thead><tr><th class="ct-al">Alumno</th>${CT.cols.map(c => `<th class="${c.tipo === 'proyecto' ? 'ct-proy' : ''}" data-col="${c.id}"><span class="ct-ico">${c.icono}</span><b>${escaparHTML(c.nombre)}</b><small>${escaparHTML(c.fecha)}</small>${c.tipo === 'tarea' ? marcaModo(c.a) : ''}${ctMarcaCat(c)}</th>`).join('')}</tr></thead>
    <tbody>${alumnosCache.map(al => `<tr data-al="${al.id}" data-n="${escaparHTML(ctNorm(al.nombre))}"><th class="ct-al" scope="row"><span class="ct-al-n">${escaparHTML(al.nombre)}</span><button type="button" class="ct-al-zip" data-zipal="${al.id}" title="Descargar todo el trabajo de este alumno en un .zip">⬇ .zip</button></th>${CT.cols.map(c => `<td class="${c.tipo === 'proyecto' ? 'ct-proy' : ''}" data-c="${c.id}"><span class="ct-carga">…</span></td>`).join('')}</tr>`).join('')}</tbody>
    <tfoot><tr><th class="ct-al">Todos<button type="button" class="btn btn-small ct-zip ct-zip-grupo" id="ct-zip-grupo" title="Un .zip con una carpeta (.zip) por alumno">⬇ Grupo completo</button></th>${CT.cols.map(c => `<td class="${c.tipo === 'proyecto' ? 'ct-proy' : ''}"><button type="button" class="btn btn-small ct-zip" data-zip="${c.id}" title="Descargar el Word de todos en un .zip">⬇ .zip</button></td>`).join('')}</tr></tfoot></table>`;
  cont.querySelectorAll('[data-zip]').forEach(b => b.addEventListener('click', () => ctZip(CT.cols.find(c => c.id === b.dataset.zip), b)));
  cont.querySelectorAll('[data-zipal]').forEach(b => b.addEventListener('click', () => ctZipAlumno(alumnosCache.find(a => a.id === b.dataset.zipal), b)));
  document.getElementById('ct-zip-grupo')?.addEventListener('click', e => ctZipGrupo(e.currentTarget));
  cont.querySelectorAll('[data-ctcat]').forEach(b => b.addEventListener('click', async () => {
    const a = TAREAS_DIG[b.dataset.ctcat]; if (!a) return;
    if (!confirm(`¿Agregar «${nombreCatalogo(a)}» a las tareas del ${parcialDe(a.fecha) === 'final' ? 'Examen Final' : 'Parcial 2'}?\n\nDesde este momento cuenta para la calificación: a quien no la entregue le contará como cero en el promedio de tareas.`)) return;
    b.disabled = true;
    try {
      await setDoc(doc(db, 'grupos', grupoActivo, 'tareas_catalogo', catalogoId(a.id)), { nombre: nombreCatalogo(a), fecha: a.fecha, parcial: parcialDe(a.fecha), digital: a.id, creado: serverTimestamp() });
      CT.enCat.add(catalogoId(a.id)); const th = b.closest('th'); const m = th && th.querySelector('.ct-cat'); if (m) m.outerHTML = ctMarcaCat(CT.cols.find(c => c.id === a.id));
      try { cargarCatalogo('tareas'); } catch { /* */ }
    } catch (e) { b.disabled = false; alert('No se pudo agregar: ' + (e.message || e)); }
  }));
  CT.cols.forEach(c => { if (CT.datos[c.id]) ctPintarColumna(c); });
  ctFiltrar();
}

const ctFila = (c, alId) => ((CT.datos[c.id] || {}).filas || []).find(x => x.al.id === alId);
function ctCelda(c, x) {
  if (!x) return '<span class="ct-nada">—</span>';
  const nota = x.exento ? '<span class="ct-cal ex">Exento</span>' : x.cal !== '' && x.cal != null ? `<span class="ct-cal">${escaparHTML(String(x.cal))}</span>` : '';
  let est = '';
  if (c.tipo === 'proyecto') {
    const nCit = x.rc ? x.rc.sinRef.length + x.rc.sinCitar.length : 0;
    est = x.es.entregada ? `<span class="ct-ok" title="${x.es.modificada ? 'Lo cambió después de entregarlo' : 'Entregado'}">${x.es.modificada ? '✏️' : '✓'} ${ctFecha(x.es.t)}</span>` : x.importado ? `<span class="ct-ok" title="Subió su Word">📥 ${ctFecha(x.importado.t)}</span>` : x.av ? `<span class="ct-proc">✎ ${x.av}/${x.tot}</span>` : '<span class="ct-nada">—</span>';
    const ed = ctEdicion(x.T);
    if (ed && ed.hoy) est += ` <span class="ct-hoy" title="Lo editó hoy a las ${ed.hora}">🆕 hoy</span>`;
    if (nCit) est += ` <span title="${nCit} cita${nCit === 1 ? '' : 's'} o referencia${nCit === 1 ? '' : 's'} que no coinciden: toca para ver">📎</span>`;
  } else {
    est = x.entregado ? `<span class="ct-ok">✓ ${ctFecha(x.entregado.t)}</span>` : x.word ? '<span class="ct-proc">✎ sin entregar</span>' : '<span class="ct-nada">—</span>';
    if (x.eq) est += ' <span title="Equipo: ' + escaparHTML(x.eq.nombre) + '">👥</span>';
    if (x.ap && !x.ap.si) est += ' <span title="No escribió nada en el trabajo del equipo">✋</span>';
  }
  return `<button type="button" class="ct-abrir" data-abrir="${c.id}|${x.al.id}" title="Ver y calificar">${est}${nota}</button>${x.word ? `<button type="button" class="ct-bajar" data-bajar="${c.id}|${x.al.id}" title="Descargar su Word">⬇</button>` : ''}`;
}
function ctPintarColumna(c) {
  document.querySelectorAll(`#ct-tabla td[data-c="${c.id}"]`).forEach(td => {
    const alId = td.closest('tr').dataset.al;
    td.innerHTML = CT.datos[c.id].error ? '<span class="ct-nada" title="No se pudo cargar">⚠️</span>' : ctCelda(c, ctFila(c, alId));
    td.querySelectorAll('[data-abrir]').forEach(b => b.addEventListener('click', () => ctAbrir(c, alId)));
    td.querySelectorAll('[data-bajar]').forEach(b => b.addEventListener('click', () => ctBajar(c, ctFila(c, alId), b)));
  });
}
function ctFiltrar() {
  const q = ctNorm((document.getElementById('ct-busca') || {}).value || '').trim();
  document.querySelectorAll('#ct-tabla tbody tr').forEach(tr => { tr.hidden = !!q && !tr.dataset.n.includes(q); });
}

async function ctWord(c, x) {
  if (c.tipo === 'proyecto') return wordTaller(x.T, TALLER_DATA, LAB_DATA, c.ent, x.al.nombre, { soloBlob: true });
  return CT.datos[c.id].wordDe(x);
}
async function ctBajar(c, x, b) {
  if (!x || !x.word) return; b.disabled = true;
  try { const r = await ctWord(c, x); bajar(r.blob, r.archivo); } catch (e) { alert('No se pudo generar el Word: ' + (e.message || e)); } finally { b.disabled = false; }
}
// ---- Todo el trabajo de un alumno (individual y en equipo) y el grupo completo
const ctListo = () => CT.cols.every(c => CT.datos[c.id]);
const ctOrdenCols = () => [...CT.cols].sort((a, b) => (a.tipo === 'proyecto') - (b.tipo === 'proyecto') || String(a.orden || '').localeCompare(String(b.orden || '')));
async function ctArchivosAlumno(al) {
  const arch = [], filas = [], usados = new Set();
  const cols = ctOrdenCols();
  for (let i = 0; i < cols.length; i++) {
    const c = cols[i], num = String(i + 1).padStart(2, '0');
    const x = ((CT.datos[c.id] || {}).filas || []).find(f => f.al && f.al.id === al.id);
    const modo = c.tipo === 'proyecto' ? 'Proyecto' : x && x.eq ? `En equipo${x.eq.nombre ? ` (${x.eq.nombre})` : ''}` : 'Individual';
    const est = c.tipo === 'proyecto'
      ? (x && x.es && x.es.entregada ? 'ok' : x && x.importado ? 'ok' : x && x.word ? 'medio' : 'nada')
      : (x && x.exento ? 'exento' : x && x.entregado ? 'ok' : x && x.word ? 'medio' : 'nada');
    const cal = x && x.cal !== undefined && x.cal !== null && x.cal !== '' && !isNaN(Number(x.cal)) ? Number(x.cal) : null;
    let archivo = '';
    if (x && x.word) {
      try {
        const rr = await ctWord(c, x);
        let nom = `${num}_${rr.archivo}`; while (usados.has(nom)) nom = nom.replace(/\.docx$/, '_b.docx'); usados.add(nom);
        arch.push([nom, new Uint8Array(await rr.blob.arrayBuffer())]); archivo = nom;
      } catch { archivo = '(no se pudo generar)'; }
    }
    filas.push({ num, c, modo, est, cal, archivo });
  }
  // Resumen en Word, legible para el docente y para Coordinación.
  const n = k => filas.filter(f => f.est === k).length, conCal = filas.filter(f => f.cal !== null);
  const prom = conCal.length ? Math.round(conCal.reduce((s, f) => s + f.cal, 0) / conCal.length * 10) / 10 : null;
  const ESTADO = { ok: ['✓ Entregada', '2F6B3F', 'E3F0E5'], medio: ['✎ Empezada, sin entregar', '8F5F17', 'FBF0DC'], nada: ['✗ Sin trabajo', 'A63D2F', 'F8E3DF'], exento: ['○ Exento (falta justificada)', '5E584F', 'EFEBE3'] };
  const D = new DocITES();
  const hoyTxt = new Date().toLocaleDateString('es-MX', { day: 'numeric', month: 'long', year: 'numeric' });
  D.h1('Resumen de trabajos del alumno', `${CLASE_NOMBRE_ZIP} · Grupo ${grupoActivo} · al ${hoyTxt}`);
  D.p([[al.nombre, { fuente: 'Georgia', b: true, tam: 16 }]], { despues: 160 });
  D.tabla([
    [{ t: 'Actividades del curso', b: true }, { t: String(filas.length) }, { t: 'Entregadas', b: true }, { t: `${n('ok')} de ${filas.length - n('exento')}`, b: true, color: '2F6B3F' }],
    [{ t: 'Empezadas, sin entregar', b: true }, { t: String(n('medio')), color: n('medio') ? '8F5F17' : null }, { t: 'Sin trabajo', b: true }, { t: String(n('nada')), b: !!n('nada'), color: n('nada') ? 'A63D2F' : null }],
    [{ t: 'Promedio de lo calificado', b: true }, { t: prom === null ? 'Sin calificaciones' : `${prom} (de ${conCal.length} calificadas)`, b: prom !== null }, { t: 'Exento', b: true }, { t: String(n('exento')) }],
  ], { anchos: [2700, 2000, 2400, 2260], encabezado: false, cebra: false });
  D.h2('Detalle por actividad');
  D.tabla([
    ['N.º', 'Actividad', 'Fecha', 'Modalidad', 'Estado', 'Calif.'],
    ...filas.map(f => { const [t, col, fondo] = ESTADO[f.est];
      return [{ t: f.num, color: '5E584F' }, { t: f.c.nombre, b: true }, { t: f.c.fecha || '—', tam: 9 }, { t: f.modo, tam: 9 }, { t, color: col, b: true, fondo, tam: 9 }, { t: f.cal === null ? '—' : String(f.cal), b: f.cal !== null, color: f.cal !== null && f.cal < 6 ? 'A63D2F' : null }]; }),
  ], { anchos: [620, 3300, 1500, 1500, 1720, 720] });
  D.nota('Los documentos Word de este archivo llevan el mismo número de la tabla (por ejemplo, «03_…»). Las actividades sin trabajo no tienen documento.');
  arch.unshift([`00_Resumen_${slugArchivo(al.nombre)}.docx`, new Uint8Array(await D.blob().arrayBuffer())]);
  return { arch, conWord: arch.length - 1 };
}
async function ctZipAlumno(al, b) {
  const msg = document.getElementById('ct-zip-msg'); if (!al) return;
  if (!ctListo()) { msg.textContent = 'Espera a que termine de cargar toda la tabla.'; return; }
  b.disabled = true; msg.textContent = `Armando el trabajo de ${al.nombre}…`;
  try { const { arch, conWord } = await ctArchivosAlumno(al); bajar(new Blob([zipDocx(arch)], { type: 'application/zip' }), `${slugArchivo(al.nombre)}_${slugArchivo(grupoActivo)}.zip`); msg.textContent = `✓ ${al.nombre}: el resumen y ${conWord} documentos en el .zip`; }
  catch (e) { msg.textContent = 'No se pudo armar el .zip: ' + (e.message || e); } finally { b.disabled = false; }
}
async function ctZipGrupo(b) {
  const msg = document.getElementById('ct-zip-msg');
  if (!ctListo()) { msg.textContent = 'Espera a que termine de cargar toda la tabla.'; return; }
  b.disabled = true; const tot = alumnosCache.length, fuera = [];
  try {
    for (let i = 0; i < tot; i++) {
      const al = alumnosCache[i]; msg.textContent = `Armando el grupo completo… ${i + 1} de ${tot} (${al.nombre})`;
      const { arch } = await ctArchivosAlumno(al);
      fuera.push([`${slugArchivo(al.nombre)}.zip`, new Uint8Array(await zipDocx(arch).arrayBuffer())]);
    }
    bajar(new Blob([zipDocx(fuera)], { type: 'application/zip' }), `${slugArchivo(CLASE_NOMBRE_ZIP)}_${slugArchivo(grupoActivo)}_grupo_completo.zip`);
    msg.textContent = `✓ Grupo completo: ${tot} alumnos, cada uno en su propio .zip`;
  } catch (e) { msg.textContent = 'No se pudo armar el .zip del grupo: ' + (e.message || e); } finally { b.disabled = false; }
}

async function ctZip(c, b) {
  const msg = document.getElementById('ct-zip-msg'), D = CT.datos[c.id];
  if (!D) { msg.textContent = 'Espera a que termine de cargar ese trabajo.'; return; }
  const vistos = new Set(), con = D.filas.filter(x => x.word && !(x.eq && vistos.has(x.eq.id)) && (x.eq ? vistos.add(x.eq.id) : true));
  if (!con.length) { msg.textContent = `«${c.nombre}»: todavía nadie tiene trabajo.`; return; }
  b.disabled = true; msg.textContent = `Armando ${con.length} documentos de «${c.nombre}»…`;
  try { const docs = []; for (const x of con) docs.push(await ctWord(c, x)); await bajarZip(docs, `${slugArchivo(c.nombre)}_${slugArchivo(grupoActivo)}.zip`); msg.textContent = `✓ ${docs.length} documentos de «${c.nombre}» en el .zip`; }
  catch (e) { msg.textContent = 'No se pudo armar el .zip: ' + (e.message || e); } finally { b.disabled = false; }
}

// ---- Archivo para el alumno (p. ej., su Word corregido): se guarda en Firestore (la lista en «archivos»
// y el contenido en «archivosContenido») y el alumno lo descarga desde Mi progreso.
const CT_MAX_ARCH = 700 * 1024;
const ctClaveArch = c => c.tipo === 'proyecto' ? 'proyecto-' + c.ent : 'tarea-' + c.id;
async function ctPintarArchivo(c, x) {
  const box = document.getElementById('ct-arch'); if (!box) return;
  const k = ctClaveArch(c), base = ['grupos', grupoActivo, 'alumnos', x.al.id];
  let a = null; try { const s = await getDoc(doc(db, ...base, 'archivos', k)); a = s.exists() ? s.data() : null; } catch { /* */ }
  if (!document.getElementById('ct-arch') || document.getElementById('ct-dlg-tit').textContent !== x.al.nombre) return;
  box.innerHTML = `<p class="ct-arch-t">📎 Archivo para el alumno <small>(lo descarga en Mi progreso)</small></p>
    ${a ? `<p class="ct-arch-ya">✓ <b>${escaparHTML(a.nombre)}</b> · ${Math.max(1, Math.round((a.tam || 0) / 1024))} KB <button type="button" class="btn btn-small btn-ghost-dark" id="ct-arch-quitar">Quitar</button></p>` : ''}
    <label class="ct-arch-sel"><input type="file" id="ct-arch-in" accept=".docx,.doc,.pdf,.xlsx,.pptx,.jpg,.jpeg,.png"> <span class="btn btn-small">${a ? 'Reemplazar archivo' : '⬆ Adjuntar archivo (Word corregido, PDF…)'}</span></label>
    <input type="text" id="ct-arch-nota" maxlength="200" placeholder="Nota opcional para el alumno (p. ej., «Tu trabajo con las citas corregidas»)" value="${escaparHTML((a && a.nota) || '')}">
    <span class="field-hint" id="ct-arch-msg"></span>`;
  const msg = document.getElementById('ct-arch-msg');
  document.getElementById('ct-arch-in').addEventListener('change', async ev => {
    const f = ev.target.files[0]; if (!f) return;
    if (f.size > CT_MAX_ARCH) { msg.textContent = `El archivo pesa ${Math.round(f.size / 1024)} KB; el máximo es 700 KB. Quítale imágenes o guárdalo como PDF.`; ev.target.value = ''; return; }
    msg.textContent = 'Subiendo…';
    try {
      const buf = new Uint8Array(await f.arrayBuffer()); let bin = ''; for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
      const nota = (document.getElementById('ct-arch-nota').value || '').trim();
      await setDoc(doc(db, ...base, 'archivosContenido', k), { b64: btoa(bin) });
      await setDoc(doc(db, ...base, 'archivos', k), { nombre: f.name, tipo: f.type || '', tam: f.size, trabajo: c.nombre, nota, t: serverTimestamp() });
      ctPintarArchivo(c, x); 
    } catch (e) { msg.textContent = 'No se pudo subir: ' + (e.message || e); }
  });
  document.getElementById('ct-arch-nota').addEventListener('change', async ev => { if (!a) return; try { await setDoc(doc(db, ...base, 'archivos', k), { nota: ev.target.value.trim() }, { merge: true }); msg.textContent = '✓ Nota guardada'; } catch { /* */ } });
  const q = document.getElementById('ct-arch-quitar');
  if (q) q.addEventListener('click', async () => { if (!confirm('¿Quitar el archivo? El alumno ya no podrá descargarlo.')) return; try { await deleteDoc(doc(db, ...base, 'archivos', k)); await deleteDoc(doc(db, ...base, 'archivosContenido', k)); ctPintarArchivo(c, x); } catch (e) { msg.textContent = 'No se pudo quitar: ' + (e.message || e); } });
}

// ---- Ventana de calificar: ver, calificar, «Guardar y siguiente»
function ctVisibles() { return [...document.querySelectorAll('#ct-tabla tbody tr')].filter(tr => !tr.hidden).map(tr => tr.dataset.al); }
function ctAbrir(c, alId) {
  const dlg = document.getElementById('ct-dlg'), cu = document.getElementById('ct-dlg-cuerpo'), x = ctFila(c, alId);
  if (!x) return;
  const orden = ctVisibles(), i = orden.indexOf(alId), sig = orden[i + 1], ant = orden[i - 1];
  const e = escaparHTML;
  let info = '';
  if (c.tipo === 'proyecto') {
    const pl = x.T.plat || {}, cp = Object.entries(pl).filter(([n, v]) => v > 50 && numsDe(TALLER_DATA, c.ent).includes(Number(n))).map(([n]) => n);
    info = `<p><b>Pregunta de investigación:</b> ${e((x.d && x.d.pregunta) || '—')}</p>
      ${ctEdicion(x.T) ? `<p><b>Última edición:</b> ${e(ctEdicion(x.T).txt)}${ctEdicion(x.T).hoy ? ' · 🆕 hoy' : ''}</p>` : ''}
      <p><b>Avance:</b> ${x.av} de ${x.tot} preguntas${x.es.entregada ? ` · ${x.es.modificada ? '✏️ la cambió después de entregarla' : '✓ entregada'} el ${e(ctFecha(x.es.t))}` : x.importado ? ` · 📥 subió su Word el ${e(ctFecha(x.importado.t))}` : ' · sin entregar'}</p>
      ${x.rc && x.rc.sinRef.length ? `<p class="ct-alerta">📎 Cita a autores que no están en sus referencias: ${e(x.rc.sinRef.join(', '))}</p>` : ''}
      ${x.rc && x.rc.sinCitar.length ? `<p class="ct-alerta">📎 Referencias que no cita en el texto: ${e(x.rc.sinCitar.join('; '))}</p>` : ''}
      ${cp.length ? `<p class="ct-alerta">⚠️ Preguntas con menos de 50 % de texto propio (casi todo es la respuesta base): ${e(cp.join(', '))}</p>` : ''}
      ${x.d ? `<details><summary>Leer sus respuestas</summary>${(TALLER_DATA ? TALLER_DATA.preguntas.filter(p => numsDe(TALLER_DATA, c.ent).includes(p.n)) : []).map(p => `<p class="ct-resp"><b>${p.n}. ${e(p.texto)}</b><br>${e(((x.T.respuestas || {})[p.n]) || '—')}</p>`).join('')}</details>` : '<p><i>Aún no entra al taller.</i></p>'}`;
  } else {
    info = `<p><b>Entrega:</b> ${x.entregado ? `✓ ${e(ctFecha(x.entregado.t))}` : x.word ? '✎ lo empezó, sin entregar' : 'sin trabajo'}${x.eq ? ` · 👥 ${e(x.eq.nombre)}` : ''}</p>
      <p><b>Sugerida: ${e(String(x.sug.nota))}</b> <small>· ${e(x.sug.detalle)}</small></p>
      ${x.ap && !x.ap.si ? '<p class="ct-alerta">✋ No escribió nada en el trabajo del equipo.</p>' : ''}
      ${x.resumen ? `<details><summary>Ver el resumen del trabajo</summary><p class="ct-resp">${e(x.resumen)}</p></details>` : ''}
      ${CT.enCat.has(catalogoId(c.a.id)) ? '' : '<p class="ct-alerta">⚠️ Esta tarea todavía no está en el catálogo: la calificación se guarda, pero no cuenta en el promedio hasta que la agregues (Tareas → Tareas digitales).</p>'}`;
  }
  cu.innerHTML = `<div class="ct-dlg-cab"><div><small>${e(c.icono)} ${e(c.nombre)}</small><h3 id="ct-dlg-tit">${e(x.al.nombre)}</h3></div><button type="button" class="ct-x" id="ct-cerrar" aria-label="Cerrar">✕</button></div>
    <div class="ct-dlg-info">${info}</div>
    <div class="ct-dlg-cal">
      <label><span>Calificación</span><input type="number" min="0" max="10" step="0.1" class="calif-input" id="ct-cal" value="${e(String(x.cal ?? ''))}" placeholder="0-10" ${x.exento ? 'disabled' : ''}></label>
      ${c.tipo === 'tarea' ? `<button type="button" class="btn btn-small btn-ghost-dark" id="ct-usar">Usar sugerida (${e(String(x.sug.nota))})</button><label class="ct-ex"><input type="checkbox" id="ct-ex" ${x.exento ? 'checked' : ''}> Exento (falta justificada)</label>` : ''}
      ${c.tipo === 'proyecto' ? `<textarea id="ct-com" rows="3" placeholder="Comentarios para el alumno: qué salió bien y qué debe corregir (lo verá en Mi progreso)">${e(x.comentario || '')}</textarea>` : ''}
    </div>
    <div class="ct-arch" id="ct-arch"><span class="field-hint">Buscando archivos compartidos…</span></div>
    <p class="save-msg" id="ct-msg" hidden></p>
    <div class="ct-dlg-acc">
      <button type="button" class="btn btn-small btn-ghost-dark" id="ct-ant" ${ant ? '' : 'disabled'}>← Anterior</button>
      ${x.word ? '<button type="button" class="btn btn-small" id="ct-word">⬇ Word</button>' : ''}
      <button type="button" class="btn btn-small btn-ghost-dark" id="ct-guardar">Guardar</button>
      <button type="button" class="btn btn-small btn-primary" id="ct-sig">${sig ? 'Guardar y siguiente →' : 'Guardar y cerrar'}</button>
    </div>`;
  const $d = id => document.getElementById(id);
  $d('ct-cerrar').addEventListener('click', () => dlg.close());
  if ($d('ct-usar')) $d('ct-usar').addEventListener('click', () => { if (!$d('ct-ex').checked) $d('ct-cal').value = x.sug.nota; });
  if ($d('ct-ex')) $d('ct-ex').addEventListener('change', ev => { $d('ct-cal').disabled = ev.target.checked; if (ev.target.checked) $d('ct-cal').value = ''; });
  if ($d('ct-word')) $d('ct-word').addEventListener('click', ev => ctBajar(c, x, ev.currentTarget));
  const guardar = async () => {
    const msg = $d('ct-msg'), v = $d('ct-cal').value, ex = $d('ct-ex') ? $d('ct-ex').checked : false;
    if (v !== '' && (isNaN(parseFloat(v)) || parseFloat(v) < 0 || parseFloat(v) > 10)) { msg.textContent = 'La calificación va de 0 a 10.'; msg.hidden = false; return false; }
    try {
      if (c.tipo === 'proyecto') {
        const comentario = ($d('ct-com').value || '').trim(), calificacion = v === '' ? null : parseFloat(v);
        await setDoc(doc(db, 'grupos', grupoActivo, 'alumnos', x.al.id, 'proyecto', c.ent), { calificacion, comentario, actualizado: serverTimestamp() });
        x.cal = calificacion ?? ''; x.comentario = comentario;
        const m = CT_MP && CT_MP.filas.find(y => y.al.id === x.al.id); if (m) m.cal[c.ent] = { calificacion, comentario };
      } else {
        const a = c.a, ref = doc(db, 'grupos', grupoActivo, 'alumnos', x.al.id, 'tareas', catalogoId(a.id));
        if (ex) await setDoc(ref, { parcial: parcialDe(a.fecha), nombre: nombreCatalogo(a), fecha: a.fecha, exento: true, actualizado: serverTimestamp() });
        else if (v === '') await deleteDoc(ref).catch(() => {});
        else await setDoc(ref, { parcial: parcialDe(a.fecha), nombre: nombreCatalogo(a), fecha: a.fecha, calificacion: Math.max(0, Math.min(10, parseFloat(v))), actualizado: serverTimestamp() });
        x.exento = ex; x.cal = ex || v === '' ? '' : Math.max(0, Math.min(10, parseFloat(v)));
        refrescarMarcas();
      }
      ctPintarColumna(c); msg.textContent = '✓ Guardado.'; msg.hidden = false; return true;
    } catch (er) { msg.textContent = 'No se pudo guardar: ' + (er.message || er); msg.hidden = false; return false; }
  };
  $d('ct-guardar').addEventListener('click', guardar);
  $d('ct-sig').addEventListener('click', async () => { if (!(await guardar())) return; if (sig) ctAbrir(c, sig); else dlg.close(); });
  $d('ct-ant').addEventListener('click', () => { if (ant) ctAbrir(c, ant); });
  ctPintarArchivo(c, x);
  if (!dlg.open) dlg.showModal();
  setTimeout(() => { const i = $d('ct-cal'); if (i && !i.disabled) i.focus(); }, 30);
}

async function cargarProyecto() {
  const empty = document.getElementById('proyecto-empty');
  if (!grupoActivo) { empty.hidden = false; empty.textContent = 'Elige un grupo primero.'; return; }
  if (alumnosCache.length === 0) { empty.hidden = false; empty.textContent = 'Este grupo aún no tiene alumnos.'; return; }
  empty.hidden = true;
  cargarAvanceTaller();
  for (const entrega of ENTREGAS_PROYECTO) { await cargarEntregaProyecto(entrega); }
}

// ---- Avance en el Taller del investigador (grupos/{g}/alumnos/{a}/investigacion/taller)
let TALLER_DATA = null, LAB_DATA = null, TALLER_ENT = 'entrega1';
const bajar = (blob, nombre) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nombre; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); };
// Junta varios Word en un .zip (nombres únicos) y lo descarga.
async function bajarZip(docs, nombre) {
  const usados = new Set(), arch = [];
  for (const { blob, archivo } of docs) { let n = archivo, i = 2; while (usados.has(n)) n = archivo.replace(/\.docx$/, `_${i++}.docx`); usados.add(n); arch.push([n, new Uint8Array(await blob.arrayBuffer())]); }
  bajar(new Blob([zipDocx(arch)], { type: 'application/zip' }), nombre);
}
const fechaCorta = t => new Date(t).toLocaleString('es-MX', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
async function cargarAvanceTaller() {
  const cont = document.getElementById('taller-avance');
  if (!cont) return;
  cont.innerHTML = '<p class="empty-inline">Cargando…</p>';
  try { TALLER_DATA = TALLER_DATA || await fetch('data/taller.json').then(r => r.json()); LAB_DATA = LAB_DATA || await fetch('data/laboratorio.json').then(r => r.json()); } catch { cont.innerHTML = '<p class="empty-inline">No se pudo cargar el taller.</p>'; return; }
  const D = TALLER_DATA, totales = {}; D.preguntas.forEach(p => { totales[p.entrega] = (totales[p.entrega] || 0) + 1; });
  const filas = await Promise.all(alumnosCache.map(async a => {
    try { const s = await getDoc(doc(db, 'grupos', grupoActivo, 'alumnos', a.id, 'investigacion', 'taller')); return [a, s.exists() ? s.data() : null]; }
    catch { return [a, null]; }
  }));
  const fecha = t => t && t.toDate ? t.toDate().toLocaleString('es-MX', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—';
  const N = { P: 'Positivista', I: 'Interpretativo', S: 'Sociocrítico', M: 'Mixto' };
  const empezaron = filas.filter(([, d]) => d).length;
  const pal = t => (String(t || '').trim().match(/\S+/g) || []).length;
  // Texto propio: promedio de lo que NO es respuesta base, en las preguntas de la entrega que tienen texto.
  const propio = (d, ent) => { const T = d.datos || {}, pl = T.plat || {}, ns = numsDe(D, ent).filter(n => pal((T.respuestas || {})[n]) && n in pl); return ns.length ? Math.round(ns.reduce((s, n) => s + (100 - pl[n]), 0) / ns.length) : null; };
  const nEnt = { entrega1: 'Entrega 1', entrega2: 'Entrega 2', entregaFinal: 'Entrega final' };
  cont.innerHTML = `<p class="field-hint"><b>${empezaron} de ${filas.length}</b> alumnos ya entraron al taller. 📬 = la entregó (con fecha) · ✏️ = la cambió después de entregarla. <b>Propio</b> = qué parte de sus respuestas escribió él y no es la respuesta base de la plataforma (se pide al menos 50 %).</p>
    <div class="taller-bajar"><span>Descargar en Word:</span>${Object.entries(nEnt).map(([k, n]) => `<button type="button" class="chip-mon" data-ent="${k}" aria-pressed="${k === TALLER_ENT}">${n}</button>`).join('')}
      <button type="button" class="btn btn-small" id="taller-zip">⬇ Todos en .zip</button><span class="field-hint" id="taller-zip-msg"></span></div>
    <div class="taller-tabla-wrap"><table class="taller-tabla"><thead><tr><th>Alumno</th><th>Pregunta de investigación</th><th>Etapas</th><th>E1</th><th>E2</th><th>Final</th><th>Propio</th><th>Última vez</th><th></th></tr></thead><tbody>
    ${filas.map(([a, d]) => {
      if (!d) return `<tr class="sin"><td>${escaparHTML(a.nombre)}</td><td colspan="8"><i>Aún no entra al taller</i></td></tr>`;
      const av = d.avance || {}, r = av.respuestas || {}, et = (av.etapas || []).filter(Boolean).length, T = d.datos || {};
      const c = k => { const es = estadoEntrega(T, D, k); return `<td class="${(r[k] || 0) === totales[k] ? 'ok' : ''}">${r[k] || 0}/${totales[k]}${es.entregada ? `<br><small title="${es.modificada ? 'La cambió después de entregarla' : 'Entregada'}">${es.modificada ? '✏️' : '📬'} ${fechaCorta(es.t)}</small>` : ''}</td>`; };
      const pr = propio(d, TALLER_ENT);
      return `<tr><td>${escaparHTML(a.nombre)}</td><td class="preg">${escaparHTML(d.pregunta || '—')}${d.paradigma ? `<br><small>${N[d.paradigma] || ''}</small>` : ''}</td><td>${et}/6</td>${c('entrega1')}${c('entrega2')}${c('entregaFinal')}<td class="${pr === null ? '' : pr >= 50 ? 'ok' : 'mal'}">${pr === null ? '—' : pr + ' %'}</td><td>${fecha(d.actualizado)}</td><td class="taller-acc"><button type="button" class="btn btn-small taller-ver" data-id="${a.id}">Ver</button><button type="button" class="btn btn-small taller-word" data-id="${a.id}" title="Descargar su Word de la entrega elegida arriba">⬇ Word</button></td></tr>
        <tr class="taller-det" id="tdet-${a.id}" hidden><td colspan="9"></td></tr>`;
    }).join('')}</tbody></table></div>`;
  const datos = Object.fromEntries(filas.map(([a, d]) => [a.id, d])), nombreDe = id => (alumnosCache.find(a => a.id === id) || {}).nombre || '';
  cont.querySelectorAll('[data-ent]').forEach(b => b.addEventListener('click', () => { TALLER_ENT = b.dataset.ent; cargarAvanceTaller(); }));
  cont.querySelectorAll('.taller-word').forEach(b => b.addEventListener('click', async () => {
    b.disabled = true; try { await wordTaller(datos[b.dataset.id].datos || {}, D, LAB_DATA, TALLER_ENT, nombreDe(b.dataset.id)); } finally { b.disabled = false; }
  }));
  document.getElementById('taller-zip').addEventListener('click', async e => {
    const b = e.currentTarget, msg = document.getElementById('taller-zip-msg'), con = filas.filter(([, d]) => d && d.datos);
    if (!con.length) { msg.textContent = 'Nadie ha escrito todavía.'; return; }
    b.disabled = true; msg.textContent = `Armando ${con.length} documentos…`;
    try {
      const docs = []; for (const [a, d] of con) docs.push(await wordTaller(d.datos, D, LAB_DATA, TALLER_ENT, a.nombre, { soloBlob: true }));
      await bajarZip(docs, `Pienso_luego_investigo_${{ entrega1: 'Entrega_1', entrega2: 'Entrega_2', entregaFinal: 'Entrega_final' }[TALLER_ENT]}_${slugArchivo(grupoActivo)}.zip`);
      msg.textContent = `✓ ${docs.length} documentos en el .zip`;
    } catch (er) { msg.textContent = 'No se pudo armar el .zip: ' + (er.message || er); } finally { b.disabled = false; }
  });
  cont.querySelectorAll('.taller-ver').forEach(b => b.addEventListener('click', () => {
    const tr = document.getElementById('tdet-' + b.dataset.id), d = datos[b.dataset.id].datos || {};
    if (!tr.hidden) { tr.hidden = true; b.textContent = 'Ver'; return; }
    const o = d.objetivos || {}, e = x => escaparHTML(x || '—'), pl = d.plat || {};
    tr.firstElementChild.innerHTML = `<div class="taller-detalle">
      <p><b>Tema:</b> ${e(d.tema)}</p><p><b>Problema:</b> ${e(d.problema)}</p><p><b>Pregunta:</b> ${e(d.pregunta)}</p>
      <p><b>Objetivo general:</b> ${e(o.general)}</p><p><b>Específicos:</b></p><ol>${(o.especificos || []).filter(x => x.trim()).map(x => `<li>${e(x)}</li>`).join('') || '<li>—</li>'}</ol>
      <p><b>Hipótesis o supuesto:</b> ${e(o.hipotesis)} <b>Me desmentiría que:</b> ${e(o.refutaria)}</p>
      ${(d.matriz || []).length ? `<p><b>Matriz:</b></p><ul>${d.matriz.map(f => `<li>${e(f.objetivo)} → ${e(f.tecnica)} · ${e(f.instrumento)} · ${e(f.participantes)}</li>`).join('')}</ul>` : ''}
      ${d.intro ? `<details><summary>Introducción <small>(${pal(d.intro)} palabras)</small></summary><p class="taller-resp">${e(d.intro)}</p></details>` : ''}
      ${D.preguntas.map(p => { const t = (d.respuestas || {})[p.n], w = pal(t); return `<details><summary>${p.n}. ${escaparHTML(p.texto)} <small>(${w} palabras${w && p.n in pl ? ` · ${100 - pl[p.n]} % propio${pl[p.n] > 50 ? ' ⚠️' : ''}` : ''})</small></summary><p class="taller-resp">${e(t)}</p></details>`; }).join('')}
      ${d.guion ? `<details><summary>Guion (ya no hay defensa oral)</summary><p class="taller-resp">${e(d.guion)}</p></details>` : ''}</div>`;
    tr.hidden = false; b.textContent = 'Ocultar';
  }));
}

async function cargarEntregaProyecto(entrega) {
  const cont = document.getElementById(`proyecto-${entrega}-lista`);
  if (!cont) return;
  cont.innerHTML = '<p class="empty-inline">Cargando…</p>';
  const valores = {};
  const comentarios = {};
  await Promise.all(alumnosCache.map(async (a) => {
    try { const snap = await getDoc(doc(db, 'grupos', grupoActivo, 'alumnos', a.id, 'proyecto', entrega)); valores[a.id] = snap.exists() ? snap.data().calificacion : ''; comentarios[a.id] = snap.exists() ? (snap.data().comentario || '') : ''; }
    catch { valores[a.id] = ''; comentarios[a.id] = ''; }
  }));
  cont.innerHTML = '';
  alumnosCache.forEach(a => {
    const row = document.createElement('div');
    row.className = 'ens-row'; row.dataset.alumnoId = a.id;
    row.innerHTML = `<span class="student-name">${escaparHTML(a.nombre)}</span><input type="number" min="0" max="10" step="0.1" class="calif-input" value="${valores[a.id] ?? ''}" placeholder="0-10"><textarea class="proy-comentario" rows="2" placeholder="Comentarios para el alumno: qué salió bien y qué debe corregir (lo verá en Mi progreso)">${escaparHTML(comentarios[a.id] || '')}</textarea>`;
    cont.appendChild(row);
  });
}

async function guardarEntregaProyecto(entrega) {
  if (!grupoActivo) { alert('Elige un grupo primero.'); return; }
  const filas = document.querySelectorAll(`#proyecto-${entrega}-lista .ens-row`);
  const escrituras = [];
  filas.forEach(row => {
    const alumnoId = row.dataset.alumnoId;
    const input = row.querySelector('.calif-input');
    const calificacion = input.value === '' ? null : parseFloat(input.value);
    const comentario = (row.querySelector('.proy-comentario')?.value || '').trim();
    escrituras.push(setDoc(doc(db, 'grupos', grupoActivo, 'alumnos', alumnoId, 'proyecto', entrega), { calificacion, comentario, actualizado: serverTimestamp() }));
  });
  try { await Promise.all(escrituras); } catch (err) { marcarResultado(`btn-guardar-${entrega}`, `${entrega}-msg`, false, '', 'No se pudo guardar: ' + (err.message || err)); return; }
  marcarResultado(`btn-guardar-${entrega}`, `${entrega}-msg`, true, '✓ Guardado.', '');
}

// ---------- EXAMEN EN LÍNEA ----------
let examenesAbiertos = [];
on('btn-guardar-examenes-abiertos', 'click', guardarExamenesAbiertos);
on('enlinea-parcial', 'change', cargarIntentos);

async function cargarExamenesAbiertos() {
  const cont = document.getElementById('examenes-abiertos-lista');
  if (!cont) return;
  if (!grupoActivo) { cont.innerHTML = '<p class="empty-inline">Elige un grupo primero.</p>'; return; }
  try { const snap = await getDoc(doc(db, 'grupos', grupoActivo, 'config', 'examenes')); examenesAbiertos = snap.exists() && Array.isArray(snap.data().abiertos) ? snap.data().abiertos : []; }
  catch { examenesAbiertos = []; }
  renderExamenesAbiertos();
  // Muestra de entrada los intentos del examen que está abierto (antes siempre abría el Diagnóstico).
  const sel = document.getElementById('enlinea-parcial'), ab = ['final', 'p2', 'p1', 'diag'].find(x => examenesAbiertos.includes(x));
  if (sel && ab && sel.value !== ab && !sel.dataset.tocado) { sel.value = ab; cargarIntentos(); }
}
on('enlinea-parcial', 'change', e => { e.target.dataset.tocado = '1'; });

function renderExamenesAbiertos() {
  const cont = document.getElementById('examenes-abiertos-lista');
  cont.innerHTML = '';
  PARCIALES_EXAMEN.forEach(p => {
    const abierto = examenesAbiertos.includes(p);
    const row = document.createElement('button');
    row.type = 'button'; row.className = 'asis-row ' + (abierto ? 'asis-presente' : 'asis-falta');
    row.innerHTML = `<span class="asis-dot"></span><span class="student-name">${ETIQUETAS_EXAMEN[p]}</span><span class="asis-estado-label">${abierto ? 'Abierto' : 'Cerrado'}</span>`;
    row.addEventListener('click', () => { examenesAbiertos = abierto ? examenesAbiertos.filter(x => x !== p) : [...examenesAbiertos, p]; renderExamenesAbiertos(); });
    cont.appendChild(row);
  });
}

async function guardarExamenesAbiertos() {
  if (!grupoActivo) { alert('Elige un grupo primero.'); return; }
  try { await setDoc(doc(db, 'grupos', grupoActivo, 'config', 'examenes'), { abiertos: examenesAbiertos, actualizado: serverTimestamp() }, { merge: true }); }
  catch (err) { marcarResultado('btn-guardar-examenes-abiertos', 'abiertos-msg', false, '', 'No se pudo guardar: ' + (err.message || err)); return; }
  marcarResultado('btn-guardar-examenes-abiertos', 'abiertos-msg', true, '✓ Guardado.', '');
}

// La tabla se mantiene EN VIVO: cada alumno tiene dos "escuchas" (su intento
// y su calificación de examen) y, en cuanto algo cambia en la base de datos,
// su fila se vuelve a pintar sola. No hace falta recargar la página.
let intentosSubs = [];
let intentosReloj = null;
let intentosPintado = null;
let intentosSesion = 0;

function detenerIntentosEnVivo() {
  intentosSubs.forEach(u => { try { u(); } catch { /* nada */ } });
  intentosSubs = [];
  clearInterval(intentosReloj); intentosReloj = null;
  clearTimeout(intentosPintado); intentosPintado = null;
  intentosSesion++;
}

const ESTADO_EXAMEN = {
  sin:       { texto: 'Sin iniciar', clase: 'mz-ex-sin' },
  en_curso:  { texto: 'En curso',    clase: 'mz-ex-curso' },
  bloqueado: { texto: 'Bloqueado',   clase: 'mz-ex-bloq' },
  entregado: { texto: 'Entregado',   clase: 'mz-ex-ok' },
};

// Tiempo restante de un intento en curso, con la misma cuenta que usa el
// examen del alumno (incluye pausas por reapertura y minutos extra).
function minutosRestantes(est) {
  const base = est.segundosAlPausar ?? ((est.minutos || 60) * 60);
  const desde = est.reanudadoEn || est.iniciado;
  if (!desde) return null;
  const seg = base + (est.minutosExtra || 0) * 60 - Math.floor((Date.now() - desde) / 1000);
  return Math.max(0, Math.ceil(seg / 60));
}

function filaIntentoHTML(parcial, { alumno, est, examenDoc }) {
  const clave = !est ? 'sin' : (est.estado || 'en_curso');
  const info = ESTADO_EXAMEN[clave] || ESTADO_EXAMEN.en_curso;
  let calif = '—', aciertos = '—', salidas = '—', acciones = '';

  if (clave === 'entregado') {
    calif = `${Number(est.calificacion ?? 0).toFixed(1)} / 10`;
    aciertos = `${est.aciertos}/${est.total}${est.automatico ? ' ⏱' : ''}`;
    salidas = est.salidas ? String(est.salidas) : '0';
    acciones = `<button type="button" class="mz-btn" data-descargar-examen="${alumno.id}">PDF</button><button type="button" class="mz-btn" data-reabrir-entregado="${alumno.id}" title="Vuelve a abrir el examen con sus respuestas guardadas y el tiempo que tú indiques">Reabrir</button>`;
  } else if (clave === 'bloqueado') {
    aciertos = `${Object.keys(est.respuestas || {}).length}/${(est.ids || []).length}`;
    salidas = String(est.salidas || 1);
    acciones = `<button type="button" class="mz-btn mz-btn-fuerte" data-reabrir="${alumno.id}">Reabrir</button><button type="button" class="mz-btn" data-extra="${alumno.id}">+ min</button>`;
  } else if (clave === 'en_curso') {
    const restante = minutosRestantes(est);
    calif = restante === null ? 'en curso' : `~${restante} min`;
    aciertos = `${Object.keys(est.respuestas || {}).length}/${(est.ids || []).length}`;
    salidas = String(est.salidas || 0);
    acciones = `<button type="button" class="mz-btn" data-extra="${alumno.id}">+ min</button>`;
  }

  // Permiso individual: sirve cuando el examen está cerrado para el grupo
  // (alumno que faltó o que se le reabrió). Si el examen está abierto para
  // todos, no hace falta.
  if (!examenesAbiertos.includes(parcial)) {
    const tiene = permisoIndividual(parcial).includes(alumno.id);
    acciones += tiene
      ? `<button type="button" class="mz-btn mz-btn-fuerte" data-permiso-quitar="${alumno.id}" title="Solo este alumno puede entrar a este examen, aunque esté cerrado para el grupo">Habilitado ✓</button>`
      : `<button type="button" class="mz-btn" data-permiso-dar="${alumno.id}" title="Abre este examen solo para este alumno">Habilitar</button>`;
  }

  // El Diagnóstico no tiene calificación oficial que ajustar.
  const esAjusteManual = examenDoc && examenDoc.origen && examenDoc.origen !== 'examen en línea';
  if (parcial !== 'diag') {
    if (esAjusteManual) calif = `${Number(examenDoc.calificacion).toFixed(1)} / 10 ✎`;
    acciones += `<button type="button" class="mz-btn" data-ajustar-examen="${alumno.id}">Ajustar</button>`;
  }

  return `
    <tr>
      <th class="mz-col-nombre" scope="row" title="${escaparHTML(alumno.nombre)}"><span class="mz-nombre-txt">${escaparHTML(alumno.nombre)}</span></th>
      <td class="mz-celda"><span class="mz-ex-chip ${info.clase}">${info.texto}</span></td>
      <td class="mz-celda mz-ex-dato"${esAjusteManual ? ' title="Calificación ajustada a mano por el docente"' : ''}>${calif}</td>
      <td class="mz-celda mz-ex-dato">${aciertos}</td>
      <td class="mz-celda mz-ex-dato">${salidas}</td>
      <td class="mz-celda mz-ex-acciones">${acciones || '—'}</td>
    </tr>`;
}

// Concentrado grupal por sección — solo para el Examen Diagnóstico.
// Usa las categorías codificadas en el id de cada reactivo
// (diag-a.. = Cultura filosófica y científica, diag-b.. = Metodología de
// la investigación, diag-c.. = Comprensión lectora, diag-d.. = Argumentación
// y pensamiento crítico, diag-e.. = Vocabulario pedagógico).
function pintarConcentradoDiag(contConcentrado, filas, bancoDiag) {
  const NOMBRE_CATEGORIA = {
    a: 'Cultura filosófica y científica general',
    b: 'Metodología de la investigación',
    c: 'Comprensión lectora',
    d: 'Argumentación y pensamiento crítico',
    e: 'Vocabulario pedagógico',
  };
  const categoriaDe = {};
  bancoDiag.reactivos.forEach(r => { categoriaDe[r.id] = (r.id.split('-')[1] || '')[0]; });
  const correctasPorCat = { a: 0, b: 0, c: 0, d: 0, e: 0 };
  const totalPorCat = { a: 0, b: 0, c: 0, d: 0, e: 0 };
  let entregados = 0, sumaCalif = 0;
  filas.forEach(({ est }) => {
    if (est && est.estado === 'entregado' && Array.isArray(est.detalle)) {
      entregados++;
      sumaCalif += Number(est.calificacion) || 0;
      est.detalle.forEach(d => {
        const cat = categoriaDe[d.id];
        if (!cat || !(cat in totalPorCat)) return;
        totalPorCat[cat]++;
        if (d.correcto) correctasPorCat[cat]++;
      });
    }
  });
  if (entregados === 0) {
    contConcentrado.innerHTML = '<h4>Concentrado grupal — Examen Diagnóstico</h4><p class="empty-inline">Todavía nadie ha entregado este examen.</p>';
    return;
  }
  const filasCategoria = Object.keys(NOMBRE_CATEGORIA).map(cat => {
    const pct = totalPorCat[cat] ? (correctasPorCat[cat] / totalPorCat[cat] * 100) : 0;
    return `<div class="res-row"><span>${NOMBRE_CATEGORIA[cat]}</span><strong>${pct.toFixed(0)}% de aciertos</strong></div>`;
  }).join('');
  contConcentrado.innerHTML = `
    <h4>Concentrado grupal — Examen Diagnóstico</h4>
    <div class="res-row"><span>Alumnos que entregaron</span><strong>${entregados} de ${filas.length}</strong></div>
    <div class="res-row"><span>Promedio general del grupo</span><strong>${(sumaCalif / entregados).toFixed(1)} / 10</strong></div>
    ${filasCategoria}
    <p class="field-hint" style="margin-top:10px;">Porcentaje de aciertos promedio por sección, considerando solo a quienes ya entregaron.</p>`;
}

async function cargarIntentos() {
  detenerIntentosEnVivo();
  const sesion = intentosSesion;
  const cont = document.getElementById('intentos-lista');
  const empty = document.getElementById('intentos-empty');
  if (!cont) return;
  cont.innerHTML = '';
  if (!grupoActivo) { empty.hidden = false; empty.textContent = 'Elige un grupo primero.'; return; }

  // Lista de alumnos recién leída, por si un nombre se corrigió en otro lado.
  try { await cargarAlumnos(); } catch { /* se usa la que ya está */ }
  if (sesion !== intentosSesion) return; // se cambió de pestaña o de examen mientras cargaba
  if (alumnosCache.length === 0) { empty.hidden = false; empty.textContent = 'Este grupo aún no tiene alumnos.'; return; }
  empty.hidden = true;
  const parcial = document.getElementById('enlinea-parcial').value;
  const grupo = grupoActivo;

  let btnTodos = document.getElementById('btn-descargar-examenes-grupo');
  if (!btnTodos) {
    btnTodos = document.createElement('button');
    btnTodos.id = 'btn-descargar-examenes-grupo'; btnTodos.type = 'button'; btnTodos.className = 'btn btn-ghost-dark btn-small'; btnTodos.style.marginBottom = '14px';
    cont.parentNode.insertBefore(btnTodos, cont);
  }
  btnTodos.textContent = `Descargar todos los exámenes de ${ETIQUETAS_EXAMEN[parcial]} (PDF)`;
  btnTodos.onclick = () => descargarExamenesGrupo(parcial);

  let contConcentrado = document.getElementById('concentrado-diag-grupal');
  let bancoDiag = null;
  if (parcial === 'diag') {
    if (!contConcentrado) {
      contConcentrado = document.createElement('div');
      contConcentrado.id = 'concentrado-diag-grupal';
      contConcentrado.className = 'res-card';
      contConcentrado.style.marginBottom = '14px';
      cont.parentNode.insertBefore(contConcentrado, cont);
    }
    contConcentrado.innerHTML = '<p class="empty-inline">Calculando concentrado grupal…</p>';
    try { bancoDiag = await cargarBancoExamen('diag'); }
    catch (err) { contConcentrado.innerHTML = `<p class="empty-inline">No se pudo calcular el concentrado: ${err.message || err}</p>`; }
    if (sesion !== intentosSesion) return;
  } else if (contConcentrado) {
    contConcentrado.remove(); contConcentrado = null;
  }

  // Estructura fija de la tabla; solo el cuerpo se repinta.
  cont.innerHTML = `
    <span class="en-vivo" id="intentos-en-vivo">En vivo — se actualiza solo</span>
    <div style="margin:10px 0;"><button type="button" class="btn btn-secondary" id="btn-tiempo-grupo">Dar más tiempo a todos los que no terminaron</button>
    <p class="field-hint" style="margin-top:6px;">Reabre, con los minutos que indiques, a todos los que no terminaron: todos los que lo abrieron y no contestaron todas las preguntas: los que se quedaron sin tiempo (⏱), los bloqueados, los que siguen en curso y los que lo entregaron incompleto o en blanco. Conservan sus respuestas. Quien contestó todo no se toca.</p></div>
    <div class="mz-scroll">
      <table class="mz-tabla">
        <thead>
          <tr>
            <th class="mz-col-nombre">Alumno</th>
            <th class="mz-col-act"><span class="mz-col-tit">Estado</span></th>
            <th class="mz-col-act"><span class="mz-col-tit">Calificación</span><span class="mz-col-sub">o tiempo</span></th>
            <th class="mz-col-act"><span class="mz-col-tit">Aciertos</span></th>
            <th class="mz-col-act"><span class="mz-col-tit">Salidas</span></th>
            <th class="mz-col-act mz-col-ancha"><span class="mz-col-tit">Acciones</span></th>
          </tr>
        </thead>
        <tbody id="intentos-tbody"><tr><td colspan="6" class="mz-celda">Cargando…</td></tr></tbody>
      </table>
    </div>
    <p class="field-hint" style="margin-top:10px;">Desliza la tabla de lado para ver todas las columnas. El reloj ⏱ marca que se entregó por tiempo agotado, y el lápiz ✎ que la calificación se ajustó a mano.</p>`;

  await cargarPermisos();
  const filas = alumnosCache.map(alumno => ({ alumno, est: null, examenDoc: null }));
  const btnGrupo = document.getElementById('btn-tiempo-grupo');
  if (btnGrupo) btnGrupo.addEventListener('click', () => darTiempoAlGrupo(parcial, filas));
  const porId = new Map(filas.map(f => [f.alumno.id, f]));
  let pendientesIniciales = filas.length * 2;

  const pintar = () => {
    if (sesion !== intentosSesion) return;
    const tbody = document.getElementById('intentos-tbody');
    if (!tbody) return;
    tbody.innerHTML = filas.map(f => filaIntentoHTML(parcial, f)).join('');
    tbody.querySelectorAll('[data-reabrir]').forEach(b => b.addEventListener('click', () => reabrirExamen(b.dataset.reabrir, parcial)));
    tbody.querySelectorAll('[data-extra]').forEach(b => b.addEventListener('click', () => darTiempoExtra(b.dataset.extra, parcial)));
    tbody.querySelectorAll('[data-permiso-dar]').forEach(b => b.addEventListener('click', async () => { await cambiarPermiso(parcial, b.dataset.permisoDar, true); pintar(); }));
    tbody.querySelectorAll('[data-permiso-quitar]').forEach(b => b.addEventListener('click', async () => { await cambiarPermiso(parcial, b.dataset.permisoQuitar, false); pintar(); }));
    tbody.querySelectorAll('[data-reabrir-entregado]').forEach(b => b.addEventListener('click', () => reabrirEntregado(b.dataset.reabrirEntregado, parcial)));
    tbody.querySelectorAll('[data-descargar-examen]').forEach(b => b.addEventListener('click', () => descargarExamenAlumno(b.dataset.descargarExamen, parcial)));
    tbody.querySelectorAll('[data-ajustar-examen]').forEach(b => b.addEventListener('click', () => ajustarCalificacionExamen(b.dataset.ajustarExamen, parcial)));
    if (contConcentrado && bancoDiag) pintarConcentradoDiag(contConcentrado, filas, bancoDiag);
  };
  // Varias actualizaciones seguidas (por ejemplo, 27 alumnos entrando a la
  // vez) se juntan en un solo repintado.
  const programarPintado = () => {
    if (pendientesIniciales > 0) return; // se pinta todo junto cuando llegó lo primero
    clearTimeout(intentosPintado);
    intentosPintado = setTimeout(pintar, 250);
  };
  const marcarConexion = (ok) => {
    const el = document.getElementById('intentos-en-vivo');
    if (!el) return;
    el.classList.toggle('sin-conexion', !ok);
    el.textContent = ok ? 'En vivo — se actualiza solo' : 'Sin conexión en vivo — recarga la página';
  };

  filas.forEach(f => {
    const base = ['grupos', grupo, 'alumnos', f.alumno.id];
    let primeraIntento = true, primeraExamen = true;
    const llegoPrimera = () => {
      pendientesIniciales--;
      if (pendientesIniciales === 0) pintar();
    };
    intentosSubs.push(onSnapshot(doc(db, ...base, 'intentos', parcial), snap => {
      const fila = porId.get(f.alumno.id); if (!fila) return;
      fila.est = snap.exists() ? snap.data() : null;
      marcarConexion(true);
      if (primeraIntento) { primeraIntento = false; llegoPrimera(); } else programarPintado();
    }, err => {
      console.warn('[en vivo] intento', f.alumno.id, err);
      marcarConexion(false);
      if (primeraIntento) { primeraIntento = false; llegoPrimera(); }
    }));
    intentosSubs.push(onSnapshot(doc(db, ...base, 'examenes', parcial), snap => {
      const fila = porId.get(f.alumno.id); if (!fila) return;
      fila.examenDoc = snap.exists() ? snap.data() : null;
      if (primeraExamen) { primeraExamen = false; llegoPrimera(); } else programarPintado();
    }, err => {
      console.warn('[en vivo] examen', f.alumno.id, err);
      if (primeraExamen) { primeraExamen = false; llegoPrimera(); }
    }));
  });

  // El tiempo restante de quienes están contestando se recalcula cada 30 s.
  intentosReloj = setInterval(() => {
    if (filas.some(f => f.est && f.est.estado === 'en_curso')) programarPintado();
  }, 30000);
}

let bancosExamenCache = {};
async function cargarBancoExamen(parcial) {
  if (bancosExamenCache[parcial]) return bancosExamenCache[parcial];
  // El Diagnóstico vive en un archivo con nombre distinto al patrón
  // examen_{parcial}.json de los demás parciales.
  const archivo = parcial === 'diag' ? 'data/examen_diagnostico.json' : `data/examen_${parcial}.json`;
  const res = await fetch(archivo, { cache: 'no-store' });
  if (!res.ok) throw new Error(`No se encontró el banco de reactivos de ${ETIQUETAS_EXAMEN[parcial]} (HTTP ${res.status})`);
  const banco = await res.json();
  bancosExamenCache[parcial] = banco;
  return banco;
}

async function descargarExamenAlumno(alumnoId, parcial) {
  const alumno = alumnosCache.find(a => a.id === alumnoId);
  if (!alumno) return;
  try {
    const [snap, banco] = await Promise.all([getDoc(doc(db, 'grupos', grupoActivo, 'alumnos', alumnoId, 'intentos', parcial)), cargarBancoExamen(parcial)]);
    if (!snap.exists()) { alert('Este alumno no tiene un examen registrado en este parcial.'); return; }
    await reporteExamenAlumno({ nombreGrupo: nombreDelGrupo(), alumno, parcial, intento: snap.data(), banco });
  } catch (err) { console.error(err); alert('No se pudo generar el examen: ' + (err.message || err)); }
}

async function descargarExamenesGrupo(parcial) {
  if (!grupoActivo) { alert('Elige un grupo primero.'); return; }
  if (alumnosCache.length === 0) { alert('Este grupo no tiene alumnos.'); return; }
  const btnTodos = document.getElementById('btn-descargar-examenes-grupo');
  const textoOriginal = btnTodos ? btnTodos.textContent : '';
  if (btnTodos) { btnTodos.disabled = true; btnTodos.textContent = 'Generando…'; }
  try {
    await cargarAlumnos();
    const banco = await cargarBancoExamen(parcial);
    const entregas = [];
    for (const alumno of alumnosCache) {
      let intento = null;
      try { const snap = await getDoc(doc(db, 'grupos', grupoActivo, 'alumnos', alumno.id, 'intentos', parcial)); intento = snap.exists() ? snap.data() : null; } catch { /* nada */ }
      entregas.push({ alumno, intento });
    }
    await reporteExamenGrupo({ nombreGrupo: nombreDelGrupo(), parcial, entregas, banco });
  } catch (err) { console.error(err); alert('No se pudo generar el PDF: ' + (err.message || err)); }
  finally { if (btnTodos) { btnTodos.disabled = false; btnTodos.textContent = textoOriginal; } }
}

async function reabrirExamen(alumnoId, parcial) {
  const alumno = alumnosCache.find(a => a.id === alumnoId);
  if (!confirm(`¿Reabrir el examen de ${alumno?.nombre || 'este alumno'}?`)) return;
  const ref = doc(db, 'grupos', grupoActivo, 'alumnos', alumnoId, 'intentos', parcial);
  const snap = await getDoc(ref);
  if (!snap.exists()) return;
  const est = snap.data();
  const seg = est.segundosAlPausar ?? ((est.minutos || 60) * 60);
  await setDoc(ref, { ...est, estado: 'en_curso', segundosAlPausar: seg, minutosExtra: 0, reanudadoEn: Date.now(), reabiertoEn: new Date().toISOString(), actualizado: serverTimestamp() });
  await asegurarAcceso(parcial, [alumnoId]);
  const m = Math.floor(seg / 60), s = seg % 60;
  alert(`Examen reabierto. Continuará con ${m}:${String(s).padStart(2, '0')}.`);
}

// ---------- Permiso individual de examen ----------
let permisosIndividuales = {};
function permisoIndividual(parcial) { return permisosIndividuales[parcial] || []; }

async function cargarPermisos() {
  try {
    const snap = await getDoc(doc(db, 'grupos', grupoActivo, 'config', 'examenes'));
    const d = snap.exists() ? snap.data() : {};
    permisosIndividuales = d.individual || {};
    examenesAbiertos = Array.isArray(d.abiertos) ? d.abiertos : [];
  } catch { /* se queda lo que había */ }
}

async function cambiarPermiso(parcial, alumnoId, dar) {
  await cargarPermisos();
  const lista = new Set(permisoIndividual(parcial));
  if (dar) lista.add(alumnoId); else lista.delete(alumnoId);
  permisosIndividuales[parcial] = [...lista];
  await setDoc(doc(db, 'grupos', grupoActivo, 'config', 'examenes'), { individual: { [parcial]: [...lista] }, actualizado: serverTimestamp() }, { merge: true });
}

// Si el examen está cerrado para el grupo, reabrirle a alguien también le
// da permiso individual; si no, no podría verlo.
async function asegurarAcceso(parcial, alumnoIds) {
  await cargarPermisos();
  if (examenesAbiertos.includes(parcial)) return;
  const lista = new Set(permisoIndividual(parcial));
  alumnoIds.forEach(id => lista.add(id));
  permisosIndividuales[parcial] = [...lista];
  await setDoc(doc(db, 'grupos', grupoActivo, 'config', 'examenes'), { individual: { [parcial]: [...lista] }, actualizado: serverTimestamp() }, { merge: true });
}

// Intento que vuelve a quedar abierto con sus respuestas y N minutos por
// delante. Se quitan los datos de la entrega anterior; al volver a entregar,
// el examen se califica de nuevo con todas sus respuestas.
function intentoReabierto(est, minutos) {
  const { aciertos, total, calificacion, detalle, entregadoEn, automatico, ...resto } = est;
  return { ...resto, estado: 'en_curso', segundosAlPausar: minutos * 60, minutosExtra: 0,
    reanudadoEn: Date.now(), reabiertoEn: new Date().toISOString(), actualizado: serverTimestamp() };
}

function pedirMinutos(texto) {
  const n = parseInt(prompt(texto, '20'), 10);
  return isNaN(n) || n <= 0 ? null : n;
}

async function reabrirEntregado(alumnoId, parcial) {
  const alumno = alumnosCache.find(a => a.id === alumnoId);
  const ref = doc(db, 'grupos', grupoActivo, 'alumnos', alumnoId, 'intentos', parcial);
  const snap = await getDoc(ref);
  if (!snap.exists()) return;
  const est = snap.data();
  const aviso = parcial === 'diag' ? '' : '\n\nOjo: es un examen con valor. Al volver a entregar, su calificación se reemplaza por la nueva.';
  const n = pedirMinutos(`${alumno?.nombre || 'Este alumno'} ya entregó (${est.aciertos}/${est.total}${est.automatico ? ', por tiempo agotado' : ''}).\n\nSe reabre con sus respuestas guardadas. ¿Cuántos minutos le das?${aviso}`);
  if (!n) return;
  await setDoc(ref, intentoReabierto(est, n));
  await asegurarAcceso(parcial, [alumnoId]);
  alert(`Examen reabierto con ${n} minutos. Que el alumno recargue la página y entre de nuevo a Examen.`);
}

async function darTiempoAlGrupo(parcial, filas) {
  // Cuenta como pendiente todo el que lo abrió y no contestó TODO: en curso,
  // bloqueado, entregado por tiempo, o entregado a medias (incluso en blanco).
  const contestadas = est => Object.keys(est.respuestas || {}).length;
  const pendientes = filas.filter(f => f.est && (f.est.estado !== 'entregado' || f.est.automatico || contestadas(f.est) < (f.est.ids || []).length));
  const sinAbrir = filas.filter(f => !f.est).length;
  if (pendientes.length === 0) { alert('Nadie tiene el examen pendiente: todos los que lo abrieron contestaron todas las preguntas.' + (sinAbrir ? `\n\n${sinAbrir} alumno(s) no lo han abierto: al iniciarlo tendrán el tiempo completo.` : '')); return; }
  const n = pedirMinutos(`Se reabrirá el ${ETIQUETAS_EXAMEN[parcial]} a ${pendientes.length} alumno(s) que no terminaron:\n\n${pendientes.map(f => '• ' + f.alumno.nombre).join('\n')}\n\nConservan sus respuestas.${sinAbrir ? `\n(${sinAbrir} que no lo han abierto tendrán el tiempo completo al iniciarlo.)` : ''}\n\n¿Cuántos minutos les das a partir de ahora?`);
  if (!n) return;
  const ahora = Date.now();
  await asegurarAcceso(parcial, pendientes.map(f => f.alumno.id));
  await Promise.all(pendientes.map(f => setDoc(doc(db, 'grupos', grupoActivo, 'alumnos', f.alumno.id, 'intentos', parcial), { ...intentoReabierto(f.est, n), reanudadoEn: ahora })));
  alert(`Listo: ${pendientes.length} alumno(s) con ${n} minutos. Que recarguen la página y entren de nuevo a Examen.\n\nEl tiempo empieza a correr desde ahora; si lo harán mañana en clase, usa este botón mañana al iniciar.`);
}

async function darTiempoExtra(alumnoId, parcial) {
  const alumno = alumnosCache.find(a => a.id === alumnoId);
  const ref = doc(db, 'grupos', grupoActivo, 'alumnos', alumnoId, 'intentos', parcial);
  const snap = await getDoc(ref);
  if (!snap.exists()) { alert('Ese alumno todavía no ha iniciado el examen.'); return; }
  const est = snap.data();
  const base = est.segundosAlPausar ?? ((est.minutos || 60) * 60);
  const desde = est.reanudadoEn || est.iniciado;
  const restante = est.estado === 'bloqueado' ? base : Math.max(0, base + (est.minutosExtra || 0) * 60 - Math.floor((Date.now() - desde) / 1000));
  const rm = Math.floor(restante / 60), rs = restante % 60;
  const min = prompt(`${alumno?.nombre || 'Este alumno'} tiene ${rm}:${String(rs).padStart(2, '0')} restantes.\n\n¿Cuántos minutos EXTRA le agrego?`, '10');
  const n = parseInt(min, 10);
  if (isNaN(n) || n <= 0) return;
  await setDoc(ref, { ...est, minutosExtra: (est.minutosExtra || 0) + n, actualizado: serverTimestamp() });
  await asegurarAcceso(parcial, [alumnoId]);
  alert(`Se agregaron ${n} minutos.`);
}

async function ajustarCalificacionExamen(alumnoId, parcial) {
  const alumno = alumnosCache.find(a => a.id === alumnoId);
  const actualRef = doc(db, 'grupos', grupoActivo, 'alumnos', alumnoId, 'examenes', parcial);
  let actual = null;
  try { const snap = await getDoc(actualRef); actual = snap.exists() ? snap.data() : null; } catch { /* nada */ }
  const sugerido = actual && actual.calificacion !== undefined ? actual.calificacion : '';
  const etiquetaParcial = parcial === 'p2' ? `${ETIQUETAS_EXAMEN[parcial]} (solo la parte escrita)` : ETIQUETAS_EXAMEN[parcial];
  const val = prompt(`Calificación de examen para ${alumno?.nombre || 'este alumno'} — ${etiquetaParcial} (0-10).`, sugerido !== '' ? String(sugerido) : '');
  if (val === null) return;
  const calificacion = parseFloat(val);
  if (isNaN(calificacion) || calificacion < 0 || calificacion > 10) { alert('Escribe un número entre 0 y 10.'); return; }
  try { await setDoc(actualRef, { calificacion, origen: 'ajuste manual del docente', actualizado: serverTimestamp() }); }
  catch (err) { alert('No se pudo guardar el ajuste: ' + (err.message || err)); return; }
  alert(`Calificación actualizada a ${calificacion.toFixed(1)} / 10.`);
}

// ---------- HISTORIAL ----------
async function datosDeAlumno(alumnoId) {
  const base = ['grupos', grupoActivo, 'alumnos', alumnoId];
  const [alumnoSnap, catalogoSnap, tarSnap, partSnap, asisSnap, unifP1, unifP2, exaP1, exaP2, exaFinal, externaP1, proyE1, proyE2, proyEF, actSnap] = await Promise.all([
    // Documento del alumno: ahí se guardan las decisiones de redondeo.
    getDoc(doc(db, ...base)).catch(() => null),
    // Catálogo de tareas del grupo: define cuántas tareas existen en cada
    // parcial. Es el denominador del promedio, para que una tarea del
    // catálogo que el alumno no entregó cuente como cero.
    getDocs(collection(db, 'grupos', grupoActivo, 'tareas_catalogo')).catch(() => null),
    getDocs(collection(db, ...base, 'tareas')).catch(() => null),
    getDocs(collection(db, ...base, 'participaciones')).catch(() => null),
    getDocs(collection(db, ...base, 'asistencias')).catch(() => null),
    getDoc(doc(db, ...base, 'uniformes', 'p1')).catch(() => null),
    getDoc(doc(db, ...base, 'uniformes', 'p2')).catch(() => null),
    getDoc(doc(db, ...base, 'examenes', 'p1')).catch(() => null),
    getDoc(doc(db, ...base, 'examenes', 'p2')).catch(() => null),
    getDoc(doc(db, ...base, 'examenes', 'final')).catch(() => null),
    getDoc(doc(db, ...base, 'externa', 'p1')).catch(() => null),
    getDoc(doc(db, ...base, 'proyecto', 'entrega1')).catch(() => null),
    getDoc(doc(db, ...base, 'proyecto', 'entrega2')).catch(() => null),
    getDoc(doc(db, ...base, 'proyecto', 'entregaFinal')).catch(() => null),
    getDocs(collection(db, ...base, 'actividades')).catch(() => null),
  ]);
  return {
    actividades: actSnap ? actSnap.docs.map(d => d.data()) : [],
    redondeos: alumnoSnap && alumnoSnap.exists() ? (alumnoSnap.data().redondeos || {}) : {},
    catalogoTareas: catalogoSnap ? catalogoSnap.docs.map(d => ({ id: d.id, ...d.data() })) : [],
    // Se conserva el id del documento: es el mismo id que la tarea tiene en
    // el catálogo, y es con lo que se emparejan entregadas contra esperadas.
    tareas: tarSnap ? tarSnap.docs.map(d => ({ id: d.id, ...d.data() })) : [],
    participaciones: partSnap ? partSnap.docs.map(d => ({ id: d.id, ...d.data() })) : [],
    asistencias: asisSnap ? asisSnap.docs.map(d => d.data()) : [],
    uniformes: { p1: unifP1 && unifP1.exists() ? unifP1.data() : null, p2: unifP2 && unifP2.exists() ? unifP2.data() : null },
    examenes: { p1: exaP1 && exaP1.exists() ? exaP1.data() : null, p2: exaP2 && exaP2.exists() ? exaP2.data() : null, final: exaFinal && exaFinal.exists() ? exaFinal.data() : null },
    externa: { p1: externaP1 && externaP1.exists() ? externaP1.data() : null },
    proyecto: { entrega1: proyE1 && proyE1.exists() ? proyE1.data() : null, entrega2: proyE2 && proyE2.exists() ? proyE2.data() : null, entregaFinal: proyEF && proyEF.exists() ? proyEF.data() : null },
  };
}

let parcialesReporte = ['p1', 'p2', 'final'];
function renderParcialesReporte() {
  const cont = document.getElementById('hist-parciales');
  if (!cont) return;
  cont.innerHTML = '';
  PARCIALES.forEach(p => {
    const incluido = parcialesReporte.includes(p);
    const row = document.createElement('button');
    row.type = 'button'; row.className = 'asis-row ' + (incluido ? 'asis-presente' : 'asis-falta');
    row.innerHTML = `<span class="asis-dot"></span><span class="student-name">${NOMBRES_PARCIAL[p]}</span><span class="asis-estado-label">${incluido ? 'Incluido' : 'Omitido'}</span>`;
    row.addEventListener('click', () => {
      if (incluido) { if (parcialesReporte.length === 1) { alert('Deja al menos un parcial incluido.'); return; } parcialesReporte = parcialesReporte.filter(x => x !== p); }
      else { parcialesReporte = [...parcialesReporte, p]; }
      renderParcialesReporte();
    });
    cont.appendChild(row);
  });
}

on('hist-modo', 'change', () => { document.getElementById('hist-alumno-wrap').hidden = document.getElementById('hist-modo').value !== 'alumno'; });

function renderSelectHistAlumno() {
  const selectHist = document.getElementById('hist-alumno-select');
  if (!selectHist) return;
  const actual = selectHist.value;
  selectHist.innerHTML = '<option value="">— Elige un alumno —</option>';
  alumnosCache.forEach(a => { const opt = document.createElement('option'); opt.value = a.id; opt.textContent = a.nombre; selectHist.appendChild(opt); });
  if (actual && alumnosCache.some(a => a.id === actual)) selectHist.value = actual;
}

on('btn-pdf', 'click', generarPDF);

// Antes de cualquier reporte se vuelve a leer la lista de alumnos desde la
// base de datos. Así, si un nombre se corrigió (en esta pestaña, en otra
// ventana o en el celular), el reporte usa el registro nuevo y no uno viejo
// que ya quedó vacío — eso era lo que sacaba a un alumno en ceros.
async function refrescarAlumnos() {
  await cargarAlumnos();
  renderSelectHistAlumno();
}

// Revisa si hay calificaciones en la zona .51-.59 sin decidir. Si las hay,
// pregunta antes de generar. Devuelve false si el docente prefiere decidir
// primero.
function confirmarPendientes(lista) {
  const pendientes = [];
  lista.forEach(({ alumno, datos }) => {
    const res = {};
    PARCIALES.forEach(p => { res[p] = calcularParcial(p, datos); });
    zonaDeDecision(res, datos.redondeos).filter(x => x.calif.pendiente)
      .forEach(x => pendientes.push(`• ${alumno.nombre} — ${NOMBRES_REDONDEO[x.clave]}: ${x.calif.cruda.toFixed(2)}`));
  });
  if (pendientes.length === 0) return true;
  return confirm(`Hay ${pendientes.length} calificación(es) por decidir (¿subir o dejar?):\n\n${pendientes.slice(0, 12).join('\n')}${pendientes.length > 12 ? '\n…' : ''}\n\nPuedes decidirlas en "Redondeos por decidir", aquí mismo en Historial.\n\n¿Generar de todos modos? Saldrán marcadas como "por decidir".`);
}

async function generarPDF() {
  if (!grupoActivo) { alert('Elige un grupo primero.'); return; }
  const modo = document.getElementById('hist-modo').value;
  const elegido = document.getElementById('hist-alumno-select').value;
  const msg = document.getElementById('export-msg');
  msg.textContent = 'Generando reporte…'; msg.hidden = false;
  try {
    await refrescarAlumnos();
    if (alumnosCache.length === 0) { alert('Este grupo no tiene alumnos.'); msg.hidden = true; return; }
    if (modo === 'alumno') {
      if (!elegido) { alert('Elige un alumno de la lista.'); msg.hidden = true; return; }
      const alumno = alumnosCache.find(a => a.id === elegido);
      if (!alumno) { alert('Ese alumno ya no está con ese nombre (probablemente se corrigió). La lista ya se actualizó: vuelve a elegirlo.'); msg.hidden = true; return; }
      const datos = await datosDeAlumno(alumno.id);
      if (!confirmarPendientes([{ alumno, datos }])) { msg.hidden = true; return; }
      await reporteAlumno({ nombreGrupo: nombreDelGrupo(), alumno, datos });
    } else {
      const alumnos = [];
      for (const alumno of alumnosCache) { alumnos.push({ alumno, datos: await datosDeAlumno(alumno.id) }); }
      if (!confirmarPendientes(alumnos)) { msg.hidden = true; return; }
      await reporteGrupo({ nombreGrupo: nombreDelGrupo(), grupoId: grupoActivo, alumnos, parciales: parcialesReporte });
    }
    msg.textContent = '✓ Reporte abierto en una ventana nueva.';
    setTimeout(() => { msg.hidden = true; }, 4000);
  } catch (err) { console.error(err); msg.textContent = 'No se pudo generar el reporte: ' + (err.message || err); }
}

// ---------- REDONDEOS POR DECIDIR ----------
// Lista de calificaciones en la zona .51-.59 (como 9.52). El docente decide
// si sube o se queda; la decisión se guarda en el documento del alumno.
async function cargarRedondeos() {
  const cont = document.getElementById('hist-redondeos');
  if (!cont) return;
  if (!grupoActivo || alumnosCache.length === 0) { cont.innerHTML = '<p class="empty-inline">Sin alumnos.</p>'; return; }
  cont.innerHTML = '<p class="empty-inline">Revisando calificaciones…</p>';
  const items = [];
  for (const alumno of alumnosCache) {
    let datos;
    try { datos = await datosDeAlumno(alumno.id); } catch { continue; }
    const res = {};
    PARCIALES.forEach(p => { res[p] = calcularParcial(p, datos); });
    zonaDeDecision(res, datos.redondeos).forEach(x => items.push({ alumno, ...x }));
  }
  if (items.length === 0) {
    cont.innerHTML = '<p class="empty-inline">✓ No hay calificaciones entre .51 y .59. Todo se redondea solo.</p>';
    return;
  }
  const pend = items.filter(x => x.calif.pendiente).length;
  cont.innerHTML = `
    <p class="field-hint" style="margin-top:0;">${pend > 0 ? `<strong>${pend} por decidir.</strong> ` : '✓ Todas decididas. '}Puedes cambiar una decisión cuando quieras.</p>
    ${items.map((x, i) => `
      <div class="redondeo-row${x.calif.pendiente ? ' redondeo-pend' : ''}">
        <div class="redondeo-info">
          <span class="student-name">${escaparHTML(x.alumno.nombre)}</span>
          <span class="redondeo-detalle">${NOMBRES_REDONDEO[x.clave]}: <strong>${x.calif.cruda.toFixed(2)}</strong>${x.calif.pendiente ? ' · por decidir' : ` · quedó en ${x.calif.oficial}`}</span>
        </div>
        <div class="redondeo-botones">
          <button type="button" class="mz-btn${x.calif.decidido && x.calif.oficial === x.calif.arriba ? ' mz-btn-fuerte' : ''}" data-r="${i}" data-valor="${x.calif.arriba}">Subir a ${x.calif.arriba}</button>
          <button type="button" class="mz-btn${x.calif.decidido && x.calif.oficial === x.calif.abajo ? ' mz-btn-fuerte' : ''}" data-r="${i}" data-valor="${x.calif.abajo}">Dejar en ${x.calif.abajo}</button>
        </div>
      </div>`).join('')}`;
  cont.querySelectorAll('[data-r]').forEach(btn => btn.addEventListener('click', async () => {
    const x = items[Number(btn.dataset.r)];
    const valor = Number(btn.dataset.valor);
    cont.querySelectorAll('button').forEach(b => { b.disabled = true; });
    try {
      await setDoc(doc(db, 'grupos', grupoActivo, 'alumnos', x.alumno.id),
        { redondeos: { [x.clave]: { centesimas: x.calif.centesimas, valor, decidido: serverTimestamp() } } }, { merge: true });
    } catch (err) {
      alert('No se pudo guardar la decisión: ' + (err.message || err));
    }
    await cargarRedondeos();
    vistaRapida('historial', { db, grupoActivo, alumnos: alumnosCache, datosDeAlumno });
  }));
}

function cargarHistorial() {
  const cont = document.getElementById('hist-lista-alumnos');
  const empty = document.getElementById('historial-empty');
  const resumen = document.getElementById('hist-resumen');
  if (!cont) return;
  cont.innerHTML = ''; resumen.hidden = true;
  { const rc = document.getElementById('rs-cont'); if (rc && rc.dataset.g !== String(grupoActivo)) { rc.innerHTML = ''; rc.dataset.g = String(grupoActivo); } }
  renderParcialesReporte(); renderSelectHistAlumno(); cargarRedondeos();
  if (!grupoActivo) { empty.hidden = false; empty.textContent = 'Elige un grupo primero.'; return; }
  if (alumnosCache.length === 0) { empty.hidden = false; empty.textContent = 'Este grupo aún no tiene alumnos.'; return; }
  empty.hidden = true;
  alumnosCache.forEach(a => {
    const row = document.createElement('button');
    row.type = 'button'; row.className = 'asis-row';
    row.innerHTML = `<span class="student-name">${escaparHTML(a.nombre)}</span><span class="asis-estado-label">Ver resumen →</span>`;
    row.addEventListener('click', () => mostrarResumenAlumno(a));
    cont.appendChild(row);
  });
}

async function mostrarResumenAlumno(alumno) {
  const resumen = document.getElementById('hist-resumen');
  resumen.hidden = false;
  resumen.innerHTML = `<p class="eval-alumno-activo">Resumen de: ${escaparHTML(alumno.nombre)}</p><p class="empty-inline">Cargando…</p>`;
  resumen.scrollIntoView({ behavior: 'smooth', block: 'start' });

  const datos = await datosDeAlumno(alumno.id);
  const resultados = {};
  PARCIALES.forEach(p => { resultados[p] = calcularParcial(p, datos); });
  const cuatri = calcularCuatrimestreRedondeado(resultados, datos.redondeos);

  const filaRubro = (nombre, pts, tope) => `<div class="res-row"><span>${nombre}</span><strong>${pts.toFixed(1)} / ${tope}</strong></div>`;
  const listaDetalleHTML = (lista, vacio, conCalificacion) => {
    if (!lista || lista.length === 0) return `<p class="empty-inline">${vacio}</p>`;
    const filas = lista.slice().sort((a, b) => (a.fecha || '').localeCompare(b.fecha || ''))
      .map(x => `<li>${escaparHTML(x.fecha || 'sin fecha')} — ${escaparHTML(x.nombre || '')}${conCalificacion ? `: <strong>${(Number(x.calificacion) || 0).toFixed(1)}/10</strong>` : ''}</li>`).join('');
    return `<ul style="margin:6px 0 0; padding-left:18px; font-size:.85em;">${filas}</ul>`;
  };
  // Lista de tareas que marca explícitamente las no entregadas.
  const listaTareasHTML = (entregadas, faltantes) => {
    const items = [
      ...(entregadas || []).map(x => ({ ...x, entregada: true })),
      ...(faltantes || []).map(x => ({ ...x, entregada: false })),
    ];
    if (items.length === 0) return `<p class="empty-inline">Sin tareas registradas.</p>`;
    const filas = items.sort((a, b) => (a.fecha || '').localeCompare(b.fecha || ''))
      .map(x => x.entregada
        ? `<li>${escaparHTML(x.fecha || 'sin fecha')} — ${escaparHTML(x.nombre || '')}: <strong>${(Number(x.calificacion) || 0).toFixed(1)}/10</strong></li>`
        : `<li>${escaparHTML(x.fecha || 'sin fecha')} — ${escaparHTML(x.nombre || '')}: <strong>no entregada (0/10)</strong></li>`)
      .join('');
    return `<ul style="margin:6px 0 0; padding-left:18px; font-size:.85em;">${filas}</ul>`;
  };
  const etiquetaTareas = (r) => `Tareas (${r.esperadas ? `${r.entregadas} de ${r.esperadas} entregadas` : 'sin tareas registradas'})`;

  resumen.innerHTML = `
    <p class="eval-alumno-activo">Resumen de: ${escaparHTML(alumno.nombre)}</p>
    ${PARCIALES.map(p => {
      const r = resultados[p];
      const esFinal = p === 'final';
      let cuerpo;
      if (esFinal) {
        cuerpo = filaRubro('Examen', r.examen.pts, r.examen.tope) +
          filaRubro('Ensayo — Entrega 1', r.proyecto.detalle.entrega1.pts, r.proyecto.detalle.entrega1.tope) +
          filaRubro('Ensayo — Entrega 2', r.proyecto.detalle.entrega2.pts, r.proyecto.detalle.entrega2.tope) +
          filaRubro('Ensayo — Entrega final', r.proyecto.detalle.entregaFinal.pts, r.proyecto.detalle.entregaFinal.tope) +
          (r.tareasParticipacion.desglose ? filaRubro('Tareas (clase del 1 de diciembre)', r.tareasParticipacion.desglose.tareas.pts, 10) + filaRubro('Participación (actividades de repaso)', r.tareasParticipacion.desglose.participacion.pts, 5) : filaRubro('Tareas y Participación', r.tareasParticipacion.pts, r.tareasParticipacion.tope)) +
          filaRubro(`Asistencia (${textoAsistencia(r.asistencia)})`, r.asistencia.pts, r.asistencia.tope) +
          `<details class="prog-detalle-bloque" style="margin-top:8px;"><summary>Ver fechas — Tareas, Participación y Asistencia</summary>${listaDetalleHTML([...r.tareasParticipacion.lista], 'Sin capturas.', true)}<p class="field-hint" style="margin:10px 0 2px;">Asistencia:</p>${asistenciaHTML(r.asistencia)}</details>`;
      } else if (r.externa) {
        cuerpo = filaRubro('Calificación capturada del docente del primer bloque', r.total, 100);
      } else {
        cuerpo = filaRubro('Examen', r.examen.pts, r.examen.tope) +
          filaRubro(etiquetaTareas(r.tareas), r.tareas.pts, r.tareas.tope) +
          filaRubro(`Participación (${r.participacion.texto})`, r.participacion.pts, r.participacion.tope) +
          filaRubro(`Asistencia (${textoAsistencia(r.asistencia)})`, r.asistencia.pts, r.asistencia.tope) +
          filaRubro('Uniformes', r.uniformes.pts, r.uniformes.tope) +
          `<details class="prog-detalle-bloque" style="margin-top:8px;"><summary>Ver fechas — Tareas, Participación y Asistencia</summary><p class="field-hint" style="margin:8px 0 2px;">Tareas:</p>${listaTareasHTML(r.tareas.lista, r.tareas.faltantes)}<p class="field-hint" style="margin:10px 0 2px;">Participación:</p>${listaDetalleHTML(r.participacion.lista, 'Sin participación capturada.', false)}<p class="field-hint" style="margin:10px 0 2px;">Asistencia:</p>${asistenciaHTML(r.asistencia)}</details>`;
      }
      return `<div class="res-card"><h4>${NOMBRES_PARCIAL[p]}</h4>${cuerpo}<div class="res-row res-total"><span>Total</span><strong>${r.total.toFixed(1)} / 100 pts</strong></div><div class="res-row res-total"><span>Calificación (redondeada)</span><strong>${textoCalificacion(r.calif)}</strong></div></div>`;
    }).join('')}
    <div class="score-display">Calificación del cuatrimestre: ${textoCalificacion(cuatri.calif)} / 10</div>
    <p class="field-hint">Promedio de Parcial 1 y Parcial 2 (ya redondeados), promediado con el Examen Final (redondeado): ${cuatri.promedio.toFixed(2)}.${cuatri.bloquesPendientes.length ? ' Hay bloques por decidir en "Redondeos por decidir".' : ''}</p>
  `;
}

on('btn-exportar', 'click', exportarCalificaciones);

async function exportarCalificaciones() {
  if (!grupoActivo) { alert('Elige un grupo primero.'); return; }
  if (alumnosCache.length === 0) { alert('Este grupo no tiene alumnos.'); return; }
  const msg = document.getElementById('export-msg');
  msg.textContent = 'Preparando archivo…'; msg.hidden = false;

  try { await refrescarAlumnos(); } catch { /* se usa la lista que ya está */ }
  const filas = [['Alumno', 'Parcial', 'Examen', 'P1 capturado', 'Ensayo', 'Tareas', 'Tareas entregadas', 'Participación', 'Asistencia', 'Uniformes', 'TOTAL (100)', 'Calificación sin redondear', 'Calificación redondeada']];
  for (const alumno of alumnosCache) {
    const datos = await datosDeAlumno(alumno.id);
    const resultados = {};
    PARCIALES.forEach(p => {
      const r = calcularParcial(p, datos);
      resultados[p] = r;
      const califs = [r.calif.cruda.toFixed(2), r.calif.pendiente ? 'POR DECIDIR' : String(r.calif.oficial)];
      if (p === 'final') {
        filas.push([alumno.nombre, NOMBRES_PARCIAL[p], r.examen.pts.toFixed(1), '—', r.proyecto.pts.toFixed(1), r.tareasParticipacion.pts.toFixed(1), '—', '—', r.asistencia.pts.toFixed(1), '—', r.total.toFixed(1), ...califs]);
      } else if (r.externa) {
        filas.push([alumno.nombre, NOMBRES_PARCIAL[p], '—', String(r.externa.calificacion), '—', '—', '—', '—', '—', '—', r.total.toFixed(1), ...califs]);
      } else {
        filas.push([alumno.nombre, NOMBRES_PARCIAL[p], r.examen.pts.toFixed(1), '—', '—', r.tareas.pts.toFixed(1), `${r.tareas.entregadas ?? 0} de ${r.tareas.esperadas ?? 0}`, r.participacion.pts.toFixed(1), r.asistencia.pts.toFixed(1), r.uniformes.pts.toFixed(1), r.total.toFixed(1), ...califs]);
      }
    });
    const cuatri = calcularCuatrimestreRedondeado(resultados, datos.redondeos);
    filas.push([alumno.nombre, 'CUATRIMESTRE', '', '', '', '', '', '', '', '', '', cuatri.promedio.toFixed(2), cuatri.calif.pendiente ? 'POR DECIDIR' : String(cuatri.calif.oficial)]);
  }

  const csv = (arr) => arr.map(f => f.map(v => { const s = String(v ?? ''); return /[",;\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }).join(',')).join('\n');
  const contenido = '\uFEFF' + `CALIFICACIONES — ${nombreDelGrupo()}\nGenerado: ${new Date().toLocaleString('es-MX')}\n\n` + csv(filas);
  const blob = new Blob([contenido], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = `calificaciones-grupo-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a); a.click(); document.body.removeChild(a); URL.revokeObjectURL(url);
  msg.textContent = '✓ Archivo descargado. Ábrelo con Excel.';
  setTimeout(() => { msg.hidden = true; }, 4000);
}

// ---------- AVISOS ----------
on('btn-publicar-aviso', 'click', publicarAviso);

async function cargarAvisos() {
  const cont = document.getElementById('avisos-lista');
  const empty = document.getElementById('avisos-empty');
  { const h = document.getElementById('aviso-hasta'); if (h && !h.value) h.value = new Date(Date.now() + 7 * 864e5).toLocaleDateString('en-CA'); }
  cont.innerHTML = '';
  if (!grupoActivo) { empty.hidden = false; empty.textContent = 'Elige un grupo primero.'; return; }
  const snap = await getDocs(query(collection(db, 'grupos', grupoActivo, 'avisos'), orderBy('creado', 'desc')));
  empty.hidden = !snap.empty;
  if (snap.empty) { empty.textContent = 'Aún no has publicado avisos en este grupo.'; return; }
  let dest = null; try { const g = await getDoc(doc(db, 'grupos', grupoActivo)); dest = g.exists() ? g.data().avisoDestacado || null : null; } catch { /* */ }
  const hoyISO = new Date().toLocaleDateString('en-CA');
  snap.forEach(d => {
    const a = d.data(), esDest = dest && a.aid && dest.id === a.aid, vigente = esDest && (!dest.hasta || dest.hasta >= hoyISO);
    const div = document.createElement('div');
    div.className = 'aviso-card' + (vigente ? ' aviso-card-dest' : '');
    div.innerHTML = `<div class="aviso-card-top"><span class="aviso-card-titulo">${vigente ? '📣 ' : ''}${escaparHTML(a.titulo || 'Sin título')}</span><span>${esDest ? `<button type="button" class="btn btn-small btn-ghost-dark" data-quitar>Quitar franja</button> ` : ''}<button type="button" class="btn-delete-student" data-id="${d.id}">Eliminar</button></span></div><div class="aviso-card-texto">${escaparHTML(a.texto || '')}</div>${esDest ? `<p class="field-hint aviso-vistos">${vigente ? `Destacado hasta el ${dest.hasta ? new Date(dest.hasta + 'T12:00').toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' }) : '—'}` : 'La franja ya venció'} · <span>contando quién le dio «Enterado»…</span></p>` : ''}`;
    div.querySelector('.btn-delete-student').addEventListener('click', async () => {
      if (!confirm('¿Eliminar este aviso?')) return;
      await deleteDoc(doc(db, 'grupos', grupoActivo, 'avisos', d.id));
      if (esDest) await setDoc(doc(db, 'grupos', grupoActivo), { avisoDestacado: deleteField() }, { merge: true }).catch(() => {});
      cargarAvisos();
    });
    const q = div.querySelector('[data-quitar]');
    if (q) q.addEventListener('click', async () => { await setDoc(doc(db, 'grupos', grupoActivo), { avisoDestacado: deleteField() }, { merge: true }); cargarAvisos(); });
    if (esDest) (async () => {
      const vis = await Promise.all(alumnosCache.map(async al => { try { const s = await getDoc(doc(db, 'grupos', grupoActivo, 'alumnos', al.id, 'atlas', 'tarea-aviso-' + a.aid)); return s.exists() ? al : null; } catch { return null; } }));
      const si = vis.filter(Boolean), no = alumnosCache.filter(al => !si.includes(al));
      const sp = div.querySelector('.aviso-vistos span'); if (sp) sp.innerHTML = `<b>${si.length} de ${alumnosCache.length}</b> dieron «Enterado» con su sesión iniciada${no.length ? `<details><summary>Ver quién falta</summary>${no.map(al => escaparHTML(al.nombre)).join(', ')}</details>` : ''}`;
    })();
    cont.appendChild(div);
  });
}

async function publicarAviso() {
  if (!grupoActivo) { alert('Elige un grupo primero.'); return; }
  const titulo = document.getElementById('aviso-titulo').value.trim();
  const texto = document.getElementById('aviso-texto').value.trim();
  if (!titulo && !texto) { alert('Escribe al menos un título o contenido.'); return; }
  const destacar = document.getElementById('aviso-destacar').checked, hasta = document.getElementById('aviso-hasta').value;
  if (destacar && !hasta) { alert('Elige hasta qué fecha se muestra la franja.'); return; }
  const aid = Date.now().toString(36);
  try {
    await addDoc(collection(db, 'grupos', grupoActivo, 'avisos'), { titulo, texto, aid, creado: serverTimestamp() });
    if (destacar) await setDoc(doc(db, 'grupos', grupoActivo), { avisoDestacado: { id: aid, titulo, texto, hasta } }, { merge: true });
  }
  catch (err) { marcarResultado('btn-publicar-aviso', 'aviso-msg', false, '', 'No se pudo publicar: ' + (err.message || err)); return; }
  document.getElementById('aviso-titulo').value = ''; document.getElementById('aviso-texto').value = '';
  marcarResultado('btn-publicar-aviso', 'aviso-msg', true, '✓ Aviso publicado.', '');
  cargarAvisos();
}

// ---- Equipos (grupos/{g}/equipos/{id}; su trabajo en .../equipos/{id}/atlas/{tarea})
// Se arman por «formaciones»: cada vez que formas equipos (con QR o a mano) queda una
// formación, y cada tarea en equipo usa una (grupos/{g}.equiposTarea[tarea] = formación).
// Así reutilizas los mismos equipos en varias tareas o formas nuevos solo para una.
const LETRAS_COD = 'ACDEFHJKMNPRTUVWXY3479';
let ATLAS_DATA = null;
let EQUIPOS = [], eqUnsub = null, gEqUnsub = null, eqGrupo = null, G_DATA = {}, FSEL = BASE, QR_FID = BASE, NUEVA_PARA = '';
const ordenEq = (a, b) => (a.numero || 999) - (b.numero || 999) || (a.nombre || '').localeCompare(b.nombre || '', 'es');
const eqDeF = fid => equiposDe(EQUIPOS, fid).sort(ordenEq);
const nombreF = fid => (formaciones(G_DATA)[fid] || {}).nombre || 'Equipos';
const tareasF = fid => tareasDeFormacion(G_DATA, fid, TAREAS_DIG);
const nombreTareaCorto = a => `${a.tema} · ${a.nombre}`;
function codigoNuevo(usados) { let c; do { c = Array.from({ length: 4 }, () => LETRAS_COD[Math.floor(Math.random() * LETRAS_COD.length)]).join(''); } while (usados.has(c)); usados.add(c); return c; }
function escucharEquiposAdmin() {
  if (!grupoActivo) return;
  if (eqGrupo === grupoActivo && eqUnsub) return;
  if (eqUnsub) eqUnsub(); if (gEqUnsub) gEqUnsub();
  eqGrupo = grupoActivo; EQUIPOS = []; G_DATA = {}; FSEL = BASE;
  gEqUnsub = onSnapshot(doc(db, 'grupos', grupoActivo), sn => { G_DATA = sn.exists() ? sn.data() : {}; if (!formaciones(G_DATA)[FSEL]) FSEL = BASE; refrescarEquiposUI(); }, () => {});
  eqUnsub = onSnapshot(collection(db, 'grupos', grupoActivo, 'equipos'), sn => { EQUIPOS = sn.docs.map(d => ({ id: d.id, ...d.data() })).sort(ordenEq); refrescarEquiposUI(); }, () => {});
}
function refrescarEquiposUI() {
  pintarEquipos();
  pintarTdEquipos();
  if (!document.getElementById('qr-proyeccion').hidden) pintarProyeccion();
}
function cargarEquiposTab() {
  const cont = document.getElementById('equipos-lista'); if (!cont) return;
  if (!grupoActivo) { cont.innerHTML = '<p class="empty-inline">Elige un grupo primero.</p>'; return; }
  escucharEquiposAdmin(); pintarEquipos();
}
function irAEquipos(fid, nuevaPara) {
  FSEL = fid || FSEL; NUEVA_PARA = nuevaPara || '';
  const b = document.querySelector('.tab-btn[data-tab="equipos"]'); if (b) b.click();
  pintarEquipos();
  if (nuevaPara) { const f = document.getElementById('eqn-nombre'); if (f) setTimeout(() => f.focus(), 50); }
  document.getElementById('tab-equipos').scrollIntoView({ behavior: 'smooth', block: 'start' });
}
function pintarEquipos() {
  const lista = document.getElementById('equipos-lista'); if (!lista || !grupoActivo) return;
  const F = formaciones(G_DATA), f = F[FSEL] || F[BASE];
  // formaciones
  document.getElementById('eq-formaciones').innerHTML = ordenFormaciones(G_DATA).map(([fid, x]) => `<button type="button" class="chip-mon" data-f="${fid}" aria-pressed="${fid === FSEL}">${x.abiertas ? '🔓' : '🔒'} ${escaparHTML(x.nombre)} <small>· ${eqDeF(fid).length} equipo${eqDeF(fid).length === 1 ? '' : 's'}</small></button>`).join('')
    + `<button type="button" class="chip-mon eq-nueva-btn" id="eq-nueva-abrir" aria-pressed="${!!NUEVA_PARA || document.getElementById('eq-nueva').hidden === false}">➕ Formar equipos nuevos</button>`;
  document.querySelectorAll('#eq-formaciones [data-f]').forEach(b => b.addEventListener('click', () => { FSEL = b.dataset.f; NUEVA_PARA = ''; document.getElementById('eq-nueva').hidden = true; pintarFormEquipo(null); pintarEquipos(); }));
  document.getElementById('eq-nueva-abrir').addEventListener('click', () => { const n = document.getElementById('eq-nueva'); n.hidden = !n.hidden; if (!n.hidden) pintarNueva(); pintarEquipos(); });
  if (NUEVA_PARA) { document.getElementById('eq-nueva').hidden = false; pintarNueva(); }
  // cabecera de la formación elegida
  const usan = tareasF(FSEL);
  document.getElementById('eq-f-cab').innerHTML = `<div class="eq-f-tit"><h3 class="section-title" style="margin:0">👥 ${escaparHTML(f.nombre)}</h3><button type="button" class="btn btn-small" id="eq-f-ren">✏️ Renombrar</button>${FSEL !== BASE && !usan.length ? '<button type="button" class="btn btn-small" id="eq-f-del">Eliminar</button>' : ''}</div>
    <p class="eq-f-usan"><b>La usan:</b> ${usan.length ? usan.map(a => `<span class="eq-tag">${a.icono} ${escaparHTML(nombreTareaCorto(a))}</span>`).join(' ') : '<i>ninguna tarea todavía</i> (asígnala en Tareas → Tareas digitales, botón 👥)'}</p>`;
  document.getElementById('eq-f-ren').addEventListener('click', async () => {
    const n = prompt('Nombre de esta formación de equipos:', f.nombre); if (!n || !n.trim()) return;
    await setDoc(doc(db, 'grupos', grupoActivo), { formaciones: { [FSEL]: { nombre: n.trim() } } }, { merge: true });
  });
  const bd = document.getElementById('eq-f-del');
  if (bd) bd.addEventListener('click', async () => {
    if (!confirm(`¿Eliminar «${f.nombre}» y sus ${eqDeF(FSEL).length} equipos? Ninguna tarea la usa.`)) return;
    const fid = FSEL; FSEL = BASE;
    await Promise.all(eqDeF(fid).map(e => deleteDoc(doc(db, 'grupos', grupoActivo, 'equipos', e.id))));
    await updateDoc(doc(db, 'grupos', grupoActivo), { [`formaciones.${fid}`]: deleteField() });
  });
  const ab = document.getElementById('eq-abierto');
  ab.setAttribute('aria-pressed', String(!!f.abiertas)); ab.textContent = f.abiertas ? '🔓 Inscripciones abiertas' : '🔒 Inscripciones cerradas';
  const mios = eqDeF(FSEL);
  const nombreDe = id => id === PRUEBA_ID ? '🧪 ' + PRUEBA_NOMBRE : (alumnosCache.find(a => a.id === id) || {}).nombre || id;
  const enEq = new Set(mios.flatMap(e => e.integrantes || []));
  const sin = alumnosCache.filter(a => !enEq.has(a.id));
  document.getElementById('eq-sin-lista').textContent = sin.length ? sin.map(a => a.nombre).join(', ') : 'nadie, ¡todos tienen equipo!';
  lista.innerHTML = mios.length ? `<div class="equipos-grid">${mios.map(eq => {
    const n = (eq.integrantes || []).length, lleno = eq.max && n >= eq.max;
    return `<div class="equipo-card"><div class="eq-card-cab"><div><b>${escaparHTML(eq.nombre)}</b>${eq.codigo ? `<span class="eq-codigo">${escaparHTML(eq.codigo)}</span>` : ''}</div>${eq.codigo ? `<button type="button" class="eq-qr-mini" data-eq-qr="${eq.id}" title="Ver el QR en grande">${qrSvg(urlUnir(eq.codigo), { titulo: eq.nombre })}</button>` : ''}</div>
      <p class="eq-cupo ${lleno ? 'lleno' : ''}">${n}${eq.max ? ` de ${eq.max}` : ''} integrante${n === 1 && !eq.max ? '' : 's'}${lleno ? ' · completo' : ''}</p>
      <p>${(eq.integrantes || []).map(i => escaparHTML(nombreDe(i))).join(', ') || '<i>sin integrantes</i>'}</p>
      <div><button type="button" class="btn btn-small" data-eq-edit="${eq.id}">Editar</button> <button type="button" class="btn btn-small" data-eq-del="${eq.id}">Eliminar</button></div></div>`;
  }).join('')}</div>` : '<p class="empty-inline">Esta formación todavía no tiene equipos: genéralos con QR o ármalos a mano.</p>';
  if (!document.getElementById('equipo-id').value) pintarFormEquipo(null);
  lista.querySelectorAll('[data-eq-qr]').forEach(b => b.addEventListener('click', () => abrirProyeccion(FSEL, false, b.dataset.eqQr)));
  lista.querySelectorAll('[data-eq-edit]').forEach(b => b.addEventListener('click', () => { pintarFormEquipo(EQUIPOS.find(x => x.id === b.dataset.eqEdit)); document.getElementById('equipo-nombre').focus(); }));
  lista.querySelectorAll('[data-eq-del]').forEach(b => b.addEventListener('click', async () => {
    const eq = EQUIPOS.find(x => x.id === b.dataset.eqDel);
    if (!confirm(`¿Eliminar el equipo «${eq.nombre}»? Sus integrantes ya no verán el trabajo del equipo (lo que escribieron no se borra).`)) return;
    await deleteDoc(doc(db, 'grupos', grupoActivo, 'equipos', eq.id));
  }));
}
// formulario «Formar equipos nuevos»: nombre, para qué tarea, cuántos y de cuántos
function pintarNueva() {
  const caja = document.getElementById('eq-nueva'); if (caja._para === NUEVA_PARA && caja.innerHTML) return; caja._para = NUEVA_PARA;
  const equipo = Object.values(TAREAS_DIG).filter(enEquipo);
  const hoy = new Date().toLocaleDateString('es-MX', { day: 'numeric', month: 'long' });
  const sug = NUEVA_PARA ? `Equipos para ${TAREAS_DIG[NUEVA_PARA].nombre}` : `Equipos del ${hoy}`;
  caja.innerHTML = `<h4 class="eq-sub" style="margin-top:0">➕ Formar equipos nuevos</h4>
    <p class="field-hint">Los equipos que ya tienes no se tocan: las tareas que los usan los siguen usando. Los nuevos tendrán sus propios códigos QR.</p>
    <label class="field-label" for="eqn-nombre">Nombre de esta formación</label><input id="eqn-nombre" type="text" maxlength="60" value="${escaparHTML(sug)}">
    <label class="field-label" for="eqn-tarea">¿Para qué tarea?</label><select id="eqn-tarea"><option value="">Ninguna por ahora (la asigno después)</option>${equipo.map(a => `<option value="${a.id}" ${a.id === NUEVA_PARA ? 'selected' : ''}>${escaparHTML(nombreTareaCorto(a))} — hoy usa «${escaparHTML(nombreF(formacionDeTarea(G_DATA, a.id)))}»</option>`).join('')}</select>
    <div class="eq-generar"><span>Generar</span><input id="eqn-n" type="number" min="1" max="20" value="6" aria-label="Número de equipos"><span>equipos de máximo</span><input id="eqn-max" type="number" min="1" max="15" value="4" aria-label="Máximo de integrantes"><span>integrantes, con código QR</span></div>
    <div class="equipo-botones"><button type="button" class="btn btn-primary" id="eqn-crear">Crear y generar los QR</button><button type="button" class="btn" id="eqn-cancelar">Cancelar</button></div>`;
  document.getElementById('eqn-cancelar').addEventListener('click', () => { NUEVA_PARA = ''; caja.hidden = true; caja._para = null; pintarEquipos(); });
  document.getElementById('eqn-crear').addEventListener('click', async () => {
    const nombre = document.getElementById('eqn-nombre').value.trim() || sug, tarea = document.getElementById('eqn-tarea').value;
    const n = Math.min(20, Math.max(1, parseInt(document.getElementById('eqn-n').value, 10) || 0)), max = Math.min(15, Math.max(1, parseInt(document.getElementById('eqn-max').value, 10) || 0));
    if (tarea && !confirm(`«${TAREAS_DIG[tarea].nombre}» va a usar estos equipos nuevos. Lo que ya hayan trabajado en ella con los equipos anteriores no se borra (vuelve a aparecer si regresas a esos equipos). ¿Continuar?`)) return;
    const fid = 'f' + Date.now().toString(36);
    await setDoc(doc(db, 'grupos', grupoActivo), { formaciones: { [fid]: { nombre, creada: Date.now(), abiertas: true } }, ...(tarea ? { equiposTarea: { [tarea]: fid } } : {}) }, { merge: true });
    await generarEquipos(fid, n, max);
    FSEL = fid; NUEVA_PARA = ''; caja.hidden = true; caja._para = null; pintarEquipos();
  });
}
async function generarEquipos(fid, n, max) {
  const base = Math.max(0, ...eqDeF(fid).map(x => x.numero || 0)), usados = new Set(EQUIPOS.map(e => e.codigo));
  await Promise.all(Array.from({ length: n }, (_, i) => setDoc(doc(db, 'grupos', grupoActivo, 'equipos', 'e' + Date.now().toString(36) + i),
    { nombre: `Equipo ${base + i + 1}`, numero: base + i + 1, codigo: codigoNuevo(usados), max, formacion: fid, integrantes: [], nombres: [], actualizado: serverTimestamp() })));
}
function pintarFormEquipo(eq) {
  document.getElementById('equipo-id').value = eq ? eq.id : '';
  document.getElementById('equipo-nombre').value = eq ? eq.nombre : '';
  document.getElementById('equipo-guardar').textContent = eq ? 'Guardar cambios' : 'Crear equipo';
  document.getElementById('equipo-cancelar').hidden = !eq;
  const enOtro = {}; eqDeF(FSEL).forEach(x => { if (!eq || x.id !== eq.id) (x.integrantes || []).forEach(i => { enOtro[i] = x.nombre; }); });
  const mios = new Set(eq ? eq.integrantes || [] : []);
  document.getElementById('equipo-alumnos').innerHTML = alumnosCache.map(a => `<label class="${enOtro[a.id] ? 'en-otro' : ''}"><input type="checkbox" value="${a.id}" ${mios.has(a.id) ? 'checked' : ''}> ${escaparHTML(a.nombre)}${enOtro[a.id] ? ` <small>(en «${escaparHTML(enOtro[a.id])}»)</small>` : ''}</label>`).join('');
}
const nombresDe = ids => ids.map(i => i === PRUEBA_ID ? PRUEBA_NOMBRE : (alumnosCache.find(a => a.id === i) || {}).nombre || i);
on('equipo-cancelar', 'click', () => pintarFormEquipo(null));
on('equipo-form', 'submit', async ev => {
  ev.preventDefault();
  const msg = document.getElementById('equipo-msg');
  const nombre = document.getElementById('equipo-nombre').value.trim();
  const ids = [...document.querySelectorAll('#equipo-alumnos input:checked')].map(i => i.value);
  if (!nombre || !ids.length) { msg.textContent = 'Escribe el nombre del equipo y elige al menos un integrante.'; msg.hidden = false; return; }
  const idEd = document.getElementById('equipo-id').value, id = idEd || ('e' + Date.now().toString(36));
  const previo = EQUIPOS.find(x => x.id === idEd) || {}, fid = idEd ? formacionDe(previo) : FSEL;
  try {
    // en una misma formación, un alumno solo puede estar en un equipo: se quita de los demás
    await Promise.all(eqDeF(fid).filter(x => x.id !== id && (x.integrantes || []).some(i => ids.includes(i))).map(x => {
      const integ = x.integrantes.filter(i => !ids.includes(i));
      return updateDoc(doc(db, 'grupos', grupoActivo, 'equipos', x.id), { integrantes: integ, nombres: nombresDe(integ) });
    }));
    await setDoc(doc(db, 'grupos', grupoActivo, 'equipos', id), {
      nombre, integrantes: ids, nombres: nombresDe(ids), codigo: previo.codigo || codigoNuevo(new Set(EQUIPOS.map(e => e.codigo))), max: Math.max(previo.max || 0, ids.length) || ids.length,
      numero: previo.numero || (Math.max(0, ...eqDeF(fid).map(x => x.numero || 0)) + 1), formacion: fid, actualizado: serverTimestamp()
    }, { merge: true });
    pintarFormEquipo(null);
    msg.textContent = 'Equipo guardado ✓'; msg.hidden = false; setTimeout(() => { msg.hidden = true; }, 2500);
  } catch (e) { msg.textContent = 'No se pudo guardar: ' + (e.message || e); msg.hidden = false; }
});
on('eq-generar', 'click', async () => {
  if (!grupoActivo) return;
  const n = Math.min(20, Math.max(1, parseInt(document.getElementById('eq-n').value, 10) || 0)), max = Math.min(15, Math.max(1, parseInt(document.getElementById('eq-max').value, 10) || 0));
  if (!confirm(`¿Agregar ${n} equipo${n === 1 ? '' : 's'} de máximo ${max} integrantes a «${nombreF(FSEL)}», cada uno con su código QR?${eqDeF(FSEL).length ? ' Los equipos que ya tiene se conservan.' : ''}`)) return;
  await generarEquipos(FSEL, n, max);
  if (!formaciones(G_DATA)[FSEL].abiertas) await alternarInscripciones(FSEL, true);
});
async function alternarInscripciones(fid, valor) {
  const v = typeof valor === 'boolean' ? valor : !formaciones(G_DATA)[fid].abiertas;
  await setDoc(doc(db, 'grupos', grupoActivo), { formaciones: { [fid]: { abiertas: v } }, ...(fid === BASE ? { equiposAbiertos: v } : {}) }, { merge: true });
}
on('eq-abierto', 'click', () => alternarInscripciones(FSEL));
function pintarProyeccion() {
  const grid = document.getElementById('qr-grid'), solo = grid.dataset.solo || '';
  const conCod = eqDeF(QR_FID).filter(e => e.codigo && (!solo || e.id === solo));
  const usan = tareasF(QR_FID);
  document.getElementById('qr-tit').textContent = `Únete a tu equipo · ${nombreF(QR_FID)}`;
  document.getElementById('qr-sub').textContent = `${usan.length ? 'Para: ' + usan.map(a => a.nombre).join(', ') + '. ' : ''}Escanea el código de tu equipo con la cámara del celular, o entra a Tareas y escribe sus 4 letras.${formaciones(G_DATA)[QR_FID].abiertas ? '' : ' (Las inscripciones están cerradas.)'}`;
  grid.classList.toggle('qr-uno', !!solo);
  grid.innerHTML = conCod.length ? conCod.map(eq => { const n = (eq.integrantes || []).length; return `<div class="qr-card"><h3>${escaparHTML(eq.nombre)}</h3>${qrSvg(urlUnir(eq.codigo), { titulo: eq.nombre })}<p class="qr-cod">${escaparHTML(eq.codigo)}</p><p class="qr-cupo">${n}${eq.max ? ` / ${eq.max}` : ''} integrantes${eq.max && n >= eq.max ? ' · completo' : ''}</p></div>`; }).join('')
    : '<p>Primero genera los equipos de esta formación.</p>';
}
function abrirProyeccion(fid, imprimir, solo) {
  escucharEquiposAdmin();
  QR_FID = fid || FSEL; document.getElementById('qr-grid').dataset.solo = solo || '';
  pintarProyeccion(); document.getElementById('qr-proyeccion').hidden = false; document.body.classList.add('con-qr');
  if (imprimir) setTimeout(() => window.print(), 400);
}
on('eq-proyectar', 'click', () => abrirProyeccion(FSEL, false));
on('eq-imprimir', 'click', () => abrirProyeccion(FSEL, true));
on('qr-cerrar', 'click', () => { document.getElementById('qr-proyeccion').hidden = true; document.body.classList.remove('con-qr'); });
// en Tareas digitales: qué equipos usa cada tarea en equipo
function pintarTdEquipos() {
  document.querySelectorAll('[data-eqt]').forEach(b => { const fid = formacionDeTarea(G_DATA, b.dataset.eqt); b.innerHTML = `👥 ${escaparHTML(nombreF(fid))} <small>(${eqDeF(fid).length})</small>`; });
  const caja = document.querySelector('.td-eqbox'); if (caja) pintarTdCaja(caja);
}
function pintarTdCaja(caja) {
  const id = caja.dataset.t, a = TAREAS_DIG[id], fid = formacionDeTarea(G_DATA, id), f = formaciones(G_DATA)[fid];
  const act = document.activeElement; if (act && caja.contains(act) && act.tagName === 'SELECT') return;
  caja.innerHTML = `<p><b>${a.icono} ${escaparHTML(a.nombre)}</b> usa los equipos de:</p>
    <select class="td-eqsel" aria-label="Formación de equipos de esta tarea">${ordenFormaciones(G_DATA).map(([k, x]) => `<option value="${k}" ${k === fid ? 'selected' : ''}>${escaparHTML(x.nombre)} (${eqDeF(k).length} equipo${eqDeF(k).length === 1 ? '' : 's'})</option>`).join('')}</select>
    <p class="field-hint" style="margin:6px 0">${eqDeF(fid).length} equipo${eqDeF(fid).length === 1 ? '' : 's'} · inscripciones ${f.abiertas ? 'abiertas 🔓' : 'cerradas 🔒'}. Lo que un equipo trabaja en esta tarea se queda con ese equipo.</p>
    <div class="td-eqacc"><button type="button" class="btn btn-small btn-primary" data-x="nueva">➕ Formar equipos nuevos solo para esta tarea</button><button type="button" class="btn btn-small" data-x="proy">📽️ Proyectar sus QR</button><button type="button" class="btn btn-small" data-x="imp">🖨️ Imprimir</button><button type="button" class="btn btn-small" data-x="ab">${f.abiertas ? '🔒 Cerrar inscripciones' : '🔓 Abrir inscripciones'}</button><button type="button" class="btn btn-small" data-x="ver">Editar equipos →</button></div>`;
  caja.querySelector('.td-eqsel').addEventListener('change', async e => {
    const nf = e.target.value;
    if (!confirm(`¿«${a.nombre}» usará los equipos de «${nombreF(nf)}»? Lo que ya hayan trabajado con los equipos anteriores no se borra.`)) { e.target.value = fid; return; }
    await setDoc(doc(db, 'grupos', grupoActivo), { equiposTarea: { [id]: nf } }, { merge: true });
  });
  caja.querySelectorAll('[data-x]').forEach(b => b.addEventListener('click', () => {
    const x = b.dataset.x;
    if (x === 'nueva') irAEquipos(fid, id);
    else if (x === 'proy') abrirProyeccion(fid, false);
    else if (x === 'imp') abrirProyeccion(fid, true);
    else if (x === 'ab') alternarInscripciones(fid);
    else irAEquipos(fid);
  }));
}


// Prórroga: abrirle una tarea a un solo alumno hasta la fecha que diga el docente (grupos/{g}.tareasDig.{id}.extra.{alumnoId}).
function pintarProrroga(caja, id, est) {
  const ex = (est[id] && est[id].extra) || {}, d = new Date(Date.now() + 86400000), pre = `${d.toLocaleDateString('en-CA')}T23:59`;
  const fmt = v => new Date(v).toLocaleString('es-MX', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const vig = Object.entries(ex).filter(([, v]) => v && Date.parse(v) > Date.now());
  caja.innerHTML = `<p class="field-hint">Ábrele <b>${escaparHTML(nombreCatalogo(TAREAS_DIG[id]))}</b> solo a un alumno: por ejemplo, si faltó con justificante. Los demás siguen con la tarea cerrada.</p>
    <div class="td-pro-form"><select id="tp-al"><option value="">— Elige al alumno —</option>${alumnosCache.map(a => `<option value="${escaparHTML(a.id)}">${escaparHTML(a.nombre)}</option>`).join('')}</select>
      <label>hasta <input type="datetime-local" id="tp-hasta" value="${pre}"></label><button type="button" class="btn btn-small btn-primary" id="tp-ok">Abrirle la tarea</button></div>
    ${vig.length ? `<ul class="td-pro-lista">${vig.map(([al, v]) => `<li>👤 <b>${escaparHTML((alumnosCache.find(a => a.id === al) || {}).nombre || al)}</b> · abierta hasta ${escaparHTML(fmt(v))} <button type="button" class="btn btn-small" data-quitar="${escaparHTML(al)}">Quitar</button></li>`).join('')}</ul>` : '<p class="field-hint">Nadie tiene prórroga en esta tarea.</p>'}`;
  const guardar = async (al, v) => { await setDoc(doc(db, 'grupos', grupoActivo), { tareasDig: { [id]: { extra: { [al]: v } } } }, { merge: true }); await cargarTareasDig(); const b = document.querySelector(`[data-pro="${id}"]`); if (b) b.click(); };
  caja.querySelector('#tp-ok').addEventListener('click', () => {
    const al = caja.querySelector('#tp-al').value, v = caja.querySelector('#tp-hasta').value;
    if (!al) { alert('Elige al alumno.'); return; }
    if (!v || Date.parse(v) <= Date.now()) { alert('La fecha límite debe ser posterior a este momento.'); return; }
    guardar(al, v);
  });
  caja.querySelectorAll('[data-quitar]').forEach(x => x.addEventListener('click', () => guardar(x.dataset.quitar, '')));
}
// Las tareas digitales de las clases desde el 19 de noviembre entran solas al catálogo el día de su clase.
let AUTO_CAT = '';
async function autoCatalogo() {
  const g = grupoActivo, hoy = new Date().toLocaleDateString('en-CA');
  if (!g || AUTO_CAT === g + hoy) return;
  try {
    const sn = await getDocs(collection(db, 'grupos', g, 'tareas_catalogo')), ya = new Set(sn.docs.map(d => d.id));
    const nuevas = Object.values(TAREAS_DIG).filter(a => califica(a) && esAuto(a) && a.fecha <= hoy && !ya.has(catalogoId(a.id)));
    await Promise.all(nuevas.map(a => setDoc(doc(db, 'grupos', g, 'tareas_catalogo', catalogoId(a.id)), { nombre: nombreCatalogo(a), fecha: a.fecha, parcial: parcialDe(a.fecha), digital: a.id, auto: true, creado: serverTimestamp() })));
    // Si una clase se movió a otra fecha (p. ej. por examen), su tarea automática sale del catálogo y vuelve a entrar el día nuevo.
    const movidas = sn.docs.filter(d => d.data().auto && !d.data().noCat && TAREAS_DIG[d.data().digital] && TAREAS_DIG[d.data().digital].fecha > hoy);
    await Promise.all(movidas.map(d => deleteDoc(d.ref)));
    AUTO_CAT = g + hoy;
    if ((nuevas.length || movidas.length) && g === grupoActivo) { try { cargarCatalogo('tareas'); } catch { /* */ } }
  } catch (e) { console.warn('No se pudo agregar al catálogo:', e); }
}
// ---- Tareas digitales: catálogo, abrir/cerrar y calificar con sugerencia
async function cargarTareasDig() {
  const cont = document.getElementById('td-lista'); if (!cont) return;
  if (!grupoActivo) { cont.innerHTML = '<p class="empty-inline">Elige un grupo primero.</p>'; return; }
  cont.innerHTML = '<p class="empty-inline">Cargando…</p>';
  let est = {}, enCat = new Set();
  try { const g = await getDoc(doc(db, 'grupos', grupoActivo)); est = (g.exists() && g.data().tareasDig) || {}; } catch { /* */ }
  try { const sn = await getDocs(collection(db, 'grupos', grupoActivo, 'tareas_catalogo')); sn.forEach(d => { if (d.id.startsWith('dig-')) enCat.add(d.id); }); } catch { /* */ }
  const cuenta = await conteoCalificadas();
  // La clase de hoy (o la próxima) resalta, con un botón para ir directo a ella
  const d0 = new Date(), HOY = `${d0.getFullYear()}-${String(d0.getMonth() + 1).padStart(2, '0')}-${String(d0.getDate()).padStart(2, '0')}`;
  const deHoy = TEMAS_TAREAS.find(t => t.fecha === HOY), prox = deHoy ? null : TEMAS_TAREAS.find(t => t.fecha > HOY), dest = deHoy || prox;
  cont.innerHTML = (dest ? `<button type="button" class="btn btn-small td-ir-hoy" id="td-ir-hoy">${deHoy ? '★ Ir a la clase de hoy' : '→ Ir a la próxima clase'} · ${escaparHTML(dest.fechaTexto)}</button>` : '') + [['final', 'Examen Final', 'Clases del 1 de diciembre en adelante. Estas tareas cuentan para la calificación final.'], ['p2', 'Parcial 2', 'Clases del 9 al 23 de noviembre. Ya cuentan para el Parcial 2.']].map(([pk, nom, nota]) => `<details class="td-bloque ${pk}"${pk === 'final' ? ' open' : ''}><summary><span class="td-bloque-tit">${nom}</span> <small>${TEMAS_TAREAS.filter(t => parcialDe(t.fecha) === pk).length} clases</small></summary><p class="field-hint">${nota}</p>${TEMAS_TAREAS.filter(t => parcialDe(t.fecha) === pk).map(t => `<div class="td-tema${t === dest ? ' td-destacada' : ''}"${t === dest ? ' id="td-hoy"' : ''}><p class="td-tit">${t === dest ? `<span class="td-marca-hoy">${deHoy ? '★ Hoy' : 'Próxima clase'}</span> ` : ''}<b>${escaparHTML(t.tema)} · ${escaparHTML(t.titulo)}</b> <small>${escaparHTML(t.fechaTexto)}</small> ${marcaParcial(t.fecha)}</p>${t.acts.filter(a => califica(a) || a.tipo === 'vivo').map(a => {
    if (a.tipo === 'vivo') return `<div class="td-fila td-vivo"><span class="td-nom">${a.icono} ${escaparHTML(a.nombre)} <small>· en vivo, no se califica</small></span><button type="button" class="btn btn-small btn-primary" data-vivo="${a.id}">▶ Conducir en clase</button></div>`;
    const cat = enCat.has(catalogoId(a.id)), auto = esAuto(TAREAS_DIG[a.id]) && !(est[a.id] && 'cierre' in est[a.id]), cierre = cierreDe(est[a.id], TAREAS_DIG[a.id]), pro = Object.entries((est[a.id] && est[a.id].extra) || {}).filter(([, v]) => v && Date.parse(v) > Date.now()).length, vencida = !!cierre && Date.now() > Date.parse(cierre), ab = (enReapertura(TAREAS_DIG[a.id]) || !(est[a.id] && est[a.id].abierta === false)) && !vencida;
    return `<div class="td-fila"><span class="td-nom">${a.icono} ${escaparHTML(a.nombre)} ${marcaParcial(t.fecha, true)} ${marcaModo(a)}${cat ? ` <span data-marca="${catalogoId(a.id)}">${marcaCalificada(cuenta[catalogoId(a.id)] || 0, alumnosCache.length)}</span>` : ''}</span>
      <label class="td-cierre" title="${auto ? 'Automático: cierra a las 23:59 del día de la clase. Cámbiala si quieres otra fecha; vacía, la cierras tú.' : 'Fecha y hora límite: la tarea se cierra sola. Déjala vacía para cerrarla tú.'}"><span>⏰ Cierra${auto ? ' <small class="td-auto">auto</small>' : ''}</span><input type="datetime-local" data-cierre="${a.id}" value="${escaparHTML(cierre)}"></label>
      <button type="button" class="btn btn-small td-cat ${cat ? 'si' : ''}" data-cat="${a.id}" ${cat ? 'disabled' : ''}>${cat ? '✓ En el catálogo' : '+ Agregar al catálogo'}</button>
      <button type="button" class="btn btn-small td-ab ${ab ? 'si' : 'no'}" data-ab="${a.id}">${ab ? '🔓 Abierta' : vencida ? '🔒 Cerrada (venció)' : '🔒 Cerrada'}</button>
      ${enEquipo(a) ? `<button type="button" class="btn btn-small td-eq" data-eqt="${a.id}" aria-expanded="false">👥 Equipos</button>` : ''}
      <button type="button" class="btn btn-small td-pro${pro ? ' si' : ''}" data-pro="${a.id}" aria-expanded="false" title="Abrir esta tarea solo a un alumno (falta justificada u otra razón)">👤 Prórroga${pro ? ` (${pro})` : ''}</button>
      <button type="button" class="btn btn-small btn-primary ${cat ? claseBotonCal(cuenta[catalogoId(a.id)] || 0, alumnosCache.length) : ''}" data-cal="${a.id}" ${cat ? `data-btncal="${catalogoId(a.id)}"` : ''}>${cat ? textoBotonCal(cuenta[catalogoId(a.id)] || 0, alumnosCache.length) : 'Calificar'}</button></div>`;
  }).join('')}</div>`).join('')}</details>`).join('');
  const irHoy = document.getElementById('td-ir-hoy'); if (irHoy) irHoy.addEventListener('click', () => document.getElementById('td-hoy').scrollIntoView({ behavior: 'smooth', block: 'start' }));
  cont.querySelectorAll('[data-cat]').forEach(b => b.addEventListener('click', async () => {
    const a = TAREAS_DIG[b.dataset.cat];
    if (!confirm(`¿Agregar «${nombreCatalogo(a)}» a las tareas del ${parcialDe(a.fecha) === 'final' ? 'Examen Final' : 'Parcial 2'}?\n\nDesde este momento cuenta para la calificación: a quien no la entregue le contará como cero en el promedio de tareas.`)) return;
    await setDoc(doc(db, 'grupos', grupoActivo, 'tareas_catalogo', catalogoId(a.id)), { nombre: nombreCatalogo(a), fecha: a.fecha, parcial: parcialDe(a.fecha), digital: a.id, creado: serverTimestamp() });
    cargarTareasDig(); cargarCatalogo('tareas');
  }));
  cont.querySelectorAll('[data-ab]').forEach(b => b.addEventListener('click', async () => {
    const id = b.dataset.ab, c = cierreDe(est[id], TAREAS_DIG[id]), venc = !!c && Date.now() > Date.parse(c), ab = !(est[id] && est[id].abierta === false) && !venc;
    if (ab && !confirm('¿Cerrar la tarea? Los alumnos ya no podrán hacer cambios (lo que llevan se conserva).')) return;
    if (!ab && venc && !confirm('Esta tarea se cerró porque pasó su fecha límite. ¿Abrirla otra vez? Se quitará la fecha límite.')) return;
    await setDoc(doc(db, 'grupos', grupoActivo), { tareasDig: { [id]: { abierta: !ab, ...(venc ? { cierre: '' } : {}) } } }, { merge: true });
    cargarTareasDig();
  }));
  cont.querySelectorAll('[data-cierre]').forEach(i => i.addEventListener('change', async () => {
    await setDoc(doc(db, 'grupos', grupoActivo), { tareasDig: { [i.dataset.cierre]: { cierre: i.value || '', ...(i.value && Date.parse(i.value) > Date.now() ? { abierta: true } : {}) } } }, { merge: true });
    cargarTareasDig();
  }));
  escucharEquiposAdmin(); pintarTdEquipos();
  cont.querySelectorAll('[data-eqt]').forEach(b => b.addEventListener('click', () => {
    const previa = cont.querySelector('.td-eqbox'), mismo = previa && previa.dataset.t === b.dataset.eqt;
    if (previa) previa.remove(); cont.querySelectorAll('[data-eqt]').forEach(x => x.setAttribute('aria-expanded', 'false'));
    if (mismo) return;
    const caja = document.createElement('div'); caja.className = 'td-eqbox'; caja.dataset.t = b.dataset.eqt;
    b.closest('.td-fila').after(caja); b.setAttribute('aria-expanded', 'true'); pintarTdCaja(caja);
  }));
  cont.querySelectorAll('[data-vivo]').forEach(b => b.addEventListener('click', () => { const a = TAREAS_DIG[b.dataset.vivo]; AR_PRESET = a.set || null; switchTab(a.vivo); window.scrollTo({ top: 0 }); }));
  cont.querySelectorAll('[data-pro]').forEach(b => b.addEventListener('click', () => {
    const previa = cont.querySelector('.td-probox'), mismo = previa && previa.dataset.t === b.dataset.pro;
    if (previa) previa.remove(); cont.querySelectorAll('[data-pro]').forEach(x => x.setAttribute('aria-expanded', 'false'));
    if (mismo) return;
    const id = b.dataset.pro, caja = document.createElement('div'); caja.className = 'td-probox'; caja.dataset.t = id;
    b.closest('.td-fila').after(caja); b.setAttribute('aria-expanded', 'true'); pintarProrroga(caja, id, est);
  }));
  cont.querySelectorAll('[data-cal]').forEach(b => b.addEventListener('click', () => calificarTareaDig(TAREAS_DIG[b.dataset.cal], enCat.has(catalogoId(b.dataset.cal)))));
}

// ¿Escribió algo este alumno en el trabajo del equipo? Se ve en «aportes» (desde nov 2026) y, para
// trabajos anteriores, en los «por» (quién escribió por último cada celda) y en el último autor.
function aporteDe(d, al) {
  if (!d) return { si: false, n: 0 };
  let n = 0;
  const contar = v => { if (typeof v === 'string') { if (v === al.nombre) n++; } else if (v && typeof v === 'object') Object.values(v).forEach(contar); };
  const andar = o => { if (!o || typeof o !== 'object') return; Object.entries(o).forEach(([k, v]) => { if (k === 'por') contar(v); else if (v && typeof v === 'object' && k !== 'aportes') andar(v); }); };
  andar(d);
  return { si: n > 0 || !!(d.aportes && d.aportes[al.id]) || d.ultimoAutor === al.id, n };
}
// ---- Clase autoguiada: avance por estaciones, boleto de salida y bitácora de la conferencia (participación)
async function calificarRuta(a, enCatalogo) {
  const wrap = document.getElementById('td-calificar'); wrap.hidden = false;
  wrap.innerHTML = '<p class="empty-inline">Reuniendo el avance de cada alumno…</p>';
  wrap.scrollIntoView({ behavior: 'smooth', block: 'start' });
  const g = grupoActivo, R = RUTAS[a.id], P = R.participacion, sal = R.estaciones.find(e => e.tipo === 'salida');
  const filas = await Promise.all(alumnosCache.map(async al => {
    let S = null, cal = '', exento = false, part = false;
    try { const c = await getDoc(doc(db, 'grupos', g, 'alumnos', al.id, 'tareas', catalogoId(a.id))); if (c.exists()) { cal = c.data().calificacion ?? ''; exento = !!c.data().exento; } } catch { /* */ }
    try { const s = await getDoc(doc(db, 'grupos', g, 'alumnos', al.id, 'atlas', R.ind)); S = s.exists() ? s.data() : null; } catch { /* */ }
    if (P) try { const p = await getDoc(doc(db, 'grupos', g, 'alumnos', al.id, 'participaciones', P.id)); part = p.exists(); } catch { /* */ }
    const sug = S ? sugerirRuta(R, S) : { nota: 0, detalle: 'No ha empezado' };
    return { al, S, sug, cal, exento, part, bit: S ? bitacoraCompleta(R, S) : false, bitN: S ? bitacoraAvance(R, S) : 0 };
  }));
  const f = t => typeof t === 'number' ? new Date(t).toLocaleString('es-MX', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
  const pasos = S => R.estaciones.map(e => (S && S.hechas && S.hechas[e.id]) ? `<span title="${escaparHTML(e.titulo)}">✅</span>` : (S && S.saltadas && S.saltadas[e.id]) ? `<span title="${escaparHTML(e.titulo)}: la saltó">⏭️</span>` : `<span title="${escaparHTML(e.titulo)}">⬜</span>`).join('');
  const respuestas = S => `${sal.preguntas.map(([k, q], i) => `<p><b>${i + 1}. ${escaparHTML(q)}</b><br>${escaparHTML((S.salida || {})[k] || '—')}</p>`).join('')}`;
  const bitacora = S => (R.bitacora ? R.bitacora.campos : []).map(([k, t]) => `<p><b>${escaparHTML(t)}:</b> ${escaparHTML((S.bitacora || {})[k] || '—')}</p>`).join('');
  const nBit = filas.filter(x => x.bit).length;
  wrap.innerHTML = `<h4 class="td-h4">Calificar: ${escaparHTML(nombreCatalogo(a))} ${marcaModo(a)}</h4>
    ${enCatalogo ? '' : '<p class="aviso-td">⚠️ Esta tarea todavía no está en el catálogo: las calificaciones se guardan, pero no cuentan en el promedio hasta que la agregues.</p>'}
    <p class="field-hint">Sugerida sobre 10: <b>6</b> por las ${R.estaciones.length} estaciones terminadas, <b>1</b> por las tarjetas acertadas al primer intento y <b>3</b> por el boleto de salida (una por respuesta de ${MIN_SALIDA} palabras o más). «Mi inercia mental» y «Saberes de la vida» se califican además como sus propias tareas.</p>
    <div class="quiz-actions" style="display:flex; gap:8px; flex-wrap:wrap; margin-bottom:10px;"><button type="button" class="btn btn-ghost-dark btn-small" id="td-usar">Usar sugeridas en las vacías</button>${R.bitacora ? `<button type="button" class="btn btn-small btn-primary" id="rt-part">🎤 Dar participación a quienes completaron la bitácora (${nBit})</button>` : ''}<button type="button" class="btn btn-ghost-dark btn-small" id="td-cerrar">Cerrar</button></div>
    <p class="save-msg" id="rt-part-msg" hidden></p>
    <div class="taller-tabla-wrap"><table class="taller-tabla td-tabla"><thead><tr><th>Alumno</th><th>Estaciones</th><th>Salida</th>${R.bitacora ? '<th>Bitácora</th>' : ''}<th>Sugerida</th><th>Calificación</th><th title="Falta justificada: la tarea no le cuenta en el promedio">Exento</th></tr></thead><tbody>
    ${filas.map(x => `<tr data-id="${x.al.id}"><td><b>${escaparHTML(x.al.nombre)}</b>${x.S && x.S.entregado ? `<br><small class="td-ok">✓ Entregó ${escaparHTML(f(x.S.entregado.t))}</small>` : x.S ? '<br><small class="td-no">Sin entregar</small>' : ''}</td>
      <td><span class="rt-adm-pasos">${pasos(x.S)}</span><br><small>${escaparHTML(x.sug.detalle)}</small></td>
      <td>${x.S ? `<details><summary>${x.sug.resp}/${x.sug.preguntas}</summary><div class="rt-adm-resp">${respuestas(x.S)}</div></details>` : '—'}</td>
      ${!R.bitacora ? '' : `<td>${x.S && x.bitN ? `<details><summary>${x.bit ? '✅ Completa' : `${x.bitN}/${R.bitacora.campos.length}`}${x.part ? ' · 🎤' : ''}</summary><div class="rt-adm-resp">${bitacora(x.S)}</div></details>` : x.part ? '🎤' : '—'}</td>`}
      <td><b class="td-sug">${x.sug.nota}</b></td>
      <td><input type="number" min="0" max="10" step="0.1" class="calif-input td-in" value="${x.cal}" placeholder="0-10" data-sug="${x.sug.nota}" ${x.exento ? 'disabled' : ''}></td>
      <td><input type="checkbox" class="td-ex" ${x.exento ? 'checked' : ''} aria-label="Exento"></td></tr>`).join('')}</tbody></table></div>
    <button type="button" class="btn btn-primary btn-block" id="td-guardar">Guardar calificaciones</button><p class="save-msg" id="td-msg" hidden></p>`;
  document.getElementById('td-cerrar').addEventListener('click', () => { wrap.hidden = true; });
  document.getElementById('td-usar').addEventListener('click', () => wrap.querySelectorAll('.td-in:not(:disabled)').forEach(i => { if (i.value === '') i.value = i.dataset.sug; }));
  wrap.querySelectorAll('.td-ex').forEach(c => c.addEventListener('change', () => { const i = c.closest('tr').querySelector('.td-in'); i.disabled = c.checked; if (c.checked) i.value = ''; }));
  if (R.bitacora) document.getElementById('rt-part').addEventListener('click', async e => {
    const b = e.currentTarget, msg = document.getElementById('rt-part-msg'), quienes = filas.filter(x => x.bit && !x.part);
    if (!nBit) { msg.textContent = 'Todavía nadie completa la bitácora.'; msg.hidden = false; return; }
    if (!quienes.length) { msg.textContent = '✓ Todos los que completaron la bitácora ya tienen su participación.'; msg.hidden = false; return; }
    if (!confirm(`Se registrará la participación «${P.nombre}» (Parcial 2) a ${quienes.length} alumno${quienes.length === 1 ? '' : 's'}:\n\n${quienes.map(x => '· ' + x.al.nombre).join('\n')}\n\nLa puedes revisar o quitar después en la pestaña Participación.`)) return;
    b.disabled = true;
    try {
      await setDoc(doc(db, 'grupos', g, 'participaciones_catalogo', P.id), { nombre: P.nombre, fecha: P.fecha, parcial: parcialDe(a.fecha), digital: a.id, creado: serverTimestamp() }, { merge: true });
      await Promise.all(quienes.map(x => setDoc(doc(db, 'grupos', g, 'alumnos', x.al.id, 'participaciones', P.id), { parcial: parcialDe(a.fecha), nombre: P.nombre, fecha: P.fecha, calificacion: 10, actualizado: serverTimestamp() })));
      quienes.forEach(x => { x.part = true; });
      msg.textContent = `✓ Participación registrada a ${quienes.length} alumno${quienes.length === 1 ? '' : 's'}.`; msg.hidden = false;
    } catch (er) { msg.textContent = 'No se pudo registrar: ' + (er.message || er); msg.hidden = false; }
    finally { b.disabled = false; }
  });
  document.getElementById('td-guardar').addEventListener('click', async () => {
    const msg = document.getElementById('td-msg'), escr = [];
    wrap.querySelectorAll('tr[data-id]').forEach(tr => {
      const i = tr.querySelector('.td-in'), ex = tr.querySelector('.td-ex'), ref = doc(db, 'grupos', g, 'alumnos', tr.dataset.id, 'tareas', catalogoId(a.id));
      if (ex.checked) escr.push(setDoc(ref, { parcial: parcialDe(a.fecha), nombre: nombreCatalogo(a), fecha: a.fecha, exento: true, actualizado: serverTimestamp() }));
      else if (i.value === '') escr.push(deleteDoc(ref).catch(() => {}));
      else escr.push(setDoc(ref, { parcial: parcialDe(a.fecha), nombre: nombreCatalogo(a), fecha: a.fecha, calificacion: Math.max(0, Math.min(10, parseFloat(i.value))), actualizado: serverTimestamp() }));
    });
    try { await Promise.all(escr); msg.textContent = '✓ Calificaciones guardadas. Ya se ven en Mi progreso.'; msg.hidden = false; refrescarMarcas(); }
    catch (e) { msg.textContent = 'No se pudo guardar: ' + (e.message || e); msg.hidden = false; }
  });
}

// Reúne el trabajo de cada alumno (o de su equipo) en un cuadro: sugerida, entrega, resumen, calificación
// y el Word. Lo usan «Calificar» y el «Concentrado de trabajos».
async function reunirTareaDig(a) {
  const g = grupoActivo, A = CUADROS[a.id];
  let equipos = [];
  try { const [gs, sn] = await Promise.all([getDoc(doc(db, 'grupos', g)), getDocs(collection(db, 'grupos', g, 'equipos'))]); equipos = equiposDe(sn.docs.map(d => ({ id: d.id, ...d.data() })), formacionDeTarea(gs.exists() ? gs.data() : {}, a.id)); } catch { /* */ }
  const cacheEq = {};
  const docEquipo = async eq => { if (!(eq.id in cacheEq)) { try { const s = await getDoc(doc(db, 'grupos', g, 'equipos', eq.id, 'atlas', A.id)); cacheEq[eq.id] = s.exists() ? s.data() : null; } catch { cacheEq[eq.id] = null; } } return cacheEq[eq.id]; };
  const filas = await Promise.all(alumnosCache.map(async al => {
    const eq = equipos.find(e => (e.integrantes || []).includes(al.id)) || null;
    let sug = { nota: 0, detalle: 'Sin trabajo' }, entregado = null, resumen = '', cal = '', exento = false, word = null;
    try { const c = await getDoc(doc(db, 'grupos', g, 'alumnos', al.id, 'tareas', catalogoId(a.id))); if (c.exists()) { cal = c.data().calificacion ?? ''; exento = !!c.data().exento; } } catch { /* */ }
    try {
      let datos = eq ? await docEquipo(eq) : null;
      if (!datos) { const s = await getDoc(doc(db, 'grupos', g, 'alumnos', al.id, 'atlas', A.ind)); datos = s.exists() ? s.data() : null; }
      if (datos) { word = datos; sug = sugerirCuadro(A, datos.celdas); entregado = datos.entregado || null; resumen = A.filas.map(([f, t]) => `${t}: ${A.columnas.map(([c]) => ((datos.celdas || {})[`${f}_${c}`] || '').trim().split(/\s+/).filter(Boolean).length >= MIN_PALABRAS_CELDA ? '●' : '○').join('')}`).join(' · '); }
    } catch { /* */ }
    // Cero automático: en equipo, quien no escribió nada lleva 0; los que aportaron, la sugerencia del equipo.
    let ap = null;
    if (eq) { const d = await docEquipo(eq); if (d) { ap = aporteDe(d, al); if (!ap.si) sug = { nota: 0, detalle: '✋ No aportó: no escribió nada en el trabajo del equipo · ' + sug.detalle }; } }
    // Faltó a la clase en equipo y la hizo individual (con prórroga): cuenta su trabajo individual.
    if (eq && ap && !ap.si) {
      try { const s = await getDoc(doc(db, 'grupos', g, 'alumnos', al.id, 'atlas', A.ind)); const d = s.exists() ? s.data() : null;
        if (d && Object.values(d.celdas || {}).some(v => String(v || '').trim())) {
          word = d; entregado = d.entregado || null; const sg = sugerirCuadro(A, d.celdas); sug = { ...sg, detalle: '👤 La hizo individual (no estuvo en el trabajo del equipo) · ' + sg.detalle };
          resumen = A.filas.map(([f, t]) => `${t}: ${A.columnas.map(([c]) => ((d.celdas || {})[`${f}_${c}`] || '').trim().split(/\s+/).filter(Boolean).length >= MIN_PALABRAS_CELDA ? '●' : '○').join('')}`).join(' · ');
          return { al, eq: null, sug, entregado, resumen, cal, ap: null, exento, word, indiv: true };
        } } catch { /* */ }
    }
    return { al, eq, sug, entregado, resumen, cal, ap, exento, word };
  }));
  const wordDe = async x => { const V = varianteDe(A, x.eq, x.eq ? undefined : x.al.id), R = respuestasDe(A, V); const { D, archivo } = await docCuadro({ A, V, R, S: x.word, eq: x.eq, nombre: x.al.nombre, conClave: false }); return { blob: D.blob(), archivo: archivo + '.docx' }; };
  return { filas, wordDe };
}

async function calificarTareaDig(a, enCatalogo) {
  if (a.tipo === 'ruta') return calificarRuta(a, enCatalogo);
  const wrap = document.getElementById('td-calificar'); wrap.hidden = false;
  wrap.innerHTML = '<p class="empty-inline">Reuniendo el trabajo de cada alumno…</p>';
  wrap.scrollIntoView({ behavior: 'smooth', block: 'start' });
  const g = grupoActivo, A = CUADROS[a.id];
  const { filas, wordDe } = await reunirTareaDig(a);
  const f = t => t && t.toDate ? t.toDate().toLocaleString('es-MX', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : typeof t === 'number' ? new Date(t).toLocaleString('es-MX', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
  const inv = A.filas.filter(x => x[3]).length;
  wrap.innerHTML = `<h4 class="td-h4">Calificar: ${escaparHTML(nombreCatalogo(a))} ${marcaModo(a)}</h4>
    ${enCatalogo ? '' : '<p class="aviso-td">⚠️ Esta tarea todavía no está en el catálogo: las calificaciones se guardan, pero no cuentan en el promedio hasta que la agregues.</p>'}
    <p class="field-hint">La calificación sugerida sale de qué tan completo está el cuadro: ${inv ? `8 puntos por las ${A.filas.length * A.columnas.length} celdas llenas (cuenta la que tiene ${MIN_PALABRAS_CELDA} palabras o más) y 2 por ${inv === 1 ? 'la fuente de la fila' : 'las fuentes de las filas'} de investigación` : 'celdas llenas'}. En equipo, quien <b>no escribió nada</b> sale con sugerida <b>0</b> (✋ No aportó); los que sí aportaron llevan la del equipo. Puedes corregirla a mano si alguien trabajó desde el celular de un compañero.</p>
    <div class="quiz-actions" style="display:flex; gap:8px; flex-wrap:wrap; margin-bottom:10px;"><button type="button" class="btn btn-ghost-dark btn-small" id="td-usar">Usar sugeridas en las vacías</button><button type="button" class="btn btn-ghost-dark btn-small" id="td-zip">⬇ Word de todos (.zip)</button><button type="button" class="btn btn-ghost-dark btn-small" id="td-cerrar">Cerrar</button><span class="field-hint" id="td-zip-msg"></span></div>
    <div class="taller-tabla-wrap"><table class="taller-tabla td-tabla"><thead><tr><th>Alumno</th><th>Trabajo</th><th>Entrega</th><th>Sugerida</th><th>Calificación</th><th title="Falta justificada: la tarea no le cuenta en el promedio">Exento</th><th>Word</th></tr></thead><tbody>
    ${filas.map(x => `<tr data-id="${x.al.id}"><td><b>${escaparHTML(x.al.nombre)}</b>${x.eq ? `<br><small>👥 ${escaparHTML(x.eq.nombre)}</small>` : ''}</td>
      <td><small>${escaparHTML(x.sug.detalle)}</small>${x.resumen ? `<details><summary>Ver</summary><small>${escaparHTML(x.resumen)}</small></details>` : ''}</td>
      <td>${x.entregado ? `<span class="td-ok">✓ ${escaparHTML(f(x.entregado.t))}</span>` : '<span class="td-no">No entregada</span>'}</td>
      <td><b class="td-sug">${x.sug.nota}</b>${x.ap && !x.ap.si ? `<br><small class="td-noap" title="No escribió nada en el trabajo del equipo">✋ No aportó${x.cal !== '' && Number(x.cal) > 0 ? ' · ⚠️ revisa: ya tiene calificación' : ''}</small>` : x.ap && x.ap.n ? `<br><small class="td-siap">✍️ ${x.ap.n} celda${x.ap.n === 1 ? '' : 's'}</small>` : ''}</td>
      <td><input type="number" min="0" max="10" step="0.1" class="calif-input td-in" value="${x.cal}" placeholder="0-10" data-sug="${x.sug.nota}" ${x.exento ? 'disabled' : ''}></td>
      <td><input type="checkbox" class="td-ex" ${x.exento ? 'checked' : ''} aria-label="Exento"></td>
      <td>${x.word ? `<button type="button" class="btn btn-small td-word" data-w="${x.al.id}" title="Descargar su trabajo en Word">⬇</button>` : '<small>—</small>'}</td></tr>`).join('')}</tbody></table></div>
    <button type="button" class="btn btn-primary btn-block" id="td-guardar">Guardar calificaciones</button><p class="save-msg" id="td-msg" hidden></p>`;
  document.getElementById('td-cerrar').addEventListener('click', () => { wrap.hidden = true; });
  // Word de cada alumno o equipo (el mismo que descarga el alumno) y todos en .zip (uno por equipo)
  wrap.querySelectorAll('.td-word').forEach(b => b.addEventListener('click', async () => {
    const x = filas.find(y => y.al.id === b.dataset.w); b.disabled = true;
    try { const r = await wordDe(x); bajar(r.blob, r.archivo); } catch (e) { alert('No se pudo generar el Word: ' + (e.message || e)); } finally { b.disabled = false; }
  }));
  document.getElementById('td-zip').addEventListener('click', async e => {
    const b = e.currentTarget, msg = document.getElementById('td-zip-msg'), vistos = new Set();
    const con = filas.filter(x => x.word && !(x.eq && vistos.has(x.eq.id)) && (x.eq ? vistos.add(x.eq.id) : true));
    if (!con.length) { msg.textContent = 'Todavía nadie tiene trabajo en esta tarea.'; return; }
    b.disabled = true; msg.textContent = `Armando ${con.length} documentos…`;
    try { const docs = []; for (const x of con) docs.push(await wordDe(x)); await bajarZip(docs, `${slugArchivo(nombreCatalogo(a))}_${slugArchivo(grupoActivo)}.zip`); msg.textContent = `✓ ${docs.length} documentos en el .zip`; }
    catch (er) { msg.textContent = 'No se pudo armar el .zip: ' + (er.message || er); } finally { b.disabled = false; }
  });
  document.getElementById('td-usar').addEventListener('click', () => wrap.querySelectorAll('.td-in:not(:disabled)').forEach(i => { if (i.value === '') i.value = i.dataset.sug; }));
  wrap.querySelectorAll('.td-ex').forEach(c => c.addEventListener('change', () => { const i = c.closest('tr').querySelector('.td-in'); i.disabled = c.checked; if (c.checked) i.value = ''; }));
  document.getElementById('td-guardar').addEventListener('click', async () => {
    const msg = document.getElementById('td-msg'), escr = [];
    wrap.querySelectorAll('tr[data-id]').forEach(tr => {
      const i = tr.querySelector('.td-in'), ex = tr.querySelector('.td-ex'), ref = doc(db, 'grupos', g, 'alumnos', tr.dataset.id, 'tareas', catalogoId(a.id));
      if (ex.checked) escr.push(setDoc(ref, { parcial: parcialDe(a.fecha), nombre: nombreCatalogo(a), fecha: a.fecha, exento: true, actualizado: serverTimestamp() }));
      else if (i.value === '') escr.push(deleteDoc(ref).catch(() => {}));
      else escr.push(setDoc(ref, { parcial: parcialDe(a.fecha), nombre: nombreCatalogo(a), fecha: a.fecha, calificacion: Math.max(0, Math.min(10, parseFloat(i.value))), actualizado: serverTimestamp() }));
    });
    try { await Promise.all(escr); msg.textContent = '✓ Calificaciones guardadas. Ya se ven en Mi progreso.'; msg.hidden = false; refrescarMarcas(); }
    catch (e) { msg.textContent = 'No se pudo guardar: ' + (e.message || e); msg.hidden = false; }
  });
}

// ---- Monitor en vivo de los cuadros: equipos y alumnos solos, celdas llenas al instante, detalle y clave
const MON = { act: null, subs: [], eqSubs: [], datos: {}, todos: [], equipos: [], g: {}, grupo: null, reloj: null, abierto: null, clave: false };
const MON_ACTS = () => Object.values(TAREAS_DIG).filter(a => a.tipo === 'cuadro');
const ordenEqMon = (x, y) => (x.numero || 999) - (y.numero || 999) || (x.nombre || '').localeCompare(y.nombre || '', 'es');
// ---- Monitor: actividades agrupadas en «En equipo» e «Individuales», cada grupo con su desplegable (4 de diciembre).
// Los botones originales siguen ahí (ocultos) y hacen todo el trabajo; el desplegable solo los «toca».
function agruparMonitor(esIndividual, extrasIndividuales = []) {
  const ca = document.getElementById('mon-act'); if (!ca || ca._agrupado) return; ca._agrupado = true;
  const chips = [...ca.querySelectorAll('[data-a]')]; if (!chips.length) return;
  const grupos = [
    { id: 'eq', ico: '👥', nom: 'En equipo', items: chips.filter(b => !esIndividual(b)).map(b => ({ b, t: b.textContent.trim() })) },
    { id: 'ind', ico: '✍️', nom: 'Individuales', items: [...chips.filter(b => esIndividual(b)).map(b => ({ b, t: b.textContent.trim() })), ...extrasIndividuales.map(id => document.getElementById(id)).filter(Boolean).map(b => ({ b, t: b.textContent.trim() }))] },
  ].filter(g => g.items.length);
  grupos.forEach(g => g.items.forEach(it => it.b.classList.add('mon-oculto')));
  const ancla = chips[0];
  grupos.forEach(g => {
    const w = document.createElement('div'); w.className = 'mon-grupo';
    w.innerHTML = `<button type="button" class="chip-mon" data-grupo="${g.id}" aria-pressed="false">${g.ico} ${g.nom}</button>
      <select class="mon-grupo-sel" aria-label="${g.nom}">${g.items.map((it, k) => `<option value="${k}">${escaparHTML(it.t)}</option>`).join('')}</select>`;
    ancla.parentNode.insertBefore(w, ancla);
    const sel = w.querySelector('select'), bt = w.querySelector('button');
    sel.addEventListener('change', () => g.items[+sel.value].b.click());
    bt.addEventListener('click', () => g.items[+sel.value].b.click());
    g.w = w; g.sel = sel; g.bt = bt;
  });
  const sync = () => grupos.forEach(g => {
    const k = g.items.findIndex(it => it.b.getAttribute('aria-pressed') === 'true');
    if (g.bt.getAttribute('aria-pressed') !== String(k >= 0)) g.bt.setAttribute('aria-pressed', String(k >= 0));
    if (g.w.classList.contains('activo') !== (k >= 0)) g.w.classList.toggle('activo', k >= 0);
    if (k >= 0 && document.activeElement !== g.sel) g.sel.value = String(k);
  });
  new MutationObserver(ms => { if (ms.some(m => !m.target.dataset.grupo)) sync(); }).observe(ca, { subtree: true, attributes: true, attributeFilter: ['aria-pressed'] });
  sync();
}
function iniciarMonitor() {
  const grid = document.getElementById('mon-grid'); if (!grid) return;
  if (!grupoActivo) { grid.innerHTML = '<p class="empty-inline">Elige un grupo primero.</p>'; return; }
  const acts = MON_ACTS(); MON.act = MON.act || acts[0].id;
  const ca = document.getElementById('mon-act');
  if (!ca._listo) {
    ca._listo = true;
    ca.innerHTML = '<span>Actividad:</span>' + acts.map(a => `<button type="button" class="chip-mon" data-a="${a.id}" aria-pressed="${a.id === MON.act}">${a.icono} ${escaparHTML(a.nombre)}</button>`).join('')
      + '<button type="button" class="chip-mon mon-clave" id="mon-clave" aria-pressed="false">🔑 Liberar clave</button><button type="button" class="chip-mon" id="mon-qr">🔳 Códigos QR</button><button type="button" class="chip-mon" id="mon-zip" title="Un Word por equipo o alumno, con la portada oficial">⬇ Word de todos (.zip)</button><button type="button" class="chip-mon" id="mon-full" aria-pressed="false">⛶ Pantalla completa</button>';
    ca.querySelectorAll('[data-a]').forEach(b => b.addEventListener('click', () => { MON.act = b.dataset.a; ca.querySelectorAll('[data-a]').forEach(x => x.setAttribute('aria-pressed', String(x === b))); Object.keys(MON.datos).forEach(k => delete MON.datos[k]); pintarClaveMon(); suscribirMon(); pintarMonitor(); }));
    document.getElementById('mon-clave').addEventListener('click', async () => { const k = CUADROS[MON.act].clave; await setDoc(doc(db, 'grupos', grupoActivo), { claves: { [k]: !MON.clave } }, { merge: true }); });
    document.getElementById('mon-qr').addEventListener('click', () => abrirProyeccion(formacionDeTarea(MON.g, MON.act), false));
    document.getElementById('mon-full').addEventListener('click', e => { const on = document.body.classList.toggle('mon-completo'); e.currentTarget.setAttribute('aria-pressed', String(on)); e.currentTarget.textContent = on ? '✕ Salir de pantalla completa' : '⛶ Pantalla completa'; });
    document.getElementById('mon-zip').addEventListener('click', async e => {
      const b = e.currentTarget, ts = tarjetasMon().filter(t => MON.datos[t.clave]);
      if (!ts.length) { alert('Todavía nadie ha escrito en esta actividad.'); return; }
      b.disabled = true; const txt = b.textContent; b.textContent = `Armando ${ts.length} documentos…`;
      try { const docs = []; for (const t of ts) docs.push(await wordMon(t.clave, true)); await bajarZip(docs, `${CUADROS[MON.act].archivo}_${slugArchivo(grupoActivo)}.zip`); }
      catch (er) { alert('No se pudo armar el .zip: ' + (er.message || er)); } finally { b.disabled = false; b.textContent = txt; }
    });
    document.getElementById('mon-det-cerrar').addEventListener('click', cerrarDetalle);
    agruparMonitor(b => !!(TAREAS_DIG[b.dataset.a] && TAREAS_DIG[b.dataset.a].individual));
    document.getElementById('mon-detalle').addEventListener('click', e => { if (e.target.id === 'mon-detalle') cerrarDetalle(); });
  }
  detenerMonitor();
  MON.grupo = grupoActivo; MON.datos = {}; MON.todos = []; MON.equipos = []; MON.g = {};
  MON.subs.push(onSnapshot(doc(db, 'grupos', grupoActivo), sn => { MON.g = sn.exists() ? sn.data() : {}; pintarClaveMon(); { const sel = document.getElementById('cielo-mision'); if (sel && document.activeElement !== sel) sel.value = MON.g.cieloMision || 'auto'; } const antes = MON.equipos.map(e => e.id).join(); filtrarMon(); if (antes !== MON.equipos.map(e => e.id).join()) { suscribirMon(); pintarMonitor(); } }, () => {}));
  MON.subs.push(onSnapshot(collection(db, 'grupos', grupoActivo, 'equipos'), sn => { MON.todos = sn.docs.map(d => ({ id: d.id, ...d.data() })); suscribirMon(); pintarMonitor(); }, () => {}));
  MON.reloj = setInterval(() => document.querySelectorAll('.mon-card').forEach(c => pintarTiempoMon(c, (MON.datos[c.dataset.clave] || {}).actualizado)), 10000);
  pintarMonitor();
  const bj = document.getElementById('mon-juegos'); if (bj && !bj.dataset.ok) { bj.dataset.ok = '1'; bj.addEventListener('click', jvEntrar); }
  if (JV.on) jvSuscribir();
}
function pintarClaveMon() { const b = document.getElementById('mon-clave'); if (!b || !MON.act) return; b.hidden = !!CUADROS[MON.act].sinClave; MON.clave = !!((MON.g.claves || {})[CUADROS[MON.act].clave]); b.setAttribute('aria-pressed', String(MON.clave)); b.textContent = MON.clave ? '🔒 Ocultar clave a los alumnos' : '🔑 Liberar clave'; }
function filtrarMon() { MON.equipos = TAREAS_DIG[MON.act] && TAREAS_DIG[MON.act].individual ? [] : equiposDe(MON.todos, formacionDeTarea(MON.g, MON.act)).sort(ordenEqMon); }
function suscribirMon() {
  MON.eqSubs.forEach(u => u()); MON.eqSubs = []; filtrarMon();
  const A = CUADROS[MON.act];
  MON.equipos.forEach(eq => MON.eqSubs.push(onSnapshot(doc(db, 'grupos', MON.grupo, 'equipos', eq.id, 'atlas', A.id), sn => { MON.datos['e:' + eq.id] = sn.exists() ? sn.data() : null; actualizarMon('e:' + eq.id); }, () => {})));
  alumnosCache.forEach(al => MON.eqSubs.push(onSnapshot(doc(db, 'grupos', MON.grupo, 'alumnos', al.id, 'atlas', A.ind), sn => { MON.datos['i:' + al.id] = sn.exists() ? { ...sn.data(), ultimoNombre: sn.data().ultimoNombre || al.nombre } : null; actualizarMon('i:' + al.id); }, () => {})));
}
function detenerMonitor() {
  jvDetener();
  document.body.classList.remove('mon-completo');
  MON.subs.forEach(u => u()); MON.subs = []; MON.eqSubs.forEach(u => u()); MON.eqSubs = [];
  clearInterval(MON.reloj); MON.reloj = null;
}
function tarjetasMon() {
  const A = CUADROS[MON.act], vDe = eq => { const v = varianteDe(A, eq); return v ? `${v.ico} ${v.afirmacion} · ` : ''; };
  const out = MON.equipos.map(eq => ({ clave: 'e:' + eq.id, titulo: eq.nombre, sub: vDe(eq) + ((eq.nombres || []).join(', ') || 'sin integrantes'), tipo: 'equipo' }));
  alumnosCache.forEach(a => { if (MON.datos['i:' + a.id]) { const v = varianteDe(A, null, a.id); out.push({ clave: 'i:' + a.id, titulo: a.nombre, sub: (v ? `${v.ico} ${v.afirmacion} · ` : '') + 'trabajo individual', tipo: 'alumno' }); } });
  return out;
}
function haceMon(ts) { const t = ts && ts.toMillis ? ts.toMillis() : typeof ts === 'number' ? ts : 0; if (!t) return { txt: 'sin actividad', cls: 'gris' }; const s = Math.max(0, (Date.now() - t) / 1000); return { txt: s < 60 ? `hace ${Math.round(s)} s` : s < 3600 ? `hace ${Math.round(s / 60)} min` : new Date(t).toLocaleString('es-MX', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }), cls: s < 120 ? 'verde' : s < 300 ? 'amarillo' : 'gris' }; }
function pintarTiempoMon(card, ts) { const h = haceMon(ts), p = card.querySelector('[data-punto]'); if (p) { p.className = 'mon-punto ' + h.cls; p.textContent = h.txt; } }
function pintarMonitor() {
  const grid = document.getElementById('mon-grid'); if (!grid || !MON.act) return;
  const ts = tarjetasMon(), A = CUADROS[MON.act];
  document.getElementById('mon-resumen').innerHTML = `${escaparHTML(TAREAS_DIG[MON.act].nombre)} · ${ts.length} en total · 👥 ${escaparHTML((formaciones(MON.g)[formacionDeTarea(MON.g, MON.act)] || {}).nombre || '')}`;
  grid.innerHTML = ts.length ? ts.map(t => `<button type="button" class="mon-card" data-clave="${t.clave}"><div class="mon-card-cab"><span class="mon-tipo">${t.tipo === 'equipo' ? '👥' : '👤'}</span><div><b>${escaparHTML(t.titulo)}</b><small>${escaparHTML(t.sub)}</small></div><span class="mon-punto" data-punto></span></div>
      <div class="mon-mapa" data-mapa></div><div class="mon-barra"><i data-barra></i></div><p class="mon-num" data-num></p><p class="mon-ult" data-ult></p></button>`).join('')
    : '<p class="empty-inline">Todavía no hay equipos para esta actividad ni alumnos trabajándola solos. Forma los equipos en Tareas → Tareas digitales → 👥, o desde 🔳 Códigos QR si ya existen.</p>';
  grid.querySelectorAll('.mon-card').forEach(b => { actualizarMon(b.dataset.clave, true); b.addEventListener('click', () => abrirDetalle(b.dataset.clave)); });
  const sin = alumnosCache.filter(a => !MON.datos['i:' + a.id] && !MON.equipos.some(e => (e.integrantes || []).includes(a.id)));
  document.getElementById('mon-sin').textContent = sin.length ? `Sin equipo y sin empezar: ${sin.map(a => a.nombre).join(', ')}.` : '';
  void A;
}
function actualizarMon(clave, nuevo) {
  const card = document.querySelector(`.mon-card[data-clave="${clave}"]`);
  if (!card) { if (clave.startsWith('i:') && MON.datos[clave]) pintarMonitor(); return; }
  const A = CUADROS[MON.act], d = MON.datos[clave] || {}, cel = d.celdas || {};
  const ok = k => ((cel[k] || '').trim().match(/\S+/g) || []).length >= MIN_PALABRAS_CELDA;
  const total = A.filas.length * A.columnas.length, llenas = A.filas.flatMap(([f]) => A.columnas.map(([c]) => ok(`${f}_${c}`))).filter(Boolean).length;
  card.querySelector('[data-mapa]').innerHTML = `<div class="cu-mini" style="grid-template-columns:repeat(${A.columnas.length},1fr)">${A.filas.map(([f]) => A.columnas.map(([c, , col]) => `<i style="${ok(`${f}_${c}`) ? `background:${col}` : (cel[`${f}_${c}`] || '').trim() ? `background:${col};opacity:.35` : ''}"></i>`).join('')).join('')}</div>`;
  card.querySelector('[data-barra]').style.width = Math.round(100 * llenas / total) + '%';
  card.querySelector('[data-num]').innerHTML = `<b>${llenas}/${total}</b> celdas · sugerida <b>${sugerirCuadro(A, cel).nota}</b>${d.entregado ? ' · ✅ entregada' : ''}`;
  card.querySelector('[data-ult]').innerHTML = d.ultimoCambio ? `✍️ <b>${escaparHTML(d.ultimoNombre || '')}</b> ${escaparHTML(d.ultimoCambio)}` : '<i>todavía no empiezan</i>';
  pintarTiempoMon(card, d.actualizado || null);
  if (!nuevo) { card.classList.remove('mon-latido'); void card.offsetWidth; card.classList.add('mon-latido'); }
  if (MON.abierto === clave) pintarDetalle();
}
// Word de un equipo o alumno, idéntico al que descarga él (con la clave solo si ya está liberada).
async function wordMon(clave, soloBlob = false) {
  const A = CUADROS[MON.act], d = MON.datos[clave] || {}, id = clave.slice(2);
  const eq = clave.startsWith('e:') ? MON.equipos.find(x => x.id === id) || null : null, al = eq ? null : alumnosCache.find(x => x.id === id) || { nombre: d.ultimoNombre || '' };
  const V = varianteDe(A, eq, eq ? undefined : id), R = respuestasDe(A, V);
  const { D, archivo } = await docCuadro({ A, V, R, S: d, eq, nombre: al ? al.nombre : '', conClave: MON.clave });
  if (soloBlob) return { blob: D.blob(), archivo: archivo + '.docx' };
  D.descargar(archivo);
}
function abrirDetalle(clave) { MON.abierto = clave; document.getElementById('mon-detalle').hidden = false; document.body.classList.add('con-qr'); pintarDetalle(); }
function cerrarDetalle() { MON.abierto = null; document.getElementById('mon-detalle').hidden = true; document.body.classList.remove('con-qr'); }
function pintarDetalle() {
  const clave = MON.abierto; if (!clave) return;
  const A = CUADROS[MON.act], t = tarjetasMon().find(x => x.clave === clave) || { titulo: '', sub: '' }, d = MON.datos[clave] || {}, cel = d.celdas || {}, por = d.por || {};
  const e = x => escaparHTML(x || '').replace(/\n/g, '<br>');
  document.getElementById('mon-det-titulo').textContent = t.titulo;
  document.getElementById('mon-det-sub').textContent = `${t.sub} · ${TAREAS_DIG[MON.act].nombre} · ${haceMon(d.actualizado).txt}`;
  document.getElementById('mon-det-cuerpo').innerHTML = `<p class="mon-det-acc"><button type="button" class="btn btn-small" id="mon-det-word">⬇ Descargar su Word</button></p><div class="taller-tabla-wrap"><table class="cu-det"><thead><tr><th></th>${A.columnas.map(([, n, col]) => `<th style="color:${col}">${n}</th>`).join('')}</tr></thead><tbody>${A.filas.map(([f, n, , inv]) => `<tr><th>${inv ? '🔎 ' : ''}${n}${inv ? `<br><small class="mon-autor">📚 ${(cel[f + '_fuente'] || '').trim() ? escaparHTML(cel[f + '_fuente']) : '<i>sin fuente</i>'}</small>` : ''}</th>${A.columnas.map(([c]) => { const k = `${f}_${c}`; return `<td>${(cel[k] || '').trim() ? e(cel[k]) : '<span class="mon-vacio">—</span>'}${por[k] ? `<br><small class="mon-autor">✍️ ${escaparHTML(por[k])}</small>` : ''}</td>`; }).join('')}</tr>`).join('')}</tbody></table></div>`;
  document.getElementById('mon-det-word').addEventListener('click', () => wordMon(clave));
}

// ---- ⚡ Arena en vivo (docente): grupos/{g}/arena/sala y .../sala/jugadores/{alumno}
const AR = { sala: null, jug: [], subs: [], reloj: null, auto: null };
const AR_COL = [['▲', '#C0503F'], ['◆', '#2E6FA8'], ['●', '#D9A441'], ['■', '#3F7A4F']];
const arPts = (r, dur) => r && r.o === 0 ? Math.round(500 + 500 * Math.max(0, 1 - (r.ms || 0) / ((dur || 20) * 1000))) : 0;
const arTot = j => Object.values((j.ronda === (AR.sala || {}).ronda && j.r) || {}).reduce((s, r) => s + arPts(r, (AR.sala || {}).dur), 0);
const arRef = () => doc(db, 'grupos', grupoActivo, 'arena', 'sala');
// ---- 🧪 Probar como alumno: abre Tareas como «Docente (prueba)» en el grupo elegido (ver tareas.js, arrancar()).
function probarComo(destino = '') {
  if (!grupoActivo) { alert('Elige un grupo primero.'); return; }
  window.open(`tareas.html?prueba=${encodeURIComponent(grupoActivo)}#${destino}`, '_blank');
}
on('prueba-abrir', 'click', () => probarComo(''));
on('prueba-borrar', 'click', async () => {
  if (!grupoActivo) { alert('Elige un grupo primero.'); return; }
  if (!confirm('¿Borrar todo lo que hiciste como alumno de prueba en este grupo? (cuadros, estrellas, votos de Arena y Tribunal, coevaluaciones y tu lugar en los equipos)')) return;
  const msg = document.getElementById('prueba-msg'); msg.hidden = false; msg.textContent = 'Borrando…';
  let n = 0;
  try {
    for (const sub of ['atlas', 'tareas', 'actividades', 'investigacion']) {
      const sn = await getDocs(collection(db, 'grupos', grupoActivo, 'alumnos', PRUEBA_ID, sub)).catch(() => null);
      if (sn) for (const d of sn.docs) { await deleteDoc(d.ref); n++; }
    }
    for (const sala of ['sala', 'tribunal']) { const r = doc(db, 'grupos', grupoActivo, 'arena', sala, 'jugadores', PRUEBA_ID); if ((await getDoc(r)).exists()) { await deleteDoc(r); n++; } }
    const eqs = await getDocs(collection(db, 'grupos', grupoActivo, 'equipos'));
    for (const d of eqs.docs) {
      const e = d.data(), i = (e.integrantes || []).indexOf(PRUEBA_ID);
      if (i < 0) continue;
      const integrantes = e.integrantes.filter(x => x !== PRUEBA_ID), nombres = (e.nombres || []).filter(x => x !== PRUEBA_NOMBRE);
      await updateDoc(d.ref, { integrantes, nombres }); n++;
    }
    msg.textContent = n ? `✓ Listo: ${n === 1 ? 'se borró 1 registro' : `se borraron ${n} registros`} de prueba. Si tenías Tareas abierto como alumno de prueba, dale «Salir» para limpiar también ese navegador.` : 'No había nada de prueba en este grupo.';
  } catch (e) { msg.textContent = 'No se pudo borrar todo: ' + (e.message || e); }
});
on('cielo-mision', 'change', async e => {
  if (!grupoActivo) return;
  const m = document.getElementById('cielo-mision-msg'); m.hidden = false;
  try { await setDoc(doc(db, 'grupos', grupoActivo), { cieloMision: e.target.value }, { merge: true }); m.textContent = '✓ Misión guardada: tus alumnos la verán en Tareas → 🔭 Misión de la semana y en su cielo.'; }
  catch (err) { m.textContent = 'No se pudo guardar: ' + (err.message || err); }
});
document.getElementById('cielo-proyectar')?.addEventListener('click', () => {
  if (!grupoActivo) { alert('Elige un grupo primero.'); return; }
  window.open(`laboratorio.html?cielo=${encodeURIComponent(grupoActivo)}#constelacion`, '_blank', 'noopener');
});
function iniciarArena() {
  const cont = document.getElementById('ar-panel'); if (!cont) return;
  if (!grupoActivo) { cont.innerHTML = '<p class="empty-inline">Elige un grupo primero.</p>'; return; }
  getDoc(doc(db, 'grupos', grupoActivo)).then(g => { const sel = document.getElementById('cielo-mision'); if (sel) sel.value = (g.exists() && g.data().cieloMision) || 'auto'; }).catch(() => {});
  detenerArena();
  AR.grupo = grupoActivo;
  AR.subs.push(onSnapshot(arRef(), sn => { AR.sala = sn.exists() ? sn.data() : null; pintarArena(); }, () => {}));
  AR.subs.push(onSnapshot(collection(db, 'grupos', grupoActivo, 'arena', 'sala', 'jugadores'), sn => { AR.jug = sn.docs.map(d => ({ id: d.id, ...d.data() })); pintarArena(true); }, () => {}));
}
function detenerArena() { AR.subs.forEach(u => u()); AR.subs = []; clearInterval(AR.reloj); AR.reloj = null; }
const arJug = () => AR.jug.filter(j => AR.sala && j.ronda === AR.sala.ronda);
async function arEstado(cambios) { await setDoc(arRef(), cambios, { merge: true }); }
async function arPregunta(idx) {
  const P = ARENA[AR.sala.set].preguntas[idx], orden = [0, 1, 2, 3].slice(0, P.o.length).sort(() => Math.random() - .5);
  await arEstado({ estado: 'pregunta', idx, orden, t0: Date.now() });
}
function pintarArena(soloJug) {
  const cont = document.getElementById('ar-panel'); if (!cont) return;
  const S = AR.sala, js = S ? arJug() : [];
  if (soloJug && S && S.estado === 'pregunta') { const n = js.filter(j => (j.r || {})[S.idx]).length, el = document.getElementById('ar-resp'); if (el) el.textContent = `${n} de ${js.length} respondieron`; if (n && n === js.length) arRevelar(); return; }
  if (soloJug && S && S.estado === 'espera') { const el = document.getElementById('ar-unidos'); if (el) el.innerHTML = arUnidosHTML(js); return; }
  clearInterval(AR.reloj); AR.reloj = null;
  const proy = document.getElementById('ar-proy');
  if (!S || !S.estado || S.estado === 'cerrada') {
    cont.innerHTML = `<div class="bloques-activos-card"><h3 class="section-title" style="margin-top:0">⚡ Abrir una Arena</h3>
      <p class="field-hint">Elige las preguntas, abre la sala y proyecta: los alumnos entran desde su celular (Tareas → ⚡ Arena en vivo, o con el QR). Cada pregunta dura el tiempo que elijas; gana más quien responde bien y rápido.</p>
      <label class="field-label" for="ar-set">Preguntas</label><select id="ar-set">${Object.entries(ARENA).sort((x, y) => x[0].localeCompare(y[0])).map(([k, v]) => `<option value="${k}"${k === AR_PRESET ? ' selected' : ''}>${escaparHTML(v.titulo)} (${v.preguntas.length} preguntas)</option>`).join('')}</select>
      <label class="field-label" for="ar-dur">Segundos por pregunta</label><select id="ar-dur"><option>15</option><option selected>20</option><option>30</option></select>
      <button type="button" class="btn btn-primary btn-block" id="ar-abrir" style="margin-top:12px">Abrir la sala y proyectar</button></div>`;
    document.getElementById('ar-abrir').addEventListener('click', async () => {
      const set = document.getElementById('ar-set').value;
      await setDoc(arRef(), { estado: 'espera', set, n: ARENA[set].preguntas.length, dur: Number(document.getElementById('ar-dur').value), idx: 0, ronda: 'r' + Date.now().toString(36), orden: [0, 1, 2, 3] });
      abrirProyArena();
    });
    proy.hidden = true; document.body.classList.remove('con-qr');
    return;
  }
  const P = ARENA[S.set].preguntas[S.idx] || null;
  cont.innerHTML = `<div class="bloques-activos-card"><p><b>⚡ ${escaparHTML(ARENA[S.set].titulo)}</b> · ${js.length} jugador${js.length === 1 ? '' : 'es'} · estado: <b>${{ espera: 'esperando jugadores', pregunta: `pregunta ${S.idx + 1} de ${S.n}`, revela: `respuesta ${S.idx + 1} de ${S.n}`, fin: 'terminada' }[S.estado]}</b></p>
    <div class="eq-acciones"><button type="button" class="btn btn-primary" id="ar-ver">📽️ Proyectar</button><button type="button" class="btn" id="ar-yo">🧪 Jugar como alumno</button><button type="button" class="btn" id="ar-cerrar">Cerrar la Arena</button></div>
    <p class="field-hint">Los alumnos responden en su celular: Tareas → ⚡ Arena en vivo, o con el QR de la proyección. Para probarla tú, «🧪 Jugar como alumno» abre otra pestaña ya dentro de la Arena (fuera de concurso).</p></div>`;
  document.getElementById('ar-ver').addEventListener('click', abrirProyArena);
  document.getElementById('ar-yo').addEventListener('click', () => probarComo('arena'));
  document.getElementById('ar-cerrar').addEventListener('click', async () => { if (confirm('¿Cerrar la Arena? Se borra el marcador de esta ronda en las pantallas.')) { await arEstado({ estado: 'cerrada' }); } });
  // proyección
  const cuerpo = document.getElementById('ar-proy-cuerpo'), url = new URL('tareas.html#arena', location.href).href;
  const ranking = () => js.filter(j => j.id !== PRUEBA_ID).map(j => ({ n: j.nombre, p: arTot(j) })).sort((a, b) => b.p - a.p);
  if (S.estado === 'espera') {
    cuerpo.innerHTML = `<div class="arp-espera"><div><h2>⚡ ${escaparHTML(ARENA[S.set].titulo)}</h2><p>Entra desde tu celular: <b>Aula Virtual → Tareas → ⚡ Arena en vivo</b>, o escanea el código.</p><div id="ar-unidos" class="arp-unidos">${arUnidosHTML(js)}</div>
      <button type="button" class="btn btn-primary arp-boton" id="ar-empezar">▶ Empezar</button></div><div class="arp-qr">${qrSvg(url, { titulo: 'Arena' })}</div></div>`;
    document.getElementById('ar-empezar').addEventListener('click', () => arPregunta(0));
  } else if (S.estado === 'pregunta' && P) {
    const fin = (S.t0 || Date.now()) + S.dur * 1000;
    cuerpo.innerHTML = `<div class="arp-cab"><span>Pregunta ${S.idx + 1} de ${S.n}</span><span class="arp-seg" id="ar-seg">${S.dur}</span><span id="ar-resp">${js.filter(j => (j.r || {})[S.idx]).length} de ${js.length} respondieron</span></div>
      <h2 class="arp-q">${escaparHTML(P.q)}</h2><div class="arp-ops">${S.orden.map((o, k) => `<div class="arp-op" style="--c:${AR_COL[k][1]}"><span>${AR_COL[k][0]}</span>${escaparHTML(P.o[o])}</div>`).join('')}</div>
      <button type="button" class="btn arp-boton" id="ar-ya">Mostrar respuesta</button>`;
    document.getElementById('ar-ya').addEventListener('click', arRevelar);
    AR.reloj = setInterval(() => { const q = Math.ceil((fin - Date.now()) / 1000), el = document.getElementById('ar-seg'); if (el) el.textContent = Math.max(0, q); if (q <= 0) arRevelar(); }, 250);
  } else if (S.estado === 'revela' && P) {
    const cuenta = [0, 0, 0, 0]; js.forEach(j => { const r = (j.r || {})[S.idx]; if (r) cuenta[r.o]++; });
    const max = Math.max(1, ...cuenta), rk = ranking().slice(0, 5);
    cuerpo.innerHTML = `<div class="arp-cab"><span>Pregunta ${S.idx + 1} de ${S.n}</span><span>${cuenta.reduce((a, b) => a + b, 0)} respuestas</span></div>
      <h2 class="arp-q">${escaparHTML(P.q)}</h2>
      <div class="arp-barras">${S.orden.map((o, k) => `<div class="arp-barra ${o === 0 ? 'ok' : ''}" style="--c:${AR_COL[k][1]}"><i style="height:${Math.round(100 * cuenta[o] / max)}%"></i><b>${cuenta[o]}</b><span>${AR_COL[k][0]} ${escaparHTML(P.o[o])}${o === 0 ? ' ✓' : ''}</span></div>`).join('')}</div>
      <p class="arp-x">${escaparHTML(P.x)}</p>
      <div class="arp-pie"><ol class="arp-top">${rk.map((x, k) => `<li><span>${['🥇', '🥈', '🥉', '4.º', '5.º'][k]}</span>${escaparHTML(x.n)}<b>${x.p}</b></li>`).join('')}</ol>
      <button type="button" class="btn btn-primary arp-boton" id="ar-sig">${S.idx + 1 < S.n ? 'Siguiente pregunta →' : '🏁 Ver resultados'}</button></div>`;
    document.getElementById('ar-sig').addEventListener('click', () => S.idx + 1 < S.n ? arPregunta(S.idx + 1) : arEstado({ estado: 'fin' }));
  } else if (S.estado === 'fin') {
    const rk = ranking().slice(0, 5);
    cuerpo.innerHTML = `<div class="arp-fin"><h2>🏁 ¡Terminó la Arena!</h2><p>${escaparHTML(ARENA[S.set].titulo)} · ${js.length} jugadores</p>
      <ol class="arp-podio">${rk.map((x, k) => `<li class="p${k + 1}"><span>${['🥇', '🥈', '🥉', '4.º', '5.º'][k]}</span><b>${escaparHTML(x.n)}</b><em>${x.p} pts</em></li>`).join('')}</ol>
      <button type="button" class="btn arp-boton" id="ar-otra">Nueva Arena</button></div>`;
    document.getElementById('ar-otra').addEventListener('click', () => arEstado({ estado: 'cerrada' }));
  }
}
function arUnidosHTML(js) { return `<p class="arp-n">${js.length} jugador${js.length === 1 ? '' : 'es'} en la sala</p><div class="arp-nombres">${js.map(j => j.id === PRUEBA_ID ? '<span>👁 Docente</span>' : `<span>${escaparHTML((j.nombre || '').split(' ')[0])}</span>`).join('')}</div>`; }
let arRevelando = false;
async function arRevelar() { if (arRevelando || !AR.sala || AR.sala.estado !== 'pregunta') return; arRevelando = true; clearInterval(AR.reloj); try { await arEstado({ estado: 'revela' }); } finally { arRevelando = false; } }
function abrirProyArena() { document.getElementById('ar-proy').hidden = false; document.body.classList.add('con-qr'); pintarArena(); }
on('ar-proy-cerrar', 'click', () => { document.getElementById('ar-proy').hidden = true; document.body.classList.remove('con-qr'); });

// ---- ⚖️ Tribunal de la ciencia: grupos/{g}/arena/tribunal = {estado, ronda, casos[], idx, dur, t0, revelados[]};
// cada alumno en .../tribunal/jugadores/{a}: v.{caso} = {l, v, arg}. Casos y veredictos: data/laboratorio.json.
const TR = { sala: null, jug: [], subs: [], reloj: null, L: null };
const trRef = () => doc(db, 'grupos', grupoActivo, 'arena', 'tribunal');
const mdA = t => escaparHTML(t || '').replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\*(.+?)\*/g, '<em>$1</em>');
const trPal = t => (String(t || '').trim().match(/\S+/g) || []).length;
async function iniciarTribunal() {
  const cont = document.getElementById('tr-panel'); if (!cont) return;
  if (!grupoActivo) { cont.innerHTML = '<p class="empty-inline">Elige un grupo primero.</p>'; return; }
  detenerTribunal();
  if (!TR.L) { try { TR.L = await fetch('data/laboratorio.json').then(r => r.json()); } catch { cont.innerHTML = '<p class="empty-inline">No se pudieron cargar los casos.</p>'; return; } }
  TR.subs.push(onSnapshot(trRef(), sn => { TR.sala = sn.exists() ? sn.data() : null; pintarTribunal(); }, () => {}));
  TR.subs.push(onSnapshot(collection(db, 'grupos', grupoActivo, 'arena', 'tribunal', 'jugadores'), sn => { TR.jug = sn.docs.map(d => ({ id: d.id, ...d.data() })); pintarTribunal(true); }, () => {}));
}
function detenerTribunal() { TR.subs.forEach(u => u()); TR.subs = []; clearInterval(TR.reloj); TR.reloj = null; }
const trJug = () => TR.jug.filter(j => TR.sala && j.ronda === TR.sala.ronda);
const trCaso = id => TR.L.casos.find(c => c.id === id);
const trAutor = id => TR.L.autores.find(a => a.id === id) || { nombre: id, fam: '' };
const trTot = j => Object.entries(j.v || {}).reduce((t, [c, r]) => t + ((TR.sala.revelados || []).includes(c) ? trPuntos(r, trCaso(c)) : 0), 0);
async function trEstado(c) { await setDoc(trRef(), c, { merge: true }); }
function pintarTribunal(soloJug) {
  const cont = document.getElementById('tr-panel'); if (!cont || !TR.L) return;
  const S = TR.sala, js = S ? trJug() : [];
  const caso = S && trCaso((S.casos || [])[S.idx]);
  if (soloJug && S && S.estado === 'caso' && caso) { const el = document.getElementById('tr-votos'); if (el) { el.textContent = `${js.filter(j => (j.v || {})[caso.id]).length} de ${js.length} jueces votaron`; TR_LENTES.forEach(l => { const b = document.querySelector(`[data-banca="${l}"] .trp-n`); if (b) b.textContent = js.filter(j => ((j.v || {})[caso.id] || {}).l === l).length; }); } return; }
  if (soloJug && S && S.estado === 'espera') { const el = document.getElementById('ar-unidos'); if (el) el.innerHTML = arUnidosHTML(js); return; }
  clearInterval(TR.reloj); TR.reloj = null;
  const proy = document.getElementById('tr-proy');
  if (!S || !S.estado || S.estado === 'cerrada') {
    cont.innerHTML = `<div class="bloques-activos-card"><h3 class="section-title" style="margin-top:0">⚖️ Abrir el Tribunal de la ciencia</h3>
      <p class="field-hint">Proyectas un caso; cada alumno, desde su celular (Tareas → ⚖️ Tribunal), recibe la «toga» de un autor —Círculo de Viena, Popper, Kuhn, Lakatos o Feyerabend— y vota si el caso es ciencia <b>según ese autor</b>, con su argumento. La toga cambia en cada caso. Al dictar sentencia se ve cómo votó cada banca, qué habría dicho de verdad cada autor y el mejor argumento. Puntos: 100 por juzgar como su autor y 50 por argumentar con ${TR_MIN_ARG} palabras o más; cada acierto enciende la estrella de ese autor en su cielo.</p>
      <p class="field-label">Casos (en este orden)</p><div class="tr-elige">${TR.L.casos.map(c => `<label><input type="checkbox" value="${c.id}" ${TR_CASOS_SUGERIDOS.includes(c.id) ? 'checked' : ''}> ${escaparHTML(c.titulo)}</label>`).join('')}</div>
      <label class="field-label" for="tr-dur">Tiempo para deliberar</label><select id="tr-dur"><option value="60">1 minuto</option><option value="90" selected>1 minuto y medio</option><option value="120">2 minutos</option><option value="180">3 minutos</option></select>
      <button type="button" class="btn btn-primary btn-block" id="tr-abrir" style="margin-top:12px">Abrir la sala y proyectar</button></div>`;
    document.getElementById('tr-abrir').addEventListener('click', async () => {
      const casos = [...document.querySelectorAll('.tr-elige input:checked')].map(x => x.value);
      if (!casos.length) { alert('Elige al menos un caso.'); return; }
      await setDoc(trRef(), { estado: 'espera', casos, idx: 0, dur: Number(document.getElementById('tr-dur').value), ronda: 't' + Date.now().toString(36), revelados: [] });
      abrirProyTribunal();
    });
    proy.hidden = true; document.body.classList.remove('con-qr');
    return;
  }
  cont.innerHTML = `<div class="bloques-activos-card"><p><b>⚖️ Tribunal de la ciencia</b> · ${js.length} juez${js.length === 1 ? '' : 'es'} · ${{ espera: 'esperando jueces', caso: `deliberando el caso ${S.idx + 1} de ${S.casos.length}`, sentencia: `sentencia del caso ${S.idx + 1} de ${S.casos.length}`, fin: 'sesión terminada' }[S.estado] || ''}</p>
    <div class="eq-acciones"><button type="button" class="btn btn-primary" id="tr-ver">📽️ Proyectar</button><button type="button" class="btn" id="tr-yo">🧪 Votar como alumno</button><button type="button" class="btn" id="tr-cerrar">Cerrar el Tribunal</button></div>
    <p class="field-hint">Los alumnos votan en su celular: Tareas → ⚖️ Tribunal, o con el QR de la proyección. Para probarlo tú, «🧪 Votar como alumno» abre otra pestaña ya dentro del Tribunal (fuera de concurso).</p></div>`;
  document.getElementById('tr-ver').addEventListener('click', abrirProyTribunal);
  document.getElementById('tr-yo').addEventListener('click', () => probarComo('tribunal'));
  document.getElementById('tr-cerrar').addEventListener('click', async () => { if (confirm('¿Cerrar el Tribunal? Se borra el marcador de esta sesión en las pantallas.')) await trEstado({ estado: 'cerrada' }); });
  const cuerpo = document.getElementById('tr-proy-cuerpo'), url = new URL('tareas.html#tribunal', location.href).href;
  const ranking = () => js.filter(j => j.id !== PRUEBA_ID).map(j => ({ n: j.nombre, p: trTot(j) })).sort((a, b) => b.p - a.p);
  const banca = (l, interior) => { const A = trAutor(l), Lt = TR.L.lentes.find(x => x.id === l) || {}, col = (TR.L.familias[A.fam] || {}).color || '#2E4A85'; return `<div class="trp-banca" data-banca="${l}" style="--c:${col}"><div class="trp-toga"><b>${escaparHTML(A.nombre)}</b><small>${escaparHTML(Lt.pregunta || '')}</small></div>${interior}</div>`; };
  if (S.estado === 'espera') {
    cuerpo.innerHTML = `<div class="arp-espera"><div><h2>⚖️ Tribunal de la ciencia</h2><p>Entra desde tu celular: <b>Aula Virtual → Tareas → ⚖️ Tribunal</b>, o escanea el código. Te pondrán la toga de un autor y juzgarás <b>como él</b>.</p><div id="ar-unidos" class="arp-unidos">${arUnidosHTML(js)}</div>
      <button type="button" class="btn btn-primary arp-boton" id="tr-empezar">▶ Primer caso</button></div><div class="arp-qr">${qrSvg(url, { titulo: 'Tribunal' })}</div></div>`;
    document.getElementById('tr-empezar').addEventListener('click', () => trEstado({ estado: 'caso', idx: 0, t0: Date.now() }));
  } else if (S.estado === 'caso' && caso) {
    const fin = (S.t0 || Date.now()) + S.dur * 1000, votos = js.filter(j => (j.v || {})[caso.id]);
    cuerpo.innerHTML = `<div class="arp-cab"><span>⚖️ Caso ${S.idx + 1} de ${S.casos.length}</span><span class="arp-seg trp-seg" id="tr-seg"></span><span id="tr-votos">${votos.length} de ${js.length} jueces votaron</span></div>
      <div class="trp-caso"><h2>${escaparHTML(caso.titulo)}</h2><p>${mdA(caso.texto)}</p></div>
      <div class="trp-bancas">${TR_LENTES.map(l => banca(l, `<p class="trp-delib">🗳️ <span class="trp-n">${votos.filter(j => j.v[caso.id].l === l).length}</span> votos</p>`)).join('')}</div>
      <div class="trp-pie"><button type="button" class="btn btn-primary arp-boton" id="tr-sentencia">⚖️ Dictar sentencia</button></div>`;
    document.getElementById('tr-sentencia').addEventListener('click', () => trEstado({ estado: 'sentencia', revelados: [...new Set([...(S.revelados || []), caso.id])] }));
    const seg = () => { const q = Math.max(0, Math.ceil((fin - Date.now()) / 1000)), el = document.getElementById('tr-seg'); if (el) { el.textContent = q ? `${Math.floor(q / 60)}:${String(q % 60).padStart(2, '0')}` : '⏱'; el.classList.toggle('fin', !q); } };
    seg(); TR.reloj = setInterval(seg, 500);
  } else if (S.estado === 'sentencia' && caso) {
    const rk = ranking().slice(0, 5);
    cuerpo.innerHTML = `<div class="arp-cab"><span>⚖️ Sentencia · caso ${S.idx + 1} de ${S.casos.length}</span><span>${escaparHTML(caso.titulo)}</span></div>
      <div class="trp-bancas trp-sent">${TR_LENTES.map(l => {
        const [ver, exp] = caso.v[l] || [], vs = js.map(j => (j.v || {})[caso.id]).filter(r => r && r.l === l), n = vs.length;
        const cuenta = TR_VER.map(([k]) => vs.filter(r => r.v === k).length), V = TR_VER.find(x => x[0] === ver) || [];
        const mejor = vs.filter(r => r.v === ver && trPal(r.arg) >= TR_MIN_ARG && (js.find(j => (j.v || {})[caso.id] === r) || {}).id !== PRUEBA_ID).sort((a, b) => trPal(b.arg) - trPal(a.arg))[0];
        const quien = mejor ? (js.find(j => (j.v || {})[caso.id] === mejor) || {}).nombre : '';
        return banca(l, `<div class="trp-votos">${TR_VER.map(([k, ico], i) => `<span class="${k === ver ? 'ok' : ''}" style="--c:${TR_VER[i][3]}"><i style="height:${n ? Math.round(100 * cuenta[i] / n) : 0}%"></i><b>${cuenta[i]}</b>${ico}</span>`).join('')}</div>
          <p class="trp-ver" style="--c:${V[3]}">${V[1] || ''} ${escaparHTML(V[2] || '')}</p><p class="trp-exp">${mdA(exp)}</p>
          ${mejor ? `<blockquote class="trp-arg">«${escaparHTML(mejor.arg)}»<cite>— ${escaparHTML((quien || '').split(' ')[0])}</cite></blockquote>` : ''}`);
      }).join('')}</div>
      ${caso.nota ? `<p class="arp-x">💡 ${mdA(caso.nota)}</p>` : ''}
      <div class="arp-pie"><ol class="arp-top">${rk.map((x, k) => `<li><span>${['🥇', '🥈', '🥉', '4.º', '5.º'][k]}</span>${escaparHTML(x.n)}<b>${x.p}</b></li>`).join('')}</ol>
      <button type="button" class="btn btn-primary arp-boton" id="tr-sig">${S.idx + 1 < S.casos.length ? 'Siguiente caso →' : '🏛️ Levantar la sesión'}</button></div>`;
    document.getElementById('tr-sig').addEventListener('click', () => S.idx + 1 < S.casos.length ? trEstado({ estado: 'caso', idx: S.idx + 1, t0: Date.now() }) : trEstado({ estado: 'fin' }));
  } else if (S.estado === 'fin') {
    const rk = ranking().slice(0, 5);
    cuerpo.innerHTML = `<div class="arp-fin"><h2>🏛️ ¡Se levanta la sesión!</h2><p>Los mejores jueces del Tribunal de la ciencia · ${js.length} jueces · ${S.casos.length} casos</p>
      <ol class="arp-podio">${rk.map((x, k) => `<li class="p${k + 1}"><span>${['🥇', '🥈', '🥉', '4.º', '5.º'][k]}</span><b>${escaparHTML(x.n)}</b><em>${x.p} pts</em></li>`).join('')}</ol>
      <p class="arp-x">No hay una sola respuesta para todos: cada autor traza la frontera de la ciencia en un lugar distinto. Ese es el corazón del Tema 4.</p>
      <button type="button" class="btn arp-boton" id="tr-otra">Nueva sesión</button></div>`;
    document.getElementById('tr-otra').addEventListener('click', () => trEstado({ estado: 'cerrada' }));
  }
}
function abrirProyTribunal() { document.getElementById('tr-proy').hidden = false; document.body.classList.add('con-qr'); pintarTribunal(); }
on('tr-proy-cerrar', 'click', () => { document.getElementById('tr-proy').hidden = true; document.body.classList.remove('con-qr'); });

// ---- 🗣️ Coevaluación de las exposiciones: grupos/{g}.coev = {equipo, abierta}; cada alumno en alumnos/{a}/atlas/tarea-coev-{equipo}
const CO = { subs: [], equipos: [], g: {}, evals: {}, fichas: {} };
function iniciarCoev() {
  const cont = document.getElementById('co-panel'); if (!cont) return;
  if (!grupoActivo) { cont.innerHTML = '<p class="empty-inline">Elige un grupo primero.</p>'; return; }
  detenerCoev();
  CO.subs.push(onSnapshot(doc(db, 'grupos', grupoActivo), sn => { CO.g = sn.exists() ? sn.data() : {}; pintarCoev(); }, () => {}));
  CO.subs.push(onSnapshot(collection(db, 'grupos', grupoActivo, 'equipos'), sn => {
    CO.todos = sn.docs.map(d => ({ id: d.id, ...d.data() }));
    CO.todos.forEach(eq => { if (!(eq.id in CO.fichas)) { CO.fichas[eq.id] = ''; CO.subs.push(onSnapshot(doc(db, 'grupos', grupoActivo, 'equipos', eq.id, 'atlas', CUADROS['ficha-autor'].id), s => { CO.fichas[eq.id] = s.exists() ? ((s.data().celdas || {}).autor_ficha || '') : ''; pintarCoev(); }, () => {})); } });
    pintarCoev();
  }, () => {}));
  // una escucha por alumno y equipo, solo de los equipos de la formación de la ficha
  CO.subs.push(onSnapshot(collection(db, 'grupos', grupoActivo, 'equipos'), sn => {
    (CO.evSubs || []).forEach(u => u()); CO.evSubs = [];
    sn.docs.forEach(d => alumnosCache.forEach(al => CO.evSubs.push(onSnapshot(doc(db, 'grupos', grupoActivo, 'alumnos', al.id, 'atlas', 'tarea-coev-' + d.id), s => { CO.evals[d.id + '/' + al.id] = s.exists() ? s.data() : null; clearTimeout(CO.t); CO.t = setTimeout(pintarCoev, 150); }, () => {}))));
  }, () => {}));
}
function detenerCoev() { CO.subs.forEach(u => u()); CO.subs = []; (CO.evSubs || []).forEach(u => u()); CO.evSubs = []; CO.fichas = {}; }
function resumenCoev(eqId) {
  const evs = Object.entries(CO.evals).filter(([k, v]) => v && k.startsWith(eqId + '/')).map(([, v]) => v);
  const prom = Object.fromEntries(COEV.map(([k]) => { const xs = evs.map(e => (e.cal || {})[k]).filter(Boolean); return [k, xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0]; }));
  const general = COEV.reduce((s, [k]) => s + prom[k], 0) / COEV.length;
  return { evs, prom, general, sobre10: Math.round(general / 4 * 100) / 10, preguntas: evs.map(e => e.pregunta).filter(Boolean) };
}
function pintarCoev() {
  const cont = document.getElementById('co-panel'); if (!cont || !grupoActivo) return;
  const fid = formacionDeTarea(CO.g, 'ficha-autor'), eqs = equiposDe(CO.todos || [], fid).sort((x, y) => (x.numero || 999) - (y.numero || 999)), C = CO.g.coev || {};
  const act = document.activeElement; if (act && cont.contains(act) && act.tagName === 'TEXTAREA') return;
  cont.innerHTML = `<p class="field-hint">Cuando un equipo pase a exponer, toca <b>▶ Expone ahora</b>: a los demás les aparece la rúbrica en su celular (Tareas → Coevaluación de las exposiciones). Ves los promedios y las preguntas en vivo; <b>📽️ Proyectar</b> muestra los resultados y las preguntas al grupo. Los equipos son los de la ficha del autor («${escaparHTML((formaciones(CO.g)[fid] || {}).nombre || '')}»).</p>
    ${eqs.length ? `<div class="co-equipos">${eqs.map(eq => { const r = resumenCoev(eq.id), vivo = C.abierta && C.equipo === eq.id; return `<div class="bloques-activos-card co-eq ${vivo ? 'vivo' : ''}">
      <div class="co-eq-cab"><div><b>${escaparHTML(eq.nombre)}</b><small>${escaparHTML(CO.fichas[eq.id] || 'sin autor en su ficha')} · ${escaparHTML((eq.nombres || []).join(', '))}</small></div>
        <div class="co-eq-bot">${vivo ? '<span class="co-vivo">● Evaluando</span><button type="button" class="btn btn-small" data-co-cerrar>■ Cerrar evaluación</button>' : `<button type="button" class="btn btn-small btn-primary" data-co-abrir="${eq.id}">▶ Expone ahora</button>`}<button type="button" class="btn btn-small" data-co-proy="${eq.id}">📽️ Proyectar</button></div></div>
      <p class="co-num"><b>${r.evs.length}</b> evaluación${r.evs.length === 1 ? '' : 'es'}${r.evs.length ? ` · promedio <b>${r.general.toFixed(1)} de 4</b> (≈ ${r.sobre10} de 10)` : ''}</p>
      ${r.evs.length ? `<div class="co-barras">${COEV.map(([k, t]) => `<div><span>${escaparHTML(t)}</span><i><em style="width:${Math.round(100 * r.prom[k] / 4)}%"></em></i><b>${r.prom[k].toFixed(1)}</b></div>`).join('')}</div>` : ''}
      ${r.preguntas.length ? `<details><summary>${r.preguntas.length} pregunta${r.preguntas.length === 1 ? '' : 's'} del grupo</summary><ul>${r.preguntas.map(q => `<li>${escaparHTML(q)}</li>`).join('')}</ul></details>` : ''}</div>`; }).join('')}</div>`
      : '<p class="empty-inline">Todavía no hay equipos para la ficha del autor. Fórmalos en 👥 Equipos o en Tareas → Tareas digitales → 👥.</p>'}`;
  cont.querySelectorAll('[data-co-abrir]').forEach(b => b.addEventListener('click', () => setDoc(doc(db, 'grupos', grupoActivo), { coev: { equipo: b.dataset.coAbrir, abierta: true } }, { merge: true })));
  cont.querySelectorAll('[data-co-cerrar]').forEach(b => b.addEventListener('click', () => setDoc(doc(db, 'grupos', grupoActivo), { coev: { abierta: false } }, { merge: true })));
  cont.querySelectorAll('[data-co-proy]').forEach(b => b.addEventListener('click', () => { CO.proy = b.dataset.coProy; document.getElementById('co-proy').hidden = false; document.body.classList.add('con-qr'); pintarProyCoev(); }));
  if (CO.proy && !document.getElementById('co-proy').hidden) pintarProyCoev();
}
function pintarProyCoev() {
  const eq = (CO.todos || []).find(e => e.id === CO.proy); if (!eq) return;
  const r = resumenCoev(eq.id);
  document.getElementById('co-proy-cuerpo').innerHTML = `<div class="cop"><p class="cop-k">Coevaluación</p><h2>${escaparHTML(eq.nombre)}</h2><p class="cop-sub">${escaparHTML(CO.fichas[eq.id] || '')} · ${r.evs.length} evaluaciones · promedio ${r.general.toFixed(1)} de 4</p>
    <div class="cop-barras">${COEV.map(([k, t]) => `<div><span>${escaparHTML(t)}</span><i><em style="width:${Math.round(100 * r.prom[k] / 4)}%"></em></i><b>${r.prom[k].toFixed(1)}</b></div>`).join('')}</div>
    <h3>Preguntas del grupo</h3><ol class="cop-preg">${r.preguntas.map(q => `<li>${escaparHTML(q)}</li>`).join('') || '<li><i>Todavía no hay preguntas.</i></li>'}</ol></div>`;
}
on('co-proy-cerrar', 'click', () => { document.getElementById('co-proy').hidden = true; document.body.classList.remove('con-qr'); CO.proy = null; });

// ---- Juegos de práctica en vivo: quién entró, en qué pregunta va y cómo terminó (no califica)
// Cada alumno escribe grupos/{g}/alumnos/{a}/atlas/tarea-juego-{id} al entrar, al responder y al terminar.
const JV = { on: false, modo: 'juegos', juego: null, proy: false, datos: {}, subs: [], reloj: null, t: null };
const jvJuegos = () => [...TEMAS_TAREAS.flatMap(t => t.acts.filter(a => a.tipo === 'practica').map(a => ({ ...a, tema: t.tema, fecha: t.fecha }))),
  // Simulacros de Actividades (se ven igual que un juego: avance, resultado y ranking).
  { id: 'simulacro-p2', tema: '4 a 7', icono: '🎯', nombre: 'Simulacro del Parcial 2', fecha: '2026-11-18' },
  { id: 'simulacro-final', tema: '1 a 10', icono: '🎯', nombre: 'Simulacro del Examen Final', fecha: '2026-11-24' }]
  .sort((x, y) => (x.fecha || '').localeCompare(y.fecha || ''));
function jvDeHoy() { const L = jvJuegos(), hoy = new Date().toLocaleDateString('en-CA'); return ([...L].reverse().find(a => a.fecha && a.fecha <= hoy) || L[0]).id; }
const jvEsHoy = ms => ms && new Date(ms).toDateString() === new Date().toDateString();
const jvHace = ms => { const s = Math.max(0, Math.round((Date.now() - ms) / 1000)); return s < 60 ? `hace ${s} s` : s < 3600 ? `hace ${Math.round(s / 60)} min` : new Date(ms).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' }); };
function jvEstado(d) {
  if (!d || !jvEsHoy(d.ultimoMs)) return 'sin';
  if (d.estado === 'jugando' && Date.now() - d.ultimoMs > 180000) return 'quieto';
  return { jugando: 'jugando', termino: 'termino', estudiando: 'estudiando' }[d.estado] || 'menu';
}
const JV_EST = { jugando: ['🟢', 'Jugando'], termino: ['✅', 'Terminó'], estudiando: ['📚', 'Estudiando'], menu: ['🕹️', 'Entró, eligiendo nivel'], quieto: ['⏸️', 'Sin actividad'], sin: ['⚪', 'No ha entrado hoy'] };
const JV_ORDEN = ['jugando', 'termino', 'estudiando', 'menu', 'quieto', 'sin'];
function jvEntrar() {
  if (JV.on) { jvSalir(); return; }
  JV.on = true; JV.modo = 'juegos'; if (!JV.juego) JV.juego = jvDeHoy();
  document.getElementById('jv').hidden = false;
  document.getElementById('mon-juegos').textContent = '✕ Ocultar los juegos en vivo';
  jvSuscribir();
}
function jvSalir() {
  if (!JV.on) return; JV.on = false; jvDetener();
  document.getElementById('jv').hidden = true;
  document.getElementById('mon-juegos').textContent = '🎮 Ver los juegos en vivo';
}
function jvDetener() { JV.proy = false; const ov = document.getElementById('jv-proy'); if (ov && !ov.classList.contains('jv-leer')) ov.hidden = true; JV.subs.forEach(u => u()); JV.subs = []; clearInterval(JV.reloj); JV.reloj = null; }
function jvSuscribir() {
  jvDetener(); JV.datos = {};
  if (!grupoActivo) { document.getElementById('jv').innerHTML = '<p class="empty-inline">Elige un grupo primero.</p>'; return; }
  const g = grupoActivo, docId = 'tarea-juego-' + JV.juego, pintar = jvPintar;
  document.getElementById('jv').innerHTML = '';
  alumnosCache.forEach(a => JV.subs.push(onSnapshot(doc(db, 'grupos', g, 'alumnos', a.id, 'atlas', docId), sn => {
    JV.datos[a.id] = sn.exists() ? sn.data() : null; clearTimeout(JV.t); JV.t = setTimeout(pintar, 150);
  }, () => {})));
  JV.reloj = setInterval(pintar, 15000);
  pintar();
}
function jvFilas() {
  return alumnosCache.map(a => { const d = JV.datos[a.id]; return { a, d, e: jvEstado(d) }; })
    .sort((x, y) => JV_ORDEN.indexOf(x.e) - JV_ORDEN.indexOf(y.e) || ((y.d && y.e !== 'sin' ? (y.d.bien || 0) : 0) - (x.d && x.e !== 'sin' ? (x.d.bien || 0) : 0)) || (x.a.nombre || '').localeCompare(y.a.nombre || '', 'es'));
}
// Las preguntas más falladas hoy en el juego elegido: cuántos alumnos fallaron cada una (y cuántas veces en total).
function jvFallos() {
  const hoy = new Date().toLocaleDateString('en-CA'), M = new Map();
  Object.values(JV.datos).forEach(d => {
    const f = d && d.fallosHoy; if (!f || f.fecha !== hoy || !Array.isArray(f.l)) return;
    f.l.forEach(({ t, n }) => { if (!t) return; const e = M.get(t) || { t, al: 0, n: 0 }; e.al++; e.n += n || 1; M.set(t, e); });
  });
  const top = jvFallosDatos().slice(0, 5);
  if (!top.length) return '';
  return `<div class="jv-fallos"><h4>❌ Las más falladas hoy</h4><ol>${top.map(e => `<li><span>${escaparHTML(e.t)}</span> <small>· ${e.al === 1 ? 'la falló' : 'la fallaron'} ${e.al} alumno${e.al === 1 ? '' : 's'}${e.n > e.al ? ` (${e.n} veces)` : ''}</small>${e.r ? `<br><small class="jv-ok">✅ ${escaparHTML(e.r)}</small>` : ''}</li>`).join('')}</ol><p class="field-hint">Detente en estas al explicar las diapositivas.</p></div>`;
}
function jvPintar() {
  if (!JV.on || JV.modo !== 'juegos') return;
  const caja = document.getElementById('jv'), J = jvJuegos(), act = J.find(x => x.id === JV.juego) || J[0];
  const filas = jvFilas(), cuenta = k => filas.filter(f => f.e === k).length;
  const sel = document.activeElement && document.activeElement.id === 'jv-sel';
  if (!caja.querySelector('#jv-grid') || !sel) caja.innerHTML = `
    <div class="jv-cab"><label class="field-label" for="jv-sel">Juego</label>
      <select id="jv-sel" class="jv-sel">${J.map(a => `<option value="${a.id}" ${a.id === JV.juego ? 'selected' : ''}>${escaparHTML(a.tema)} · ${a.icono} ${escaparHTML(a.nombre)}</option>`).join('')}</select>
      <button type="button" class="chip-mon" id="jv-podio">🏆 Proyectar ranking en vivo</button>
      <button type="button" class="chip-mon" id="jv-resumen">📊 Resumen del juego</button>
      <button type="button" class="chip-mon" id="jv-repaso">🔁 Repasar las falladas</button></div>
    <p class="mon-resumen" id="jv-res"></p><div id="jv-fallos"></div><div id="jv-apoyo"></div><div class="jv-grid" id="jv-grid"></div>
    <p class="field-hint">Se actualiza solo. No cuenta para calificación: sirve para ver quién está participando. «Sin actividad» = lleva más de 3 minutos sin responder. Solo cuenta lo de hoy.</p>`;
  document.getElementById('jv-res').innerHTML = `<b>${escaparHTML(act.nombre)}</b> · ${JV_ORDEN.filter(k => cuenta(k)).map(k => `${JV_EST[k][0]} ${cuenta(k)} ${JV_EST[k][1].toLowerCase()}`).join(' · ')}`;
  document.getElementById('jv-grid').innerHTML = filas.map(({ a, d, e }) => {
    const n = d && d.n, i = d ? d.i || 0 : 0, pct = n ? Math.round(100 * Math.min(i, n) / n) : 0;
    let det = '';
    if ((e === 'jugando' || e === 'quieto') && d.nivelId === 'sim') det = `Simulacro · contestadas <b>${i} de ${n || '?'}</b><div class="jv-barra"><i style="width:${pct}%"></i></div><small>La calificación sale al entregar</small>`;
    else if (e === 'jugando' || e === 'quieto') det = `${escaparHTML(d.nivel || '')} · pregunta ${Math.min(i + 1, n || i + 1)}${n ? ` de ${n}` : ''}<div class="jv-barra"><i style="width:${pct}%"></i></div>✅ ${d.bien || 0} · ❌ ${d.malos || 0}${d.reto ? ` · ⭐ ${d.pts || 0} pts` : ''}`;
    else if (e === 'termino') det = `${escaparHTML(d.nivel || '')}: <b>${d.bien || 0} de ${d.n || 0}</b>${d.reto ? ` · ⭐ ${d.pts || 0} pts` : ''}<br><small>${typeof d.rondas === 'number' ? d.rondas : 1} ronda${(typeof d.rondas === 'number' ? d.rondas : 1) === 1 ? '' : 's'}${d['mejor_' + d.nivelId] ? ` · su mejor: ${escaparHTML(d['mejor_' + d.nivelId])}` : ''}</small>`;
    else if (e === 'sin' && d && d.ultimoMs) det = `<small>Última vez: ${new Date(d.ultimoMs).toLocaleDateString('es-MX', { day: 'numeric', month: 'short' })}</small>`;
    return `<div class="jv-card jv-${e}" data-al="${a.id}" role="button" tabindex="0" title="Toca para ver qué falló"><div class="jv-nom">${escaparHTML(a.nombre)}</div><div class="jv-est">${JV_EST[e][0]} ${JV_EST[e][1]}${e !== 'sin' && d ? ` <small>· ${jvHace(d.ultimoMs)}</small>` : ''}</div>${det ? `<div class="jv-det">${det}</div>` : ''}</div>`;
  }).join('') || '<p class="empty-inline">Este grupo no tiene alumnos.</p>';
  document.getElementById('jv-fallos').innerHTML = jvFallos();
  document.getElementById('jv-apoyo').innerHTML = jvApoyo();
  const gr = document.getElementById('jv-grid'); if (!gr.dataset.ok) { gr.dataset.ok = '1'; gr.addEventListener('click', ev => { const c = ev.target.closest('[data-al]'); if (c) jvDetalle(c.dataset.al); }); }
  const rs = document.getElementById('jv-resumen'); if (!rs.dataset.ok) { rs.dataset.ok = '1'; rs.addEventListener('click', jvResumen); }
  const rp = document.getElementById('jv-repaso'); if (!rp.dataset.ok) { rp.dataset.ok = '1'; rp.addEventListener('click', () => jvRepaso(0)); }
  const s = document.getElementById('jv-sel'); if (!s.dataset.ok) { s.dataset.ok = '1'; s.addEventListener('change', () => { JV.juego = s.value; jvSuscribir(); }); }
  const p = document.getElementById('jv-podio'); if (!p.dataset.ok) { p.dataset.ok = '1'; p.addEventListener('click', jvPodio); }
  if (JV.proy) jvPintarProy();
}
// Ranking en vivo para proyectar: la mejor ronda de hoy de cada alumno, o la ronda que juega ahora si va mejor.
// 100 puntos por acierto (en modo reto, más los segundos que le sobraron). Solo se muestran los 10 primeros.
function jvMarca(d) {
  if (!d || !jvEsHoy(d.ultimoMs)) return null;
  const hoy = new Date().toLocaleDateString('en-CA'), h = d.hoy && d.hoy.fecha === hoy ? d.hoy : null;
  const vivo = d.estado === 'jugando' ? (d.reto ? d.pts || 0 : (d.bien || 0) * 100) : null;
  if (vivo != null && (!h || vivo > h.marca)) return { marca: vivo, bien: d.bien || 0, n: d.n || 0, nivel: d.nivel || '', jugando: true };
  if (h) return { ...h, jugando: d.estado === 'jugando' };
  if (d.estado === 'termino' && d.n) return { marca: d.reto ? d.pts || 0 : (d.bien || 0) * 100, bien: d.bien || 0, n: d.n, nivel: d.nivel || '', jugando: false };
  return null;
}
function jvPodio() { JV.vista = null; JV.proy = true; jvPintarProy(); }
function jvPintarProy() {
  const ov = document.getElementById('jv-proy'); if (!JV.proy || !ov) return;
  const J = jvJuegos(), act = J.find(x => x.id === JV.juego) || J[0];
  const filas = jvFilas(), con = filas.map(f => ({ ...f, m: jvMarca(f.d) })).filter(f => f.m && f.m.marca > 0)
    .sort((x, y) => y.m.marca - x.m.marca || (x.a.nombre || '').localeCompare(y.a.nombre || '', 'es'));
  const top = con.slice(0, 10), jugando = filas.filter(f => f.e === 'jugando').length, entraron = filas.filter(f => f.e !== 'sin').length;
  ov.classList.remove('jv-leer');
  ov.innerHTML = `<button type="button" class="btn" id="jv-cerrar" style="position:absolute;top:18px;right:18px">Cerrar ✕</button>
    <p class="jv-p-kicker">${escaparHTML(act.tema)} · Ranking en vivo</p><h2 class="jv-p-tit">${act.icono} ${escaparHTML(act.nombre)}</h2>
    ${top.length ? `<ol class="jv-podio">${top.map((f, k) => `<li class="${f.m.jugando ? 'jv-vivo' : ''}"><span class="jv-med">${['🥇', '🥈', '🥉'][k] || (k + 1) + '.º'}</span><b>${escaparHTML(f.a.nombre)}${f.m.jugando ? ' <small>🟢 jugando</small>' : ''}</b><em>${f.m.marca} pts<small>${escaparHTML(f.m.nivel || '')} · ${f.m.bien} de ${f.m.n}</small></em></li>`).join('')}</ol>`
      : '<p class="jv-p-vacio">Todavía nadie tiene aciertos. ¡A jugar!</p>'}
    <p class="jv-p-pie">🎮 ${entraron} ${entraron === 1 ? 'alumno ha entrado' : 'alumnos han entrado'} hoy · 🟢 ${jugando} jugando ahora · 100 puntos por acierto, más el bono de rapidez en modo reto ⏱</p>`;
  ov.hidden = false;
  document.getElementById('jv-cerrar').addEventListener('click', () => { JV.proy = false; ov.hidden = true; });
}
document.addEventListener('keydown', e => { const ov = document.getElementById('jv-proy'); if (e.key === 'Escape' && ov && !ov.hidden) { ov.hidden = true; JV.proy = false; JV.vista = null; } });
// ---- Resumen del juego, repaso de las falladas y detalle por alumno (4 de diciembre)
// Usa lo que cada alumno ya manda: su mejor ronda de hoy (hoy), su última ronda y sus fallos de hoy
// (fallosHoy: pregunta, veces, respuesta correcta, lo que eligió y explicación).
function jvFallosDatos() {
  const hoy = new Date().toLocaleDateString('en-CA'), M = new Map();
  Object.values(JV.datos).forEach(d => {
    const f = d && d.fallosHoy; if (!f || f.fecha !== hoy || !Array.isArray(f.l)) return;
    f.l.forEach(({ t, n, r, e, x }) => {
      if (!t) return; const o = M.get(t) || { t, al: 0, n: 0, r: '', x: '', el: new Map() };
      o.al++; o.n += n || 1; if (r && !o.r) o.r = r; if (x && !o.x) o.x = x; if (e) o.el.set(e, (o.el.get(e) || 0) + 1); M.set(t, o);
    });
  });
  return [...M.values()].sort((a, b) => b.al - a.al || b.n - a.n);
}
// Rendimiento de hoy de un alumno: su mejor ronda terminada (aciertos de cuántas).
function jvRend(d) {
  if (!d || !jvEsHoy(d.ultimoMs)) return null;
  const hoy = new Date().toLocaleDateString('en-CA'), h = d.hoy && d.hoy.fecha === hoy && d.hoy.n ? d.hoy : null;
  if (h) return { bien: h.bien || 0, n: h.n, pct: Math.round(100 * (h.bien || 0) / h.n) };
  if (d.estado === 'termino' && d.n) return { bien: d.bien || 0, n: d.n, pct: Math.round(100 * (d.bien || 0) / d.n) };
  return null;
}
function jvApoyo() {
  const L = jvFilas().map(f => ({ ...f, r: jvRend(f.d) })).filter(f => f.r && f.r.pct < 60).sort((a, b) => a.r.pct - b.r.pct);
  if (!L.length) return '';
  return `<details class="jv-apoyo"><summary>🤝 Para acercarte (solo tú lo ves): ${L.length} alumno${L.length === 1 ? '' : 's'} con menos de 6 de 10</summary>
    <ul>${L.map(f => `<li><b>${escaparHTML(f.a.nombre)}</b> · ${f.r.bien} de ${f.r.n} (${f.r.pct} %)</li>`).join('')}</ul></details>`;
}
function jvAbrir(html, leer = true) {
  const ov = document.getElementById('jv-proy'); if (!ov) return;
  JV.proy = false; ov.classList.toggle('jv-leer', leer);
  ov.innerHTML = `<button type="button" class="btn" id="jv-cerrar" style="position:absolute;top:18px;right:18px">Cerrar ✕</button>${html}`;
  ov.hidden = false;
  document.getElementById('jv-cerrar').addEventListener('click', () => { JV.vista = null; ov.hidden = true; });
}
function jvResumen() {
  JV.vista = 'resumen';
  const J = jvJuegos(), act = J.find(x => x.id === JV.juego) || J[0], filas = jvFilas();
  const entraron = filas.filter(f => f.e !== 'sin').length, rend = filas.map(f => jvRend(f.d)).filter(Boolean);
  const prom = rend.length ? Math.round(rend.reduce((s, r) => s + r.pct, 0) / rend.length) : null;
  const top = filas.map(f => ({ ...f, m: jvMarca(f.d) })).filter(f => f.m && f.m.marca > 0).sort((x, y) => y.m.marca - x.m.marca).slice(0, 3);
  const fal = jvFallosDatos().slice(0, 5);
  jvAbrir(`<div class="jv-res">
    <p class="jv-p-kicker">${escaparHTML(act.tema)} · Resumen del juego</p><h2 class="jv-p-tit">${act.icono} ${escaparHTML(act.nombre)}</h2>
    <div class="jv-res-num"><div><b>${entraron}</b><span>jugaron</span></div><div><b>${rend.length}</b><span>terminaron una ronda</span></div><div><b>${prom === null ? '—' : prom + ' %'}</b><span>de aciertos en promedio</span></div></div>
    ${top.length ? `<h3>🏆 El podio</h3><ol class="jv-podio jv-podio-c">${top.map((f, k) => `<li><span class="jv-med">${['🥇', '🥈', '🥉'][k]}</span><b>${escaparHTML(f.a.nombre)}</b><em>${f.m.marca} pts<small>${f.m.bien} de ${f.m.n}</small></em></li>`).join('')}</ol>` : ''}
    ${fal.length ? `<h3>❌ Las que más fallaron</h3><ol class="jv-res-fal">${fal.map(o => `<li><p class="jv-rf-q">${escaparHTML(o.t)} <small>· ${o.al} alumno${o.al === 1 ? '' : 's'}</small></p>${o.r ? `<p class="jv-rf-r">✅ ${escaparHTML(o.r)}</p>` : ''}${o.x ? `<p class="jv-rf-x">${escaparHTML(o.x)}</p>` : ''}</li>`).join('')}</ol>
      <p><button type="button" class="btn btn-primary" id="jv-ir-repaso">🔁 Repasar las falladas una por una</button></p>` : '<p class="jv-p-vacio">Nadie ha fallado todavía. ¡Excelente!</p>'}
  </div>`);
  const b = document.getElementById('jv-ir-repaso'); if (b) b.addEventListener('click', () => jvRepaso(0));
}
function jvRepaso(k, ver = false) {
  JV.vista = 'repaso';
  const L = jvFallosDatos(); if (!L.length) { jvAbrir('<p class="jv-p-vacio">Nadie ha fallado todavía.</p>', false); return; }
  k = Math.max(0, Math.min(k, L.length - 1)); const o = L[k];
  const comun = [...o.el.entries()].sort((a, b) => b[1] - a[1])[0];
  jvAbrir(`<div class="jv-rep">
    <p class="jv-p-kicker">Repaso de las falladas · ${k + 1} de ${L.length}</p>
    <p class="jv-rep-q">${escaparHTML(o.t)}</p>
    <p class="jv-rep-m">${o.al === 1 ? 'La falló 1 alumno' : `La fallaron ${o.al} alumnos`}${comun ? ` · lo que más eligieron: <b>${escaparHTML(comun[0])}</b>` : ''}</p>
    ${ver ? `<div class="jv-rep-r"><p>✅ ${escaparHTML(o.r || 'Revisa la respuesta en el juego')}</p>${o.x ? `<p class="jv-rf-x">${escaparHTML(o.x)}</p>` : ''}</div>` : '<p class="jv-rep-piensa">🤔 ¿Cuál es la respuesta correcta? Díganla en voz alta.</p>'}
    <div class="jv-rep-nav"><button type="button" class="btn" id="jv-r-ant" ${k === 0 ? 'disabled' : ''}>← Anterior</button>
      ${ver ? '' : '<button type="button" class="btn btn-primary" id="jv-r-ver">Mostrar respuesta</button>'}
      <button type="button" class="btn" id="jv-r-sig" ${k === L.length - 1 ? 'disabled' : ''}>Siguiente →</button></div>
  </div>`, false);
  document.getElementById('jv-r-ant').addEventListener('click', () => jvRepaso(k - 1));
  document.getElementById('jv-r-sig').addEventListener('click', () => jvRepaso(k + 1));
  const v = document.getElementById('jv-r-ver'); if (v) v.addEventListener('click', () => jvRepaso(k, true));
}
function jvDetalle(id) {
  JV.vista = 'detalle';
  const a = alumnosCache.find(x => x.id === id), d = JV.datos[id], hoy = new Date().toLocaleDateString('en-CA');
  const J = jvJuegos(), act = J.find(x => x.id === JV.juego) || J[0], r = jvRend(d);
  const L = d && d.fallosHoy && d.fallosHoy.fecha === hoy && Array.isArray(d.fallosHoy.l) ? [...d.fallosHoy.l].sort((x, y) => (y.n || 1) - (x.n || 1)) : [];
  const rondas = d && jvEsHoy(d.ultimoMs) ? (typeof d.rondas === 'number' ? d.rondas : d.estado === 'termino' ? 1 : 0) : 0;
  jvAbrir(`<div class="jv-det-al">
    <p class="jv-p-kicker">${escaparHTML(act.nombre)} · Detalle del alumno</p><h2 class="jv-p-tit" style="font-size:2rem">${escaparHTML(a ? a.nombre : '')}</h2>
    <p>${JV_EST[jvEstado(d)][0]} ${JV_EST[jvEstado(d)][1]} · ${rondas} ronda${rondas === 1 ? '' : 's'} hoy${r ? ` · su mejor ronda: <b>${r.bien} de ${r.n}</b> (${r.pct} %)` : ''}</p>
    ${L.length ? `<h3>Las que falló hoy</h3><ol class="jv-res-fal">${L.map(o => `<li><p class="jv-rf-q">${escaparHTML(o.t)}${(o.n || 1) > 1 ? ` <small>· ${o.n} veces</small>` : ''}</p>${o.e ? `<p class="jv-rf-e">❌ Eligió: ${escaparHTML(o.e)}</p>` : ''}${o.r ? `<p class="jv-rf-r">✅ ${escaparHTML(o.r)}</p>` : ''}</li>`).join('')}</ol>` : '<p class="jv-p-vacio">Hoy no ha fallado ninguna en este juego.</p>'}
  </div>`);
}


// ---------- RESUMEN DE LA SEMANA (Historial) ----------
on('btn-resumen-semana', 'click', () => { const p = parcialDeHoy(); resumenSemana(document.getElementById('rsem-cont'), {
  clase: 'Epistemología y Pedagogía', grupo: grupoActivo, alumnos: alumnosCache, parcial: p, nombresParcial: NOMBRES_PARCIAL,
  datosDeAlumno, calcularParcial, temasRepaso: ACTIVIDADES_PARCIAL[p] || [] }); });

// ---------- RESUMEN GENERAL (Historial) ----------
on('btn-resumen-general', 'click', () => resumenGeneral(document.getElementById('rs-cont'), {
  db, fs: { collection, getDocs }, grupo: grupoActivo, clase: 'Epistemología y Pedagogía', alumnos: alumnosCache,
  temas: TEMAS_TAREAS, califica, catalogoId, escaparHTML,
  entregasDig: async a => {
    if (a.tipo === 'ruta') {
      const R = RUTAS[a.id];
      return Promise.all(alumnosCache.map(async al => { let S = null; try { const s = await getDoc(doc(db, 'grupos', grupoActivo, 'alumnos', al.id, 'atlas', R.ind)); S = s.exists() ? s.data() : null; } catch { /* */ } return { alId: al.id, ent: !!(S && S.entregado), emp: !!S }; }));
    }
    const { filas } = await reunirTareaDig(a);
    return filas.map(x => ({ alId: x.al.id, ent: !!x.entregado, emp: !!x.word }));
  },
  proyecto: async () => {
    try { TALLER_DATA = TALLER_DATA || await fetch('data/taller.json').then(r => r.json()); LAB_DATA = LAB_DATA || await fetch('data/laboratorio.json').then(r => r.json()); } catch { /* */ }
    CT_MP = null;
    const out = [];
    for (const k of ENTREGAS_PROYECTO) {
      const { filas } = await ctReunirProyecto({ ent: k });
      const E = (TALLER_DATA && TALLER_DATA.entregas[k]) || {};
      out.push({ id: 'mp-' + k, nombre: 'Proyecto · ' + (E.nombre || k), fecha: '9999', filas: filas.map(x => ({ alId: x.al.id, ent: !!(x.es && x.es.entregada) || !!x.importado, emp: !!x.av, cal: x.cal === '' || x.cal == null ? null : Number(x.cal) })) });
    }
    return out;
  },
  irCalificar: a => { switchTab('tareas'); calificarTareaDig(TAREAS_DIG[a.id] || a, true); }
}));

// ---------- CURSO DE APA 7 (Historial) ----------
// Lee grupos/{g}/alumnos/{a}/atlas/tarea-curso-apa de cada alumno (lo escribe curso-apa.js).
const APA_N = 7;
async function apaLeer() {
  const g = grupoActivo;
  return Promise.all(alumnosCache.map(async al => { let d = null; try { const s = await getDoc(doc(db, 'grupos', g, 'alumnos', al.id, 'atlas', 'tarea-curso-apa')); d = s.exists() ? s.data() : null; } catch { /* */ } return { al, d }; }));
}
on('btn-apa-avance', 'click', async () => {
  const cont = document.getElementById('apa-cont');
  if (!grupoActivo) { cont.innerHTML = '<p class="empty-inline">Elige un grupo primero.</p>'; return; }
  cont.innerHTML = '<p class="empty-inline">Leyendo el avance de cada alumno…</p>';
  const filas = (await apaLeer()).sort((a, b) => ((b.d && b.d.aprobadas) || 0) - ((a.d && a.d.aprobadas) || 0) || a.al.nombre.localeCompare(b.al.nombre));
  const ini = filas.filter(f => f.d).length, todas = filas.filter(f => f.d && f.d.aprobadas >= APA_N).length, conReto = filas.filter(f => f.d && f.d.reto && f.d.reto.intentos).length, constancia = filas.filter(f => f.d && f.d.reto && f.d.reto.mejor >= 8).length;
  cont.innerHTML = `<div class="rs-kpis"><div class="rs-kpi rs-k-al"><b>${ini}</b><span>empezaron el curso</span></div><div class="rs-kpi rs-k-cal"><b>${todas}</b><span>aprobaron las ${APA_N} lecciones</span></div><div class="rs-kpi rs-k-por"><b>${conReto}</b><span>hicieron el Reto final</span></div><div class="rs-kpi rs-k-cal"><b>${constancia}</b><span>tienen constancia (8 o más)</span></div></div>
    <div class="taller-tabla-wrap"><table class="taller-tabla rs-tabla"><thead><tr><th>Alumno</th><th>Lecciones</th>${Array.from({ length: APA_N }, (_, i) => `<th>${i + 1}</th>`).join('')}<th>Reto final</th><th>Intentos</th></tr></thead><tbody>
    ${filas.map(({ al, d }) => { const L = (d && d.lecciones) || {}, R = (d && d.reto) || {}; return `<tr><td><b>${escaparHTML(al.nombre)}</b></td><td>${d ? `${d.aprobadas || 0} / ${APA_N}` : '<small>Sin empezar</small>'}</td>
      ${Array.from({ length: APA_N }, (_, i) => { const e = L['l' + (i + 1)]; return `<td title="${e ? `Mejor: ${e.mejor} % · ${e.intentos} intento(s)` : 'Sin intentos'}">${e ? (e.aprobada ? '✓' : `${e.mejor}%`) : '—'}</td>`; }).join('')}
      <td class="${R.mejor >= 8 ? '' : R.intentos ? 'rs-rojo' : ''}">${R.intentos ? `<b>${R.mejor}</b>` : '—'}</td><td>${R.intentos || ''}</td></tr>`; }).join('')}
    </tbody></table></div>`;
});
on('btn-apa-cat', 'click', async () => {
  const msg = document.getElementById('apa-msg');
  if (!grupoActivo) { msg.textContent = 'Elige un grupo primero.'; return; }
  const hoy = new Date().toLocaleDateString('en-CA'), parcial = parcialDe(hoy);
  if (!confirm(`Se agregará «Curso de APA 7 · Reto final» a las tareas del ${parcial === 'final' ? 'Examen Final' : 'Parcial 2'} y se registrará como calificación la mejor nota del Reto de cada alumno que ya lo hizo. Quien no lo ha hecho queda sin entregar. Puedes volver a pasarlo después para actualizar las notas. ¿Continuar?`)) return;
  msg.textContent = 'Registrando…';
  try {
    const g = grupoActivo, filas = await apaLeer(), nombre = 'Curso de APA 7 · Reto final';
    await setDoc(doc(db, 'grupos', g, 'tareas_catalogo', 'curso-apa'), { nombre, fecha: hoy, parcial, auto: true, creado: serverTimestamp() }, { merge: true });
    const con = filas.filter(f => f.d && f.d.reto && f.d.reto.intentos);
    await Promise.all(con.map(f => setDoc(doc(db, 'grupos', g, 'alumnos', f.al.id, 'tareas', 'curso-apa'), { parcial, nombre, fecha: hoy, calificacion: Math.max(0, Math.min(10, Number(f.d.reto.mejor) || 0)), actualizado: serverTimestamp() })));
    msg.textContent = `✓ Listo: ${con.length} calificación(es) registradas en el catálogo.`;
  } catch (e) { msg.textContent = 'No se pudo registrar: ' + (e.message || e); }
});

// Los selectores de parcial arrancan en el parcial que está corriendo (antes arrancaban en «Parcial 1»).
(() => {
  const hoy = new Date().toLocaleDateString('en-CA'), act = hoy > '2026-11-24' ? 'final' : 'p2';
  ['asis-parcial', 'unif-parcial', 'part-parcial', 'tareas-parcial'].forEach(id => {
    const s = document.getElementById(id); if (!s) return;
    const v = [...s.options].some(o => o.value === act) ? act : 'p2';
    if (s.value !== v) { s.value = v; s.dispatchEvent(new Event('change')); }
  });
})();
