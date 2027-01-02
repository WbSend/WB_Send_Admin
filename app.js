/* WB_Send · Panel administrador — v1
   Llama directo, desde el navegador, a la función "control" de Supabase (la misma que usa
   la extensión). La clave de desarrollador (DEV_CLAVE) nunca vive en este archivo: el usuario
   la escribe una vez y queda solo en su navegador (sessionStorage o localStorage, según elija). */

const CONTROL_URL = "https://zflrntuuqqilofvszdbw.supabase.co/functions/v1/control";

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

// 5.99.470 · ubica un desplegable (position:fixed) justo debajo de su botón, pegado al mismo lado
// (derecha o izquierda, el que quede más cerca del borde de la pantalla) y sin que se salga por
// ningún lado. Reemplaza el cálculo por CSS (right:0 / left:0), que se recortaba en iPhone/Safari
// cuando el botón vivía dentro de la barra superior fija (position:sticky) con el body en
// overflow-x:hidden.
function posicionarFlotante(panel, boton) {
  const r = boton.getBoundingClientRect();
  const vw = document.documentElement.clientWidth;
  const margen = 10;
  panel.style.left = '';
  panel.style.right = '';
  panel.style.top = Math.round(r.bottom + 8) + 'px';
  // ancho real del panel (puede venir oculto; se mide igual, offsetWidth funciona con display:flex/block una vez quitado "oculto")
  const anchoPanel = panel.offsetWidth || 320;
  const pegadoDerecha = (vw - r.right) < (r.left - margen) ? false : true; // si hay más espacio a la izquierda del botón que a la derecha, lo ancla por la derecha del botón
  let left = pegadoDerecha ? r.left : r.right - anchoPanel;
  left = Math.max(margen, Math.min(left, vw - anchoPanel - margen));
  panel.style.left = Math.round(left) + 'px';
}

const Auth = {
  token: null,
  cargar() {
    this.token = sessionStorage.getItem('wba_tok') || localStorage.getItem('wba_tok') || null;
    return this.token;
  },
  guardar(tok, recordar) {
    this.token = tok;
    if (recordar) { localStorage.setItem('wba_tok', tok); sessionStorage.removeItem('wba_tok'); }
    else { sessionStorage.setItem('wba_tok', tok); localStorage.removeItem('wba_tok'); }
  },
  salir() {
    this.token = null;
    sessionStorage.removeItem('wba_tok');
    localStorage.removeItem('wba_tok');
  }
};

// 5.99.445 · "clave_incorrecta" significa dos cosas distintas según la acción: en "dev_set_login" el
// servidor la usa a propósito (exige la clave maestra, no la sesión) y ese caso ya se explica solo, con su
// propio mensaje, en btnSegGuardar; en cualquier otra acción significa que la SESIÓN guardada ya no sirve
// (token vencido a las 12 h, revocado, o cambiaste de usuario/contraseña en otro lado) — antes eso dejaba al
// usuario viendo "Clave incorrecta" metido en la pantalla donde estaba (ej. subir un instalador), sin ninguna
// pista de que debía volver a entrar. Ahora, fuera de esa única excepción, se cierra la sesión sola y se
// muestra el login con el motivo, en vez del error suelto.
const ACCIONES_CLAVE_PROPIA = new Set(['dev_set_login']);
function sesionExpirada() {
  Auth.salir();
  const app = $('#app'), login = $('#login');
  if (app) app.classList.add('oculto');
  if (login) login.classList.remove('oculto');
  const err = $('#loginErr');
  if (err) { err.textContent = 'Tu sesión terminó (dura 12 horas) o ya no es válida. Vuelve a entrar con tu usuario y contraseña.'; err.classList.remove('oculto'); }
}
async function api(accion, params = {}) {
  const r = await fetch(CONTROL_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ a: accion, token: Auth.token, ...params })
  });
  let data;
  try { data = await r.json(); } catch (e) { throw new Error('Respuesta inválida del servicio.'); }
  if (!r.ok || !data || data.ok === false) {
    const msg = (data && data.error) || ('HTTP ' + r.status);
    if (msg === 'clave_incorrecta' && !ACCIONES_CLAVE_PROPIA.has(accion)) sesionExpirada();
    throw new Error(msg === 'clave_incorrecta' ? 'Clave incorrecta.' : msg);
  }
  return data;
}

function toast(msg, ms = 3200) {
  const t = $('#toast'); t.textContent = msg; t.classList.remove('oculto');
  clearTimeout(t._h); t._h = setTimeout(() => t.classList.add('oculto'), ms);
}

function badge(estado) {
  const k = String(estado || '').toLowerCase();
  const cls = k === 'activa' ? 'badge-activa' : (k === 'suspendida' ? 'badge-suspendida' : 'badge-revocada');
  return `<span class="badge ${cls}">${estado || '—'}</span>`;
}

function fecha(ts) {
  if (!ts) return '—';
  const d = typeof ts === 'number' ? new Date(ts) : new Date(ts);
  if (isNaN(d.getTime())) return '—';
  return d.toLocaleString('es-CO', { dateStyle: 'medium', timeStyle: 'short' });
}

// ---------- Modal de confirmación ----------
function confirmar(titulo, cuerpoHtml) {
  return new Promise(res => {
    $('#modalTitulo').textContent = titulo;
    $('#modalCuerpo').innerHTML = cuerpoHtml || '';
    $('#modal').classList.remove('oculto');
    // 5.99.480 · botón genérico "Copiar" para cualquier modal: basta con poner data-copiar="idDelInput"
    // en un botón y el id de un <input readonly> con el valor a copiar (usado para mostrar claves de conexión).
    $$('[data-copiar]', $('#modalCuerpo')).forEach(b => {
      b.onclick = async () => {
        const inp = document.getElementById(b.dataset.copiar);
        if (!inp) return;
        try { await navigator.clipboard.writeText(inp.value); toast('Copiado.'); }
        catch { inp.select(); toast('Selecciona y copia con Ctrl+C.'); }
      };
    });
    const cerrar = ok => { $('#modal').classList.add('oculto'); res(ok); };
    $('#modalCancelar').onclick = () => cerrar(false);
    $('#modalConfirmar').onclick = () => cerrar(true);
  });
}
// 5.99.480 · muestra una clave de conexión recién generada, lista para copiar y compartir por WhatsApp.
function mostrarClave(titulo, clave, contexto) {
  return confirmar(titulo, `
    <p>${contexto}</p>
    <label>Clave de conexión<input id="fClaveGen" type="text" readonly value="${esc(clave)}" style="font-size:1.15em;letter-spacing:.06em;text-align:center;font-weight:600"></label>
    <button type="button" class="btn btn-chico" data-copiar="fClaveGen">Copiar clave</button>
    <p class="sm mut" style="margin:8px 0 0">Compártela con el usuario por WhatsApp. En su WB_Send debe pegarla <b>una sola vez</b> para que su línea quede conectada; si no la usa, vence en 7 días (puedes generar otra).</p>
  `);
}
// 5.99.480 · igual que mostrarClave(), pero para varias a la vez (usado al crear una empresa con su
// línea de administrador y asesores iniciales en un solo paso).
function mostrarClaves(titulo, lista) {
  lista = (lista || []).filter(it => it && it.clave);
  if (!lista.length) return Promise.resolve(true);
  const filas = lista.map((it, i) => `
    <div class="fila" style="flex-direction:column;align-items:stretch;gap:4px">
      <span>${esc(it.titulo)}</span>
      <div style="display:flex;gap:6px;align-items:center">
        <input id="fClaveGen${i}" type="text" readonly value="${esc(it.clave)}" style="flex:1;font-weight:600;letter-spacing:.05em;text-align:center">
        <button type="button" class="btn btn-chico" data-copiar="fClaveGen${i}">Copiar</button>
      </div>
    </div>`).join('');
  return confirmar(titulo, `
    <p class="sm mut">Comparte cada clave por WhatsApp con la persona correspondiente. En su WB_Send debe pegarla una sola vez para quedar conectado; vence en 7 días si no se usa.</p>
    ${filas}
  `);
}

// 5.99.458 · Interruptor de IA / Google Calendar, por línea o para toda una empresa (recorriendo sus
// líneas activas con número). Usa el mismo mecanismo firmado ya probado en "Publicar aviso a todos",
// pero con el alcance de un número puntual en vez de global, así que el efecto es inmediato en cuanto
// esa línea vuelva a conectarse (no hace falta reinstalar nada).
async function ajustarIaGc(numeros, etiqueta) {
  numeros = (numeros || []).filter(Boolean);
  if (!numeros.length) { toast('No hay ninguna línea con número para ' + etiqueta + '.'); return; }
  const ok = await confirmar('IA / Google Calendar — ' + etiqueta, `
    <p class="nota">Afecta a ${numeros.length} línea(s) con número. El cambio llega cuando cada línea vuelva a conectarse (no hace falta reinstalar).</p>
    <label>Módulo de IA<select id="fIaGcIa">
      <option value="">No cambiar</option>
      <option value="on">Habilitada (quitar freno)</option>
      <option value="off">Forzar apagada</option>
    </select></label>
    <label>Google Calendar<select id="fIaGcGc">
      <option value="">No cambiar</option>
      <option value="on">Activar</option>
      <option value="off">Apagar</option>
    </select></label>
  `);
  if (!ok) return;
  const ia = $('#fIaGcIa').value, gc = $('#fIaGcGc').value;
  if (!ia && !gc) { toast('No elegiste ningún cambio.'); return; }
  let fallos = 0;
  for (const num of numeros) {
    try {
      if (ia) await api('ctl_ia', { numero: num, on: ia === 'on' });
      if (gc) await api('ctl_gc', { numero: num, on: gc === 'on' });
    } catch (e) { fallos++; }
  }
  toast(fallos ? `Listo con errores: ${fallos} de ${numeros.length} línea(s) fallaron.` : `Hecho para ${numeros.length} línea(s).`);
}

// 5.99.451 · ojo para mostrar/ocultar la contraseña en los campos de clave
$$('[data-ojo]').forEach(b => {
  b.onclick = () => {
    const inp = $('#' + b.dataset.ojo);
    const mostrar = inp.type === 'password';
    inp.type = mostrar ? 'text' : 'password';
    b.textContent = mostrar ? '🙈' : '👁';
    b.setAttribute('aria-label', mostrar ? 'Ocultar contraseña' : 'Mostrar contraseña');
  };
});

// ---------- Login ----------
function initLogin() {
  const tokGuardado = Auth.cargar();
  // 5.99.446 · Antes, con un token guardado, se mostraba la app de una vez y solo se sabía que la
  // sesión ya no servía cuando algo fallaba más adelante (a veces tardaba, a veces ni se notaba si
  // esa pantalla no hacía ninguna llamada todavía). Ahora se valida el token contra el servidor ANTES
  // de mostrar nada: si venció o ya no sirve, se ve el login de inmediato (api() ya dispara
  // sesionExpirada() sola); si es válido, se entra igual que antes.
  if (tokGuardado) {
    $('#login').classList.add('oculto');
    api('ping').then(() => mostrarApp()).catch(() => {});
    return;
  }
  $('#login').classList.remove('oculto');

  $('#linkClaveMaestra').onclick = (e) => { e.preventDefault(); $('#loginUsuario').classList.add('oculto'); $('#loginMaestra').classList.remove('oculto'); };
  $('#linkUsuario').onclick = (e) => { e.preventDefault(); $('#loginMaestra').classList.add('oculto'); $('#loginUsuario').classList.remove('oculto'); };

  // Usuario + contraseña (el modo normal, una vez configurado en la pestaña Seguridad).
  $('#btnEntrar').onclick = async () => {
    const usuario = $('#inUsuario').value.trim(), clave = $('#inClave').value;
    const recordar = $('#inRemember').checked;
    if (!usuario || !clave) return;
    $('#loginErr').classList.add('oculto');
    try {
      const r = await fetch(CONTROL_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ a: 'dev_login', usuario, clave }) });
      const data = await r.json().catch(() => null);
      if (!data || data.ok === false) throw new Error((data && data.error === 'usuario_o_clave') ? 'Usuario o contraseña incorrectos.' : ((data && data.error) || ('HTTP ' + r.status)));
      Auth.guardar(data.token, recordar);
      mostrarApp();
    } catch (e) {
      $('#loginErr').textContent = 'No se pudo entrar: ' + e.message;
      $('#loginErr').classList.remove('oculto');
    }
  };
  $('#inClave').addEventListener('keydown', e => { if (e.key === 'Enter') $('#btnEntrar').click(); });

  // Clave maestra (solo para la primera vez, o para crear/cambiar el usuario en Seguridad).
  $('#btnEntrarMaestra').onclick = async () => {
    const tok = $('#inToken').value.trim();
    const recordar = $('#inRemember2').checked;
    if (!tok) return;
    Auth.guardar(tok, recordar);
    $('#loginErrMaestra').classList.add('oculto');
    try {
      await api('ping');
      mostrarApp();
    } catch (e) {
      Auth.salir();
      $('#loginErrMaestra').textContent = 'No se pudo entrar: ' + e.message;
      $('#loginErrMaestra').classList.remove('oculto');
    }
  };
  $('#inToken').addEventListener('keydown', e => { if (e.key === 'Enter') $('#btnEntrarMaestra').click(); });
}

