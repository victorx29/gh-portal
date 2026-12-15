const r = require('express').Router(), bcrypt = require('bcryptjs'), { q } = require('../db'), { w } = require('../util');
const intentos = new Map();
r.get('/', (req, res) => res.redirect('/pipeline'));
r.get('/login', (req, res) => res.set('Cache-Control', 'no-store').render('login', { title: 'Ingresar', error: null, correo: '' }));
r.post('/login', w(async (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  const correo = String(req.body.email || '').slice(0, 254), email = correo.toLowerCase().trim();
  const json = req.accepts(['html', 'json']) === 'json';
  const fallo = (estado, error) => json ? res.status(estado).json({ error }) : res.status(estado).render('login', { title: 'Ingresar', error, correo });
  const k = req.ip + '|' + email, n = intentos.get(k) || { c: 0, t: Date.now() };
  if (Date.now() - n.t > 9e5) { n.c = 0; n.t = Date.now(); }
  if (n.c >= 5) return fallo(429, 'Demasiados intentos. Espera 15 minutos.');
  const u = (await q('select id,pass_hash,activo from usuario where email=$1', [email])).rows[0];
  const ok = u && u.activo && await bcrypt.compare(String(req.body.password || ''), u.pass_hash);
  if (!ok) { n.c++; intentos.set(k, n); return fallo(401, 'Credenciales inválidas'); }
  intentos.delete(k);
  const destino=req.session.avisoDestino||'/pipeline';
  req.session.regenerate(e => {
    if (e) return next(e);
    req.session.uid = u.id;
    req.session.save(err => err ? next(err) : json ? res.json({ destino }) : res.redirect(destino));
  });
}));
r.post('/logout', (req, res) => req.session.destroy(() => res.redirect('/login')));
module.exports = r;
