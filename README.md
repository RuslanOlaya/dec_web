# dec_web
Sistema de gestión para División Especial Cerberus (DEC): control de miembros, farmeos, vehículos, deudas y auditoría con API y cliente Electron.

## Configuración

1. Copia `backend/.env.example` a `backend/.env`.
2. Define `DATABASE_URL` con la cadena de conexión PostgreSQL o SQLite que quieras usar.
3. Instala las dependencias de [backend/requirements.txt](backend/requirements.txt).
4. Inicia el backend y el cliente Electron desde `desktop/`.

No se debe guardar una contraseña real en `DATABASE_URL` dentro del código fuente.

## Distribución de la interfaz

La interfaz Electron se organiza dentro de `desktop/ui/`:

- `html/`: documentos y plantillas HTML.
- `css/`: hojas de estilo.
- `js/`: estado, vistas, modales, parser y navegación.
