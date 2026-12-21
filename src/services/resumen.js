const crypto=require('crypto');
const {q,tx}=require('../db');
const P=require('./perm'), PL=require('./pipelines'), IA=require('./ia'), PR=require('./ia_prompt');
const PC=require('./seleccion_puntaje');
const {E}=require('../util');

const VENCE_MIN=30, MAX_TERNA=3;
const corto=(s,n)=>String(s??'').replace(/\s+/g,' ').trim().slice(0,n);
const ghOnly=u=>{if(!P.esGH(u))throw E(403,'Solo Gestión Humana consulta el resumen');};
const db={query:q};

async function requisicion(c,id){
  const {rows:[r]}=await c.query(`select r.id,r.codigo,r.estado,r.empresa_id,pv.contenido,pf.nombre cargo,pf.codigo perfil_codigo
    from requisicion r join perfil_version pv on pv.id=r.perfil_version_id join perfil pf on pf.id=pv.perfil_id where r.id=$1`,[id]);
  if(!r)throw E(404,'Requisición no encontrada');
  return r;
}

async function avance(c,r){
  const pl=await PL.resolver(r.empresa_id,'seleccion',c);
  const rubrica=await PC.rubrica(c);
  const {rows}=await c.query(`select ca.id,ca.codigo,ca.etapa,cd.nombre,a.id analisis_id,a.estado ia_estado,a.puntaje,a.rubrica,a.prompt_id,
       exists(select 1 from relacion_laboral l where l.candidatura_id=ca.id and l.confirmado_en is not null) ingresado,
       exists(select 1 from relacion_laboral l where l.candidatura_id=ca.id and l.estado='no_ingreso') no_ingreso
    from candidatura ca join candidato cd on cd.id=ca.candidato_id
    left join lateral(select id,estado,puntaje,rubrica,prompt_id from ia_analisis
      where candidatura_id=ca.id and cv_archivo_id=ca.cv_archivo_id order by id desc limit 1) a on true
    where ca.requisicion_id=$1 order by ca.correlativo`,[r.id]);
  const evaluaciones=await PC.evidencias(c,rows.map(x=>x.id));
  const etapas=new Map(pl.etapas.map(x=>[x.clave,{codigo:x.clave,nombre:x.clase==='exito'?'Por ingresar':x.nombre,cantidad:0}]));
  const activas=new Set(pl.flujo.filter(e=>e.clase!=='exito').map(e=>e.clave));
  for(const x of rows){
    if(x.ingresado)x.etapa='ingresados';
    else if(x.no_ingreso)x.etapa='no_ingreso';
    if(!etapas.has(x.etapa)){
      const nombre={ingresados:'Ingresados',no_ingreso:'No ingresó'}[x.etapa]||x.etapa;
      etapas.set(x.etapa,{codigo:x.etapa,nombre,cantidad:0});
    }
    const etapa=etapas.get(x.etapa);
    etapa.cantidad++;
    x.etapa_nombre=etapa.nombre;
    x.activa=activas.has(x.etapa);
    x.evaluaciones=evaluaciones.get(x.id)||{};
    x.integral=PC.calcular(rubrica,{estado:x.ia_estado,puntaje:x.puntaje},x.evaluaciones);
  }
  return { filas:rows, etapas:[...etapas.values()], rubrica };
}

function foto(x){
  return {codigo:x.codigo,etapa:x.etapa,etapa_nombre:x.etapa_nombre,activa:x.activa,
    analisis:x.analisis_id,estado_cv:x.ia_estado,entrevista:x.evaluaciones.entrevista_tecnica?.id||null,
    psicotecnico:x.evaluaciones.psicotecnico?.id||null,integral:x.integral};
}
function diferencias(filas,anteriores){
  if(!anteriores)return null;
  const before=new Map(anteriores.map(x=>[x.codigo,x]));
  const actuales=new Set(filas.map(x=>x.codigo));
  const cambios=[];
  for(const x of filas){
    const a=before.get(x.codigo);
    if(!a){cambios.push({codigo:x.codigo,cambio:'Nueva candidatura · '+x.etapa_nombre});continue;}
    if(a.etapa!==x.etapa)cambios.push({codigo:x.codigo,cambio:a.etapa_nombre+' → '+x.etapa_nombre});
    if(a.analisis!==x.analisis||a.estado_cv!==x.estado_cv)cambios.push({codigo:x.codigo,cambio:'Cambió el análisis de CV'});
    if(a.entrevista!==x.entrevista)cambios.push({codigo:x.codigo,cambio:'Cambió la entrevista técnica'});
    if(a.psicotecnico!==x.psicotecnico)cambios.push({codigo:x.codigo,cambio:'Cambió el psicotécnico'});
  }
  for(const x of anteriores)if(!actuales.has(x.codigo))cambios.push({codigo:x.codigo,cambio:'Ya no figura en el tablero'});
  return cambios;
}

