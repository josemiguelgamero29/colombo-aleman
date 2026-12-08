# Guía Virtual SENA Colombo Alemán

Aplicación móvil conversacional creada con Node.js, Express y JavaScript vanilla. Permite buscar 10 destinos dentro del centro desde la entrada principal y muestra recorridos en video.

## Requisitos

- Node.js 18 o superior
- npm

## Instalación

```bash
npm install
```

Copia el archivo de ejemplo y configura una contraseña propia:

```bash
copy .env.example .env
```

En PowerShell también puedes usar:

```powershell
Copy-Item .env.example .env
```

Edita `.env`:

```dotenv
PORT=3000
ADMIN_PASSWORD=cambia-esta-clave
ADMIN_SESSION_SECRET=cambia-por-un-secreto-largo-y-aleatorio
```

## Ejecución

```bash
npm start
```

Abre:

- Chat: `http://localhost:3000/`
- Administración: `http://localhost:3000/admin`

Para desarrollo con reinicio automático de Node.js:

```bash
npm run dev
```

## Subir videos

1. Ingresa a `http://localhost:3000/admin`.
2. Escribe la contraseña de `ADMIN_PASSWORD`.
3. Arrastra un archivo MP4 sobre el destino correspondiente o pulsa **Seleccionar MP4**.
4. El sistema reemplaza automáticamente el archivo anterior.

Los nombres obligatorios son:

- `subdireccion.mp4`
- `auditorio.mp4`
- `soldadura.mp4`
- `bienestar.mp4`
- `cancha.mp4`
- `mecatronica.mp4`
- `coordinacion.mp4`
- `biblioteca.mp4`
- `banos.mp4`
- `cafeteria.mp4`

También puedes copiarlos directamente en `public/videos/` usando exactamente esos nombres.

## Producción

Ejecuta el proyecto detrás de HTTPS y un proxy compatible, por ejemplo Nginx. Cambia siempre `ADMIN_PASSWORD` y `ADMIN_SESSION_SECRET`, usa una contraseña fuerte y limita el acceso a `/admin` si el panel se expone públicamente.

## API principal

- `GET /api/locations`: destinos y disponibilidad real de cada video.
- `GET /api/locations/:id`: detalle de un destino.
- `GET /videos/:archivo.mp4`: streaming por rangos HTTP `206 Partial Content`.
- `POST /api/admin/login`: inicio de sesión administrativo.
- `POST /api/admin/upload`: carga protegida de videos.

No se requiere una base de datos externa. Para editar destinos, descripciones o sinónimos, modifica `data/locations.json`.

## Despliegue en Vercel

El proyecto incluye `vercel.json` y exporta la aplicación Express para ejecución serverless.

1. Configura en Vercel las variables `ADMIN_PASSWORD` y `ADMIN_SESSION_SECRET`.
2. Importa el repositorio desde GitHub.
3. Conserva el comando de construcción predeterminado y despliega con Node.js 18 o superior.

En Vercel, `process.env.VERCEL` activa el modo serverless:

- Los archivos públicos continúan sirviéndose desde `public/`.
- Los datos temporales se copian a `os.tmpdir()/guia-sena-colombo-aleman/locations.json`.
- Los videos y cargas administrativas se guardan temporalmente en `os.tmpdir()/guia-sena-colombo-aleman/videos/`.

El sistema de archivos de Vercel es persistente solo durante la ejecución de una instancia. Los videos incluidos se sirven directamente desde `public/videos/`; las cargas administrativas nuevas se guardan temporalmente en `os.tmpdir()/guia-sena-colombo-aleman/videos/`.

El sistema de archivos de Vercel es persistente solo durante la ejecución de una instancia. Los videos incluidos deben estar versionados dentro de `public/videos/`; las cargas hechas desde `/admin` tienen persistencia temporal en `/tmp` y pueden desaparecer entre despliegues o instancias sin almacenamiento externo.
