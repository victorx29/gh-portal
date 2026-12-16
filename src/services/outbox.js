const { tx } = require('../db'), cfg = require('../config'), expediente = require('./expediente'), EVT = require('./seleccion_eventos');
// Destino de cada evento: la lectura de CV (cv.leer) a su flujo; el análisis (cv.*) al flujo de IA o, si no hay, al general; el resto al general
const avisos=require('./avisos');
const { prepararPayload } = require('./n8n_payload');
const destino = tipo => tipo.startsWith('aviso.') ? process.env.N8N_WEBHOOK_AVISOS_URL : ['cv.leer','cv.elegible.leer'].includes(tipo) ? cfg.n8n.urlLectura : tipo.startsWith('cv.') ? (cfg.n8n.urlIa || cfg.n8n.url) : cfg.n8n.url;
async function despachar() {
  // Solo se toman los eventos que tienen destino configurado: los demás esperan (no gastan intentos)
  const filtros = [];
  if (cfg.n8n.url) filtros.push("(tipo not like 'cv.%' and tipo not like 'aviso.%')");
  if(process.env.N8N_WEBHOOK_AVISOS_URL && cfg.n8n.key) filtros.push("tipo like 'aviso.%'");
  if (cfg.n8n.urlIa || cfg.n8n.url) filtros.push("(tipo like 'cv.%' and tipo not in ('cv.leer','cv.elegible.leer'))");
  if (cfg.n8n.urlLectura) filtros.push("tipo in ('cv.leer','cv.elegible.leer')");
  if (!filtros.length) return;
  await tx(async c => {
    const ev = (await c.query(`select * from evento_outbox where enviado_en is null and cancelado_en is null and intentos<10 and (${filtros.join(' or ')}) order by id limit 20 for update skip locked`)).rows;
    for (const e of ev) {
      try {
        const payload = e.tipo.startsWith('aviso.') ? await avisos.preparar(c,e) : e.tipo === expediente.EVENTO ? await expediente.prepararAviso(c, e.payload) : e.payload;
        if (!payload) {
          if(e.tipo==='aviso.etapa')await c.query("update aviso_tarea set estado='cancelado',actualizado=now() where id=$1 and estado='encolado'",[e.payload.tarea]);
          await c.query("update evento_outbox set cancelado_en=now(), ultimo_error='Aviso desactivado o sin destinatario válido' where id=$1", [e.id]);
          continue;
        }
        const mensaje = EVT.despacho(e,payload);
        const datos = prepararPayload(e, mensaje.payload, Boolean(mensaje.headers['x-gh-event-token']));
        const r = await fetch(destino(e.tipo), { method: 'POST', headers: { 'content-type': 'application/json', 'x-api-key': cfg.n8n.key, ...mensaje.headers },
          body: JSON.stringify({ id: e.id, tipo: e.tipo, payload:datos }), signal: AbortSignal.timeout(8000) });
        if (!r.ok) throw new Error('HTTP ' + r.status);
        if(e.tipo==='aviso.etapa'&&!e.payload.reenvio_de)await c.query("update aviso_tarea set estado='enviado',actualizado=now() where id=$1",[e.payload.tarea]);
        await c.query('update evento_outbox set enviado_en=now() where id=$1', [e.id]);
      } catch (x) {
        await c.query('update evento_outbox set intentos=intentos+1, ultimo_error=$2 where id=$1', [e.id, String(x.message).slice(0, 300)]);
      }
    }
  });
}
exports.destino = destino;
exports.despachar = despachar;
exports.start = () => {
  let ocupado = false;
  const ciclo = async () => {
    if (ocupado) return;
    ocupado = true;
    try {
      await expediente.limpiarRetirados().catch(e => console.error('Retiro de expediente:', e.code || e.message));
      if (cfg.n8n.url) await expediente.generarAvisosVencimiento().catch(e => console.error('Avisos de expediente:', e.code || e.message));
      await require('./avisos_etapa').ciclo();
      await despachar();
    } catch (e) { console.error('outbox:', e.message); }
    finally { ocupado = false; }
  };
  void ciclo();
  return setInterval(ciclo, 15000);
};
