from datetime import datetime, timezone
from typing import Any, Optional
from pydantic import BaseModel, ConfigDict, Field

from fastapi import Depends, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.orm import Session

try:
    from .db import Base, engine, get_db
    from .models import (
        Auditoria,
        Deuda,
        Disciplina,
        Farmeo,
        Mapa,
        Miembro,
        Permiso,
        Vehiculo,
    )
except ImportError:
    from db import Base, engine, get_db
    from models import (
        Auditoria,
        Deuda,
        Disciplina,
        Farmeo,
        Mapa,
        Miembro,
        Permiso,
        Vehiculo,
    )

Base.metadata.create_all(bind=engine)

app = FastAPI(title="Panel DEC API", version="1.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://127.0.0.1:8000",
        "http://localhost:8000",
        "null",
    ],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

ADMIN_RANGOS = {"[Cb]", "[Cb*]", "[**]"}
RANGOS_LISTA = ["[Sld]", "[Cb]", "[Cb*]", "[**]"]
TIPOS_FARMEO = ["Farmeo Regular", "Farmeo por Deuda", "Farmeo Personal", "Farmeo Específico"]
ESTADOS_FARMEO = ["Pendiente", "Aprobado", "Denegado"]
ESTADOS_VEHICULO = ["Aceptado", "Rechazado"]
PERMISOS_DEC = ["Ligeros", "Blindados", "Aéreos", "Construcción", "Reciclaje"]


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


def today_iso() -> str:
    return utc_now().date().isoformat()


def parse_csv_list(raw: Optional[str]) -> list[str]:
    if not raw:
        return []
    return [item.strip() for item in str(raw).split(",") if item.strip()]


def to_csv_list(val: Any) -> str:
    if isinstance(val, list):
        return ", ".join(str(x).strip() for x in val if str(x).strip())
    if not val:
        return ""
    return ", ".join(item.strip() for item in str(val).split(",") if item.strip())


def format_duration_since(start_str: Optional[str]) -> str:
    if not start_str:
        return "—"
    try:
        dt = datetime.strptime(str(start_str).strip()[:10], "%Y-%m-%d").date()
        days = max(0, (utc_now().date() - dt).days)
        if days < 30:
            return f"{days} día{'s' if days != 1 else ''}"
        months = days // 30
        rem_days = days % 30
        if rem_days:
            return f"{months} mes{'es' if months != 1 else ''}, {rem_days} d"
        return f"{months} mes{'es' if months != 1 else ''}"
    except Exception:
        return str(start_str)


def compute_remaining(ini_str: Optional[str], fin_str: Optional[str]) -> str:
    if not ini_str:
        return "—"
    if not fin_str:
        return "Indefinido"
    try:
        end_dt = datetime.strptime(str(fin_str).strip()[:10], "%Y-%m-%d").date()
        diff = (end_dt - utc_now().date()).days
        if diff < 0:
            return "Vencido"
        if diff == 0:
            return "Vence hoy"
        return f"{diff} día{'s' if diff != 1 else ''}"
    except Exception:
        return "—"


def get_active_map(db: Session, create_if_missing: bool = False) -> Optional[Mapa]:
    maps = db.query(Mapa).order_by(Mapa.id.asc()).all()
    active = next((m for m in maps if (m.estado or "").strip() == "Activo"), None)
    if active:
        return active
    if maps:
        return maps[-1]
    if create_if_missing:
        m = Mapa(id="map_1", nombre="Mapa 1", fecha_inicio=today_iso(), estado="Activo")
        db.add(m)
        db.flush()
        return m
    return None


def resolve_actor_name(payload_actor: Optional[str], payload_underscore_actor: Optional[str]) -> str:
    return (payload_actor or payload_underscore_actor or "").strip()


def assert_admin_actor(db: Session, actor_name: str, modulo: str, accion: str) -> Miembro:
    clean = (actor_name or "").strip()
    if not clean:
        raise HTTPException(
            status_code=403,
            detail="Debes seleccionar un operador autorizado ([Cb], [Cb*] o [**]) en 'Operando como'.",
        )

    member = (
        db.query(Miembro)
        .filter(Miembro.activo.is_(True), Miembro.nombre.ilike(clean))
        .first()
    )
    if not member or (member.rango or "").strip() not in ADMIN_RANGOS:
        db.add(
            Auditoria(
                fecha_hora=utc_now(),
                operador=clean,
                modulo="Seguridad",
                accion="Acceso denegado",
                detalle=f"Intento en {modulo} ({accion}) sin rango [Cb], [Cb*] o [**]",
            )
        )
        db.commit()
        raise HTTPException(
            status_code=403,
            detail="Acceso denegado: solo los rangos [Cb], [Cb*] y [**] pueden realizar modificaciones.",
        )
    return member


def log_audit(db: Session, actor_member: Miembro, modulo: str, accion: str, detalle: str) -> None:
    db.add(
        Auditoria(
            fecha_hora=utc_now(),
            operador=f"{actor_member.nombre} {actor_member.rango}".strip(),
            modulo=modulo,
            accion=accion,
            detalle=detalle,
        )
    )


def ensure_member_records(db: Session, nombre: str) -> None:
    if not db.query(Disciplina).filter(Disciplina.miembro == nombre).first():
        db.add(
            Disciplina(
                miembro=nombre,
                riesgo_expulsion="Todo bien",
                castigo=False,
                parte_disciplinario=False,
                notas="",
            )
        )
    if not db.query(Permiso).filter(Permiso.miembro == nombre).first():
        db.add(Permiso(miembro=nombre, inicio="", fin=""))


