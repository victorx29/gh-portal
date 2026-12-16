const crypto=require('crypto'), cfg=require('../config'), { q }=require('../db'), RS=require('./requisiciones');
const { E }=require('../util'), { iguales }=require('./ia');
const hash=t=>crypto.createHash('sha256').update(t).digest('hex');
const enabled=()=>process.env.N8N_SELECCION_EVENTOS_MINIMOS==='true';
async function emitir(c,tipo,ca,r,legado) {
  if (!enabled()) {
    const payload=await legado();
    const bloqueado=(await c.query("select 1 from elegible where candidato_id=$1 and estado='no_contactar'",[ca.candidato_id])).rowCount;
    if (bloqueado) {
      payload.email=null;
      delete payload.candidato_datos;
    }
    return c.query('insert into evento_outbox(tipo,payload) values($1,$2)',[tipo,payload]);
  }
  const token=crypto.randomBytes(24).toString('hex');
  const e=(await c.query('insert into evento_outbox(tipo,payload) values($1,$2) returning id',[tipo,{ codigo:r.codigo }])).rows[0];
  await c.query(`insert into seleccion_evento_consulta(evento_id,candidatura_id,codigo_requisicion,tipo,token_hash)
    values($1,$2,$3,$4,$5)`,[e.id,ca.id,r.codigo,tipo,hash(token)]);
  await c.query('update evento_outbox set payload=$2 where id=$1',[e.id,{ codigo:r.codigo,_consulta:token }]);
}
function despacho(e,payload) {
  if (!e.tipo.startsWith('candidatura.') || !payload?._consulta) return { payload,headers:{} };
  return { payload:{ codigo:payload.codigo }, headers:{ 'x-gh-event-token':payload._consulta } };
}
async function consultar(id,token,uso='solicitante') {
  if (!cfg.n8n.key || !/^\d{1,18}$/.test(String(id)) || !/^[a-f0-9]{48}$/.test(String(token||''))) throw E(404,'Evento no disponible');
  if (!['solicitante','candidato'].includes(uso)) throw E(400,'Uso no permitido');
  const x=(await q(`select s.token_hash,s.tipo,s.codigo_requisicion,ca.codigo candidatura,r.id req_id,
    cd.nombre,cd.email,cd.consentimiento_en,cd.nombre_provisional,u.nombre solicitante,u.email solicitante_email,u.activo solicitante_activo,
    el.estado elegible_estado,f.nombre cargo
    from seleccion_evento_consulta s join evento_outbox e on e.id=s.evento_id
    join candidatura ca on ca.id=s.candidatura_id join requisicion r on r.id=ca.requisicion_id and r.codigo=s.codigo_requisicion
    join candidato cd on cd.id=ca.candidato_id join usuario u on u.id=r.solicitante_id
    join perfil_version v on v.id=r.perfil_version_id join perfil f on f.id=v.perfil_id
    left join elegible el on el.candidato_id=cd.id
    where s.evento_id=$1 and s.tipo=e.tipo and e.cancelado_en is null and e.creado_en >= now()-interval '1 day'`,[id])).rows[0];
  if (!x || !iguales(x.token_hash,hash(token))) throw E(404,'Evento no disponible');
  // No guarda cuerpos, datos de candidatos ni tokens en la bitácora.
  await q("insert into historial(entidad,entidad_id,accion,detalle) values('evento_outbox',$1,'consulta_n8n',$2)",[String(id),{ tipo:x.tipo,uso }]);
  const destinatario=uso==='solicitante' ? { nombre:x.solicitante,email:x.solicitante_email }
    : x.consentimiento_en && x.elegible_estado!=='no_contactar' ? { nombre:x.nombre,email:x.email } : null;
  const habilitado=uso==='solicitante'?x.solicitante_activo:!x.nombre_provisional;
  const contacto=habilitado&&require('./avisos').valido(destinatario?.email) ? {destinatario_tipo:uso,nombre:destinatario.nombre,para:[destinatario.email]} : {};
  return { tipo:x.tipo,codigo:x.codigo_requisicion,candidatura:x.candidatura,url:RS.urlReq(x.req_id),destinatario,
    id_evento:String(id),codigo_requisicion:x.codigo_requisicion,cargo:x.cargo,...contacto };
}
module.exports={ emitir,despacho,consultar };
