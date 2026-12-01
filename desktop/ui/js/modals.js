function modal(title, body, onOk, { okText = 'Guardar', another } = {}) {
    if (!requireAdminActor()) return null;
    closeNav();
    const md = $('#md');
    md.innerHTML = `
    <h3 id="modal-title">${esc(title)}</h3>
    <form>
      ${body}
      <div class="acts">
        <button type="button" class="btn g" data-x>Cancelar</button>
        ${another ? `<button type="button" class="btn g" data-a>${esc(another)}</button>` : ''}
        <button class="btn">${esc(okText)}</button>
      </div>
    </form>`;
    $('#ov').style.display = 'flex';
    $('#ov').setAttribute('aria-hidden', 'false');
    dialogReturnFocus = document.activeElement;
    $('#nav').inert = true;
    $('#main').inert = true;
    const f = md.querySelector('form');
    const btns = f.querySelectorAll('button');

    const go = async keep => {
        if (!f.checkValidity()) return f.reportValidity();
        btns.forEach(b => b.disabled = true);
        const data = Object.fromEntries(new FormData(f));
        const permissionInputs = f.querySelectorAll('input[data-permission]');
        if (permissionInputs.length) {
            data.permisos = Array.from(permissionInputs)
                .filter(input => input.checked)
                .map(input => input.value);
        }
        const multi = {};
        f.querySelectorAll('input[data-multi]').forEach(input => {
            multi[input.name] = multi[input.name] || [];
            if (input.checked && !input.disabled) multi[input.name].push(input.value);
        });
        Object.assign(data, multi);
        const ok = await onOk(data, f);
        btns.forEach(b => b.disabled = false);
        if (ok) {
            if (keep) {
                f.reset();
                tg(f);
                const first = f.querySelector('input:not([type=hidden]),select,textarea');
                if (first) first.focus();
            } else {
                close_();
            }
        }
    };

    f.onsubmit = e => { e.preventDefault(); go(false); };
    md.querySelector('[data-x]').onclick = close_;
    if (another) md.querySelector('[data-a]').onclick = () => go(true);

    const i = f.querySelector('input:not([type=hidden]),select,textarea');
    if (i) i.focus();
    return f;
}

let activeConfirmResolve = null;

function confirmDialog(title, message, {
    confirmText = 'Confirmar',
    cancelText = 'Cancelar',
    danger = false
} = {}) {
    return new Promise(resolve => {
        if (!$('#md') || !$('#ov')) {
            resolve(false);
            return;
        }
        closeNav();
        const md = $('#md');
        activeConfirmResolve = resolve;
        dialogReturnFocus = document.activeElement;
        md.innerHTML = `
          <div class="confirm-dialog">
            <div class="confirm-icon ${danger ? 'danger' : ''}" aria-hidden="true">${danger ? '!' : '?'}</div>
            <div class="confirm-copy">
              <h3 id="modal-title">${esc(title)}</h3>
              <p>${esc(message).replace(/\n/g, '<br>')}</p>
            </div>
          </div>
          <div class="acts confirm-actions">
            <button type="button" class="btn g" data-confirm-cancel>${esc(cancelText)}</button>
            <button type="button" class="btn ${danger ? 'r' : ''}" data-confirm-ok>${esc(confirmText)}</button>
          </div>`;
        $('#ov').style.display = 'flex';
        $('#ov').setAttribute('aria-hidden', 'false');
        $('#nav').inert = true;
        $('#main').inert = true;

        const finish = accepted => {
            const resolver = activeConfirmResolve;
            activeConfirmResolve = null;
            close_();
            if (resolver) resolver(Boolean(accepted));
        };
        md.querySelector('[data-confirm-cancel]').onclick = () => finish(false);
        md.querySelector('[data-confirm-ok]').onclick = () => finish(true);
        md.querySelector('[data-confirm-ok]').focus();
    });
}

const close_ = () => {
    const ov = $('#ov');
    if (ov.getAttribute('aria-hidden') !== 'false') return;
    if (activeConfirmResolve) {
        const resolver = activeConfirmResolve;
        activeConfirmResolve = null;
        resolver(false);
    }
    ov.style.display = 'none';
    ov.setAttribute('aria-hidden', 'true');
    $('#nav').inert = false;
    $('#main').inert = false;
    const target = dialogReturnFocus && dialogReturnFocus.isConnected ? dialogReturnFocus : null;
    dialogReturnFocus = null;
    if (target) target.focus({ preventScroll: true });
};

const opts = (l, sel, fn = x => x) => l.map(x => {
    const val = fn(x);
    return `<option value="${esc(val)}"${val === sel ? ' selected' : ''}>${esc(val)}</option>`;
}).join('');