function mostrarApp() {
  $('#login').classList.add('oculto');
  $('#app').classList.remove('oculto');
  initTabs();
  cargarTodo();
}

// ---------- Tabs ----------
function initTabs() {
  $$('.tab[data-tab]').forEach(btn => btn.onclick = () => {
    $$('.tab[data-tab]').forEach(b => b.classList.remove('activo'));
    btn.classList.add('activo');
    $$('.vista').forEach(v => v.classList.add('oculto'));
    $('#vista' + cap(btn.dataset.tab)).classList.remove('oculto');
    // 5.99.463 · si la pestaña elegida vive dentro de «☰ Más», ese botón también se marca activo
    // y el desplegable se cierra, para no tapar la vista recién abierta.
    const dentroDeMas = $('#tabMasPanel') && $('#tabMasPanel').contains(btn);
    $('#btnTabMas') && $('#btnTabMas').classList.toggle('activo', !!dentroDeMas);
    $('#tabMasPanel') && $('#tabMasPanel').classList.add('oculto');
  });
  if ($('#btnTabMas')) {
    $('#btnTabMas').onclick = (ev) => {
      ev.stopPropagation();
      const panel = $('#tabMasPanel'), abierto = panel.classList.toggle('oculto') === false;
      if (abierto) posicionarFlotante(panel, $('#btnTabMas'));
    };
    document.addEventListener('click', (ev) => {
      const panel = $('#tabMasPanel'); if (!panel || panel.classList.contains('oculto')) return;
      if (!$('#tabMas').contains(ev.target)) panel.classList.add('oculto');
    });
  }
  $('#btnRefrescar').onclick = cargarTodo;
  $('#btnSalir').onclick = () => { api('dev_logout').catch(() => {}); Auth.salir(); location.reload(); };
  initTema();
  initPlanes();
  initMantenimiento();
  $('#filtroLic').addEventListener('input', renderLicencias);
  if ($('#filtroLicFree')) $('#filtroLicFree').addEventListener('input', renderLicenciasFree);
  if ($('#filtroGoogle')) $('#filtroGoogle').addEventListener('input', renderGoogle);
  $('#btnSegGuardar').onclick = async () => {
    const usuario = $('#segUsuario').value.trim(), clave = $('#segClave').value;
    $('#segMsg').textContent = '';
    if (!usuario || clave.length < 10) { $('#segMsg').textContent = 'La contraseña debe tener al menos 10 caracteres.'; return; }
    try {
      await api('dev_set_login', { usuario, clave });
      $('#segMsg').textContent = 'Listo. Desde ahora entra con usuario "' + usuario + '" y esa contraseña (ya no con la clave maestra).';
    } catch (e) {
      $('#segMsg').textContent = e.message === 'clave_incorrecta'
        ? 'Esto solo funciona si entraste con la clave maestra (no con usuario/contraseña). Cierra sesión y vuelve a entrar con "clave maestra".'
        : 'Error: ' + e.message;
    }
  };
  // 5.99.476 · correo de prueba (antes solo existía en la consola local del desarrollador, con una
  // dirección/clave propia del servicio viejo de Apps Script); aquí reutiliza el mismo servicio de
  // correo ya configurado (correo-relay/Resend) — no pide URL ni clave, solo el destino.
  $('#btnMlTest').onclick = async () => {
    const to = $('#mlTo').value.trim();
    $('#mlMsg').textContent = '';
    if (!to) { $('#mlMsg').textContent = 'Escribe un correo destino.'; return; }
    try { await api('mail_test', { to }); $('#mlMsg').textContent = '✔ Enviado. Revisa la bandeja (y spam) de ' + to + '.'; }
    catch (e) { $('#mlMsg').textContent = 'Error: ' + e.message; }
  };
  // 5.99.476 · WhatsApp de ventas/soporte, portado de S.adm.sales (consola local de la extensión)
  cargarVentasSoporte();
  $('#btnVsGuardar').onclick = async () => {
    const vs = {
      whatsapp: $('#vsWa').value.trim(), url: $('#vsUrl').value.trim(), text: $('#vsTx').value.trim(),
      sup: { on: $('#vsSupOn').checked, whatsapp: $('#vsSupWa').value.trim(), text: $('#vsSupTx').value.trim() },
    };
    $('#vsMsg').textContent = '';
    try { await api('vs_set', { vs }); $('#vsMsg').textContent = '✔ Guardado.'; }
    catch (e) { $('#vsMsg').textContent = 'Error: ' + e.message; }
  };
  $('#btnErrBorrarTodos').onclick = async () => {
    const ok = await confirmar('Borrar todos los errores', '¿Seguro? Esto limpia el historial de errores reportados.');
    if (!ok) return;
    await api('errores_borrar', { todos: true });
    toast('Errores borrados.');
    cargarErrores();
  };
}
function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
async function cargarVentasSoporte() {
  try {
    const r = await api('vs_get'); const vs = r.vs || {}, sp = vs.sup || {};
    $('#vsWa').value = vs.whatsapp || ''; $('#vsUrl').value = vs.url || ''; $('#vsTx').value = vs.text || '';
    $('#vsSupOn').checked = sp.on !== false; $('#vsSupWa').value = sp.whatsapp || ''; $('#vsSupTx').value = sp.text || '';
  } catch (e) { /* se deja vacío si aún no se ha configurado nunca */ }
}

// ---------- Tema (oscuro / claro / automático, igual que en la extensión) ----------
function temaEfectivo(p) { return p === 'auto' ? (matchMedia('(prefers-color-scheme: light)').matches ? 'claro' : 'oscuro') : p; }
function temaEtiqueta(p) { return p === 'auto' ? '🌓 Automático' : p === 'claro' ? '☀️ Claro' : '🌙 Oscuro'; }
function initTema() {
  const btn = $('#btnTema');
  let pref = localStorage.getItem('wba_tema') || 'auto';
  const aplicar = () => { document.documentElement.setAttribute('data-tema', temaEfectivo(pref)); btn.textContent = temaEtiqueta(pref); };
  aplicar();
  btn.onclick = () => { pref = pref === 'oscuro' ? 'claro' : pref === 'claro' ? 'auto' : 'oscuro'; localStorage.setItem('wba_tema', pref); aplicar(); };
  matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => { if (pref === 'auto') aplicar(); });
}

async function cargarTodo() {
  cargarEmpresas();
  cargarLicencias();
  cargarErrores();
  cargarInstaladores();
  cargarSolicitudes();
  cargarAvisoEstado();
  cargarLicenciasFree();
  cargarCampana();
  cargarGoogle();
}

