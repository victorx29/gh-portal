const fs = require('fs'), path = require('path'), crypto = require('crypto');
const { q, tx } = require('../db'), P = require('./perm'), cfg = require('../config'), { E } = require('../util');
const { EXTENSIONES, validarArchivo } = require('./expediente_archivos');

const RECORDATORIOS = [90, 60, 30, 15, 7, 1], MAX_FISICO_MB = 25;
const ROLES_AVISO = { gh: 'Gestión Humana', superadmin: 'Superadmin' };
const ESTADOS = { vigente: 'Vigente', vencido: 'Vencido', reemplazado: 'Reemplazado', renovado: 'Renovado', retirado: 'Retirado' };
const baseArchivos = () => path.resolve(cfg.uploads, 'expedientes');
const ghOnly = u => { if (!P.esGH(u)) throw E(403, 'Solo Gestión Humana gestiona el expediente'); };
const fechaValida = x => /^\d{4}-\d{2}-\d{2}$/.test(x) && x.slice(0, 4) !== '0000' && Number.isFinite(Date.parse(x))
  && new Date(x).toISOString().slice(0, 10) === x;
const portal = () => String(process.env.PORTAL_URL || '').replace(/\/+$/, '');
const rutaFicha = id => portal() ? portal() + '/empleados/' + id + '/expediente' : null;
const hist = (c, u, trabajadorId, accion, detalle) => c.query('insert into historial(usuario_id,entidad,entidad_id,accion,detalle) values($1,$2,$3,$4,$5)', [u.id, 'expediente', String(trabajadorId), accion, detalle || {}]);
const archivoSeguro = ruta => /^[a-f0-9-]{36}$/.test(ruta || '') ? path.join(baseArchivos(), ruta) : null;
function recordatoriosDe(valor) {
  const dias = [...new Set([].concat(valor || []).map(x => +x).filter(x => RECORDATORIOS.includes(x)))].sort((a, b) => b - a);
  return dias;
}
async function configuracion(c = { query: q }) {
  return (await c.query('select *, roles_aviso::text[] roles from expediente_config where id=true')).rows[0];
}
async function categorias(activos = false, c = { query: q }) {
  return (await c.query(`select * from expediente_categoria ${activos ? 'where activo' : ''} order by nombre`)).rows;
}
async function categoriaC(c, id, activa = true) {
  const x = (await c.query(`select * from expediente_categoria where id=$1 ${activa ? 'and activo' : ''} for share`, [+id])).rows[0];
  if (!x) throw E(400, activa ? 'La categoría no existe o está inactiva' : 'La categoría no existe');
  return x;
}
function leerCampos(b, categoria) {
  const fecha = String(b.fecha_documento || '').trim() || null, vence = String(b.fecha_vencimiento || '').trim() || null;
  if (!fecha || !fechaValida(fecha)) throw E(400, 'Indica una fecha de documento válida');
  if (vence && !fechaValida(vence)) throw E(400, 'Fecha de vencimiento no válida');
  if (fecha && vence && vence < fecha) throw E(400, 'El vencimiento no puede ser anterior a la fecha del documento');
  const dias = recordatoriosDe(b.recordatorios_dias);
  if (dias.length && !vence) throw E(400, 'Indica el vencimiento antes de elegir recordatorios');
  if (categoria.controla_vencimiento && !vence) throw E(400, `«${categoria.nombre}» requiere fecha de vencimiento`);
  if (String(b.observacion || '').length > 2000) throw E(400, 'La observación admite hasta 2000 caracteres');
  return { fecha, vence, dias, observacion: String(b.observacion || '').trim() || null };
}
async function crearC(c, u, trabajadorId, categoria, a, datos, reemplazaId, tipo) {
  const nuevo = (await c.query(`insert into expediente_documento(trabajador_id,categoria_id,nombre_original,ruta,mime,tamano,fecha_documento,fecha_vencimiento,recordatorios_dias,observacion,reemplaza_id,subido_por)
    values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) returning *`, [trabajadorId, categoria.id, a.nombre, a.ruta, a.mime, a.size, datos.fecha, datos.vence, datos.dias, datos.observacion, reemplazaId, u.id])).rows[0];
  await hist(c, u, trabajadorId, tipo, { documento_id: nuevo.id, anterior_id: reemplazaId, archivo: nuevo.nombre_original });
  return nuevo;
}
async function conArchivo(f, fn) {
  const a = await validarArchivo(f, (await configuracion()).max_archivo_mb);
  a.ruta = crypto.randomUUID();
  await fs.promises.mkdir(baseArchivos(), { recursive: true, mode: 0o700 });
  const destino = archivoSeguro(a.ruta);
  try {
    await fs.promises.writeFile(destino, f.buffer, { flag: 'wx', mode: 0o600 });
    return await tx(c => fn(c, a));
  } catch (e) {
    // Una escritura fallida o una transacción rechazada no debe dejar el adjunto disponible.
    if (e.code !== 'EEXIST') await fs.promises.unlink(destino).catch(err => {
      if (err.code !== 'ENOENT') console.error('No se pudo limpiar un archivo de expediente:', err.code);
    });
    throw e;
  }
}
async function persona(u, id, c = { query: q }, bloquear = false) {
  ghOnly(u);
  const t = (await c.query('select id,nombres,apellidos from trabajador where id=$1' + (bloquear ? ' for update' : ''), [id])).rows[0];
  if (!t) throw E(404, 'Empleado no encontrado');
  return t;
}
async function adjuntar(u, trabajadorId, f, b) {
  ghOnly(u);
  if (!/^\d{1,9}$/.test(String(b.categoria_id || ''))) throw E(400, 'Selecciona una categoría');
  return conArchivo(f, async (c, a) => {
    await persona(u, trabajadorId, c, true);
    const cat = await categoriaC(c, b.categoria_id);
    return crearC(c, u, trabajadorId, cat, a, leerCampos(b, cat), null, 'adjuntar');
  });
}
async function documento(u, trabajadorId, id, c = { query: q }, bloquear = false) {
  ghOnly(u);
  const d = (await c.query(`select d.*, c.nombre categoria, c.confidencial, c.controla_vencimiento
    from expediente_documento d join expediente_categoria c on c.id=d.categoria_id where d.id=$1 and d.trabajador_id=$2`
    + (bloquear ? ' for update of d' : ''), [id, trabajadorId])).rows[0];
  if (!d) throw E(404, 'Documento no encontrado');
  return d;
}
async function reemplazar(u, trabajadorId, documentoId, f, b, renovar) {
  ghOnly(u);
  return conArchivo(f, async (c, a) => {
    await persona(u, trabajadorId, c, true);
    const anterior = await documento(u, trabajadorId, documentoId, c, true);
    if (anterior.estado !== 'vigente') throw E(400, 'Solo se sustituye o renueva un documento vigente');
    const cat = await categoriaC(c, anterior.categoria_id, false), datos = leerCampos(b, cat);
    if (renovar && (!datos.vence || (anterior.fecha_vencimiento && datos.vence <= anterior.fecha_vencimiento)))
      throw E(400, 'Para renovar, indica una nueva fecha de vencimiento posterior');
    const nuevo = await crearC(c, u, trabajadorId, cat, a, datos, anterior.id, renovar ? 'renovar' : 'reemplazar');
    await c.query("update expediente_documento set estado=$2 where id=$1", [anterior.id, renovar ? 'renovado' : 'reemplazado']);
    return nuevo;
  });
}
async function retirar(u, trabajadorId, documentoId, b) {
  ghOnly(u);
  const motivo = String(b.motivo || '').trim();
  if (!motivo || motivo.length > 1000) throw E(400, 'Indica por qué se retira el documento (hasta 1000 caracteres)');
  if (String(b.confirmar || '').trim().toUpperCase() !== 'RETIRAR') throw E(400, 'Escribe RETIRAR para confirmar');
  await tx(async c => {
    await persona(u, trabajadorId, c, true);
    const d = await documento(u, trabajadorId, documentoId, c, true);
    if (d.estado === 'retirado') throw E(400, 'Este documento ya fue retirado');
    await c.query("update expediente_documento set estado='retirado', retirado_por=$2, retirado_en=now(), motivo_retiro=$3 where id=$1", [d.id, u.id, motivo]);
    await hist(c, u, trabajadorId, 'retirar', { documento_id: d.id, archivo: d.nombre_original, motivo });
  });
  return borrarRetirado(documentoId);
}
async function borrarRetirado(id) {
  const d = (await q("select ruta from expediente_documento where id=$1 and estado='retirado'", [id])).rows[0];
  if (!d?.ruta) return true;
  const destino = archivoSeguro(d.ruta);
  if (!destino) return false;
  try { await fs.promises.unlink(destino); }
  catch (e) {
    if (e.code !== 'ENOENT') {
      console.error('Retiro físico pendiente para documento', id, e.code);
      return false;
    }
  }
  await q("update expediente_documento set ruta=null where id=$1 and estado='retirado' and ruta=$2", [id, d.ruta]);
  return true;
}
async function limpiarRetirados() {
  const { rows } = await q("select id from expediente_documento where estado='retirado' and ruta is not null order by id limit 50");
  for (const d of rows) await borrarRetirado(d.id);
}
async function descargar(u, trabajadorId, documentoId) {
  ghOnly(u);
  return tx(async c => {
    const d = await documento(u, trabajadorId, documentoId, c, true);
    if (d.estado === 'retirado' || !d.ruta) throw E(410, 'El documento fue retirado');
    const p = archivoSeguro(d.ruta); if (!p || !fs.existsSync(p)) throw E(404, 'El archivo ya no está disponible');
    await hist(c, u, trabajadorId, 'descargar', { documento_id: d.id, categoria: d.categoria, archivo: d.nombre_original });
    return { ...d, rutaCompleta: p };
  });
}
// Vincula el historial mediante la candidatura del ingreso, sin emparejar personas por nombre.
const POSTULACIONES = `with persona_candidata as (
  select distinct ca.candidato_id from relacion_laboral rl join candidatura ca on ca.id=rl.candidatura_id
  where rl.trabajador_id=$1 and (rl.estado='por_ingresar' or rl.confirmado_en is not null)
), postulaciones as (
  select ca.id, ca.requisicion_id, ca.candidato_id, ca.cv_archivo_id, ca.codigo, pf.nombre cargo
  from candidatura ca join persona_candidata pc on pc.candidato_id=ca.candidato_id
  join requisicion req on req.id=ca.requisicion_id
  join perfil_version pv on pv.id=req.perfil_version_id join perfil pf on pf.id=pv.perfil_id
)`;
const ARCHIVOS_ORIGEN = `select distinct p.id candidatura_id, 'cv' tipo, v.id::text id, v.nombre_original, v.ruta, v.subido_en fecha
  from postulaciones p join cv_archivo v on v.requisicion_id=p.requisicion_id and
    (v.candidato_id=p.candidato_id or v.id=p.cv_archivo_id or exists (
      select 1 from ia_analisis a where a.candidatura_id=p.id and a.cv_archivo_id=v.id))
  union all
  select p.id, a.entidad, a.id::text, a.nombre_original, a.ruta, a.subido_en
  from postulaciones p join adjunto a on (a.entidad='candidatura' and a.entidad_id=p.id)
    or (a.entidad='requisicion' and a.entidad_id=p.requisicion_id)`;
