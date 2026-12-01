// aviso-destacado.js — franja de aviso en todas las páginas.
// El docente marca un aviso como «destacado» (campo avisoDestacado del documento del grupo, con fecha de fin).
// Mientras esté vigente se muestra arriba de cada página. «Enterado» lo oculta en ese navegador y, si el
// alumno inició sesión, queda registrado (alumnos/{id}/atlas/tarea-aviso-{id}) para que el docente lo vea.
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
import { getFirestore, collection, getDocs, doc, setDoc, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";
import { firebaseConfig } from "./firebase-config.js";

const SESSION_KEY = 'ep_sesion_alumno';
const db = getFirestore(initializeApp(firebaseConfig, 'avisos'));
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const lsGet = k => { try { return localStorage.getItem(k); } catch { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch { /* */ } };
const hoy = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

// Aviso fijo del cierre del curso (no se puede quitar con «Enterado»; solo se encoge). Se muestra hasta el día del examen.
const AVISO_FIJO = {
  id: 'cierre-2026-12', hasta: '2026-12-07',
  titulo: 'Examen Final, tareas que cuentan, ensayo final y cómo llegar a tus preguntas 1 a 6',
  corto: 'Examen Final: lunes 7 de diciembre, de 7:00 a 9:00 · ensayo final: viernes 4 · toca para ver todo',
  html: `<ul>
    <li><b>📝 Examen Final: lunes 7 de diciembre, de 7:00 a 9:00</b>, en línea, en la página <b>Examen</b> del Aula Virtual. Son 40 preguntas en 60 minutos: <b>15 del segundo bloque</b> (4.5 a 7.4: Feyerabend, Morin, la cientificidad de las ciencias sociales y los Temas 5, 6 y 7) y <b>25 de los temas nuevos</b> (8, 9 y 10). En <a href="actividades.html">Actividades</a> lo que entra está resaltado en dorado y ahí está el <b>simulacro</b>.</li>
    <li><b>📚 Tareas de este bloque: solo cuentan cuatro</b>: «Un caso, tres miradas», «Ficha APA: economía y educación», «La NEM con evidencia» y «Mi respuesta a la pregunta guía». Están en <a href="tareas.html">Tareas</a> y cierran el <b>jueves 3 de diciembre a las 23:59</b>.</li>
    <li><b>✍️ Ensayo final: viernes 4 de diciembre a las 23:59</b>, en el <a href="taller.html">Taller del investigador</a>. <b>Ya no hay defensa oral</b>: se califica solo el ensayo escrito.</li>
    <li><b>🔓 ¿No encuentras tus preguntas 1 a 6? Siguen abiertas.</b> Entra al <a href="taller.html">Taller del investigador</a> con tu nombre y PIN, ve a la <b>Etapa 4, «Las 18 preguntas»</b>, y toca el botón <b>«Entrega 1 · Tesis y esquema»</b>. Al abrir, el Taller te muestra la entrega final; por eso parecían cerradas. Lo que completes ahí entra solo al Word de tu ensayo final.</li>
  </ul>`,
};
function pintarAvisoFijo() {
  const A = AVISO_FIJO; if (hoy() > A.hasta || document.querySelector('.aviso-fijo')) return;
  if (!document.getElementById('aviso-fijo-css')) {
    const st = document.createElement('style'); st.id = 'aviso-fijo-css';
    st.textContent = `.aviso-fijo .aviso-dest-txt li b{display:inline;font-size:inherit;margin:0}.aviso-fijo .aviso-dest-txt ul{margin:6px 0 0;padding-left:1.1em}.aviso-fijo .aviso-dest-txt li{margin:4px 0}.aviso-fijo .aviso-dest-txt a{color:#16130E;font-weight:700;text-decoration:underline}.aviso-fijo .aviso-fijo-corto{display:none}.aviso-fijo.min .aviso-fijo-corto{display:block}.aviso-fijo.min .aviso-fijo-largo{display:none}.aviso-fijo.min .aviso-dest-in{padding:8px 16px;align-items:center}`;
    document.head.appendChild(st);
  }
  const el = document.createElement('div');
  el.className = 'aviso-dest aviso-fijo' + (lsGet('aviso-fijo-min-' + A.id) === '1' ? ' min' : ''); el.setAttribute('role', 'status');
  el.innerHTML = `<div class="aviso-dest-in"><span class="aviso-dest-ico" aria-hidden="true">📣</span><div class="aviso-dest-txt"><div class="aviso-fijo-largo"><b>${esc(A.titulo)}</b>${A.html}</div><div class="aviso-fijo-corto"><b>${esc(A.corto)}</b></div></div><button type="button" class="aviso-dest-ok"></button></div>`;
  const b = el.querySelector('.aviso-dest-ok'), rotulo = () => { b.textContent = el.classList.contains('min') ? 'Ver todo' : 'Encoger'; };
  const alternar = () => { el.classList.toggle('min'); lsSet('aviso-fijo-min-' + A.id, el.classList.contains('min') ? '1' : '0'); rotulo(); };
  b.addEventListener('click', alternar);
  el.querySelector('.aviso-fijo-corto').addEventListener('click', alternar); el.querySelector('.aviso-fijo-corto').style.cursor = 'pointer';
  rotulo();
  const h = document.querySelector('.site-header');
  if (h && h.parentNode) h.parentNode.insertBefore(el, h.nextSibling); else document.body.prepend(el);
}

async function iniciar() {
  if (/admin\.html$/.test(location.pathname)) return;
  pintarAvisoFijo();
  let sesion = null; try { sesion = JSON.parse(sessionStorage.getItem(SESSION_KEY) || 'null'); } catch { /* */ }
  let grupos = [];
  try { const sn = await getDocs(collection(db, 'grupos')); grupos = sn.docs.map(d => ({ id: d.id, ...d.data() })); } catch { return; }
  if (sesion && sesion.grupoId) grupos = grupos.filter(g => g.id === sesion.grupoId);
  const vistos = new Set(), avisos = [];
  grupos.forEach(g => { const a = g.avisoDestacado; if (a && a.id && !vistos.has(a.id) && (!a.hasta || a.hasta >= hoy()) && lsGet('aviso-visto-' + a.id) !== '1') { vistos.add(a.id); avisos.push({ ...a, grupo: g.id }); } });
  if (!avisos.length) return;
  const a = avisos[0];
  const el = document.createElement('div');
  el.className = 'aviso-dest'; el.setAttribute('role', 'status');
  el.innerHTML = `<div class="aviso-dest-in"><span class="aviso-dest-ico" aria-hidden="true">📣</span><div class="aviso-dest-txt"><b>${esc(a.titulo || 'Aviso')}</b><div>${esc(a.texto || '').replace(/\n/g, '<br>')}</div></div><button type="button" class="aviso-dest-ok">Enterado ✓</button></div>`;
  const h = document.querySelector('.aviso-fijo') || document.querySelector('.site-header');
  if (h && h.parentNode) h.parentNode.insertBefore(el, h.nextSibling); else document.body.prepend(el);
  el.querySelector('.aviso-dest-ok').addEventListener('click', async () => {
    lsSet('aviso-visto-' + a.id, '1'); el.remove();
    if (sesion && sesion.alumnoId && sesion.pin && sesion.grupoId === a.grupo) {
      try { await setDoc(doc(db, 'grupos', a.grupo, 'alumnos', sesion.alumnoId, 'atlas', 'tarea-aviso-' + a.id), { visto: true, nombre: sesion.nombre || '', pinVerificado: sesion.pin, t: serverTimestamp() }); } catch { /* */ }
    }
  });
}
iniciar();
