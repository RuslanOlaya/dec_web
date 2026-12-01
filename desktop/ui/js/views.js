const tbl = (h, r, empty, id = '') => r.length
    ? `<div class="tw" role="region" aria-label="Registros"><table${id ? ` id="${esc(id)}"    ` : ''}><thead><tr>${h.map(x => `<th class="${x[0] === '#' ? 'n' : ''}">${esc(x.replace(/^#/, ''))}</th>`).join('')}</tr></thead><tbody>${r.join('')}</tbody></table></div>`
    : `<div class="empty">${empty}</div>`;

const hit = (...v) => !q || v.join(' ').toLowerCase().includes(q.toLowerCase());
const tag = (t, c) => `<span class="tag ${c || ''}">${esc(t)}</span>`;

function buildMemberRows() {
    return D.m
        .filter(m => hit(m.nombre, m.alias, m.rango, m.id))
        .map(m => `
      <tr>
        <td>${tag(m.rango)}</td>
        <td>${esc(m.nombre)}</td>
        <td class="mu">${esc(m.alias || '—')}</td>
        <td>${esc(m.tiempo || '—')}</td>
        <td class="mu">${esc(m.id)}</td>
        <td><div class="row-actions">
          <button class="btn g s" data-do="em" data-n="${esc(m.nombre)}">Editar</button>
          <button class="btn s r" data-do="rm" data-n="${esc(m.nombre)}" data-id="${esc(m.id)}" aria-label="Dar de baja a ${esc(m.nombre)}">Dar de baja</button>
        </div></td>
      </tr>`);
}

function buildFarmRows() {
    return [...D.f]
        .filter(x =>
            (!flt.m || x.nombre === flt.m) &&
            (!flt.e || x.estado === flt.e) &&
            (!flt.t || x.tipo === flt.t) &&
            (!flt.map || x.mapId === flt.map) &&
            hit(x.nombre, x.nota, x.tipo, x.deudor, (x.acomp || []).join(' '))
        )
        .reverse()
        .slice(0, 300)
        .map(x => {
            const mapName = ((D.mapas || []).find(m => m.id === x.mapId) || {}).nombre || '—';
            const active = D.m.some(m => String(m.id) === String(x.discordId));
            return `
        <tr>
          <td>${esc(x.nombre)}${x.deudor && x.deudor !== x.nombre ? `<br><span class="mu small-note">↳ Deuda de: ${esc(x.deudor)}</span>` : ''}${x.acomp && x.acomp.length ? `<br><span class="mu small-note">+ Con: ${esc(x.acomp.join(', '))}</span>` : ''}</td>
          <td>${esc(mapName)}</td>
          <td>${esc(x.tipo)}</td>
          <td class="n">${nf(x.s)}</td>
          <td class="n">${nf(x.a)}</td>
          <td class="n">${nf(x.f)}</td>
          <td>${tag(x.estado, x.estado === 'Aprobado' ? 'ok' : x.estado === 'Denegado' ? 'er' : 'wa')}</td>
          <td class="mu" style="max-width:240px;overflow:hidden;text-overflow:ellipsis" title="${esc(x.nota)}">${esc(x.nota)}</td>
          <td><div class="row-actions">
            ${x.link ? `<a class="btn g s" href="${esc(x.link)}" target="_blank" rel="noopener">Ver</a>` : '<span class="er small-note">sin link</span>'}
            ${active ? `<button class="btn g s" data-do="ef" data-i="${x.row}">Editar</button>` : tag('Fuera del roster')}
            <button class="btn s r" data-do="df" data-i="${x.row}" aria-label="Eliminar farmeo de ${esc(x.nombre)}">Eliminar</button>
          </div></td>
        </tr>`;
        });
}

function getPersonalFarmTotals(ownerName) {
    if (!ownerName || !Array.isArray(D.f)) return { s: 0, a: 0, f: 0 };
    return D.f.reduce((acc, item) => {
        const sameOwner = String(item.nombre || '').toLowerCase() === String(ownerName).toLowerCase() ||
            (Array.isArray(item.acomp) && item.acomp.some(c => String(c).toLowerCase() === String(ownerName).toLowerCase()));
        if (!sameOwner) return acc;
        if (!/personal/i.test(String(item.tipo || '')) && !/veh[ií]culo\s*personal/i.test(String(item.nota || ''))) {
            return acc;
        }
        return {
            s: acc.s + (Number(item.s) || 0),
            a: acc.a + (Number(item.a) || 0),
            f: acc.f + (Number(item.f) || 0)
        };
    }, { s: 0, a: 0, f: 0 });
}

function buildFobSectionsHtml() {
    const categories = D.fobCategorias || FOB_CATEGORIES;
    const filteredCategories = vehFlt.fobCat ? categories.filter(c => c === vehFlt.fobCat) : categories;
    const mapNameOf = id => ((D.mapas || []).find(m => m.id === id) || {}).nombre || '—';

    return filteredCategories.map(cat => {
        const items = (D.fobItems || []).filter(x =>
            x.categoria === cat &&
            (!vehFlt.map || vehFlt.map === '__all__' || x.mapId === vehFlt.map) &&
            (!vehFlt.e || x.estado === vehFlt.e) &&
            (!vehFlt.c || (x.construido ? 'Sí' : 'No') === vehFlt.c) &&
            hit(x.nombre, x.categoria, x.nota, mapNameOf(x.mapId))
        );

        const rows = items.map(x => {
            const qty = Math.max(1, Number(x.cantidad) || 1);
            const isOldMap = D.mapa && x.mapId && x.mapId !== D.mapa.id;
            return `
        <tr>
          <td>${esc(x.nombre)}${isOldMap ? ` ${tag('Mapa anterior')}` : ''}${x.nota ? `<br><span class="mu small-note">${esc(x.nota)}</span>` : ''}</td>
          <td>${tag(`[x${qty}]`)}</td>
          <td>${esc(mapNameOf(x.mapId))}</td>
          <td>${tag(x.estado, x.estado === 'Aceptado' ? 'ok' : 'er')}</td>
          <td>${tag(x.construido ? 'Sí' : 'No', x.construido ? 'ok' : 'wa')}</td>
          <td><div class="row-actions">
            <button class="btn g s" data-do="ev" data-i="${x.row || x.id}">Editar</button>
            <button class="btn s r" data-do="dv" data-i="${x.row || x.id}" aria-label="Eliminar ${esc(x.nombre)}">Eliminar</button>
          </div></td>
        </tr>`;
        });

        return `
      <div style="margin-top:16px">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;flex-wrap:wrap">
          <h3 style="margin:0;font-size:1rem">${esc(cat)}</h3>
          <span class="mu small-note">${items.length} registro(s)</span>
        </div>
        ${tbl(
            ['Vehículo / Construcción', 'Cantidad', 'Mapa', 'Estado', 'Construido', 'Acciones'],
            rows,
            `Sin elementos registrados en ${esc(cat)}`
        )}
      </div>`;
    }).join('');
}

function buildPersonalVehicleRows() {
    const fmtRes = (vals, need) => {
        const hasNeed = (Number(need[0]) + Number(need[1]) + Number(need[2])) > 0;
        return ['S', 'A', 'F'].map((l, k) => {
            const ok = hasNeed && need[k] > 0 && vals[k] >= need[k];
            return `<span class="${ok ? 'ok' : ''}">${l} ${nf(vals[k])}/${nf(need[k])}</span>`;
        }).join(' · ');
    };
    const mapNameOf = id => ((D.mapas || []).find(m => m.id === id) || {}).nombre || '—';

    return [...(D.personales || [])]
        .filter(x =>
            (!vehFlt.map || vehFlt.map === '__all__' || x.mapId === vehFlt.map) &&
            (!vehFlt.pCat || x.categoria === vehFlt.pCat) &&
            (!vehFlt.pOwner || x.dueno === vehFlt.pOwner) &&
            (!vehFlt.e || x.estado === vehFlt.e) &&
            (!vehFlt.c || (x.construido ? 'Sí' : 'No') === vehFlt.c) &&
            hit(x.nombre, x.categoria, x.dueno, (x.subs || []).join(' '), x.nota, mapNameOf(x.mapId))
        )
        .reverse()
        .map(x => {
            const farm = getPersonalFarmTotals(x.dueno);
            const recVals = [
                Math.max(Number(x.rs) || 0, farm.s),
                Math.max(Number(x.ra) || 0, farm.a),
                Math.max(Number(x.rf) || 0, farm.f)
            ];
            const isOldMap = D.mapa && x.mapId && x.mapId !== D.mapa.id;
            return `
        <tr>
          <td>${esc(x.nombre)}${isOldMap ? ` ${tag('Mapa anterior')}` : ''}${x.nota ? `<br><span class="mu small-note">${esc(x.nota)}</span>` : ''}</td>
          <td>${tag(x.categoria || 'Ligeros')}</td>
          <td>${esc(mapNameOf(x.mapId))}</td>
          <td>${esc(x.dueno || '—')}${x.subs && x.subs.length ? `<br><span class="mu small-note">+ ${esc(x.subs.join(', '))}</span>` : ''}</td>
          <td>${fmtRes(recVals, [x.cs, x.ca, x.cf])}</td>
          <td>${tag(x.estado, x.estado === 'Aceptado' ? 'ok' : 'er')}</td>
          <td>${tag(x.construido ? 'Sí' : 'No', x.construido ? 'ok' : 'wa')}</td>
          <td><div class="row-actions">
            <button class="btn g s" data-do="ev" data-i="${x.row || x.id}">Editar</button>
            <button class="btn s r" data-do="dv" data-i="${x.row || x.id}" aria-label="Eliminar vehículo personal ${esc(x.nombre)}">Eliminar</button>
          </div></td>
        </tr>`;
        });
}

function buildDebtSummaryRows() {
    return D.cd
        .filter(r => hit(r[0], r[1]))
        .map(r => `
      <tr>
        <td>${esc(r[0])}</td>
        <td>${tag(r[1], r[1] === 'Con Deuda' ? 'er' : 'ok')}</td>
        <td class="n">${nf(r[2])}</td>
        <td class="n">${nf(r[3])}</td>
        <td class="n">${nf(r[4])}</td>
      </tr>`);
}

function buildDebtHistoryRows() {
    return [...D.de]
        .filter(x => hit(x.nombre, x.nota, (x.acomp || []).join(' ')))
        .reverse()
        .slice(0, 200)
        .map(x => `
      <tr>
        <td>${esc(x.nombre)}${x.acomp && x.acomp.length ? `<br><span class="mu small-note">+ Con: ${esc(x.acomp.join(', '))}</span>` : ''}</td>
        <td class="n ${x.s < 0 ? 'ok' : (x.s > 0 ? 'er' : 'mu')}">${nf(x.s)}</td>
        <td class="n ${x.a < 0 ? 'ok' : (x.a > 0 ? 'er' : 'mu')}">${nf(x.a)}</td>
        <td class="n ${x.f < 0 ? 'ok' : (x.f > 0 ? 'er' : 'mu')}">${nf(x.f)}</td>
        <td class="mu">${esc(x.nota)}</td>
        <td><div class="row-actions">
          ${x.link ? `<a class="btn g s" href="${esc(x.link)}" target="_blank" rel="noopener">Ver</a>` : ''}
          ${String(x.nota).includes('[ref:') ? '' : `<button class="btn s r" data-do="dd" data-i="${x.row}" aria-label="Eliminar movimiento de deuda de ${esc(x.nombre)}">Eliminar</button>`}
        </div></td>
      </tr>`);
}

function buildControlRows() {
    return D.d
        .filter(x => hit(x.nombre, x.riesgo, x.notas, (x.permisos || []).join(' ')))
        .map(x => {
            const p = D.p.find(y => y.nombre === x.nombre) || {};
            const rCls = x.riesgo === 'Todo bien' ? 'ok' : (x.riesgo === 'Expulsar' ? 'er' : 'wa');
            return `
        <tr>
          <td>${esc(x.nombre)}</td>
          <td>${tag(x.riesgo, rCls)}</td>
          <td>${x.castigo ? 'Sí' : '—'}</td>
          <td>${x.parte ? 'Sí' : '—'}</td>
          <td>${p.ini ? `${esc(p.ini)} → ${esc(p.fin || 'indefinido')}` : '—'}</td>
          <td>${esc(p.rest || '—')}</td>
          <td>${x.permisos && x.permisos.length ? x.permisos.map(esc).join(', ') : '—'}</td>
          <td><div class="row-actions">
            <button class="btn g s" data-do="di" data-n="${esc(x.nombre)}">Disciplina</button>
            <button class="btn g s" data-do="pe" data-n="${esc(x.nombre)}">Permiso</button>
          </div></td>
        </tr>`;
        });
}

function buildAuditRows() {
    return (D.logs || [])
        .filter(x => (!logFlt.mod || x.modulo === logFlt.mod) && hit(x.operador, x.correo, x.modulo, x.accion, x.detalle, x.fecha))
        .map(x => {
            const accLower = String(x.accion || '').toLowerCase();
            const cls = /eliminar|baja|denegar/.test(accLower) ? 'er'
                : (/crear|aprobar|nuevo|reingreso/.test(accLower) ? 'ok' : 'wa');
            return `
        <tr>
          <td class="mu">${esc(x.fecha || '—')}</td>
          <td><strong>${esc(x.operador || 'No identificado')}</strong>${x.correo ? `<br><span class="mu small-note">${esc(x.correo)}</span>` : ''}</td>
          <td>${esc(x.modulo || '—')}</td>
          <td>${tag(x.accion || '—', cls)}</td>
          <td style="white-space:normal;min-width:240px">${esc(x.detalle || '—')}</td>
        </tr>`;
        });
}

function applyMobileLabels(root) {
    root.querySelectorAll('.tw table').forEach(table => {
        const labels = Array.from(table.querySelectorAll('thead th'), th => th.textContent.trim());
        table.querySelectorAll('tbody tr').forEach(tr => {
            Array.from(tr.cells).forEach((cell, index) => {
                if (!cell.dataset.label) cell.dataset.label = labels[index] || 'Dato';
            });
        });
    });
}

function updateTableBody(tableId, htmlRows) {
    const table = document.getElementById(tableId);
    if (!table) return false;
    const tbody = table.querySelector('tbody');
    if (!tbody) return false;
    tbody.innerHTML = htmlRows.join('');
    applyMobileLabels(table.parentElement);
    return true;
}

function filterInPlace() {
    if (tab === 'miembros' && updateTableBody('tblMiembros', buildMemberRows())) return true;
    if (tab === 'farmeos' && updateTableBody('tblFarmeos', buildFarmRows())) return true;
    if (tab === 'vehiculos' && updateTableBody('tblVehiculosPersonales', buildPersonalVehicleRows())) return true;
    if (tab === 'deudas' && updateTableBody('tblDeudasRes', buildDebtSummaryRows()) && updateTableBody('tblDeudasHist', buildDebtHistoryRows())) return true;
    if (tab === 'control' && updateTableBody('tblControl', buildControlRows())) return true;
    if (tab === 'auditoria' && updateTableBody('tblAuditoria', buildAuditRows())) return true;
    return false;
}

const views = {
    home() {
        const activeIds = new Set(D.m.map(member => String(member.id)));
        const summaryMap = (D.mapas || []).find(map => map.id === farmSummaryMap) || D.mapa;
        farmSummaryMap = summaryMap ? summaryMap.id : '';
        const sum = k => D.m.reduce((total, member) => {
            const byMap = ((D.totalesPorMapa && summaryMap && D.totalesPorMapa[summaryMap.id]) || {})[String(member.id)] || {};
            return total + (Number(byMap[k]) || 0);
        }, 0);
        const cd = D.cd.filter(r => r[1] === 'Con Deuda').length;
        const pe = D.f.filter(x =>
            D.mapa &&
            x.mapId === D.mapa.id &&
            x.estado === 'Pendiente' &&
            activeIds.has(String(x.discordId))
        );
        const mapFarms = [...D.f]
            .filter(x => summaryMap && x.mapId === summaryMap.id)
            .reverse()
            .map(x => {
                const active = D.m.some(m => String(m.id) === String(x.discordId));
                return `
          <tr>
            <td>${esc(x.nombre)}${x.deudor && x.deudor !== x.nombre ? `<br><span class="mu small-note">↳ Deuda de: ${esc(x.deudor)}</span>` : ''}${x.acomp && x.acomp.length ? `<br><span class="mu small-note">+ Con: ${esc(x.acomp.join(', '))}</span>` : ''}</td>
            <td>${esc(x.tipo)}</td>
            <td class="n">${nf(x.s)}</td>
            <td class="n">${nf(x.a)}</td>
            <td class="n">${nf(x.f)}</td>
            <td>${tag(x.estado, x.estado === 'Aprobado' ? 'ok' : x.estado === 'Denegado' ? 'er' : 'wa')}</td>
            <td class="mu" style="max-width:240px;overflow:hidden;text-overflow:ellipsis" title="${esc(x.nota)}">${esc(x.nota)}</td>
            <td><div class="row-actions">
              ${x.link ? `<a class="btn g s" href="${esc(x.link)}" target="_blank" rel="noopener">Ver</a>` : '<span class="er small-note">sin link</span>'}
              ${active ? `<button class="btn g s" data-do="ef" data-i="${x.row}">Editar</button>` : tag('Fuera del roster')}
              <button class="btn s r" data-do="df" data-i="${x.row}" aria-label="Eliminar farmeo de ${esc(x.nombre)}">Eliminar</button>
            </div></td>
          </tr>`;
            });
        const memberTotals = D.m.map(member => {
            const id = String(member.id);
            const allMaps = (D.totalesTodosMapas && D.totalesTodosMapas[id]) || { s: 0, a: 0, f: 0 };
            const byMap = ((D.totalesPorMapa && summaryMap && D.totalesPorMapa[summaryMap.id]) || {})[id] || { s: 0, a: 0, f: 0 };
            return `
        <tr>
          <td>${esc(member.nombre)}</td>
          <td class="n">${nf(allMaps.s)}</td>
          <td class="n">${nf(allMaps.a)}</td>
          <td class="n">${nf(allMaps.f)}</td>
          <td class="n">${nf(byMap.s)}</td>
          <td class="n">${nf(byMap.a)}</td>
          <td class="n">${nf(byMap.f)}</td>
        </tr>`;
        });
        const mapLabel = summaryMap ? summaryMap.nombre : 'Mapa actual';
        return `
      <p class="mu" style="margin:-6px 0 16px">Mapa actual: <strong>${esc(D.mapa ? D.mapa.nombre : 'Sin mapa activo')}</strong></p>
      <div class="cards">
        <div class="card"><b>${D.m.length}</b><span>Miembros activos</span></div>
        <div class="card"><b>${nf(sum('s'))}</b><span>Suministro del mapa</span></div>
        <div class="card"><b>${nf(sum('a'))}</b><span>Munición del mapa</span></div>
        <div class="card"><b>${nf(sum('f'))}</b><span>Combustible del mapa</span></div>
        <div class="card"><b class="${cd ? 'er' : 'ok'}">${cd}</b><span>Con deuda</span></div>
        <div class="card"><b class="${pe.length ? 'wa' : ''}">${pe.length}</b><span>Farmeos pendientes</span></div>
      </div>
      <h2>Farmeo por miembro</h2>
      <div class="summary-map-panel">
        <div class="summary-map-copy">
          <strong>Acumulado de todos los mapas</strong>
          <span>Elige un mapa para consultar el detalle individual y los farmeos registrados en él.</span>
        </div>
        <div class="map-picker">
          <label for="summaryMap">Desglose por mapa</label>
          <select id="summaryMap" aria-label="Mapa para consultar el detalle de farmeo">
            ${(D.mapas || []).map(map => `<option value="${esc(map.id)}"${summaryMap && map.id === summaryMap.id ? ' selected' : ''}>${esc(map.nombre)}</option>`).join('')}
          </select>
        </div>
      </div>
      ${tbl(
            ['Nickname', '#S total', '#A total', '#F total', `#S · ${mapLabel}`, `#A · ${mapLabel}`, `#F · ${mapLabel}`],
            memberTotals,
            'Sin miembros activos'
        )}
      <h2 style="margin-top:20px">Farmeos en ${esc(mapLabel)}</h2>
      ${tbl(
            ['Miembro', 'Tipo', '#S', '#A', '#F', 'Estado', 'Nota', 'Acciones'],
            mapFarms,
            `Sin farmeos en ${esc(mapLabel)}`
        )}
      <h2 style="margin-top:20px">Pendientes de revisión</h2>
      ${tbl(
            ['Miembro', 'Tipo', '#S', '#A', '#F', 'Nota', 'Acciones'],
            pe.map(x => `
          <tr>
            <td>${esc(x.nombre)}</td>
            <td>${esc(x.tipo)}</td>
            <td class="n">${nf(x.s)}</td>
            <td class="n">${nf(x.a)}</td>
            <td class="n">${nf(x.f)}</td>
            <td class="mu" style="max-width:240px;overflow:hidden;text-overflow:ellipsis" title="${esc(x.nota)}">${esc(x.nota)}</td>
            <td><div class="row-actions">
              ${x.link ? `<a class="btn g s" href="${esc(x.link)}" target="_blank" rel="noopener">Ver</a>` : ''}
              <button class="btn s ok-btn" data-do="ok" data-i="${x.row}" title="Aprobar farmeo">Aprobar</button>
              <button class="btn s r" data-do="no" data-i="${x.row}" title="Denegar farmeo">Denegar</button>
            </div></td>
          </tr>`),
            'Nada pendiente 🎉'
        )}`;
    },

    miembros() {
        return `
      <div class="bar">
        <input id="q" placeholder="Buscar por nickname, alias o ID…" value="${esc(q)}">
        <button class="btn" data-do="nm">+ Nuevo miembro</button>
      </div>
      ${tbl(['Rango', 'Nickname', 'Alias', 'En el barracón', 'Discord ID', 'Acciones'], buildMemberRows(), 'Sin resultados', 'tblMiembros')}`;
    },

    farmeos() {
        return `
      <div class="bar">
        <input id="q" placeholder="Buscar…" value="${esc(q)}">
        <select id="fm"><option value="">Todos los miembros</option>${opts(D.m, flt.m, m => m.nombre)}</select>
        <select id="fmap"><option value="">Todos los mapas</option>${(D.mapas || []).map(m => `<option value="${esc(m.id)}"${m.id === flt.map ? ' selected' : ''}>${esc(m.nombre)}</option>`).join('')}</select>
        <select id="ft"><option value="">Todo tipo</option>${opts(D.tipos, flt.t)}</select>
        <select id="fe"><option value="">Todo estado</option>${opts(D.estados, flt.e)}</select>
        <button class="btn" data-do="nf">+ Nuevo farmeo</button>
      </div>
      ${tbl(['Miembro', 'Mapa', 'Tipo', '#S', '#A', '#F', 'Estado', 'Nota', 'Acciones'], buildFarmRows(), 'Sin farmeos', 'tblFarmeos')}
      <p class="mu small-note" style="margin-top:10px">Se muestran los 300 registros más recientes de la selección.</p>`;
    },

    vehiculos() {
        const selectedMapId = vehFlt.map || (D.mapa && D.mapa.id) || '';
        const selectedMapObj = (D.mapas || []).find(m => m.id === selectedMapId);
        const isViewingPastMap = selectedMapId && selectedMapId !== '__all__' && D.mapa && selectedMapId !== D.mapa.id;
        const builtPersonal = (D.personales || []).filter(x =>
            (!selectedMapId || selectedMapId === '__all__' || x.mapId === selectedMapId) && x.construido
        ).length;
        const personalCount = (D.personales || []).filter(x =>
            !selectedMapId || selectedMapId === '__all__' || x.mapId === selectedMapId
        ).length;

        return `
      <div class="bar">
        <input id="q" placeholder="Buscar vehículo, construcción, dueño o nota…" value="${esc(q)}">
        <select id="vmap">
          <option value="__all__"${selectedMapId === '__all__' ? ' selected' : ''}>Todos los mapas (historial)</option>
          ${(D.mapas || []).map(m => `<option value="${esc(m.id)}"${m.id === selectedMapId ? ' selected' : ''}>${esc(m.nombre)}</option>`).join('')}
        </select>
        <select id="ve"><option value="">Todo estado</option>${opts(D.estadosVeh, vehFlt.e)}</select>
        <select id="vc"><option value="">Construido: todos</option>${opts(['Sí', 'No'], vehFlt.c)}</select>
        <button class="btn" data-do="nfob">+ Agregar a FOB</button>
        <button class="btn g" data-do="npv">+ Vehículo personal</button>
      </div>
      ${isViewingPastMap ? `<p class="wa small-note" style="margin:0 0 12px">Estás consultando un mapa anterior (${esc(selectedMapObj ? selectedMapObj.nombre : selectedMapId)}). Los nuevos registros se crean en el mapa activo (${esc(D.mapa ? D.mapa.nombre : 'Sin mapa')}).</p>` : ''}

      <h2>Vehículos y construcciones de la FOB</h2>
      <div class="bar">
        <select id="vfobcat"><option value="">Todas las categorías FOB</option>${opts(D.fobCategorias || FOB_CATEGORIES, vehFlt.fobCat)}</select>
      </div>
      ${buildFobSectionsHtml()}

      <h2 style="margin-top:28px">Vehículos personales (Farmeo Personal)</h2>
      <p class="mu small-note" style="margin:-4px 0 12px">Categorías personales: Ligeros, Blindados, Aéreos y Marítimos. El avance toma el farmeo personal del dueño.</p>
      <div class="bar">
        <select id="vpcat"><option value="">Todos los tipos personales</option>${opts(D.personalCategorias || PERSONAL_CATEGORIES, vehFlt.pCat)}</select>
        <select id="vpowner"><option value="">Todos los dueños</option>${opts(D.m, vehFlt.pOwner, m => m.nombre)}</select>
      </div>
      ${tbl(
            ['Vehículo personal', 'Categoría', 'Mapa', 'Dueño', 'Farmeo / Coste', 'Estado', 'Construido', 'Acciones'],
            buildPersonalVehicleRows(),
            'Sin vehículos personales registrados',
            'tblVehiculosPersonales'
        )}
      <p class="mu small-note" style="margin-top:10px">${personalCount} vehículo(s) personal(es) · ${builtPersonal} construido(s) · Mapa activo: ${esc(D.mapa ? D.mapa.nombre : 'Sin mapa')}.</p>`;
    },

    deudas() {
        return `
      <div class="bar">
        <input id="q" placeholder="Buscar…" value="${esc(q)}">
        <button class="btn" data-do="nd">+ Nueva deuda</button>
      </div>
      ${tbl(['Miembro', 'Estado', '#S', '#A', '#F'], buildDebtSummaryRows(), 'Sin miembros', 'tblDeudasRes')}
      <h2 style="margin-top:22px">Historial (rojo = deuda, verde = abono)</h2>
      ${tbl(['Miembro', '#S', '#A', '#F', 'Nota', 'Acciones'], buildDebtHistoryRows(), 'Sin movimientos', 'tblDeudasHist')}`;
    },

    control() {
        return `
      <div class="bar">
        <input id="q" placeholder="Buscar…" value="${esc(q)}">
      </div>
      ${tbl(['Miembro', 'Riesgo', 'Castigo', 'Parte', 'Permiso', 'Restante', 'Permisos vehículo / construcción', 'Acciones'], buildControlRows(), 'Sin resultados', 'tblControl')}`;
    },

    auditoria() {
        const allLogs = D.logs || [];
        const mods = Array.from(new Set(allLogs.map(x => x.modulo).filter(Boolean)));
        return `
      <div class="bar">
        <input id="q" placeholder="Buscar operador, miembro o detalle…" value="${esc(q)}">
        <select id="lmod"><option value="">Todos los módulos</option>${opts(mods, logFlt.mod)}</select>
      </div>
      ${tbl(['Fecha / Hora', 'Operador', 'Módulo', 'Acción', 'Detalle'], buildAuditRows(), 'Sin eventos de auditoría registrados', 'tblAuditoria')}
      <p class="mu small-note" style="margin-top:10px">Se muestran los últimos 300 cambios registrados en Auditoría.</p>`;
    },

    herr() {
        const maps = (D.mapas || []).map(m => `
      <tr>
        <td>${esc(m.nombre)}</td>
        <td>${esc(m.inicio || '—')}</td>
        <td>${tag(m.estado, m.estado === 'Activo' ? 'ok' : '')}</td>
        <td>
          <div class="row-actions">
            <button class="btn g s" data-do="emap" data-i="${esc(m.id)}">Editar</button>
            <button class="btn r s" data-do="dmap" data-i="${esc(m.id)}">Eliminar</button>
          </div>
        </td>
      </tr>`);
        return `
      <h2>Mapas</h2>
      <p class="mu">Mapa actual: <strong>${esc(D.mapa ? D.mapa.nombre : 'Sin mapa activo')}</strong>. Iniciar otro mapa reinicia los contadores del resumen sin borrar el historial.</p>
      <div class="bar"><button class="btn" data-do="nmap">+ Iniciar nuevo mapa</button></div>
      ${tbl(['Mapa', 'Fecha de inicio', 'Estado', 'Acciones'], maps, 'Sin mapas')}
      <h2 style="margin-top:24px">Mantenimiento</h2>
      <p class="mu">Verifica formatos, fórmulas, IDs y consistencia de registros.</p>
      <button class="btn" data-do="rp">Diagnosticar y reparar</button>
      <div id="rep" style="margin-top:14px;white-space:pre-wrap"></div>`;
    }
};