def sync_debt_for_farm(db: Session, farm: Farmeo) -> None:
    ref_tag = f"[ref:{farm.id}]"
    existing = db.query(Deuda).filter(Deuda.notas.contains(ref_tag)).all()
    for row in existing:
        db.delete(row)

    total_res = (farm.suministro or 0) + (farm.municion or 0) + (farm.combustible or 0)
    if (farm.tipo or "").strip() == "Farmeo por Deuda" and (farm.estado or "").strip() == "Aprobado" and total_res > 0:
        debtor = (farm.deuda_asociada or "").strip() or farm.miembro
        db.add(
            Deuda(
                miembro=debtor,
                suministro=-abs(int(farm.suministro or 0)),
                municion=-abs(int(farm.municion or 0)),
                combustible=-abs(int(farm.combustible or 0)),
                notas=f"Abono automático por farmeo de {farm.miembro} {ref_tag}".strip(),
                link_evidencia=farm.link_evidencia or "",
                acompanantes=farm.acompanantes or "",
                creado_en=utc_now(),
            )
        )


def delete_debt_ref_for_farm(db: Session, farm_id: str) -> None:
    if not farm_id:
        return
    ref_tag = f"[ref:{farm_id}]"
    for row in db.query(Deuda).filter(Deuda.notas.contains(ref_tag)).all():
        db.delete(row)


# --- Modelos Pydantic ---

class ActorMixin(BaseModel):
    actor: Optional[str] = None

    model_config = ConfigDict(extra="allow", populate_by_name=True)

    def actor_str(self) -> str:
        underscore_actor = getattr(self, "_actor", None)
        return resolve_actor_name(self.actor, underscore_actor)


class MapCreateIn(ActorMixin):
    nombre: str = Field(..., min_length=1)


class MapUpdateIn(ActorMixin):
    id: str = Field(..., min_length=1)
    nombre: str = Field(..., min_length=1)
    inicio: Optional[str] = None
    estado: str = "Activo"


class MapDeleteIn(ActorMixin):
    id: str = Field(..., min_length=1)


class MemberCreateIn(ActorMixin):
    nombre: str = Field(..., min_length=1)
    id: str = Field(..., min_length=1)
    rango: str = "[Sld]"
    ingreso: Optional[str] = None
    alias: Optional[str] = None
    permisos: Any = ""
    force: int = 0
    historyChoice: Optional[str] = None


class MemberEditIn(ActorMixin):
    orig: str = Field(..., min_length=1)
    nombre: str = Field(..., min_length=1)
    id: Optional[str] = None
    rango: str = "[Sld]"
    ingreso: Optional[str] = None
    alias: Optional[str] = None
    permisos: Any = ""


class MemberRemoveIn(ActorMixin):
    nombre: str = Field(..., min_length=1)
    id: Optional[str] = None


class FarmCreateIn(ActorMixin):
    nombre: Optional[str] = None
    miembro: Optional[str] = None
    tipo: str = "Farmeo Regular"
    s: Optional[int] = None
    a: Optional[int] = None
    f: Optional[int] = None
    suministro: Optional[int] = None
    municion: Optional[int] = None
    combustible: Optional[int] = None
    estado: str = "Pendiente"
    link: Optional[str] = None
    link_evidencia: Optional[str] = None
    nota: Optional[str] = None
    notas: Optional[str] = None
    deudor: Optional[str] = None
    deuda_asociada: Optional[str] = None
    acomp: Any = None
    acompanantes: Any = None
    force: int = 0


class FarmUpdateIn(FarmCreateIn):
    id: Optional[str] = None
    row: Optional[int] = None
    orig: Optional[str] = None


class FarmDeleteIn(ActorMixin):
    id: Optional[str] = None
    row: Optional[int] = None
    orig: Optional[str] = None


class DebtCreateIn(ActorMixin):
    nombre: Optional[str] = None
    miembro: Optional[str] = None
    s: Optional[int] = None
    a: Optional[int] = None
    f: Optional[int] = None
    suministro: Optional[int] = None
    municion: Optional[int] = None
    combustible: Optional[int] = None
    link: Optional[str] = None
    link_evidencia: Optional[str] = None
    nota: Optional[str] = None
    notas: Optional[str] = None
    acomp: Any = None
    acompanantes: Any = None


class DebtDeleteIn(ActorMixin):
    row: Optional[int] = None
    id: Optional[int] = None
    orig: Optional[str] = None


class VehicleCreateIn(ActorMixin):
    nombre: str = Field(..., min_length=1)
    dueno: str = Field(..., min_length=1)
    subs: Any = None
    subduenos: Any = None
    cs: int = 0
    ca: int = 0
    cf: int = 0
    rs: int = 0
    ra: int = 0
    rf: int = 0
    estado: str = "Aceptado"
    construido: Any = False
    nota: Optional[str] = None
    notas: Optional[str] = None


class VehicleUpdateIn(VehicleCreateIn):
    id: Optional[str] = None
    row: Optional[int] = None


class VehicleDeleteIn(ActorMixin):
    id: Optional[str] = None
    row: Optional[int] = None


