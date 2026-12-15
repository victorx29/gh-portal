ALTER TABLE aviso_regla ADD COLUMN whatsapp text NOT NULL DEFAULT '';
ALTER TABLE aviso_tarea ADD COLUMN correo_editado jsonb;
CREATE TABLE aviso_whatsapp (
 tarea int PRIMARY KEY REFERENCES aviso_tarea(id),
 texto text NOT NULL,
 estado text NOT NULL CHECK (estado IN ('borrador','encolado')),
 telefono text,
 autor int NOT NULL REFERENCES usuario(id),
 actualizado timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE aviso_sede (
 id serial PRIMARY KEY,
 nombre text NOT NULL,
 direccion text NOT NULL,
 enlace text NOT NULL,
 contacto text NOT NULL
);
