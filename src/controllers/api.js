// API para n8n (sin sesión ni CSRF): clave compartida en la cabecera x-api-key (N8N_API_KEY) y token propio de cada análisis (?t=…).
// Solo expone lo que el análisis de CV necesita.
const r = require('express').Router(), IA = require('../services/ia'), LE = require('../services/lectura'), cfg = require('../config'), { E } = require('../util');
r.use((req, res, next) => {
  if (!cfg.n8n.key) return res.status(503).json({ error: 'La API está desactivada: falta N8N_API_KEY' });
  if (!IA.iguales(req.get('x-api-key'), cfg.n8n.key)) return res.status(401).json({ error: 'Clave inválida' });
  next();
});
const j = fn => async (req, res) => {
  try { res.json(await fn(+req.params.id, String(req.query.t || ''), req.body)); }
  catch (e) { const st = e.status || 500; if (st >= 500) console.error('api:', e); res.status(st).json({ error: st >= 500 ? 'Error interno' : e.message }); }
};
r.get('/ia/analisis/:id(\\d+)', j((id, t) => IA.datosParaN8n(id, t)));
r.post('/ia/analisis/:id(\\d+)/resultado', j((id, t, b) => IA.recibirResultado(id, t, b)));
r.post('/ia/analisis/:id(\\d+)/error', j((id, t, b) => IA.recibirError(id, t, b)));
// Resumen general de la selección (0.9.5)
const RES = require('../services/resumen');
r.get('/ia/resumen/:id(\\d+)', j((id, t) => RES.datosParaN8n(id, t)));
r.post('/ia/resumen/:id(\\d+)/resultado', j((id, t, b) => RES.recibirResultado(id, t, b)));
r.post('/ia/resumen/:id(\\d+)/error', j((id, t, b) => RES.recibirError(id, t, b)));
// Lectura del CV (0.9.4): OCR y datos de contacto con los modelos locales de n8n
r.get('/cv/lectura/:id(\\d+)', j((id, t) => LE.datosParaN8n(id, t)));
r.post('/cv/lectura/:id(\\d+)/resultado', j((id, t, b) => LE.recibirResultado(id, t, b)));
r.post('/cv/lectura/:id(\\d+)/error', j((id, t, b) => LE.recibirError(id, t, b)));
const EL = require('../services/elegibles'), EVT = require('../services/seleccion_eventos');
r.use(['/elegibles','/seleccion'],(_req,res,next)=>{res.set('Cache-Control','private, no-store');next();});
r.get('/elegibles/cv/:id(\\d+)', j((id, t) => EL.datosCV(id,t)));
r.post('/elegibles/cv/:id(\\d+)/resultado', j((id, t, b) => EL.resultadoCV(id,t,b)));
r.post('/elegibles/cv/:id(\\d+)/error', j((id, t, b) => EL.resultadoCV(id,t,b,true)));
r.get('/seleccion/eventos/:id(\\d{1,18})',async (req,res)=>{
  try { res.json(await EVT.consultar(req.params.id,req.get('x-gh-event-token'),req.query.uso)); }
  catch(e) { res.status(e.status||500).json({error:e.status?e.message:'Error interno'}); }
});
r.use((req, res) => res.status(404).json({ error: 'No encontrado' }));
module.exports = r;