class DisciplineIn(ActorMixin):
    nombre: str = Field(..., min_length=1)
    riesgo: str = "Todo bien"
    castigo: bool = False
    parte: bool = False
    notas: str = ""
    permisos: Any = None


class PermissionIn(ActorMixin):
    nombre: str = Field(..., min_length=1)
    ini: str = ""
    fin: str = ""


class RepairIn(ActorMixin):
    pass


# --- Rutas ---

@app.get("/health")
def health():
    return {"ok": True, "service": "panel-dec-api"}


@app.get("/api/state")
def get_state(db: Session = Depends(get_db)):
    maps = db.query(Mapa).order_by(Mapa.id.asc()).all()
    active_map = get_active_map(db, create_if_missing=False)
    members = db.query(Miembro).filter(Miembro.activo.is_(True)).order_by(Miembro.id.asc()).all()
    farms = db.query(Farmeo).order_by(Farmeo.id.asc()).all()
    vehicles = db.query(Vehiculo).order_by(Vehiculo.id.asc()).all()
    debts = db.query(Deuda).order_by(Deuda.id.asc()).all()
    disciplines = db.query(Disciplina).all()
    permissions = db.query(Permiso).all()
    audit_logs = db.query(Auditoria).order_by(Auditoria.id.desc()).limit(300).all()

    active_by_id = {str(m.discord_id): m for m in members}
    active_by_name = {m.nombre.lower(): m for m in members}

    totales_por_mapa: dict[str, dict[str, dict[str, int]]] = {}
    totales_todos_mapas: dict[str, dict[str, int]] = {}

    for m in members:
        totales_todos_mapas[str(m.discord_id)] = {"s": 0, "a": 0, "f": 0}
        for mp in maps:
            totales_por_mapa.setdefault(mp.id, {})[str(m.discord_id)] = {"s": 0, "a": 0, "f": 0}

    for f in farms:
        if (f.estado or "").strip() != "Aprobado":
            continue
        target_member = active_by_id.get(str(f.discord_id or "")) or active_by_name.get((f.miembro or "").strip().lower())
        if not target_member:
            continue
        mid = str(target_member.discord_id)
        s_val = int(f.suministro or 0)
        a_val = int(f.municion or 0)
        f_val = int(f.combustible or 0)
        totales_todos_mapas[mid]["s"] += s_val
        totales_todos_mapas[mid]["a"] += a_val
        totales_todos_mapas[mid]["f"] += f_val
        if f.mapa_id in totales_por_mapa and mid in totales_por_mapa[f.mapa_id]:
            totales_por_mapa[f.mapa_id][mid]["s"] += s_val
            totales_por_mapa[f.mapa_id][mid]["a"] += a_val
            totales_por_mapa[f.mapa_id][mid]["f"] += f_val

    debt_balance: dict[str, dict[str, int]] = {}
    for m in members:
        debt_balance[m.nombre] = {"s": 0, "a": 0, "f": 0}
    for d in debts:
        key = d.miembro
        if key not in debt_balance:
            debt_balance[key] = {"s": 0, "a": 0, "f": 0}
        debt_balance[key]["s"] += int(d.suministro or 0)
        debt_balance[key]["a"] += int(d.municion or 0)
        debt_balance[key]["f"] += int(d.combustible or 0)

    conteo_deuda = []
    for m in members:
        bal = debt_balance.get(m.nombre, {"s": 0, "a": 0, "f": 0})
        has_debt = (bal["s"] > 0) or (bal["a"] > 0) or (bal["f"] > 0)
        conteo_deuda.append([
            m.nombre,
            "Con Deuda" if has_debt else "Al día",
            bal["s"],
            bal["a"],
            bal["f"],
        ])

    disc_by_name = {d.miembro.lower(): d for d in disciplines}
    perm_by_name = {p.miembro.lower(): p for p in permissions}

    d_list = []
    p_list = []
    for m in members:
        d_rec = disc_by_name.get(m.nombre.lower())
        p_rec = perm_by_name.get(m.nombre.lower())
        raw_perms = m.permisos or ""
        perms_list = parse_csv_list(raw_perms)
        d_list.append({
            "nombre": m.nombre,
            "riesgo": d_rec.riesgo_expulsion if d_rec else "Todo bien",
            "castigo": bool(d_rec.castigo) if d_rec else False,
            "parte": bool(d_rec.parte_disciplinario) if d_rec else False,
            "notas": d_rec.notas if d_rec else "",
            "permisos": perms_list,
        })
        p_list.append({
            "nombre": m.nombre,
            "ini": p_rec.inicio if p_rec else "",
            "fin": p_rec.fin if p_rec else "",
            "rest": compute_remaining(p_rec.inicio if p_rec else "", p_rec.fin if p_rec else ""),
        })

    return {
        "ok": True,
        "data": {
            "mapa": {
                "id": active_map.id,
                "nombre": active_map.nombre,
                "inicio": active_map.fecha_inicio or "",
                "estado": active_map.estado,
            } if active_map else None,
            "mapas": [
                {
                    "id": mp.id,
                    "nombre": mp.nombre,
                    "inicio": mp.fecha_inicio or "",
                    "estado": mp.estado,
                }
                for mp in maps
            ],
            "m": [
                {
                    "id": m.discord_id,
                    "nombre": m.nombre,
                    "alias": m.alias or m.nombre,
                    "rango": m.rango,
                    "ingreso": m.fecha_ingreso or "",
                    "permisos": m.permisos or "",
                    "tiempo": format_duration_since(m.fecha_ingreso),
                }
                for m in members
            ],
            "f": [
                {
                    "row": f.id,
                    "id": f.id,
                    "mapId": f.mapa_id,
                    "discordId": f.discord_id or "",
                    "nombre": f.miembro,
                    "tipo": f.tipo,
                    "s": int(f.suministro or 0),
                    "a": int(f.municion or 0),
                    "f": int(f.combustible or 0),
                    "estado": f.estado,
                    "link": f.link_evidencia or "",
                    "nota": f.notas or "",
                    "deudor": f.deuda_asociada or "",
                    "acomp": parse_csv_list(f.acompanantes),
                }
                for f in farms
            ],
            "v": [
                {
                    "row": v.id,
                    "id": v.id,
                    "mapId": v.mapa_id,
                    "nombre": v.nombre,
                    "dueno": v.dueno,
                    "subs": parse_csv_list(v.subduenos),
                    "cs": int(v.construir_s or 0),
                    "ca": int(v.construir_a or 0),
                    "cf": int(v.construir_f or 0),
                    "rs": int(v.recolectado_s or 0),
                    "ra": int(v.recolectado_a or 0),
                    "rf": int(v.recolectado_f or 0),
                    "estado": v.estado,
                    "construido": bool(v.construido),
                    "nota": v.notas or "",
                }
                for v in vehicles
            ],
            "de": [
                {
                    "row": d.id,
                    "id": d.id,
                    "nombre": d.miembro,
                    "s": int(d.suministro or 0),
                    "a": int(d.municion or 0),
                    "f": int(d.combustible or 0),
                    "nota": d.notas or "",
                    "link": d.link_evidencia or "",
                    "acomp": parse_csv_list(d.acompanantes),
                }
                for d in debts
            ],
            "cd": conteo_deuda,
            "d": d_list,
            "p": p_list,
            "logs": [
                {
                    "id": lg.id,
                    "fecha": lg.fecha_hora.strftime("%Y-%m-%d %H:%M") if lg.fecha_hora else "—",
                    "operador": lg.operador,
                    "correo": "",
                    "modulo": lg.modulo,
                    "accion": lg.accion,
                    "detalle": lg.detalle or "",
                }
                for lg in audit_logs
            ],
            "tipos": TIPOS_FARMEO,
            "estados": ESTADOS_FARMEO,
            "estadosVeh": ESTADOS_VEHICULO,
            "rangos": RANGOS_LISTA,
            "rangosAdmin": list(ADMIN_RANGOS),
            "permisosDec": PERMISOS_DEC,
            "totalesPorMapa": totales_por_mapa,
            "totalesTodosMapas": totales_todos_mapas,
        },
    }


