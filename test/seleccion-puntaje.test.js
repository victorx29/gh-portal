const { test } = require('node:test');
const assert = require('node:assert/strict');
const { calcular, clasificar, evidencias, notaGuardada } = require('../src/services/seleccion_puntaje');

const config = {
  cv:30, entrevista:50, psicotecnico:20, minimo:70, version:1,
  corte_alto:80, corte_admisible:64, corte_condicional:50
};

test('clasifica los límites de la entrevista en escala de 100', () => {
  const casos = [
    [null, 'pendiente'], [49.99, 'no_admisible'], [50, 'condicional'],
    [63.99, 'condicional'], [64, 'recomendable'], [79.99, 'recomendable'], [80, 'altamente']
  ];
  for (const [nota, estado] of casos) assert.equal(clasificar(nota, config), estado);
});

test('una entrevista condicional finalizada aporta puntos aunque el registro de etapa requiera validación', () => {
  assert.equal(notaGuardada({ resultado:'pendiente', respuestas:{ resultado_tecnico:{ nota:60, estado:'condicional' } } }), 60);
  assert.equal(notaGuardada({ resultado:'pendiente', respuestas:{ items:[{ puntaje:3 }] } }), null);
});

test('promedia las entrevistas finalizadas y aplica el peso técnico una sola vez', async () => {
  const rows = [60, 80, 100, null].map((nota, i) => ({
    candidatura_id:7, etapa:'entrevista_tecnica', id:String(i+1),
    resultado:nota == null || nota < 64 ? 'pendiente' : 'apto',
    respuestas:nota == null ? {} : { resultado_tecnico:{ nota } }
  }));
  const porCandidato = await evidencias({ query:async () => ({ rows }) }, [7]);
  const x = calcular(config, { estado:'listo', puntaje:80.4 }, porCandidato.get(7));
  assert.deepEqual(x.componentes.map(c=>c.aporte), [24.12,40,null]);
  assert.equal(x.tecnica.cantidad, 3);
  assert.equal(x.tecnica.pendientes, 1);
  assert.equal(x.tecnica.nota, 80);
  assert.equal(x.puntos, 64.12);
  assert.equal(x.cobertura, 80);
});