const mOpts = sel => '<option value="">— elegir —</option>' + opts(D.m, sel, m => m.nombre);

const tg = f => {
    const d = f && f.querySelector('[data-deu]');
    if (d) d.style.display = f.tipo.value === 'Farmeo por Deuda' ? '' : 'none';
};

const validSum = d => {
    if ((Number(d.s) || 0) + (Number(d.a) || 0) + (Number(d.f) || 0) <= 0) {
        toast('Debes ingresar al menos 1 unidad en S, A o F.', 'er');
        return false;
    }
    return true;
};

function memberChecks(name, selected) {
    const picked = (selected || []).map(x => String(x));
    const chosen = new Set(picked.map(x => x.toLowerCase()));
    const names = D.m.map(m => m.nombre);
    picked.forEach(x => {
        if (!names.some(n => n.toLowerCase() === x.toLowerCase())) names.push(x);
    });
    return `<div class="perm-options">${names.map(nm => `
    <label class="perm-option">
      <input type="checkbox" name="${name}" data-multi value="${esc(nm)}" ${chosen.has(nm.toLowerCase()) ? 'checked' : ''}>
      <span>${esc(nm)}</span>
    </label>`).join('')}</div>`;
}

function wireExclude(f, selectName, checkName) {
    const sel = f[selectName];
    if (!sel) return () => { };
    const sync = () => {
        f.querySelectorAll(`input[name="${checkName}"]`).forEach(cb => {
            const same = !!sel.value && cb.value.toLowerCase() === sel.value.toLowerCase();
            cb.disabled = same;
            if (same) cb.checked = false;
            cb.closest('label').style.opacity = same ? '.45' : '';
        });
    };
    sel.addEventListener('change', sync);
    f.addEventListener('reset', () => setTimeout(sync));
    sync();
    return sync;
}

function farmForm(r) {
    const e = !!r;
    const f = modal(
        e ? 'Editar farmeo' : 'Nuevo farmeo',
        (e ? '' : pasteBox()) + `
      <label>Miembro que entrega</label>
      <select name="nombre" required>${mOpts(r && r.nombre)}</select>
      <label>Acompañantes (opcional)</label>
      ${memberChecks('acomp', r && r.acomp)}
      <div class="g2">
        <div>
          <label>Tipo</label>
          <select name="tipo">${opts(D.tipos, r && r.tipo)}</select>
        </div>
        <div>
          <label>Estado</label>
          <select name="estado">${opts(D.estados, r ? r.estado : 'Pendiente')}</select>
        </div>
      </div>
      <div data-deu style="display:none">
        <label>Deuda de (vacío = el mismo miembro)</label>
        <select name="deudor">${mOpts(r && r.deudor !== r.nombre ? r.deudor : '')}</select>
      </div>
      <div class="g3">
        <div><label>Suministro (S)</label><input type="number" name="s" min="0" value="${r ? r.s : 0}"></div>
        <div><label>Munición (A)</label><input type="number" name="a" min="0" value="${r ? r.a : 0}"></div>
        <div><label>Combustible (F)</label><input type="number" name="f" min="0" value="${r ? r.f : 0}"></div>
      </div>
      <label>Link de evidencia</label>
      <input type="url" name="link" required placeholder="https://discord.com/channels/…" value="${esc(r && r.link)}">
      <label>Nota / FOB</label>
      <textarea name="nota" rows="2">${esc(r && r.nota)}</textarea>`,
        (d, formEl) => {
            if (!validSum(d)) return false;
            if (d.tipo !== 'Farmeo por Deuda') d.deudor = '';
            const anotherBtn = formEl && formEl.querySelector('[data-a]');
            const keepModal = !!(anotherBtn && document.activeElement === anotherBtn);
            return act(e ? 'updateFarm' : 'addFarm', e ? { ...d, id: r.id || '', row: r.row, orig: r.nombre } : d, { keepModal });
        },
        { another: e ? '' : 'Guardar y crear otro' }
    );
    if (!f) return;
    f.tipo.onchange = () => tg(f);
    tg(f);
    wireExclude(f, 'nombre', 'acomp');
    if (!e) wirePaste(f, false);
}

function debtForm() {
    const f = modal(
        'Nueva deuda',
        pasteBox() + `
      <label>Responsable</label>
      <select name="nombre" required>${mOpts()}</select>
      <label>Acompañantes (opcional)</label>
      ${memberChecks('acomp', [])}
      <div class="g3">
        <div><label>Suministro (S)</label><input type="number" name="s" min="0" value="0"></div>
        <div><label>Munición (A)</label><input type="number" name="a" min="0" value="0"></div>
        <div><label>Combustible (F)</label><input type="number" name="f" min="0" value="0"></div>
      </div>
      <label>Link de evidencia</label>
      <input type="url" name="link" required placeholder="https://discord.com/channels/…">
      <label>Nota</label>
      <textarea name="nota" rows="2"></textarea>`,
        d => {
            if (!validSum(d)) return false;
            return act('addDebt', d);
        },
        { another: 'Guardar y otra' }
    );
    if (!f) return;
    wireExclude(f, 'nombre', 'acomp');
    wirePaste(f, true);
}