@app.post("/api/maps")
def create_map(payload: MapCreateIn, db: Session = Depends(get_db)):
    actor = assert_admin_actor(db, payload.actor_str(), "Mapas", "Crear mapa")
    name = payload.nombre.strip()
    for existing in db.query(Mapa).all():
        existing.estado = "Cerrado"

    new_id = f"map_{int(utc_now().timestamp() * 1000)}"
    mapa = Mapa(id=new_id, nombre=name, fecha_inicio=today_iso(), estado="Activo")
    db.add(mapa)
    log_audit(db, actor, "Mapas", "Crear mapa", f"Nuevo mapa activado: {name}")
    db.commit()
    return {"ok": True, "data": f"Mapa '{name}' activado."}


@app.put("/api/maps")
def update_map(payload: MapUpdateIn, db: Session = Depends(get_db)):
    actor = assert_admin_actor(db, payload.actor_str(), "Mapas", "Editar mapa")
    mapa = db.query(Mapa).filter(Mapa.id == payload.id.strip()).first()
    if not mapa:
        raise HTTPException(status_code=404, detail="Mapa no encontrado.")

    name = payload.nombre.strip()
    if not name:
        raise HTTPException(status_code=400, detail="El nombre del mapa es obligatorio.")

    estado = payload.estado.strip()
    if estado not in {"Activo", "Cerrado"}:
        raise HTTPException(status_code=400, detail="Estado de mapa inválido.")

    if estado == "Activo":
        for existing in db.query(Mapa).all():
            if existing.id != mapa.id:
                existing.estado = "Cerrado"
    mapa.nombre = name
    mapa.estado = estado
    if payload.inicio is not None:
        mapa.fecha_inicio = payload.inicio.strip()

    log_audit(db, actor, "Mapas", "Editar mapa", f"Mapa actualizado: {name} ({estado})")
    db.commit()
    return {"ok": True, "data": f"Mapa '{name}' actualizado."}


@app.delete("/api/maps")
def delete_map(payload: MapDeleteIn, db: Session = Depends(get_db)):
    actor = assert_admin_actor(db, payload.actor_str(), "Mapas", "Eliminar mapa")
    mapa = db.query(Mapa).filter(Mapa.id == payload.id.strip()).first()
    if not mapa:
        raise HTTPException(status_code=404, detail="Mapa no encontrado.")

    farm_count = db.query(Farmeo).filter(Farmeo.mapa_id == mapa.id).count()
    vehicle_count = db.query(Vehiculo).filter(Vehiculo.mapa_id == mapa.id).count()
    if farm_count or vehicle_count:
        raise HTTPException(
            status_code=400,
            detail="No puedes eliminar un mapa que tiene farmeos o vehículos asociados.",
        )

    name = mapa.nombre
    db.delete(mapa)
    log_audit(db, actor, "Mapas", "Eliminar mapa", f"Mapa eliminado: {name}")
    db.commit()
    return {"ok": True, "data": f"Mapa '{name}' eliminado."}


