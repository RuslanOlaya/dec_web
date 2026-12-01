/* app.js — navegación, render y eventos.
   Todo lo demás vive en: state.js (estado, API, toast, act/load),
   modals.js (formularios), views.js (vistas), parser.js (pegado de Discord).
   No redeclarar aquí nada de esos archivos (comparten ámbito global). */

const TABS = [
    ['home', '🏠 Resumen'],
    ['miembros', '👥 Miembros'],
    ['farmeos', '🌾 Farmeos'],
    ['vehiculos', '🚗 Vehículos'],
    ['deudas', '💰 Deudas'],
    ['control', '🛡️ Disciplina'],
    ['auditoria', '📋 Auditoría'],
    ['herr', '🔧 Herramientas']
];

const TAB_NAMES = Object.fromEntries(
    TABS.map(([id, label]) => [id, label.replace(/^[^\s]+\s*/, '')])
);

const row = (l, i) => (l || []).find(x => String(x.row) === String(i) || String(x.id) === String(i));
const findVeh = i => row(D && D.v, i) || row(D && D.fobItems, i) || row(D && D.personales, i);

let touchStartX = 0;
let touchStartY = 0;
let touchMode = null;

/* ---------- Actualizaciones (usa window.decDesktop del preload) ---------- */

const desk = window.decDesktop || null;
let updState = {
    appVersion: '',
    state: 'idle',
    percent: 0,
    version: '',
    message: 'Sin comprobar aún'
};

const UPD_LABELS = {
    checking: () => 'Buscando actualizaciones…',
    available: s => s.version ? `Versión ${s.version} disponible` : 'Hay una actualización disponible',
    'not-available': () => 'Ya tienes la última versión',
    downloading: s => `Descargando… ${s.percent}%`,
    downloaded: s => `Versión ${s.version} descargada`,
    installing: () => 'Instalando la actualización y reiniciando…'
};

let updateToastShown = false;

function updateProgressHtml() {
    const percent = Math.max(0, Math.min(100, Number(updState.percent) || 0));
    return `<div class="update-progress" role="progressbar" aria-label="Progreso de actualización" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${percent}">
      <span style="width:${percent}%"></span>
    </div>`;
}

function updateBannerHtml() {
    if (!desk || ['idle', 'not-available'].includes(updState.state)) return '';

    let title = 'Actualización';
    let action = '';
    let progress = '';
    if (updState.state === 'available') {
        title = 'Actualización pendiente';
        action = '<button type="button" class="btn" data-do="updUpdate">Actualizar ahora</button>';
    } else if (updState.state === 'downloading' || updState.state === 'checking') {
        title = updState.state === 'checking' ? 'Buscando actualizaciones…' : 'Descargando actualización';
        progress = updState.state === 'checking'
            ? '<div class="update-progress indeterminate" aria-hidden="true"><span></span></div>'
            : updateProgressHtml();
    } else if (updState.state === 'downloaded' || updState.state === 'installing') {
        title = updState.state === 'installing'
            ? 'Reiniciando para completar la actualización'
            : 'Actualización lista';
        progress = updateProgressHtml();
    } else if (updState.state === 'error') {
        title = 'No se pudo actualizar';
        action = '<button type="button" class="btn g" data-do="updCheck">Reintentar</button>';
    }

    return `<section class="update-banner ${updState.state === 'error' ? 'error' : ''}" role="status" aria-live="polite">
      <div class="update-banner-copy">
        <strong>${esc(title)}</strong>
        <span>${esc(updState.message || (updState.version ? `Versión ${updState.version}` : ''))}</span>
        ${progress}
      </div>
      ${action}
    </section>`;
}

function updaterHtml() {
    if (!desk) return '';
    const isBusy = ['checking', 'downloading', 'downloaded', 'installing'].includes(updState.state);

    return `
      <section id="updater-tools">
      <h2 style="margin-top:24px">Actualizaciones</h2>
      <p class="mu">Versión instalada: <strong>${esc(updState.appVersion || 'N/D')}</strong></p>
      <p class="mu">Estado: <strong>${esc(updState.message)}</strong></p>
      <div class="bar">
        <button type="button" class="btn g" data-do="updCheck" ${isBusy ? 'disabled' : ''}>Buscar actualizaciones</button>
        ${updState.state === 'available' ? '<button type="button" class="btn" data-do="updUpdate">Actualizar ahora</button>' : ''}
      </div>
      </section>`;
}

