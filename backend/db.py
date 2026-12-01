import os
import sys
from pathlib import Path
from dotenv import load_dotenv
from sqlalchemy import create_engine
from sqlalchemy.orm import declarative_base, sessionmaker


def _cargar_env():
    candidatos = []
    config_dir = os.getenv("PANEL_DEC_CONFIG_DIR", "").strip()
    if config_dir:
        candidatos.append(Path(config_dir) / ".env")

    if getattr(sys, "frozen", False):
        exe_dir = Path(sys.executable).resolve().parent
        candidatos.extend([
            exe_dir / ".env",
            exe_dir.parent / ".env",
            exe_dir.parent.parent / ".env",
        ])
        meipass = getattr(sys, "_MEIPASS", None)
        if meipass:
            candidatos.append(Path(meipass) / ".env")
    aqui = Path(__file__).resolve().parent
    candidatos.extend([
        aqui / ".env",
        aqui.parent / ".env",
    ])
    for ruta in candidatos:
        if ruta.is_file():
            load_dotenv(ruta, override=False)


_cargar_env()

raw_url = os.getenv("DATABASE_URL", "").strip()
if not raw_url:
    raise RuntimeError("Falta configurar DATABASE_URL en el entorno o en un archivo .env local")

if raw_url.startswith("postgresql://"):
    db_url = raw_url.replace("postgresql://", "postgresql+psycopg://", 1)
else:
    db_url = raw_url

engine_options = {"pool_pre_ping": True}
if db_url.startswith("postgresql"):
    engine_options.update({"pool_size": 5, "max_overflow": 5})
elif db_url.startswith("sqlite"):
    engine_options["connect_args"] = {"check_same_thread": False}

engine = create_engine(db_url, **engine_options)

SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False)
Base = declarative_base()


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()