@app.post("/api/members")
def add_member(payload: MemberCreateIn, db: Session = Depends(get_db)):
    actor = assert_admin_actor(db, payload.actor_str(), "Miembros", "Agregar miembro")
    clean_id = "".join(ch for ch in str(payload.id or "") if ch.isdigit())
    nick = str(payload.nombre or "").strip()
    if not clean_id or not nick:
        raise HTTPException(status_code=400, detail="Nickname y Discord ID son obligatorios.")

    rango = (payload.rango or "[Sld]").strip()
    if rango not in RANGOS_LISTA:
        raise HTTPException(status_code=400, detail="Rango inválido.")

    existing = db.query(Miembro).filter(Miembro.discord_id == clean_id).first()
    if existing:
        if existing.activo and not payload.force:
            raise HTTPException(status_code=400, detail=f"DUP:El Discord ID {clean_id} ya está activo en '{existing.nombre}'.")

        if not existing.activo:
            has_farms = db.query(Farmeo).filter(Farmeo.discord_id == clean_id).count() > 0
            if has_farms and not payload.historyChoice:
                raise HTTPException(
                    status_code=400,
                    detail=f"RETURN:El miembro con Discord ID {clean_id} ya tiene historial de farmeos previo.",
                )
            if payload.historyChoice == "clear":
                for frm in db.query(Farmeo).filter(Farmeo.discord_id == clean_id).all():
                    delete_debt_ref_for_farm(db, frm.id)
                    db.delete(frm)

        existing.nombre = nick
        existing.alias = (payload.alias or nick).strip()
        existing.rango = rango
        existing.fecha_ingreso = (payload.ingreso or today_iso()).strip()
        existing.fecha_baja = None
        existing.activo = True
        existing.permisos = to_csv_list(payload.permisos)
        ensure_member_records(db, nick)
        log_audit(db, actor, "Miembros", "Reingreso", f"Reingresó {rango} {nick} (ID: {clean_id})")
        db.commit()
        return {"ok": True, "data": f"{nick} reingresado al roster."}

    dup_name = db.query(Miembro).filter(Miembro.activo.is_(True), Miembro.nombre.ilike(nick)).first()
    if dup_name and not payload.force:
        raise HTTPException(status_code=400, detail=f"DUP:Ya existe un miembro activo llamado '{dup_name.nombre}'.")

    member = Miembro(
        discord_id=clean_id,
        nombre=nick,
        alias=(payload.alias or nick).strip(),
        rango=rango,
        fecha_ingreso=(payload.ingreso or today_iso()).strip(),
        fecha_baja=None,
        activo=True,
        permisos=to_csv_list(payload.permisos),
    )
    db.add(member)
    ensure_member_records(db, nick)
    log_audit(db, actor, "Miembros", "Crear", f"Agregado {rango} {nick} (ID: {clean_id})")
    db.commit()
    return {"ok": True, "data": f"{nick} agregado al roster."}


@app.put("/api/members")
def edit_member(payload: MemberEditIn, db: Session = Depends(get_db)):
    actor = assert_admin_actor(db, payload.actor_str(), "Miembros", "Editar miembro")
    member = db.query(Miembro).filter(Miembro.nombre.ilike(payload.orig.strip())).first()
    if not member:
        raise HTTPException(status_code=404, detail="Miembro no encontrado.")

    new_nick = payload.nombre.strip()
    new_rango = (payload.rango or member.rango).strip()
    if new_rango not in RANGOS_LISTA:
        raise HTTPException(status_code=400, detail="Rango inválido.")

    old_nick = member.nombre
    dup_name = (
        db.query(Miembro)
        .filter(
            Miembro.activo.is_(True),
            Miembro.nombre.ilike(new_nick),
            Miembro.id != member.id,
        )
        .first()
    )
    if dup_name:
        raise HTTPException(status_code=400, detail=f"Ya existe un miembro activo llamado '{dup_name.nombre}'.")

    member.nombre = new_nick
    member.alias = (payload.alias or new_nick).strip()
    member.rango = new_rango
    if payload.ingreso is not None:
        member.fecha_ingreso = payload.ingreso.strip()
    if payload.permisos is not None and payload.permisos != "":
        member.permisos = to_csv_list(payload.permisos)

    if old_nick != new_nick:
        for f in db.query(Farmeo).filter(Farmeo.miembro == old_nick).all():
            f.miembro = new_nick
        for d in db.query(Deuda).filter(Deuda.miembro == old_nick).all():
            d.miembro = new_nick
        existing_disc = db.query(Disciplina).filter(Disciplina.miembro.ilike(new_nick)).first()
        old_discs = db.query(Disciplina).filter(Disciplina.miembro.ilike(old_nick)).all()
        for disc in old_discs:
            if existing_disc and disc is not existing_disc:
                db.delete(disc)
            else:
                disc.miembro = new_nick
        existing_perm = db.query(Permiso).filter(Permiso.miembro.ilike(new_nick)).first()
        old_perms = db.query(Permiso).filter(Permiso.miembro.ilike(old_nick)).all()
        for prm in old_perms:
            if existing_perm and prm is not existing_perm:
                db.delete(prm)
            else:
                prm.miembro = new_nick

        db.flush()
    ensure_member_records(db, new_nick)
    log_audit(db, actor, "Miembros", "Editar", f"Actualizado {new_rango} {new_nick} (antes: {old_nick})")
    db.commit()
    return {"ok": True, "data": f"{new_nick} actualizado."}