// ---------- Campana de notificaciones ----------
const ETIQUETA_CAMPANA_TAB = { numreq: 'solicitudes', bajareq: 'solicitudes', actreq: 'solicitudes', modreq: 'solicitudes', error: 'errores' };
async function cargarCampana() {
  try {
    const r = await api('notif_resumen');
    const items = r.items || [];
    const badge = $('#campanaBadge');
    if (items.length) { badge.textContent = items.length > 99 ? '99+' : items.length; badge.classList.remove('oculto'); }
    else badge.classList.add('oculto');
    const cont = $('#campanaLista'); cont.innerHTML = '';
    if (!items.length) { cont.innerHTML = '<p class="sm mut" style="margin:10px;">Sin novedades.</p>'; return; }
    items.forEach(it => {
      const div = document.createElement('div'); div.className = 'campana-item';
      const fecha = it.fecha ? new Date(it.fecha).toLocaleString('es-CO', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
      div.innerHTML = `<p>${esc(it.mensaje)}</p><span class="sm mut">${fecha}</span>`;
      div.onclick = () => {
        $('#campanaPanel').classList.add('oculto');
        if (it.tipo === 'inactividad_30d') {
          api('notif_resolver', { id: it.id }).then(() => cargarCampana()).catch(() => {});
          $('[data-tab="licencias"]').click();
          if (it.lic) setTimeout(() => { $('#filtroLic').value = it.lic; renderLicencias(); }, 150);
        } else {
          const tab = ETIQUETA_CAMPANA_TAB[it.tipo]; if (tab) $(`[data-tab="${tab}"]`).click();
        }
      };
      cont.appendChild(div);
    });
  } catch (e) { $('#campanaLista').innerHTML = '<p class="sm mut" style="margin:10px;">Error: ' + esc(e.message) + '</p>'; }
}
$('#btnCampana').onclick = (ev) => {
  ev.stopPropagation();
  const panel = $('#campanaPanel'), abierto = panel.classList.toggle('oculto') === false;
  if (abierto) posicionarFlotante(panel, $('#btnCampana'));
};
document.addEventListener('click', (ev) => {
  const cont = $('#campanaCont');
  if (cont && !cont.contains(ev.target)) $('#campanaPanel').classList.add('oculto');
});

// ---------- Licencias Free (números conectados sin ninguna licencia creada) ----------
let LICENCIAS_FREE = [];
async function cargarLicenciasFree() {
  try {
    const r = await api('list_free');
    LICENCIAS_FREE = r.rows || [];
    $('#licenciasFreeEstado').textContent = LICENCIAS_FREE.length + (LICENCIAS_FREE.length === 1 ? ' número' : ' números') + ' en versión gratuita';
    renderLicenciasFree();
  } catch (e) { $('#licenciasFreeEstado').textContent = 'Error: ' + e.message; }
}
function renderLicenciasFree() {
  const filtro = $('#filtroLicFree') ? ($('#filtroLicFree').value || '') : '';
  const rows = LICENCIAS_FREE.filter(l => coincide(filtro, [l.p, l.n]));
  const cont = $('#licenciasFreeLista'); cont.innerHTML = '';
  {
    rows.forEach(l => {
      const div = document.createElement('div'); div.className = 'tj';
      div.innerHTML = `
        <h3>${l.n ? esc(l.n) : (l.p ? '+' + esc(l.p) : 'Sin nombre')}</h3>
        <div class="fila"><span>Número</span><b>${l.p ? '+' + esc(l.p) : '—'}</b></div>
        <div class="fila"><span>Versión</span><b>${l.v ? esc(l.v) : '—'}</b></div>
        <div class="fila"><span>Primera conexión</span><b>${fecha(l.first)}</b></div>
        <div class="fila"><span>Última conexión</span><b>${fecha(l.last)}</b></div>
        <div class="fila"><span>Veces visto</span><b>${l.c || 1}</b></div>
        <div class="acciones">
          ${l.p ? `<button class="btn btn-chico btn-tenue" data-freeborrar="${l.p}" title="Quita este número de la lista. Si se vuelve a conectar sin licencia, vuelve a aparecer.">Eliminar del historial</button>` : ''}
          ${l.p ? `<button class="btn btn-chico btn-peligro" data-freebloq="${l.p}" title="Quita este número de la lista Y le bloquea la versión gratuita para siempre: aunque reinstale, no podrá volver a usar la prueba gratis.">Bloquear prueba gratis</button>` : ''}
        </div>`;
      cont.appendChild(div);
    });
    if (!rows.length) cont.innerHTML = '<p class="sm mut">' + (filtro ? 'Ningún número coincide con la búsqueda.' : 'No hay números en versión gratuita por ahora.') + '</p>';
  }
  $$('[data-freeborrar]', cont).forEach(b => b.onclick = async () => {
    const ok = await confirmar('Eliminar del historial', `¿Quitar el número <b>+${esc(b.dataset.freeborrar)}</b> de «Licencias Free»? Si se conecta otra vez sin licencia, vuelve a aparecer como nuevo.`);
    if (!ok) return;
    try { await api('free_borrar', { numero: b.dataset.freeborrar }); toast('Eliminado del historial.'); cargarLicenciasFree(); } catch (e) { toast('Error: ' + e.message); }
  });
  $$('[data-freebloq]', cont).forEach(b => b.onclick = async () => {
    const ok = await confirmar('Bloquear prueba gratis', `¿Bloquear para siempre la versión gratuita del número <b>+${esc(b.dataset.freebloq)}</b>? Aunque reinstale WB_Send, no podrá volver a usarla sin una licencia.`);
    if (!ok) return;
    try { await api('free_bloquear', { numero: b.dataset.freebloq }); toast('Número bloqueado y quitado del historial.'); cargarLicenciasFree(); } catch (e) { toast('Error: ' + e.message); }
  });
}

// ---------- Google Calendario / Contactos: listado de conexiones por línea (5.99.477) ----------
// Antes solo visible en la consola de desarrollador local de la extensión; la sincronía en sí
// ya corría 100% en Supabase (edge function google-oauth) desde una migración anterior — esto
// es solo la pantalla para verla y poder revocar una conexión desde el Dashboard.
let GOOGLE_CONEXIONES = [];
async function cargarGoogle() {
  try {
    const r = await api('google_list');
    GOOGLE_CONEXIONES = r.conexiones || [];
    const activas = GOOGLE_CONEXIONES.filter(c => c.activo).length;
    $('#googleEstado').textContent = activas + (activas === 1 ? ' conexión activa' : ' conexiones activas') + ' de ' + GOOGLE_CONEXIONES.length;
    renderGoogle();
  } catch (e) { $('#googleEstado').textContent = 'Error: ' + e.message; }
}
function renderGoogle() {
  const filtro = $('#filtroGoogle') ? ($('#filtroGoogle').value || '') : '';
  const rows = GOOGLE_CONEXIONES.filter(c => coincide(filtro, [c.correo, c.numero_linea, c.nombre_linea, c.empresa]));
  const cont = $('#googleLista'); cont.innerHTML = '';
  rows.forEach(c => {
    const div = document.createElement('div'); div.className = 'tj';
    div.innerHTML = `
      <h3>${esc(c.correo || 'Sin correo')} ${c.activo ? '<span class="badge badge-activa">activa</span>' : '<span class="badge badge-revocada">revocada</span>'}</h3>
      <div class="fila"><span>Línea</span><b>${c.numero_linea ? '+' + esc(c.numero_linea) : '—'}</b></div>
      <div class="fila"><span>Nombre</span><b>${c.nombre_linea ? esc(c.nombre_linea) : '—'}</b></div>
      <div class="fila"><span>Empresa</span><b>${c.empresa ? esc(c.empresa) : '(individual)'}</b></div>
      <div class="fila"><span>Conectada</span><b>${fecha(c.creado_en)}</b></div>
      ${c.revocado_en ? `<div class="fila"><span>Revocada</span><b>${fecha(c.revocado_en)}</b></div>` : ''}
      <div class="acciones">
        ${c.activo ? `<button class="btn btn-chico btn-peligro" data-grevoke="${c.id}">Revocar conexión</button>` : ''}
      </div>`;
    cont.appendChild(div);
  });
  if (!rows.length) cont.innerHTML = '<p class="sm mut">' + (filtro ? 'Ninguna conexión coincide con la búsqueda.' : 'Todavía ninguna línea ha conectado su cuenta de Google.') + '</p>';
  $$('[data-grevoke]', cont).forEach(b => b.onclick = async () => {
    const ok = await confirmar('Revocar conexión', '¿Revocar esta conexión de Google? La línea dejará de sincronizar Calendario/Contactos hasta que vuelva a conectarse.');
    if (!ok) return;
    try { await api('google_revoke', { id: b.dataset.grevoke }); toast('Conexión revocada.'); cargarGoogle(); } catch (e) { toast('Error: ' + e.message); }
  });
}

// ---------- Solicitudes (activación de número nuevo, cambio de número, baja, módulo) ----------
async function cargarSolicitudes() {
  cargarSolActivacion();
  cargarSolNumero();
  cargarSolBaja();
  cargarSolModulo();
}
async function cargarSolActivacion() {
  const cont = $('#solActivacionLista'); try {
    const r = await api('actreq_lista'); const rows = (r.rows || []).filter(x => x.estado !== 'atendida');
    cont.innerHTML = rows.length ? '' : '<p class="estado-carga">Sin solicitudes pendientes.</p>';
    rows.forEach(s => {
      const div = document.createElement('div'); div.className = 'tj';
      div.innerHTML = `
        <h3>${s.nombre || s.numero_linea}</h3>
        <div class="fila"><span>Número</span><b>+${s.numero_linea}</b></div>
        <div class="fila"><span>Tipo</span><b>${s.tipo || '—'}</b></div>
        ${s.nota ? `<div class="fila"><span>Nota</span><b>${s.nota}</b></div>` : ''}
        <div class="fila"><span>Pedida</span><b>${fecha(s.creado_en)}</b></div>
        <div class="tj-acciones"><button class="btn btn-chico" data-at="${s.id}">Marcar atendida</button></div>`;
      cont.appendChild(div);
    });
    $$('[data-at]', cont).forEach(b => b.onclick = async () => {
      const ok = await confirmar('Marcar atendida', 'Esto solo quita la solicitud de la lista. Si ya creaste o activaste la licencia de esta empresa con este número, continúa.');
      if (!ok) return;
      try { await api('actreq_borrar', { id: b.dataset.at }); toast('Marcada como atendida.'); cargarSolActivacion(); } catch (e) { toast('Error: ' + e.message); }
    });
  } catch (e) { cont.innerHTML = '<p class="estado-carga">Error: ' + e.message + '</p>'; }
}
async function cargarSolNumero() {
  const cont = $('#solNumeroLista'); try {
    const r = await api('numreq_lista'); const rows = (r.rows || []).filter(x => x.estado === 'pendiente' || !x.estado);
    cont.innerHTML = rows.length ? '' : '<p class="estado-carga">Sin solicitudes pendientes.</p>';
    rows.forEach(s => {
      const div = document.createElement('div'); div.className = 'tj';
      div.innerHTML = `
        <h3>${s.quien || 'Solicitud'}</h3>
        <div class="fila"><span>Número actual</span><b>+${s.numero_actual || '—'}</b></div>
        <div class="fila"><span>Número nuevo</span><b>+${s.numero_nuevo}</b></div>
        ${s.motivo ? `<div class="fila"><span>Motivo</span><b>${s.motivo}</b></div>` : ''}
        <div class="fila"><span>Pedida</span><b>${fecha(s.creado_en)}</b></div>
        <div class="tj-acciones">
          <button class="btn btn-chico" data-ok="${s.id}">Aprobar</button>
          <button class="btn btn-chico btn-peligro" data-no="${s.id}">Rechazar</button>
        </div>`;
      cont.appendChild(div);
    });
    $$('[data-ok]', cont).forEach(b => b.onclick = async () => {
      try { await api('numreq_res', { id: b.dataset.ok, ok: true }); toast('Número actualizado.'); cargarSolNumero(); cargarLicencias(); } catch (e) { toast('Error: ' + e.message); }
    });
    $$('[data-no]', cont).forEach(b => b.onclick = async () => {
      const ok = await confirmar('Rechazar solicitud', '¿Rechazar este cambio de número?'); if (!ok) return;
      try { await api('numreq_res', { id: b.dataset.no, ok: false }); toast('Rechazada.'); cargarSolNumero(); } catch (e) { toast('Error: ' + e.message); }
    });
  } catch (e) { cont.innerHTML = '<p class="estado-carga">Error: ' + e.message + '</p>'; }
}
async function cargarSolBaja() {
  const cont = $('#solBajaLista'); try {
    const r = await api('bajareq_lista'); const rows = (r.rows || []).filter(x => x.estado === 'pendiente' || !x.estado);
    cont.innerHTML = rows.length ? '' : '<p class="estado-carga">Sin solicitudes pendientes.</p>';
    rows.forEach(s => {
      const div = document.createElement('div'); div.className = 'tj';
      div.innerHTML = `
        <h3>${s.nombre || s.empresa}</h3>
        <div class="fila"><span>Empresa</span><b>${s.empresa}</b></div>
        <div class="fila"><span>Quién pide</span><b>${s.quien || '—'}</b></div>
        ${s.motivo ? `<div class="fila"><span>Motivo</span><b>${s.motivo}</b></div>` : ''}
        <div class="fila"><span>Vence en</span><b>${s.dias_restantes ?? '—'} días</b></div>
        <div class="tj-acciones">
          <button class="btn btn-chico" data-ok="${s.id}">Aprobar</button>
          <button class="btn btn-chico btn-peligro" data-no="${s.id}">Rechazar</button>
        </div>`;
      cont.appendChild(div);
    });
    $$('[data-ok]', cont).forEach(b => b.onclick = async () => {
      const ok = await confirmar('Aprobar baja', 'Esto solo marca la solicitud como aprobada: recuerda suspender o revocar las licencias de la empresa en la pestaña Empresas/Licencias.');
      if (!ok) return;
      try { await api('bajareq_resolver', { id: b.dataset.ok, ok: true }); toast('Aprobada.'); cargarSolBaja(); } catch (e) { toast('Error: ' + e.message); }
    });
    $$('[data-no]', cont).forEach(b => b.onclick = async () => {
      try { await api('bajareq_resolver', { id: b.dataset.no, ok: false }); toast('Rechazada.'); cargarSolBaja(); } catch (e) { toast('Error: ' + e.message); }
    });
  } catch (e) { cont.innerHTML = '<p class="estado-carga">Error: ' + e.message + '</p>'; }
}
async function cargarSolModulo() {
  const cont = $('#solModuloLista'); try {
    const r = await api('modreq_lista'); const rows = r.rows || [];
    cont.innerHTML = rows.length ? '' : '<p class="estado-carga">Sin solicitudes pendientes.</p>';
    rows.forEach(s => {
      const div = document.createElement('div'); div.className = 'tj';
      div.innerHTML = `
        <h3>${s.etiqueta || s.modulo}</h3>
        <div class="fila"><span>Quién pide</span><b>${s.quien || '—'}</b></div>
        <div class="fila"><span>Pedida</span><b>${fecha(s.creado_en)}</b></div>
        <div class="tj-acciones"><button class="btn btn-chico" data-at="${s.id}">Marcar atendida</button></div>`;
      cont.appendChild(div);
    });
    $$('[data-at]', cont).forEach(b => b.onclick = async () => {
      try { await api('modreq_borrar', { id: b.dataset.at }); toast('Marcada como atendida.'); cargarSolModulo(); } catch (e) { toast('Error: ' + e.message); }
    });
  } catch (e) { cont.innerHTML = '<p class="estado-carga">Error: ' + e.message + '</p>'; }
}

// ---------- Empresas ----------
let EMPRESAS = [];
async function cargarEmpresas() {
  $('#empresasEstado').textContent = 'Cargando…';
  try {
    const r = await api('cupo');
    EMPRESAS = r.empresas || [];
    $('#empresasEstado').textContent = EMPRESAS.length + ' empresas';
    renderEmpresas();
  } catch (e) { $('#empresasEstado').textContent = 'Error: ' + e.message; }
}
function renderEmpresas() {
  const cont = $('#empresasLista'); cont.innerHTML = '';
  EMPRESAS.forEach(e => {
    const baja = e.estado && e.estado !== 'activa';
    const div = document.createElement('div'); div.className = 'tj' + (baja ? ' tj-baja' : '');
    div.innerHTML = `
      <h3>${e.nombre || e.emp} ${baja ? '<span class="badge badge-revocada">dada de baja</span>' : ''}</h3>
      <div class="fila"><span>Código</span><b>${e.emp}</b></div>
      <div class="fila"><span>Asesores activos</span><b>${e.activas} / ${e.lim}</b> ${e.sobreLimite ? '<span class="badge badge-suspendida">sobre cupo</span>' : ''}</div>
      <div class="fila"><span>Ventana</span><b>${e.vent === 0 ? 'sin límite' : e.vent + ' días'}</b></div>
      <div class="tj-acciones">
        <button class="btn btn-chico" data-ver="${e.emp}">Ver detalle</button>
        <button class="btn btn-chico" data-lic="${e.emp}">+ Licencia</button>
        <button class="btn btn-chico" data-admlin="${e.emp}">Línea del administrador</button>
        <button class="btn btn-chico" data-plan="${e.emp}">Editar plan</button>
        <button class="btn btn-chico btn-tenue" data-iagcemp="${e.emp}">IA / Google (empresa)</button>
        <button class="btn btn-chico btn-tenue" data-eval="${e.emp}">Evaluaciones</button>
        <button class="btn btn-chico btn-tenue" data-ent="${e.emp}">Mensaje de entrega</button>
        <button class="btn btn-chico btn-tenue" data-rev="${e.emp}" title="Bloquea (o desbloquea) de un golpe TODAS las líneas activas de esta empresa, sin tocar sus licencias ni su cupo. Se revierte con «Reactivar».">${baja ? 'Reactivar empresa' : 'Suspender empresa'}</button>
        <button class="btn btn-chico btn-peligro" data-borrar="${e.emp}" title="Baja total: revoca certificado y licencias (liberando sus puestos), y permite dejar días de prueba gratuita para sus usuarios. También funciona si ya estaba dada de baja, para borrarla del todo.">${baja ? 'Eliminar definitivamente' : 'Eliminar empresa'}</button>
      </div>`;
    cont.appendChild(div);
  });
  $$('[data-ver]', cont).forEach(b => b.onclick = () => verEmpresa(b.dataset.ver));
  $$('[data-lic]', cont).forEach(b => b.onclick = () => altaLicencia(b.dataset.lic));
  $$('[data-admlin]', cont).forEach(b => b.onclick = () => altaLineaAdmin(b.dataset.admlin));
  $$('[data-plan]', cont).forEach(b => b.onclick = () => editarPlanEmpresa(b.dataset.plan));
  $$('[data-iagcemp]', cont).forEach(b => b.onclick = async () => {
    const emp = b.dataset.iagcemp;
    let lics; try { lics = (await api('emp_lics', { emp })).licencias || []; } catch (e) { toast('Error: ' + e.message); return; }
    const numeros = lics.map(l => l.numero_informado).filter(Boolean);
    ajustarIaGc(numeros, 'empresa ' + emp);
  });
  $$('[data-eval]', cont).forEach(b => b.onclick = () => verEvaluaciones(b.dataset.eval));
  $$('[data-ent]', cont).forEach(b => b.onclick = () => verEntrega(b.dataset.ent));
  $$('[data-rev]', cont).forEach(b => b.onclick = async () => {
    const emp = b.dataset.rev;
    const estaSuspendida = EMPRESAS.find(e => e.emp === emp)?.estado !== 'activa';
    const on = !estaSuspendida; // on=true → vamos a suspender; on=false → vamos a reactivar
    const ok = await confirmar(on ? 'Suspender empresa' : 'Reactivar empresa', on
      ? `<p>Vas a suspender <b>${esc(emp)}</b>: se bloquean de un golpe TODAS sus líneas activas (dejan de poder usar WB_Send hasta que reactives). Sus licencias y su cupo NO se tocan: esto es reversible con «Reactivar».</p>
         <label>Mensaje que verán sus usuarios bloqueados (opcional)<input id="fRevMsg" type="text" placeholder="Esta empresa fue suspendida. Contacta a tu proveedor."></label>`
      : `<p>Vas a reactivar <b>${esc(emp)}</b>: se desbloquean sus líneas activas. Si alguna licencia fue eliminada aparte (con «Eliminar empresa»/«Eliminar licencia»), esto NO la restaura: solo quita el bloqueo de suspensión.</p>`);
    if (!ok) return;
    const msg = on && $('#fRevMsg') ? $('#fRevMsg').value.trim() : '';
    try {
      const r = await api('emp_rev', { emp, on, msg });
      toast((on ? 'Empresa suspendida' : 'Empresa reactivada') + ': ' + r.lineas + ' línea(s)' + (r.fallidas && r.fallidas.length ? ', ' + r.fallidas.length + ' con error' : '') + '.');
      cargarEmpresas();
    } catch (e) { toast('Error: ' + e.message); }
  });
  $$('[data-borrar]', cont).forEach(b => b.onclick = async () => {
    const yaDeBaja = EMPRESAS.find(e => e.emp === b.dataset.borrar)?.estado !== 'activa';
    const ok = await confirmar('Eliminar empresa', `
      ${yaDeBaja ? '<p><b>Esta empresa ya estaba dada de baja.</b> Puedes repetir la acción para borrarla por completo de la base.</p>' : ''}
      <p>Vas a dar de baja total <b>${esc(b.dataset.borrar)}</b>: se revoca su certificado y sus licencias quedan sin efecto (liberando sus puestos).</p>
      <label>Días de prueba gratuita que se les deja a sus usuarios (0 = ninguno; si no les dejas días, quedan bloqueados para volver a usar la versión gratuita)<input id="fBorrarDias" type="text" value="0"></label>
      <label><input id="fBorrarRegistro" type="checkbox" checked> Dejar un registro histórico (suspendida, visible en la lista)</label>
      <p class="sm mut" style="margin:4px 0 0">Si desmarcas esto, se borra TODO de la base (la empresa y sus licencias): no queda listada en ningún lado. No se puede deshacer.</p>`);
    if (!ok) return;
    const dias = Math.max(0, Math.min(365, parseInt($('#fBorrarDias') ? $('#fBorrarDias').value : 0, 10) || 0));
    const dejar_registro = $('#fBorrarRegistro') ? $('#fBorrarRegistro').checked : true;
    try {
      const r = await api('emp_borrar', { emp: b.dataset.borrar, dias, dejar_registro });
      toast((r.borradoTotal ? 'Empresa y licencias borradas por completo' : 'Empresa dada de baja') + (dias ? ' (' + dias + ' días de prueba para sus usuarios)' : '') + '.');
      cargarEmpresas();
    } catch (e) { toast('Error: ' + e.message); }
  });
}
// 5.99.464 · fecha AAAA-MM-DD sumando N meses a hoy (para calcular el vencimiento sugerido al elegir un plan)
function fechaMasMeses(n) {
  const d = new Date(); d.setMonth(d.getMonth() + (Number(n) || 0));
  return d.toISOString().slice(0, 10);
}
// 5.99.467 · muestra una fecha guardada como AAAA-MM-DD en formato día/mes/año, para lectura (los
// campos donde SE ESCRIBE una fecha usan <input type="date">: el navegador ya la muestra y la deja
// escribir en día/mes/año según el idioma del equipo, y por dentro sigue viajando en AAAA-MM-DD,
// que es el formato que ya esperan la base de datos y el resto del código).
function fechaSolo(iso) {
  if (!iso) return '—';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso)); if (!m) return iso;
  return `${m[3]}/${m[2]}/${m[1]}`;
}
// 5.99.467 · genera el código interno de la empresa automáticamente a partir del Nombre, en vez de
// pedirle al desarrollador que lo invente: quita acentos/espacios, deja solo letras y números, y le
// agrega un sufijo aleatorio corto para que nunca choque con uno ya existente (se recalcula contra
// la lista de empresas ya cargada en EMPRESAS, sin tener que preguntarle al servidor).
function codigoDesdeNombre(nombre) {
  const base = String(nombre || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 10) || 'EMP';
  const usados = new Set((EMPRESAS || []).map(e => e.emp));
  for (let i = 0; i < 20; i++) {
    const suf = Math.random().toString(36).slice(2, 6).toUpperCase();
    const cod = (base + '-' + suf).slice(0, 16);
    if (!usados.has(cod)) return cod;
  }
  return (base + '-' + Date.now().toString(36).toUpperCase()).slice(0, 16);
}
$('#btnEmpNueva').onclick = async () => {
  const pk = clavesPlanesOrdenadas().filter(k => PLANES[k].activo !== false);
  const opcionesPlan = `<option value="">— Sin plan (lo asignas después) —</option>` + pk.map(k => `<option value="${k}">${PLANES[k].label || k}</option>`).join('');
  // 5.99.480 · la creación ahora SÍ pide de una vez cuál va a ser la línea administradora (y puede
  // dejar hasta 3 asesores ya cargados, con rol fijo de asesor): antes, crear la empresa no generaba
  // ninguna licencia y había que acordarse de ir aparte a "Línea del administrador" — el paso que
  // fallaba en silencio porque además pedía un "Secreto" inventado a mano (ya eliminado).
  const ok = await confirmar('Nueva empresa', `
    <label>Nombre<input id="fEmpNom" type="text" maxlength="120"></label>
    <label>Código de empresa (automático)<input id="fEmpCod" type="text" maxlength="16" readonly style="opacity:.75" value="${codigoDesdeNombre('')}"></label>
    <p class="sm mut" style="margin:-6px 0 6px">Identificador único e interno de la empresa (no lo ve el cliente); lo genera el Dashboard solo, a partir del Nombre, y queda listo para usarse apenas confirmes. Une sus licencias, su clave y su certificado.</p>
    <label>Límite de asesores (cupo: cuántas licencias puede repartir esta empresa)<input id="fEmpLim" type="text" value="10"></label>
    <label>Ventana de actividad (días)<input id="fEmpVent" type="text" value="30"></label>
    <p class="sm mut" style="margin:-6px 0 6px">Cuántos días sin reportarse debe pasar una línea para contarla como inactiva y liberar su puesto. <b>0 = sin límite</b> (ninguna línea de esta empresa se libera sola por inactividad).</p>
    <label>Plan<select id="fEmpPlan">${opcionesPlan}</select></label>
    <label>Vencimiento<input id="fEmpVenc" type="date"></label>
    <p class="sm mut" style="margin:-6px 0 0">Al elegir un plan se calcula solo (hoy + los meses que dura ese plan); puedes ajustarlo a mano.</p>
    <hr style="border-color:var(--borde);margin:10px 0">
    <label>Número de WhatsApp del administrador (rol fijo: Administrador; opcional — déjalo vacío si aún no lo sabes)<input id="fEmpAdmP" type="text" placeholder="573001234567"></label>
    <p class="sm mut" style="margin:-6px 0 6px">Esta línea queda creada de una vez con rol de Administrador. Si no sabes el número todavía, se genera una clave corta para que él mismo conecte su línea después.</p>
    <p class="sm mut" style="margin:6px 0 2px"><b>Asesores iniciales (opcional, rol: Asesor)</b> — puedes agregar más después con «+ Licencia» en la ficha de la empresa.</p>
    <label>Asesor 1 — nombre<input id="fEmpAs1n" type="text" maxlength="120"></label>
    <label>Asesor 1 — número (opcional)<input id="fEmpAs1p" type="text" placeholder="573001234567"></label>
    <label>Asesor 2 — nombre<input id="fEmpAs2n" type="text" maxlength="120"></label>
    <label>Asesor 2 — número (opcional)<input id="fEmpAs2p" type="text" placeholder="573001234567"></label>
    <label>Asesor 3 — nombre<input id="fEmpAs3n" type="text" maxlength="120"></label>
    <label>Asesor 3 — número (opcional)<input id="fEmpAs3p" type="text" placeholder="573001234567"></label>
  `);
  if (!ok) return;
  const emp = $('#fEmpCod').value.trim();
  if (!/^[A-Za-z0-9_-]{3,16}$/.test(emp)) { toast('No se pudo generar un código de empresa válido; escribe un Nombre y vuelve a intentar.'); return; }
  const body = { emp, nom: $('#fEmpNom').value.trim() || emp, lim: Number($('#fEmpLim').value) || 10, vent: Math.max(0, parseInt($('#fEmpVent').value, 10) || 0) };
  const plan = $('#fEmpPlan').value;
  if (plan) { body.plan = plan; body.plan_etiqueta = PLANES[plan].label || plan; body.modulos_apagados = PLANES[plan].x || []; body.meses_por_licencia = PLANES[plan].months || 1; }
  const venc = $('#fEmpVenc').value.trim(); if (venc) body.vencimiento = venc;
  const admP = $('#fEmpAdmP').value.replace(/\D/g, '');
  const asesores = [1, 2, 3].map(n => ({
    nombre: ($('#fEmpAs' + n + 'n').value || '').trim(),
    p: ($('#fEmpAs' + n + 'p').value || '').replace(/\D/g, ''),
  })).filter(a => a.nombre);
  try {
    await api('empresa', body);
    const claves = [];
    try {
      const rAdm = await api('adm_linea', { emp, p: admP || undefined });
      if (rAdm.clave) claves.push({ titulo: 'Administrador', clave: rAdm.clave });
    } catch (e) { toast('Empresa creada, pero la línea de administrador falló: ' + e.message); }
    for (let i = 0; i < asesores.length; i++) {
      const a = asesores[i];
      const id = ('AS-' + emp + '-' + (i + 1)).slice(0, 24);
      try {
        const rAs = await api('reg', { id, emp, p: a.p || undefined, nombre: a.nombre });
        const res = (rAs.resultados || [])[0] || {};
        if (res.clave) claves.push({ titulo: a.nombre + ' (' + id + ')', clave: res.clave });
      } catch (e) { toast('Empresa creada, pero "' + a.nombre + '" falló: ' + e.message); }
    }
    cargarEmpresas(); cargarLicencias();
    if (claves.length) await mostrarClaves('Empresa creada: ' + emp, claves);
    else toast('Empresa creada: ' + emp + '.');
  } catch (e) { toast('Error: ' + e.message); }
};
document.addEventListener('input', (ev) => {
  // 5.99.467 · recalcula el código automático en vivo mientras se escribe el Nombre en «Nueva empresa»
  if (ev.target && ev.target.id === 'fEmpNom') {
    const cod = $('#fEmpCod'); if (cod) cod.value = codigoDesdeNombre(ev.target.value);
  }
  // 5.99.480 · calculadora de fecha de vencimiento: "Renovar por (meses)" recalcula el Vencimiento en vivo
  if (ev.target && ev.target.id === 'fPErenovar') {
    const venc = $('#fPEvenc'); const n = parseInt(ev.target.value, 10);
    if (venc && n > 0) venc.value = fechaMasMeses(n);
  }
});
document.addEventListener('change', (ev) => {
  // 5.99.464 · al elegir el plan en «Nueva empresa», calcula el vencimiento sugerido si el campo está vacío
  if (ev.target && ev.target.id === 'fEmpPlan') {
    const venc = $('#fEmpVenc'); const plan = ev.target.value;
    if (venc && !venc.value.trim() && plan && PLANES[plan]) venc.value = fechaMasMeses(PLANES[plan].months || 1);
  }
});

