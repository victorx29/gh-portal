ALTER TABLE seleccion_rubrica_integral
  ADD COLUMN corte_alto int NOT NULL DEFAULT 80,
  ADD COLUMN corte_admisible int NOT NULL DEFAULT 64,
  ADD COLUMN corte_condicional int NOT NULL DEFAULT 50,
  ADD CHECK (0 <= corte_condicional AND corte_condicional < corte_admisible
    AND corte_admisible < corte_alto AND corte_alto <= 100);

ALTER TABLE seleccion_evaluacion ADD COLUMN entrevista_raiz bigint REFERENCES seleccion_evaluacion(id);
-- Las filas anteriores eran revisiones de una sola entrevista por candidatura.
WITH raices AS (
  SELECT candidatura_id, min(id) AS raiz FROM seleccion_evaluacion
  WHERE etapa='entrevista_tecnica' GROUP BY candidatura_id
)
UPDATE seleccion_evaluacion e SET entrevista_raiz=r.raiz
FROM raices r WHERE e.candidatura_id=r.candidatura_id
  AND e.etapa='entrevista_tecnica' AND e.id<>r.raiz;