@app.delete("/api/members")
def remove_member(payload: MemberRemoveIn, db: Session = Depends(get_db)):
    actor = assert_admin_actor(db, payload.actor_str(), "Miembros", "Dar de baja")
    q = db.query(Miembro)
    member = None
    if payload.id:
        member = q.filter(Miembro.discord_id == str(payload.id).strip()).first()
    if not member:
        member = q.filter(Miembro.nombre.ilike(payload.nombre.strip())).first()
    if not member:
        raise HTTPException(status_code=404, detail="Miembro no encontrado.")

    member.activo = False
    member.fecha_baja = today_iso()
    log_audit(db, actor, "Miembros", "Dar de baja", f"Baja de {member.rango} {member.nombre} (ID: {member.discord_id})")
    db.commit()
    return {"ok": True, "data": f"{member.nombre} dado de baja del roster."}


@app.post("/api/farms")
def create_farm(payload: FarmCreateIn, db: Session = Depends(get_db)):
    actor = assert_admin_actor(db, payload.actor_str(), "Farmeos", "Crear farmeo")
    miembro = (payload.nombre or payload.miembro or "").strip()
    if not miembro:
        raise HTTPException(status_code=400, detail="Debes seleccionar un miembro.")

    s_val = int(payload.s if payload.s is not None else (payload.suministro or 0))
    a_val = int(payload.a if payload.a is not None else (payload.municion or 0))
    f_val = int(payload.f if payload.f is not None else (payload.combustible or 0))
    if s_val + a_val + f_val <= 0:
        raise HTTPException(status_code=400, detail="Debes ingresar al menos 1 unidad en S, A o F.")

    active_map = get_active_map(db, create_if_missing=True)
    target = db.query(Miembro).filter(Miembro.activo.is_(True), Miembro.nombre.ilike(miembro)).first()
    farm_id = f"frm_{int(utc_now().timestamp() * 1000)}"
    acomp_list = payload.acomp if payload.acomp is not None else payload.acompanantes
    nota_val = (payload.nota if payload.nota is not None else (payload.notas or "")).strip()
    link_val = (payload.link if payload.link is not None else (payload.link_evidencia or "")).strip()
    deudor_val = (payload.deudor if payload.deudor is not None else (payload.deuda_asociada or "")).strip()

    farm = Farmeo(
        id=farm_id,
        mapa_id=active_map.id,
        discord_id=target.discord_id if target else "",
        miembro=target.nombre if target else miembro,
        tipo=(payload.tipo or "Farmeo Regular").strip(),
        suministro=s_val,
        municion=a_val,
        combustible=f_val,
        estado=(payload.estado or "Pendiente").strip(),
        link_evidencia=link_val,
        notas=nota_val,
        deuda_asociada=deudor_val if (payload.tipo or "").strip() == "Farmeo por Deuda" else "",
        acompanantes=to_csv_list(acomp_list),
        creado_en=utc_now(),
    )
    db.add(farm)
    db.flush()
    sync_debt_for_farm(db, farm)
    log_audit(
        db,
        actor,
        "Farmeos",
        "Crear",
        f"{farm.miembro} · {farm.tipo} ({farm.estado}) · S:{farm.suministro} A:{farm.municion} F:{farm.combustible}",
    )
    db.commit()
    return {"ok": True, "data": "Farmeo registrado."}


@app.put("/api/farms")
def update_farm(payload: FarmUpdateIn, db: Session = Depends(get_db)):
    actor = assert_admin_actor(db, payload.actor_str(), "Farmeos", "Editar farmeo")
    farm = None
    if payload.id:
        farm = db.query(Farmeo).filter(Farmeo.id == str(payload.id)).first()
    if not farm and payload.row:
        farm = db.query(Farmeo).filter(Farmeo.id == str(payload.row)).first()
    if not farm:
        raise HTTPException(status_code=404, detail="Farmeo no encontrado.")

    miembro = (payload.nombre or payload.miembro or farm.miembro).strip()
    target = db.query(Miembro).filter(Miembro.nombre.ilike(miembro)).first()
    farm.miembro = target.nombre if target else miembro
    if target:
        farm.discord_id = target.discord_id
    if payload.tipo is not None:
        farm.tipo = payload.tipo.strip()
    if payload.estado is not None:
        farm.estado = payload.estado.strip()
    if payload.s is not None or payload.suministro is not None:
        farm.suministro = int(payload.s if payload.s is not None else payload.suministro)
    if payload.a is not None or payload.municion is not None:
        farm.municion = int(payload.a if payload.a is not None else payload.municion)
    if payload.f is not None or payload.combustible is not None:
        farm.combustible = int(payload.f if payload.f is not None else payload.combustible)
    if payload.link is not None or payload.link_evidencia is not None:
        farm.link_evidencia = (payload.link if payload.link is not None else payload.link_evidencia or "").strip()
    if payload.nota is not None or payload.notas is not None:
        farm.notas = (payload.nota if payload.nota is not None else payload.notas or "").strip()
    if farm.tipo == "Farmeo por Deuda":
        farm.deuda_asociada = (payload.deudor if payload.deudor is not None else (payload.deuda_asociada or "")).strip()
    else:
        farm.deuda_asociada = ""
    if payload.acomp is not None or payload.acompanantes is not None:
        acomp_val = payload.acomp if payload.acomp is not None else payload.acompanantes
        farm.acompanantes = to_csv_list(acomp_val)

    sync_debt_for_farm(db, farm)
    log_audit(
        db,
        actor,
        "Farmeos",
        "Editar",
        f"{farm.miembro} · {farm.tipo} ({farm.estado}) · S:{farm.suministro} A:{farm.municion} F:{farm.combustible}",
    )
    db.commit()
    return {"ok": True, "data": "Farmeo actualizado."}


