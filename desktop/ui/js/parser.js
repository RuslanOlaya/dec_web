function parse(t, isDebt = false) {
    const o = { tipo: 'Farmeo Regular', s: 0, a: 0, f: 0, nota: '', link: '', lider: null, deudor: null, acomp: [] };
    if (!t) return o;

    const g = re => {
        const m = t.match(re);
        return m ? m[1].trim() : '';
    };

    const who = labels => {
        const i = g(new RegExp('(?:' + labels + ')\\s*:\\s*<@!?(\\d+)>', 'i'));
        if (i) return { id: i };
        const u = g(new RegExp('(?:' + labels + ')\\s*:\\s*@([^\\s\\n\\r<>@]+)', 'i'));
        return u ? { user: u } : null;
    };

    const block = re => {
        const m = t.match(re);
        if (!m) return '';
        const lines = t.slice(m.index + m[0].length).split(/\r?\n/);
        const items = [];
        for (let i = 0; i < lines.length; i++) {
            const l = lines[i].trim();
            if (!l) { if (i > 0 && items.length) break; continue; }
            items.push(l.replace(/^[-•*]\s*/, ''));
        }
        return items.join(', ');
    };

    const tpRaw = g(/Tipo\s*:\s*([^\n\r]+)/i);
    const tp = tpRaw.toLowerCase();
    if (tp.includes('deuda')) o.tipo = 'Farmeo por Deuda';
    else if (tp.includes('personal')) o.tipo = 'Farmeo Personal';
    else if (tp.includes('espec')) o.tipo = 'Farmeo Específico';

    if (isDebt) {
        o.lider = who('Responsable(?:\\(s\\))?|Deudor|Sancionado|Miembro|Lider|Líder')
            || (t.match(/<@!?(\d+)>/) ? { id: t.match(/<@!?(\d+)>/)[1] } : null);
    } else {
        o.lider = who('Lider|Líder|Recolector|Miembro')
            || (t.match(/<@!?(\d+)>/) ? { id: t.match(/<@!?(\d+)>/) [1] } : null);
        o.deudor = who('Responsable de la Deuda|Responsable|Deudor');
    }

    const people = labels => {
        const m = t.match(new RegExp('(?:' + labels + ')[ \\t]*:[ \\t]*([^\\r\\n]*)', 'i'));
        if (!m) return [];
        const out = [];
        const re = /<@!?(\d+)>|@([^\s<>@,;]+)/g;
        let x;
        while ((x = re.exec(m[1]))) out.push(x[1] ? { id: x[1] } : { user: x[2] });
        return out;
    };
    o.acomp = people('Participantes?|Acompañantes?|Compañeros?');
    if (!o.acomp.length && isDebt) o.acomp = people('Responsable(?:\\(s\\))?').slice(1);

    const rec = t.match(/Recursos obtenidos\s*:\s*([^\r\n]*)/i);
    let rt = rec ? rec[1] : '';
    if (rec && !rt.trim()) {
        rt = t.slice(rec.index + rec[0].length).split(/\r?\n/).find(l => l.trim()) || '';
    }
    if (!rec) {
        const d = g(/Deuda asignada\s*:\s*([^\n\r]+)/i);
        rt = d || block(/^[ \t]*Deuda[ \t]*:/im) || t;
    }

    const n = re => {
        const m = rt.match(re);
        return m ? Number(m[1]) : 0;
    };
    o.s = n(/(\d+)\s*(?:S\b|Suministro\b)/i);
    o.a = n(/(\d+)\s*(?:A\b|M\b|Municion\b|Munición\b)/i);
    o.f = n(/(\d+)\s*(?:F\b|Combustible\b)/i);

    const fob = block(/(?:FOB Destino|Ubicación|Destino)[ \t]*:/i);
    const deudaAsig = block(/Deuda asignada[ \t]*:/i);
    const elem = block(/Elementos?(?:\(s\))?(?: involucrados?(?:\(s\))?)?[ \t]*:/i);
    const movimiento = /toma|devoluci|p[eé]rdida/i.test(tpRaw) ? tpRaw : '';
    const nt = g(/(?:Notas|Nota|Observaciones|Informe de lo sucedido)[ \t]*:[ \t]*([\s\S]*?)(?=\r?\n[ \t]*Evidencia[ \t]*:|$)/i)
        .replace(/^\(?\s*opcional\s*\)?$/i, '');
    o.nota = [
        movimiento && ('Tipo: ' + movimiento),
        fob && ('Destino: ' + fob),
        deudaAsig && ('Deuda asignada: ' + deudaAsig),
        elem && ('Elemento: ' + elem),
        nt
    ].filter(Boolean).join(' | ');
    o.link = (t.match(/https?:\/\/[^\s<>)]+/i) || [''])[0];
    return o;
}

const findMember = w => {
    if (!w) return '';
    if (w.id) {
        const m = D.m.find(x => String(x.id).trim() === String(w.id).trim());
        return m ? m.nombre : '';
    }
    const u = String(w.user || '').toLowerCase();
    const exact = D.m.filter(x => [x.nombre, x.alias].some(v => String(v || '').trim().toLowerCase() === u));
    if (exact.length === 1) return exact[0].nombre;
    const partial = D.m.filter(x => String(x.nombre || '').toLowerCase().includes(u));
    return partial.length === 1 ? partial[0].nombre : '';
};

function pasteBox() {
    return `
    <div class="paste-box">
      <label>Pegar informe de Discord (opcional)</label>
      <textarea rows="3" data-raw placeholder="Pega aquí el bloque y pulsa Extraer datos"></textarea>
      <div style="display:flex;align-items:center;gap:10px;margin-top:6px;flex-wrap:wrap">
        <button type="button" class="btn g s" data-ex>⚡ Extraer datos</button>
        <span data-msg class="wa small-note"></span>
      </div>
    </div>`;
}

function wirePaste(f, isDebt) {
    f.querySelector('[data-ex]').onclick = () => {
        const raw = f.querySelector('[data-raw]').value;
        const p = parse(raw, isDebt);
        const msg = f.querySelector('[data-msg]');
        const set = (n, v) => { if (f[n]) f[n].value = v; };

        const nm = findMember(p.lider);
        set('nombre', nm);
        if (f.nombre) f.nombre.dispatchEvent(new Event('change'));

        if (!isDebt) {
            set('tipo', p.tipo);
            const dn = findMember(p.deudor);
            set('deudor', dn && dn !== nm ? dn : '');
            tg(f);
        }

        ['s', 'a', 'f', 'nota'].forEach(k => set(k, p[k]));
        if (p.link) set('link', p.link);

        const checks = f.querySelectorAll('input[data-multi][name="acomp"]');
        let acompTxt = '';
        if (checks.length) {
            const wanted = new Set();
            let missing = 0;
            (p.acomp || []).forEach(w => {
                const who = findMember(w);
                if (!who) missing++;
                else if (who !== nm) wanted.add(who.toLowerCase());
            });
            checks.forEach(cb => { cb.checked = !cb.disabled && wanted.has(cb.value.toLowerCase()); });
            if (wanted.size) acompTxt += ` Acompañantes: ${wanted.size}.`;
            if (missing) acompTxt += ` ${missing} participante(s) sin identificar: márcalos abajo.`;
        }

        if (nm) {
            msg.className = 'ok small-note';
            msg.textContent = `✓ Extraído para ${nm}.${acompTxt} Revisa y guarda.`;
        } else {
            msg.className = 'wa small-note';
            msg.textContent = 'No se identificó al miembro automáticamente; selecciónalo abajo.';
        }
    };
}