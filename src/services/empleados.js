// Trabajadores y su relación laboral (ingreso a una plaza). Base de la 0.8: la importación del Listado usará estas mismas reglas.
const { q, tx } = require('../db'), P = require('./perm'), RS = require('./requisiciones'), PT = require('./plantilla'), ES = require('./estructura'), FI = require('./ficha'), { E } = require('../util');
const expediente = require('./expediente');

// Cédula: solo los dígitos («V-12.345.678» → «12345678»), igual que cedula_norm() en la base (migración 013)
const cedulaNorm = t => String(t == null ? '' : t).replace(/\D/g, '') || null;
const fechaOk = s => /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) && !isNaN(Date.parse(s));
const ghOnly = u => { if (!P.esGH(u)) throw E(403, 'Solo Gestión Humana gestiona los ingresos'); };
const hist = (c, u, id, accion, detalle) => c.query('insert into historial(usuario_id,entidad,entidad_id,accion,detalle) values($1,$2,$3,$4,$5)',
  [u && u.id, 'relacion_laboral', String(id), accion, detalle || {}]);
const CERRADOS = ['egresado', 'movido', 'no_ingreso', 'corregida', 'egreso_anulado'];

// Al llegar el candidato a «Ingreso»: la persona queda «por ingresar» en la plaza de la requisición (dentro de la transacción de avanzar)
async function porIngresarC(c, u, ca, cd, r) {
  const ced = cedulaNorm(cd.cedula);
  if (!ced) throw E(400, 'Registra la cédula del candidato antes de pasarlo a Ingreso');
  if (r.plaza_id) {
    const z = (await c.query('select codigo, por_regularizar, congelada from plaza where id=$1 for update', [r.plaza_id])).rows[0];
    if (z && z.por_regularizar) throw E(400, `La plaza ${z.codigo} está «por regularizar»: Gestión Humana debe regularizarla antes del ingreso`);
    if (z && z.congelada) throw E(400, `La plaza ${z.codigo} está congelada: Gestión Humana debe descongelarla antes del ingreso`);
    const otro = (await c.query(`select t.nombres from relacion_laboral rl join trabajador t on t.id=rl.trabajador_id where rl.plaza_id=$1 and rl.estado='por_ingresar'`, [r.plaza_id])).rows[0];
    if (otro) throw E(400, `La plaza ${z.codigo} ya tiene a ${otro.nombres} por ingresar`);
  }
  let t = (await c.query('select id from trabajador where cedula=$1 for update', [ced])).rows[0];
  if (!t) t = (await c.query('insert into trabajador(cedula,nombres,email,telefono) values($1,$2,$3,$4) returning id', [ced, cd.nombre, cd.email, cd.telefono])).rows[0];
  const actual = (await c.query("select id,plaza_id,unidad_id,empresa_id from relacion_laboral where trabajador_id=$1 and estado='activo' for update",[t.id])).rows[0];
  const formativa = r.modalidad && r.modalidad !== 'nomina' ? r.modalidad : null;
  if ((await c.query("select 1 from relacion_laboral where trabajador_id=$1 and estado='por_ingresar'",[t.id])).rowCount) throw E(409,'Ya hay una incorporación o traslado pendiente para esta persona');
  if (actual && (formativa || !r.plaza_id || actual.plaza_id === r.plaza_id)) throw E(400,'La persona ya está activa. Revisa su asignación antes de solicitar un movimiento.');
  if(actual && (actual.empresa_id!==r.empresa_id || !actual.unidad_id || !r.unidad_id ||
      (actual.unidad_id!==r.unidad_id && !(await c.query('select 1 where unidad_aprobadora($1)=unidad_aprobadora($2)',[actual.unidad_id,r.unidad_id])).rowCount)))
    throw E(409,'El traslado entre empresas o direcciones requiere revisión de GH. La candidatura sigue en su etapa.');
  const id = (await c.query(`insert into relacion_laboral(trabajador_id,empresa_id,unidad_id,cargo,requisicion_id,plaza_id,perfil_version_id,candidatura_id,origen,formativa,traslado_origen)
    values($1,$2,$3,$4,$5,$6,$7,$8,'seleccion',$9,$10) returning id`, [t.id, r.empresa_id, r.unidad_id, r.cargo, r.id, r.plaza_id || null, r.perfil_version_id, ca.id,formativa,actual?.id || null])).rows[0].id;
  await hist(c, u, id, 'por_ingresar', { requisicion: r.codigo, candidatura_id: ca.id });
  return id;
}

// Relación de una candidatura (para la ficha del candidato)
const deCandidatura = id => q(`select rl.*, (select fecha from prep_cupo where candidatura=rl.candidatura_id) fecha_tentativa, z.codigo plaza_codigo, uc.nombre confirmado_por_nombre from relacion_laboral rl left join plaza z on z.id=rl.plaza_id
  left join usuario uc on uc.id=rl.confirmado_por where rl.candidatura_id=$1 order by rl.id desc limit 1`, [id]).then(r => r.rows[0] || null);

async function cerrarRequisicion(c,u,reqId) {
  if (!reqId) return;
  const r=(await c.query('select * from requisicion where id=$1 for update',[reqId])).rows[0];
  if (r.estado!=='seleccion') return;
  const {n}=(await c.query('select count(distinct candidatura_id)::int n from relacion_laboral where requisicion_id=$1 and confirmado_en is not null',[reqId])).rows[0];
  if(n>=r.plazas) await RS.cambiar(c,u,r,'ingreso','ingresos_confirmados',{confirmados:n});
}

