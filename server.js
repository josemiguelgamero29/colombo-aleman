require('dotenv').config();

const express = require('express');
const helmet = require('helmet');
const multer = require('multer');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const os = require('os');

const app = express();
const PORT = process.env.PORT || 3000;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'cambiar-esta-clave';
const SESSION_SECRET = process.env.ADMIN_SESSION_SECRET || 'cambia-este-secreto-en-produccion';

const ROOT = __dirname;
const IS_VERCEL = Boolean(process.env.VERCEL);
const PUBLIC_DIR = path.join(ROOT, 'public');
const RUNTIME_DIR = IS_VERCEL
  ? path.join(os.tmpdir(), 'guia-sena-colombo-aleman')
  : ROOT;
const VIDEO_DIR = IS_VERCEL
  ? path.join(RUNTIME_DIR, 'videos')
  : path.join(PUBLIC_DIR, 'videos');
const DATA_FILE = IS_VERCEL
  ? path.join(RUNTIME_DIR, 'locations.json')
  : path.join(ROOT, 'data', 'locations.json');

fs.mkdirSync(VIDEO_DIR, { recursive: true });

if (IS_VERCEL) {
  const sourceDataFile = path.join(ROOT, 'data', 'locations.json');
  if (!fs.existsSync(DATA_FILE) && fs.existsSync(sourceDataFile)) {
    fs.copyFileSync(sourceDataFile, DATA_FILE);
  }

  const bundledVideoDir = path.join(PUBLIC_DIR, 'videos');
  if (fs.existsSync(bundledVideoDir)) {
    for (const filename of fs.readdirSync(bundledVideoDir)) {
      if (path.extname(filename).toLowerCase() !== '.mp4') continue;
      const source = path.join(bundledVideoDir, filename);
      const target = path.join(VIDEO_DIR, filename);
      if (!fs.existsSync(target) && fs.existsSync(source)) {
        fs.copyFileSync(source, target);
      }
    }
  }
}

app.disable('x-powered-by');
app.use(helmet({ contentSecurityPolicy: false, crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(express.json({ limit: '1mb'}));

function readLocations() {
  return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
}

function safeTokenCookie(req) {
  const cookieHeader = req.headers.cookie || '';
  const match = cookieHeader.split(';').map(v => v.trim()).find(v => v.startsWith('sena_admin='));
  return match ? decodeURIComponent(match.slice('sena_admin='.length)) : '';
}

function createAdminToken() {
  const expires = Date.now() + 8 * 60 * 60 * 1000;
  const payload = `admin:${expires}`;
  const signature = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('hex');
  return `${payload}:${signature}`;
}

function validAdminToken(token) {
  if (!token) return false;
  const lastColon = token.lastIndexOf(':');
  if (lastColon < 0) return false;
  const payload = token.slice(0, lastColon);
  const signature = token.slice(lastColon + 1);
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('hex');
  if (!crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) return false;
  const [, expiresText] = payload.split(':');
  return Number(expiresText) > Date.now();
}

function requireAdmin(req, res, next) {
  if (validAdminToken(safeTokenCookie(req))) return next();
  res.redirect('/admin/login');
}

app.post('/api/admin/login', (req, res) => {
  const password = typeof req.body.password === 'string' ? req.body.password : '';
  if (password !== ADMIN_PASSWORD) return res.status(401).json({ error: 'Contraseña incorrecta.' });
  const token = createAdminToken();
  res.setHeader('Set-Cookie', `sena_admin=${encodeURIComponent(token)}; HttpOnly; Path=/; SameSite=Strict; Max-Age=28800`);
  res.json({ ok: true });
});

app.post('/api/admin/logout', (req, res) => {
  res.setHeader('Set-Cookie', 'sena_admin=; HttpOnly; Path=/; SameSite=Strict; Max-Age=0');
  res.json({ ok: true });
});

app.get('/api/admin/status', (req, res) => {
  res.json({ authenticated: validAdminToken(safeTokenCookie(req)) });
});

app.get('/api/locations', (req, res) => {
  try {
    const locations = readLocations().map(location => ({
      ...location,
      videoUrl: fs.existsSync(path.join(VIDEO_DIR, location.video)) ? `/videos/${location.video}` : null,
      videoAvailable: fs.existsSync(path.join(VIDEO_DIR, location.video))
    }));
    res.json({ success: true, locations });
  } catch (error) {
    console.error('Error leyendo ubicaciones:', error);
    res.status(500).json({ success: false, error: 'No fue posible cargar los destinos.' });
  }
});

app.get('/api/locations/:id', (req, res) => {
  const location = readLocations().find(item => item.id === req.params.id);
  if (!location) return res.status(404).json({ error: 'Destino no encontrado.' });
  const videoAvailable = fs.existsSync(path.join(VIDEO_DIR, location.video));
  res.json({ ...location, videoUrl: videoAvailable ? `/videos/${location.video}` : null, videoAvailable });
});

const allowedVideos = new Set(readLocations().map(location => location.video));

app.get('/videos/:filename', (req, res) => {
  const filename = path.basename(req.params.filename);
  if (!allowedVideos.has(filename)) return res.status(404).send('Video no encontrado');

  const filePath = path.join(VIDEO_DIR, filename);
  if (!fs.existsSync(filePath)) return res.status(404).send('El video aún no está disponible');

  const stat = fs.statSync(filePath);
  res.set({
    'Accept-Ranges': 'bytes',
    'Content-Type': 'video/mp4',
    'Cache-Control': 'public, max-age=3600'
  });

  const range = req.headers.range;
  if (!range) {
    res.status(200);
    res.set('Content-Length', stat.size);
    if (req.method === 'HEAD') return res.end();
    return fs.createReadStream(filePath).pipe(res);
  }

  const match = /^bytes=(\d*)-(\d*)$/.exec(range);
  if (!match) return res.status(416).set('Content-Range', `bytes */${stat.size}`).end();

  let start = match[1] ? parseInt(match[1], 10) : 0;
  let end = match[2] ? parseInt(match[2], 10) : stat.size - 1;
  if (start >= stat.size || end >= stat.size) {
    start = Math.max(0, stat.size - 1);
    end = stat.size - 1;
  }
  if (end < start) return res.status(416).set('Content-Range', `bytes */${stat.size}`).end();

  const chunkSize = end - start + 1;
  res.status(206);
  res.set({
    'Content-Range': `bytes ${start}-${end}/${stat.size}`,
    'Content-Length': chunkSize
  });
  if (req.method === 'HEAD') return res.end();
  fs.createReadStream(filePath, { start, end }).pipe(res);
});

app.head('/videos/:filename', (req, res, next) => {
  req.method = 'GET';
  next();
});

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, VIDEO_DIR),
  filename: (req, file, cb) => cb(null, `.upload-${Date.now()}-${Math.random().toString(36).slice(2)}.mp4.tmp`)
});