async function altaLicencia(emp) {
  // 5.99.480 · ya no se inventa ningún "Secreto": si no se sabe el número todavía, se genera sola una
  // clave de conexión corta para que el asesor la pegue en su WB_Send (acción "parear") y quede activo.
  const ok = await confirmar('Activar licencia para ' + emp, `
    <label>ID de la licencia (único)<input id="fLicId" type="text" maxlength="24" placeholder="AS-${emp}-01"></label>
    <label>Número de WhatsApp (opcional; con indicativo, solo dígitos)<input id="fLicP" type="text" placeholder="573001234567"></label>
    <p class="sm mut" style="margin:-6px 0 0">Si no escribes el número todavía, se genera una clave corta para compartirle al asesor y que él mismo conecte su línea.</p>
  `);
  if (!ok) return;
  const id = $('#fLicId').value.trim(), p = $('#fLicP').value.replace(/\D/g, '');
  if (!/^[A-Za-z0-9_-]{2,24}$/.test(id)) { toast('El ID de licencia no es válido (2 a 24 letras, números, - o _).'); return; }
  try {
    const r = await api('reg', { id, emp, p: p || undefined });
    const res = (r.resultados || [])[0] || {};
    cargarLicencias();
    if (res.clave) await mostrarClave('Clave de conexión — ' + id, res.clave, `Licencia <b>${esc(id)}</b> creada para <b>${esc(emp)}</b>. Todavía falta que el asesor conecte su número.`);
    else toast('Licencia activada: ' + id + (p ? ' (+' + p + ')' : '') + '.');
  } catch (e) { toast('Error: ' + e.message); }
}

