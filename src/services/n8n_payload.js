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

// Un correo que pertenece a dos grupos conserva el primer destino, igual que el envío original.
function clasificarCorreo(grupos) {
  const vistos = new Set();
  const destinatarios_por_tipo = [];
  for (const { destinatario_tipo, para, nombre } of grupos) {
    const direcciones = para.filter(email => {
      const normalizado = email.toLowerCase();
      if (vistos.has(normalizado)) return false;
      vistos.add(normalizado);
      return true;
    });
    if (direcciones.length) {
      destinatarios_por_tipo.push({ destinatario_tipo, para: direcciones, ...(nombre ? {nombre} : {}) });
    }
  }
  return {
    destinatario_tipo: destinatarios_por_tipo.length > 1 ? 'mixto' : destinatarios_por_tipo[0]?.destinatario_tipo || 'interno',
    destinatarios_por_tipo
  };
}

module.exports = { prepararPayload, clasificarCorreo };
