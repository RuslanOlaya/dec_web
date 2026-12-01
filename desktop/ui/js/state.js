const $ = s => document.querySelector(s);
const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
}[c]));
const nf = n => Number(n || 0).toLocaleString('es');
const ADMIN_RANGOS = ['[Cb]', '[Cb*]', '[**]'];
const API_BASE = (window.decDesktop && window.decDesktop.apiBaseUrl) || 'http://127.0.0.1:8000';

const FOB_CATEGORIES = [
    'Vehículos de logística',
    'Vehículos obligatorios',
    'Vehículos de defensa',
    'Vehículos ligeros',
    'Vehículos blindados',
    'Vehículos aéreos',
    'Vehículos marítimos',
    'Estructuras adicionales'
];

const PERSONAL_CATEGORIES = [
    'Ligeros',
    'Blindados',
    'Aéreos',
    'Marítimos'
];

let D = null;
let lastDataSig = '';
let tab = 'home';
let q = '';
let flt = { m: '', e: '', t: '', map: '' };
let farmSummaryMap = '';
let vehFlt = { e: '', c: '', fobCat: '', pCat: '', pOwner: '', map: '' };
let logFlt = { mod: '' };
let dialogReturnFocus = null;
let busy = 0;

let actor = '';
try { actor = localStorage.getItem('dec-actor') || ''; } catch (e) { }
const setActor = val => {
    actor = String(val || '').trim();
    try { localStorage.setItem('dec-actor', actor); } catch (e) { }
};

const getAuthorizedActors = () => {
    if (!D || !D.m) return [];
    const allowed = new Set(D.rangosAdmin || ADMIN_RANGOS);
    return D.m.filter(m => allowed.has(String(m.rango || '').trim()));
};

const isCurrentActorAuthorized = () => {
    if (!actor) return false;
    return getAuthorizedActors().some(m => m.nombre === actor);
};

let th;
try { th = localStorage.getItem('dec-t'); } catch (e) { }
th = th || (matchMedia('(prefers-color-scheme:dark)').matches ? 'dark' : 'light');
const setTh = t => {
    th = t;
    document.documentElement.dataset.t = t;
    try { localStorage.setItem('dec-t', t); } catch (e) { }
    if (window.decDesktop && typeof window.decDesktop.setTitleBarTheme === 'function') {
        window.decDesktop.setTitleBarTheme(t === 'dark');
    }
};
setTh(th);

function toast(m, k) {
    const d = document.createElement('div');
    d.className = 't ' + (k || '');
    d.textContent = m;
    $('#ts').append(d);
    setTimeout(() => d.remove(), k === 'er' ? 7000 : 3500);
}