async function comparativo(u,id){
  ghOnly(u);
  const r=await requisicion(db,id), datos=await avance(db,r), resumenes=await listar(id);
  const ultimo=resumenes.find(s=>s.estado==='listo');
  const cambios=diferencias(datos.filas.map(foto),ultimo?.contexto?.filas);
  const rubricaCambio=!!ultimo?.contexto && ultimo.contexto.rubrica.version!==datos.rubrica.version;
  const analizadas=datos.filas.filter(x=>x.activa&&x.ia_estado==='listo');
  const compare=analizadas.map(x=>JSON.stringify([x.prompt_id,(x.rubrica||[]).map(d=>[d.clave,d.peso,d.descripcion])]));
  const avisos=new Set(compare).size>1?['Los análisis de CV se hicieron con instrucciones o pesos distintos. Revisa la evidencia al comparar sus puntajes.']:[];
  return {r,...datos,resumenes,cambios,rubricaCambio,avisos,
    pendiente:resumenes.some(s=>s.estado==='pendiente'&&!s.vencido),puedePedir:datos.filas.some(x=>x.activa)};
}

async function solicitar(u,id){
  ghOnly(u);
  if(!IA.BASE())throw E(400,'Falta configurar PORTAL_URL para conectar el resumen con n8n');
  return tx(async c=>{
    await c.query('select id from requisicion where id=$1 for update',[id]);
    const r=await requisicion(c,id);
    if(r.estado!=='seleccion')throw E(400,'La requisición no está en Selección');
    await c.query(`update ia_resumen set estado='error',error='Sin respuesta de n8n',recibido_en=now()
      where requisicion_id=$1 and estado='pendiente' and solicitado_en < now() - interval '${VENCE_MIN} minutes'`,[id]);
    if((await c.query("select 1 from ia_resumen where requisicion_id=$1 and estado='pendiente'",[id])).rowCount)
      throw E(400,'Ya hay un resumen en curso');
    const {filas,etapas,rubrica}=await avance(c,r);
    const activas=filas.filter(x=>x.activa);
    if(!activas.length)throw E(400,'Agrega una candidatura activa para generar el resumen');
    const {rows:[previo]}=await c.query(`select id,resultado,contexto from ia_resumen
      where requisicion_id=$1 and estado='listo' order by id desc limit 1`,[id]);
    const instantanea=filas.map(foto);
    const contexto={filas:instantanea,etapas,rubrica,cambios:diferencias(instantanea,previo?.contexto?.filas),
      anterior:previo?{id:previo.id,resumen:corto(previo.resultado?.resumen,600),
        terna:(previo.resultado?.terna||[]).map(t=>t.candidato),rubrica:previo.contexto?.rubrica.version||null}:null,
      perfil:{codigo:r.perfil_codigo,cargo:r.cargo,objetivo:r.contenido?.objetivo||''},
      criterios:IA.dimsDe((await c.query('select * from ia_rubrica order by orden,clave')).rows,r.contenido||{}).map(d=>({nombre:d.nombre,peso:d.peso,descripcion:d.descripcion||d.requisito||''}))};
    const incluidos=activas.map(x=>({codigo:x.codigo,candidatura_id:x.id,etapa:x.etapa_nombre,
      analisis_id:x.ia_estado==='listo'?x.analisis_id:null,puntaje:x.integral.componentes[0].nota,
      entrevista:x.integral.tecnica?{...x.evaluaciones.entrevista_tecnica,resultado:x.integral.tecnica.texto}:null,psicotecnico:x.evaluaciones.psicotecnico||null,integral:x.integral,
      elegible_terna:x.ia_estado==='listo'||x.evaluaciones.entrevista_tecnica?.nota!=null}));
    const prompt=await PR.activo('resumen',c),token=crypto.randomBytes(24).toString('hex');
    const {rows:[s]}=await c.query(`insert into ia_resumen(requisicion_id,prompt_id,incluidos,contexto,token,solicitado_por)
      values($1,$2,$3,$4,$5,$6) returning id`,[id,prompt.id,JSON.stringify(incluidos),contexto,token,u.id]);
    const url=sufijo=>IA.BASE()+'/api/ia/resumen/'+s.id+sufijo+'?t='+token;
    await c.query('insert into evento_outbox(tipo,payload) values($1,$2)',['cv.resumen',{resumen_id:s.id,requisicion:r.codigo,
      url_datos:url(''),url_resultado:url('/resultado'),url_error:url('/error')}]);
    await c.query(`insert into historial(usuario_id,entidad,entidad_id,accion,detalle) values($1,'requisicion',$2,'ia.resumen',$3)`,
      [u.id,String(id),{resumen_id:s.id,candidatos:incluidos.length,rubrica:rubrica.version}]);
    return s.id;
  });
}