// El ingreso externo y el traslado interno tienen confirmaciones independientes.
// 0.9.3: con la ficha completa (datos del Listado y campos personalizados obligatorios); sin ella no se confirma.
async function confirmarIngreso(u, relId, b) {
  ghOnly(u);
  b = typeof b === 'object' && b ? b : { fecha: b };
  const fecha = String(b.fecha || '');
  if (!fechaOk(fecha)) throw E(400, 'Indica la fecha real de ingreso');
  const datos = await FI.leerDatos(b, { exigir: true, fechaIngreso: fecha }), defs = await FI.campos('empleado');
  return tx(async c => {
    const hoy = (await c.query('select current_date::text d')).rows[0].d;
    if (fecha > hoy) throw E(400, 'La fecha de ingreso no puede ser futura: confirma el ingreso cuando la persona ya empezó');
    const rl = (await c.query('select * from relacion_laboral where id=$1 for update', [relId])).rows[0]; if (!rl) throw E(404, 'Ingreso no encontrado');
    if (rl.estado !== 'por_ingresar') throw E(400, 'Este ingreso ya fue confirmado o cerrado');
    await expediente.persona(u, rl.trabajador_id, c, true);
    const faltan = await expediente.faltanObligatoriosC(c, rl.trabajador_id);
    if (faltan.length) throw E(400, 'Faltan documentos obligatorios en el expediente: ' + faltan.map(x => x.nombre).join(', '));
    let z = null;
    if (rl.plaza_id) {
      z = (await c.query('select * from plaza where id=$1 for update', [rl.plaza_id])).rows[0];
      if (z.por_regularizar) throw E(400, `La plaza ${z.codigo} está «por regularizar»: Gestión Humana debe regularizarla antes de confirmar el ingreso`);
      if (z.congelada) throw E(400, `La plaza ${z.codigo} está congelada: Gestión Humana debe descongelarla antes de confirmar el ingreso`);
      if (z.hasta && z.hasta <= fecha) throw E(400, `La plaza ${z.codigo} está cerrada a esa fecha`);
      const ocupa = (await c.query(`select t.nombres from relacion_laboral x join trabajador t on t.id=x.trabajador_id where x.plaza_id=$1 and x.estado='activo' and x.trabajador_id<>$2`, [z.id, rl.trabajador_id])).rows[0];
      if (ocupa) throw E(400, `La plaza ${z.codigo} sigue ocupada por ${ocupa.nombres}: registra primero su egreso`);
      if (!z.empresa_id) await c.query('update plaza set empresa_id=$2 where id=$1', [z.id, rl.empresa_id]);   // «Por definir» toma la empresa al ingresar la persona
    }
    if (rl.traslado_origen || (await c.query("select 1 from relacion_laboral where trabajador_id=$1 and estado='activo'",[rl.trabajador_id])).rowCount)
      throw E(409,'Esta persona ya trabaja en el grupo. GH debe confirmar su traslado.');
    await c.query(`update relacion_laboral set estado='activo', fecha_ingreso=$2, confirmado_por=$3, confirmado_en=now() where id=$1`, [relId, fecha, u.id]);
    const tr = (await c.query('select campos from trabajador where id=$1', [rl.trabajador_id])).rows[0];
    await FI.guardarC(c, rl.trabajador_id, relId, datos, FI.leerCampos(defs, b, tr.campos, true));
    await hist(c, u, relId, 'ingreso', { fecha_ingreso: fecha, plaza: z && z.codigo });
    await cerrarRequisicion(c,u,rl.requisicion_id);
    await require('./avisos').porCandidato(c,rl.candidatura_id,'ingreso');
    // Aviso para TI y GH (equipos, accesos, correo): sin datos personales sensibles
    const t = (await c.query('select nombres, apellidos, email from trabajador where id=$1', [rl.trabajador_id])).rows[0];
    await c.query('insert into evento_outbox(tipo,payload) values($1,$2)', ['ingreso.confirmado', { relacion_id: relId, requisicion_id: rl.requisicion_id,
      persona: { nombre: [t.nombres, t.apellidos].filter(Boolean).join(' '), email: t.email }, cargo: rl.cargo, plaza: z && z.codigo, fecha_ingreso: fecha, confirmado_por: u.nombre,
      url: rl.requisicion_id ? RS.urlReq(rl.requisicion_id) : null, detalle: rl.requisicion_id ? await RS.detalleEvento(c, rl.requisicion_id) : null }]);
  });
}

async function confirmarTraslado(u,id,b) {
  ghOnly(u);
  return tx(async c=>{
    const p=(await c.query('select * from relacion_laboral where id=$1 for update',[id])).rows[0];
    if (!p?.traslado_origen || p.estado!=='por_ingresar') throw E(409,'El traslado no está pendiente');
    await expediente.persona(u,p.trabajador_id,c,true);
    const a=(await c.query("select * from relacion_laboral where id=$1 and trabajador_id=$2 and estado='activo' for update",[p.traslado_origen,p.trabajador_id])).rows[0];
    const mismaDireccion=a && a.unidad_id && p.unidad_id && (a.unidad_id===p.unidad_id ||
      (await c.query('select 1 where unidad_aprobadora($1)=unidad_aprobadora($2)',[a.unidad_id,p.unidad_id])).rowCount);
    if (!a || a.empresa_id!==p.empresa_id || !mismaDireccion) throw E(409,'El origen cambió o pertenece a otra empresa o dirección. Requiere revisión de GH.');
    const z=(await c.query('select * from plaza where id=$1 for update',[p.plaza_id])).rows[0];
    const hoy=(await c.query('select current_date::text d')).rows[0].d;
    if (!fechaOk(b.fecha) || new Date(b.fecha).toISOString().slice(0,10)!==b.fecha || b.fecha>hoy || !(await c.query('select 1 where $1::date > $2::date',[b.fecha,a.fecha_ingreso])).rowCount) throw E(400,'Revisa la fecha efectiva del traslado');
    if (!z || z.modalidad!=='nomina' || (z.empresa_id && z.empresa_id!==p.empresa_id) ||
        !(await c.query('select 1 from puesto pu join perfil_version pv on pv.perfil_id=pu.perfil_id where pu.id=$1 and pu.unidad_id=$2 and pu.activo and pv.id=$3',[z.puesto_id,p.unidad_id,p.perfil_version_id])).rowCount ||
        z.id===a.plaza_id || z.congelada || z.por_regularizar || (await c.query("select 1 from plaza where id=$1 and (desde>$2::date or hasta<=$2::date)",[p.plaza_id,b.fecha])).rowCount)
      throw E(409,'La plaza de destino debe estar autorizada y disponible');
    if ((await c.query("select 1 from relacion_laboral where plaza_id=$1 and id<>$2 and (estado in ('activo','por_ingresar') or (estado in ('movido','egresado') and fecha_egreso >= $3))",[z.id,id,b.fecha])).rowCount) throw E(409,'La plaza está ocupada o reservada en ese período');
    if(!z.empresa_id) await c.query('update plaza set empresa_id=$2 where id=$1',[z.id,p.empresa_id]);
    await c.query("update relacion_laboral set estado='movido', fecha_egreso=$2::date-1,cerrado_por=$3,motivo_cierre='Traslado por selección interna' where id=$1",[a.id,b.fecha,u.id]);
    await c.query("update relacion_laboral set estado='activo',fecha_ingreso=$2,origen='traslado',reubicada_desde=$3,tipo_reubicacion='traslado',tipo_empleado=$4,ubicacion=$5,fecha_fin_contrato=$6,confirmado_por=$7,confirmado_en=now() where id=$1",[id,b.fecha,a.id,a.tipo_empleado,a.ubicacion,a.fecha_fin_contrato,u.id]);
    await hist(c,u,a.id,'movido',{destino:id,fecha:b.fecha});
    await cerrarRequisicion(c,u,p.requisicion_id);
    await require('./avisos').porCandidato(c,p.candidatura_id,'ingreso');
    await hist(c,u,id,'traslado',{origen:a.id,fecha:b.fecha});
  });
}

// La persona no se presentó: la plaza queda libre (la requisición no se reabre; GH pide otra si hace falta)
async function noIngreso(u, relId, motivo, clasificacion) {
  ghOnly(u);
  motivo = String(motivo || '').trim(); if (!motivo) throw E(400, 'Indica el motivo');
  return tx(async c => {
    const rl = (await c.query('select * from relacion_laboral where id=$1 for update', [relId])).rows[0]; if (!rl) throw E(404, 'Ingreso no encontrado');
    if (rl.estado !== 'por_ingresar') throw E(400, 'Solo un ingreso pendiente se puede marcar como «no se presentó»');
    if (rl.candidatura_id && clasificacion) {
      const ca = (await c.query('select id,candidato_id from candidatura where id=$1 for update',[rl.candidatura_id])).rows[0];
      const cierre = await require('./elegibles').cerrarC(c,u,ca,clasificacion);
      await c.query('update candidatura set cierre_clasificacion=$2 where id=$1',[ca.id,cierre]);
    }
    await c.query(`update relacion_laboral set estado='no_ingreso', cerrado_por=$2, motivo_cierre=$3 where id=$1`, [relId, u.id, motivo]);
    if(rl.requisicion_id && rl.candidatura_id){
      const r=(await c.query('select * from requisicion where id=$1 for update',[rl.requisicion_id])).rows[0];
      await require('./avisos').porCandidato(c,rl.candidatura_id,'cancelado');
      await c.query('update prep_cupo set sin_ingreso=true where candidatura=$1',[rl.candidatura_id]);
      if(r.estado==='seleccion') await c.query('select prep_crear(r) from requisicion r where id=$1',[r.id]);
    }
    await hist(c, u, relId, 'no_ingreso', { motivo });
  });
}