const upload = multer({
  storage,
  limits: { fileSize: 500 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (path.extname(file.originalname).toLowerCase() !== '.mp4') {
      return cb(new Error('Solo se permiten archivos MP4.'));
    }
    cb(null, true);
  }
});

app.post('/api/admin/upload', requireAdmin, upload.single('video'), (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'Selecciona un archivo MP4.' });
    const destinationId = req.body.destination;
    const location = readLocations().find(item => item.id === destinationId);
    if (!location) {
      if (req.file) fs.unlinkSync(req.file.path);
      return res.status(400).json({ error: 'Destino no válido.' });
    }
    const target = path.join(VIDEO_DIR, location.video);
    const temp = req.file.path;
    fs.renameSync(temp, target);
    res.json({ success: true, message: `${location.name} actualizado correctamente.`, videoUrl: `/videos/${location.video}?v=${Date.now()}` });
  } catch (error) {
    console.error('Error subiendo video:', error);
    res.status(500).json({ error: 'No fue posible guardar el video.' });
  }
});

app.get('/admin/login', (req, res) => {
  if (validAdminToken(safeTokenCookie(req))) return res.redirect('/admin');
  res.sendFile(path.join(PUBLIC_DIR, 'admin.html'));
});

app.get('/admin', requireAdmin, (req, res) => {
  res.sendFile(path.join(PUBLIC_DIR, 'admin.html'));
});

app.use((error, req, res, next) => {
  if (req.path.startsWith('/api/admin/upload')) {
    return res.status(error.code === 'LIMIT_FILE_SIZE' ? 413 : 400).json({
      error: error.code === 'LIMIT_FILE_SIZE' ? 'El video supera el límite de 500 MB.' : error.message
    });
  }
  next(error);
});

app.use(express.static(PUBLIC_DIR, { index: 'index.html' }));

app.use((req, res) => res.status(404).sendFile(path.join(PUBLIC_DIR, 'index.html')));

module.exports = app;

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`Guía Virtual SENA Colombo Alemán disponible en http://localhost:${PORT}`);
    console.log(`Panel administrativo: http://localhost:${PORT}/admin`);
  });
}