function refreshUpdaterUi() {
    const shell = $('#main .page-shell');
    if (!shell) return;

    const banner = shell.querySelector('.update-banner');
    const bannerHtml = updateBannerHtml();
    if (banner) {
        if (bannerHtml) banner.outerHTML = bannerHtml;
        else banner.remove();
    } else if (bannerHtml) {
        const heading = shell.querySelector('.page-heading');
        if (heading) heading.insertAdjacentHTML('afterend', bannerHtml);
    }

    const tools = shell.querySelector('#updater-tools');
    if (tools) tools.outerHTML = updaterHtml();
}

// views.herr viene de views.js; le añadimos la sección de actualizaciones
const baseHerr = views.herr;
views.herr = function () {
    return baseHerr() + updaterHtml();
};

if (desk) {
    if (desk.app && desk.app.getVersion) {
        desk.app.getVersion().then(v => {
            updState.appVersion = v || '';
            if (tab === 'herr') render();
        }).catch(() => { });
    }

    if (desk.updater && desk.updater.onStatus) {
        let receivedStatusEvent = false;
        desk.updater.onStatus(info => {
            const st = info && info.status;
            if (!st) return;
            receivedStatusEvent = true;
            updState = Object.assign({}, updState, {
                state: st,
                version: info.version || updState.version,
                percent: typeof info.percent === 'number' ? info.percent : updState.percent
            });
            updState.message = st === 'error'
                ? (info.message || 'Error al buscar actualizaciones')
                : (UPD_LABELS[st] ? UPD_LABELS[st](updState) : st);

            if (st === 'available' && !updateToastShown) {
                updateToastShown = true;
                toast(`Actualización pendiente${info.version ? `: versión ${info.version}` : ''}`, 'ok');
            }

            refreshUpdaterUi();
        });
        if (desk.updater.getStatus) {
            desk.updater.getStatus().then(info => {
                if (!receivedStatusEvent && info && info.status && info.status !== 'idle') {
                    const st = info.status;
                    updState = Object.assign({}, updState, {
                        state: st,
                        version: info.version || '',
                        percent: Number(info.percent) || 0
                    });
                    updState.message = st === 'error'
                        ? (info.message || 'Error al buscar actualizaciones')
                        : (UPD_LABELS[st] ? UPD_LABELS[st](updState) : st);
                    if (st === 'available' && !updateToastShown) {
                        updateToastShown = true;
                        toast(`Actualización pendiente${info.version ? `: versión ${info.version}` : ''}`, 'ok');
                    }
                    refreshUpdaterUi();
                }
            }).catch(err => console.error('No se pudo leer el estado del actualizador:', err));
        }
    }

    // Controles de la barra de título
    const w = desk.window;
    if (w) {
        $('#btnMin').addEventListener('click', () => w.minimize());
        $('#btnMax').addEventListener('click', () => w.toggleMaximize());
        $('#btnClose').addEventListener('click', () => w.close());

        const paintMax = isMax => {
            const b = $('#btnMax');
            b.textContent = isMax ? '❐' : '☐';
            b.title = isMax ? 'Restaurar' : 'Maximizar';
            b.setAttribute('aria-label', b.title);
        };
        w.isMaximized().then(paintMax).catch(() => { });
        w.onMaximizeChange(paintMax);
    }
} else {
    // Abierto en un navegador (sin Electron): no hay barra propia
    const bar = $('.win-bar');
    if (bar) bar.hidden = true;
}

/* ---------- Navegación ---------- */

function isMobileView() {
    return window.matchMedia('(max-width: 960px)').matches;
}

function openNav() {
    if (!isMobileView()) return;
    touchMode = null;
    document.body.classList.add('nav-open');
    const btn = $('#menuToggle');
    if (btn) btn.setAttribute('aria-expanded', 'true');
    const bd = $('#backdrop');
    if (bd) bd.setAttribute('aria-hidden', 'false');
}

function closeNav() {
    touchMode = null;
    document.body.classList.remove('nav-open');
    const btn = $('#menuToggle');
    if (btn) btn.setAttribute('aria-expanded', 'false');
    const bd = $('#backdrop');
    if (bd) bd.setAttribute('aria-hidden', 'true');
}

function selectTab(nextTab, fromHash = false) {
    if (!TAB_NAMES[nextTab]) return;
    tab = nextTab;
    q = '';
    closeNav();
    if (!fromHash) {
        try {
            if (window.location.hash !== '#' + nextTab) {
                history.pushState({ tab: nextTab }, '', '#' + nextTab);
            }
        } catch (_) { }
    }
    render();
    const mainEl = $('#main');
    if (mainEl) mainEl.scrollTop = 0;
}