// ---------- Base de empleados (solo Gestión Humana) ----------
// Confirmación escribiendo el nombre de la persona (egreso y su anulación): sin acentos, mayúsculas ni espacios de más
const plano = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
function confirmaNombre(t, escrito) {
  const e = plano(escrito), validos = [t.nombres, [t.nombres, t.apellidos].filter(Boolean).join(' ')].map(plano);
  if (!e || !validos.includes(e)) throw E(400, `Para confirmar, escribe el nombre completo tal como aparece: «${[t.nombres, t.apellidos].filter(Boolean).join(' ')}»`);
}
const TIPOS_EGRESO = { renuncia: 'Renuncia (retiro voluntario)', despido_justificado: 'Despido justificado', despido_injustificado: 'Despido injustificado',
  fin_contrato: 'Fin del contrato (tiempo u obra determinada)', mutuo_acuerdo: 'Mutuo acuerdo', jubilacion: 'Jubilación', otro: 'Otro' };
const ESTADOS_REL = { por_ingresar: 'Por ingresar', activo: 'Activo', egresado: 'Egresado', movido: 'Movido a otra plaza', no_ingreso: 'No se presentó', corregida: 'Corregida (plaza equivocada)',
  egreso_anulado: 'Egreso anulado' };
// Lista con la relación más reciente de cada persona
async function listar(u, f = {}) {
  ghOnly(u);
  const w = [], p = [], add = (cond, v) => { p.push(v); w.push(cond.replace('$?', '$' + p.length)); };
  if (f.q) { const t = String(f.q).trim(); if (/^[\d.\sVvEe-]+$/.test(t) && cedulaNorm(t)) add('t.cedula = $?', cedulaNorm(t)); else add("t.nombres ilike '%' || $? || '%'", t); }
  if (f.empresa) add('x.empresa_id = $?', +f.empresa);
  if (f.estado === 'activo' || !f.estado) w.push("x.estado = 'activo'"); else if (f.estado === 'egresado') w.push("x.estado in ('egresado','no_ingreso')");
  if (f.unidad) add('x.unidad_id = any($?)', f.unidades || [+f.unidad]);
  const defs = await FI.campos('empleado');
  const filas = (await q(`select t.id, t.nombres, exists(select 1 from foto_empleado ft where ft.trabajador_id=t.id) tiene_foto, t.fecha_nacimiento, t.sexo, t.nivel_academico, t.titulo, t.hijos, t.campos, x.ubicacion, x.tipo_empleado, x.cargo, x.estado, x.fecha_ingreso, x.fecha_egreso, x.origen, z.codigo plaza, z.por_regularizar, un.nombre unidad, un.codigo unidad_codigo,
      coalesce(e.siglas, e.razon_social) empresa
    from trabajador t join lateral (select * from relacion_laboral r where r.trabajador_id=t.id order by (r.estado='activo') desc, r.id desc limit 1) x on true
    left join plaza z on z.id=x.plaza_id left join unidad un on un.id=x.unidad_id left join empresa e on e.id=x.empresa_id
    ${w.length ? 'where ' + w.join(' and ') : ''} order by t.nombres limit 2000`, p)).rows;
  // «Ficha incompleta»: le faltan datos obligatorios (0.9.3). Solo se marca a quien está activo.
  filas.forEach(x => { x.incompleta = x.estado === 'activo' && FI.faltantes(x, x, defs).length > 0; });
  return filas;
}
// Ficha completa: cada consulta queda registrada (quién y cuándo), porque trae datos personales
async function ficha(u, id) {
  ghOnly(u);
  const t = (await q('select * from trabajador where id=$1', [id])).rows[0]; if (!t) throw E(404, 'Empleado no encontrado');
  await q('insert into consulta_ficha(trabajador_id, usuario_id) values($1,$2)', [id, u.id]);
  const rels = (await q(`select r.*, z.codigo plaza, z.por_regularizar, un.nombre unidad, un.codigo unidad_codigo, coalesce(e.razon_social, e.nombre) empresa, e.siglas,
      s.nombres supervisor, uc.nombre confirmado_por_nombre, ux.nombre cerrado_por_nombre, ua.nombre anulado_por_nombre, q.codigo requisicion, zd.codigo reubicada_de_plaza
    from relacion_laboral r left join plaza z on z.id=r.plaza_id left join relacion_laboral rd on rd.id=r.reubicada_desde left join plaza zd on zd.id=rd.plaza_id left join unidad un on un.id=r.unidad_id left join empresa e on e.id=r.empresa_id
    left join trabajador s on s.id=r.supervisor_id left join usuario uc on uc.id=r.confirmado_por left join usuario ux on ux.id=r.cerrado_por left join usuario ua on ua.id=r.anulado_por
    left join requisicion q on q.id=r.requisicion_id where r.trabajador_id=$1 order by r.id desc`, [id])).rows;
  const consultas = (await q(`select c.fecha, us.nombre from consulta_ficha c join usuario us on us.id=c.usuario_id where c.trabajador_id=$1 order by c.id desc limit 10`, [id])).rows;
  const aCargo = (await q(`select t.id, t.nombres, r.cargo from relacion_laboral r join trabajador t on t.id=r.trabajador_id where r.supervisor_id=$1 and r.estado='activo' order by t.nombres`, [id])).rows;
  const defs = await FI.campos('empleado'), act = rels.find(r => r.estado === 'activo');
  const foto=(await q('select u.nombre autor,f.fecha from foto_empleado f join usuario u on u.id=f.autor where f.trabajador_id=$1',[id])).rows[0];
  const tiempos=require('./antiguedad').resumen(rels,t.fecha_nacimiento,await ES.hoy());
  const docs=await expediente.datosFicha(u,id);
  return { t, foto,tiempos,documentos:docs.documentos,postulaciones:docs.postulaciones, rels, consultas, aCargo, defs, faltan: act ? FI.faltantes(t, act, defs) : [], mostrar: FI.mostrar };
}
// Egreso: la persona deja la plaza (queda libre para un reemplazo). La fecha es la real y no puede ser futura.
async function egresar(u, relId, b) {
  ghOnly(u);
  const fecha = String(b.fecha || ''), tipo = String(b.tipo || ''), motivo = String(b.motivo || '').trim();
  const congelar = b.congelar === 'on', motivoCongelar = String(b.motivo_congelar || '').trim();
  if (!fechaOk(fecha)) throw E(400, 'Indica la fecha de egreso');
  if (!TIPOS_EGRESO[tipo]) throw E(400, 'Elige el tipo de egreso');
  if (congelar && !motivoCongelar) throw E(400, 'Indica por qué se congela la plaza');
  return tx(async c => {
    const hoy = (await c.query('select current_date::text d')).rows[0].d; if (fecha > hoy) throw E(400, 'La fecha de egreso no puede ser futura: regístralo cuando ocurra');
    const rl = (await c.query('select * from relacion_laboral where id=$1 for update', [relId])).rows[0]; if (!rl) throw E(404, 'Relación laboral no encontrada');
    if (rl.estado !== 'activo') throw E(400, 'Solo se registra el egreso de una persona activa');
    if (rl.fecha_ingreso && fecha < rl.fecha_ingreso) throw E(400, 'La fecha de egreso no puede ser anterior a la de ingreso');
    confirmaNombre((await c.query('select nombres, apellidos from trabajador where id=$1', [rl.trabajador_id])).rows[0], b.confirmar_nombre);
    await c.query(`update relacion_laboral set estado='egresado', fecha_egreso=$2, tipo_egreso=$3, motivo_cierre=$4, cerrado_por=$5 where id=$1`, [relId, fecha, tipo, motivo || null, u.id]);
    await hist(c, u, relId, 'egreso', { fecha_egreso: fecha, tipo, motivo: motivo || undefined, congelar_plaza: congelar || undefined });
    // Congelar la plaza que queda vacía (opcional): con la misma regla de siempre, solo si de verdad quedó vacía
    if (congelar) { if (!rl.plaza_id) throw E(400, 'Esta persona no tenía plaza: no hay plaza que congelar'); await PT.congelarC(c, u, rl.plaza_id, true, `Al egresar (${fecha.split('-').reverse().join('/')}): ${motivoCongelar}`); }
    const d = (await c.query(`select t.nombres, t.email, z.codigo plaza, un.nombre unidad from relacion_laboral r join trabajador t on t.id=r.trabajador_id
      left join plaza z on z.id=r.plaza_id left join unidad un on un.id=r.unidad_id where r.id=$1`, [relId])).rows[0];
    // Aviso a n8n (TI retira accesos y equipos): sin el tipo ni el motivo del egreso
    await c.query('insert into evento_outbox(tipo,payload) values($1,$2)', ['egreso.registrado', { relacion_id: relId, persona: { nombre: d.nombres, email: d.email }, cargo: rl.cargo,
      plaza: d.plaza, unidad: d.unidad, fecha_egreso: fecha, registrado_por: u.nombre }]);
  });
}
// ---------- Alta manual por Gestión Humana, sin requisición (0.9.3) ----------
// Para quien trabaja y no está en el portal (no venía en el Listado, cargo especial). Con ficha completa, fecha real y soporte.
// Va a una plaza vacante autorizada del puesto; si no hay, se crea una plaza «por regularizar» (no cuenta en el HC hasta regularizarla).
async function opcionesAlta() {
  const hoy = (await q('select current_date::text d')).rows[0].d, orden = new Map((await ES.arbol()).filas.map((x, i) => [x.u.id, i]));
  const vacantes = (await q(SEL_PLAZAS + ' where (z.hasta is null or z.hasta > current_date)')).rows.filter(z => !impedimento(z, { plaza_id: null }, 'traslado', hoy))
    .sort((a, b) => (orden.get(a.unidad_id) ?? 1e9) - (orden.get(b.unidad_id) ?? 1e9) || a.perfil.localeCompare(b.perfil, 'es'))
    .map(z => ({ id: z.id, etiqueta: etiquetaPlaza(z), codigos: [z.codigo, z.perfil_codigo, z.unidad_codigo].join(' ') }));
  return { vacantes, puestos: await PT.opcionesPuestos(), empresas: (await q('select id, coalesce(razon_social,nombre) nombre from empresa where activa order by 2')).rows,
    MODALIDADES: PT.MODALIDADES, cat: await FI.catalogos(), defs: await FI.campos('empleado') };
}
async function altaManual(u, b) {
  ghOnly(u);
  const ced = cedulaNorm(b.cedula), nombres = String(b.nombres || '').replace(/\s+/g, ' ').trim(), fecha = String(b.fecha || ''), soporte = String(b.soporte || '').trim();
  if (!ced) throw E(400, 'Indica la cédula'); if (!nombres) throw E(400, 'Indica el nombre completo');
  if (!fechaOk(fecha)) throw E(400, 'Indica la fecha real de ingreso');
  if (!soporte) throw E(400, 'Indica quién autorizó el alta y con qué soporte: queda en el historial');
  const datos = await FI.leerDatos(b, { exigir: true, fechaIngreso: fecha }), defs = await FI.campos('empleado');
  return tx(async c => {
    const hoy = (await c.query('select current_date::text d')).rows[0].d; if (fecha > hoy) throw E(400, 'La fecha de ingreso no puede ser futura');
    let t = (await c.query('select * from trabajador where cedula=$1 for update', [ced])).rows[0];
    if (t && (await c.query("select 1 from relacion_laboral where trabajador_id=$1 and estado in ('activo','por_ingresar')", [t.id])).rowCount)
      throw E(400, `La cédula ya es de ${t.nombres}, que está activo o por ingresar: si cambia de plaza, usa «Reubicar» en su ficha`);
    let z, porRegularizar = false;
    if (b.modo === 'puesto') {
      const pu = (await c.query('select p.*, u.empresa_id u_empresa from puesto p join unidad u on u.id=p.unidad_id where p.id=$1 and p.activo', [+b.puesto_id])).rows[0];
      if (!pu) throw E(400, 'Elige el puesto');
      const mod = PT.MODALIDADES[b.modalidad] ? b.modalidad : 'nomina', emp = +b.empresa_id || pu.u_empresa;
      if (!emp) throw E(400, 'Elige la empresa que paga la nómina');
      const nueva = (await PT.crearPlazasC(c, u, pu.id, { n: 1, modalidad: mod, desde: fecha, congelada: false, empresa_id: emp, motivo: 'Alta manual sin plaza vacante: ' + soporte }, 'manual')).filas[0];
      await c.query('update plaza set por_regularizar=true where id=$1', [nueva.id]); porRegularizar = true;
      z = (await c.query(SEL_PLAZAS + ' where z.id=$1', [nueva.id])).rows[0];
    } else {
      if (!+b.plaza_id) throw E(400, 'Elige la plaza vacante, o «Sin plaza vacante» para crear una por regularizar');
      await c.query('select id from plaza where id=$1 for update', [+b.plaza_id]);
      z = (await c.query(SEL_PLAZAS + ' where z.id=$1', [+b.plaza_id])).rows[0]; if (!z) throw E(404, 'Plaza no encontrada');
      const imp = impedimento(z, { plaza_id: null }, 'traslado', hoy); if (imp) throw E(400, imp);
      if (z.desde > fecha) throw E(400, `La plaza ${z.codigo} no existía en esa fecha`);
      const antes = await ocupadaDesde(c, z.id, fecha); if (antes) throw E(400, `La plaza ${z.codigo} estuvo ocupada por ${antes.nombres} hasta el ${antes.f.split('-').reverse().join('/')}: revisa la fecha`);
    }
    const emp = z.empresa_id || +b.empresa_id || null; if (!emp) throw E(400, `La plaza ${z.codigo} tiene la empresa «Por definir»: elige la empresa que paga la nómina`);
    if (!z.empresa_id) await c.query('update plaza set empresa_id=$2 where id=$1', [z.id, emp]);
    const email = String(b.email || '').trim() || null, tel = String(b.telefono || '').trim() || null;
    if (t) await c.query('update trabajador set nombres=$2, email=coalesce($3,email), telefono=coalesce($4,telefono) where id=$1', [t.id, nombres, email, tel]);
    else t = (await c.query('insert into trabajador(cedula,nombres,email,telefono) values($1,$2,$3,$4) returning *', [ced, nombres, email, tel])).rows[0];
    const rel = (await c.query(`insert into relacion_laboral(trabajador_id,empresa_id,unidad_id,cargo,plaza_id,perfil_version_id,origen,estado,fecha_ingreso,confirmado_por,confirmado_en,motivo_cierre)
      values($1,$2,$3,$4,$5,$6,'manual','activo',$7,$8,now(),null) returning id`, [t.id, emp, z.unidad_id, z.perfil, z.id, z.version_activa_id, fecha, u.id])).rows[0].id;
    await FI.guardarC(c, t.id, rel, datos, FI.leerCampos(defs, b, t.campos || {}, true));
    await hist(c, u, rel, 'alta_manual', { plaza: z.codigo, fecha_ingreso: fecha, soporte, plaza_por_regularizar: porRegularizar || undefined });
    // Aviso a n8n (TI decide si hace falta equipo o acceso): sin datos personales sensibles
    await c.query('insert into evento_outbox(tipo,payload) values($1,$2)', ['empleado.alta_manual', { relacion_id: rel, persona: { nombre: nombres, email }, cargo: z.perfil,
      plaza: z.codigo, unidad: z.unidad, fecha_ingreso: fecha, registrado_por: u.nombre }]);
    return { trabajador_id: t.id, plaza: z.codigo, porRegularizar };
  });
}

