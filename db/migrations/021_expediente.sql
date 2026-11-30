-- 0.9.6 · Expediente documental por persona: categorías configurables, archivos, vencimientos y trazabilidad.
CREATE TABLE expediente_config (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  max_archivo_mb int NOT NULL DEFAULT 5 CHECK (max_archivo_mb BETWEEN 1 AND 25),
  roles_aviso rol_t[] NOT NULL DEFAULT ARRAY['gh','superadmin']::rol_t[],
  CHECK (roles_aviso <@ ARRAY['gh','superadmin']::rol_t[]),
  actualizado_por int REFERENCES usuario,
  actualizado_en timestamptz NOT NULL DEFAULT now()
);
INSERT INTO expediente_config (id) VALUES (true) ON CONFLICT DO NOTHING;

CREATE TABLE expediente_categoria (
  id serial PRIMARY KEY,
  nombre text NOT NULL UNIQUE,
  obligatorio_ingreso boolean NOT NULL DEFAULT false,
  confidencial boolean NOT NULL DEFAULT false,
  controla_vencimiento boolean NOT NULL DEFAULT false,
  activo boolean NOT NULL DEFAULT true,
  creado_por int REFERENCES usuario,
  creado_en timestamptz NOT NULL DEFAULT now(),
  actualizado_por int REFERENCES usuario,
  actualizado_en timestamptz NOT NULL DEFAULT now()
);

INSERT INTO expediente_categoria (nombre, confidencial, controla_vencimiento) VALUES
  ('Cédula de identidad', false, false),
  ('Contrato', false, false),
  ('Título', false, false),
  ('Certificado', false, false),
  ('Constancia de evaluación', false, false),
  ('Rúbrica de entrevista técnica', false, false),
  ('Rúbrica psicotécnica', true, false),
  ('RIF', false, false),
  ('Permiso', false, false),
  ('Permiso médico', true, false),
  ('Examen médico', true, false)
ON CONFLICT DO NOTHING;

CREATE TABLE expediente_documento (
  id bigserial PRIMARY KEY,
  trabajador_id int NOT NULL REFERENCES trabajador,
  categoria_id int NOT NULL REFERENCES expediente_categoria,
  nombre_original text NOT NULL,
  ruta text,
  mime text NOT NULL,
  tamano int NOT NULL CHECK (tamano > 0),
  fecha_documento date NOT NULL,
  fecha_vencimiento date,
  recordatorios_dias int[] NOT NULL DEFAULT '{}',
  observacion text,
  estado text NOT NULL DEFAULT 'vigente' CHECK (estado IN ('vigente', 'reemplazado', 'renovado', 'retirado')),
  reemplaza_id bigint REFERENCES expediente_documento,
  subido_por int NOT NULL REFERENCES usuario,
  subido_en timestamptz NOT NULL DEFAULT now(),
  retirado_por int REFERENCES usuario,
  retirado_en timestamptz,
  motivo_retiro text,
  CHECK ((estado = 'retirado') = (retirado_en IS NOT NULL)),
  CHECK ((estado = 'retirado') = (retirado_por IS NOT NULL)),
  CHECK ((estado = 'retirado') = (motivo_retiro IS NOT NULL)),
  CHECK (estado = 'retirado' OR ruta IS NOT NULL),
  CHECK (fecha_vencimiento IS NULL OR fecha_documento IS NULL OR fecha_vencimiento >= fecha_documento),
  CHECK (recordatorios_dias <@ ARRAY[90,60,30,15,7,1]),
  CHECK (fecha_vencimiento IS NOT NULL OR cardinality(recordatorios_dias)=0)
);
CREATE INDEX ix_expediente_documento_trabajador ON expediente_documento (trabajador_id, subido_en DESC);
CREATE INDEX ix_expediente_documento_vencimiento ON expediente_documento (fecha_vencimiento) WHERE estado = 'vigente' AND fecha_vencimiento IS NOT NULL;
CREATE UNIQUE INDEX ux_expediente_documento_reemplaza ON expediente_documento (reemplaza_id) WHERE reemplaza_id IS NOT NULL;

CREATE TABLE expediente_aviso_vencimiento (
  documento_id bigint NOT NULL REFERENCES expediente_documento,
  dias int NOT NULL CHECK (dias IN (90,60,30,15,7,1)),
  evento_outbox_id bigint REFERENCES evento_outbox ON DELETE SET NULL,
  creado_en timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (documento_id, dias)
);

ALTER TABLE evento_outbox ADD COLUMN cancelado_en timestamptz;
CREATE INDEX ix_expediente_historial ON historial (entidad_id, id DESC) WHERE entidad='expediente';