function memberForm(m) {
    const e = !!m;
    modal(
        e ? 'Editar miembro' : 'Nuevo miembro',
        `
      <label>Nickname</label>
      <input name="nombre" required placeholder="Nickname del miembro" value="${esc(m && m.nombre)}">
      <label>Discord ID</label>
      <input name="id" required inputmode="numeric" ${e && m.id ? 'readonly' : ''} placeholder="17–20 dígitos" value="${esc(m && m.id)}">
      <label>Rango</label>
      <select name="rango" required>${opts(D.rangos, m ? m.rango : '[Sld]')}</select>
      <label>Fecha de ingreso</label>
      <input type="date" name="ingreso" required value="${esc((m && m.ingreso) || new Date().toLocaleDateString('en-CA'))}">`,
        d => {
            const cleanId = String(d.id || '').replace(/\D/g, '');
            const nick = String(d.nombre || '').trim();
            return act(e ? 'editMember' : 'addMember', {
                ...d,
                nombre: nick,
                id: cleanId,
                orig: e ? m.nombre : '',
                alias: nick,
                permisos: e ? (m.permisos || '') : ''
            });
        },
        { okText: 'Guardar', another: e ? '' : 'Guardar y crear otro' }
    );
}

function fobVehicleForm(item, defaultCat = '') {
    const e = !!item;
    modal(
        e ? 'Editar elemento de FOB' : 'Agregar vehículo o construcción a FOB',
        `
      <label>Sección / Categoría de FOB</label>
      <select name="categoria" required>${opts(D.fobCategorias || FOB_CATEGORIES, item ? item.categoria : (defaultCat || FOB_CATEGORIES[0]))}</select>
      <div class="g2">
        <div>
          <label>Vehículo o construcción</label>
          <input name="nombre" required placeholder="Ej.: Camión logístico, Búnker…" value="${esc(item && item.nombre)}">
        </div>
        <div>
          <label>Cantidad requerida ([xN])</label>
          <input type="number" name="cantidad" min="1" required value="${item ? (item.cantidad || 1) : 1}">
        </div>
      </div>
      <div class="g2">
        <div>
          <label>Estado</label>
          <select name="estado">${opts(D.estadosVeh, item ? item.estado : 'Aceptado')}</select>
        </div>
        <div>
          <label>Construido / Desplegado</label>
          <select name="construido">${opts(['No', 'Sí'], item && item.construido ? 'Sí' : 'No')}</select>
        </div>
      </div>
      <label>Notas (opcional)</label>
      <textarea name="nota" rows="2" placeholder="Ubicación en FOB, prioridad o detalles…">${esc(item && item.nota)}</textarea>`,
        d => act(e ? 'updateVehicle' : 'addVehicle', e
            ? { ...item, ...d, esPersonal: false, cantidad: Math.max(1, Number(d.cantidad) || 1) }
            : { ...d, esPersonal: false, dueno: '', cantidad: Math.max(1, Number(d.cantidad) || 1) }),
        { another: e ? '' : 'Guardar y crear otro' }
    );
}