// ---------- Conciliación de personas y plazas (0.9.3) ----------
// Personas activas en plazas «por regularizar» y, para cada una, las plazas vacantes autorizadas más parecidas de su misma área
// (misma dirección o gerencia general): por el nombre del cargo, la empresa y la unidad. GH decide; nada se mueve solo.
const PALABRAS_VACIAS = new Set(['de', 'del', 'la', 'las', 'los', 'el', 'y', 'e', 'en', 'para', 'con', 'a']);
const palabras = s => new Set(String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/)
  .filter(w => w.length > 1 && !PALABRAS_VACIAS.has(w)).map(w => w.replace(/(es|s)$/, '')));
const parecido = (a, b) => { const A = palabras(a), B = palabras(b); if (!A.size || !B.size) return 0; let n = 0; for (const w of A) if (B.has(w)) n++; return n / Math.max(A.size, B.size); };
async function conciliacion(u) {
  ghOnly(u);
  const hoy = (await q('select current_date::text d')).rows[0].d, g = await ES.grafo(), by = g.by;
  // Área = la unidad de primer nivel bajo la raíz (una dirección, por ejemplo) que contiene a la unidad
  const area = uid => { let x = by.get(uid), n = 0; while (x && n++ < 60) { const p = by.get(x.padre_id); if (!p || !by.get(p.padre_id)) return x.id; x = p; } return uid; };
  const linaje = uid => { const s = new Set(); let x = by.get(uid), n = 0; while (x && n++ < 60) { s.add(x.id); x = by.get(x.padre_id); } return s; };
  const personas = (await q(`select r.id rel_id, r.cargo, r.empresa_id, t.id trabajador_id, t.nombres, z.codigo plaza, z.modalidad, p.unidad_id, un.nombre unidad, pf.nombre perfil,
      coalesce(e.siglas, e.razon_social) empresa
    from relacion_laboral r join trabajador t on t.id=r.trabajador_id join plaza z on z.id=r.plaza_id join puesto p on p.id=z.puesto_id join unidad un on un.id=p.unidad_id
    join perfil pf on pf.id=p.perfil_id left join empresa e on e.id=r.empresa_id
    where r.estado='activo' and z.por_regularizar and (z.hasta is null or z.hasta > current_date) order by un.nombre, t.nombres`)).rows;
  const vacantes = (await q(SEL_PLAZAS + ' where (z.hasta is null or z.hasta > current_date)')).rows.filter(z => !impedimento(z, { plaza_id: null }, 'traslado', hoy));
  const usadas = new Set();
  for (const pe of personas) {
    const a = area(pe.unidad_id), lin = linaje(pe.unidad_id);
    pe.sugerencias = vacantes.filter(z => area(z.unidad_id) === a).map(z => {
      const nombre = Math.max(parecido(pe.cargo, z.perfil), parecido(pe.perfil, z.perfil));
      const puntos = nombre + (z.empresa_id === pe.empresa_id ? 0.3 : !z.empresa_id ? 0.15 : 0) + (lin.has(z.unidad_id) || linaje(z.unidad_id).has(pe.unidad_id) ? 0.15 : 0) + (z.modalidad === pe.modalidad ? 0.1 : -0.3);
      return { z, nombre, puntos, etiqueta: etiquetaPlaza(z), empresaDistinta: !!z.empresa_id && z.empresa_id !== pe.empresa_id };
    }).filter(x => x.nombre >= 0.3).sort((x, y) => y.puntos - x.puntos).slice(0, 3);
    pe.sugerencias.forEach(x => usadas.add(x.z.id));
  }
  const sinSugerencia = vacantes.filter(z => !usadas.has(z.id)).map(z => ({ id: z.id, puesto_id: z.puesto_id, etiqueta: etiquetaPlaza(z) }));
  return { personas, sinSugerencia, conSugerencia: personas.filter(p => p.sugerencias.length).length };
}

