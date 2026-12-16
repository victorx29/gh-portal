// Agrega campos para las plantillas y conserva los datos que ya consumen los flujos.
function prepararPayload(evento, payload, minimo=false) {
  if (evento.tipo.startsWith('cv.')) return payload;

  const salida = { ...payload, id_evento: evento.id };
  const candidatura = evento.tipo.startsWith('candidatura.');
  const detalle = payload.detalle || payload.requisicion;
  const codigo = payload.codigo_requisicion || detalle?.codigo
    || (candidatura || evento.tipo.startsWith('requisicion.') ? payload.codigo : null);
  if (codigo) salida.codigo_requisicion = codigo;
  if (minimo) return salida;

  const campos = {
    nombre: payload.nombre || payload.persona?.nombre || (candidatura ? payload.candidato : null),
    cargo: payload.cargo || detalle?.cargo || (evento.tipo === 'perfil.solicitado' ? payload.perfil : null)
  };
  for (const [campo, valor] of Object.entries(campos)) {
    if (typeof valor === 'string' && valor.trim()) salida[campo] = valor;
  }
  return salida;
}

module.exports = { prepararPayload };