function syncTabFromHash(initial = false) {
    const h = String(window.location.hash || '').replace(/^#/, '').trim();
    if (h && TAB_NAMES[h]) {
        tab = h;
    } else if (initial && !TAB_NAMES[tab]) {
        tab = 'home';
    }
}

/* ---------- Render ---------- */

function render() {
    if (!D) return;

    const activeIds = new Set((D.m || []).map(member => String(member.id)));
    const pendCount = D.mapa && Array.isArray(D.f)
        ? D.f.filter(x =>
            x.mapId === D.mapa.id &&
            x.estado === 'Pendiente' &&
            activeIds.has(String(x.discordId))
        ).length
        : 0;

    const mTitle = $('#mobileTabTitle');
    if (mTitle) mTitle.textContent = TAB_NAMES[tab] || 'Panel DEC';

    const memberOptions = getAuthorizedActors()
        .map(m => `<option value="${esc(m.nombre)}"${m.nombre === actor ? ' selected' : ''}>${esc(m.rango)} ${esc(m.nombre)}</option>`)
        .join('');

    const navEl = $('#nav');
    if (navEl) {
        navEl.innerHTML =
            `<div class="nav-header">
               <h1><span>🎖️</span><span>Panel DEC</span></h1>
               <button type="button" class="nav-close-btn" data-do="closeNav" aria-label="Cerrar menú">✕</button>
             </div>
             <div class="nav-actor">
               <label for="actorSel">Operando como ([Cb] / [**])</label>
               <select id="actorSel" aria-label="Operador autorizado responsable de los cambios">
                 <option value="">— Seleccionar mando —</option>
                 ${memberOptions}
               </select>
             </div>` +
            TABS.map(t => {
                const badge = t[0] === 'home' && pendCount ? `<span class="badge">${pendCount}</span>` : '';
                return `<button type="button" class="${tab === t[0] ? 'on' : ''}" data-tab="${t[0]}" aria-current="${tab === t[0] ? 'page' : 'false'}"><span>${t[1]}</span>${badge}</button>`;
            }).join('') +
            `<div class="sp"></div>
             <button type="button" data-do="th" title="Cambiar tema">${th === 'dark' ? '☀️ Modo claro' : '🌙 Modo oscuro'}</button>
             <button type="button" data-do="rl" title="Recargar datos">↻ Recargar</button>`;
    }

    const actorSel = $('#actorSel');
    if (actorSel) {
        actorSel.onchange = () => {
            setActor(actorSel.value);
            if (actor) toast(`Operador activo: ${actor}`, 'ok');
        };
    }

    let viewHtml = '';
    try {
        viewHtml = typeof views[tab] === 'function' ? views[tab]() : '';
    } catch (err) {
        console.error('Error al renderizar pestaña:', tab, err);
        viewHtml = `<div class="empty"><div class="er">Error al mostrar "${esc(TAB_NAMES[tab] || tab)}": ${esc(err && err.message ? err.message : err)}</div></div>`;
    }

    const m = $('#main');
    if (m) {
        const y = m.scrollTop;
        m.innerHTML = `
        <div class="page-shell">
          <header class="page-heading">
            <div>
              <span class="eyebrow">Panel DEC</span>
              <h1>${esc(TAB_NAMES[tab])}</h1>
            </div>
            <div class="heading-actions">
              <button class="btn g s" data-do="rl" title="Recargar datos">↻ Recargar</button>
            </div>
          </header>
          ${updateBannerHtml()}
          ${viewHtml}
        </div>`;
        applyMobileLabels(m);
        m.scrollTop = y;
    }

    const i = $('#q');
    if (i) {
        i.oninput = () => {
            q = i.value;
            if (!filterInPlace()) {
                const p = i.selectionStart;
                render();
                const n = $('#q');
                if (n) {
                    n.focus();
                    n.setSelectionRange(p, p);
                }
            }
        };
    }

    const bindSel = (id, apply) => {
        const el = $('#' + id);
        if (el) el.onchange = () => { apply(el.value); render(); };
    };
    bindSel('fm', v => { flt.m = v; });
    bindSel('fmap', v => { flt.map = v; });
    bindSel('summaryMap', v => { farmSummaryMap = v; });
    bindSel('vmap', v => { vehFlt.map = v; });
    bindSel('ve', v => { vehFlt.e = v; });
    bindSel('vc', v => { vehFlt.c = v; });
    bindSel('vfobcat', v => { vehFlt.fobCat = v; });
    bindSel('vpcat', v => { vehFlt.pCat = v; });
    bindSel('vpowner', v => { vehFlt.pOwner = v; });
    bindSel('ft', v => { flt.t = v; });
    bindSel('fe', v => { flt.e = v; });
    bindSel('lmod', v => { logFlt.mod = v; });
}

/* ---------- Eventos globales ---------- */

const overlayEl = $('#ov');
if (overlayEl) {
    overlayEl.addEventListener('mousedown', e => {
        if (e.target.id === 'ov') close_();
    });
}

document.addEventListener('keydown', e => {
    const ov = $('#ov');
    if (!ov || ov.getAttribute('aria-hidden') !== 'false') {
        if (e.key === 'Escape' && document.body.classList.contains('nav-open')) {
            e.preventDefault();
            closeNav();
        }
        return;
    }

    if (e.key === 'Escape') {
        e.preventDefault();
        close_();
        return;
    }

    if (e.key !== 'Tab') return;
    const md = $('#md');
    if (!md) return;

    const focusable = Array.from(md.querySelectorAll(
        'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])'
    )).filter(el => el.getClientRects().length > 0);

    if (!focusable.length) {
        e.preventDefault();
        md.focus();
        return;
    }

    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (e.shiftKey && (document.activeElement === first || !md.contains(document.activeElement))) {
        e.preventDefault();
        last.focus();
    } else if (!e.shiftKey && (document.activeElement === last || !md.contains(document.activeElement))) {
        e.preventDefault();
        first.focus();
    }
});

window.addEventListener('hashchange', () => { syncTabFromHash(false); render(); });
window.addEventListener('popstate', () => { syncTabFromHash(false); closeNav(); render(); });
window.addEventListener('resize', () => { if (!isMobileView()) closeNav(); });

const menuToggleEl = $('#menuToggle');
if (menuToggleEl) {
    menuToggleEl.addEventListener('click', () => {
        if (document.body.classList.contains('nav-open')) closeNav();
        else openNav();
    });
}

const backdropEl = $('#backdrop');
if (backdropEl) backdropEl.addEventListener('click', closeNav);

document.addEventListener('touchstart', e => {
    if (!isMobileView() || e.touches.length !== 1) { touchMode = null; return; }
    const ovOpen = $('#ov') && $('#ov').getAttribute('aria-hidden') === 'false';
    if (ovOpen) { touchMode = null; return; }
    touchStartX = e.touches[0].clientX;
    touchStartY = e.touches[0].clientY;
    if (document.body.classList.contains('nav-open')) touchMode = 'close';
    else if (touchStartX <= 28) touchMode = 'open';
    else touchMode = null;
}, { passive: true });

document.addEventListener('touchend', e => {
    if (!touchMode || !e.changedTouches.length) { touchMode = null; return; }
    const dx = e.changedTouches[0].clientX - touchStartX;
    const dy = Math.abs(e.changedTouches[0].clientY - touchStartY);
    if (dy < 65) {
        if (touchMode === 'open' && dx > 60) openNav();
        if (touchMode === 'close' && dx < -60) closeNav();
    }
    touchMode = null;
}, { passive: true });

document.addEventListener('click', async e => {
    const closeBtn = e.target.closest('[data-do="closeNav"]');
    if (closeBtn) {
        e.preventDefault();
        e.stopPropagation();
        closeNav();
        return;
    }

    const t = e.target.closest('[data-tab],[data-do]');
    if (!t) return;

    if (t.dataset.tab) {
        selectTab(t.dataset.tab);
        return;
    }

    const k = t.dataset.do;
    const i = t.dataset.i;
    const n = t.dataset.n;
    const discordId = t.dataset.id;

    if (k === 'th') { setTh(th === 'dark' ? 'light' : 'dark'); return render(); }
    if (k === 'rl') return load(true, { showBar: true });
    if (k === 'init') return initSheet();
    if (!D) return;
    if (k === 'nm') return memberForm();
    if (k === 'em') return memberForm((D.m || []).find(x => x.nombre === n));
    if (k === 'nf') return farmForm();
    if (k === 'ef') return farmForm(row(D.f, i));
    if (k === 'nd') return debtForm();
    if (k === 'nv') return vehicleForm();
    if (k === 'nfob') return fobVehicleForm(null, vehFlt.fobCat);
    if (k === 'npv') return personalVehicleForm(null, vehFlt.pCat);
    if (k === 'ev') return vehicleForm(findVeh(i));
    if (k === 'di') return discForm((D.d || []).find(x => x.nombre === n));
    if (k === 'pe') return permForm((D.p || []).find(x => x.nombre === n));
    if (k === 'nmap') return mapForm();
    if (k === 'emap') return mapForm(row(D.mapas, i));

    t.disabled = true;
    try {
        if (k === 'updCheck' || k === 'updUpdate') {
            const fn = { updCheck: 'check', updUpdate: 'download' }[k];
            const r = desk && desk.updater ? await desk.updater[fn]() : null;
            if (r && r.ok === false) toast(r.reason || 'No se pudo completar la operación', 'er');
        } else if (k === 'rm') {
            const accepted = await confirmDialog(
                'Dar de baja al miembro',
                `¿Sacar a "${n}" del roster?\nSu historial no se borrará.`,
                { confirmText: 'Dar de baja', cancelText: 'Cancelar', danger: true }
            );
            if (accepted) await act('removeMember', { nombre: n, id: discordId });
        } else if (k === 'df') {
            const x = row(D.f, i);
            const accepted = x ? await confirmDialog(
                'Eliminar farmeo',
                `¿Eliminar el farmeo de ${x.nombre}?\nSi generó un abono de deuda, también se elimina.`,
                { confirmText: 'Eliminar farmeo', cancelText: 'Mantener', danger: true }
            ) : false;
            if (accepted) {
                await act('delFarm', { id: x.id || '', row: x.row, orig: x.nombre });
            }
        } else if (k === 'ok' || k === 'no') {
            const x = row(D.f, i);
            if (x) {
                await act('updateFarm', {
                    ...x,
                    estado: k === 'ok' ? 'Aprobado' : 'Denegado',
                    orig: x.nombre,
                    deudor: x.deudor && x.deudor !== x.nombre ? x.deudor : ''
                });
            }
        } else if (k === 'dv') {
            const x = findVeh(i);
            const targetLabel = x && x.dueno ? `${x.nombre} de ${x.dueno}` : (x ? x.nombre : '');
            const accepted = x ? await confirmDialog(
                'Eliminar vehículo',
                `¿Eliminar "${targetLabel}"? Esta acción no se puede deshacer.`,
                { confirmText: 'Eliminar vehículo', cancelText: 'Cancelar', danger: true }
            ) : false;
            if (accepted) {
                await act('delVehicle', { id: x.id || '', row: x.row });
            }
        } else if (k === 'dd') {
            const x = row(D.de, i);
            const accepted = x ? await confirmDialog(
                'Eliminar movimiento',
                '¿Eliminar este movimiento de deuda?',
                { confirmText: 'Eliminar movimiento', cancelText: 'Cancelar', danger: true }
            ) : false;
            if (accepted) {
                await act('delDebt', { row: x.row, orig: x.nombre });
            }
        } else if (k === 'dmap') {
            const x = row(D.mapas, i);
            const accepted = x ? await confirmDialog(
                'Eliminar mapa',
                `¿Eliminar el mapa "${x.nombre}"?\nSolo se permite si no tiene farmeos ni vehículos asociados.`,
                { confirmText: 'Eliminar mapa', cancelText: 'Cancelar', danger: true }
            ) : false;
            if (accepted) await act('deleteMap', { id: x.id });
        } else if (k === 'rp') {
            if (!requireAdminActor()) return;
            const r = await call('repair');
            const repEl = $('#rep');
            if (repEl) {
                repEl.innerHTML = r && r.ok
                    ? (Array.isArray(r.data) && r.data.length ? r.data.map(esc).join('<br>') : '✅ Todo en orden')
                    : `<span class="er">${esc(r && r.error ? r.error : 'Error al diagnosticar')}</span>`;
            }
            if (r && r.ok) await load(true);
        }
    } finally {
        if (document.body.contains(t)) t.disabled = false;
    }
});

/* ---------- Refresco silencioso ---------- */

function canSilentRefresh() {
    if (!D || busy > 0) return false;
    const ov = $('#ov');
    if (ov && ov.getAttribute('aria-hidden') === 'false') return false;
    const active = document.activeElement;
    if (active && /^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName)) return false;
    return true;
}

async function silentSync() {
    if (!canSilentRefresh()) return;
    await load(true, { showBar: false });
}

document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') silentSync();
});

setInterval(silentSync, 180000);

/* ---------- Arranque ---------- */

syncTabFromHash(true);
load();