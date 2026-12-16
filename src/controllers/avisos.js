const r=require('express').Router();
const {q,tx}=require('../db');
const {E,w,modal,flash}=require('../util');
const {esGH}=require('../services/perm');
const avisos=require('../services/avisos');
const {randomUUID}=require('crypto');
const PL=require('../services/pipelines');
const MOV=require('../services/avisos_movimiento');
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
    eventos:avisos.eventos,reglas,solicitudAviso:randomUUID(),conectado:!!(process.env.N8N_WEBHOOK_AVISOS_URL && process.env.N8N_API_KEY)});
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

r.post(ruta+'/avisos/:id(\\d{1,18})/reenviar',w(async(req,res)=>{
  const id=req.params.id,token=String(req.body.solicitud_aviso||'');
  if(!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(token))throw E(400,'Actualiza el registro de avisos');
  try{
    await tx(async c=>{
      const anterior=(await c.query(`select tipo,payload from evento_outbox where id=$1 and tipo like 'aviso.%'
        and enviado_en is not null and cancelado_en is null for update`,[id])).rows[0];
      if(!anterior)throw E(409,'Este aviso aún no está disponible para reenviar');
      if((await c.query(`select 1 from evento_outbox where payload->>'reenvio_de'=$1 and
        (payload->>'solicitud_reenvio'=$2 or (enviado_en is null and cancelado_en is null)) limit 1`,[id,token])).rowCount)
        throw E(409,'Este reenvío ya está registrado');
      const payload={...anterior.payload,reenvio_de:id,solicitud_reenvio:token};
      if(!await avisos.preparar(c,{tipo:anterior.tipo,payload}))throw E(409,'El aviso original ya no es válido para reenviar');
      const {rows:[nuevo]}=await c.query('insert into evento_outbox(tipo,payload) values($1,$2) returning id',[anterior.tipo,payload]);
      await c.query(`insert into historial(usuario_id,entidad,entidad_id,accion,detalle)
        values($1,'evento_outbox',$2,'aviso.reenviar',$3)`,[req.user.id,String(nuevo.id),{original:id}]);
    });
    flash(req,'ok','Nuevo envío registrado para n8n');
  }catch(error){
    if(!error.status||error.status>=500)throw error;
    flash(req,'err',error.message);
  }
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
  const title='Notificar al candidato';
  if(rows.length)return modal(req,res,'aviso_sin_regla',{title,configurar:false,
    mensaje:'El aviso de esta etapa estará disponible cuando se cumpla el plazo de la regla.'});
  const {rows:[ca]}=await q(`select ca.etapa,r.empresa_id,r.codigo,r.estado from candidatura ca
    join requisicion r on r.id=ca.requisicion_id where ca.id=$1`,[id]);
  if(!ca)throw E(404,'Candidatura no encontrada');
  if(ca.estado!=='seleccion')return modal(req,res,'aviso_sin_regla',{title,configurar:false,mensaje:'La requisición ya no está en selección.'});
  const etapa=(await PL.resolver(ca.empresa_id,'seleccion')).etapas.find(e=>e.clave===ca.etapa);
  const aviso=etapa&&await MOV.vista({query:q},id,etapa);
  if(!aviso?.reglas.length)return modal(req,res,'aviso_sin_regla',{title,configurar:true,
    mensaje:'Esta etapa no tiene una regla activa de envío inmediato para el candidato.'});
  if(!aviso.permitido||!aviso.email)return modal(req,res,'aviso_sin_regla',{title,configurar:false,
    mensaje:'Revisa el correo y el permiso de contacto en la ficha del candidato.'});
  const {rowCount}=await q(`select 1 from aviso_tarea t join aviso_regla a on a.id=t.regla
    join evento_outbox e on e.payload->>'tarea'=t.id::text and e.tipo in ('aviso.etapa','aviso.whatsapp')
    where t.entidad=$1 and a.tablero='seleccion' and a.destino='candidato' and a.etapa=$2
      and e.enviado_en is not null limit 1`,[id,ca.etapa]);
  modal(req,res,'aviso_manual',{title,id,etapa,aviso,codigo:ca.codigo,enviado:!!rowCount,solicitudAviso:randomUUID()});
}));
r.post(invitacion,w(async(req,res)=>{
  const id=+req.params.id;
  const reqId=await tx(c=>MOV.registrarManual(c,id,req.user,req.body));
  flash(req,'ok','Aviso registrado para n8n');
  res.redirect('/requisiciones/'+reqId+'/seleccion?modal='+encodeURIComponent('/candidaturas/'+id));
}));
module.exports=r;
