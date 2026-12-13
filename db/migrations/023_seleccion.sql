ALTER TABLE requisicion ADD COLUMN modalidad text NOT NULL DEFAULT 'nomina' CHECK(modalidad IN ('nomina','becario','pasante','aprendiz')), ADD COLUMN requisitos jsonb NOT NULL DEFAULT '[]';
ALTER TABLE elegible_config ADD COLUMN peso_requisicion int NOT NULL DEFAULT 70 CHECK(peso_requisicion BETWEEN 0 AND 100);
ALTER TABLE elegible ADD COLUMN formacion jsonb NOT NULL DEFAULT '{}';
ALTER TABLE ia_analisis ADD COLUMN solicitud jsonb;
ALTER TABLE relacion_laboral ADD COLUMN formativa text, ADD COLUMN traslado_origen int REFERENCES relacion_laboral;
CREATE TABLE foto_empleado(trabajador_id int PRIMARY KEY REFERENCES trabajador, imagen bytea NOT NULL, autor int NOT NULL REFERENCES usuario, fecha timestamptz NOT NULL DEFAULT now());
CREATE TABLE seleccion_descarga(id bigserial PRIMARY KEY,candidatura_id int NOT NULL REFERENCES candidatura, etapa text NOT NULL, usuario_id int NOT NULL REFERENCES usuario, preguntas jsonb NOT NULL, creado_en timestamptz NOT NULL DEFAULT now());
CREATE TABLE seleccion_archivo(id bigserial PRIMARY KEY,candidatura_id int REFERENCES candidatura,etapa text NOT NULL,nombre text NOT NULL,contenido bytea NOT NULL,autor int NOT NULL REFERENCES usuario,creado_en timestamptz NOT NULL DEFAULT now());
UPDATE relacion_laboral p SET traslado_origen=a.id FROM relacion_laboral a WHERE p.estado='por_ingresar' AND a.estado='activo' AND p.trabajador_id=a.trabajador_id;
