const router=require('express').Router();
const {q,tx}=require('../db');
const {w,modal,E,flash}=require('../util');
const {esGH}=require('../services/perm');
const servicio=require('../services/avisos_etapa');
const inicio='/config/notificaciones';
const base=inicio+'/etapas';
router.use(base,(req,res,next)=>esGH(req.user)?next():next(E(403,'Solo Gestión Humana')));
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
  if(info&&(!info.manual||info.estado!=='pendiente'))throw E(409,'Aviso ya procesado');
  modal(req,res,'aviso_revision',{title:'Revisar notificación',id,info});
}));
router.post(base+'/:id(\\d+)',w(async(req,res)=>{
  const id=+req.params.id;
  await tx(c=>servicio.procesar(c,id,req.user,req.body));
  flash(req,'ok',req.body.decision==='enviar'?'Aviso registrado para n8n':'Aviso descartado');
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
