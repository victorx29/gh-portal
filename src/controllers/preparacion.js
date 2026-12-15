const r = require('express').Router();
const {q,tx} = require('../db');
const {w,E,modal,flash} = require('../util');
const P = require('../services/perm');
const {etiquetas,perfiles} = require('../services/prep_permisos');
const raiz='/preparacion';
const estados=['Pendiente','En stock','En compra','En preparación','Listo para asignar','Asignado'];
const cerrados=['rechazada','cancelado','anulada'];
function exigir(u,perm) {
  if (!u.prep.includes('ver') || !u.prep.includes(perm)) throw E(403,'Permiso insuficiente');
}
function texto(valor,obligatorio=false) {
  const s=String(valor??'').trim();
  if (s.length>1500 || (obligatorio&&!s)) throw E(400,'Revisa los campos obligatorios y su longitud');
  return s || null;
}
const tarjetas=`select c.id,c.numero,c.req,c.sin_ingreso,(select max(l.fecha_ingreso) from relacion_laboral l where l.candidatura_id=c.candidatura and l.confirmado_en is not null) ingreso_real,c.fecha::text,c.sede,c.candidatura,c.fecha-(now() at time zone 'America/Caracas')::date dias,
 r.codigo,r.estado,r.empresa_id,coalesce(e.razon_social,e.nombre) empresa,p.nombre cargo,k.nombre candidato,
 coalesce(et.nombre,ca.etapa,r.estado) etapa from prep_cupo c join requisicion r on r.id=c.req join empresa e on e.id=r.empresa_id
 join perfil_version pv on pv.id=r.perfil_version_id join perfil p on p.id=pv.perfil_id
 left join candidatura ca on ca.id=c.candidatura left join candidato k on k.id=ca.candidato_id
 left join lateral(select t.nombre from etapa t join pipeline pi on pi.id=t.pipeline_id where pi.tipo=case when ca.id is null then 'requisicion' else 'seleccion' end
 and (pi.empresa_id=r.empresa_id or pi.empresa_id is null) and t.clave=coalesce(ca.etapa,r.estado) order by pi.empresa_id nulls last limit 1) et on true`;
