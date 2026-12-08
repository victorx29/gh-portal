const { q,tx } = require('../db'), P = require('./perm'), PL = require('./pipelines'), { E } = require('../util');
const { PDFDocument, StandardFonts, rgb } = require('pdf-lib');

const ETAPAS = {
  entrevista_tecnica:{ nombre:'Entrevista técnica de selección',codigo:'APB-GHU-FO-006 · Rev. 00 · Adaptación al portal' },
  psicotecnico:{ nombre:'Evaluación psicotécnica',codigo:'Formato interno configurable' }
};
const ESTADOS = { apto:'Apto',no_apto:'No apto',pendiente:'Pendiente' };
const texto = (v,n=1500) => String(v ?? '').replace(/\u0000/g,'').trim().slice(0,n);
const base = `select ca.id,ca.etapa,ca.codigo postulacion, r.id req_id,r.codigo requisicion,r.solicitante_id,r.estado estado_req,r.empresa_id,
  c.nombre, el.nombres,el.apellidos,el.profesion,el.experiencia,p.nombre cargo
  from candidatura ca join requisicion r on r.id=ca.requisicion_id join candidato c on c.id=ca.candidato_id
  join perfil_version pv on pv.id=r.perfil_version_id join perfil p on p.id=pv.perfil_id left join elegible el on el.candidato_id=c.id`;
