CREATE TABLE aviso_config (
 empresa_id int PRIMARY KEY REFERENCES empresa,
 activos text[] NOT NULL, gh text[] NOT NULL, tecnologia text[] NOT NULL, compras text[] NOT NULL,
 plantilla text NOT NULL, version int NOT NULL DEFAULT 1
);
CREATE UNIQUE INDEX aviso_invitacion_unica ON evento_outbox ((payload->>'candidatura'))
 WHERE tipo='aviso.invitacion' AND cancelado_en IS NULL;