const nota=(db,req,linea,autor,texto)=>db.query('insert into prep_nota(req,linea,autor,texto) values($1,$2,$3,$4)',[req,linea,autor,texto]);
r.get(raiz+'/permisos/:id',w(async(req,res)=>{
 if(!P.esSuper(req.user)) throw E(403,'Solo superadmin');
 const persona=await P.cargarUsuario(+req.params.id);
 if(!persona) throw E(404,'Usuario inactivo o inexistente');
 modal(req,res,'prep_permisos',{title:'Permisos de preparación',persona,etiquetas,perfiles,superior:P.esSuper(persona)});
}));
r.post(raiz+'/permisos/:id',w(async(req,res)=>{
 if(!P.esSuper(req.user)) throw E(403,'Solo superadmin');
 const persona=await P.cargarUsuario(+req.params.id);
 if(!persona||P.esSuper(persona)) throw E(400,'El superadmin tiene acceso completo');
 const base=perfiles[req.body.plantilla];
 const permisos=Array.isArray(base)?base:Object.keys(etiquetas).filter(k=>[].concat(req.body.perm||[]).includes(k));
 const activos=permisos.includes('ver')?permisos:[];
 await tx(async db=>{
   await db.query('update usuario set preparacion_permisos=$2::jsonb where id=$1',[persona.id,JSON.stringify(activos)]);
   await db.query("insert into historial(usuario_id,entidad,entidad_id,accion,detalle) values($1,'usuario',$2,'preparacion.permisos',$3)",[req.user.id,String(persona.id),{permisos:activos}]);
 });
 res.redirect('/usuarios');
}));
r.use(raiz,(req,res,next)=>{try{exigir(req.user,'ver');next();}catch(e){next(e);}});
r.get(raiz,w(async(req,res)=>{
 const filtro=String(req.query.q||'').trim();
 const lista=(await q(tarjetas+` where ($1='' or r.codigo ilike $2 or exists(select 1 from prep_linea l where l.cupo=c.id and not retirada and (serial ilike $2 or erp ilike $2))) order by c.fecha nulls last,r.codigo,c.numero`,[filtro,'%'+filtro+'%'])).rows;
 const recursos=(await q('select cupo,nombre,estado from prep_linea where not retirada and cupo=any($1::int[]) order by id',[lista.map(c=>c.id)])).rows;
 const porCupo=new Map();
 for(const l of recursos){if(!porCupo.has(l.cupo))porCupo.set(l.cupo,[]);porCupo.get(l.cupo).push(l);}
 for(const c of lista){
   c.lineas=porCupo.get(c.id)||[];
   c.archivado=!!c.ingreso_real && c.lineas.every(l=>['Asignado','Habilitado'].includes(l.estado));
   c.grupo=c.sin_ingreso||cerrados.includes(c.estado)?'Cancelada':!c.lineas.length||c.lineas.every(l=>l.estado==='Pendiente')?'Pendiente':c.lineas.every(l=>['Asignado','Listo para asignar','Habilitado'].includes(l.estado))?'Listo':'En preparación';
 }
 res.render('prep_tablero',{title:'Preparación de ingresos',nav:'preparacion',lista:lista.filter(c=>c.archivado===(req.query.vista==='historial')),historial:req.query.vista==='historial',filtro});
}));
r.get(raiz+'/confirmar/:id',w(async(req,res)=>{
 exigir(req.user,'gh');if(!P.esGH(req.user))throw E(403,'Solo GH confirma candidatos');
 const opciones=(await q(`select c.id,c.numero,r.codigo,k.nombre from candidatura a join candidato k on k.id=a.candidato_id join prep_cupo c on c.req=a.requisicion_id join requisicion r on r.id=c.req
 where a.id=$1 and a.etapa<>'rechazado' and not(r.estado=any($2)) and c.candidatura is null and not exists(select 1 from prep_cupo where candidatura=a.id) order by c.numero`,[req.params.id,cerrados])).rows;
 modal(req,res,'prep_confirmar',{title:'Confirmar candidato',opciones,id:req.params.id});
}));
r.get(raiz+'/:id(\\d+)',w(async(req,res)=>{
 const c=(await q(tarjetas+' where c.id=$1',[req.params.id])).rows[0];
 if(!c)throw E(404,'Cupo no encontrado');
 const lineas=(await q('select * from prep_linea where cupo=$1 order by retirada,id',[c.id])).rows;
 const notas=(await q('select n.*,u.nombre autor_nombre,l.nombre recurso from prep_nota n left join usuario u on u.id=n.autor left join prep_linea l on l.id=n.linea where n.req=$1 and (n.linea is null or l.cupo=$2) order by n.id desc',[c.req,c.id])).rows;
 const destinos=(c.sin_ingreso||cerrados.includes(c.estado))&&req.user.prep.includes('equipos')?(await q(tarjetas+' where not c.sin_ingreso and not(r.estado=any($1)) order by r.codigo,c.numero',[cerrados])).rows:[];
 if(req.query.accion){
   const accion=req.query.accion;
   const opciones={datos:['gh','Editar fecha y sede'],agregar:['lineas','Agregar recurso'],comentar:['comentar','Comentar'],retirar:['lineas','Retirar recurso'],compra:['compras','Registrar compra'],equipo:['equipos','Actualizar recurso'],reasignar:['equipos','Reasignar equipo']};
   if(!Object.hasOwn(opciones,accion))throw E(404,'Acción desconocida');
   exigir(req.user,opciones[accion][0]);
   const l=lineas.find(x=>x.id===Number(req.query.linea)&&!x.retirada);
   if((req.query.linea || ['retirar','compra','equipo','reasignar'].includes(accion))&&!l)throw E(404,'Recurso no disponible');
   return modal(req,res,'prep_form',{title:opciones[accion][1],accion,c,l,estados,destinos});
 }
 res.render('prep_detalle',{title:c.codigo+' · Cupo '+c.numero,nav:'preparacion',c,lineas,notas,destinos,estados,cancelada:c.sin_ingreso||cerrados.includes(c.estado)});
}));
r.post(raiz+'/:id(\\d+)/:accion',w(async(req,res)=>{
 const b=req.body,accion=req.params.accion,u=req.user;
 const permiso={confirmar:'gh',datos:'gh',agregar:'lineas',retirar:'lineas',comentar:'comentar',compra:'compras',equipo:'equipos',reasignar:'equipos'}[accion];
 exigir(u,permiso);
 try {await tx(async db=>{
 const c=(await db.query('select c.*,r.estado,r.codigo,r.empresa_id from prep_cupo c join requisicion r on r.id=c.req where c.id=$1 for update of r,c',[req.params.id])).rows[0];
 if(!c)throw E(404,'Cupo no encontrado');
 const cancelada=c.sin_ingreso||cerrados.includes(c.estado);
 if(cancelada && !['comentar','reasignar'].includes(accion))throw E(409,'La requisición está cancelada');
 let l;
 if(b.linea || ['retirar','compra','equipo','reasignar'].includes(accion)){
   l=(await db.query('select * from prep_linea where id=$1 and cupo=$2 for update',[b.linea,c.id])).rows[0];
   if(!l||l.retirada)throw E(409,'El recurso ya no está disponible');
   if(accion!=='comentar'&&l.version!==Number(b.version))throw E(409,'El recurso cambió. Actualiza la ficha.');
 }
 const avisos=require('../services/avisos');
 const registrar=msg=>nota(db,c.req,l?.id||null,u.id,msg);
 switch(accion){
 case 'confirmar': {
   if(!P.esGH(u))throw E(403,'Solo GH confirma candidatos');
   const a=(await db.query("select a.id,k.nombre from candidatura a join candidato k on k.id=a.candidato_id where a.id=$1 and requisicion_id=$2 and etapa<>'rechazado' for update of a",[b.candidatura,c.req])).rows[0];
   if(!a||c.candidatura)throw E(409,'Revisa el candidato y la disponibilidad del cupo');
   await db.query('update prep_cupo set candidatura=$2 where id=$1',[c.id,a.id]);
   await registrar('Cupo '+c.numero+' confirmado para '+a.nombre);break;
 }
 case 'datos':
   await db.query('update prep_cupo set fecha=$2,sede=$3 where id=$1',[c.id,b.fecha||null,texto(b.sede)]);
   if((b.fecha||null)!==c.fecha)await avisos.recursos(db,c.id,'fecha');
   await registrar('Actualizó fecha y sede del cupo '+c.numero);break;
 case 'agregar': {
   if(!['Equipo','Correo','Acceso'].includes(b.tipo))throw E(400,'Tipo inválido');
   const nueva=(await db.query('insert into prep_linea(cupo,tipo,nombre) values($1,$2,$3) returning id',[c.id,b.tipo,texto(b.nombre,true)])).rows[0];
   await avisos.interno(db,c.req,'preparar',raiz+'/'+c.id,['tecnologia']);
   await nota(db,c.req,nueva.id,u.id,'Recurso agregado');break;
 }
 case 'comentar':await registrar(texto(b.texto,true));break;
 case 'retirar':
   await db.query('update prep_linea set retirada=true,version=version+1 where id=$1',[l.id]);
   await registrar('Retirado · '+texto(b.motivo,true));break;
 case 'compra':
   if(l.tipo!=='Equipo')throw E(400,'Elige un equipo');
   await db.query("update prep_linea set erp=$2,comprado=$3,estado=case when estado in ('Pendiente','En stock') then 'En compra' else estado end,version=version+1 where id=$1",[l.id,texto(b.erp,true),b.comprado==='on']);
   if(b.comprado==='on'&&!l.comprado)await avisos.interno(db,c.req,'comprado',raiz+'/'+c.id,['tecnologia']);
   await registrar((b.comprado==='on'?'Compra confirmada':'Compra en trámite')+' · ERP '+b.erp);break;
 case 'equipo': {
   const esEquipo=l.tipo==='Equipo';
   const estado=esEquipo?b.estado:(b.habilitado==='on'?'Habilitado':'Pendiente');
   if(esEquipo&&!estados.includes(estado))throw E(400,'Estado inválido');
   const serial=esEquipo?texto(b.serial):null,correo=l.tipo==='Correo'?texto(b.correo):null;
   if(estado==='Asignado'&&(!serial||!c.candidatura))throw E(400,'Confirma el candidato y registra el serial para asignar');
   if(l.tipo==='Correo'&&((estado==='Habilitado'&&!correo)||(correo&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo))))throw E(400,'Indica un correo válido');
   await db.query('update prep_linea set estado=$2,serial=$3,correo=$4,version=version+1 where id=$1',[l.id,estado,serial,correo]);
   if(estado==='En compra'&&l.estado!==estado&&!l.comprado)await avisos.interno(db,c.req,'comprar',raiz+'/'+c.id,['compras']);
   await registrar(estado+(serial?' · '+serial:'')+(correo?' · '+correo:''));break;
 }
 case 'reasignar': {
   if(!cancelada||l.tipo!=='Equipo')throw E(409,'Solo equipos de una requisición cancelada');
   const d=(await db.query('select c.id,c.req,c.numero,c.sin_ingreso,r.codigo,r.empresa_id,r.estado from prep_cupo c join requisicion r on r.id=c.req where c.id=$1 for update of c,r',[b.destino])).rows[0];
   if(!d||d.sin_ingreso||cerrados.includes(d.estado))throw E(409,'Destino no disponible');
   const cruce=d.empresa_id!==c.empresa_id;
   if(cruce&&b.cruce!=='on')throw E(400,'Confirma el cruce contable entre empresas');
   const motivo=texto(b.motivo,true);
   await db.query('update prep_linea set retirada=true,version=version+1 where id=$1',[l.id]);
   const nuevo=(await db.query("insert into prep_linea(cupo,tipo,nombre,estado,erp,serial,comprado) values($1,'Equipo',$2,$3,$4,$5,$6) returning id",[d.id,l.nombre,l.estado==='Asignado'?'Listo para asignar':l.estado,l.erp,l.serial,l.comprado])).rows[0];
   const mov='Reasignación '+c.codigo+' / '+c.numero+' → '+d.codigo+' / '+d.numero+(cruce?' · cruce contable':'')+' · '+motivo;
   await registrar(mov); await nota(db,d.req,nuevo.id,u.id,mov);break;
 }
 }
 });}catch(e){if(e.code==='23505')throw E(409,'El candidato o serial ya está vinculado a otro cupo');throw e;}
 flash(req,'ok','Cambio registrado');res.redirect(raiz+'/'+req.params.id);
}));
module.exports=r;