async function autorizado(id,token){
  const {rows:[s]}=await q('select * from ia_resumen where id=$1',[id]);
  if(!s||!IA.iguales(s.token,token))throw E(404,'Resumen no encontrado');
  if(s.estado!=='pendiente')throw E(409,'El resumen ya terminó');
  return s;
}

async function datosParaN8n(id,token){
  const s=await autorizado(id,token);
  const r=await requisicion(db,s.requisicion_id);
  const ids=s.incluidos.map(x=>x.analisis_id).filter(x=>x!=null);
  const {rows}=ids.length?await q('select id,resultado from ia_analisis where id=any($1::int[])',[ids]):{rows:[]};
  const analisis=new Map(rows.map(x=>[x.id,x.resultado]));
  const candidatos=s.incluidos.map(x=>{
    const R=analisis.get(x.analisis_id)||{};
    return {codigo:x.codigo,puntaje:x.puntaje,etapa:x.etapa,integral:x.integral,entrevista:x.entrevista,psicotecnico:x.psicotecnico,
      elegible_terna:x.elegible_terna,criterios:(R.criterios||[]).map(cr=>({nombre:cr.nombre,puntaje:cr.puntaje,evidencia:corto(cr.evidencia,300)})),
      resumen:corto(R.resumen,1200),fortalezas:(R.fortalezas||[]).slice(0,6),brechas:(R.brechas||[]).slice(0,6),alertas:(R.alertas||[]).slice(0,3)};
  });
  const perfil=s.contexto?.perfil||{codigo:r.perfil_codigo,cargo:r.cargo,objetivo:r.contenido?.objetivo||''};
  const criterios=s.contexto?.criterios||IA.dimsDe(await IA.rubricaConfig(),r.contenido||{});
  const {rows:[prompt]}=await q('select * from ia_prompt where id=$1',[s.prompt_id]);
  return {resumen_id:s.id,tipo:'resumen',requisicion:r.codigo,codigos:candidatos.map(x=>x.codigo),
    prompt:PR.armarResumen(prompt,perfil,criterios,candidatos,s.contexto)};
}

async function recibirResultado(id,token,b={}){
  const s=await autorizado(id,token);
  const x=b.respuesta&&typeof b.respuesta==='object'?b.respuesta:b;
  const validos=new Set(s.incluidos.filter(i=>i.elegible_terna!==false).map(i=>i.codigo));
  const resumen=corto(x.resumen,3000);
  if(!resumen)throw E(400,'Falta el resumen');
  const vistos=new Set(),terna=[];
  for(const t of (Array.isArray(x.terna)?x.terna:[]).slice(0,MAX_TERNA)){
    const codigo=corto(t?.candidato,40);
    if(!validos.has(codigo))throw E(400,'La terna incluye una candidatura sin evidencia o fuera de la comparación');
    if(!vistos.has(codigo)){vistos.add(codigo);terna.push({candidato:codigo,motivo:corto(t.motivo,600)});}
  }
  const arr=(v,n,m)=>(Array.isArray(v)?v:[]).slice(0,n).map(a=>corto(a,m)).filter(Boolean);
  const resultado={resumen,terna,verificar:arr(x.verificar,8,300),alertas:arr(x.alertas,5,300)};
  const actualizada=await q("update ia_resumen set estado='listo',resultado=$2,modelo=$3,recibido_en=now() where id=$1 and estado='pendiente'",
    [id,resultado,corto(b.modelo||x.modelo,120)||null]);
  if(!actualizada.rowCount)throw E(409,'El resumen ya terminó');
  return {ok:true,terna:terna.length};
}

async function recibirError(id,token,b){
  await autorizado(id,token);
  const r=await q("update ia_resumen set estado='error',error=$2,recibido_en=now() where id=$1 and estado='pendiente'",
    [id,corto(b?.mensaje||'Error sin detalle',1000)]);
  if(!r.rowCount)throw E(409,'El resumen ya terminó');
  return {ok:true};
}
const listar=id=>q(`select s.*,u.nombre solicitado_por_nombre,p.version prompt_version,
    (s.estado='pendiente' and s.solicitado_en < now()-interval '${VENCE_MIN} minutes') vencido
  from ia_resumen s left join usuario u on u.id=s.solicitado_por join ia_prompt p on p.id=s.prompt_id
  where s.requisicion_id=$1 order by s.id desc`,[id]).then(r=>r.rows);
module.exports={comparativo,solicitar,datosParaN8n,recibirResultado,recibirError,listar,VENCE_MIN};