const origen = (u, trabajadorId) => {
  ghOnly(u);
  return q(POSTULACIONES + ` select p.id,p.codigo,p.cargo,
    (select count(*) from ia_analisis a where a.candidatura_id=p.id) analisis,
    (select count(*) from etapa_registro r where r.tipo='candidatura' and r.entidad_id=p.id) evaluaciones
    from postulaciones p order by p.id desc`, [trabajadorId]).then(r => r.rows);
};
async function postulado(u, trabajadorId, candidaturaId) {
  ghOnly(u);
  const p = (await q(POSTULACIONES + ' select id,codigo,cargo from postulaciones where id=$2', [trabajadorId, candidaturaId])).rows[0];
  if (!p) throw E(404, 'Postulación no encontrada en este expediente');
  const [archivos, evaluaciones, analisis] = await Promise.all([
    q(POSTULACIONES + `, archivos as (${ARCHIVOS_ORIGEN}) select tipo,id,nombre_original,fecha from archivos where candidatura_id=$2 order by fecha desc`, [trabajadorId, candidaturaId]),
    q(`select etapa,resultado,nota,checklist,actualizado_en from etapa_registro
      where tipo='candidatura' and entidad_id=$1 order by actualizado_en`, [candidaturaId]),
    q('select id,estado,resultado,puntaje,modelo,solicitado_en from ia_analisis where candidatura_id=$1 order by id desc', [candidaturaId])
  ]);
  await hist({ query: q }, u, trabajadorId, 'consultar_seleccion', { candidatura_id: candidaturaId,
    evaluaciones: evaluaciones.rows.map(e => e.etapa), analisis: analisis.rows.map(a => a.id) });
  return { p, archivos: archivos.rows, evaluaciones: evaluaciones.rows, analisis: analisis.rows };
}
async function descargarOrigen(u, trabajadorId, candidaturaId, tipo, archivoId) {
  ghOnly(u);
  const a = (await q(POSTULACIONES + `, archivos as (${ARCHIVOS_ORIGEN})
    select * from archivos where candidatura_id=$2 and tipo=$3 and id=$4`, [trabajadorId, candidaturaId, tipo, archivoId])).rows[0];
  if (!a || !a.ruta || !/^[a-z0-9-]+\.[a-z0-9]+$/i.test(a.ruta)) throw E(404, 'Archivo no encontrado');
  const rutaCompleta = path.resolve(cfg.uploads, a.ruta);
  if (!fs.existsSync(rutaCompleta)) throw E(404, 'El archivo de selección ya no está disponible');
  await hist({ query: q }, u, trabajadorId, 'descargar_seleccion', { candidatura_id: candidaturaId, tipo, archivo_id: archivoId, archivo: a.nombre_original });
  return { ...a, rutaCompleta };
}
function filtroDocumentos(f = {}) {
  const w = [], p = [], add = (sql, valor) => { p.push(valor); w.push(sql.replaceAll('$?', '$' + (p.length + 1))); };
  if (f.q) add("(strpos(lower(d.nombre_original),lower($?))>0 or strpos(lower(c.nombre),lower($?))>0)", String(f.q).trim().slice(0, 160));
  if (/^\d{1,9}$/.test(String(f.categoria || ''))) add('d.categoria_id=$?', +f.categoria);
  if (f.estado === 'vencido') w.push("d.estado='vigente' and d.fecha_vencimiento < current_date");
  else if (f.estado === 'vigente') w.push("d.estado='vigente' and (d.fecha_vencimiento is null or d.fecha_vencimiento >= current_date)");
  else if (['reemplazado', 'renovado', 'retirado'].includes(f.estado)) add('d.estado=$?', f.estado);
  return { where: w.length ? 'and ' + w.join(' and ') : '', params: p };
}
async function datosFicha(u, trabajadorId, f = {}) {
  const t = await persona(u, trabajadorId);
  const x = filtroDocumentos(f), documentos = (await q(`select d.*, c.nombre categoria, c.confidencial, c.controla_vencimiento, us.nombre subido_por_nombre,
      case when d.fecha_vencimiento is not null and d.fecha_vencimiento < current_date and d.estado='vigente' then true else false end vencido
    from expediente_documento d join expediente_categoria c on c.id=d.categoria_id join usuario us on us.id=d.subido_por
    where d.trabajador_id=$1 ${x.where} order by d.subido_en desc`, [trabajadorId, ...x.params])).rows;
  await hist({ query: q }, u, trabajadorId, 'consultar', { documentos: documentos.map(d => d.id) });
  const [cats, faltan, auditoria, postulaciones] = await Promise.all([
    categorias(),
    faltanObligatoriosC({ query: q }, trabajadorId),
    q(`select h.fecha, h.accion, h.detalle, us.nombre usuario from historial h left join usuario us on us.id=h.usuario_id
      where h.entidad='expediente' and h.entidad_id=$1 order by h.id desc limit 20`, [String(trabajadorId)]).then(r => r.rows),
    origen(u, trabajadorId)
  ]);
  return { t, documentos, categorias: cats, faltan, auditoria, postulaciones };
}
async function faltanObligatoriosC(c, trabajadorId) {
  return (await c.query(`select c.id, c.nombre from expediente_categoria c where c.activo and c.obligatorio_ingreso and not exists (
    select 1 from expediente_documento d where d.trabajador_id=$1 and d.categoria_id=c.id and d.estado='vigente'
      and (d.fecha_vencimiento is null or d.fecha_vencimiento >= current_date)) order by c.nombre`, [trabajadorId])).rows;
}
function camposCategoria(b) {
  const nombre = String(b.nombre || '').trim();
  if (!nombre || nombre.length > 120) throw E(400, 'Indica el nombre de la categoría (hasta 120 caracteres)');
  return [nombre, b.obligatorio_ingreso === 'on', b.confidencial === 'on', b.controla_vencimiento === 'on'];
}
const histCategoria = (c, u, id, accion, detalle) => c.query('insert into historial(usuario_id,entidad,entidad_id,accion,detalle) values($1,$2,$3,$4,$5)',
  [u.id, 'expediente_categoria', String(id), accion, detalle]);
