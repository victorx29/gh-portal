const r = require('express').Router(), multer = require('multer-expediente');
const EX = require('../services/expediente'), P = require('../services/perm');
const { w, E, flash, modal, hacer, volverA } = require('../util');

const BASE = '/empleados/:id(\\d{1,9})/expediente', CONFIG = '/config/expediente';
const ficha = id => '/empleados/' + id + '/expediente';
const ruta = req => ficha(+req.params.id);
const seguro = (req, res, next) => {
  if (!P.esGH(req.user)) return next(E(403, 'Solo Gestión Humana gestiona el expediente'));
  res.set('Cache-Control', 'private, no-store');
  next();
};
r.use([BASE, CONFIG], seguro);

const fecha = s => s ? String(s).split('-').reverse().join('/') : '—';
const instante = s => s ? new Date(s).toLocaleString('es-VE', { timeZone: 'America/Caracas' }) : '—';
const nombre = t => [t.nombres, t.apellidos].filter(Boolean).join(' ');

r.get(BASE, w(async (req, res) => {
  const f = { q: String(req.query.q || '').trim().slice(0, 160), categoria: String(req.query.categoria || ''), estado: String(req.query.estado || '') };
  const datos = await EX.datosFicha(req.user, +req.params.id, f);
  res.render('expediente', { title: 'Expediente', nav: 'empleados', ...datos, f, fecha, instante, nombre, estados: EX.ESTADOS });
}));

async function verFormulario(req, res) {
  const id = +req.params.id, t = await EX.persona(req.user, id);
  const doc = req.params.doc ? await EX.documento(req.user, id, req.params.doc) : null;
  const accion = req.params.accion || 'nuevo';
  if (doc && doc.estado !== 'vigente') throw E(400, 'Solo se sustituye o renueva un documento vigente');
  const [conf, categorias] = await Promise.all([EX.configuracion(), EX.categorias(true)]);
  modal(req, res, 'expediente_form', { title: { nuevo: 'Adjuntar documento', sustituir: 'Sustituir documento', renovar: 'Renovar documento' }[accion],
    nav: 'empleados', t, doc, accion, conf, categorias, nombre, extensiones: EX.EXTENSIONES, recordatorios: EX.RECORDATORIOS });
}
r.get(BASE + '/nuevo', w(verFormulario));
r.get(BASE + '/:doc(\\d{1,18})/:accion(sustituir|renovar)', w(verFormulario));

const recibir = w(async (req, res, next) => {
  const { max_archivo_mb: limite } = await EX.configuracion();
  const upload = multer({ limits: { fileSize: limite * 1024 * 1024, files: 1, fields: 14, fieldSize: 16000 } }).single('archivo');
  upload(req, res, e => {
    if (!e) return next();
    if (!(e instanceof multer.MulterError)) return next(E(400, 'No se pudo leer la carga del archivo'));
    flash(req, 'err', e.code === 'LIMIT_FILE_SIZE' ? `El archivo supera ${limite} MB` : 'La carga debe contener un solo archivo y sus datos');
    res.redirect(ruta(req));
  });
});
const volver = req => {
  const desde = String(req.body?._volver || '');
  if (desde !== ruta(req) && !desde.startsWith(ruta(req) + '?')) return ruta(req);
  return volverA(ruta(req), desde);
};
const guardarDocumento = w(async (req, res) => {
  const id = +req.params.id, accion = req.params.accion;
  try {
    if (accion) await EX.reemplazar(req.user, id, req.params.doc, req.file, req.body, accion === 'renovar');
    else await EX.adjuntar(req.user, id, req.file, req.body);
    flash(req, 'ok', accion === 'renovar' ? 'Documento renovado' : accion ? 'Documento sustituido' : 'Documento adjuntado');
  } catch (e) {
    if (!e.status || e.status >= 500) throw e;
    flash(req, 'err', e.message);
  }
  res.redirect(volver(req));
});
r.post(BASE + '/nuevo', recibir, guardarDocumento);
r.post(BASE + '/:doc(\\d{1,18})/:accion(sustituir|renovar)', recibir, guardarDocumento);

