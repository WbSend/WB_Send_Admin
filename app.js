/* WB_Send · Panel administrador — v1
   Llama directo, desde el navegador, a la función "control" de Supabase (la misma que usa
   la extensión). La clave de desarrollador (DEV_CLAVE) nunca vive en este archivo: el usuario
   la escribe una vez y queda solo en su navegador (sessionStorage o localStorage, según elija). */

const CONTROL_URL = "https://zflrntuuqqilofvszdbw.supabase.co/functions/v1/control";

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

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
    const cerrar = ok => { $('#modal').classList.add('oculto'); res(ok); };
    $('#modalCancelar').onclick = () => cerrar(false);
    $('#modalConfirmar').onclick = () => cerrar(true);
  });
}

// ---------- Login ----------
function initLogin() {
  const tokGuardado = Auth.cargar();
  if (tokGuardado) { mostrarApp(); return; }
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
  $$('.tab').forEach(btn => btn.onclick = () => {
    $$('.tab').forEach(b => b.classList.remove('activo'));
    btn.classList.add('activo');
    $$('.vista').forEach(v => v.classList.add('oculto'));
    $('#vista' + cap(btn.dataset.tab)).classList.remove('oculto');
  });
  $('#btnRefrescar').onclick = cargarTodo;
  $('#btnSalir').onclick = () => { api('dev_logout').catch(() => {}); Auth.salir(); location.reload(); };
  initTema();
  $('#filtroLic').addEventListener('input', renderLicencias);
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
  $('#btnErrBorrarTodos').onclick = async () => {
    const ok = await confirmar('Borrar todos los errores', '¿Seguro? Esto limpia el historial de errores reportados.');
    if (!ok) return;
    await api('errores_borrar', { todos: true });
    toast('Errores borrados.');
    cargarErrores();
  };
}
function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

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
    const div = document.createElement('div'); div.className = 'tj';
    div.innerHTML = `
      <h3>${e.nombre || e.emp}</h3>
      <div class="fila"><span>Código</span><b>${e.emp}</b></div>
      <div class="fila"><span>Asesores activos</span><b>${e.activas} / ${e.lim}</b> ${e.sobreLimite ? '<span class="badge badge-suspendida">sobre cupo</span>' : ''}</div>
      <div class="fila"><span>Ventana</span><b>${e.vent} días</b></div>
      <div class="tj-acciones">
        <button class="btn btn-chico" data-ver="${e.emp}">Ver detalle</button>
        <button class="btn btn-chico btn-peligro" data-borrar="${e.emp}">Suspender empresa</button>
      </div>`;
    cont.appendChild(div);
  });
  $$('[data-ver]', cont).forEach(b => b.onclick = () => verEmpresa(b.dataset.ver));
  $$('[data-borrar]', cont).forEach(b => b.onclick = async () => {
    const ok = await confirmar('Suspender empresa', `¿Suspender <b>${b.dataset.borrar}</b>? Esto revoca su acceso administrativo.`);
    if (!ok) return;
    try { await api('emp_borrar', { emp: b.dataset.borrar }); toast('Empresa suspendida.'); cargarEmpresas(); }
    catch (e) { toast('Error: ' + e.message); }
  });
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
      <div class="fila"><span>Vencimiento</span><b>${E.vencimiento || '—'}</b></div>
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
function renderLicencias() {
  const filtro = ($('#filtroLic').value || '').toLowerCase();
  const cont = $('#licenciasLista'); cont.innerHTML = '';
  LICENCIAS.filter(l => !filtro || (l.id + l.p + l.n + (l.emp || '')).toLowerCase().includes(filtro))
    .forEach(l => {
      const activa = (Date.now() - (l.last || 0)) < 2 * 864e5;
      const div = document.createElement('div'); div.className = 'tj';
      div.innerHTML = `
        <h3>${l.n || l.id}</h3>
        <div class="fila"><span>Número</span><b>${l.p ? '+' + l.p : '—'}</b></div>
        <div class="fila"><span>Empresa</span><b>${l.emp || '—'}</b></div>
        <div class="fila"><span>Versión</span><b>${l.v || '—'}</b></div>
        <div class="fila"><span>Última conexión</span><b>${fecha(l.last)}</b></div>
        <div class="fila"><span>Estado</span>${activa ? '<span class="badge badge-activa">activa</span>' : '<span class="badge badge-suspendida">sin conexión reciente</span>'}</div>
        <div class="tj-acciones">
          <button class="btn btn-chico" data-sus="${l.id}">Suspender</button>
          <button class="btn btn-chico" data-react="${l.id}">Reactivar</button>
          <button class="btn btn-chico btn-peligro" data-rev="${l.id}">Revocar</button>
          ${l.p ? `<button class="btn btn-chico btn-tenue" data-bloq="${l.p}">Bloquear línea</button>` : ''}
        </div>`;
      cont.appendChild(div);
    });
  $$('[data-sus]', cont).forEach(b => b.onclick = () => accionLicencia('suspender', b.dataset.sus));
  $$('[data-react]', cont).forEach(b => b.onclick = () => accionLicencia('reactivar', b.dataset.react));
  $$('[data-rev]', cont).forEach(b => b.onclick = () => accionLicencia('revocar', b.dataset.rev, true));
  $$('[data-bloq]', cont).forEach(b => b.onclick = async () => {
    const ok = await confirmar('Bloquear línea', `¿Bloquear la línea <b>+${b.dataset.bloq}</b>? Deja de funcionar aunque se reinstale.`);
    if (!ok) return;
    try { await api('bloquearLinea', { l: b.dataset.bloq }); toast('Línea bloqueada.'); } catch (e) { toast('Error: ' + e.message); }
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

$('#repoSubirBtn').onclick = async () => {
  const archivoInput = $('#repoArchivo'), versionInput = $('#repoVersion'), msg = $('#repoSubirMsg');
  const file = archivoInput.files && archivoInput.files[0];
  const version = versionInput.value.trim();
  msg.textContent = '';
  if (!file) { msg.textContent = 'Elige el instalador .exe.'; return; }
  if (!/^\d+(\.\d+){1,3}$/.test(version)) { msg.textContent = 'Escribe la versión en formato 5.99.450.'; return; }
  const btn = $('#repoSubirBtn'); btn.disabled = true;
  try {
    msg.textContent = 'Preparando subida…';
    const r = await api('repo_url', { v: version, name: file.name });
    if (!r.subir_a) { msg.textContent = 'No se pudo preparar la subida: ' + (r.error || 'sin respuesta'); btn.disabled = false; return; }
    msg.textContent = 'Subiendo ' + file.name + '…';
    const up = await fetch(r.subir_a, { method: 'PUT', headers: { 'content-type': file.type || 'application/octet-stream' }, body: file });
    if (!up.ok) { msg.textContent = 'Falló la subida (' + up.status + ').'; btn.disabled = false; return; }
    msg.textContent = '✔ Publicado como ' + r.nombre;
    archivoInput.value = ''; versionInput.value = '';
    cargarInstaladores();
  } catch (e) {
    msg.textContent = 'Error: ' + (e && e.message || e);
  } finally { btn.disabled = false; }
};

initLogin();