function call(a, p, opts = {}) {
    const showBar = !opts.silent;
    if (showBar) {
        busy++;
        $('#ld').style.width = '70%';
    }

    const payload = Object.assign({}, p || {});
    if (a !== 'state' && actor) {
        payload._actor = actor;
        if (!payload.actor) payload.actor = actor;
    }

    const end = () => {
        if (!showBar) return;
        if (!--busy) {
            $('#ld').style.width = '100%';
            setTimeout(() => { if (!busy) $('#ld').style.width = '0'; }, 250);
        }
    };

    if (typeof google !== 'undefined' && google.script && google.script.run) {
        return new Promise(res => {
            google.script.run
                .withSuccessHandler(r => {
                    end();
                    res(r && r.ok
                        ? { ok: 1, data: r.data }
                        : { ok: 0, error: (r && r.error) || 'Sin respuesta del servidor' });
                })
                .withFailureHandler(e => {
                    end();
                    res({ ok: 0, error: (e && e.message) || 'Error de conexión' });
                })
                .api(a, payload);
        });
    }

    const routeMap = {
        state: { path: '/api/state', method: 'GET' },
        addFarm: { path: '/api/farms', method: 'POST' },
        updateFarm: { path: '/api/farms', method: 'PUT' },
        delFarm: { path: '/api/farms', method: 'DELETE' },
        addMember: { path: '/api/members', method: 'POST' },
        editMember: { path: '/api/members', method: 'PUT' },
        removeMember: { path: '/api/members', method: 'DELETE' },
        addDebt: { path: '/api/debts', method: 'POST' },
        delDebt: { path: '/api/debts', method: 'DELETE' },
        addVehicle: { path: '/api/vehicles', method: 'POST' },
        updateVehicle: { path: '/api/vehicles', method: 'PUT' },
        delVehicle: { path: '/api/vehicles', method: 'DELETE' },
        setDisc: { path: '/api/control/discipline', method: 'PUT' },
        setPerm: { path: '/api/control/permission', method: 'PUT' },
        newMap: { path: '/api/maps', method: 'POST' },
        updateMap: { path: '/api/maps', method: 'PUT' },
        deleteMap: { path: '/api/maps', method: 'DELETE' },
        repair: { path: '/api/repair', method: 'POST' }
    };

    const spec = routeMap[a];
    if (!spec) {
        end();
        return Promise.resolve({ ok: 0, error: `Acción no soportada en API: ${a}` });
    }

    const fetchOpts = { method: spec.method, headers: {} };
    if (spec.method !== 'GET') {
        fetchOpts.headers['Content-Type'] = 'application/json';
        fetchOpts.body = JSON.stringify(payload);
    }

    return fetch(`${API_BASE}${spec.path}`, fetchOpts)
        .then(async res => {
            end();
            const json = await res.json().catch(() => ({}));
            if (!res.ok || json.ok === false) {
                return { ok: 0, error: json.detail || json.error || `Error HTTP ${res.status}` };
            }
            return { ok: 1, data: json.data };
        })
        .catch(err => {
            end();
            return { ok: 0, error: (err && err.message) || 'No se pudo conectar con el backend FastAPI' };
        });
}

function normalizeState(raw) {
    if (!raw) return null;
    const miembros = raw.m || raw.miembros || [];
    const farmeos = raw.f || raw.farmeos || [];
    const vehiculos = raw.v || raw.vehiculos || [];
    const fobItems = raw.fobItems || raw.fob || vehiculos.filter(v => !v.esPersonal && FOB_CATEGORIES.includes(v.categoria));
    const personales = raw.personales || vehiculos.filter(v => v.esPersonal || PERSONAL_CATEGORIES.includes(v.categoria));

    return {
        mapa: raw.mapa || { id: '', nombre: 'Sin mapa activo' },
        mapas: raw.mapas || [],
        m: miembros,
        f: farmeos,
        v: vehiculos,
        fobItems,
        personales,
        fobCategorias: raw.fobCategorias || FOB_CATEGORIES,
        personalCategorias: raw.personalCategorias || PERSONAL_CATEGORIES,
        de: raw.de || raw.deudas || [],
        cd: raw.cd || raw.conteoDeuda || [],
        d: raw.d || raw.disciplina || [],
        p: raw.p || raw.permisos || [],
        logs: Array.isArray(raw.logs) ? raw.logs : (Array.isArray(raw.auditoria) ? raw.auditoria : []),
        tipos: raw.tipos || ['Farmeo Regular', 'Farmeo por Deuda', 'Farmeo Personal', 'Farmeo Específico'],
        estados: raw.estados || ['Pendiente', 'Aprobado', 'Denegado'],
        estadosVeh: raw.estadosVeh || ['Aceptado', 'Rechazado'],
        rangos: raw.rangos || ['[Sld]', '[Cb]', '[Cb*]', '[**]'],
        rangosAdmin: raw.rangosAdmin || ADMIN_RANGOS,
        permisosDec: raw.permisosDec || ['Ligeros', 'Blindados', 'Aéreos', 'Construcción', 'Reciclaje'],
        totalesPorMapa: raw.totalesPorMapa || {},
        totalesTodosMapas: raw.totalesTodosMapas || {}
    };
}

