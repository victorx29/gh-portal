ALTER TABLE usuario ADD COLUMN preparacion_permisos jsonb;
CREATE TABLE prep_cupo (
 id serial PRIMARY KEY, req int NOT NULL REFERENCES requisicion, numero int NOT NULL,
 candidatura int UNIQUE REFERENCES candidatura, fecha date, sede text, UNIQUE(req,numero)
);
CREATE TABLE prep_linea (
 id serial PRIMARY KEY, cupo int NOT NULL REFERENCES prep_cupo, tipo text NOT NULL CHECK(tipo IN ('Equipo','Correo','Acceso')),
 nombre text NOT NULL, estado text NOT NULL DEFAULT 'Pendiente', erp text, comprado boolean NOT NULL DEFAULT false, serial text, correo text, retirada boolean NOT NULL DEFAULT false, version int NOT NULL DEFAULT 1
);
CREATE UNIQUE INDEX prep_serial ON prep_linea(lower(trim(serial))) WHERE serial IS NOT NULL AND NOT retirada;
CREATE TABLE prep_nota (
 id serial PRIMARY KEY, req int NOT NULL REFERENCES requisicion, linea int REFERENCES prep_linea,
 autor int REFERENCES usuario, texto text NOT NULL, fecha timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX prep_nota_req ON prep_nota(req,id);
CREATE INDEX prep_linea_cupo ON prep_linea(cupo);
CREATE FUNCTION prep_crear(r requisicion) RETURNS void LANGUAGE plpgsql AS $$
DECLARE c record;
BEGIN
 FOR c IN INSERT INTO prep_cupo(req,numero) SELECT r.id,n FROM generate_series(1,r.plazas) n ON CONFLICT DO NOTHING RETURNING id LOOP
   INSERT INTO prep_linea(cupo,tipo,nombre)
   SELECT c.id,'Equipo',e.nombre || CASE WHEN x.requiere_linea THEN ' · con línea' ELSE '' END FROM requisicion_equipo x JOIN catalogo_equipo e ON e.id=x.equipo_id WHERE x.requisicion_id=r.id
   UNION ALL SELECT c.id,'Acceso',a.nombre || coalesce(' · '||nullif(x.nivel,''),'') FROM requisicion_acceso x JOIN catalogo_acceso a ON a.id=x.acceso_id WHERE x.requisicion_id=r.id
   UNION ALL SELECT c.id,'Correo','Correo corporativo' WHERE r.correo_corporativo
   UNION ALL SELECT c.id,'Equipo',r.equipos_otros WHERE nullif(trim(r.equipos_otros),'') IS NOT NULL;
 END LOOP;
END $$;
CREATE FUNCTION prep_al_aprobar() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.estado IN ('aprobado','seleccion') THEN PERFORM prep_crear(NEW); END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER prep_aprobada AFTER INSERT OR UPDATE OF estado ON requisicion FOR EACH ROW EXECUTE FUNCTION prep_al_aprobar();
SELECT prep_crear(r) FROM requisicion r WHERE r.estado NOT IN ('ingreso','cancelado','anulada','rechazada') AND
 (r.estado IN ('aprobado','seleccion') OR EXISTS (SELECT 1 FROM etapa e JOIN pipeline p ON p.id=e.pipeline_id WHERE p.tipo='requisicion' AND (p.empresa_id=r.empresa_id OR p.empresa_id IS NULL) AND e.clave=r.estado AND e.clase='normal'));
