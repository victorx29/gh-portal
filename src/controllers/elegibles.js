const r = require('express').Router(), multer = require('multer-expediente'), crypto = require('crypto'), path = require('path'), fs = require('fs/promises');
const EL = require('../services/elegibles'), cfg = require('../config'), P = require('../services/perm');
const { EXTENSIONES } = require('../services/expediente_archivos'), { w,E,flash,hacer,modal } = require('../util');
const soloGH = (req,res,next) => {
  res.set('Cache-Control','private, no-store');
  return P.esGH(req.user) ? next() : next(E(403,'Elegibles es de Gestión Humana'));
};
const ID = '/:id(\\d{1,9})', CV = '/:cv(\\d{1,9})', CONFIG = '/config/elegibles', BASE = '/elegibles';
const reqSel = req => '/requisiciones/' + req.params.id + '/seleccion';
const lote = req => BASE + '/lotes/' + req.params.id;
const datosVista = { estados: EL.ESTADOS, campos: EL.CRITERIOS };
const filtros = req => ({ q: String(req.query.q || '').slice(0,160), referido: String(req.query.referido || '').slice(0,160),
  estado: String(req.query.estado || ''), pagina: Math.min(1001, Math.max(1, parseInt(req.query.pagina,10) || 1)) });
const upload = multer({
  storage: multer.diskStorage({ destination: cfg.uploads,
    filename: (_req,f,cb) => cb(null,'el-'+crypto.randomUUID()+path.extname(f.originalname).toLowerCase()) }),
  limits:{fileSize:5*1024*1024,files:30,parts:35,fields:5,fieldSize:16000},
  fileFilter: (_req,f,cb) => EXTENSIONES.includes(path.extname(f.originalname).toLowerCase()) ?
    cb(null,true) : cb(E(400,'Usa PDF, Word, JPG o PNG'))
}).array('cvs',30);
const recibir = (req,res,next) => upload(req,res,e => {
  if (!e) return next();
  flash(req,'err', e.code === 'LIMIT_FILE_SIZE' ? 'Máximo 5 MB por archivo' : e.message);
  res.redirect(BASE);
});
const cargar = destino => w(async (req,res) => {
  let volver = destino ? BASE + '/' + req.params.id : BASE;
  try {
    const x = await EL.cargar(req.user,req.files,req.body,destino ? +req.params.id : null);
    volver = BASE + '/lotes/' + x.lote;
    flash(req,'ok',x.n + ' CV cargados.' + (x.omitidos.length ? ' Omitidos: ' + x.omitidos.join(' · ') : ''));
  } catch(e) { if (!e.status || e.status>=500) throw e; flash(req,'err',e.message); }
  finally { await Promise.all((req.files || []).filter(f=>!f.guardado).map(f=>fs.unlink(f.path).catch(() => {}))); }
  res.redirect(volver);
});
r.use([BASE,CONFIG],soloGH);
r.get(BASE,w(async (req,res) => {
  const f = filtros(req);
  res.render('elegibles',{title:'Elegibles',nav:'elegibles',...datosVista,f,fs:await EL.listar(req.user,f),lotes:await EL.pendientes()});
}));
r.get(BASE+'/cargar',w(async (req,res) => modal(req,res,'elegible_cargar',{title:'Cargar CV a Elegibles',nav:'elegibles',destino:null,ext:EXTENSIONES,lectura:EL.lecturaActiva()})));
r.post(BASE+'/cargar',recibir,cargar(false));
r.get(BASE+ID+'/actualizar-cv',w(async (req,res) => modal(req,res,'elegible_cargar',{title:'Actualizar CV',nav:'elegibles',destino:(await EL.detalle(req.user,+req.params.id)).e,ext:EXTENSIONES,lectura:EL.lecturaActiva()})));
r.post(BASE+ID+'/actualizar-cv',recibir,cargar(true));
r.get(BASE+'/lotes'+ID,w(async (req,res) => res.render('elegible_lote',{title:'Lote de CV',nav:'elegibles',...datosVista,
  ...await EL.lote(req.user,+req.params.id),lectura:EL.lecturaActiva()})));
