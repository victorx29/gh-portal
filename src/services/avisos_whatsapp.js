const { q } = require('../db');
const { E } = require('../util');

function numero(valor) {
  const original = String(valor || '').trim();
  if (!/^(?:\+|00)?[\d() .-]+$/.test(original)) return null;
  let digitos = original.replace(/\D/g, '');
  if (original.startsWith('00')) digitos = digitos.slice(2);
  else if (/^04\d{9}$/.test(digitos) && !original.startsWith('+')) digitos = '58' + digitos.slice(1);
  else if (!original.startsWith('+') && !/^584\d{9}$/.test(digitos)) return null;
  return /^[1-9]\d{7,14}$/.test(digitos) ? '+' + digitos : null;
}

async function contexto(c, id) {
  return (await c.query(`select t.estado, t.vence<=now() as vencida, r.codigo, a.whatsapp,
    ca.etapa, d.id candidato_id, d.nombre, d.email, d.telefono, f.nombre cargo, coalesce(e.razon_social,e.nombre) empresa,
    a.tablero pipeline,a.etapa etapa_codigo,coalesce(et.nombre, a.etapa) nombre_etapa,
    w.texto, w.estado estado_whatsapp,
    (d.consentimiento_en is not null and not d.nombre_provisional and r.estado='seleccion'
      and (ca.etapa not in ('rechazado','rechazada','descartado') or ca.etapa=a.etapa)
      and not exists(select 1 from elegible where candidato_id=d.id and estado='no_contactar')
      and not exists(select 1 from relacion_laboral where candidatura_id=ca.id and estado<>'por_ingresar')) autorizado
    from aviso_tarea t join aviso_regla a on a.id=t.regla and a.version=t.version and a.activa
    join candidatura ca on ca.id=t.entidad and ca.requisicion_id=t.req
    join candidato d on d.id=ca.candidato_id join requisicion r on r.id=t.req
    join empresa e on e.id=r.empresa_id join perfil_version v on v.id=r.perfil_version_id
    join perfil f on f.id=v.perfil_id left join aviso_whatsapp w on w.tarea=t.id
    left join lateral (select ep.nombre from etapa ep join pipeline p on p.id=ep.pipeline_id
      where p.tipo='seleccion' and ep.clave=a.etapa and (p.empresa_id=r.empresa_id or p.empresa_id is null)
      order by p.empresa_id nulls last limit 1) et on true
    where t.id=$1 and a.tablero='seleccion' and a.destino='candidato' and a.canal in ('whatsapp','ambos') and a.whatsapp<>''
      and (t.estado in ('pendiente','encolado','enviado','omitido') or w.tarea is not null)`, [id])).rows[0];
}

async function vista(c, id) {
  const x = await contexto(c, id);
  if (!x?.vencida || x.estado_whatsapp === 'encolado') return null;
  const valores = { nombre_candidato:x.nombre, cargo:x.cargo, empresa:x.empresa, etapa:x.nombre_etapa };
  const base = x.whatsapp.replace(/\{(\w+)\}/g, (_, k) => valores[k] ?? '');
  return {
    codigo:x.codigo, base, texto:x.texto || base, telefono:x.autorizado ? numero(x.telefono) : null,
    autorizado:x.autorizado&&require('./avisos').valido(x.email),
    sedes:(await c.query('select * from aviso_sede order by nombre')).rows
  };
}

async function guardar(c,id,u,b,enviar) {
  const t = await contexto(c,id);
  if (!t?.vencida || t.estado_whatsapp === 'encolado') throw E(409,'WhatsApp ya se procesó o la regla dejó de estar activa');
  const texto = String(b.whatsapp_texto || '');
  if (!texto.trim() || texto.length > 4000) throw E(400,'Revisa el mensaje de WhatsApp');
  let telefono = t.autorizado ? numero(t.telefono) : null;
  if(enviar&&!require('./avisos').valido(t.email))throw E(400,'Completa el correo del candidato en la ficha');
  if(enviar&&!telefono&&t.autorizado&&b.telefono_candidato){
    telefono=await require('./avisos_movimiento').completarTelefono(c,{id:t.candidato_id},u,b.telefono_candidato);
    b={...b,whatsapp_telefono:telefono};
  }
  if (enviar && (!telefono || telefono !== b.whatsapp_telefono)) throw E(409,'Revisa el teléfono y el permiso de contacto del candidato');
  await c.query(`insert into aviso_whatsapp(tarea,texto,estado,telefono,autor) values($1,$2,$3,$4,$5)
    on conflict(tarea) do update set texto=excluded.texto, estado=excluded.estado,
    telefono=excluded.telefono, autor=excluded.autor, actualizado=now()`,
    [id,texto,enviar?'encolado':'borrador',enviar?telefono:null,u.id]);
  if (enviar) {
    await c.query("insert into evento_outbox(tipo,payload) values('aviso.whatsapp',$1)", [{tarea:id,codigo:t.codigo}]);
  }
}

async function preparar(c,id) {
  const t = await contexto(c,id);
  if (!t?.autorizado || t.estado_whatsapp !== 'encolado') return null;
  const aprobado = (await c.query('select telefono from aviso_whatsapp where tarea=$1',[id])).rows[0]?.telefono;
  if (!aprobado || numero(t.telefono) !== aprobado) return null;
  return { canal:'whatsapp', destinatario_tipo:'candidato', telefono:aprobado, texto:t.texto,
    nombre:t.nombre, cargo:t.cargo, codigo_requisicion:t.codigo,
    pipeline:t.pipeline, etapa_codigo:t.etapa_codigo, etapa_nombre:t.nombre_etapa };
}

function borradores() {
  return q(`select w.tarea,r.codigo from aviso_whatsapp w join aviso_tarea t on t.id=w.tarea
    join aviso_regla a on a.id=t.regla and a.version=t.version and a.activa
    join requisicion r on r.id=t.req where w.estado='borrador' order by w.actualizado desc`);
}

module.exports = { vista, guardar, preparar, borradores, numero };