r.get(BASE + '/:doc(\\d{1,18})/retirar', w(async (req, res) => {
  const t = await EX.persona(req.user, +req.params.id), doc = await EX.documento(req.user, t.id, req.params.doc);
  if (doc.estado === 'retirado') throw E(410, 'El documento fue retirado');
  modal(req, res, 'expediente_retirar', { title: 'Retirar documento', nav: 'empleados', t, doc });
}));
r.post(BASE + '/:doc(\\d{1,18})/retirar', w(async (req, res) => {
  try {
    const eliminado = await EX.retirar(req.user, +req.params.id, req.params.doc, req.body);
    flash(req, eliminado ? 'ok' : 'err', eliminado ? 'Documento retirado. Quedó su registro histórico.' : 'Documento retirado. El borrado del archivo se reintentará.');
  } catch (e) {
    if (!e.status || e.status >= 500) throw e;
    flash(req, 'err', e.message);
  }
  res.redirect(volver(req));
}));

const enviar = (a, res, next) => {
  res.set('Content-Type', 'application/octet-stream');
  res.download(a.rutaCompleta, a.nombre_original, { cacheControl: false, lastModified: false, acceptRanges: false }, e => {
    if (!e) return;
    if (res.headersSent) return next(e);
    res.removeHeader('Content-Disposition');
    res.removeHeader('Content-Type');
    next(e.code === 'ENOENT' ? E(404, 'El archivo ya no está disponible') : e);
  });
};
r.get(BASE + '/:doc(\\d{1,18})/descargar', w(async (req, res, next) => enviar(await EX.descargar(req.user, +req.params.id, req.params.doc), res, next)));
r.get(BASE + '/seleccion/:cand(\\d{1,9})', w(async (req, res) => {
  const t = await EX.persona(req.user, +req.params.id);
  modal(req, res, 'expediente_seleccion', { title: 'Historial de selección', nav: 'empleados', t, instante,
    ...await EX.postulado(req.user, t.id, +req.params.cand) });
}));
r.get(BASE + '/seleccion/:cand(\\d{1,9})/:tipo(cv|candidatura|requisicion)/:archivo(\\d{1,18})',
  w(async (req, res, next) => enviar(await EX.descargarOrigen(req.user, +req.params.id, +req.params.cand, req.params.tipo, req.params.archivo), res, next)));

r.get(CONFIG, w(async (req, res) => res.render('config_expediente', { title: 'Expediente documental', nav: 'config', sub: 'expediente',
  categorias: await EX.categorias(), conf: await EX.configuracion() })));
const aConfig = (fn, ok) => hacer(fn, ok, CONFIG);
r.get(CONFIG + '/ajustes', w(async (req, res) => modal(req, res, 'expediente_ajustes', { title: 'Ajustes del expediente', nav: 'config',
  conf: await EX.configuracion(), roles: EX.ROLES_AVISO, max: EX.MAX_FISICO_MB })));
r.post(CONFIG + '/ajustes', aConfig(req => EX.guardarConfig(req.user, req.body), 'Ajustes guardados'));
r.get(CONFIG + '/categorias/:cat(nueva|\\d{1,9})', w(async (req, res) => {
  const x = req.params.cat === 'nueva' ? null : (await EX.categorias()).find(c => c.id === +req.params.cat);
  if (x === undefined) throw E(404, 'Categoría no encontrada');
  modal(req, res, 'expediente_categoria', { title: x ? 'Editar categoría' : 'Nueva categoría', nav: 'config', x });
}));
r.post(CONFIG + '/categorias/nueva', aConfig(req => EX.crearCategoria(req.user, req.body), 'Categoría creada'));
r.post(CONFIG + '/categorias/:cat(\\d{1,9})', aConfig(req => EX.editarCategoria(req.user, req.params.cat, req.body), 'Categoría guardada'));
r.post(CONFIG + '/categorias/:cat(\\d{1,9})/activo', aConfig(req => EX.activarCategoria(req.user, req.params.cat, req.body), 'Estado de categoría guardado'));

module.exports = r;