function applyStateData(data, forceRender = false) {
    const normalized = normalizeState(data);
    if (!normalized) return;
    const sig = JSON.stringify(normalized);
    const changed = sig !== lastDataSig;
    lastDataSig = sig;
    const previousMapId = D && D.mapa ? D.mapa.id : '';
    D = normalized;
    if (actor && !isCurrentActorAuthorized()) {
        setActor('');
    }
    const activeMapId = D && D.mapa ? D.mapa.id : '';
    if (!farmSummaryMap || (previousMapId && activeMapId && previousMapId !== activeMapId)) {
        farmSummaryMap = activeMapId;
    }
    if (!vehFlt.map || (previousMapId && activeMapId && previousMapId !== activeMapId)) {
        vehFlt.map = activeMapId;
    }
    syncTabFromHash(true);
    if (changed || forceRender) {
        render();
    }
}

async function load(silent = false, { showBar = !silent } = {}) {
    const r = await call('state', null, { silent: !showBar });
    if (!r.ok) {
        if (silent && D) return;
        $('#main').innerHTML = `
      <div class="empty">
        <div class="er" style="margin-bottom:12px">${esc(r.error)}</div>
        <p class="mu">Verifica la conexión con el servidor o inicializa las tablas/hojas.</p>
        <div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap;margin-top:12px">
          <button class="btn" data-do="init">Inicializar</button>
          <button class="btn g" data-do="rl">Reintentar</button>
        </div>
      </div>`;
        return;
    }
    applyStateData(r.data, !silent);
}

async function initSheet() {
    const r = await call('repair');
    if (!r.ok) {
        toast(r.error, 'er');
        return;
    }
    toast('Estructura verificada/inicializada', 'ok');
    await load();
}

function applyOptimistic(a, p) {
    if (!D) return null;
    const snapshot = JSON.stringify(D);

    if (a === 'delFarm' && p.row) {
        D.f = D.f.filter(x => x.row !== Number(p.row) && x.id !== p.id);
    } else if (a === 'updateFarm' && (p.row || p.id)) {
        D.f = D.f.map(x => (x.row === Number(p.row) || (p.id && x.id === p.id)) ? { ...x, ...p } : x);
    } else if (a === 'addFarm') {
        const mem = D.m.find(m => m.nombre === p.nombre);
        D.f = [...D.f, {
            row: Date.now(),
            id: 'temp_' + Date.now(),
            nombre: p.nombre,
            discordId: mem ? mem.id : '',
            tipo: p.tipo || 'Farmeo Regular',
            s: Number(p.s) || 0,
            a: Number(p.a) || 0,
            f: Number(p.f) || 0,
            estado: p.estado || 'Pendiente',
            link: p.link || '',
            nota: p.nota || '',
            deudor: p.deudor || '',
            mapId: D.mapa ? D.mapa.id : '',
            acomp: p.acomp || []
        }];
    } else if (a === 'delVehicle' && (p.row || p.id)) {
        D.v = D.v.filter(x => x.row !== Number(p.row) && x.id !== p.id);
        D.fobItems = D.fobItems.filter(x => x.row !== Number(p.row) && x.id !== p.id);
        D.personales = D.personales.filter(x => x.row !== Number(p.row) && x.id !== p.id);
    } else if (a === 'updateVehicle' && (p.row || p.id)) {
        const patch = {
            ...p,
            cantidad: Math.max(1, Number(p.cantidad) || 1),
            cs: Number(p.cs) || 0,
            ca: Number(p.ca) || 0,
            cf: Number(p.cf) || 0,
            rs: Number(p.rs) || 0,
            ra: Number(p.ra) || 0,
            rf: Number(p.rf) || 0,
            construido: p.construido === true || p.construido === 'Sí'
        };
        const match = x => x.row === Number(p.row) || (p.id && x.id === p.id);
        D.v = D.v.map(x => match(x) ? { ...x, ...patch } : x);
        D.fobItems = D.fobItems.map(x => match(x) ? { ...x, ...patch } : x);
        D.personales = D.personales.map(x => match(x) ? { ...x, ...patch } : x);
    } else if (a === 'addVehicle') {
        const item = {
            row: Date.now(),
            id: 'temp_' + Date.now(),
            mapId: D.mapa ? D.mapa.id : '',
            esPersonal: !!p.esPersonal,
            categoria: p.categoria || (p.esPersonal ? 'Ligeros' : 'Vehículos de logística'),
            cantidad: Math.max(1, Number(p.cantidad) || 1),
            nombre: p.nombre,
            dueno: p.dueno || '',
            subs: p.subs || [],
            cs: Number(p.cs) || 0,
            ca: Number(p.ca) || 0,
            cf: Number(p.cf) || 0,
            rs: Number(p.rs) || 0,
            ra: Number(p.ra) || 0,
            rf: Number(p.rf) || 0,
            estado: p.estado || 'Aceptado',
            construido: p.construido === true || p.construido === 'Sí',
            nota: p.nota || ''
        };
        D.v = [...D.v, item];
        if (item.esPersonal) D.personales = [...D.personales, item];
        else D.fobItems = [...D.fobItems, item];
    } else if (a === 'removeMember') {
        D.m = D.m.filter(x => x.nombre !== p.nombre && (!p.id || String(x.id) !== String(p.id)));
    } else if (a === 'editMember' && p.orig) {
        D.m = D.m.map(x => x.nombre === p.orig ? {
            ...x,
            nombre: p.nombre || x.nombre,
            rango: p.rango || x.rango,
            ingreso: p.ingreso || x.ingreso,
            alias: p.nombre || x.alias
        } : x);
    } else if (a === 'addMember') {
        D.m = [...D.m, {
            nombre: p.nombre,
            id: p.id,
            rango: p.rango || '[Sld]',
            ingreso: p.ingreso || '',
            alias: p.alias || p.nombre,
            permisos: '',
            tiempo: '0 días'
        }];
    }

    return snapshot;
}