// ---------- Anular un egreso registrado por error (0.9.2, solo Gestión Humana) ----------
// La relación egresada queda «egreso_anulado» (no aparece en el organigrama a ninguna fecha) y se abre otra activa igual, con la
// misma fecha de ingreso. Solo si la plaza sigue libre. Si al egresar se congeló la plaza, se descongela. TI recibe «egreso.anulado».
async function anularEgreso(u, relId, b) {
  ghOnly(u);
  const motivo = String(b.motivo || '').trim(); if (!motivo) throw E(400, 'Indica el motivo de la anulación: queda en el historial');
  return tx(async c => {
    const rl = (await c.query('select * from relacion_laboral where id=$1 for update', [relId])).rows[0]; if (!rl) throw E(404, 'Relación laboral no encontrada');
    if (rl.estado !== 'egresado') throw E(400, 'Solo se anula un egreso registrado');
    const t = (await c.query('select nombres, apellidos, email from trabajador where id=$1', [rl.trabajador_id])).rows[0];
    confirmaNombre(t, b.confirmar_nombre);
    const otra = (await c.query("select 1 from relacion_laboral where trabajador_id=$1 and estado in ('activo','por_ingresar')", [rl.trabajador_id])).rowCount;
    if (otra) throw E(400, `${t.nombres} ya tiene otra relación activa o un ingreso en curso: el egreso no se puede anular`);
    let z = null;
    if (rl.plaza_id) {
      z = (await c.query('select * from plaza where id=$1 for update', [rl.plaza_id])).rows[0];
      const hoy = (await c.query('select current_date::text d')).rows[0].d;
      if (z.hasta && z.hasta <= hoy) throw E(400, `La plaza ${z.codigo} ya está cerrada: el egreso no se puede anular`);
      const ocupa = (await c.query(`select t.nombres, x.estado from relacion_laboral x join trabajador t on t.id=x.trabajador_id where x.plaza_id=$1 and x.estado in ('activo','por_ingresar')
        union all select t.nombres, x.estado from relacion_laboral x join trabajador t on t.id=x.trabajador_id where x.plaza_id=$1 and x.estado in ('egresado','movido') and x.id<>$2 and x.fecha_egreso > $3`, [z.id, rl.id, rl.fecha_egreso])).rows[0];
      if (ocupa) throw E(400, `La plaza ${z.codigo} ya la ${ocupa.estado === 'por_ingresar' ? 'tiene por ingresar' : 'ocupó después'} ${ocupa.nombres}: el egreso no se puede anular`);
      const req = (await c.query(`select r.codigo from requisicion r where r.plaza_id=$1 and ${PT.ABIERTA} limit 1`, [z.id])).rows[0];
      if (req) throw E(400, `La plaza ${z.codigo} tiene abierta la requisición ${req.codigo} (reemplazo): anúlala antes de anular el egreso`);
      if (z.congelada) await PT.congelarC(c, u, z.id, false, `Anulación del egreso de ${t.nombres}: ${motivo}`);
    }
    await c.query("update relacion_laboral set estado='egreso_anulado', anulado_por=$2, anulado_en=now(), motivo_anulacion=$3 where id=$1", [relId, u.id, motivo]);
    const nueva = (await c.query(`insert into relacion_laboral(trabajador_id,empresa_id,unidad_id,cargo,requisicion_id,plaza_id,perfil_version_id,candidatura_id,origen,estado,fecha_ingreso,
        fecha_fin_contrato,ubicacion,tipo_empleado,departamento_origen,supervisor_id,supervisor_texto,importacion_id,confirmado_por,confirmado_en,reubicada_desde,tipo_reubicacion)
      select trabajador_id,empresa_id,unidad_id,cargo,requisicion_id,plaza_id,perfil_version_id,candidatura_id,origen,'activo',fecha_ingreso,fecha_fin_contrato,ubicacion,tipo_empleado,
        departamento_origen,supervisor_id,supervisor_texto,importacion_id,confirmado_por,confirmado_en,id,'anulacion_egreso' from relacion_laboral where id=$1 returning id`, [relId])).rows[0].id;
    await hist(c, u, relId, 'anular_egreso', { motivo, fecha_egreso: rl.fecha_egreso, a_relacion: nueva });
    await hist(c, u, nueva, 'egreso_anulado', { motivo, desde_relacion: relId });
    // Aviso a n8n: TI devuelve los accesos y equipos que retiró con «egreso.registrado» (sin datos personales sensibles)
    const d = (await c.query('select un.nombre unidad from unidad un where un.id=$1', [rl.unidad_id])).rows[0] || {};
    await c.query('insert into evento_outbox(tipo,payload) values($1,$2)', ['egreso.anulado', { relacion_id: nueva, relacion_anulada_id: relId, persona: { nombre: t.nombres, email: t.email },
      cargo: rl.cargo, plaza: z && z.codigo, unidad: d.unidad, fecha_egreso_anulada: rl.fecha_egreso, anulado_por: u.nombre }]);
    return { trabajador_id: rl.trabajador_id, descongelada: !!(z && z.congelada) };
  });
}

