# dec_web
Sistema de gestión para División Especial Cerberus (DEC): control de miembros, farmeos, vehículos, deudas y auditoría con API y cliente Electron.

## Configuración

1. Copia `backend/.env.example` a `backend/.env`.
2. Define `DATABASE_URL` con la cadena de conexión PostgreSQL o SQLite que quieras usar.
3. Instala las dependencias de [backend/requirements.txt](backend/requirements.txt).
4. Inicia el backend y el cliente Electron desde `desktop/`.

No se debe guardar una contraseña real en `DATABASE_URL` dentro del código fuente.

## Configuración en Windows instalado

El instalador no incluye credenciales de base de datos. Antes de abrir la aplicación por primera vez, el administrador debe crear `%APPDATA%\Panel DEC\.env` (normalmente `C:\Users\<usuario>\AppData\Roaming\Panel DEC\.env`) y añadir la variable `DATABASE_URL`. Se puede partir de `backend/.env.example`, reemplazando el valor de ejemplo por la conexión de esa instalación.

La configuración permanece en el perfil local del usuario y no se reemplaza al actualizar la aplicación. No publiques ni compartas ese archivo: contiene credenciales. Si ya se define `DATABASE_URL` en el entorno de Windows, esa variable tiene prioridad sobre el archivo.

## Distribución de la interfaz

La interfaz Electron se organiza dentro de `desktop/ui/`:

- `html/`: documentos y plantillas HTML.
- `css/`: hojas de estilo.
- `js/`: estado, vistas, modales, parser y navegación.
