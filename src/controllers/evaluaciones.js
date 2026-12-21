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
  ...await EV.detalle(req.user,+req.params.id,req.params.etapa,req.query.v,req.query.rubrica==='vigente',req.query.nueva==='1',req.query.corregir==='1')})));
r.get(C+'/evaluaciones'+T+'/formato.pdf',w(async(req,res)=>{
  const d=await EV.detalle(req.user,+req.params.id,req.params.etapa,req.query.v,req.query.rubrica==='vigente',req.query.nueva==='1');
  const b=await EV.pdf({...d,preguntas:[],guia:[]});
  res.attachment(d.a.postulacion+'-'+d.etapa+'.pdf').type('application/pdf').send(b);
}));
const {q}=require('../db'),{E}=require('../util'),P=require('../services/perm'),PC=require('../services/seleccion_puntaje');
const destinoPdf=req=>destino(req)+'/formato.pdf';
r.get(C+'/evaluaciones'+T+'/descargar',w(async(req,res)=>modal(req,res,'evaluacion_descargar',{title:'Descargar ficha de entrevista',nav:'pipeline',base:destinoPdf(req),...await EV.detalle(req.user,+req.params.id,req.params.etapa,req.query.v,req.query.rubrica==='vigente',req.query.nueva==='1')})));
r.post(C+'/evaluaciones'+T+'/formato.pdf',w(async(req,res)=>{
  const d=await EV.detalle(req.user,+req.params.id,req.params.etapa,req.body.v,req.body.rubrica==='vigente',req.body.nueva==='1');
  if(!['si','no'].includes(req.body.incluir)) throw E(400,'Elige si quieres agregar las preguntas');
  const incluir=req.body.incluir==='si';
  if(incluir && (!d.preguntas.length || String(d.analisisId)!==String(req.body.analisis))) throw E(409,'El análisis cambió. Vuelve a abrir la descarga.');
  const b=await EV.pdf({...d,preguntas:incluir?d.preguntas:[],guia:incluir?d.guia:[]});
  if(incluir) await q('insert into seleccion_descarga(candidatura_id,etapa,usuario_id,preguntas) values($1,$2,$3,$4)',[d.a.id,d.etapa,req.user.id,JSON.stringify(d.preguntas)]);
  res.attachment(d.a.postulacion+'-'+d.etapa+'.pdf').type('application/pdf').send(b);
}));
const recibir=require('multer-expediente')({limits:{files:1,fields:5,fileSize:5*1024*1024}}).single('archivo');
const archivo=(req,res,next)=>recibir(req,res,e=>e?next(E(400,'Selecciona un PDF de hasta 5 MB')):next());
const permiso=w(async(req,res,next)=>{
  if(req.params.id) {
    const d=await EV.detalle(req.user,+req.params.id,req.params.etapa);
    if(!d.a.editable) throw E(409,'La etapa ya está cerrada');
  } else if(!P.esGH(req.user)) throw E(403,'Solo Gestión Humana configura este formato');
  next();
});
const guardarArchivo=w(async(req,res)=>{
  const info=await require('../services/expediente_archivos').validarArchivo(req.file,5);
  if(info.mime!=='application/pdf') throw E(400,'Solo se admite PDF');
  const archivo=[req.params.id||null,req.params.etapa||'psicotecnico',info.nombre,req.file.buffer,req.user.id];
  const guardado=await q(`insert into seleccion_archivo(candidatura_id,etapa,nombre,contenido,autor)
    select $1::int,$2,$3,$4,$5 where $1::int is null or exists(
      select 1 from candidatura ca join requisicion r on r.id=ca.requisicion_id
      where ca.id=$1 and ca.etapa=$2 and r.estado='seleccion' and ($6::boolean or (r.solicitante_id=$5 and $2='entrevista_tecnica')) for update of ca,r)`,[...archivo,P.esGH(req.user)]);
  if(!guardado.rowCount) throw E(409,'La etapa cambió. Vuelve a abrir la ficha.');
  res.redirect(req.params.id?destino(req):CONFIG);
});
r.post(C+'/evaluaciones'+T+'/escaneado',permiso,archivo,guardarArchivo);
r.post(CONFIG+'/psicotecnico/plantilla',permiso,archivo,guardarArchivo);
r.get(C+'/evaluaciones'+T+'/archivos/:archivo(\\d+)',w(async(req,res)=>{
  await EV.detalle(req.user,+req.params.id,req.params.etapa);
  const f=(await q("select nombre,contenido from seleccion_archivo where id=$1 and etapa=$2 and (candidatura_id=$3 or (candidatura_id is null and etapa='psicotecnico'))",[req.params.archivo,req.params.etapa,req.params.id])).rows[0];
  if(!f) throw E(404,'Archivo no disponible');
  res.attachment(f.nombre).type('pdf').send(Buffer.from(f.contenido));
}));
r.post(C+'/evaluaciones'+T,hacer(async req=>{
  const id=await EV.guardar(req.user,+req.params.id,req.params.etapa,req.body);
  return destino(req)+'?v='+id;
},'Evaluación guardada',req=>{
  if(req.body.nueva==='on')return destino(req)+'?nueva=1';
  const version=String(req.body.anterior||'');
  return destino(req)+(/^\d+$/.test(version)?'?v='+version+(req.body.corregir==='on'?'&corregir=1':''):'');
}));
r.get(CONFIG,w(async(req,res)=>res.render('config_evaluaciones',{title:'Formatos de evaluación',nav:'config',sub:'elegibles',
  plantillas:await EV.plantillas(req.user),tipos:EV.ETAPAS,rubrica:await PC.rubrica()})));
r.post(CONFIG+'/rubrica-integral',hacer(req=>PC.guardarRubrica(req.user,req.body),'Rúbrica integral guardada',CONFIG));
r.post(CONFIG+T,hacer(req=>EV.configurar(req.user,req.params.etapa,req.body),'Nueva versión de formato guardada',CONFIG));
module.exports=r;