// ---------- Reubicar en otra plaza (0.9.1, solo Gestión Humana) ----------
// Corrección: la persona quedó en la plaza equivocada (por ejemplo, en la carga inicial). La relación se cierra como «corregida»
//   y se abre otra en la plaza correcta con la MISMA fecha de ingreso: a cualquier fecha, el organigrama la muestra en la plaza correcta.
//   Si la plaza correcta la ocupa otra persona, se intercambian (las dos relaciones se corrigen).
// Traslado: cambio real en una fecha. La relación anterior se cierra como «movido» el día antes y la nueva empieza ese día.
// En los dos casos: la plaza «por regularizar» que queda vacía se cierra sola con motivo, y todo queda en el historial.
const TIPOS_REUBICACION = { correccion: 'Corrección', traslado: 'Traslado' };
const SEL_PLAZAS = `select z.id, z.codigo, z.desde, z.hasta, z.congelada, z.por_regularizar, z.modalidad, z.empresa_id, z.puesto_id, coalesce(e.siglas, e.razon_social) empresa,
    coalesce(e.razon_social, e.nombre) empresa_razon, pf.nombre perfil, pf.codigo perfil_codigo, pf.version_activa_id, p.unidad_id, un.nombre unidad, un.codigo unidad_codigo,
    oc.id ocupante_rel, oc.trabajador_id ocupante_trab, oc.nombres ocupante,
    (select t.nombres from relacion_laboral x join trabajador t on t.id=x.trabajador_id where x.plaza_id=z.id and x.estado='por_ingresar' limit 1) por_ingresar,
    (select r.codigo from requisicion r where r.plaza_id=z.id and ${PT.ABIERTA} limit 1) requisicion
  from plaza z join puesto p on p.id=z.puesto_id and p.activo join perfil pf on pf.id=p.perfil_id join unidad un on un.id=p.unidad_id left join empresa e on e.id=z.empresa_id
  left join lateral (select x.id, x.trabajador_id, t.nombres from relacion_laboral x join trabajador t on t.id=x.trabajador_id where x.plaza_id=z.id and x.estado='activo' limit 1) oc on true`;
// ¿Se puede llevar a la persona a esta plaza? null = sí; si no, el motivo. Con intercambio (corrección), la plaza puede estar ocupada.
function impedimento(z, rl, tipo, hoy) {
  if (z.id === rl.plaza_id) return 'Es la plaza que ya ocupa';
  if (z.hasta && z.hasta <= hoy) return `La plaza ${z.codigo} está cerrada`;
  if (z.desde > hoy) return `La plaza ${z.codigo} es proyectada: todavía no está vigente`;
  if (z.congelada) return `La plaza ${z.codigo} está congelada`;
  if (z.por_regularizar) return `La plaza ${z.codigo} está «por regularizar»: no está autorizada`;
  if (z.por_ingresar) return `La plaza ${z.codigo} tiene a ${z.por_ingresar} por ingresar`;
  if (z.requisicion) return `La plaza ${z.codigo} tiene abierta la requisición ${z.requisicion}`;
  if (z.ocupante_rel && tipo !== 'correccion') return `La plaza ${z.codigo} la ocupa ${z.ocupante}: un traslado solo va a una plaza vacante`;
  return null;
}
const etiquetaPlaza = z => [z.codigo, z.perfil, z.unidad + ' (' + z.unidad_codigo + ')', z.empresa || 'Empresa por definir'].join(' · ') + (z.modalidad !== 'nomina' ? ' · ' + z.modalidad : '');

