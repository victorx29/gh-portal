CREATE TABLE aviso_regla (
 id serial PRIMARY KEY, tablero text NOT NULL, etapa text NOT NULL,
 destino text NOT NULL, correos text[] NOT NULL, dias integer NOT NULL CHECK(dias between 0 and 365),
 manual boolean NOT NULL, asunto text NOT NULL, mensaje text NOT NULL,
 activa boolean NOT NULL, version integer NOT NULL DEFAULT 1,
 CHECK(destino <> 'candidato' OR (manual AND tablero='seleccion'))
);
CREATE TABLE aviso_tarea (
 id serial PRIMARY KEY, regla int NOT NULL REFERENCES aviso_regla, version int NOT NULL,
 entidad int NOT NULL, req int NOT NULL, entrada timestamptz NOT NULL DEFAULT now(),
 vence timestamptz NOT NULL, estado text NOT NULL DEFAULT 'pendiente',
 autor int, actualizado timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX aviso_tarea_pendiente ON aviso_tarea(vence) WHERE estado='pendiente';
CREATE INDEX aviso_tarea_entidad ON aviso_tarea(entidad,regla) WHERE estado IN ('pendiente','encolado');

CREATE FUNCTION avisar_entrada() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE tablero_actual text := TG_ARGV[0]; clave text; solicitud int;
BEGIN
 IF tablero_actual='seleccion' THEN
   IF TG_OP='UPDATE' AND OLD.etapa=NEW.etapa THEN RETURN NEW; END IF;
   clave:=NEW.etapa;
   solicitud:=NEW.requisicion_id;
 ELSIF tablero_actual='requisicion' THEN
   IF TG_OP='UPDATE' AND OLD.estado=NEW.estado THEN RETURN NEW; END IF;
   clave:=NEW.estado;
   solicitud:=NEW.id;
 ELSE
   IF TG_OP='UPDATE' AND OLD.estado=NEW.estado AND OLD.retirada=NEW.retirada THEN RETURN NEW; END IF;
   clave:=CASE WHEN NEW.retirada THEN NULL ELSE NEW.estado END;
   SELECT req INTO solicitud FROM prep_cupo WHERE id=NEW.cupo;
 END IF;
 UPDATE aviso_tarea t SET estado='cancelado',actualizado=now() FROM aviso_regla a
 WHERE a.id=t.regla AND a.tablero=tablero_actual AND t.entidad=NEW.id
 AND t.estado IN ('pendiente','encolado') AND (a.dias>0 OR t.estado='pendiente' OR a.destino='candidato');
 INSERT INTO aviso_tarea(regla,version,entidad,req,vence)
 SELECT id,version,NEW.id,solicitud,now()+dias*interval '24 hours'
 FROM aviso_regla WHERE activa AND tablero=tablero_actual AND etapa=clave;
 RETURN NEW;
END $$;
CREATE TRIGGER aviso_req AFTER INSERT OR UPDATE OF estado ON requisicion FOR EACH ROW EXECUTE FUNCTION avisar_entrada('requisicion');
CREATE TRIGGER aviso_cand AFTER INSERT OR UPDATE OF etapa ON candidatura FOR EACH ROW EXECUTE FUNCTION avisar_entrada('seleccion');
CREATE TRIGGER aviso_recurso AFTER INSERT OR UPDATE OF estado,retirada ON prep_linea FOR EACH ROW EXECUTE FUNCTION avisar_entrada('preparacion');
