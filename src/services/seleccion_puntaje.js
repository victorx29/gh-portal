const {q,tx}=require('../db');
const {E}=require('../util');
const {esGH}=require('./perm');
const COMPONENTES=[['cv','Análisis de CV'],['entrevista','Entrevista técnica'],['psicotecnico','Psicotécnico']];
const CORTES=[['corte_alto','Altamente recomendable'],['corte_admisible','Admisible'],['corte_condicional','Condicional']];
const ESTADOS_TECNICOS={
  altamente:{texto:'Admisible · Altamente recomendable',color:'alto',registro:'apto'},
  recomendable:{texto:'Admisible · Recomendable',color:'ok',registro:'apto'},
  condicional:{texto:'Requiere validación · Condicional',color:'w',registro:'pendiente'},
  no_admisible:{texto:'No admisible',color:'r',registro:'no_apto'},
  pendiente:{texto:'Pendiente de evaluación',color:'n',registro:'pendiente'}
};
const redondear=n=>Math.round((n+Number.EPSILON)*100)/100;

function entero(valor,nombre){
  if(!/^\d{1,3}$/.test(String(valor??''))||Number(valor)>100)
    throw E(400,nombre+' debe ser un entero de 0 a 100');
  return Number(valor);
}

const rubrica=(c={query:q})=>c.query('select cv,entrevista,psicotecnico,minimo,version,corte_alto,corte_admisible,corte_condicional from seleccion_rubrica_integral where id').then(r=>r.rows[0]);
async function guardarRubrica(u,b){
  if(!esGH(u))throw E(403,'Solo Gestión Humana configura la rúbrica');
  const pesos=COMPONENTES.map(([k,n])=>entero(b[k],n));
  const minimo=entero(b.minimo,'Mínimo');
  const [alto,admisible,condicional]=CORTES.map(([k,n])=>entero(b[k],n));
  if(!(condicional<admisible&&admisible<alto))throw E(400,'Los cortes deben ser crecientes: condicional, admisible y altamente recomendable');
  if(pesos.reduce((a,v)=>a+v,0)!==100)throw E(400,'Los pesos del proceso deben sumar exactamente 100 %');
  await tx(async c=>{
    const r=await c.query(`update seleccion_rubrica_integral set cv=$1,entrevista=$2,psicotecnico=$3,minimo=$4,
      corte_alto=$5,corte_admisible=$6,corte_condicional=$7,version=version+1
      where id and version=$8 returning version`,[...pesos,minimo,alto,admisible,condicional,String(b.version||'0')]);
    if(!r.rowCount)throw E(409,'La rúbrica cambió. Actualiza la página');
    await c.query(`insert into historial(usuario_id,entidad,entidad_id,accion,detalle)
      values($1,'seleccion_rubrica','global','guardar',$2)`,[u.id,{cv:pesos[0],entrevista:pesos[1],psicotecnico:pesos[2],minimo,corte_alto:alto,corte_admisible:admisible,corte_condicional:condicional,version:r.rows[0].version}]);
  });
}

function entrevista(plantilla,respuestas){
  const criterios=plantilla?.ponderacion;
  if(!Array.isArray(criterios)||!criterios.length||criterios.reduce((s,x)=>s+x.peso,0)!==100)return null;
  const notas=criterios.map((_,i)=>respuestas?.items?.[i]?.puntaje);
  if(notas.some(n=>!Number.isInteger(n)||n<1||n>5))return null;
  return redondear(criterios.reduce((s,x,i)=>s+notas[i]*x.peso/100,0));
}

function clasificar(nota,config){
  if(nota==null)return 'pendiente';
  if(nota>=config.corte_alto)return 'altamente';
  if(nota>=config.corte_admisible)return 'recomendable';
  if(nota>=config.corte_condicional)return 'condicional';
  return 'no_admisible';
}

function notaGuardada(v){
  if(v.respuestas?.resultado_tecnico)return v.respuestas.resultado_tecnico.nota;
  if(v.resultado==='pendiente')return null;
  const nota=entrevista(v.plantilla,v.respuestas);
  return nota==null?null:redondear(nota*20);
}

async function evidencias(c,ids){
  if(!ids.length)return new Map();
  const {rows}=await c.query(`select distinct on (v.candidatura_id,v.etapa,case when v.etapa='entrevista_tecnica' then coalesce(v.entrevista_raiz,v.id) end)
      v.candidatura_id,v.etapa,v.id,v.resultado,v.plantilla,v.respuestas
    from seleccion_evaluacion v where v.candidatura_id=any($1::int[])
    order by v.candidatura_id,v.etapa,case when v.etapa='entrevista_tecnica' then coalesce(v.entrevista_raiz,v.id) end,v.id desc`,[ids]);
  const salida=new Map(), tecnicas=new Map();
  for(const v of rows){
    if(!salida.has(v.candidatura_id))salida.set(v.candidatura_id,{});
    if(v.etapa==='entrevista_tecnica'){
      if(!tecnicas.has(v.candidatura_id))tecnicas.set(v.candidatura_id,[]);
      tecnicas.get(v.candidatura_id).push({id:v.id,nota:notaGuardada(v)});
    }else{
      salida.get(v.candidatura_id)[v.etapa]={id:v.id,resultado:v.resultado,nota:null,rubrica:null};
    }
  }
  for(const [id,registros] of tecnicas){
    const notas=registros.map(v=>v.nota).filter(n=>n!=null);
    salida.get(id).entrevista_tecnica={id:registros.map(v=>v.id).join(','),cantidad:notas.length,
      pendientes:registros.length-notas.length,nota:notas.length?redondear(notas.reduce((s,n)=>s+n,0)/notas.length):null};
  }
  return salida;
}

function calcular(config,ia,ev={}){
  const notas={cv:ia?.estado==='listo'&&ia.puntaje!=null?Number(ia.puntaje):null,
    entrevista:ev.entrevista_tecnica?.nota??null,psicotecnico:null};
  const componentes=COMPONENTES.map(([id,nombre])=>{
    const peso=config[id],nota=notas[id];
    return {id,nombre,peso,nota,aporte:nota==null?null:redondear(nota*peso/100)};
  });
  const cobertura=componentes.reduce((s,x)=>s+(x.nota==null?0:x.peso),0);
  const puntos=redondear(componentes.reduce((s,x)=>s+(x.aporte??0),0));
  const tecnica=ev.entrevista_tecnica;
  const estado=clasificar(tecnica?.nota,config);
  const resumenTecnico=tecnica?{...ESTADOS_TECNICOS[estado],nota:tecnica.nota,
    cantidad:tecnica.cantidad,pendientes:tecnica.pendientes}:null;
  return {componentes,tecnica:resumenTecnico,cobertura,puntos,minimo:config.minimo,version:config.version,
    bajoMinimo:cobertura===100&&puntos<config.minimo,final:cobertura===100};
}

module.exports={CORTES,ESTADOS_TECNICOS,redondear,clasificar,notaGuardada,rubrica,guardarRubrica,entero,entrevista,evidencias,calcular};