// 5.99.467 · «Crear licencia individual»: licencia suelta para una sola línea, SIN empresa ni cupo
// (gap #2 de la auditoría de paridad con el panel Desarrollador de la extensión, opción A: el
// vencimiento se guarda de verdad en la propia licencia). El ID lo genera el servidor solo.
function codigoLicIndividual() {
  const usados = new Set((LICENCIAS || []).map(l => l.id));
  for (let i = 0; i < 20; i++) {
    const cod = 'IND-' + Math.random().toString(36).slice(2, 10).toUpperCase();
    if (!usados.has(cod)) return cod;
  }
  return 'IND-' + Date.now().toString(36).toUpperCase();
}
$('#btnLicIndividual').onclick = async () => {
  // 5.99.468 · ficha completa: nombre, plan (igual que una empresa) y el código visible antes de
  // confirmar (mismo patrón que «Nueva empresa»); el servidor usa este código si sigue libre, o genera
  // uno propio sin fallar si alguien más lo tomó primero.
  const pk = clavesPlanesOrdenadas().filter(k => PLANES[k].activo !== false);
  const opcionesPlan = `<option value="">— Sin plan (solo la duración de abajo) —</option>` + pk.map(k => `<option value="${k}">${PLANES[k].label || k}</option>`).join('');
  const ok = await confirmar('Crear licencia individual', `
    <label>Nombre o referencia del cliente (opcional)<input id="fIndNom" type="text" maxlength="120"></label>
    <label>Número de WhatsApp (con indicativo, solo dígitos)<input id="fIndP" type="text" placeholder="573001234567"></label>
    <label>Código interno (automático)<input id="fIndCod" type="text" maxlength="20" readonly style="opacity:.75" value="${codigoLicIndividual()}"></label>
    <label>Plan<select id="fIndPlan">${opcionesPlan}</select></label>
    <label>Duración (meses, 1-12)<input id="fIndMeses" type="text" value="1"></label>
    <p class="sm mut" style="margin:-6px 0 0">No pertenece a ninguna empresa ni cuenta contra ningún cupo. Al elegir un plan, la duración se ajusta sola a lo que dura ese plan (puedes cambiarla a mano).</p>
  `);
  if (!ok) return;
  const numero = $('#fIndP').value.replace(/\D/g, '');
  const meses = Math.min(12, Math.max(1, parseInt($('#fIndMeses').value, 10) || 1));
  const nombre = $('#fIndNom').value.trim();
  const idSug = $('#fIndCod').value.trim();
  const plan = $('#fIndPlan').value;
  if (!numero) { toast('Escribe el número.'); return; }
  const body = { numero, meses, id_sugerido: idSug };
  if (nombre) body.nombre = nombre;
  if (plan) { body.plan = plan; body.plan_etiqueta = PLANES[plan].label || plan; }
  try {
    const r = await api('lic_individual', body);
    toast('Licencia individual creada: ' + r.id + ' (vence ' + fechaSolo(r.vencimiento) + ')');
    cargarLicencias();
  } catch (e) { toast('Error: ' + e.message); }
};
document.addEventListener('change', (ev) => {
  // 5.99.468 · al elegir el plan en «Licencia individual», ajusta sola la duración a lo que dura ese plan
  if (ev.target && ev.target.id === 'fIndPlan') {
    const meses = $('#fIndMeses'); const plan = ev.target.value;
    if (meses && plan && PLANES[plan]) meses.value = PLANES[plan].months || 1;
  }
});

async function editarPlanEmpresa(emp) {
  let act; try { act = (await api('emp_lics', { emp })).empresa; } catch (e) { toast('Error: ' + e.message); return; }
  // 5.99.459 · un plan apagado no se ofrece para asignarlo de nuevo, salvo que sea el que esta empresa ya tiene
  // (así no desaparece de su propia ficha ni la deja sin opción seleccionada).
  const pk = Object.keys(PLANES).filter(k => PLANES[k].activo !== false || k === act.plan);
  if (!pk.length) { toast('Primero crea o activa al menos un plan en la pestaña Planes.'); return; }
  const ok = await confirmar('Editar plan — ' + (act.nombre || emp), `
    <label>Plan<select id="fPEplan">${pk.map(k => `<option value="${k}" ${act.plan === k ? 'selected' : ''}>${PLANES[k].label || k}${PLANES[k].activo === false ? ' (apagado)' : ''}</option>`).join('')}</select></label>
    <label>Cupo (puestos)<input id="fPEcupo" type="text" value="${act.cupo ?? act.limite_asesores ?? ''}"></label>
    <label>Meses por licencia<input id="fPEmeses" type="text" value="${act.meses_por_licencia ?? ''}"></label>
    <label>Vencimiento<input id="fPEvenc" type="date" value="${act.vencimiento || ''}"></label>
    <label>Renovar por (meses, desde hoy)<input id="fPErenovar" type="text" placeholder="Ej. 1"></label>
    <p class="sm mut" style="margin:-6px 0 0">Escribe una duración aquí y el Vencimiento de arriba se recalcula solo (hoy + esos meses); puedes seguir ajustándolo a mano después.</p>
  `);
  if (!ok) return;
  const plan = $('#fPEplan').value, cupo = $('#fPEcupo').value.trim(), meses = $('#fPEmeses').value.trim(), venc = $('#fPEvenc').value.trim();
  const body = { emp, plan, plan_etiqueta: PLANES[plan].label || plan, modulos_apagados: PLANES[plan].x || [] };
  if (cupo) body.cupo = Number(cupo); if (meses) body.meses_por_licencia = Number(meses); if (venc) body.vencimiento = venc;
  try { await api('empresa', body); toast('Plan actualizado para ' + emp + '.'); cargarEmpresas(); } catch (e) { toast('Error: ' + e.message); }
}

async function verEvaluaciones(emp) {
  try {
    const r = await api('eval_lista', { emp }); const rows = r.evaluaciones || [];
    const cuerpo = rows.length ? rows.map(r => {
      const lic = r.licencias || {};
      return `<div class="tj" style="margin-bottom:8px;"><h3>${lic.usuario || lic.legacy_id || r.licencia_id}</h3>
        <div class="fila"><span>Número informado</span><b>+${r.numero_informado || '—'}</b></div>
        <div class="fila"><span>Actualizado</span><b>${fecha(r.actualizado_en)}</b></div>
        <pre style="white-space:pre-wrap; font-size:.72rem; margin:6px 0 0; color:var(--tenue);">${esc(JSON.stringify(r.datos, null, 2))}</pre>
        <div class="tj-acciones"><button class="btn btn-chico btn-peligro" data-evalborrar="${r.licencia_id}">Borrar evaluación</button></div>
      </div>`;
    }).join('') : '<p class="estado-carga">Sin evaluaciones todavía (se generan automáticamente cada hora por línea conectada).</p>';
    // Se muestra directo (sin pasar por confirmar()) para poder conectar "Borrar evaluación" mientras el cuadro está abierto.
    $('#modalTitulo').textContent = 'Evaluaciones — ' + emp;
    $('#modalCuerpo').innerHTML = cuerpo;
    $('#modal').classList.remove('oculto');
    $('#modalCancelar').onclick = () => $('#modal').classList.add('oculto');
    $('#modalConfirmar').onclick = () => $('#modal').classList.add('oculto');
    $$('[data-evalborrar]', $('#modalCuerpo')).forEach(b => b.onclick = async () => {
      try { await api('eval_borrar', { licencia_id: b.dataset.evalborrar }); toast('Evaluación borrada.'); b.closest('.tj').remove(); } catch (e) { toast('Error: ' + e.message); }
    });
  } catch (e) { toast('Error: ' + e.message); }
}
function esc(s) { return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
// 5.99.471 · separador de miles: formatea un número para mostrarlo (1234567 -> "1.234.567") y lo
// vuelve a leer como número plano al guardar (quita puntos/espacios). No cambia nunca el valor real
// guardado en la base, solo cómo se ve mientras se escribe.
// 5.99.472 · sin decimales (el costo de licencia siempre es un número entero): se descarta cualquier
// coma/punto que el usuario escriba, nunca se interpretan como decimales.
function fmtMiles(n) { n = Math.round(Number(n) || 0); return n.toLocaleString('es-CO', { maximumFractionDigits: 0 }); }
function leerMiles(s) { return Number(String(s ?? '').replace(/\D/g, '')) || 0; }
const SIMBOLO_MONEDA = { USD: '$', COP: '$', EUR: '€', MXN: '$', ARS: '$', CLP: '$', PEN: 'S/', BRL: 'R$' };
function conSeparadorMiles(input, elSimbolo, elMoneda) {
  // al escribir: deja escribir libre (solo dígitos), y en cada tecla reformatea con puntos de miles
  input.addEventListener('input', () => {
    const cursorAlFinal = input.selectionStart === input.value.length;
    const crudo = leerMiles(input.value);
    input.value = crudo ? fmtMiles(crudo) : '';
    if (cursorAlFinal) input.setSelectionRange(input.value.length, input.value.length);
  });
  // al enfocar con un valor ya puesto (ej. "0" o un costo anterior): selecciona todo, para que la
  // primera tecla que escriba reemplace el valor completo en vez de agregarse al final
  input.addEventListener('focus', () => input.select());
  if (elSimbolo && elMoneda) {
    const actualizarSimbolo = () => { elSimbolo.textContent = SIMBOLO_MONEDA[elMoneda.value] || elMoneda.value; };
    actualizarSimbolo();
    elMoneda.addEventListener('change', actualizarSimbolo);
  }
}
// 5.99.464 · normaliza texto (sin tildes/mayúsculas) y deja solo dígitos, para que los buscadores de
// Licencias / Licencias Free encuentren un número aunque lo escriban con +, espacios o sin el indicativo.
function normTxt(s) { return String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); }
function soloDig(s) { return String(s ?? '').replace(/\D/g, ''); }
function coincide(filtro, campos) {
  if (!filtro) return true;
  const fTxt = normTxt(filtro), fNum = soloDig(filtro);
  const txt = normTxt(campos.join(' '));
  if (txt.includes(fTxt)) return true;
  if (fNum.length >= 4) { const num = soloDig(campos.join(' ')); if (num.includes(fNum)) return true; }
  return false;
}

async function altaLineaAdmin(emp) {
  // 5.99.480 · "Secreto" hexadecimal ELIMINADO: el número ahora es opcional. Si no se sabe todavía, se
  // genera sola una clave de conexión corta para compartirle al administrador y que él mismo la pegue
  // en su WB_Send (acción "parear"), quedando su línea activa de inmediato.
  const ok = await confirmar('Línea del administrador — ' + emp, `
    <label>Número de WhatsApp del administrador (opcional; déjalo vacío si aún no lo sabes)<input id="fAdmP" type="text" placeholder="573001234567"></label>
    <p class="sm mut" style="margin:-6px 0 0">Si no escribes el número, se genera una clave corta para que el administrador la pegue en su WB_Send y quede conectado solo.</p>
  `);
  if (!ok) return;
  const p = $('#fAdmP').value.replace(/\D/g, '');
  try {
    const r = await api('adm_linea', { emp, p: p || undefined });
    cargarLicencias();
    if (r.clave) await mostrarClave('Clave de conexión — administrador', r.clave, `Línea del administrador de <b>${esc(emp)}</b> creada. Todavía falta que conecte su número.`);
    else toast('Línea de administrador activada con el número +' + r.p + '.');
  } catch (e) { toast('Error: ' + e.message); }
}

