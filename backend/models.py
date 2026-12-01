from datetime import datetime, timezone
from sqlalchemy import Boolean, Column, DateTime, Integer, String, Text
try:
    from .db import Base
except ImportError:
    from db import Base


def utc_now():
    return datetime.now(timezone.utc)


class Miembro(Base):
    __tablename__ = "miembros"

    id = Column(Integer, primary_key=True, index=True)
    discord_id = Column(String(32), unique=True, index=True, nullable=False)
    nombre = Column(String(100), nullable=False)
    alias = Column(String(100), nullable=True)
    rango = Column(String(20), nullable=False, default="[Sld]")
    fecha_ingreso = Column(String(20), nullable=True)
    fecha_baja = Column(String(20), nullable=True)
    activo = Column(Boolean, nullable=False, default=True)
    permisos = Column(Text, nullable=False, default="")


class Mapa(Base):
    __tablename__ = "mapas"

    id = Column(String(64), primary_key=True)
    nombre = Column(String(120), nullable=False)
    fecha_inicio = Column(String(20), nullable=True)
    estado = Column(String(20), nullable=False, default="Activo")


class Farmeo(Base):
    __tablename__ = "farmeos"

    id = Column(String(64), primary_key=True)
    mapa_id = Column(String(64), index=True, nullable=False)
    discord_id = Column(String(32), index=True, nullable=True)
    miembro = Column(String(100), nullable=False)
    tipo = Column(String(50), nullable=False, default="Farmeo Regular")
    suministro = Column(Integer, nullable=False, default=0)
    municion = Column(Integer, nullable=False, default=0)
    combustible = Column(Integer, nullable=False, default=0)
    estado = Column(String(20), nullable=False, default="Pendiente")
    link_evidencia = Column(Text, nullable=True)
    notas = Column(Text, nullable=True)
    deuda_asociada = Column(String(100), nullable=True)
    acompanantes = Column(Text, nullable=True)
    creado_en = Column(DateTime(timezone=True), default=utc_now)


class Deuda(Base):
    __tablename__ = "deudas"

    id = Column(Integer, primary_key=True, index=True)
    miembro = Column(String(100), index=True, nullable=False)
    suministro = Column(Integer, nullable=False, default=0)
    municion = Column(Integer, nullable=False, default=0)
    combustible = Column(Integer, nullable=False, default=0)
    notas = Column(Text, nullable=True)
    link_evidencia = Column(Text, nullable=True)
    acompanantes = Column(Text, nullable=True)
    creado_en = Column(DateTime(timezone=True), default=utc_now)


class Vehiculo(Base):
    __tablename__ = "vehiculos"

    id = Column(String(64), primary_key=True)
    mapa_id = Column(String(64), index=True, nullable=False)
    nombre = Column(String(120), nullable=False)
    dueno = Column(String(100), nullable=False)
    subduenos = Column(Text, nullable=True)
    construir_s = Column(Integer, nullable=False, default=0)
    construir_a = Column(Integer, nullable=False, default=0)
    construir_f = Column(Integer, nullable=False, default=0)
    recolectado_s = Column(Integer, nullable=False, default=0)
    recolectado_a = Column(Integer, nullable=False, default=0)
    recolectado_f = Column(Integer, nullable=False, default=0)
    estado = Column(String(20), nullable=False, default="Aceptado")
    construido = Column(Boolean, nullable=False, default=False)
    notas = Column(Text, nullable=True)


class Disciplina(Base):
    __tablename__ = "disciplina"

    id = Column(Integer, primary_key=True, index=True)
    miembro = Column(String(100), unique=True, index=True, nullable=False)
    riesgo_expulsion = Column(String(50), nullable=False, default="Todo bien")
    castigo = Column(Boolean, nullable=False, default=False)
    parte_disciplinario = Column(Boolean, nullable=False, default=False)
    notas = Column(Text, nullable=True)


class Permiso(Base):
    __tablename__ = "permisos"

    id = Column(Integer, primary_key=True, index=True)
    miembro = Column(String(100), unique=True, index=True, nullable=False)
    inicio = Column(String(20), nullable=True)
    fin = Column(String(20), nullable=True)


class Auditoria(Base):
    __tablename__ = "auditoria"

    id = Column(Integer, primary_key=True, index=True)
    fecha_hora = Column(DateTime(timezone=True), default=utc_now, index=True)
    operador = Column(String(120), nullable=False)
    modulo = Column(String(50), nullable=False)
    accion = Column(String(50), nullable=False)
    detalle = Column(Text, nullable=True)