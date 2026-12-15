const r=require('express').Router();
const {q,tx}=require('../db');
const {E,w,modal,flash}=require('../util');
const {esGH}=require('../services/perm');
const avisos=require('../services/avisos');
const ruta='/config/notificaciones';
const invitacion='/candidaturas/:id(\\d+)/invitar';
r.use([ruta,invitacion],(req,res,next)=>esGH(req.user)?next():next(E(403,'Solo Gestión Humana')));
r.get(ruta,w(async(req,res)=>{
  const empresas=(await q('select id,coalesce(razon_social,nombre) nombre from empresa where activa order by 2')).rows;
  const empresa=Number(req.query.empresa||empresas[0]?.id);
  if(!empresas.some(x=>x.id===empresa))throw E(400,'Selecciona una empresa activa');
  const registro=(await q(`select id,tipo,intentos,ultimo_error,creado_en,enviado_en,cancelado_en,payload->>'codigo' codigo
    from evento_outbox where tipo like 'aviso.%' and payload->>'empresa'=$1 order by id desc limit 50`,[String(empresa)])).rows;
  res.render('avisos',{title:'Notificaciones',nav:'config',sub:'avisos',empresas,empresa,registro,
    eventos:avisos.eventos,reglas:await avisos.config({query:q},empresa),conectado:!!(process.env.N8N_WEBHOOK_AVISOS_URL && process.env.N8N_API_KEY)});
}));
function correos(s){
  const lista=String(s||'').toLowerCase().split(/[,;\s]+/).filter(Boolean);
  if(!lista.every(avisos.valido))throw E(400,'Revisa las direcciones de correo');
  return [...new Set(lista)];
}
r.post(ruta,w(async(req,res)=>{
  const b=req.body,empresa=Number(b.empresa);
  const activos=Object.keys(avisos.eventos).filter(k=>[].concat(b.activo||[]).includes(k));
  const gh=correos(b.gh),tecnologia=correos(b.tecnologia),compras=correos(b.compras);
  const requiere=tipos=>tipos.some(t=>activos.includes(t));
  if(requiere(['aprobado','evaluacion'])&&!gh.length)throw E(400,'Indica el correo de Gestión Humana');
  if(requiere(['preparar','comprado','fecha','ingreso','cancelado'])&&!tecnologia.length)throw E(400,'Indica el correo de Tecnología');
  if(requiere(['comprar','fecha','ingreso','cancelado'])&&!compras.length)throw E(400,'Indica el correo de Compras');
  const plantilla=String(b.plantilla||'').trim();
  if(!plantilla||plantilla.length>2500||/[{}]/.test(plantilla.replace(/\{(nombre|cargo|empresa)\}/g,'')))throw E(400,'Revisa la plantilla y sus campos');
  await tx(async c=>{
    if(!(await c.query('select id from empresa where activa and id=$1 for update',[empresa])).rowCount)throw E(400,'Empresa inválida');
    const anterior=await avisos.config(c,empresa);
    if(anterior.version!==Number(b.version))throw E(409,'Otra persona modificó la configuración. Actualiza la página.');
    await c.query(`insert into aviso_config(empresa_id,activos,gh,tecnologia,compras,plantilla) values($1,$2,$3,$4,$5,$6)
      on conflict(empresa_id) do update set activos=$2,gh=$3,tecnologia=$4,compras=$5,plantilla=$6,version=aviso_config.version+1`,
      [empresa,activos,gh,tecnologia,compras,plantilla]);
    await c.query("insert into historial(usuario_id,entidad,entidad_id,accion,detalle) values($1,'empresa',$2,'notificaciones.guardar',$3)",[req.user.id,String(empresa),{activos,version:anterior.version+1}]);
  });
  flash(req,'ok','Notificaciones guardadas');
  res.redirect(ruta+'?empresa='+empresa);
}));
r.get(invitacion,w(async(req,res)=>{
  const a=await avisos.vista({query:q},+req.params.id);
  modal(req,res,'aviso_invitar',{title:'Invitación a entrevista',a,id:req.params.id,preview:avisos.firma(a),desde:req.query.desde||''});
}));
r.post(invitacion,w(async(req,res)=>{
  if(req.body.notificar!=='on')throw E(400,'Confirma el envío');
  const id=+req.params.id;
  const reqId=await tx(async c=>{
    const x=(await c.query('select requisicion_id from candidatura where id=$1 for update',[id])).rows[0];
    if(!x)throw E(404,'Candidatura no encontrada');
    await avisos.invitar(c,id,req.user,req.body);
    return x.requisicion_id;
  });
  flash(req,'ok','Invitación registrada para n8n');
  res.redirect('/requisiciones/'+reqId+'/seleccion');
}));
module.exports=r;