function personalVehicleForm(v, defaultCat = '') {
    const e = !!v;
    const owners = D.m.map(m => m.nombre);
    if (v && v.dueno && !owners.includes(v.dueno)) owners.push(v.dueno);
    const num = (name, label, val) =>
        `<div><label>${label}</label><input type="number" name="${name}" min="0" value="${val || 0}"></div>`;
    const f = modal(
        e ? 'Editar vehículo personal' : 'Nuevo vehículo personal',
        `
      <div class="g2">
        <div>
          <label>Vehículo personal</label>
          <input name="nombre" required placeholder="Ej.: Jeep, Tanque ligero, Helicóptero…" value="${esc(v && v.nombre)}">
        </div>
        <div>
          <label>Tipo de vehículo personal</label>
          <select name="categoria" required>${opts(D.personalCategorias || PERSONAL_CATEGORIES, v ? v.categoria : (defaultCat || PERSONAL_CATEGORIES[0]))}</select>
        </div>
      </div>
      <label>Dueño (farmeo personal)</label>
      <select name="dueno" required><option value="">— elegir —</option>${opts(owners, v && v.dueno)}</select>
      <label>Codueños / Apoyo (opcional)</label>
      ${memberChecks('subs', v && v.subs)}
      <label>Coste del vehículo</label>
      <div class="g3">
        ${num('cs', 'Suministro (S)', v && v.cs)}
        ${num('ca', 'Munición (A)', v && v.ca)}
        ${num('cf', 'Combustible (F)', v && v.cf)}
      </div>
      <label>Avance en Farmeo Personal</label>
      <div class="g3">
        ${num('rs', 'Suministro (S)', v && v.rs)}
        ${num('ra', 'Munición (A)', v && v.ra)}
        ${num('rf', 'Combustible (F)', v && v.rf)}
      </div>
      <div class="g2">
        <div>
          <label>Estado</label>
          <select name="estado">${opts(D.estadosVeh, v ? v.estado : 'Aceptado')}</select>
        </div>
        <div>
          <label>Construido</label>
          <select name="construido">${opts(['No', 'Sí'], v && v.construido ? 'Sí' : 'No')}</select>
        </div>
      </div>
      <label>Notas (opcional)</label>
      <textarea name="nota" rows="2">${esc(v && v.nota)}</textarea>`,
        d => act(e ? 'updateVehicle' : 'addVehicle', e
            ? { ...v, ...d, esPersonal: true, cantidad: 1 }
            : { ...d, esPersonal: true, cantidad: 1 }),
        { another: e ? '' : 'Guardar y crear otro' }
    );
    if (!f) return;
    wireExclude(f, 'dueno', 'subs');
}

function vehicleForm(v) {
    if (v && v.esPersonal) return personalVehicleForm(v);
    return fobVehicleForm(v);
}

function discForm(x) {
    const selectedPermissions = x.permisos || [];
    const permissionOptions = D.permisosDec.map(permission => `
    <label class="perm-option">
      <input type="checkbox" name="permisos" data-permission value="${esc(permission)}" ${selectedPermissions.includes(permission) ? 'checked' : ''}>
      <span>${esc(permission)}</span>
    </label>`).join('');
    modal(
        'Disciplina: ' + x.nombre,
        `
      <label>Riesgo de expulsión</label>
      <select name="riesgo">${opts(['Todo bien', 'Cosas por hablar', 'Posible expulsion', 'Expulsar'], x.riesgo)}</select>
      <label style="display:flex;align-items:center;gap:10px;cursor:pointer">
        <input type="checkbox" name="castigo" style="width:20px;height:20px" ${x.castigo ? 'checked' : ''}> Castigo activo
      </label>
      <label style="display:flex;align-items:center;gap:10px;cursor:pointer">
        <input type="checkbox" name="parte" style="width:20px;height:20px" ${x.parte ? 'checked' : ''}> Parte disciplinario
      </label>
      <label>Notas</label>
      <textarea name="notas" rows="3">${esc(x.notas)}</textarea>
      <label>Permisos de vehículo y construcción</label>
      <span class="help-text">Puedes seleccionar varias categorías.</span>
      <div class="perm-options">${permissionOptions}</div>`,
        d => act('setDisc', { ...d, nombre: x.nombre, castigo: !!d.castigo, parte: !!d.parte })
    );
}

function permForm(x) {
    modal(
        'Permiso: ' + x.nombre,
        `
      <div class="g2">
        <div><label>Inicio</label><input type="date" name="ini" value="${esc(x.ini)}"></div>
        <div><label>Fin (vacío = indefinido)</label><input type="date" name="fin" value="${esc(x.fin)}"></div>
      </div>`,
        d => act('setPerm', { ...d, nombre: x.nombre })
    );
}

function mapForm(m) {
    const editing = !!m;
    modal(
        editing ? 'Editar mapa' : 'Iniciar un nuevo mapa',
        `
      <label>Nombre del mapa</label>
      <input name="nombre" required value="${esc(editing ? m.nombre : `Mapa ${D.mapas.length + 1}`)}" placeholder="Ej.: Mapa de invierno">
      ${editing ? `
      <label>Fecha de inicio</label>
      <input type="date" name="inicio" value="${esc(m.inicio || '')}">
      <label>Estado</label>
      <select name="estado">${opts(['Activo', 'Cerrado'], m.estado)}</select>` : ''}
      <p class="help-text">${editing ? 'Al marcarlo Activo, los demás mapas quedarán cerrados.' : 'Los contadores del resumen empezarán desde cero. El historial de mapas anteriores se conservará.'}</p>`,
        d => act(editing ? 'updateMap' : 'newMap', editing ? { ...d, id: m.id } : d),
        { okText: editing ? 'Guardar cambios' : 'Iniciar mapa' }
    );
}