@app.delete("/api/farms")
def delete_farm(payload: FarmDeleteIn, db: Session = Depends(get_db)):
    actor = assert_admin_actor(db, payload.actor_str(), "Farmeos", "Eliminar farmeo")
    farm_id = str(payload.id or payload.row or "")
    farm = db.query(Farmeo).filter(Farmeo.id == farm_id).first()
    if not farm:
        raise HTTPException(status_code=404, detail="Farmeo no encontrado.")

    delete_debt_ref_for_farm(db, farm.id)
    detail = f"Eliminado farmeo de {farm.miembro} ({farm.tipo}) · S:{farm.suministro} A:{farm.municion} F:{farm.combustible}"
    db.delete(farm)
    log_audit(db, actor, "Farmeos", "Eliminar", detail)
    db.commit()
    return {"ok": True, "data": "Farmeo eliminado."}


@app.post("/api/debts")
def add_debt(payload: DebtCreateIn, db: Session = Depends(get_db)):
    actor = assert_admin_actor(db, payload.actor_str(), "Deudas", "Registrar deuda")
    miembro = (payload.nombre or payload.miembro or "").strip()
    if not miembro:
        raise HTTPException(status_code=400, detail="Debes seleccionar un responsable.")

    s_val = int(payload.s if payload.s is not None else (payload.suministro or 0))
    a_val = int(payload.a if payload.a is not None else (payload.municion or 0))
    f_val = int(payload.f if payload.f is not None else (payload.combustible or 0))
    if s_val + a_val + f_val <= 0:
        raise HTTPException(status_code=400, detail="Debes ingresar al menos 1 unidad en S, A o F.")

    acomp_val = payload.acomp if payload.acomp is not None else payload.acompanantes
    nota_val = (payload.nota if payload.nota is not None else (payload.notas or "")).strip()
    link_val = (payload.link if payload.link is not None else (payload.link_evidencia or "")).strip()

    debt = Deuda(
        miembro=miembro,
        suministro=abs(s_val),
        municion=abs(a_val),
        combustible=abs(f_val),
        notas=nota_val,
        link_evidencia=link_val,
        acompanantes=to_csv_list(acomp_val),
        creado_en=utc_now(),
    )
    db.add(debt)
    log_audit(db, actor, "Deudas", "Crear", f"Deuda para {miembro} · S:{debt.suministro} A:{debt.municion} F:{debt.combustible}")
    db.commit()
    return {"ok": True, "data": "Deuda registrada."}


@app.delete("/api/debts")
def delete_debt(payload: DebtDeleteIn, db: Session = Depends(get_db)):
    actor = assert_admin_actor(db, payload.actor_str(), "Deudas", "Eliminar movimiento")
    target_id = payload.id or payload.row
    debt = db.query(Deuda).filter(Deuda.id == target_id).first() if target_id else None
    if not debt:
        raise HTTPException(status_code=404, detail="Movimiento de deuda no encontrado.")

    detail = f"Eliminado movimiento de deuda de {debt.miembro} · S:{debt.suministro} A:{debt.municion} F:{debt.combustible}"
    db.delete(debt)
    log_audit(db, actor, "Deudas", "Eliminar", detail)
    db.commit()
    return {"ok": True, "data": "Movimiento de deuda eliminado."}


@app.post("/api/vehicles")
def add_vehicle(payload: VehicleCreateIn, db: Session = Depends(get_db)):
    actor = assert_admin_actor(db, payload.actor_str(), "Vehículos", "Registrar vehículo")
    active_map = get_active_map(db, create_if_missing=True)
    subs_val = payload.subs if payload.subs is not None else payload.subduenos
    nota_val = (payload.nota if payload.nota is not None else (payload.notas or "")).strip()
    built = payload.construido is True or str(payload.construido).strip().lower() in {"sí", "si", "true", "1"}

    veh = Vehiculo(
        id=f"veh_{int(utc_now().timestamp() * 1000)}",
        mapa_id=active_map.id,
        nombre=payload.nombre.strip(),
        dueno=payload.dueno.strip(),
        subduenos=to_csv_list(subs_val),
        construir_s=int(payload.cs or 0),
        construir_a=int(payload.ca or 0),
        construir_f=int(payload.cf or 0),
        recolectado_s=int(payload.rs or 0),
        recolectado_a=int(payload.ra or 0),
        recolectado_f=int(payload.rf or 0),
        estado=(payload.estado or "Aceptado").strip(),
        construido=built,
        notas=nota_val,
    )
    db.add(veh)
    log_audit(db, actor, "Vehículos", "Crear", f"Vehículo '{veh.nombre}' de {veh.dueno} ({veh.estado})")
    db.commit()
    return {"ok": True, "data": "Vehículo registrado."}