r.post(BASE+'/lotes'+ID+'/confirmar',w(async (req,res) => {
  let ok = 0, omitidos = 0;
  for (const id of EL.ids(req.body.cv)) {
    try { await EL.confirmar(req.user,+req.params.id,id,{},true); ok++; }
    catch(e) { if (!e.status || e.status>=500) throw e; omitidos++; }
  }
  flash(req,ok?'ok':'err',ok + ' fichas confirmadas.'+(omitidos ? ' '+omitidos+' requieren revisión individual.' : !ok ? ' Selecciona fichas completas.' : ''));
  res.redirect(lote(req));
}));
r.post(BASE+'/lotes'+ID+CV+'/confirmar',hacer(req=>EL.confirmar(req.user,+req.params.id,+req.params.cv,req.body),'Ficha y CV guardados',lote));
r.post(BASE+'/lotes'+ID+CV+'/reintentar',hacer(req=>EL.reintentar(req.user,+req.params.id,+req.params.cv),'Lectura solicitada',lote));
r.get(BASE+'/lotes'+ID+CV+'/archivo',w(async (req,res,next) => {
  const f = await EL.descargar(req.user,+req.params.id,+req.params.cv);
  res.download(f.ruta,f.nombre,{cacheControl:false},e=>{if(e)next(e);});
}));
r.get(BASE+ID,w(async (req,res) => res.render('elegible_detalle',{title:'Ficha de Elegibles',nav:'elegibles',...datosVista,...await EL.detalle(req.user,+req.params.id)})));
r.get(BASE+ID+'/editar',w(async (req,res) => modal(req,res,'elegible_editar',{title:'Editar ficha',nav:'elegibles',...datosVista,...await EL.detalle(req.user,+req.params.id)})));
r.post(BASE+ID,hacer(req=>EL.editar(req.user,+req.params.id,req.body),'Ficha guardada',req=>BASE+'/'+req.params.id));
r.get('/requisiciones'+ID+'/elegibles',soloGH,w(async (req,res) => {
  const f = filtros(req);
  modal(req,res,'elegible_selector',{title:'Agregar desde Elegibles',nav:'seleccion',f,...await EL.paraRequisicion(req.user,+req.params.id,f)});
}));
r.post('/requisiciones'+ID+'/elegibles',soloGH,w(async (req,res) => {
  try {
    const x = await EL.postular(req.user,+req.params.id,req.body.persona);
    flash(req,'ok',x.n+' personas postuladas.'+(x.omitidos?' '+x.omitidos+' ya estaban postuladas o no están disponibles.':''));
  } catch(e) { if (!e.status || e.status>=500) throw e; flash(req,'err',e.message); }
  res.redirect(reqSel(req));
}));
r.get(CONFIG,w(async (req,res) => res.render('config_elegibles',{title:'Configuración de Elegibles',nav:'config',sub:'elegibles',
  ...datosVista,criterios:await EL.configuracion(),motivos:await EL.motivos(true)})));
r.post(CONFIG,hacer(req=>EL.configurar(req.user,req.body),'Criterios guardados',CONFIG));
r.get(CONFIG+'/motivos/:motivo(nuevo|\\d{1,9})',w(async (req,res) => {
  const x = req.params.motivo==='nuevo' ? null : (await EL.motivos(true)).find(m=>m.id===+req.params.motivo);
  if (x===undefined) throw E(404,'Motivo no encontrado');
  modal(req,res,'elegible_motivo',{title:x?'Editar motivo':'Nuevo motivo',nav:'config',x,...datosVista});
}));
r.post(CONFIG+'/motivos/:motivo(nuevo|\\d{1,9})',hacer(req=>EL.guardarMotivo(req.user,+req.params.motivo||null,req.body),'Motivo guardado',CONFIG));
module.exports = r;
