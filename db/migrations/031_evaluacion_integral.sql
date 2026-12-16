CREATE TABLE seleccion_rubrica_integral (
  id boolean PRIMARY KEY DEFAULT true CHECK(id),
  cv integer NOT NULL CHECK(cv BETWEEN 0 AND 100),
  entrevista integer NOT NULL CHECK(entrevista BETWEEN 0 AND 100),
  psicotecnico integer NOT NULL CHECK(psicotecnico BETWEEN 0 AND 100),
  minimo integer NOT NULL CHECK(minimo BETWEEN 0 AND 100),
  version integer NOT NULL DEFAULT 1,
  CHECK(cv + entrevista + psicotecnico = 100)
);
INSERT INTO seleccion_rubrica_integral(cv,entrevista,psicotecnico,minimo) VALUES(30,50,20,70);
ALTER TABLE seleccion_plantilla ADD COLUMN ponderacion jsonb;
ALTER TABLE ia_resumen ADD COLUMN contexto jsonb;
WITH propuesta(filas) AS (VALUES ('[{"bloque":"tecnico","nombre":"Dominio técnico específico","peso":25,"indicador":"Demuestra dominio de los procesos, herramientas y métodos del cargo con ejemplos verificables."},{"bloque":"tecnico","nombre":"Experiencia aplicada y logros","peso":20,"indicador":"Explica resultados medibles, problemas resueltos y cómo aplicó lo aprendido."},{"bloque":"tecnico","nombre":"Formación y actualización","peso":15,"indicador":"Acredita formación, certificaciones pertinentes y actualización para el cargo."},{"bloque":"conductual","nombre":"Juicio y toma de decisiones","peso":15,"indicador":"Evalúa riesgos y fundamenta sus decisiones con hechos."},{"bloque":"conductual","nombre":"Comunicación e influencia","peso":10,"indicador":"Escucha y comunica ideas con claridad según el interlocutor."},{"bloque":"conductual","nombre":"Orientación a resultados y mejora","peso":10,"indicador":"Trabaja con metas, propone mejoras y se responsabiliza por sus resultados."},{"bloque":"conductual","nombre":"Presencia profesional y ética","peso":5,"indicador":"Demuestra respeto, integridad y coherencia en situaciones de trabajo."}]'::jsonb))
UPDATE seleccion_plantilla SET ponderacion=filas,
  criterios=(select jsonb_agg(x->'nombre') from jsonb_array_elements(filas) as f(x)),
  version=version+1, actualizado_en=now()
FROM propuesta WHERE etapa='entrevista_tecnica';
