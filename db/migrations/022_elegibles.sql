CREATE TABLE seleccion_motivo (
  id serial PRIMARY KEY, nombre text NOT NULL, activo boolean NOT NULL DEFAULT true,
  clasificacion text NOT NULL CHECK (clasificacion IN ('elegible','revision','no_contactar'))
);
CREATE UNIQUE INDEX ux_seleccion_motivo_nombre ON seleccion_motivo (lower(nombre));
INSERT INTO seleccion_motivo(nombre,clasificacion) VALUES
  ('No aceptó la oferta salarial','elegible'), ('Disponibilidad temporal','elegible'),
  ('Se cerró la vacante','elegible'), ('Se eligió a otra persona','elegible'),
  ('No se logró contactar','revision'), ('Evaluación incompleta','revision'),
  ('No cumplió un requisito de este cargo','revision'), ('Pidió que no lo contacten','no_contactar');

ALTER TABLE candidatura ADD COLUMN cierre_clasificacion jsonb;

CREATE TABLE elegible (
  candidato_id int PRIMARY KEY REFERENCES candidato,
  nombres text, apellidos text, referido_por text, profesion text, experiencia text,
  estado text NOT NULL CHECK (estado IN ('elegible','revision','no_contactar')),
  origen text NOT NULL CHECK (origen IN ('seleccion','cv')),
  actualizado_por int NOT NULL REFERENCES usuario,
  actualizado_en timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE elegible_config (
  id bool PRIMARY KEY CHECK (id),
  criterios jsonb NOT NULL DEFAULT '{"nombre":"minimo","contacto":"minimo","experiencia":"alerta"}'
);
INSERT INTO elegible_config(id) VALUES (true);
CREATE TABLE elegible_lote (
  id serial PRIMARY KEY, creado_por int NOT NULL REFERENCES usuario,
  creado_en timestamptz NOT NULL DEFAULT now(), referido_por text
);
CREATE TABLE elegible_cv (
  id serial PRIMARY KEY, lote_id int NOT NULL REFERENCES elegible_lote,
  candidato_id int REFERENCES candidato, destino_id int REFERENCES candidato,
  nombre_archivo text NOT NULL, ruta text NOT NULL UNIQUE, mime text NOT NULL,
  tamano int NOT NULL CHECK(tamano BETWEEN 1 AND 5242880), hash text NOT NULL,
  datos jsonb NOT NULL DEFAULT '{}', alertas jsonb NOT NULL DEFAULT '[]',
  lectura text NOT NULL CHECK (lectura IN ('pendiente','lista','error','manual')),
  token text, pedido_en timestamptz, confirmado_en timestamptz,
  creado_en timestamptz NOT NULL DEFAULT now(), confirmado_por int REFERENCES usuario
);
CREATE INDEX ix_elegible_cv_candidato ON elegible_cv(candidato_id,id DESC);
CREATE INDEX ix_elegible_cv_hash ON elegible_cv(hash);

CREATE TABLE seleccion_evaluacion (
  id bigserial PRIMARY KEY, candidatura_id int NOT NULL REFERENCES candidatura,
  etapa text NOT NULL, plantilla jsonb NOT NULL, respuestas jsonb NOT NULL,
  resultado text NOT NULL CHECK (resultado IN ('apto','no_apto','pendiente')),
  comentario text NOT NULL, autor_id int NOT NULL REFERENCES usuario, compartir_ia boolean NOT NULL DEFAULT false,
  creado_en timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ix_seleccion_evaluacion_candidatura ON seleccion_evaluacion(candidatura_id,etapa,id DESC);
ALTER TABLE ia_analisis ADD COLUMN entrevista_tecnica jsonb;
CREATE TABLE seleccion_plantilla (
  etapa text PRIMARY KEY, version int NOT NULL DEFAULT 1, criterios jsonb NOT NULL,
  actualizado_por int REFERENCES usuario, actualizado_en timestamptz NOT NULL DEFAULT now()
);
INSERT INTO seleccion_plantilla(etapa,criterios) VALUES
('entrevista_tecnica','["Motivación y objetivos para el cargo","Comunicación y escucha","Colaboración y trato profesional","Análisis y solución de problemas","Juicio y toma de decisiones","Experiencia pertinente para el cargo","Formación pertinente para el cargo","Apreciación global"]'),
('psicotecnico','[]');

CREATE TABLE candidatura_registro_version (
  id bigserial PRIMARY KEY, candidatura_id int NOT NULL REFERENCES candidatura,
  etapa text NOT NULL, registro jsonb NOT NULL, creado_en timestamptz NOT NULL
);
CREATE INDEX ix_candidatura_registro_version ON candidatura_registro_version(candidatura_id,id DESC);
INSERT INTO candidatura_registro_version(candidatura_id,etapa,registro,creado_en)
SELECT entidad_id,etapa,to_jsonb(e),actualizado_en FROM etapa_registro e
WHERE tipo='candidatura' AND EXISTS (SELECT 1 FROM candidatura c WHERE c.id=e.entidad_id);
CREATE FUNCTION versionar_registro_candidatura() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.tipo='candidatura' THEN
    INSERT INTO candidatura_registro_version(candidatura_id,etapa,registro,creado_en)
    VALUES(NEW.entidad_id,NEW.etapa,to_jsonb(NEW),NEW.actualizado_en);
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_versionar_registro_candidatura
AFTER INSERT OR UPDATE ON etapa_registro FOR EACH ROW EXECUTE FUNCTION versionar_registro_candidatura();

CREATE TABLE seleccion_evento_consulta (
  evento_id bigint PRIMARY KEY REFERENCES evento_outbox ON DELETE CASCADE,
  candidatura_id int NOT NULL REFERENCES candidatura,
  codigo_requisicion text NOT NULL, tipo text NOT NULL, token_hash text NOT NULL
);