async function verEntrega(emp) {
  try {
    const lics = (await api('emp_lics', { emp })).licencias || [];
    if (!lics.length) { await confirmar('Mensaje de entrega — ' + emp, '<p class="estado-carga">Esta empresa aún no tiene licencias.</p>'); return; }
    const filas = lics.map(l => `<div class="fila"><span>${l.legacy_id} (${l.tipo})</span><b>${l.estado}${l.numero_informado ? ' · +' + l.numero_informado : ''}</b></div>`).join('');
    await confirmar('Licencias de ' + emp, filas);
  } catch (e) { toast('Error: ' + e.message); }
}

async function verEmpresa(emp) {
  try {
    const r = await api('uso_vivo', { emp });
    const E = r.empresa, L = r.lineas || [];
    const filas = L.map(l => `
      <div class="fila"><span>${l.numero || l.legacy_id} (${l.tipo})</span><b>${l.estado}</b></div>`).join('');
    await confirmar(E.nombre, `
      <div class="fila"><span>Plan</span><b>${E.plan_etiqueta || E.plan || '—'}</b></div>
      <div class="fila"><span>Cupo</span><b>${E.cupo ?? '—'}</b></div>
      <div class="fila"><span>Vencimiento</span><b>${fechaSolo(E.vencimiento)}</b></div>
      <hr style="border-color:var(--borde)">
      ${filas || '<p class="estado-carga">Sin líneas.</p>'}
    `);
  } catch (e) { toast('Error: ' + e.message); }
}

// ---------- Licencias ----------
let LICENCIAS = [];
async function cargarLicencias() {
  $('#licenciasEstado').textContent = 'Cargando…';
  try {
    const r = await api('list');
    LICENCIAS = r.rows || [];
    $('#licenciasEstado').textContent = LICENCIAS.length + ' licencias con reporte';
    renderLicencias();
  } catch (e) { $('#licenciasEstado').textContent = 'Error: ' + e.message; }
}
// 5.99.473 · insignia del estado REAL (no solo "activado") de Google Calendario/Contactos por línea:
// gris = apagado en esa línea, verde = el último intento de sincronizar funcionó, rojo = falló.
function badgeGoogle(etiqueta, valor) {
  if (!valor || valor === 'off') return `<span class="badge" style="opacity:.6;">${etiqueta}: apagado</span>`;
  if (valor === 'ok') return `<span class="badge badge-activa">${etiqueta}: ok</span>`;
  return `<span class="badge badge-revocada" title="El último intento de sincronizar falló">${etiqueta}: error</span>`;
}
function renderLicencias() {
  const filtro = $('#filtroLic').value || '';
  const cont = $('#licenciasLista'); cont.innerHTML = '';
  LICENCIAS.filter(l => coincide(filtro, [l.id, l.p, l.n, l.emp || '']))
    .forEach(l => {
      const conexionReciente = (Date.now() - (l.last || 0)) < 2 * 864e5;
      const estadoAdm = l.estado || 'activa';   // 5.99.459 · ahora el servidor sí manda el estado administrativo real (antes solo se adivinaba por la última conexión)
      const baja = estadoAdm !== 'activa';
      const div = document.createElement('div'); div.className = 'tj' + (baja ? ' tj-baja' : '');
      div.innerHTML = `
        <h3>${l.n || l.id}</h3>
        <div class="fila"><span>Número</span><b>${l.p ? '+' + l.p : '—'}</b></div>
        <div class="fila"><span>Empresa</span><b>${l.emp || (l.individual ? 'Ninguna (individual)' : '—')}</b></div>
        ${l.individual ? `<div class="fila"><span>Vencimiento</span><b>${fechaSolo(l.vencimiento)}</b></div>` : ''}
        ${l.individual ? `<div class="fila"><span>Plan</span><b>${l.plan_etiqueta || l.plan || 'sin plan'}</b></div>` : ''}
        <div class="fila"><span>Versión</span><b>${l.v || '—'}</b></div>
        <div class="fila"><span>Última conexión</span><b>${l.last ? fecha(l.last) : 'todavía sin reportar'}</b></div>
        <div class="fila"><span>Estado administrativo</span><span class="badge ${baja ? 'badge-revocada' : 'badge-activa'}">${estadoAdm}</span></div>
        <div class="fila"><span>Conexión</span>${conexionReciente ? '<span class="badge badge-activa">reciente</span>' : '<span class="badge badge-suspendida">sin conexión reciente</span>'}</div>
        ${(l.gc_real || l.gm_real) ? `<div class="fila"><span>Google (real)</span><span>${badgeGoogle('Calendario', l.gc_real)} ${badgeGoogle('Contactos', l.gm_real)}</span></div>` : ''}
        <div class="tj-acciones">
          <button class="btn btn-chico" data-sus="${l.id}" title="Pausa la licencia: dentro de pocos minutos deja de funcionar en el equipo del asesor, pero el puesto contratado sigue reservado para él. Se revierte con «Reactivar».">Suspender</button>
          <button class="btn btn-chico" data-react="${l.id}" title="Deshace una Suspensión o una Revocación: la licencia vuelve a funcionar con el mismo asesor.">Reactivar</button>
          <button class="btn btn-chico btn-peligro" data-rev="${l.id}" title="Como Suspender, pero además libera el puesto contratado de inmediato, para poder dárselo a otro asesor ya mismo. Se revierte con «Reactivar», pero ese puesto puede estar ocupado por otra persona para entonces.">Revocar</button>
          <button class="btn btn-chico btn-peligro" data-elim="${l.id}" title="Baja total: revoca el acceso Y borra el secreto de esta licencia, para que no pueda reactivarse sola si alguien conserva una copia vieja instalada. Para que el asesor vuelva a usarla hace falta entregarle una activación nueva.">Eliminar (baja total)</button>
        </div>
        <details class="mas-acciones">
          <summary>Más acciones</summary>
          <div class="tj-acciones">
            <button class="btn btn-chico btn-tenue" data-reini="${l.id}" title="Olvida el último reporte de esta licencia, para que un asesor pueda repetir su periodo de prueba en este equipo.">Reiniciar prueba</button>
            ${l.tipo === 'administrador'
              ? `<button class="btn btn-chico btn-tenue" data-unreg="${l.id}" data-unreg-admin="1" title="El administrador ya no tiene usuario y clave propios: su acceso depende del mismo secreto de aparejamiento de su dispositivo. Esto lo borra para que tenga que volver a activar esta línea con un código nuevo (úsalo si dice haber perdido el acceso o si va a cambiar de equipo).">Restablecer acceso del administrador</button>`
              : `<button class="btn btn-chico btn-tenue" data-unreg="${l.id}" title="Quita el secreto con el que esta licencia se identifica sola. El asesor deja de poder reconectarse automáticamente y necesita que le entregues un código de activación nuevo.">Quitar secreto</button>`}
            ${l.p ? `<button class="btn btn-chico btn-tenue" data-bloq="${l.p}" title="Bloquea esta línea de WhatsApp en concreto (por su número), aunque la reinstalen en otro equipo o con otra licencia.">Bloquear línea</button>` : ''}
            ${l.p ? `<button class="btn btn-chico btn-tenue" data-desbloq="${l.p}" title="Quita el bloqueo puesto con «Bloquear línea» para este mismo número.">Desbloquear línea</button>` : ''}
            ${l.p ? `<button class="btn btn-chico btn-tenue" data-libera="${l.p}" title="Libera el puesto contratado de esta línea para dárselo a otra, sin bloquear ni desconectar la instalación actual.">Liberar puesto</button>` : ''}
            ${l.p ? `<button class="btn btn-chico btn-tenue" data-iagc="${l.p}" title="Prende o apaga el módulo de IA o la sincronización con Google Calendar, solo para esta línea.">IA / Google</button>` : ''}
            <button class="btn btn-chico btn-tenue" data-entrega="${l.id}" title="Muestra si el servicio ya confirmó este cambio y cuándo fue el último reporte de la instalación.">Estado de entrega</button>
          </div>
        </details>`;
      cont.appendChild(div);
    });
  $$('[data-sus]', cont).forEach(b => b.onclick = () => accionLicencia('suspender', b.dataset.sus));
  $$('[data-react]', cont).forEach(b => b.onclick = () => accionLicencia('reactivar', b.dataset.react));
  $$('[data-rev]', cont).forEach(b => b.onclick = () => accionLicencia('revocar', b.dataset.rev, true));
  $$('[data-elim]', cont).forEach(b => b.onclick = async () => {
    const ok = await confirmar('Eliminar licencia (baja total)', `
      <p>Vas a dar de baja total la licencia <b>${esc(b.dataset.elim)}</b>: se revoca el acceso y se libera su puesto. El asesor NO podrá reconectarse solo; necesitará una activación nueva.</p>
      <label>Días de prueba gratuita que se le dejan (0 = ninguno; si no le dejas días, queda bloqueado para volver a usar la versión gratuita)<input id="fElimDias" type="text" value="0"></label>
      <label><input id="fElimRegistro" type="checkbox" checked> Dejar un registro histórico (revocada, visible en la lista)</label>
      <p class="sm mut" style="margin:4px 0 0">Si desmarcas esto, se borra TODO de la base: deja de aparecer en esta lista. No se puede deshacer.</p>`);
    if (!ok) return;
    const dias = Math.max(0, Math.min(365, parseInt($('#fElimDias') ? $('#fElimDias').value : 0, 10) || 0));
    const dejar_registro = $('#fElimRegistro') ? $('#fElimRegistro').checked : true;
    try {
      const r = await api('lic_borrar', { id: b.dataset.elim, dias, dejar_registro });
      toast((r.borradoTotal ? 'Licencia borrada por completo' : 'Licencia dada de baja') + (dias ? ' (' + dias + ' días de prueba)' : '') + '.');
      cargarLicencias();
    } catch (e) { toast('Error: ' + e.message); }
  });
  $$('[data-reini]', cont).forEach(b => b.onclick = async () => {
    const ok = await confirmar('Reiniciar prueba', '¿Olvidar el último reporte de esta licencia? Se usa para reiniciar el entorno de pruebas de un asesor.');
    if (!ok) return;
    try { await api('reiniciar_prueba', { id: b.dataset.reini }); toast('Prueba reiniciada.'); } catch (e) { toast('Error: ' + e.message); }
  });
  $$('[data-unreg]', cont).forEach(b => b.onclick = async () => {
    const esAdmin = b.dataset.unregAdmin === '1';
    const ok = esAdmin
      ? await confirmar('Restablecer acceso del administrador', '¿Restablecer el acceso de esta línea de administrador? Dejará de poder reconectarse sola; en su próxima conexión le pedirá un código de activación nuevo. Úsalo si perdió el acceso o si va a instalar en un equipo nuevo.')
      : await confirmar('Quitar secreto', '¿Quitar el secreto de esta licencia? El asesor tendrá que activarla de nuevo con un código nuevo.');
    if (!ok) return;
    try { await api('unreg', { id: b.dataset.unreg }); toast(esAdmin ? 'Acceso del administrador restablecido.' : 'Secreto quitado.'); cargarLicencias(); } catch (e) { toast('Error: ' + e.message); }
  });
  $$('[data-bloq]', cont).forEach(b => b.onclick = async () => {
    const ok = await confirmar('Bloquear línea', `¿Bloquear la línea <b>+${b.dataset.bloq}</b>? Deja de funcionar aunque se reinstale.`);
    if (!ok) return;
    try { await api('bloquearLinea', { l: b.dataset.bloq }); toast('Línea bloqueada.'); } catch (e) { toast('Error: ' + e.message); }
  });
  $$('[data-desbloq]', cont).forEach(b => b.onclick = async () => {
    const ok = await confirmar('Desbloquear línea', `¿Desbloquear la línea <b>+${b.dataset.desbloq}</b>?`);
    if (!ok) return;
    try { await api('desbloquearLinea', { l: b.dataset.desbloq }); toast('Línea desbloqueada.'); } catch (e) { toast('Error: ' + e.message); }
  });
  $$('[data-libera]', cont).forEach(b => b.onclick = async () => {
    const ok = await confirmar('Liberar puesto', `¿Liberar el puesto de la línea <b>+${b.dataset.libera}</b>? No bloquea la instalación, solo libera el cupo para dárselo a otra línea.`);
    if (!ok) return;
    try { await api('libera', { l: b.dataset.libera }); toast('Puesto liberado.'); } catch (e) { toast('Error: ' + e.message); }
  });
  $$('[data-iagc]', cont).forEach(b => b.onclick = () => ajustarIaGc([b.dataset.iagc], 'línea +' + b.dataset.iagc));
  $$('[data-entrega]', cont).forEach(b => b.onclick = async () => {
    try {
      const r = await api('entrega', { id: b.dataset.entrega });
      const i = r.informadoPorInstalacion;
      await confirmar('Estado de entrega', `
        <div class="fila"><span>Estado administrativo</span><b>${r.estadoAdministrativo}</b></div>
        <div class="fila"><span>Código publicado</span><b>${r.codigoPublicado ? (r.codigoPublicado.lock ? 'bloqueo' : 'desbloqueo') + ' · ' + fecha(r.codigoPublicado.t) : '—'}</b></div>
        <div class="fila"><span>Último bloqueo publicado</span><b>${r.ultimoBloqueoPublicado ? fecha(r.ultimoBloqueoPublicado) : '—'}</b></div>
        <div class="fila"><span>Informado por la instalación</span><b>${i ? i.nivel + ' · hace ' + Math.round(i.edad_ms / 60000) + ' min' : 'sin reportes'}</b></div>
      `);
    } catch (e) { toast('Error: ' + e.message); }
  });
}
async function accionLicencia(accion, id, peligroso) {
  const nombres = { suspender: 'Suspender', reactivar: 'Reactivar', revocar: 'Revocar' };
  const ok = await confirmar(nombres[accion] + ' licencia', `¿${nombres[accion]} la licencia <b>${id}</b>?` + (peligroso ? ' Esta acción es más difícil de revertir.' : ''));
  if (!ok) return;
  try { await api(accion, { id }); toast('Hecho: ' + nombres[accion] + '.'); cargarLicencias(); }
  catch (e) { toast('Error: ' + e.message); }
}