async function relacionActiva(c, relId, lock) {
  const rl = (await c.query(`select r.*, t.nombres, z.codigo plaza_codigo, z.por_regularizar plaza_por_regularizar, coalesce(e.siglas, e.razon_social) empresa, un.nombre unidad,
      s.nombres supervisor_nombre from relacion_laboral r join trabajador t on t.id=r.trabajador_id left join plaza z on z.id=r.plaza_id left join empresa e on e.id=r.empresa_id
      left join unidad un on un.id=r.unidad_id left join trabajador s on s.id=r.supervisor_id where r.id=$1${lock ? ' for update of r' : ''}`, [relId])).rows[0];
  if (!rl) throw E(404, 'Relación laboral no encontrada');
  if (rl.estado !== 'activo') throw E(400, 'Solo se reubica a una persona activa');
  return rl;
}
// Formulario: la relación y las plazas posibles (vacantes; para corrección también las ocupadas, con intercambio)
async function opcionesReubicar(u, relId) {
  ghOnly(u);   // fuera de transacción: q tiene la misma firma que c.query
  const rl = await relacionActiva({ query: q }, relId), hoy = (await q('select current_date::text d')).rows[0].d;
  const orden = new Map((await ES.arbol()).filas.map((x, i) => [x.u.id, i]));
  const zs = (await q(SEL_PLAZAS + ' where (z.hasta is null or z.hasta > current_date)')).rows
    .filter(z => !impedimento(z, rl, 'correccion', hoy))
    .sort((a, b) => (orden.get(a.unidad_id) ?? 1e9) - (orden.get(b.unidad_id) ?? 1e9) || a.perfil.localeCompare(b.perfil, 'es') || a.codigo.localeCompare(b.codigo))
    .map(z => ({ id: z.id, etiqueta: etiquetaPlaza(z), ocupante: z.ocupante_rel ? z.ocupante : null, codigos: [z.codigo, z.perfil_codigo, z.unidad_codigo].join(' ') }));
  return { rl, vacantes: zs.filter(z => !z.ocupante), ocupadas: zs.filter(z => z.ocupante) };
}
// Última persona que ocupó la plaza y salió en esa fecha o después (para no superponer dos personas en la misma plaza)
const ocupadaDesde = (c, plazaId, fecha) => c.query(`select t.nombres, x.fecha_egreso::text f from relacion_laboral x join trabajador t on t.id=x.trabajador_id
  where x.plaza_id=$1 and x.estado in ('egresado','movido') and x.fecha_egreso >= $2 order by x.fecha_egreso desc limit 1`, [plazaId, fecha]).then(r => r.rows[0]);