async function crearCategoria(u, b) {
  ghOnly(u);
  const campos = camposCategoria(b);
  try {
    await tx(async c => {
      const x = (await c.query(`insert into expediente_categoria(nombre,obligatorio_ingreso,confidencial,controla_vencimiento,creado_por,actualizado_por)
        values($1,$2,$3,$4,$5,$5) returning id, nombre, obligatorio_ingreso, confidencial, controla_vencimiento`, [...campos, u.id])).rows[0];
      await histCategoria(c, u, x.id, 'crear', x);
    });
  } catch (e) { if (e.code === '23505') throw E(400, 'Ya existe una categoría con ese nombre'); throw e; }
}
async function editarCategoria(u, id, b) {
  ghOnly(u);
  const campos = camposCategoria(b);
  try {
    await tx(async c => {
      const r = await c.query(`update expediente_categoria set nombre=$2, obligatorio_ingreso=$3, confidencial=$4, controla_vencimiento=$5, actualizado_por=$6, actualizado_en=now()
        where id=$1 returning nombre, obligatorio_ingreso, confidencial, controla_vencimiento`, [+id, ...campos, u.id]);
      if (!r.rowCount) throw E(404, 'Categoría no encontrada');
      await histCategoria(c, u, id, 'editar', r.rows[0]);
    });
  } catch (e) { if (e.code === '23505') throw E(400, 'Ya existe una categoría con ese nombre'); throw e; }
}
async function activarCategoria(u, id, b) {
  ghOnly(u);
  if (!['si', 'no'].includes(b.activo)) throw E(400, 'Estado de categoría no válido');
  await tx(async c => {
    const r = await c.query('update expediente_categoria set activo=$3, actualizado_por=$2, actualizado_en=now() where id=$1 returning nombre,activo',
      [+id, u.id, b.activo === 'si']);
    if (!r.rowCount) throw E(404, 'Categoría no encontrada');
    await histCategoria(c, u, id, r.rows[0].activo ? 'activar' : 'desactivar', r.rows[0]);
  });
}
async function guardarConfig(u, b) {
  ghOnly(u); const max = +b.max_archivo_mb;
  if (!Number.isInteger(max) || max < 1 || max > MAX_FISICO_MB) throw E(400, `El máximo debe estar entre 1 y ${MAX_FISICO_MB} MB`);
  const roles = [...new Set([].concat(b.roles || []))];
  if (roles.some(rol => !Object.hasOwn(ROLES_AVISO, rol))) throw E(400, 'Rol de expediente no permitido');
  await tx(async c => {
    await c.query('update expediente_config set max_archivo_mb=$1, roles_aviso=$2::rol_t[], actualizado_por=$3, actualizado_en=now() where id=true', [max, roles, u.id]);
    await c.query('insert into historial(usuario_id,entidad,entidad_id,accion,detalle) values($1,$2,$3,$4,$5)', [u.id, 'expediente_config', '1', 'editar', { max_archivo_mb: max, roles }]);
  });
}
const EVENTO = 'expediente.documento_por_vencer';
const destinatariosC = c => c.query(`select u.nombre,u.email from usuario u where u.activo and exists (
  select 1 from usuario_rol ur cross join expediente_config x where ur.usuario_id=u.id and ur.rol=any(x.roles_aviso)
) order by u.nombre,u.id`).then(r => r.rows);
async function generarAvisosVencimiento() {
  return tx(async c => {
    const destinatarios = await destinatariosC(c);
    if (!destinatarios.length) return 0;
    const filas = (await c.query(`select d.id documento_id, x.dias
      from expediente_documento d
      join lateral unnest(d.recordatorios_dias) x(dias) on true
      left join expediente_aviso_vencimiento a on a.documento_id=d.id and a.dias=x.dias
      where d.estado='vigente' and d.fecha_vencimiento - current_date=x.dias and a.documento_id is null
      order by d.id limit 100 for update of d skip locked`)).rows;
    for (const f of filas) {
      const aviso = await c.query('insert into expediente_aviso_vencimiento(documento_id,dias) values($1,$2) on conflict do nothing returning documento_id', [f.documento_id, f.dias]);
      if (!aviso.rowCount) continue;
      const ev = (await c.query('insert into evento_outbox(tipo,payload) values($1,$2) returning id', [EVENTO, f])).rows[0].id;
      await c.query('update expediente_aviso_vencimiento set evento_outbox_id=$3 where documento_id=$1 and dias=$2', [f.documento_id, f.dias, ev]);
    }
    return filas.length;
  });
}
async function prepararAviso(c, { documento_id, dias }) {
  const d = (await c.query(`select d.trabajador_id,d.fecha_vencimiento from expediente_documento d
    where d.id=$1 and d.estado='vigente' and d.fecha_vencimiento >= current_date`, [documento_id])).rows[0];
  if (!d) return null;
  const destinatarios = await destinatariosC(c);
  if (!destinatarios.length) return null;
  const para=[...new Set(destinatarios.map(d=>d.email).filter(require('./avisos').valido))];
  const clasificacion=require('./n8n_payload').clasificarCorreo([{destinatario_tipo:'interno',para}]);
  return { documento_id, fecha_vencimiento: d.fecha_vencimiento, dias, destinatarios, para, ...clasificacion, url: rutaFicha(d.trabajador_id) };
}

module.exports = { EXTENSIONES, RECORDATORIOS, MAX_FISICO_MB, ESTADOS, ROLES_AVISO, EVENTO, persona, documento, categorias, configuracion, datosFicha, postulado, descargarOrigen,
  adjuntar, reemplazar, retirar, descargar, limpiarRetirados, faltanObligatoriosC, crearCategoria, editarCategoria, activarCategoria, guardarConfig,
  generarAvisosVencimiento, prepararAviso };