// ---------- Errores ----------
// ---------- Planes y módulos ----------
const MODULOS = [
  ['camp', 'Enviar'], ['direct', 'Directo'], ['home', 'Resumen'], ['contacts', 'Contactos'], ['states', 'Estados'],
  ['tags', 'Etiquetas'], ['data', 'Datos del cliente'], ['follow', 'Seguimientos'], ['agenda', 'Agenda y Google Calendario'],
  ['campaigns', 'Campañas'], ['stats', 'Estadísticas'], ['noreply', 'Sin respuesta'], ['bot', 'Chatbot'], ['ia', 'IA'],
  ['hist', 'Historial'], ['work', 'Trabajo'], ['quotes', 'Cotizaciones'], ['ship', 'Despachos'], ['salesmod', 'Ventas (ver y gestionar)'],
  ['sales', 'Ventas (modificar/anular)'], ['cat', 'Catálogo'], ['google', 'Sincronización con Google'], ['cfg', 'Ajustes']
];
const MONEDAS = ['USD', 'COP', 'EUR', 'MXN', 'ARS', 'CLP', 'PEN', 'BRL'];
let PLANES = {}, planEditKey = '', TRIAL = null;
const CLAVE_FREE = 'free';   // 5.99.475 · "Free" es un plan real del catálogo (módulos propios, igual que los demás), que ADEMÁS
// lleva el selector de días/fecha de la prueba gratis GLOBAL (antes solo vivía en la consola de desarrollador local de la extensión)
// 5.99.475 · módulos que trae por defecto un plan Free recién creado, para que se pueda "probar la herramienta":
// se apagan los más avanzados/con costo/operativos de equipo; todo queda editable después desde el mismo checklist.
const FREE_MODULOS_APAGADOS_DEFECTO = ['ia', 'agenda', 'google', 'campaigns', 'work', 'ship', 'salesmod', 'sales'];
const ORDEN_PLANES = ['free', 'basico', 'básico', 'plus', 'pro']; // 5.99.450/475 · free primero, luego básico → plus → pro; lo demás, alfabético después
function clavesPlanesOrdenadas() {
  return Object.keys(PLANES).sort((a, b) => {
    const ia = ORDEN_PLANES.indexOf(a.toLowerCase()), ib = ORDEN_PLANES.indexOf(b.toLowerCase());
    if (ia === -1 && ib === -1) return a.localeCompare(b);
    if (ia === -1) return 1; if (ib === -1) return -1;
    return ia - ib;
  });
}
async function cargarPlanes() {
  try { const r = await api('planes_get'); PLANES = r.planes || {}; } catch (e) { toast('Error cargando planes: ' + e.message); PLANES = {}; }
  try { const r2 = await api('trial_get'); TRIAL = r2.tri || null; } catch (e) { TRIAL = null; }
  // 5.99.475 · el plan "Free" ahora es un plan real del catálogo (con sus 23 módulos, como los demás); si todavía no existe
  // (primera vez que se abre esta pestaña tras la migración) se crea solo, con un set de módulos recomendado para prueba.
  if (!PLANES[CLAVE_FREE]) {
    PLANES[CLAVE_FREE] = { label: 'Free', months: 1, moneda: 'USD', costoUSD: 0, x: FREE_MODULOS_APAGADOS_DEFECTO.slice(), activo: true };
    try { await api('planes_set', { planes: PLANES }); } catch (e) { toast('No se pudo crear el plan Free: ' + e.message); }
  }
  if (!planEditKey || !PLANES[planEditKey]) { const primero = clavesPlanesOrdenadas()[0]; if (primero) planEditKey = primero; }
  renderPlanesTabs();
  renderPlanEditor();
}
function renderPlanesTabs() {
  const cont = $('#planesTabs'); cont.innerHTML = '';
  clavesPlanesOrdenadas().forEach(k => {
    const inactivo = PLANES[k].activo === false;
    const b = document.createElement('button'); b.className = 'btn-tema' + (k === planEditKey ? ' activo' : '');
    b.style.opacity = inactivo ? '.55' : '';
    b.title = inactivo ? 'Plan desactivado: no aparece para asignarlo a empresas nuevas.' : '';
    let txt = (PLANES[k].label || k) + (inactivo ? ' (apagado)' : '');
    if (k === CLAVE_FREE && TRIAL && TRIAL.d) txt += ' (' + TRIAL.d + ' días)';
    b.textContent = txt;
    b.onclick = () => { planEditKey = k; renderPlanEditor(); renderPlanesTabs(); };
    cont.appendChild(b);
  });
}
function renderPlanEditor() {
  const ed = $('#planEditor');
  if (!planEditKey || !PLANES[planEditKey]) { ed.classList.add('oculto'); ed.innerHTML = ''; return; }
  ed.classList.remove('oculto');
  const esFree = planEditKey === CLAVE_FREE;
  const p = PLANES[planEditKey], x = new Set(p.x || []);
  // 5.99.475 · el plan "Free" lleva, ADEMÁS de los campos normales de cualquier plan, el selector de días/fecha límite
  // de la prueba gratis GLOBAL (mismo selector que ya tenía la consola de desarrollador local de la extensión).
  const dActual = TRIAL ? TRIAL.d : 0, uActual = TRIAL && TRIAL.u ? new Date(TRIAL.u).toISOString().slice(0, 10) : '';
  const bloqueTrial = !esFree ? '' : `
    <div style="border:1px solid var(--borde); border-radius:10px; padding:10px 12px; margin-bottom:14px;">
      <p class="subt" style="margin-top:0;">Días de prueba gratis (global)</p>
      <p class="nota" style="margin-top:0;">Aplica a cualquier instalación sin licencia, en todas partes (0 = sin prueba), con fecha límite de campaña opcional.</p>
      <div class="row wrap" style="display:flex; gap:8px; align-items:flex-end; flex-wrap:wrap;">
        ${[0, 3, 7, 15, 30].map(d => `<button type="button" class="btn btn-chico ${String(dActual) === String(d) ? 'btn-primario' : 'btn-tenue'}" style="width:auto;" data-freetrialpick="${d}">${d ? d + ' días' : 'Sin prueba'}</button>`).join('')}
        <label>Otro<input id="freeTrialDias" type="number" min="0" max="90" value="${dActual || ''}" style="width:80px;"></label>
        <label>Hasta (opcional)<input id="freeTrialHasta" type="date" value="${uActual}"></label>
        <button type="button" class="btn btn-chico btn-primario" style="width:auto;" id="btnFreeTrialPub">Publicar días/fecha</button>
      </div>
    </div>`;
  ed.innerHTML = `
    ${bloqueTrial}
    <div style="display:grid; grid-template-columns:repeat(auto-fit,minmax(180px,1fr)); gap:4px 16px;">
      <label>Clave interna<input id="pClave" type="text" value="${planEditKey}" disabled></label>
      <label>Nombre visible<input id="pLabel" type="text" value="${p.label || ''}" ${esFree ? 'disabled' : ''}></label>
      <label>Meses por licencia<input id="pMonths" type="text" value="${p.months || 1}"></label>
      <label>Costo de licencia<div class="row" style="display:flex; gap:6px; align-items:center;">
        <select id="pMoneda" style="width:90px;">${MONEDAS.map(m => `<option ${((p.moneda || 'USD') === m) ? 'selected' : ''}>${m}</option>`).join('')}</select>
        <span id="pCostoSimbolo" style="font-weight:600; opacity:.75;"></span>
        <input id="pCosto" type="text" inputmode="numeric" value="${fmtMiles(p.costoUSD != null ? p.costoUSD : 0)}" style="flex:1;">
      </div></label>
    </div>
    <label class="chk" style="margin-top:10px;" title="Si lo apagas, el plan sigue existiendo y las empresas que ya lo tengan no se afectan; solo deja de aparecer para asignarlo a empresas nuevas.">
      <input type="checkbox" id="pActivo" ${p.activo === false ? '' : 'checked'}> Plan activo (disponible para asignar a empresas)
    </label>
    <p class="subt" style="margin-top:12px;">Módulos que incluye${esFree ? ' (lo que puede probar un Free)' : ''}</p>
    <div style="display:grid; grid-template-columns:repeat(auto-fill,minmax(200px,1fr)); gap:4px 10px;">
      ${MODULOS.map(([mk, ml]) => `<label class="chk" style="margin-bottom:2px;"><input type="checkbox" data-mod="${mk}" ${x.has(mk) ? '' : 'checked'}> ${ml}</label>`).join('')}
    </div>
    <div class="tj-acciones" style="margin-top:12px;">
      <button class="btn btn-chico btn-primario" style="width:auto;" id="btnPlanGuardar">Guardar plan</button>
      ${esFree ? '' : '<button class="btn btn-chico btn-peligro" id="btnPlanBorrar">Borrar plan</button>'}
    </div>
    <div class="nota" id="planMsg"></div>`;
  conSeparadorMiles($('#pCosto'), $('#pCostoSimbolo'), $('#pMoneda'));
  if (esFree) {
    $$('[data-freetrialpick]', ed).forEach(b => b.onclick = () => { $('#freeTrialDias').value = b.dataset.freetrialpick; });
    $('#btnFreeTrialPub').onclick = async () => {
      const dias = Math.max(0, Math.min(90, parseInt($('#freeTrialDias').value, 10) || 0)), hasta = $('#freeTrialHasta').value || '';
      try { const r = await api('trial_set', { dias, hasta }); TRIAL = r.tri || null; $('#planMsg').textContent = '✔ Prueba gratis de ' + dias + ' día(s) publicada' + (hasta ? ' hasta ' + hasta : '') + '.'; renderPlanesTabs(); }
      catch (e) { $('#planMsg').textContent = 'Error: ' + e.message; }
    };
  }
  $('#btnPlanGuardar').onclick = async () => {
    const offs = $$('[data-mod]', ed).filter(c => !c.checked).map(c => c.dataset.mod);
    PLANES[planEditKey] = { label: esFree ? 'Free' : ($('#pLabel').value.trim() || planEditKey), months: Number($('#pMonths').value) || 1, moneda: $('#pMoneda').value, costoUSD: leerMiles($('#pCosto').value), x: offs, activo: $('#pActivo').checked };
    try { await api('planes_set', { planes: PLANES }); $('#planMsg').textContent = '✔ Guardado.'; renderPlanesTabs(); } catch (e) { $('#planMsg').textContent = 'Error: ' + e.message; }
  };
  if (!esFree) $('#btnPlanBorrar').onclick = async () => {
    const ok = await confirmar('Borrar plan', `¿Borrar el plan <b>${p.label || planEditKey}</b>? Las empresas que ya lo tengan asignado conservan sus módulos actuales hasta que les cambies el plan.`);
    if (!ok) return;
    delete PLANES[planEditKey]; planEditKey = '';
    try { await api('planes_set', { planes: PLANES }); toast('Plan borrado.'); renderPlanesTabs(); renderPlanEditor(); } catch (e) { toast('Error: ' + e.message); }
  };
}
function initPlanes() {
  $('#btnPlanNuevo').onclick = async () => {
    const ok = await confirmar('Plan nuevo', '<label>Clave interna (sin espacios, ej. "pro2")<input id="fPlanClave" type="text"></label>');
    if (!ok) return;
    const k = $('#fPlanClave').value.trim().replace(/[^a-zA-Z0-9_]/g, '');
    if (!k) { toast('Escribe una clave válida.'); return; }
    if (PLANES[k]) { toast('Ya existe un plan con esa clave.'); return; }
    PLANES[k] = { label: k, months: 1, moneda: 'USD', costoUSD: 0, x: [] };
    planEditKey = k; renderPlanesTabs(); renderPlanEditor();
  };
  cargarPlanes();
}