// Validación común de «revisar» y «aplicar». Con lock, bloquea las filas que se van a tocar.
async function prepararC(c, u, relId, b, lock) {
  ghOnly(u);
  const tipo = String(b.tipo || ''), motivo = String(b.motivo || '').trim(), plazaId = +(tipo === 'traslado' ? b.plaza_traslado : b.plaza_correccion) || +b.plaza_id || 0;
  if (!TIPOS_REUBICACION[tipo]) throw E(400, 'Elige si es una corrección o un traslado');
  if (!plazaId) throw E(400, 'Elige la plaza destino');
  if (!motivo) throw E(400, 'Indica el motivo: queda en el historial');
  const hoy = (await c.query('select current_date::text d')).rows[0].d, rl = await relacionActiva(c, relId, lock);
  // Al aplicar, las dos plazas se bloquean antes de leerlas: nadie las ocupa mientras tanto
  if (lock) await c.query('select id from plaza where id = any($1) order by id for update', [[plazaId, rl.plaza_id].filter(Boolean)]);
  const z = (await c.query(SEL_PLAZAS + ' where z.id=$1', [plazaId])).rows[0]; if (!z) throw E(404, 'Plaza no encontrada');
  const imp = impedimento(z, rl, tipo, hoy); if (imp) throw E(400, imp);
  let fecha = null, otro = null, finAnterior = null;
  const ingreso = rl.fecha_ingreso || null;
  if (tipo === 'traslado') {
    fecha = String(b.fecha || '');
    if (!fechaOk(fecha)) throw E(400, 'Indica la fecha del traslado');
    if (fecha > hoy) throw E(400, 'La fecha del traslado no puede ser futura: regístralo cuando ocurra');
    if (ingreso && fecha <= ingreso) throw E(400, 'La fecha del traslado debe ser posterior a la fecha de ingreso. Si la persona siempre estuvo en esa plaza, es una corrección');
    if (z.desde > fecha) throw E(400, `La plaza ${z.codigo} no existía en esa fecha (vigente desde ${z.desde.split('-').reverse().join('/')})`);
    const antes = await ocupadaDesde(c, z.id, fecha);
    finAnterior = (await c.query('select ($1::date - 1)::text d', [fecha])).rows[0].d;
    if (antes) throw E(400, `La plaza ${z.codigo} estuvo ocupada por ${antes.nombres} hasta el ${antes.f.split('-').reverse().join('/')}: el traslado debe ser posterior`);
  } else if (z.ocupante_rel) {
    // Intercambio: la otra persona pasa a la plaza actual de esta (también es una corrección)
    if (!rl.plaza_id) throw E(400, 'Esta persona no tiene plaza: no hay con qué intercambiar');
    otro = await relacionActiva(c, z.ocupante_rel, lock);
    if (otro.trabajador_id === rl.trabajador_id) throw E(400, 'Es la misma persona');
    if ((await c.query("select 1 from relacion_laboral where plaza_id=$1 and estado='por_ingresar'", [rl.plaza_id])).rowCount) throw E(400, `La plaza ${rl.plaza_codigo} tiene a alguien por ingresar: no se puede intercambiar`);
  }
  // Plaza actual: ¿queda vacía y es «por regularizar»? Entonces se cierra sola.
  const quedaVacia = !otro && !!rl.plaza_id && !(await c.query("select 1 from relacion_laboral where plaza_id=$1 and estado in ('activo','por_ingresar') and id<>$2", [rl.plaza_id, rl.id])).rowCount;
  const cierra = quedaVacia && rl.plaza_por_regularizar ? rl.plaza_codigo : null;
  // Supervisor sugerido: quien ocupa el puesto al que reporta el puesto destino (si es una sola persona)
  const { byP } = await PT.__cargar(), pd = byP.get(z.puesto_id), sup = pd && byP.get(pd.reporta_id);
  const supZ = sup ? sup.plazas.map(x => x.id) : [];
  const sugeridos = supZ.length ? (await c.query("select distinct t.id, t.nombres from relacion_laboral x join trabajador t on t.id=x.trabajador_id where x.plaza_id = any($1) and x.estado='activo'", [supZ])).rows : [];
  const sugerido = sugeridos.length === 1 && sugeridos[0].id !== rl.trabajador_id ? sugeridos[0] : null;
  const avisos = [];
  // 0.9.3: si la empresa de la plaza no es la de la persona, GH elige aquí mismo si la plaza toma la empresa de la persona
  const empresaDistinta = !otro && !!z.empresa_id && z.empresa_id !== rl.empresa_id;
  if (empresaDistinta && b.empresa_persona !== 'on') avisos.push({ alerta: true, txt: `Cambia de empresa: de ${rl.empresa || '—'} a ${z.empresa}. Si la empresa correcta es la de la persona, marca «La plaza toma la empresa de la persona».` });
  if (!z.empresa_id) avisos.push({ txt: `La plaza ${z.codigo} tiene la empresa «Por definir»: tomará la de la persona (${rl.empresa || '—'}).` });
  if (otro && otro.empresa_id !== rl.empresa_id) avisos.push({ alerta: true, txt: `${otro.nombres} y ${rl.nombres} son de empresas distintas: cada uno toma la empresa de su plaza nueva.` });
  if (tipo === 'correccion' && !otro && ingreso) {
    const antes = await ocupadaDesde(c, z.id, ingreso);
    if (antes) avisos.push({ alerta: true, txt: `La plaza ${z.codigo} la ocupó ${antes.nombres} hasta el ${antes.f.split('-').reverse().join('/')}, después del ingreso de ${rl.nombres}: revisa que sea la plaza correcta.` });
  }
  return { tipo, motivo, fecha, finAnterior, ingreso, rl, z, otro, cierra, sugerido, avisos, empresaDistinta, empresaPersona: empresaDistinta && b.empresa_persona === 'on' };
}
// Vista previa (no guarda nada)
const revisarReubicacion = (u, relId, b) => tx(c => prepararC(c, u, relId, b, false));
// Aplicar: todo en una transacción
async function reubicar(u, relId, b) {
  return tx(async c => {
    const p = await prepararC(c, u, relId, b, true), { tipo, motivo, rl, z, otro } = p;
    // Supervisor de la relación nueva: mantener el actual (por defecto), el sugerido o ninguno
    let supId = rl.supervisor_id, supTxt = rl.supervisor_texto;
    if (b.supervisor === 'ninguno') { supId = null; supTxt = null; }
    else if (b.supervisor && b.supervisor !== 'mantener') { if (!p.sugerido || +b.supervisor !== p.sugerido.id) throw E(400, 'El supervisor elegido ya no corresponde: revisa de nuevo'); supId = p.sugerido.id; supTxt = null; }
    const etiqueta = TIPOS_REUBICACION[tipo];
    // 1) Cerrar la(s) relación(es) actual(es)
    const cerrar = async (r, destino) => {
      if (tipo === 'traslado') {
        await c.query(`update relacion_laboral set estado='movido', fecha_egreso=$2, cerrado_por=$3, motivo_cierre=$4 where id=$1`, [r.id, p.finAnterior, u.id, `Traslado a la plaza ${destino.codigo}: ${motivo}`]);
      } else await c.query(`update relacion_laboral set estado='corregida', cerrado_por=$2, motivo_cierre=$3 where id=$1`, [r.id, u.id, `Corrección: estaba en la plaza ${r.plaza_codigo || '—'} y corresponde a ${destino.codigo}. ${motivo}`]);
    };
    // 2) Abrir la nueva en la plaza destino (copia los datos de la relación anterior)
    const abrir = async (r, destino, sup) => {
      const pu = (await c.query('select p.unidad_id, pf.nombre, pf.version_activa_id, z.empresa_id from plaza z join puesto p on p.id=z.puesto_id join perfil pf on pf.id=p.perfil_id where z.id=$1', [destino.id])).rows[0];
      const emp = pu.empresa_id || r.empresa_id;
      if (!pu.empresa_id) await c.query('update plaza set empresa_id=$2 where id=$1', [destino.id, emp]);   // «Por definir» toma la empresa de la persona
      const corr = tipo === 'correccion';
      return (await c.query(`insert into relacion_laboral(trabajador_id,empresa_id,unidad_id,cargo,requisicion_id,plaza_id,perfil_version_id,candidatura_id,origen,estado,fecha_ingreso,
          fecha_fin_contrato,ubicacion,tipo_empleado,departamento_origen,supervisor_id,supervisor_texto,importacion_id,confirmado_por,confirmado_en,reubicada_desde,tipo_reubicacion)
        values($1,$2,$3,$4,$5,$6,$7,$8,$9,'activo',$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21) returning id`,
        [r.trabajador_id, emp, pu.unidad_id, pu.nombre, corr ? r.requisicion_id : null, destino.id, pu.version_activa_id, corr ? r.candidatura_id : null, corr ? r.origen : 'traslado',
          corr ? r.fecha_ingreso : p.fecha, r.fecha_fin_contrato, r.ubicacion, r.tipo_empleado, r.departamento_origen, sup.id, sup.txt, corr ? r.importacion_id : null,
          corr ? r.confirmado_por : u.id, corr ? r.confirmado_en : new Date(), r.id, tipo])).rows[0].id;
    };
    if (p.empresaPersona) await PT.cambiarEmpresaC(c, u, z.id, rl.empresa_id, `Reubicación de ${rl.nombres}: la plaza toma la empresa de la persona. ${motivo}`, 'reubicar');
    const anterior = { id: rl.plaza_id, codigo: rl.plaza_codigo };
    await cerrar(rl, z); if (otro) await cerrar(otro, anterior);
    const nueva = await abrir(rl, z, { id: supId, txt: supTxt });
    const nuevaOtro = otro ? await abrir(otro, anterior, { id: otro.supervisor_id, txt: otro.supervisor_texto }) : null;
    const det = { tipo, motivo, de_plaza: rl.plaza_codigo, a_plaza: z.codigo, fecha: p.fecha || undefined, intercambio_con: otro ? otro.nombres : undefined };
    await hist(c, u, rl.id, 'reubicar', { ...det, a_relacion: nueva });
    await hist(c, u, nueva, 'reubicado', { ...det, desde_relacion: rl.id });
    if (otro) { const d2 = { tipo, motivo, de_plaza: z.codigo, a_plaza: rl.plaza_codigo, intercambio_con: rl.nombres };
      await hist(c, u, otro.id, 'reubicar', { ...d2, a_relacion: nuevaOtro }); await hist(c, u, nuevaOtro, 'reubicado', { ...d2, desde_relacion: otro.id }); }
    // 3) La plaza «por regularizar» que quedó vacía se cierra sola
    if (p.cierra) {
      const m = `Cerrada al reubicar a ${rl.nombres} (${etiqueta.toLowerCase()} a la plaza ${z.codigo}): plaza por regularizar sin ocupante`;
      await c.query('update plaza set hasta=greatest(current_date, desde), cerrado_por=$2, motivo_cierre=$3 where id=$1', [rl.plaza_id, u.id, m]);
      await c.query('insert into historial(usuario_id,entidad,entidad_id,accion,detalle) values($1,$2,$3,$4,$5)', [u.id, 'plaza', String(rl.plaza_id), 'cerrar', { codigo: rl.plaza_codigo, motivo: m, automatico: true }]);
    }
    return { trabajador_id: rl.trabajador_id, nueva, cerrada: p.cierra, intercambio: otro ? otro.nombres : null };
  });
}
module.exports = { cedulaNorm, confirmarTraslado, porIngresarC, deCandidatura, confirmarIngreso, noIngreso, CERRADOS, listar, ficha, egresar, TIPOS_EGRESO, ESTADOS_REL,
  TIPOS_REUBICACION, opcionesReubicar, revisarReubicacion, reubicar, anularEgreso, opcionesAlta, altaManual, conciliacion, parecido };
