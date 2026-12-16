const {q,tx}=require('../db');
const {E}=require('../util');
const {valido}=require('./avisos');
const {clasificarCorreo}=require('./n8n_payload');
const tableros={requisicion:'Requisiciones',seleccion:'Selección',preparacion:'Preparación de ingresos'};
const destinos={gh:'Gestión Humana',tecnologia:'Tecnología',compras:'Compras',solicitante:'Solicitante',candidato:'Candidato',correo:'Correo interno específico'};
async function opciones(){
  const etapas=(await q(`select distinct p.tipo tablero,e.clave,e.nombre from etapa e join pipeline p on p.id=e.pipeline_id where e.activa order by 1,3`)).rows;
  for(const nombre of ['Pendiente','En stock','En compra','En preparación','Listo para asignar','Asignado','Habilitado'])
    etapas.push({tablero:'preparacion',clave:nombre,nombre});
  return etapas;
}
function campos(destino,tablero){
  const lista=['cargo','empresa','etapa'];
  if(destino!=='candidato')lista.push('requisicion','enlace_portal');
  if(tablero==='seleccion'&&['candidato','gh'].includes(destino))lista.push('nombre_candidato');
  if(tablero==='preparacion')lista.push('recurso','fecha_ingreso');
  if(['gh','solicitante'].includes(destino))lista.push('solicitante');
  return lista;
}
async function guardar(u,b){
  const [tablero,etapa]=String(b.paso).split('|');
  const destino=b.destino,dias=Number(b.dias);
  const asunto=String(b.asunto||'').trim(),mensaje=String(b.mensaje||'').trim();
  const correos=destino==='correo'?[...new Set(String(b.correos||'').toLowerCase().split(/[,;\s]+/).filter(Boolean))]:[];
  if(!Object.hasOwn(destinos,destino)||!(await opciones()).some(e=>e.tablero===tablero&&e.clave===etapa))
    throw E(400,'Revisa la etapa y el destinatario');
  if(destino==='candidato'&&tablero!=='seleccion')throw E(400,'El candidato solo recibe mensajes desde Selección');
  if(destino==='correo'&&(!correos.length||!correos.every(valido)))throw E(400,'Indica correos internos válidos');
  if(!Number.isInteger(dias)||dias<0||dias>365||asunto.length>160||/[\r\n]/.test(asunto)||mensaje.length>2500)
    throw E(400,'Revisa el plazo, asunto y mensaje');
  const permitidos=campos(destino,tablero);
  const resto=(asunto+mensaje).replace(/\{(\w+)\}/g,(m,k)=>permitidos.includes(k)?'':m);
  if(/[{}]/.test(resto))throw E(400,'Campos permitidos para este destinatario: '+permitidos.join(', '));
  const whatsapp=destino==='candidato'?String(b.whatsapp||'').trim():'';
  if(whatsapp.length>3000||/[{}]/.test(whatsapp.replace(/\{(cargo|empresa|etapa|nombre_candidato)\}/g,'')))throw E(400,'Revisa la plantilla de WhatsApp y sus variables');
  const canal=destino==='candidato'?(b.canal||(whatsapp?'ambos':'correo')):'correo';
  if(!['correo','whatsapp','ambos','ninguno'].includes(canal)||['whatsapp','ambos'].includes(canal)&&!whatsapp)
    throw E(400,'Configura el canal y la plantilla de WhatsApp');
  if(['correo','ambos'].includes(canal)&&(!asunto||!mensaje))throw E(400,'Completa el asunto y el mensaje del correo');
  const manual=destino==='candidato'||b.manual==='on';
  const valores=[tablero,etapa,destino,correos,dias,manual,asunto,mensaje,b.activa==='on',whatsapp,canal];
  await tx(async c=>{
    const sql=b.id?`update aviso_regla set tablero=$1,etapa=$2,destino=$3,correos=$4,dias=$5,manual=$6,asunto=$7,mensaje=$8,activa=$9,
      whatsapp=$10,canal=$11,version=version+1 where id=$12 and version=$13 returning id`:
      'insert into aviso_regla(tablero,etapa,destino,correos,dias,manual,asunto,mensaje,activa,whatsapp,canal) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) returning id';
    if(b.id)valores.push(b.id,b.version);
    const regla=(await c.query(sql,valores)).rows[0];
    if(!regla)throw E(409,'La regla cambió. Abre la versión actual.');
    await c.query("update aviso_tarea set estado='cancelado' where regla=$1 and estado in ('pendiente','encolado')",[regla.id]);
    await c.query("insert into historial(usuario_id,entidad,entidad_id,accion,detalle) values($1,'aviso_regla',$2,'guardar',$3)",[u.id,String(regla.id),{tablero,etapa,destino,manual,dias}]);
  });
}
async function preparar(c,id,incluirEnviado=false){
  const x=(await c.query(`select t.id,t.entidad,t.req,t.version,t.estado,t.correo_editado,t.vence<=now() vencida,a.tablero,a.etapa clave,a.destino,a.correos,a.canal,a.asunto,a.mensaje,a.manual,a.dias,
    r.codigo requisicion,r.estado situacion,r.empresa_id,coalesce(e.razon_social,e.nombre) empresa,f.nombre cargo,
    u.nombre solicitante,case when u.activo then u.email end solicitante_email,g.gh,g.compras,g.tecnologia
    from aviso_tarea t join aviso_regla a on a.id=t.regla and a.version=t.version and a.activa
    join requisicion r on r.id=t.req join usuario u on u.id=r.solicitante_id join empresa e on e.id=r.empresa_id
    join perfil_version v on v.id=r.perfil_version_id join perfil f on f.id=v.perfil_id cross join aviso_grupo g
    where t.id=$1 and (t.estado in ('pendiente','encolado') or ($2 and t.estado='enviado'))`,[id,incluirEnviado])).rows[0];
  if(!x||!x.vencida)return null;
  let ruta='/pipeline?abrir='+x.req;
  x.etapa=x.clave;
  if(x.tablero==='preparacion'){
    const l=(await c.query(`select l.nombre,to_char(p.fecha,'DD/MM/YYYY') fecha,p.id from prep_linea l join prep_cupo p on p.id=l.cupo
      where l.id=$1 and p.req=$2 and not l.retirada and not p.sin_ingreso`,[x.entidad,x.req])).rows[0];
    if(!l||['cancelado','anulada','rechazada'].includes(x.situacion))return null;
    x.recurso=l.nombre;
    x.fecha_ingreso=l.fecha||'Por definir';
    ruta='/preparacion/'+l.id;
  }else{
    const etapa=(await c.query(`select e.nombre from pipeline p join etapa e on e.pipeline_id=p.id
      where p.tipo=$1 and e.clave=$2 and e.activa and (p.empresa_id=$3 or p.empresa_id is null) order by p.empresa_id nulls last limit 1`,[x.tablero,x.clave,x.empresa_id])).rows[0];
    if(!etapa)return null;
    x.etapa=etapa.nombre;
  }
  if(x.tablero==='seleccion'){
    const k=(await c.query(`select k.nombre,k.email,k.consentimiento_en,k.nombre_provisional,
      exists(select 1 from elegible where candidato_id=k.id and estado='no_contactar') bloqueado,
      exists(select 1 from relacion_laboral where candidatura_id=a.id and estado<>'por_ingresar') cerrado
      from candidatura a join candidato k on k.id=a.candidato_id where a.id=$1 and a.requisicion_id=$2`,[x.entidad,x.req])).rows[0];
    if(!k||k.cerrado||x.situacion!=='seleccion')return null;
    x.nombre_candidato=k.nombre;
    x.nombre_candidato_confirmado=k.nombre_provisional?null:k.nombre;
    if(x.destino==='candidato'){
      if(!k.consentimiento_en||k.bloqueado||k.nombre_provisional||!['correo','ambos'].includes(x.canal))return null;
      x.candidato=[k.email];
    }
    if(x.destino==='gh')ruta='/candidaturas/'+x.entidad+'/evaluaciones';
    if(x.destino==='solicitante'&&x.clave==='entrevista_tecnica')ruta='/candidaturas/'+x.entidad+'/evaluaciones/entrevista_tecnica';
  }
  x.enlace_portal=(process.env.PORTAL_URL||'').replace(/\/+$/,'')+ruta;
  x.solicitanteCorreo=[x.solicitante_email];
  const para=({correo:x.correos,solicitante:x.solicitanteCorreo})[x.destino]||x[x.destino];
  const render=s=>s.replace(/\{(\w+)\}/g,(_,k)=>x[k]??'');
  const datos={para:para.filter(valido),asunto:render(x.asunto).replace(/[\r\n]/g,' '),texto:render(x.mensaje)};
  if(x.destino!=='candidato')datos.url=x.enlace_portal;
  const firma=require('crypto').createHash('sha256').update(JSON.stringify(datos)).digest('hex');
  // Conserva la firma previa para los avisos ya en cola.
  const nombre = x.destino==='candidato' ? x.nombre_candidato : x.destino==='solicitante' ? x.solicitante : null;
  const tipo=x.destino==='correo'?'correo_especifico':x.destino;
  const personalizado=['candidato','solicitante'].includes(x.destino);
  const camposCorreo = { cargo:x.cargo,codigo_requisicion:x.requisicion,...(nombre ? {nombre} : {}),
    pipeline:x.tablero,etapa_codigo:x.clave,etapa_nombre:x.etapa,
    ...(personalizado&&x.solicitante ? {nombre_solicitante:x.solicitante} : {}),
    ...(personalizado&&x.nombre_candidato_confirmado ? {nombre_candidato:x.nombre_candidato_confirmado} : {}),
    ...clasificarCorreo([{destinatario_tipo:tipo,para:datos.para,nombre}]) };
  return {datos,firma,camposCorreo,correoEditado:x.correo_editado,manual:x.manual,estado:x.estado,codigo:x.requisicion,etapa:x.etapa,destino:x.destino};
}
async function procesar(c,id,u,b){
  const tarea=(await c.query("select id from aviso_tarea where id=$1 and estado='pendiente' and vence<=now() for update",[id])).rows[0];
  if(!tarea)throw E(409,'Este aviso ya se procesó');
  const info=await preparar(c,id);
  if(info && info.manual!==Boolean(u))throw E(403,'Revisa el modo de envío');
  const enviar=info && (!u||b.decision==='enviar');
  if(u&&(!['enviar','omitir'].includes(b.decision)||(!info&&b.decision==='enviar')))throw E(409,'Revisa el aviso antes de continuar');
  if(enviar&&!info.datos.para.length&&u)throw E(400,'Falta un destinatario válido');
  if(enviar&&u&&b.firma!==info.firma)throw E(409,'El mensaje cambió. Revisa la vista previa.');
  if(enviar&&u&&info.destino==='candidato'&&Object.hasOwn(b,'correo_texto')){
    const asunto=String(b.correo_asunto||''),texto=String(b.correo_texto||'');
    if(!asunto.trim()||asunto.length>160||/[\r\n]/.test(asunto)||!texto.trim()||texto.length>4000)
      throw E(400,'Revisa el asunto y el mensaje del correo');
    await c.query('update aviso_tarea set correo_editado=$2 where id=$1',[id,{asunto,texto}]);
  }
  if(enviar){
    await c.query("insert into evento_outbox(tipo,payload) values('aviso.etapa',$1)",[{tarea:id,codigo:info.codigo,firma:info.firma}]);
  }
  await c.query('update aviso_tarea set estado=$2,autor=$3,actualizado=now() where id=$1',[id,enviar?'encolado':info?'omitido':'cancelado',u?.id||null]);
}
async function ciclo(){
  await tx(async c=>{
    const lotes=await c.query(`select t.id from aviso_tarea t join aviso_regla a on a.id=t.regla
      where t.estado='pendiente' and t.vence<=now() and not a.manual order by t.vence limit 50 for update of t skip locked`);
    for(const t of lotes.rows)await procesar(c,t.id);
  });
}
async function pendientes(){
  return (await q(`select t.id,r.codigo,a.asunto,a.dias,t.vence from aviso_tarea t join aviso_regla a on a.id=t.regla and a.version=t.version
    join requisicion r on r.id=t.req where t.estado='pendiente' and a.manual and t.recordar and t.vence<=now() and a.activa and a.canal<>'ninguno' order by t.id desc`)).rows;
}
module.exports={tableros,destinos,opciones,campos,guardar,preparar,procesar,ciclo,pendientes};
