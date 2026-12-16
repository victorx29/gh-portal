const r=require('express').Router();
const {q,tx}=require('../db');
const {E,w,modal,flash}=require('../util');
const {esGH}=require('../services/perm');
const avisos=require('../services/avisos');
const ruta='/config/notificaciones';
const invitacion='/candidaturas/:id(\\d+)/invitar';
r.use([ruta,invitacion],(req,res,next)=>esGH(req.user)?next():next(E(403,'Solo Gestión Humana')));
r.get(ruta,w(async(req,res)=>{
  const reglas=await avisos.config({query:q});
  const anteriores=reglas.version===0 ? (await q(`select a.*,coalesce(e.razon_social,e.nombre) empresa
    from aviso_config a join empresa e on e.id=a.empresa_id order by empresa`)).rows : [];
  const registro=(await q(`select id,tipo,intentos,ultimo_error,creado_en,enviado_en,cancelado_en,payload->>'codigo' codigo
    from evento_outbox where tipo like 'aviso.%' order by id desc limit 50`)).rows;
  const etapas=require('../services/avisos_etapa');
  const opciones=await etapas.opciones();
  const etapaReglas=(await q('select * from aviso_regla order by tablero,etapa,id')).rows;
  for(const a of etapaReglas)a.nombre=opciones.find(x=>x.tablero===a.tablero&&x.clave===a.etapa)?.nombre||a.etapa;
  const {rows:borradoresWhatsApp}=await require('../services/avisos_whatsapp').borradores();
  const {rows:sedesAviso}=await q('select * from aviso_sede order by nombre');
  res.render('avisos',{borradoresWhatsApp,sedesAviso,etapaReglas,nombres:etapas.tableros,destinatarios:etapas.destinos,porRevisar:await etapas.pendientes(),title:'Notificaciones',nav:'config',sub:'avisos',anteriores,registro,
    eventos:avisos.eventos,reglas,conectado:!!(process.env.N8N_WEBHOOK_AVISOS_URL && process.env.N8N_API_KEY)});
}));
r.post(ruta+'/avisos/:id(\\d{1,18})/reintentar',w(async(req,res)=>{
  const id=req.params.id;
  const enCola=await tx(async c=>{
    const anterior=(await c.query(`select intentos from evento_outbox where id=$1 and tipo like 'aviso.%'
      and enviado_en is null and cancelado_en is null and ultimo_error is not null for update`,[id])).rows[0];
    if(!anterior)return false;
    await c.query('update evento_outbox set intentos=0,ultimo_error=null where id=$1',[id]);
    await c.query(`insert into historial(usuario_id,entidad,entidad_id,accion,detalle)
      values($1,'evento_outbox',$2,'aviso.reintentar',$3)`,[req.user.id,id,{intentos_previos:anterior.intentos}]);
    return true;
  });
  flash(req,enCola?'ok':'err',enCola?'Aviso en cola para reintento':'Este aviso ya cambió de estado y no se puede reintentar');
  res.redirect(ruta);
}));

function correos(s){
  const lista=String(s||'').toLowerCase().split(/[,;\s]+/).filter(Boolean);
  if(!lista.every(avisos.valido))throw E(400,'Revisa las direcciones de correo');
  return [...new Set(lista)];
}
r.post(ruta,w(async(req,res)=>{
  const b=req.body;
  if(b.empresa)throw E(409,'Actualiza la página para guardar la configuración corporativa.');
  const activos=Object.keys(avisos.eventos).filter(k=>[].concat(b.activo||[]).includes(k));
  const gh=correos(b.gh),tecnologia=correos(b.tecnologia),compras=correos(b.compras);
  const requiere=tipos=>tipos.some(t=>activos.includes(t));
  if(requiere(['aprobado','evaluacion'])&&!gh.length)throw E(400,'Indica el correo de Gestión Humana');
  if(requiere(['preparar','comprado','fecha','ingreso','cancelado'])&&!tecnologia.length)throw E(400,'Indica el correo de Tecnología');
  if(requiere(['comprar','fecha','ingreso','cancelado'])&&!compras.length)throw E(400,'Indica el correo de Compras');
  const plantilla=String(b.plantilla||'').trim();
  if(!plantilla||plantilla.length>2500||/[{}]/.test(plantilla.replace(/\{(nombre|cargo|empresa)\}/g,'')))throw E(400,'Revisa la plantilla y sus campos');
  await tx(async c=>{
    const cambio=await c.query(`update aviso_grupo set activos=$1,gh=$2,tecnologia=$3,compras=$4,plantilla=$5,version=version+1
      where id=true and version=$6 returning version`,[activos,gh,tecnologia,compras,plantilla,Number(b.version)]);
    if(!cambio.rowCount)throw E(409,'Otra persona modificó la configuración. Actualiza la página.');
    await c.query("insert into historial(usuario_id,entidad,entidad_id,accion,detalle) values($1,'notificaciones','grupo','notificaciones.guardar',$2)",
      [req.user.id,{activos,version:cambio.rows[0].version}]);
  });
  flash(req,'ok','Notificaciones guardadas');
  res.redirect(ruta);
}));
r.get(invitacion,w(async(req,res)=>{
  const id=+req.params.id;
  if(req.query.desde)return res.redirect('/candidaturas/'+id+'/avanzar');
  const {rows}=await q(`select t.id,t.vence<=now() vencida,t.estado from aviso_tarea t
    join aviso_regla a on a.id=t.regla and a.version=t.version and a.activa
    join candidatura ca on ca.id=t.entidad and ca.requisicion_id=t.req and ca.etapa=a.etapa
    left join aviso_whatsapp wa on wa.tarea=t.id
    where ca.id=$1 and a.tablero='seleccion' and a.destino='candidato' and a.canal<>'ninguno'
      and (t.estado='pendiente' and (a.canal<>'whatsapp' or wa.estado is distinct from 'encolado')
        or t.estado in ('encolado','enviado') and a.canal='ambos' and wa.estado is distinct from 'encolado')
    order by t.vence,t.id limit 1`,[id]);
  if(rows[0]?.vencida)return res.redirect(ruta+'/etapas/'+rows[0].id);
  modal(req,res,'aviso_sin_regla',{title:'Notificar al candidato',
    mensaje:rows.length?'El aviso de esta etapa aparecerá al vencer su plazo.':'No hay un aviso pendiente para el candidato en esta etapa.'});
}));
r.post(invitacion,(req,res,next)=>next(E(409,'Abre Notificar al candidato para cargar la regla de la etapa.')));
module.exports=r;
