const {E}=require('../util');
const { clasificarCorreo } = require('./n8n_payload');
const destinosHistoricos = {
  invitacion:'candidato', aprobacion:'aprobador', devuelta:'solicitante', rechazada:'solicitante',
  entrevista:'solicitante', evaluacion:'gh', comprado:'tecnologia'
};
const eventos={
 aprobacion:'Aprobación pendiente', aprobado:'Requisición aprobada', devuelta:'Requisición devuelta', rechazada:'Requisición rechazada',
 entrevista:'Entrevista técnica pendiente', evaluacion:'Evaluación técnica registrada', invitacion:'Invitación a entrevista',
 preparar:'Recursos por preparar', comprar:'Compra requerida', comprado:'Compra confirmada', fecha:'Cambio de fecha de ingreso',
 ingreso:'Ingreso con recursos pendientes', cancelado:'Ingreso cancelado con recursos comprometidos'
};
const plantilla='Hola, {nombre}. Queremos invitarte a una entrevista para el cargo de {cargo} en {empresa}. Nuestro equipo de Gestión Humana te contactará para coordinar la fecha y los detalles.';
const valido=s=>typeof s==='string' && /^[^\s,;@<>]+@[^\s,;@<>]+\.[^\s,;@<>]+$/.test(s);
const url=ruta=>(process.env.PORTAL_URL||'').replace(/\/+$/,'')+ruta;
async function config(c){
  const {rows}=await c.query('select * from aviso_grupo where id=true');
  const reglas=rows[0];
  return {...reglas,plantilla:reglas.plantilla||plantilla};
}
async function emitir(c,tipo,datos){
  await c.query('insert into evento_outbox(tipo,payload) values($1,$2)',['aviso.'+tipo,datos]);
}
async function interno(c,req,tipo,ruta,areas=[],directos=[],referencias={}){
  const r=(await c.query(`select r.codigo,r.empresa_id,u.nombre solicitante,u.email,u.activo,f.nombre cargo
    from requisicion r join usuario u on u.id=r.solicitante_id
    join perfil_version v on v.id=r.perfil_version_id join perfil f on f.id=v.perfil_id where r.id=$1`,[req])).rows[0];
  if(!r)return;
  const reglas=await config(c);
  if(!reglas.activos.includes(tipo))return;
  const correos=lista=>lista.filter(valido).map(email=>email.toLowerCase());
  const grupos=areas.map(area=>({
    destinatario_tipo:area,
    para:correos(area==='solicitante'?(r.activo?[r.email]:[]):reglas[area]),
    nombre:area==='solicitante'?r.solicitante:null
  }));
  if(directos.length)grupos.push({destinatario_tipo:'aprobador',para:correos(directos)});
  const clasificacion=clasificarCorreo(grupos);
  const para=clasificacion.destinatarios_por_tipo.flatMap(g=>g.para);
  const nombre=clasificacion.destinatario_tipo==='solicitante'?r.solicitante:null;
  await emitir(c,tipo,{empresa:r.empresa_id,codigo:r.codigo,cargo:r.cargo,nombre,para,...clasificacion,...referencias,
    ...(areas.includes('solicitante')?{nombre_solicitante:r.solicitante}:{}),asunto:eventos[tipo]+' · '+r.codigo,
    texto:'Accede al Portal GH con tus credenciales para consultar el detalle.',url:url(ruta)});
}
async function recursos(c,cupo,tipo){
  const {rows}=await c.query(`select p.req,l.estado,l.comprado,l.erp,l.serial from prep_cupo p join prep_linea l on l.cupo=p.id
    where p.id=$1 and not l.retirada`,[cupo]);
  const pendientes=rows.filter(l=>tipo==='cancelado'?(l.erp||l.serial||l.estado!=='Pendiente'): !['Asignado','Habilitado'].includes(l.estado));
  if(!pendientes.length)return;
  const areas=[];
  if(pendientes.some(l=>l.estado!=='En compra'||l.comprado)||tipo==='cancelado')areas.push('tecnologia');
  if(pendientes.some(l=>l.estado==='En compra'&&!l.comprado || tipo==='cancelado'&&l.erp))areas.push('compras');
  await interno(c,rows[0].req,tipo,'/preparacion/'+cupo,areas);
}
async function porCandidato(c,id,tipo){
  const cupo=(await c.query('select id from prep_cupo where candidatura=$1',[id])).rows[0];
  if(cupo)await recursos(c,cupo.id,tipo);
}
async function cambio(c,r,est,base){
  const tipo={pend_director:'aprobacion',pend_presidencia:'aprobacion',aprobado:'aprobado',rechazada:'rechazada',borrador:'devuelta'}[est];
  if(tipo){
    const areas=tipo==='aprobacion'?[]:tipo==='aprobado'?['solicitante','gh']:['solicitante'];
    await interno(c,r.id,tipo,'/pipeline?abrir='+r.id,areas,(base.aprobadores||[]).map(a=>a.email));
  }
  if(['aprobado','cancelado'].includes(est)){
    const cupos=await c.query('select id from prep_cupo where req=$1 and not sin_ingreso',[r.id]);
    for(const p of cupos.rows)await recursos(c,p.id,est==='aprobado'?'preparar':'cancelado');
  }
}
async function vista(c,id){
  const a=(await c.query(`select a.id,a.requisicion_id,k.nombre,k.email,k.consentimiento_en,k.nombre_provisional,r.codigo,
    e.id empresa_id,coalesce(e.razon_social,e.nombre) empresa,f.nombre cargo,u.nombre nombre_solicitante,
    exists(select 1 from elegible el where el.candidato_id=k.id and el.estado='no_contactar') bloqueado,
    exists(select 1 from evento_outbox where tipo='aviso.invitacion' and payload->>'candidatura'=a.id::text and cancelado_en is null) invitado
    from candidatura a join candidato k on k.id=a.candidato_id join requisicion r on r.id=a.requisicion_id
    join empresa e on e.id=r.empresa_id join perfil_version v on v.id=r.perfil_version_id join perfil f on f.id=v.perfil_id
    join usuario u on u.id=r.solicitante_id where a.id=$1 and r.estado='seleccion' and a.etapa not in ('ingreso','rechazado')`,[id])).rows[0];
  if(!a)return {error:'La candidatura ya no está disponible para entrevistas.'};
  const reglas=await config(c);
  if(!reglas.activos.includes('invitacion'))return {requisicion_id:a.requisicion_id,error:'Activa las invitaciones en Configuración › Notificaciones.'};
  if(a.bloqueado||!a.consentimiento_en||!valido(a.email)||a.nombre_provisional)return {requisicion_id:a.requisicion_id,error:'Revisa el permiso de contacto, el consentimiento, el nombre y el correo del candidato.'};
  return {...a,texto:reglas.plantilla.replace(/\{(nombre|cargo|empresa)\}/g,(_,k)=>a[k])};
}
async function invitar(c,id,u,b){
  const a=await vista(c,id);
  if(a.error||a.invitado)throw E(409,a.error||'Ya se registró una invitación para esta candidatura.');
  if(b.preview!==firma(a))throw E(409,'Cambió el destinatario o la plantilla. Revisa la invitación otra vez.');
  await emitir(c,'invitacion',{empresa:a.empresa_id,candidatura:id,para:[a.email],asunto:eventos.invitacion,texto:a.texto,autor:u.id});
  await c.query("insert into historial(usuario_id,entidad,entidad_id,accion) values($1,'candidatura',$2,'invitar')",[u.id,String(id)]);
}
function firma(a){
  return require('crypto').createHash('sha256').update(JSON.stringify([a.id,a.email,a.texto])).digest('hex');
}
async function preparar(c,e){
  const p=e.payload;
  if(p.reenvio_de&&p.tarea){
    const anterior=(await c.query(`select a.tablero,a.destino,a.etapa,ca.etapa etapa_actual
      from aviso_tarea t join aviso_regla a on a.id=t.regla
      left join candidatura ca on ca.id=t.entidad and ca.requisicion_id=t.req where t.id=$1`,[p.tarea])).rows[0];
    if(!anterior||anterior.tablero==='seleccion'&&anterior.destino==='candidato'&&anterior.etapa!==anterior.etapa_actual)return null;
  }
  if(e.tipo==='aviso.whatsapp')return require('./avisos_whatsapp').preparar(c,p.tarea);
  if(e.tipo==='aviso.etapa'){
    const actual=await require('./avisos_etapa').preparar(c,p.tarea,!!p.reenvio_de);
    if(!actual||actual.estado!==(p.reenvio_de?'enviado':'encolado')||actual.firma!==p.firma)return null;
    if(!actual.datos.para.length)throw Error('Falta el correo del área');
    return {...actual.datos,...actual.correoEditado,...actual.camposCorreo};
  }
  const reglas=await config(c);
  if(!reglas.activos.includes(e.tipo.slice(6)))return null;
  if(!p.para.length)throw Error('Falta destinatario en la configuración corporativa');
  const {para,asunto,texto,url}=p;
  let codigo=p.codigo, cargo=p.cargo, nombre=p.nombre, nombreSolicitante=p.nombre_solicitante, nombreCandidato;
  let emailSolicitante, etapaTecnica='Entrevista técnica';
  const eventoTecnico=['aviso.entrevista','aviso.evaluacion'].includes(e.tipo);
  const tipo=destinosHistoricos[e.tipo.slice(6)]||'interno';
  if(e.tipo==='aviso.invitacion'){
    const a=await vista(c,p.candidatura);
    if(a.error||a.email!==para[0]||a.empresa_id!==p.empresa)return null;
    ({codigo,cargo,nombre,nombre_solicitante:nombreSolicitante}=a);
    nombreCandidato=a.nombre;
  }else{
    if(!/^https?:\/\//.test(url))throw Error('Configura PORTAL_URL');
    const entrevista=e.tipo==='aviso.entrevista';
    const paraSolicitante=tipo==='solicitante'||p.destinatarios_por_tipo?.some(g=>g.destinatario_tipo==='solicitante');
    if(codigo&&(!cargo||eventoTecnico||paraSolicitante&&!nombreSolicitante)){
      // Los avisos de entrevista antiguos guardaban el vínculo a la candidatura en su ruta.
      const candidatura=entrevista?String(p.candidatura||url.match(/\/candidaturas\/(\d+)\/evaluaciones\/entrevista_tecnica(?:[?#].*)?$/)?.[1]||''):null;
      const r=(await c.query(`select f.nombre cargo,u.nombre solicitante,u.email solicitante_email,
        case when not k.nombre_provisional then k.nombre end candidato,
        case when $4 then (select e.nombre from etapa e join pipeline p on p.id=e.pipeline_id
          where p.tipo='seleccion' and e.activa and e.clave='entrevista_tecnica'
            and (p.empresa_id=r.empresa_id or p.empresa_id is null)
          order by p.empresa_id nulls last limit 1) end etapa_tecnica
        from requisicion r join perfil_version v on v.id=r.perfil_version_id join perfil f on f.id=v.perfil_id
        join usuario u on u.id=r.solicitante_id
        left join candidatura a on a.requisicion_id=r.id and a.id::text=$3
        left join candidato k on k.id=a.candidato_id
        where r.codigo=$1 and r.empresa_id=$2`,[codigo,p.empresa,candidatura,eventoTecnico])).rows[0];
      cargo ||= r?.cargo;
      etapaTecnica=r?.etapa_tecnica||etapaTecnica;
      if(paraSolicitante){
        nombreSolicitante ||= r?.solicitante;
        emailSolicitante=r?.solicitante_email?.toLowerCase();
      }
      if(entrevista)nombreCandidato=r?.candidato;
    }
  }
  const grupos=(p.destinatarios_por_tipo || [{destinatario_tipo:tipo,para,nombre}]).map(g=>{
    if(g.destinatario_tipo==='solicitante'&&!g.nombre&&nombreSolicitante
      &&g.para.length===1&&g.para[0].toLowerCase()===emailSolicitante)return {...g,nombre:nombreSolicitante};
    return g;
  });
  const clasificacion=clasificarCorreo(grupos);
  if(clasificacion.destinatario_tipo==='solicitante')nombre ||= clasificacion.destinatarios_por_tipo[0]?.nombre;
  return {para,asunto,texto,url,...clasificacion,...(codigo?{codigo_requisicion:codigo}:{}),...(cargo?{cargo}:{}),
    ...(nombre?{nombre}:{}),...(nombreSolicitante?{nombre_solicitante:nombreSolicitante}:{}),
    ...(nombreCandidato?{nombre_candidato:nombreCandidato}:{}),
    ...(eventoTecnico?{pipeline:'seleccion',etapa_codigo:'entrevista_tecnica',etapa_nombre:etapaTecnica}:{})};
}
module.exports={eventos,config,valido,interno,recursos,porCandidato,cambio,vista,firma,invitar,preparar};
