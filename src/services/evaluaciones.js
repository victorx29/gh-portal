const { q,tx } = require('../db'), P = require('./perm'), PL = require('./pipelines'), { E } = require('../util');
const PC=require('./seleccion_puntaje');
const { PDFDocument, StandardFonts, rgb } = require('pdf-lib');

const ETAPAS = {
  entrevista_tecnica:{ nombre:'Entrevista técnica de selección',codigo:'APB-GHU-FO-006 · Rev. 00 · Adaptación al portal' },
  psicotecnico:{ nombre:'Evaluación psicotécnica',codigo:'Formato interno configurable' }
};
const ESTADOS = { apto:'Apto',no_apto:'No apto',pendiente:'Pendiente' };
const INSTRUCCIONES = "Instrucciones: Seleccione en la columna 'Calificación' un valor del 1 al 5 (1 = No cumple / Deficiente, 2 = Por debajo de lo esperado, 3 = Cumple lo esperado, 4 = Supera lo esperado, 5 = Referente / Sobresaliente). Registre hechos observables en 'Evidencia'.";
const raiz = v => v.entrevista_raiz || v.id;
const estadoGuardado = (v, config) => PC.ESTADOS_TECNICOS[v?.respuestas?.resultado_tecnico?.estado || PC.clasificar(v?PC.notaGuardada(v):null,config)];
const texto = (v,n=1500) => String(v ?? '').replace(/\u0000/g,'').trim().slice(0,n);
const base = `select ca.id,ca.etapa,ca.codigo postulacion, r.id req_id,r.codigo requisicion,r.solicitante_id,r.estado estado_req,r.empresa_id,
  c.nombre,c.cedula,el.formacion, el.nombres,el.apellidos,el.profesion,el.experiencia,p.nombre cargo,un.nombre area
  from candidatura ca join requisicion r on r.id=ca.requisicion_id join candidato c on c.id=ca.candidato_id
  join perfil_version pv on pv.id=r.perfil_version_id join perfil p on p.id=pv.perfil_id left join elegible el on el.candidato_id=c.id
  left join unidad un on un.id=r.unidad_id`;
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
async function detalle(u,id,etapa,version,usarVigente=false,nueva=false,corregir=false) {
  const a = await acceso({query:q},u,id,etapa);
  if (!a.gh) delete a.cedula;
  const h = (await q(`select e.*,us.nombre autor from seleccion_evaluacion e left join usuario us on us.id=e.autor_id
    where e.candidatura_id=$1 and e.etapa=$2 order by e.id desc`,[id,etapa])).rows;
  if (!a.editable && !h.length && !P.esGH(u)) throw E(404,'Evaluación no disponible');
  const tecnica=etapa==='entrevista_tecnica';
  const v = version ? h.find(x=>String(x.id)===String(version)) : nueva&&tecnica&&a.editable ? null : h[0];
  const ultima=tecnica&&v?h.find(x=>raiz(x)===raiz(v)):h[0];
  const finalizada=!!v?.respuestas?.resultado_tecnico;
  const puedeCorregir=finalizada&&a.editable&&a.gh&&v.id===ultima?.id;
  const correccion=puedeCorregir&&corregir;
  const editable=a.editable&&(!v||v.id===ultima?.id&&(!finalizada||correccion));
  if (version && !v) throw E(404,'Versión no encontrada');
  const vigente=(await q('select etapa,version,criterios,ponderacion from seleccion_plantilla where etapa=$1',[etapa])).rows[0];
  const puedeCambiarRubrica=etapa==='entrevista_tecnica'&&!!v&&editable&&v.plantilla.version!==vigente.version;
  const cambioRubrica=puedeCambiarRubrica&&usarVigente;
  const plantilla = cambioRubrica?vigente:v?.plantilla||vigente;
  const analisis = etapa==='entrevista_tecnica' ? (await q(`select id,resultado->'preguntas' preguntas,resultado->'guia_entrevista' guia
    from ia_analisis where candidatura_id=$1 and cv_archivo_id=(select cv_archivo_id from candidatura where id=$1) and estado='listo' order by id desc limit 1`,[id])).rows[0] : null;
  const guardada=v?.respuestas?.guia_ia;
  const preguntas=v?.respuestas?.resultado_tecnico ? guardada?.preguntas : guardada?.preguntas??analisis?.preguntas;
  const guia=Array.isArray(guardada?.guia) ? guardada.guia : !guardada&&!finalizada&&Array.isArray(analisis?.guia)?analisis.guia:[];
  const config=tecnica ? await PC.rubrica() : null;
  const agregado=tecnica ? (await PC.evidencias({query:q},[id])).get(id) : null;
  const integral=agregado ? PC.calcular(config,null,agregado) : null;
  const vistos=new Set();
  const registros=h.filter(x=>{
    const clave=raiz(x);
    if(vistos.has(clave))return false;
    vistos.add(clave);
    return true;
  }).map(x=>({id:x.id,autor:x.respuestas?.entrevistador||x.autor,estado:tecnica?estadoGuardado(x,config):null,nota:tecnica?PC.notaGuardada(x):null}));
  const adjuntos=(await q('select id,nombre,creado_en from seleccion_archivo where candidatura_id=$1 and etapa=$2 order by id desc',[id,etapa])).rows;
  const psicotecnica=etapa==='psicotecnico' && (await q("select id from seleccion_archivo where candidatura_id is null and etapa='psicotecnico' order by id desc limit 1")).rows[0];
  const sugeridas=(await q('select d.preguntas,d.creado_en,u.nombre autor from seleccion_descarga d join usuario u on u.id=d.usuario_id where candidatura_id=$1 and etapa=$2 order by d.id desc',[id,etapa])).rows;
  return { a,h,v,plantilla,puedeCambiarRubrica,cambioRubrica,editable,puedeCorregir,correccion,instrucciones:INSTRUCCIONES,
    nueva:tecnica&&!v, registros, integral, guia, estadoTecnico:tecnica?estadoGuardado(v,config):null,
    notaTecnica:tecnica&&v?PC.notaGuardada(v):null,
    pesoTecnico:v?.respuestas?.resultado_tecnico?.config.entrevista??config?.entrevista,
    adjuntos,psicotecnica,sugeridas,analisisId:v?.respuestas?.guia_ia?.analisis_id??analisis?.id,etapa, tipo:ETAPAS[etapa], estados:ESTADOS, preguntas:Array.isArray(preguntas)?preguntas.filter(x=>typeof x==='string').slice(0,10):[] };
}
async function plantillas(u) {
  if (!P.esGH(u)) throw E(403,'Solo Gestión Humana configura las plantillas');
  return (await q('select * from seleccion_plantilla order by etapa')).rows;
}
async function configurar(u,etapa,b) {
  if (!P.esGH(u) || !Object.hasOwn(ETAPAS,etapa)) throw E(403,'Solo Gestión Humana configura la plantilla');
  if(etapa==='entrevista_tecnica'){
    await tx(async c=>{
      const actual=(await c.query('select version,ponderacion from seleccion_plantilla where etapa=$1 for update',[etapa])).rows[0];
      if(String(actual.version)!==String(b.version))throw E(409,'La plantilla cambió. Actualiza la página');
      const filas=actual.ponderacion.map((fila,i)=>({
        bloque:fila.bloque,nombre:texto(b['nombre'+i],160),peso:PC.entero(b['peso'+i],'Peso del criterio'),indicador:texto(b['indicador'+i],500)
      }));
      if(filas.some(f=>!f.nombre||!f.indicador)||filas.reduce((s,f)=>s+f.peso,0)!==100)
        throw E(400,'Completa los criterios e indicadores. Sus pesos deben sumar exactamente 100 %');
      await c.query('update seleccion_plantilla set criterios=$2,ponderacion=$3,version=version+1,actualizado_por=$4,actualizado_en=now() where etapa=$1',
        [etapa,JSON.stringify(filas.map(f=>f.nombre)),JSON.stringify(filas),u.id]);
      await c.query(`insert into historial(usuario_id,entidad,entidad_id,accion,detalle) values($1,'seleccion_plantilla',$2,'guardar',$3)`,
        [u.id,etapa,{version:actual.version+1}]);
    });
    return;
  }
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
    const tecnica=etapa==='entrevista_tecnica';
    const nueva=tecnica&&b.nueva==='on';
    const {rows:[ultima]}=await c.query('select * from seleccion_evaluacion where candidatura_id=$1 and etapa=$2 order by id desc limit 1',[id,etapa]);
    let anterior=ultima;
    if(tecnica){
      if(nueva){
        if(String(ultima?.id||'')!==String(b.ultima||''))throw E(409,'Cambió la lista de entrevistas. Vuelve a abrir la ficha.');
        anterior=null;
      }else if(/^\d+$/.test(String(b.anterior||''))){
        const {rows:[version]}=await c.query('select id,entrevista_raiz from seleccion_evaluacion where id=$3 and candidatura_id=$1 and etapa=$2',[id,etapa,b.anterior]);
        if(!version)throw E(404,'Entrevista no encontrada');
        anterior=(await c.query(`select * from seleccion_evaluacion where candidatura_id=$1 and etapa=$2 and coalesce(entrevista_raiz,id)=$3
          order by id desc limit 1`,[id,etapa,raiz(version)])).rows[0];
      }
      if(anterior?.respuestas?.resultado_tecnico&&(!a.gh||b.corregir!=='on'||b.accion!=='finalizar'))
        throw E(409,'Solo GH puede corregir una entrevista finalizada desde su última revisión.');
    }
    const usarVigente=tecnica&&b.usar_rubrica==='on';
    const plantilla = !usarVigente&&anterior?.plantilla || (await c.query('select etapa,version,criterios,ponderacion from seleccion_plantilla where etapa=$1',[etapa])).rows[0];
    if (String(anterior?.id || '')!==String(b.anterior || '') || String(plantilla.version)!==String(b.version || ''))
      throw E(409,'La evaluación o el formato cambió. Abre de nuevo la ficha.');
    const ponderada=tecnica&&!!plantilla.ponderacion;
    if(ponderada&&!['borrador','finalizar'].includes(b.accion))throw E(400,'Elige si quieres guardar un borrador o finalizar la entrevista');
    let resultado=ponderada?'pendiente':b.resultado;
    if (!Object.hasOwn(ESTADOS,resultado)) throw E(400,'Selecciona el resultado');
    const comentario=texto(b.comentario);
    if ((resultado!=='pendiente'||b.accion==='finalizar') && !comentario) throw E(400,'Escribe la conclusión de la evaluación');
    const items=plantilla.criterios.map((_,i)=>{
      const puntaje=String(b['p'+i]??'').trim();
      if (puntaje && !/^[1-5]$/.test(puntaje)) throw E(400,'La escala es de 1 a 5');
      if (!puntaje && resultado==='apto') throw E(400,'Califica todos los criterios para registrar Apto');
      return { puntaje:puntaje?+puntaje:null,evidencia:texto(b['e'+i],500) };
    });
    const respuestas={ items, fecha: texto(b.fecha,10), profesion:texto(b.profesion,150), experiencia:texto(b.experiencia,150),
      preguntas:texto(b.preguntas,2500), motivo:texto(b.motivo,500) };
    if(etapa==='entrevista_tecnica'&&plantilla.ponderacion){
      if(!['','presencial','virtual','hibrida','telefonica'].includes(String(b.modalidad_entrevista||'')))throw E(400,'Revisa la modalidad de entrevista');
      Object.assign(respuestas,{modalidad_entrevista:texto(b.modalidad_entrevista,20),disponibilidad:texto(b.disponibilidad,200),
        cargo_entrevistador:texto(b.cargo_entrevistador,160),fortalezas:texto(b.fortalezas,1500),brechas:texto(b.brechas,1500),
        expectativa_salarial:texto(b.expectativa_salarial,200)});
    }
    if (respuestas.fecha && (!/^\d{4}-\d{2}-\d{2}$/.test(respuestas.fecha) || !Number.isFinite(Date.parse(respuestas.fecha)) ||
        new Date(respuestas.fecha).toISOString().slice(0,10)!==respuestas.fecha)) throw E(400,'La fecha de evaluación no es válida');
    if(ponderada){
      if(anterior?.respuestas?.resultado_tecnico){
        respuestas.motivo_correccion=texto(b.motivo_correccion,500);
        if(!respuestas.motivo_correccion)throw E(400,'Indica el motivo de la corrección');
      }
      respuestas.entrevistador=a.gh&&texto(b.entrevistador,160)||u.nombre;
      const {rows:[guia]}=await c.query(`select i.id analisis_id,i.resultado->'preguntas' preguntas,i.resultado->'guia_entrevista' guia from ia_analisis i
        join candidatura ca on ca.id=i.candidatura_id and ca.cv_archivo_id=i.cv_archivo_id
        where i.candidatura_id=$1 and i.estado='listo' order by i.id desc limit 1`,[id]);
      if(anterior?.respuestas?.guia_ia||guia)respuestas.guia_ia=anterior?.respuestas?.guia_ia||guia;
      if(b.accion==='finalizar'){
        const nota5=PC.entrevista(plantilla,respuestas);
        if(nota5==null)throw E(400,'Completa todas las calificaciones para finalizar');
        const config=await PC.rubrica(c);
        const nota=PC.redondear(nota5*20),estado=PC.clasificar(nota,config);
        respuestas.resultado_tecnico={nota,estado,config};
        resultado=PC.ESTADOS_TECNICOS[estado].registro;
      }
    }
    if (!ponderada && resultado==='no_apto' && !respuestas.motivo) throw E(400,'Indica el motivo si el resultado es No apto');
    const x = (await c.query(`insert into seleccion_evaluacion(candidatura_id,etapa,plantilla,respuestas,resultado,comentario,autor_id,entrevista_raiz)
      values($1,$2,$3,$4,$5,$6,$7,$8) returning id`, [id,etapa,plantilla,respuestas,resultado,comentario,u.id,tecnica&&anterior?raiz(anterior):null])).rows[0];
    if(tecnica){
      const config=respuestas.resultado_tecnico?.config||await PC.rubrica(c);
      const agregado=(await PC.evidencias(c,[id])).get(id)?.entrevista_tecnica;
      resultado=PC.ESTADOS_TECNICOS[PC.clasificar(agregado?.nota,config)].registro;
    }
    // Conserva el checklist de GH y sincroniza el resultado que consume el tablero.
    await c.query(`insert into etapa_registro(tipo,entidad_id,etapa,resultado,registrado_por) values('candidatura',$1,$2,$3,$4)
      on conflict(tipo,entidad_id,etapa) do update set resultado=excluded.resultado,registrado_por=excluded.registrado_por,actualizado_en=now()`, [id,etapa,resultado,u.id]);
    await c.query("insert into historial(usuario_id,entidad,entidad_id,accion,detalle) values($1,'candidatura',$2,'evaluar',$3)",[u.id,String(id),{ etapa,evaluacion_id:x.id,
      ...(respuestas.motivo_correccion?{revision_de:anterior.id,motivo:respuestas.motivo_correccion}:{}) }]);
    if(tecnica && (respuestas.resultado_tecnico||!ponderada&&b.resultado!=='pendiente')){
      await require('./avisos').interno(c,a.req_id,'evaluacion','/candidaturas/'+id+'/evaluaciones',['gh']);
    }
    return x.id;
  });
}
async function historial(u,id) {
  if (!P.esGH(u)) throw E(403,'Solo Gestión Humana consulta el historial completo de selección');
  const a = (await q(base+' where ca.id=$1',[id])).rows[0]; if (!a) throw E(404,'Candidatura no encontrada');
  const revisiones = (await q('select etapa,registro,creado_en from candidatura_registro_version where candidatura_id=$1 order by id desc',[id])).rows;
  const evaluaciones = (await q(`select e.id,e.etapa,e.resultado,e.creado_en,
    e.respuestas->'resultado_tecnico'->>'estado' estado_tecnico,
    coalesce(e.respuestas->>'entrevistador',u.nombre) entrevistador
    from seleccion_evaluacion e left join usuario u on u.id=e.autor_id where e.candidatura_id=$1 order by e.id desc`,[id])).rows;
  for(const e of evaluaciones)if(e.estado_tecnico)e.clasificacion=PC.ESTADOS_TECNICOS[e.estado_tecnico];
  const analisis = (await q('select id,estado,puntaje,resultado,solicitado_en,modelo from ia_analisis where candidatura_id=$1 order by id desc',[id])).rows;
  const archivos = (await q(`select distinct v.id,v.nombre_original,v.subido_en from candidatura ca join cv_archivo v on v.requisicion_id=ca.requisicion_id
    and (v.candidato_id=ca.candidato_id or v.id=ca.cv_archivo_id or exists(select 1 from ia_analisis i where i.candidatura_id=ca.id and i.cv_archivo_id=v.id))
    where ca.id=$1 order by v.subido_en desc`,[id])).rows;
  const sugeridas=(await q('select preguntas,creado_en from seleccion_descarga where candidatura_id=$1 order by id desc',[id])).rows;
  return { a,revisiones,evaluaciones,analisis,archivos,sugeridas,etapas:ETAPAS,estados:ESTADOS };
}
const fecha = d => d ? new Date(d).toLocaleDateString('es-VE',{timeZone:'America/Caracas'}) : '';
function pdfTexto(s) {
  // Helvetica del PDF usa WinAnsi. Conserva acentos y reemplaza solo caracteres que no puede dibujar.
  return String(s || '').replace(/[^\x20-\x7e\xa0-\xff\u2013\u2014\u2018-\u201d]/g,' ');
}
async function entrevista(d) {
  const doc=await PDFDocument.create();
  doc.setTitle('Entrevista técnica de selección · '+d.a.postulacion);
  const normal=await doc.embedFont(StandardFonts.Helvetica);
  const fuerte=await doc.embedFont(StandardFonts.HelveticaBold);
  const gris=rgb(.87,.88,.89), tinta=rgb(.08,.11,.16);
  const a=d.a, respuestas=d.v?.respuestas||{}, x=d.cambioRubrica?{...respuestas,items:[]}:respuestas;
  const blanco=!!d.plantilla.ponderacion&&(!d.v||d.cambioRubrica);
  let page,y;
  function escribir(value,left,top,size=10,font=normal,color=tinta) {
    page.drawText(pdfTexto(value),{x:left,y:top,size,font,color});
  }
  function nueva() {
    page=doc.addPage([595,842]);
    y=799;
    escribir(d.plantilla.ponderacion?'APB-GHU-FO-006    REV.01    Propuesta GH':'APB-GHU-FO-006    REV.00    Jun-24',41,27,8,fuerte);
    escribir(a.requisicion+'   /   '+a.postulacion,225,27,8);
    escribir('Página '+doc.getPageCount(),502,27,8);
  }
  function envolver(value,width,font,size) {
    const lineas=[];
    for (const parrafo of String(value??'').split(/\\r?\\n/)) {
      let linea='';
      for(const ch of pdfTexto(parrafo)) {
        if(font.widthOfTextAtSize(linea+ch,size)>width) {
          const corte=linea.lastIndexOf(' ');
          if(corte>0){lineas.push(linea.slice(0,corte));linea=linea.slice(corte+1);}
          else {lineas.push(linea);linea='';}
        }
        linea+=ch;
      }
      lineas.push(linea);
    }
    return lineas;
  }
  function fila(valores,anchos=[513],alto=25,header=false,centrar=false) {
    const font=header?fuerte:normal, compacto=blanco&&doc.getPageCount()===1;
    const size=compacto?8:10, paso=compacto?9:13, padding=compacto?8:12;
    const lineas=valores.map((v,i)=>envolver(v,anchos[i]-14,font,size));
    const h=Math.max(compacto?Math.max(19,alto-17):alto,Math.max(...lineas.map(l=>l.length))*paso+padding);
    if(y-h<49)nueva();
    let left=41;
    lineas.forEach((ls,i)=>{
      page.drawRectangle({x:left,y:y-h,width:anchos[i],height:h,borderColor:tinta,borderWidth:.85,...(header?{color:gris}:{})});
      ls.forEach((l,j)=>{
        const margen=centrar||i>0&&anchos.length===6&&anchos[i]<65?(anchos[i]-font.widthOfTextAtSize(l,size))/2:7;
        escribir(l,left+margen,y-(compacto?12:16)-j*paso,size,font);
      });
      left+=anchos[i];
    });
    y-=h;
  }
  const titulo=t=>fila([t],[513],26,true,true);
  function parrafo(v) {
    for(const linea of envolver(v,490,normal,10))fila([linea]);
  }
  if(d.plantilla.ponderacion){
    nueva();
    page.drawRectangle({x:41,y:y-38,width:513,height:38,color:rgb(.11,.21,.35)});
    escribir('EVALUACIÓN DE ENTREVISTA TÉCNICA Y POR COMPETENCIAS',49,y-23,12,fuerte,rgb(1,1,1));
    y-=38;
    titulo('DATOS DEL CANDIDATO Y DEL PROCESO');
    const casillas=(opciones,marcada)=>opciones.map(([k,n])=> '['+(k===marcada?'X':' ')+'] '+n).join('  ');
    const modalidad=casillas([['presencial','Presencial'],['virtual','Virtual'],['hibrida','Híbrida']],x.modalidad_entrevista)
      +(x.modalidad_entrevista==='telefonica'?' · Telefónica':'');
    const opcionesDisponibilidad=[['inmediata','Inmediata'],['15 d','15 d'],['30 d','30 d'],['a convenir','A convenir']];
    const disponibilidad=String(x.disponibilidad||'').trim();
    const opcionDisponibilidad=disponibilidad.toLocaleLowerCase('es');
    const disponibles=casillas(opcionesDisponibilidad,opcionDisponibilidad)
      +(disponibilidad&&!opcionesDisponibilidad.some(([k])=>k===opcionDisponibilidad)?' · '+disponibilidad:'');
    fila(['Apellidos y nombres: '+a.nombre,'Fecha de entrevista: '+(x.fecha||'_______'),'Modalidad: '+modalidad],[255,120,138]);
    fila(['Cédula / ID: '+(a.gh&&a.cedula||'_______'),'Requisición / candidato: '+a.requisicion+' / '+a.postulacion,'Años de experiencia en el área: '+(x.experiencia||'_______')],[200,91,222]);
    fila(['Profesión / Formación: '+(x.profesion||a.profesion||a.formacion?.titulo||'_______'),'Cargo al que aspira: '+a.cargo,'Área / Gerencia: '+(a.area||'_______')],[175,169,169]);
    fila(['Entrevistador: '+(x.entrevistador||d.v?.autor||'_______'),'Cargo: '+(x.cargo_entrevistador||'_______'),'Disponibilidad: '+disponibles],[175,169,169]);
    y-=10;
    const anchos=[100,153,39,79,142];
    const cabecera=()=>fila(['Competencia','Indicadores observables','Peso','Calificación','Evidencia'],anchos,25,true);
    titulo('EVALUACIÓN POR COMPETENCIAS Y CRITERIOS TÉCNICOS');
    fila([INSTRUCCIONES]);
    for(const [bloque,nombre] of [['tecnico','IDONEIDAD TÉCNICA Y DEL CARGO'],['conductual','COMPETENCIAS CONDUCTUALES Y ALINEACIÓN']]){
      const indices=d.plantilla.ponderacion.map((f,i)=>f.bloque===bloque?i:-1).filter(i=>i>=0);
      if(!blanco&&y<150)nueva();
      titulo(nombre+' ('+indices.reduce((s,i)=>s+d.plantilla.ponderacion[i].peso,0)+' %)');
      cabecera();
      for(const i of indices){
        if(!blanco&&y<140){nueva();cabecera();}
        const f=d.plantilla.ponderacion[i],it=x.items?.[i],n=it?.puntaje;
        fila([f.nombre,f.indicador,f.peso+' %',n??'—',it?.evidencia||''],anchos,43);
      }
    }
    const nota=d.cambioRubrica?null:d.notaTecnica;
    if(!blanco&&y<195)nueva();
    const estado=d.v?.respuestas?.resultado_tecnico?.estado;
    fila(['Apreciación global del entrevistador: '+casillas([['altamente','Altamente recomendable'],['recomendable','Recomendable'],
      ['condicional','Condicional'],['no_admisible','No recomendable']],blanco?null:estado)],[513],31);
    if(!blanco)titulo(d.estadoTecnico.texto);
    fila(['Puntaje técnico: '+(nota==null?'Pendiente':nota+'/100'),'Aporte: '+(nota==null?'Pendiente':PC.redondear(nota*d.pesoTecnico/100)+' de '+d.pesoTecnico+' puntos')],[255,258]);
    titulo('SÍNTESIS EJECUTIVA Y DECISIÓN DE SELECCIÓN');
    fila(['Fortalezas: '+(x.fortalezas||'')],[513],32);
    fila(['Brechas / riesgos: '+(x.brechas||'')],[513],32);
    fila(['Observaciones: '+(d.v?.comentario||''),'Expectativa salarial: '+(x.expectativa_salarial||'')],[340,173],36);
    fila(['Decisión final: [ ] Aprobado  [ ] En reserva  [ ] Rechazado','Motivo principal si no avanza: '+(x.motivo||'')],[285,228],33);
    if(!blanco&&y<100)nueva();
    fila(['Firma del entrevistador técnico\nNombre y cargo:','Validado por Gestión Humana\nNombre y fecha:','Aprobado por Gerencia solicitante\nNombre y fecha:'],[171,171,171],49);
    if((!blanco&&x.preguntas)||d.preguntas?.length){
      nueva();
      if(d.preguntas?.length){
        titulo('ANEXO · PREGUNTAS SUGERIDAS POR IA');
        if(d.guia?.length)d.guia.forEach(({requisito,hallazgo,texto},i)=>{
          fila([(i+1)+'. '+requisito],[513],25,true);
          parrafo('Por verificar: '+hallazgo);
          parrafo(texto);
          fila([''],[513],31);
        });
        else d.preguntas.forEach((p,i)=>{parrafo((i+1)+'. '+p);fila([''],[513],31);});
      }
      if(!blanco&&x.preguntas){titulo('PREGUNTAS APLICADAS Y RESPUESTAS');parrafo(x.preguntas);}
    }
    return Buffer.from(await doc.save());
  }
  nueva();
  page.drawRectangle({x:41,y:y-42,width:513,height:42,borderColor:tinta,borderWidth:1});
  escribir('APB',53,y-27,18,fuerte,rgb(.03,.33,.56));
  escribir('ENTREVISTA TÉCNICA DE SELECCIÓN',115,y-26,13,fuerte);
  escribir('Fecha  '+(x.fecha||'____/____/____'),442,y-25,9);
  y-=42;
  titulo('DATOS PERSONALES DEL ENTREVISTADO');
  if(a.apellidos&&a.nombres)fila(['Apellidos   '+a.apellidos,'Nombres   '+a.nombres],[256,257],36);
  else fila(['Nombre y apellido   '+a.nombre],[513],36);
  fila(['Cédula   '+(a.gh&&a.cedula||'________________'),'Profesión   '+(x.profesion||a.profesion||a.formacion?.titulo||'________________')],[196,317],37);
  fila(['Experiencia   '+(x.experiencia||a.formacion?.anios&&a.formacion.anios+' años'||a.experiencia||'____________'),'Cargo al que aspira   '+a.cargo],[205,308],37);
  y-=12;
  titulo('IMPRESIONES DEL ENTREVISTADOR');
  fila(['Marque con una X la calificación de cada criterio. 1 es la más baja y 5 es la más alta.'],[513],32,false,true);
  const anchos=[283,46,46,46,46,46];
  const cabecera=nombre=>fila([nombre,'1','2','3','4','5'],anchos,26,true);
  const original=d.plantilla.version===1&&d.plantilla.criterios.length===8;
  cabecera(original?'CARACTERÍSTICAS PERSONALES':'CRITERIOS DE EVALUACIÓN');
  d.plantilla.criterios.forEach((n,i)=>{
    if(y<135){nueva();cabecera('CRITERIOS DE EVALUACIÓN');}
    if(original&&i===5)cabecera('CARACTERÍSTICAS PARA EL CARGO');
    fila([n,...[1,2,3,4,5].map(p=>x.items?.[i]?.puntaje===p?'X':'')],anchos,39);
  });
  nueva();
  if(d.preguntas?.length) {
    titulo('PREGUNTAS SUGERIDAS POR IA PARA EL SOLICITANTE');
    d.preguntas.forEach((p,i)=>{fila([(i+1)+'. '+p]);fila([''],[513],31);});
    y-=10;
  }
  const evidencias=(x.items||[]).filter(it=>it.evidencia);
  if(evidencias.length) {
    titulo('EVIDENCIAS DE LA ENTREVISTA');
    x.items.forEach((it,i)=>{if(it.evidencia)parrafo(d.plantilla.criterios[i]+' · '+it.evidencia);});
  }
  if(x.preguntas){titulo('PREGUNTAS APLICADAS Y RESPUESTAS');parrafo(x.preguntas);}
  if(y<355)nueva();
  titulo('COMENTARIOS Y OBSERVACIONES');
  if(d.v?.comentario)parrafo(d.v.comentario);
  else for(let i=0;i<4;i++)fila([''],[513],28);
  if(y<235)nueva();
  fila(['Aceptado     [ '+(d.v?.resultado==='apto'?'X':' ')+' ] Sí           [ '+(d.v?.resultado==='no_apto'?'X':' ')+' ] No           [ '+(d.v?.resultado==='pendiente'?'X':' ')+' ] Pendiente']);
  fila(['Motivo del rechazo   '+(x.motivo||'')],[513],48);
  if(y<180)nueva();
  fila(['Aprobado por'],[513],26,true);
  fila(['',''],[256,257],65);
  fila(['Entrevistador'+(d.v?.autor?' · '+d.v.autor:''),'Gestión Humana'],[256,257],27,false,true);
  return Buffer.from(await doc.save());
}
async function pdf(d) {
  if(d.etapa==='entrevista_tecnica')return entrevista(d);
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