async function acceso(c,u,id,etapa,editar=false) {
  if (!Object.hasOwn(ETAPAS,etapa)) throw E(404,'Evaluación no encontrada');
  const a = (await c.query(base+' where ca.id=$1'+(editar?' for update of ca,r':''),[id])).rows[0];
  if (!a) throw E(404,'Evaluación no encontrada');
  const gh = P.esGH(u), propia = etapa === 'entrevista_tecnica' && a.solicitante_id === u.id;
  if (!gh && !propia) throw E(403,'Evaluación reservada a Gestión Humana o al solicitante de esta requisición');
  a.editable = a.etapa===etapa && a.estado_req==='seleccion';
  a.gh = gh;
  if (editar && !a.editable) throw E(400,'La candidatura ya no está en esta etapa');
  return a;
}
async function lista(u,req) {
  const r = (await q('select id,codigo,solicitante_id from requisicion where id=$1',[req])).rows[0];
  if (!r) throw E(404,'Requisición no encontrada');
  if (!P.esGH(u) && r.solicitante_id!==u.id) throw E(403,'Solo el solicitante de esta requisición puede consultar sus evaluaciones técnicas');
  const a = (await q(base+` where r.id=$1 and (ca.etapa='entrevista_tecnica' or exists (
    select 1 from seleccion_evaluacion e where e.candidatura_id=ca.id and e.etapa='entrevista_tecnica')) order by ca.id`, [req])).rows;
  return { r,a };
}
async function detalle(u,id,etapa,version) {
  const a = await acceso({query:q},u,id,etapa);
  const h = (await q(`select e.*,us.nombre autor from seleccion_evaluacion e left join usuario us on us.id=e.autor_id
    where e.candidatura_id=$1 and e.etapa=$2 order by e.id desc`,[id,etapa])).rows;
  if (!a.editable && !h.length && !P.esGH(u)) throw E(404,'Evaluación no disponible');
  const v = version ? h.find(x=>String(x.id)===String(version)) : h[0];
  if (version && !v) throw E(404,'Versión no encontrada');
  const plantilla = v?.plantilla || (await q('select etapa,version,criterios from seleccion_plantilla where etapa=$1',[etapa])).rows[0];
  const preguntas = etapa==='entrevista_tecnica' && P.esGH(u) && a.editable ? (await q(`select resultado->'preguntas' preguntas
    from ia_analisis where candidatura_id=$1 and estado='listo' order by id desc limit 1`,[id])).rows[0]?.preguntas : [];
  return { a,h,v,plantilla, etapa, tipo:ETAPAS[etapa], estados:ESTADOS, preguntas:Array.isArray(preguntas)?preguntas.filter(x=>typeof x==='string').slice(0,8):[] };
}
async function plantillas(u) {
  if (!P.esGH(u)) throw E(403,'Solo Gestión Humana configura las plantillas');
  return (await q('select * from seleccion_plantilla order by etapa')).rows;
}
async function configurar(u,etapa,b) {
  if (!P.esGH(u) || !Object.hasOwn(ETAPAS,etapa)) throw E(403,'Solo Gestión Humana configura la plantilla');
  const cs = texto(b.criterios,5000).split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
  if (cs.length>24 || cs.some(x=>x.length>160)) throw E(400,'Máximo 24 criterios de 160 caracteres');
  await q('update seleccion_plantilla set criterios=$2,version=version+1,actualizado_por=$3,actualizado_en=now() where etapa=$1',
    [etapa,JSON.stringify(cs),u.id]);
}
async function guardar(u,id,etapa,b) {
  return tx(async c => {
    const a = await acceso(c,u,id,etapa,true);
    const pl = await PL.resolver(a.empresa_id,'seleccion',c), et=pl.etapas.find(e=>e.clave===etapa && e.clase==='normal');
    if (!et) throw E(400,'La etapa ya no está activa');
    const anterior = (await c.query('select * from seleccion_evaluacion where candidatura_id=$1 and etapa=$2 order by id desc limit 1',[id,etapa])).rows[0];
    const plantilla = anterior?.plantilla || (await c.query('select etapa,version,criterios from seleccion_plantilla where etapa=$1',[etapa])).rows[0];
    if (String(anterior?.id || '')!==String(b.anterior || '') || String(plantilla.version)!==String(b.version || ''))
      throw E(409,'La evaluación o el formato cambió. Abre de nuevo la ficha.');
    if (!Object.hasOwn(ESTADOS,b.resultado)) throw E(400,'Selecciona el resultado');
    const comentario=texto(b.comentario);
    if (b.resultado!=='pendiente' && !comentario) throw E(400,'Escribe la conclusión de la evaluación');
    const items=plantilla.criterios.map((_,i)=>{
      const puntaje=texto(b['p'+i],2);
      if (puntaje && !/^[1-5]$/.test(puntaje)) throw E(400,'La escala es de 1 a 5');
      if (!puntaje && b.resultado==='apto') throw E(400,'Califica todos los criterios para registrar Apto');
      return { puntaje:puntaje?+puntaje:null,evidencia:texto(b['e'+i],500) };
    });
    const respuestas={ items, fecha: texto(b.fecha,10), profesion:texto(b.profesion,150), experiencia:texto(b.experiencia,150),
      preguntas:texto(b.preguntas,2500), motivo:texto(b.motivo,500) };
    if (respuestas.fecha && (!/^\d{4}-\d{2}-\d{2}$/.test(respuestas.fecha) || !Number.isFinite(Date.parse(respuestas.fecha)) ||
        new Date(respuestas.fecha).toISOString().slice(0,10)!==respuestas.fecha)) throw E(400,'La fecha de evaluación no es válida');
    if (b.resultado==='no_apto' && !respuestas.motivo) throw E(400,'Indica el motivo si el resultado es No apto');
    const compartir = etapa==='entrevista_tecnica' && a.gh && b.compartir_ia==='on';
    const x = (await c.query(`insert into seleccion_evaluacion(candidatura_id,etapa,plantilla,respuestas,resultado,comentario,autor_id,compartir_ia)
      values($1,$2,$3,$4,$5,$6,$7,$8) returning id`, [id,etapa,plantilla,respuestas,b.resultado,comentario,u.id,compartir])).rows[0];
    // Conserva el checklist que ya registró GH y sincroniza el resultado que consume el tablero.
    await c.query(`insert into etapa_registro(tipo,entidad_id,etapa,resultado,registrado_por) values('candidatura',$1,$2,$3,$4)
      on conflict(tipo,entidad_id,etapa) do update set resultado=excluded.resultado,registrado_por=excluded.registrado_por,actualizado_en=now()`, [id,etapa,b.resultado,u.id]);
    await c.query("insert into historial(usuario_id,entidad,entidad_id,accion,detalle) values($1,'candidatura',$2,'evaluar',$3)",[u.id,String(id),{ etapa,evaluacion_id:x.id }]);
    return x.id;
  });
}
async function historial(u,id) {
  if (!P.esGH(u)) throw E(403,'Solo Gestión Humana consulta el historial completo de selección');
  const a = (await q(base+' where ca.id=$1',[id])).rows[0]; if (!a) throw E(404,'Candidatura no encontrada');
  const revisiones = (await q('select etapa,registro,creado_en from candidatura_registro_version where candidatura_id=$1 order by id desc',[id])).rows;
  const evaluaciones = (await q('select id,etapa,resultado,creado_en from seleccion_evaluacion where candidatura_id=$1 order by id desc',[id])).rows;
  const analisis = (await q('select id,estado,puntaje,resultado,solicitado_en,modelo from ia_analisis where candidatura_id=$1 order by id desc',[id])).rows;
  const archivos = (await q(`select distinct v.id,v.nombre_original,v.subido_en from candidatura ca join cv_archivo v on v.requisicion_id=ca.requisicion_id
    and (v.candidato_id=ca.candidato_id or v.id=ca.cv_archivo_id or exists(select 1 from ia_analisis i where i.candidatura_id=ca.id and i.cv_archivo_id=v.id))
    where ca.id=$1 order by v.subido_en desc`,[id])).rows;
  return { a,revisiones,evaluaciones,analisis,archivos,etapas:ETAPAS,estados:ESTADOS };
}
const fecha = d => d ? new Date(d).toLocaleDateString('es-VE',{timeZone:'America/Caracas'}) : '';
function pdfTexto(s) {
  // Helvetica del PDF usa WinAnsi. Conserva acentos y reemplaza solo caracteres que no puede dibujar.
  return String(s || '').replace(/[^\x20-\x7e\xa0-\xff\u2013\u2014\u2018-\u201d]/g,' ');
}
async function pdf(d) {
  const doc=await PDFDocument.create(), font=await doc.embedFont(StandardFonts.Helvetica), bold=await doc.embedFont(StandardFonts.HelveticaBold);
  let p=doc.addPage([595,842]), y=798;
  const azul=rgb(.13,.22,.33);
  function linea(value, fuerte=false, size=11, gap=18) {
    const f=fuerte?bold:font;
    for (const bloque of String(value || '').split(/\r?\n/)) {
      let r='';
      for (const word of pdfTexto(bloque).split(/\s+/).filter(Boolean)) {
        for (const trozo of word.match(/.{1,65}/g) || []) {
          const siguiente=r?r+' '+trozo:trozo;
          if(r && f.widthOfTextAtSize(siguiente,size)>490){ pintar(r); r=trozo; } else r=siguiente;
        }
      }
      pintar(r);
    }
    function pintar(v) {
      if(y<54){p=doc.addPage([595,842]);y=798;}
      p.drawText(v,{x:48,y,size,font:f,color:azul}); y-=gap;
    }
  }
  const x=d.v?.respuestas || {};
  doc.setTitle(d.tipo.nombre); doc.setCreator('Portal de Gestión Humana');
  linea('GESTIÓN HUMANA',true,10); linea(d.tipo.nombre,true,21,29); linea(d.tipo.codigo,false,10,24);
  linea('Persona: '+d.a.nombre,true,13); linea('Requisición: '+d.a.requisicion+'     Candidatura: '+d.a.postulacion);
  linea('Cargo: '+d.a.cargo); linea('Fecha: '+(x.fecha || '________________'));
  linea('Profesión: '+(x.profesion || d.a.profesion || '________________')+'  ·  Experiencia: '+(x.experiencia || d.a.experiencia || '________________'));
  linea(''); if(d.plantilla.criterios.length) linea('Escala: 1, menor evidencia · 5, mayor evidencia',true);
  d.plantilla.criterios.forEach((n,i)=>{
    linea((i+1)+'. '+n,true);
    linea('Calificación: '+(x.items?.[i]?.puntaje || '____')+'   Evidencia: '+(x.items?.[i]?.evidencia || '______________________________'));
  });
  if(x.preguntas) { linea('Preguntas aplicadas',true); linea(x.preguntas); }
  linea(''); linea('Conclusión y observaciones',true);
  linea(d.v?.comentario || '____________________________________________________________\n____________________________________________________________');
  linea('Resultado: '+(d.v ? ESTADOS[d.v.resultado] : 'Apto / No apto / Pendiente'));
  linea('Motivo si no fue apto: '+(x.motivo || '_____________________________________'));
  linea('Evaluador: '+(d.v?.autor || '________________')+'   Gestión Humana: __________________');
  if(d.v) linea('Guardado el '+fecha(d.v.creado_en)+' · Versión #'+d.v.id);
  return Buffer.from(await doc.save());
}
module.exports = { ETAPAS, lista, detalle, guardar, plantillas, configurar, historial, pdf };