// ---------- Mantenimiento ----------
function initMantenimiento() {
  $('#btnVerDup').onclick = async () => {
    const cont = $('#dupLista'); cont.innerHTML = 'Buscando…';
    try {
      const r = await api('licencias_dup'); const dup = r.duplicados || [];
      cont.innerHTML = dup.length ? '' : '<p class="estado-carga">No hay números duplicados.</p>';
      dup.forEach(d => {
        const div = document.createElement('div'); div.className = 'tj'; div.style.marginBottom = '8px';
        div.innerHTML = `<h3>+${d.numero}</h3>` + d.licencias.map(l => `<div class="fila"><span>${l.legacy_id} (${l.tipo})</span><b>${(l.empresas && l.empresas.nombre) || ''}</b></div>`).join('');
        cont.appendChild(div);
      });
    } catch (e) { cont.innerHTML = 'Error: ' + e.message; }
  };
  $('#btnLimpiarDup').onclick = async () => {
    const ok = await confirmar('Limpiar reportes duplicados', '¿Borrar los reportes de conexión repetidos de una misma línea, dejando solo el más reciente?');
    if (!ok) return;
    try { const r = await api('limpia_dup'); toast('Listo: ' + r.borrados + ' reportes borrados.'); } catch (e) { toast('Error: ' + e.message); }
  };
  $('#btnClasificar').onclick = async () => {
    const n = $('#clasNum').value.replace(/\D/g, ''); const msg = $('#clasMsg'); if (!n) { msg.textContent = 'Escribe un número.'; return; }
    try { const r = await api('clasificar', { n }); msg.textContent = 'Tipo: ' + r.tipo + (r.cc ? ' · indicativo ' + r.cc : '') + (r.motivo ? ' · ' + r.motivo : ''); }
    catch (e) { msg.textContent = 'Error: ' + e.message; }
  };
  $('#btnPaisesCargar').onclick = async () => {
    try { const r = await api('paises'); $('#paisesLista').value = (r.paises || []).join(','); $('#paisesMsg').textContent = ''; }
    catch (e) { $('#paisesMsg').textContent = 'Error: ' + e.message; }
  };
  $('#btnPaisesGuardar').onclick = async () => {
    const lista = $('#paisesLista').value.split(',').map(x => x.trim()).filter(Boolean);
    try { const r = await api('paises', { lista }); $('#paisesLista').value = (r.paises || []).join(','); $('#paisesMsg').textContent = '✔ Guardado.'; }
    catch (e) { $('#paisesMsg').textContent = 'Error: ' + e.message; }
  };
  $('#btnPaisesCargar').click();
}

async function cargarErrores() {
  try {
    const r = await api('errores');
    const cont = $('#erroresLista'); cont.innerHTML = '';
    (r.rows || []).forEach(e => {
      const div = document.createElement('div'); div.className = 'tj';
      div.innerHTML = `
        <h3>${e.c || e.k}</h3>
        <div class="fila"><span>Mensaje</span><b>${(e.m || '').slice(0, 120)}</b></div>
        <div class="fila"><span>Versión</span><b>${e.v || '—'}</b></div>
        <div class="fila"><span>Veces</span><b>${e.n}</b></div>
        <div class="fila"><span>Última vez</span><b>${fecha(e.l)}</b></div>
        <div class="tj-acciones"><button class="btn btn-chico btn-tenue" data-k="${e.k}">Borrar</button></div>`;
      cont.appendChild(div);
    });
    $$('[data-k]', cont).forEach(b => b.onclick = async () => { await api('errores_borrar', { k: b.dataset.k }); cargarErrores(); });
  } catch (e) { /* silencioso */ }
}

// ---------- Instaladores ----------
async function cargarInstaladores() {
  try {
    const r = await api('repo_lista');
    const cont = $('#instaladoresLista'); cont.innerHTML = '';
    const files = [...(r.files || [])].sort((a, b) => new Date(b.creado || 0) - new Date(a.creado || 0));
    // 5.99.459 · aviso de la última versión subida, repetido arriba del todo y en medio de la caja de
    // subida (mismo dato de la tarjeta de abajo: nombre, tamaño y fecha de publicación).
    const u = files[0];
    const txtUltima = u ? `Última versión subida: <b>${esc(u.nombre)}</b> · ${u.bytes ? (u.bytes / 1e6).toFixed(1) + ' MB' : '—'} · publicado ${fecha(u.creado)} · <a href="${u.url}" target="_blank" rel="noopener">enlace permanente</a> (no vence; queda así hasta la próxima subida)` : 'Todavía no se ha subido ningún instalador.';
    if ($('#repoUltimaTop')) $('#repoUltimaTop').innerHTML = txtUltima;
    if ($('#repoUltimaMedio')) $('#repoUltimaMedio').innerHTML = txtUltima;
    files.forEach(f => {
      const div = document.createElement('div'); div.className = 'tj';
      div.innerHTML = `
        <h3>${f.nombre}</h3>
        <div class="fila"><span>Tamaño</span><b>${f.bytes ? (f.bytes / 1e6).toFixed(1) + ' MB' : '—'}</b></div>
        <div class="fila"><span>Publicado</span><b>${fecha(f.creado)}</b></div>
        <div class="tj-acciones">
          <a class="btn btn-chico" href="${f.url}" target="_blank" rel="noopener">Descargar</a>
          <button class="btn btn-chico btn-peligro" data-del="${f.nombre}">Borrar</button>
        </div>`;
      cont.appendChild(div);
    });
    $$('[data-del]', cont).forEach(b => b.onclick = async () => {
      const ok = await confirmar('Borrar instalador', `¿Borrar <b>${b.dataset.del}</b> del repositorio?`);
      if (!ok) return;
      await api('repo_borrar', { nombre: b.dataset.del }); cargarInstaladores();
    });
  } catch (e) { /* silencioso */ }
}

// 5.99.451 · "Publicar aviso a todos" / "Retirar aviso": equivalente al botón del mismo nombre en el
// módulo Desarrollador de la extensión (Control remoto y prueba gratis), ahora disponible desde el Dashboard.
function avisoBloques() {
  const [b, m] = ($('#avUb').value || '1:0').split(':').map(Number);
  return { b, m };
}
async function cargarAvisoEstado() {
  try {
    const r = await api('pub_estado');
    const upd = r.upd;
    const btnRetirar = $('#avRetirarBtn');
    if (upd && upd.v) {
      $('#avEstado').textContent = 'Publicado ahora: versión ' + upd.v + (upd.req ? ' (obligatoria)' : '') + (upd.b > 1 ? ' · por bloques (' + upd.b + ' cada ' + upd.m + ' min)' : '');
      btnRetirar.textContent = 'Retirar aviso (' + upd.v + ')';
      btnRetirar.classList.remove('oculto');
    } else {
      $('#avEstado').textContent = 'No hay ningún aviso publicado en este momento.';
      btnRetirar.classList.add('oculto');
    }
  } catch (e) { $('#avEstado').textContent = ''; }
}
$('#avPublicarBtn').onclick = async () => {
  const v = $('#avUv').value.trim(), u = $('#avUu').value.trim(), n = $('#avUn').value.trim(), req = $('#avUr').checked;
  const { b, m } = avisoBloques();
  const msg = $('#avMsg'); msg.textContent = '';
  if (!/^\d+(\.\d+){1,3}$/.test(v)) { msg.textContent = 'Escribe la versión en formato 5.99.450.'; return; }
  const btn = $('#avPublicarBtn'); btn.disabled = true;
  try {
    await api('pub_update', { v, u, n, req, b, m });
    msg.textContent = '✔ Aviso publicado. Las copias con WhatsApp Web abierto lo reciben en cerca de 1 minuto.';
    cargarAvisoEstado();
  } catch (e) {
    msg.textContent = e.message === 'sin_llave_de_firma'
      ? 'Falta configurar la llave de firma (DEV_SIGN_JWK) en Supabase.'
      : 'Error: ' + e.message;
  } finally { btn.disabled = false; }
};
$('#avRetirarBtn').onclick = async () => {
  const ok = await confirmar('Retirar aviso', '¿Quitar el aviso de actualización que está publicado ahora?');
  if (!ok) return;
  const msg = $('#avMsg'); msg.textContent = '';
  try { await api('pub_update_clear'); msg.textContent = '✔ Aviso retirado.'; cargarAvisoEstado(); }
  catch (e) { msg.textContent = 'Error: ' + e.message; }
};

// 5.99.450 · al elegir el .exe, si el nombre ya trae una versión (ej. "WB_Send_Setup_5.99.450.exe") la detecta y
// la pone sola en el campo Versión (solo si el campo estaba vacío, para no pisar lo que el usuario ya haya escrito)
$('#repoArchivo').addEventListener('change', () => {
  const f = $('#repoArchivo').files && $('#repoArchivo').files[0]; if (!f) return;
  const vIn = $('#repoVersion'); if (vIn.value.trim()) return;
  const m = f.name.match(/(\d+(?:\.\d+){1,3})(?=\.exe$|[^\d]|$)/);
  if (m) vIn.value = m[1];
});

// 5.99.459 · el botón se va llenando de verde con olas y muestra el % mientras sube (.wv/.wf/.on/.full
// en style.css), igual al que ya existía en el panel Desarrollador de la extensión. subeFase() actualiza
// el relleno y el texto sin perder el resto del botón.
function subeFase(btn, { p, texto, on, full }) {
  const wf = btn.querySelector('.wf'), wt = btn.querySelector('.wt');
  if (wf) wf.style.setProperty('--p', Math.max(0, Math.min(100, p || 0)) + '%');
  if (wt) wt.textContent = texto;
  btn.classList.toggle('on', !!on);
  btn.classList.toggle('full', !!full);
}
$('#repoSubirBtn').onclick = () => {
  const archivoInput = $('#repoArchivo'), versionInput = $('#repoVersion'), msg = $('#repoSubirMsg');
  const file = archivoInput.files && archivoInput.files[0];
  const version = versionInput.value.trim();
  msg.textContent = '';
  if (!file) { msg.textContent = 'Elige el instalador .exe.'; return; }
  if (!/^\d+(\.\d+){1,3}$/.test(version)) { msg.textContent = 'Escribe la versión en formato 5.99.450.'; return; }
  const btn = $('#repoSubirBtn'); btn.disabled = true;
  subeFase(btn, { p: 4, texto: 'Preparando…', on: true });
  (async () => {
    try {
      const r = await api('repo_url', { v: version, name: file.name });
      if (!r.subir_a) { msg.textContent = 'No se pudo preparar la subida: ' + (r.error || 'sin respuesta'); subeFase(btn, { p: 0, texto: 'Subir y publicar' }); btn.disabled = false; return; }
      await new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('PUT', r.subir_a);
        xhr.setRequestHeader('content-type', file.type || 'application/octet-stream');
        xhr.upload.onprogress = e => { if (e.lengthComputable) subeFase(btn, { p: Math.round(e.loaded * 100 / e.total), texto: 'Subiendo… ' + Math.round(e.loaded * 100 / e.total) + ' %', on: true }); };
        xhr.onload = () => (xhr.status >= 200 && xhr.status < 300) ? resolve() : reject(new Error('Falló la subida (' + xhr.status + ').'));
        xhr.onerror = () => reject(new Error('Falló la subida (conexión).'));
        xhr.send(file);
      });
      subeFase(btn, { p: 100, texto: 'Publicando aviso…', full: true });
      // 5.99.463 · igual que lo hacía la extensión («Subir y publicar»): subir el instalador deja de una vez
      // ese enlace activo para todos, sin un segundo clic aparte en «Publicar aviso a todos». El enlace público
      // de Supabase Storage no vence, así que queda ahí permanentemente hasta que se suba una versión nueva.
      $('#avUv').value = version;
      if (r.url_publica) $('#avUu').value = r.url_publica;
      try {
        const { b: bq, m: mq } = avisoBloques();
        await api('pub_update', { v: version, u: r.url_publica, n: $('#avUn').value.trim(), req: $('#avUr').checked, b: bq, m: mq });
        msg.textContent = '✔ Publicado como ' + r.nombre + '. El aviso con este enlace ya quedó activo para todos.';
        cargarAvisoEstado();
      } catch (e) {
        msg.textContent = '✔ Subido como ' + r.nombre + ', pero no se pudo activar el aviso automáticamente (' + e.message + '). Actívalo abajo en «Publicar aviso a todos».';
      }
      archivoInput.value = ''; versionInput.value = '';
      cargarInstaladores();
      setTimeout(() => subeFase(btn, { p: 0, texto: 'Subir y publicar' }), 4000);
    } catch (e) {
      msg.textContent = 'Error: ' + (e && e.message || e);
      subeFase(btn, { p: 0, texto: 'Subir y publicar' });
    } finally { btn.disabled = false; }
  })();
};

initLogin();
