function ponderar(rubrica, solicitud) {
  const contexto = { indispensables: [], deseables: [] };
  for (const requisito of solicitud.requisitos || []) {
    const texto = requisito.texto?.trim();
    if (texto && requisito.tipo === 'indispensable') contexto.indispensables.push(texto);
    if (texto && requisito.tipo === 'deseable') contexto.deseables.push(texto);
  }
  const pesoReq = contexto.indispensables.length || contexto.deseables.length ? solicitud.peso : 0;
  const total = rubrica.reduce((suma, criterio) => suma + criterio.peso, 0);
  const dims = rubrica.map(criterio => ({ ...criterio, peso: 100 * criterio.peso / total }));
  return { dims, pesoReq, contexto };
}

module.exports = { ponderar };
