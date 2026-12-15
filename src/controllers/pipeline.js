const r = require('express').Router(), S = require('../services/requisiciones'), PL = require('../services/pipelines'), P = require('../services/perm'), { q } = require('../db'), { w } = require('../util');
const APROB = [['borrador', 'Borrador'], ['pend_director', 'Director'], ['pend_presidencia', 'Presidencia'], ['rechazada', 'Rechazada'], ['anulada', 'Anulada']];
r.get('/pipeline', w(async (req, res) => {
  const tab = req.query.tab === 'aprobacion' ? 'aprobacion' : req.query.tab === 'historial' ? 'historial' : 'principal', emp = req.query.empresa || '';
  const reqs = await S.listar(req.user, emp);
  const gh=P.esGH(req.user);
  const etapas=tab==='principal'?await PL.columnas('requisicion',emp):[];
  const llegada=etapas.find(e=>e.clase==='exito');
  const cols=tab==='aprobacion'?APROB:etapas.map(e=>[e.clave,e.clase==='exito'?'Ingreso':e.nombre]);
  const historial=[];
  if(tab==='principal'&&llegada){
    const ids=reqs.filter(x=>x.estado==='seleccion').map(x=>x.id);
    const porRequisicion=new Map();
    if(ids.length){
      const {rows}=await q(`select l.requisicion_id,l.candidatura_id,c.fecha::text,
        case when $2 then t.nombres end nombre
        from relacion_laboral l join trabajador t on t.id=l.trabajador_id
        left join prep_cupo c on c.candidatura=l.candidatura_id and c.req=l.requisicion_id and not c.sin_ingreso
        where l.requisicion_id=any($1::int[]) and l.candidatura_id is not null
          and l.estado='por_ingresar' and l.confirmado_en is null
        order by c.fecha nulls last,l.id`,[ids,gh]);
      for(const fila of rows){
        if(!porRequisicion.has(fila.requisicion_id))porRequisicion.set(fila.requisicion_id,[]);
        porRequisicion.get(fila.requisicion_id).push(fila);
      }
    }
    for(const x of reqs){
      x.proximos=porRequisicion.get(x.id)||[];
      // La columna es una vista del avance de los cupos. El cierre formal de la requisición se decide al confirmar.
      x.columna=x.proximos.length?llegada.clave:x.estado==='ingreso'?null:x.estado;
    }
  }
  if(tab==='historial'){
    const confirmadas=reqs.filter(x=>x.confirmados>0);
    if(confirmadas.length){
      const {rows}=await q(`select requisicion_id,max(fecha_ingreso)::text fecha from relacion_laboral
        where requisicion_id=any($1::int[]) and candidatura_id is not null and confirmado_en is not null
        group by requisicion_id`,[confirmadas.map(x=>x.id)]);
      const fechas=new Map(rows.map(x=>[x.requisicion_id,x.fecha]));
      historial.push(...confirmadas.map(x=>({...x,ultimoIngreso:fechas.get(x.id)}))
        .sort((a,b)=>(b.ultimoIngreso||'').localeCompare(a.ultimoIngreso||'')||b.id-a.id));
    }
  }
  const empresas = (await q('select id,coalesce(razon_social,nombre) nombre,siglas from empresa where activa order by 2')).rows.filter(e => P.esGH(req.user) || req.user.roles.some(x => x.empresa_id == null || x.empresa_id == e.id));
  const n = f => reqs.filter(f).length, previas = APROB.map(c => c[0]);
  res.render('pipeline', { title: 'Pipeline', nav: 'pipeline', tab, emp, empresas, cols, reqs, historial, gh,
    kpi: { activas: n(x => !['ingreso', 'cancelado', 'rechazada', 'anulada'].includes(x.estado)), aprob: n(x => ['pend_director', 'pend_presidencia'].includes(x.estado)),
      mias: n(x => x.pendiente), recl: n(x => !previas.includes(x.estado) && !['ingreso', 'cancelado'].includes(x.estado)) } });
}));
module.exports = r;
