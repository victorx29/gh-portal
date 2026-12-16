const { createHash } = require('crypto');
const { E } = require('../util');
const etapas = require('./avisos_etapa');
const whatsapp = require('./avisos_whatsapp');
const { valido } = require('./avisos');

async function analizada(c,id) {
  const {rows}=await c.query(`select a.estado from ia_analisis a join candidatura ca on ca.id=a.candidatura_id
    where ca.id=$1 and ca.cv_archivo_id=a.cv_archivo_id order by a.id desc limit 1`,[id]);
  return rows[0]?.estado==='listo';
}

async function reglas(c,clave) {
  return (await c.query(`select * from aviso_regla where activa and tablero='seleccion' and etapa=$1
    and destino='candidato' and dias=0 and canal<>'ninguno' order by id`,[clave])).rows;
}

async function persona(c,id,bloquear=false) {
  const {rows}=await c.query(`select k.id,k.nombre nombre_candidato,k.email,k.telefono,k.consentimiento_en,
    k.nombre_provisional,coalesce(e.razon_social,e.nombre) empresa,f.nombre cargo,
    exists(select 1 from elegible el where el.candidato_id=k.id and el.estado='no_contactar') bloqueado
    from candidatura ca join candidato k on k.id=ca.candidato_id join requisicion r on r.id=ca.requisicion_id
    join empresa e on e.id=r.empresa_id join perfil_version v on v.id=r.perfil_version_id join perfil f on f.id=v.perfil_id
    where ca.id=$1 `+(bloquear?'for update of k':''),[id]);
  return rows[0];
}

function firma(p,r) {
  return createHash('sha256').update(JSON.stringify([p.id,p.email,p.telefono,p.nombre_candidato,p.empresa,p.cargo,r.id,r.version])).digest('hex');
}

async function vista(c,id,destino) {
  const p=await persona(c,id);
  const configuradas=await reglas(c,destino.clave);
  const sedes=configuradas.some(r=>r.canal!=='correo')?(await c.query('select * from aviso_sede order by nombre')).rows:[];
  const completar=s=>s.replace(/\{(\w+)\}/g,(_,k)=>k==='etapa'?destino.nombre:p[k]??'');
  return { permitido:!!p.consentimiento_en&&!p.bloqueado&&!p.nombre_provisional,
    email:valido(p.email)?p.email:null,telefono:whatsapp.numero(p.telefono),sedes,
    reglas:configuradas.map(r=>({id:r.id,canal:r.canal,firma:firma(p,r),asunto:completar(r.asunto),correo:completar(r.mensaje),whatsapp:completar(r.whatsapp)})) };
}

async function completarTelefono(c,p,u,entrada) {
  const telefono=whatsapp.numero(entrada);
  if(!telefono)throw E(400,'Indica un teléfono válido en la ficha o en el aviso');
  await c.query('update candidato set telefono=$2 where id=$1',[p.id,telefono]);
  await c.query("insert into historial(usuario_id,entidad,entidad_id,accion,detalle) values($1,'candidato',$2,'datos',$3)",
    [u.id,String(p.id),{campos:['telefono']}]);
  return telefono;
}

function cita(b,prefijo) {
  const datos={};
  for(const k of ['fecha','hora','ubicacion','mapa','reunion','contacto']){
    const v=String(b[prefijo+k]||'').trim();
    if(!v)continue;
    if(v.length>500 || k==='fecha'&&!/^\d{4}-\d\d-\d\d$/.test(v) || k==='hora'&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(v))
      throw E(400,'Revisa los datos de la cita');
    if(k==='mapa'||k==='reunion'){
      let url;
      try{url=new URL(v);}catch{throw E(400,'Revisa los enlaces de la cita');}
      if(!['https:','http:'].includes(url.protocol))throw E(400,'Revisa los enlaces de la cita');
    }
    datos[k]=v;
  }
  return Object.keys(datos).length?datos:null;
}