function requireAdminActor() {
    if (!isCurrentActorAuthorized()) {
        toast('Selecciona un operador autorizado ([Cb], [Cb*] o [**]) en "Operando como".', 'er');
        const sel = $('#actorSel');
        if (sel) sel.focus();
        return false;
    }
    return true;
}

async function act(a, p, opts = {}) {
    if (!requireAdminActor()) return false;

    const prevSnapshot = applyOptimistic(a, p);
    if (prevSnapshot) {
        if (!opts.keepModal) close_();
        render();
    }

    let r = await call(a, p);
    if (!r.ok && r.error && r.error.startsWith('RETURN:')) {
        const keep = await confirmDialog(
            'Miembro con historial',
            r.error.slice(7) +
                '\n\nPuedes conservar el historial o eliminar todos los farmeos y abonos asociados.',
            { confirmText: 'Conservar historial', cancelText: 'Eliminar historial', danger: false }
        );
        if (!keep) {
            const removeConfirmed = await confirmDialog(
                'Confirmar eliminación permanente',
                'Se eliminarán permanentemente todos los farmeos y abonos automáticos asociados a este Discord ID.',
                { confirmText: 'Eliminar permanentemente', cancelText: 'Cancelar', danger: true }
            );
        if (!removeConfirmed) {
            if (prevSnapshot) { D = JSON.parse(prevSnapshot); render(); }
            return false;
        }
        }
        p.historyChoice = keep ? 'keep' : 'clear';
        r = await call(a, p);
    }
    if (!r.ok && r.error && r.error.startsWith('DUP:')) {
        const forceSave = await confirmDialog(
            'Dato duplicado',
            r.error.slice(4) + '\n¿Guardar de todos modos?',
            { confirmText: 'Guardar de todos modos', cancelText: 'Cancelar', danger: true }
        );
        if (forceSave) {
            p.force = 1;
            r = await call(a, p);
        } else {
            r = { ok: false, error: 'Operación cancelada.' };
        }
    }
    if (!r.ok) {
        if (prevSnapshot) {
            D = JSON.parse(prevSnapshot);
            render();
        }
        toast(r.error, 'er');
        return false;
    }
    toast(typeof r.data === 'string' ? r.data : (r.data && r.data.message) || 'Hecho', 'ok');
    await load(true, { showBar: false });
    return true;
}