@app.put("/api/vehicles")
def update_vehicle(payload: VehicleUpdateIn, db: Session = Depends(get_db)):
    actor = assert_admin_actor(db, payload.actor_str(), "Vehículos", "Editar vehículo")
    veh_id = str(payload.id or payload.row or "")
    veh = db.query(Vehiculo).filter(Vehiculo.id == veh_id).first()
    if not veh:
        raise HTTPException(status_code=404, detail="Vehículo no encontrado.")

    veh.nombre = payload.nombre.strip()
    veh.dueno = payload.dueno.strip()
    subs_val = payload.subs if payload.subs is not None else payload.subduenos
    if subs_val is not None:
        veh.subduenos = to_csv_list(subs_val)
    veh.construir_s = int(payload.cs or 0)
    veh.construir_a = int(payload.ca or 0)
    veh.construir_f = int(payload.cf or 0)
    veh.recolectado_s = int(payload.rs or 0)
    veh.recolectado_a = int(payload.ra or 0)
    veh.recolectado_f = int(payload.rf or 0)
    veh.estado = (payload.estado or veh.estado).strip()
    veh.construido = payload.construido is True or str(payload.construido).strip().lower() in {"sí", "si", "true", "1"}
    if payload.nota is not None or payload.notas is not None:
        veh.notas = (payload.nota if payload.nota is not None else payload.notas or "").strip()

    log_audit(db, actor, "Vehículos", "Editar", f"Actualizado '{veh.nombre}' de {veh.dueno}")
    db.commit()
    return {"ok": True, "data": "Vehículo actualizado."}


@app.delete("/api/vehicles")
def delete_vehicle(payload: VehicleDeleteIn, db: Session = Depends(get_db)):
    actor = assert_admin_actor(db, payload.actor_str(), "Vehículos", "Eliminar vehículo")
    veh_id = str(payload.id or payload.row or "")
    veh = db.query(Vehiculo).filter(Vehiculo.id == veh_id).first()
    if not veh:
        raise HTTPException(status_code=404, detail="Vehículo no encontrado.")

    detail = f"Eliminado vehículo '{veh.nombre}' de {veh.dueno}"
    db.delete(veh)
    log_audit(db, actor, "Vehículos", "Eliminar", detail)
    db.commit()
    return {"ok": True, "data": "Vehículo eliminado."}


@app.put("/api/control/discipline")
def set_discipline(payload: DisciplineIn, db: Session = Depends(get_db)):
    actor = assert_admin_actor(db, payload.actor_str(), "Disciplina", "Actualizar disciplina")
    nombre = payload.nombre.strip()
    disc = db.query(Disciplina).filter(Disciplina.miembro == nombre).first()
    if not disc:
        disc = Disciplina(miembro=nombre)
        db.add(disc)

    disc.riesgo_expulsion = (payload.riesgo or "Todo bien").strip()
    disc.castigo = bool(payload.castigo)
    disc.parte_disciplinario = bool(payload.parte)
    disc.notas = (payload.notas or "").strip()

    member = db.query(Miembro).filter(Miembro.nombre == nombre).first()
    if member and payload.permisos is not None:
        member.permisos = to_csv_list(payload.permisos)

    log_audit(db, actor, "Disciplina", "Editar", f"{nombre} · Riesgo: {disc.riesgo_expulsion}")
    db.commit()
    return {"ok": True, "data": f"Disciplina y permisos actualizados para {nombre}."}


@app.put("/api/control/permission")
def set_permission(payload: PermissionIn, db: Session = Depends(get_db)):
    actor = assert_admin_actor(db, payload.actor_str(), "Permisos", "Actualizar permiso")
    nombre = payload.nombre.strip()
    perm = db.query(Permiso).filter(Permiso.miembro == nombre).first()
    if not perm:
        perm = Permiso(miembro=nombre)
        db.add(perm)

    perm.inicio = (payload.ini or "").strip()
    perm.fin = (payload.fin or "").strip()
    log_audit(db, actor, "Permisos", "Editar", f"{nombre} · {perm.inicio or '—'} → {perm.fin or 'indefinido'}")
    db.commit()
    return {"ok": True, "data": f"Permiso actualizado para {nombre}."}


@app.post("/api/repair")
def repair_system(payload: RepairIn, db: Session = Depends(get_db)):
    actor = assert_admin_actor(db, payload.actor_str(), "Herramientas", "Reparar sistema")
    get_active_map(db, create_if_missing=True)
    members = db.query(Miembro).filter(Miembro.activo.is_(True)).all()
    for m in members:
        ensure_member_records(db, m.nombre)
    log_audit(db, actor, "Herramientas", "Reparar", "Verificación e inicialización de datos")
    db.commit()
    return {"ok": True, "data": []}


if __name__ == "__main__":
    import os
    import uvicorn

    host = os.getenv("PANEL_DEC_HOST", "127.0.0.1")
    port = int(os.getenv("PANEL_DEC_PORT", "8000"))
    uvicorn.run(app, host=host, port=port, reload=False, log_level="info")