async function registrar(c,id,u,destino,b,idsTareas=null) {
  const tareas=(await c.query(`update aviso_tarea t set recordar=false from aviso_regla a
    where a.id=t.regla and a.version=t.version and a.tablero='seleccion' and a.destino='candidato'
      and a.etapa=$2 and a.dias=0 and t.entidad=$1 and t.estado='pendiente'
      and ($3::int[] is null or t.id=any($3))
    returning t.id,a.id regla,a.canal,a.version`,[id,destino,idsTareas])).rows;
  if(b.notificar_etapa!=='on')return;
  const seleccion=tareas.filter(r=>b['aviso_'+r.regla+'_canal']);
  if(!seleccion.length)throw E(400,'Elige al menos un canal habilitado');
  const p=await persona(c,id,true);
  if(!p.consentimiento_en||p.bloqueado||p.nombre_provisional)throw E(409,'Revisa el consentimiento y los datos del candidato');
  if(!valido(p.email))throw E(400,'Completa el correo del candidato en la ficha');
  let telefono=whatsapp.numero(p.telefono);
  for(const t of seleccion){
    const campo='aviso_'+t.regla+'_',canal=b[campo+'canal'];
    if(t.canal==='ninguno'||!(t.canal==='ambos'?['correo','whatsapp','ambos'].includes(canal):canal===t.canal)
      ||b[campo+'firma']!==firma(p,{id:t.regla,version:t.version}))throw E(409,'Cambió la regla o el contacto. Abre el aviso otra vez');
    if(canal!=='correo'){
      telefono ||= await completarTelefono(c,p,u,b.telefono_candidato);
      await c.query('update aviso_tarea set cita=$2 where id=$1',[t.id,cita(b,campo)]);
      await whatsapp.guardar(c,t.id,u,{whatsapp_texto:b[campo+'whatsapp'],whatsapp_telefono:telefono},true);
    }
    if(canal!=='whatsapp'){
      const info=await etapas.preparar(c,t.id);
      if(!info?.datos.para.length)throw E(400,'Completa el correo del candidato en la ficha');
      await etapas.procesar(c,t.id,u,{decision:'enviar',firma:info.firma,
        correo_asunto:b[campo+'asunto'],correo_texto:b[campo+'correo']});
    }
  }
}

async function registrarManual(c,id,u,b) {
  const token=String(b.solicitud_aviso||'');
  if(b.notificar_etapa!=='on'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(token))
    throw E(400,'Abre el aviso y confirma el envío');
  // Serializa la confirmación y el cambio de etapa de una misma candidatura.
  const {rows:[ca]}=await c.query(`select ca.etapa,r.id req,r.estado from candidatura ca
    join requisicion r on r.id=ca.requisicion_id where ca.id=$1 for update of ca,r`,[id]);
  if(!ca||ca.estado!=='seleccion'||ca.etapa!==b.etapa)
    throw E(409,'La etapa o la requisición cambió. Abre el aviso de nuevo');
  const duplicado=await c.query(`select 1 from historial where entidad='candidatura' and entidad_id=$1
    and accion='aviso.manual' and detalle->>'solicitud'=$2 limit 1`,[String(id),token]);
  if(duplicado.rowCount)return ca.req;
  const seleccionadas=(await reglas(c,ca.etapa)).filter(a=>b['aviso_'+a.id+'_canal']);
  if(!seleccionadas.length)throw E(400,'Elige un canal de la regla de esta etapa');
  const {rows:tareas}=await c.query(`insert into aviso_tarea(regla,version,entidad,req,vence,recordar)
    select id,version,$1,$2,now(),false from aviso_regla where id=any($3::int[]) returning id`,
    [id,ca.req,seleccionadas.map(a=>a.id)]);
  await registrar(c,id,u,ca.etapa,b,tareas.map(t=>t.id));
  await c.query(`insert into historial(usuario_id,entidad,entidad_id,accion,detalle)
    values($1,'candidatura',$2,'aviso.manual',$3)`,[u.id,String(id),{solicitud:token,tareas:tareas.map(t=>t.id)}]);
  return ca.req;
}

module.exports={analizada,vista,registrar,registrarManual,completarTelefono,cita};
