const r=require('express').Router(), EV=require('../services/evaluaciones'), { w,modal,hacer }=require('../util');
const C='/candidaturas/:id(\\d{1,9})', T='/:etapa(entrevista_tecnica|psicotecnico)', CONFIG='/config/elegibles/formatos';
const destino=req=>'/candidaturas/'+req.params.id+'/evaluaciones/'+req.params.etapa;
r.use([C+'/evaluaciones',CONFIG],(_req,res,next)=>{res.set('Cache-Control','private, no-store');next();});
r.get('/requisiciones/:id(\\d{1,9})/evaluaciones-tecnicas',w(async(req,res)=>{
  res.set('Cache-Control','private, no-store');
  res.render('evaluaciones_tecnicas',{title:'Evaluaciones técnicas',nav:'pipeline',...await EV.lista(req.user,+req.params.id)});
}));
r.get(C+'/evaluaciones',w(async(req,res)=>modal(req,res,'evaluacion_historial',{title:'Historial de selección',nav:'elegibles',...await EV.historial(req.user,+req.params.id)})));
r.get(C+'/evaluaciones'+T,w(async(req,res)=>modal(req,res,'evaluacion_form',{title:EV.ETAPAS[req.params.etapa].nombre,nav:'pipeline',
  ...await EV.detalle(req.user,+req.params.id,req.params.etapa,req.query.v)})));
r.get(C+'/evaluaciones'+T+'/formato.pdf',w(async(req,res)=>{
  const d=await EV.detalle(req.user,+req.params.id,req.params.etapa,req.query.v);
  const b=await EV.pdf(d);
  res.attachment(d.a.postulacion+'-'+d.etapa+'.pdf').type('application/pdf').send(b);
}));
r.post(C+'/evaluaciones'+T,hacer(req=>EV.guardar(req.user,+req.params.id,req.params.etapa,req.body),'Evaluación guardada',destino));
r.get(CONFIG,w(async(req,res)=>res.render('config_evaluaciones',{title:'Formatos de evaluación',nav:'config',sub:'elegibles',
  plantillas:await EV.plantillas(req.user),tipos:EV.ETAPAS})));
r.post(CONFIG+T,hacer(req=>EV.configurar(req.user,req.params.etapa,req.body),'Nueva versión de formato guardada',CONFIG));
module.exports=r;
