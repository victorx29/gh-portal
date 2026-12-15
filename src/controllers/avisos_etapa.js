const router=require('express').Router();
const {q,tx}=require('../db');
const {w,modal,E,flash}=require('../util');
const {esGH}=require('../services/perm');
const servicio=require('../services/avisos_etapa');
const whatsapp=require('../services/avisos_whatsapp');
const inicio='/config/notificaciones';
const base=inicio+'/etapas';
router.use(base,(req,res,next)=>esGH(req.user)?next():next(E(403,'Solo Gestión Humana')));
router.get(base+'/sede',w(async(req,res)=>{
  const id=req.query.id;
  const sede=id?(await q('select * from aviso_sede where id=$1',[id])).rows[0]:{};
  if(!sede)throw E(404,'Sede no encontrada');
  modal(req,res,'aviso_sede',{title:id?'Editar sede':'Agregar sede',sede});
}));
router.post(base+'/sede',w(async(req,res)=>{
  const datos=['nombre','direccion','enlace','contacto'].map(k=>String(req.body[k]||'').trim());
  const [nombre,direccion,enlace,contacto]=datos;
  if(!nombre||nombre.length>100||direccion.length>400||enlace.length>500||contacto.length>150)
    throw E(400,'Revisa los datos de la sede');
  if(enlace){
    let url;
    try{url=new URL(enlace);}catch{throw E(400,'El enlace del mapa debe ser una URL válida');}
    if(!['https:','http:'].includes(url.protocol))throw E(400,'El enlace del mapa debe usar HTTP o HTTPS');
  }
  const resultado=req.body.id?
    await q('update aviso_sede set nombre=$1,direccion=$2,enlace=$3,contacto=$4 where id=$5',[...datos,req.body.id]):
    await q('insert into aviso_sede(nombre,direccion,enlace,contacto) values($1,$2,$3,$4)',datos);
  if(!resultado.rowCount)throw E(404,'Sede no encontrada');
  flash(req,'ok','Sede guardada');
  res.redirect(inicio);
}));
router.get(base+'/regla',w(async(req,res)=>{
  const id=req.query.id;
  const regla=id?(await q('select * from aviso_regla where id=$1',[id])).rows[0]:{activa:true,dias:0,correos:[]};
  if(!regla)throw E(404,'Regla no encontrada');
  modal(req,res,'aviso_regla',{title:id?'Editar regla':'Nueva regla',regla,opciones:await servicio.opciones(),tableros:servicio.tableros,destinos:servicio.destinos});
}));
router.post(base+'/regla',w(async(req,res)=>{
  await servicio.guardar(req.user,req.body);
  flash(req,'ok','Regla guardada para las próximas entradas a la etapa');
  res.redirect(inicio);
}));
router.get(base+'/:id(\\d+)',w(async(req,res)=>{
  const id=+req.params.id;
  const info=await servicio.preparar({query:q},id);
  const wa=await whatsapp.vista({query:q},id);
  const pendiente=!info||info.manual&&info.estado==='pendiente';
  if(!pendiente&&!wa)throw E(409,'Aviso ya procesado');
  modal(req,res,'aviso_revision',{title:'Revisar notificación',id,info:pendiente?info:null,pendiente,wa});
}));
router.post(base+'/:id(\\d+)',w(async(req,res)=>{
  const id=+req.params.id;
  const b=req.body;
  await tx(async c=>{
    await c.query('select id from aviso_tarea where id=$1 for update',[id]);
    if(b.decision==='guardar_whatsapp'||b.decision==='enviar_whatsapp'){
      await whatsapp.guardar(c,id,req.user,b,b.decision==='enviar_whatsapp');
    }else{
      await servicio.procesar(c,id,req.user,b);
      if(b.decision==='enviar'&&b.accion_whatsapp){
        await whatsapp.guardar(c,id,req.user,b,b.accion_whatsapp==='enviar');
      }
    }
  });
  flash(req,'ok',b.decision==='guardar_whatsapp'?'Borrador de WhatsApp guardado':b.decision==='omitir'?'Aviso descartado':'Aviso registrado para n8n');
  const volver=String(req.body.volver||'');
  res.redirect(/^\/(?:requisiciones\/\d+\/seleccion|preparacion(?:\/\d+)?|pipeline|seleccion)(?:\?[^\s\\]*)?$/.test(volver)?volver:inicio);
}));
router.use(w(async(req,res,next)=>{
  if(req.method==='GET'&&esGH(req.user)&&!req.get('X-Modal')&&req.accepts('html')){
    const avisos=await servicio.pendientes();
    res.locals.revisiones=avisos;
    const primero=avisos[0];
    if(primero&&req.session.ultimoAviso!==primero.id&&req.path!==inicio&&req.get('sec-fetch-dest')==='document'){
      req.session.ultimoAviso=primero.id;
      res.locals.revisarAviso=primero.id;
    }
  }
  next();
}));
module.exports=router;
