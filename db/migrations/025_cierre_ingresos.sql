-- Un intento sin ingreso conserva sus propios recursos e historial.
ALTER TABLE prep_cupo ADD COLUMN sin_ingreso boolean NOT NULL DEFAULT false;
ALTER TABLE prep_cupo DROP CONSTRAINT prep_cupo_req_numero_key;
CREATE UNIQUE INDEX prep_cupo_vigente ON prep_cupo(req,numero) WHERE NOT sin_ingreso;

-- Reabrir únicamente requisiciones que la versión anterior cerró por reservar los cupos.
UPDATE requisicion r SET estado='seleccion', actualizada_en=now()
WHERE r.estado='ingreso'
  AND EXISTS (SELECT 1 FROM relacion_laboral l WHERE l.requisicion_id=r.id AND l.estado IN ('por_ingresar','no_ingreso'))
  AND (SELECT count(DISTINCT candidatura_id) FROM relacion_laboral l WHERE l.requisicion_id=r.id AND l.confirmado_en IS NOT NULL)<r.plazas;

UPDATE prep_cupo c SET sin_ingreso=true WHERE EXISTS (
 SELECT 1 FROM relacion_laboral l WHERE l.candidatura_id=c.candidatura AND l.estado='no_ingreso');
SELECT prep_crear(r) FROM requisicion r WHERE r.estado='seleccion' AND EXISTS
 (SELECT 1 FROM prep_cupo c WHERE c.req=r.id AND c.sin_ingreso);

-- Preservar los vínculos explícitos; completar cupos disponibles en orden para ingresos anteriores.
WITH pendientes AS (
 SELECT l.requisicion_id req,l.candidatura_id, row_number() OVER(PARTITION BY l.requisicion_id ORDER BY l.id) n
 FROM relacion_laboral l WHERE l.candidatura_id IS NOT NULL AND l.estado<>'no_ingreso'
 AND NOT EXISTS (SELECT 1 FROM prep_cupo c WHERE c.candidatura=l.candidatura_id)
), libres AS (
 SELECT id,req,count(*) OVER(PARTITION BY req) disponibles, row_number() OVER(PARTITION BY req ORDER BY numero) n FROM prep_cupo WHERE candidatura IS NULL AND NOT sin_ingreso
)
UPDATE prep_cupo c SET candidatura=p.candidatura_id FROM pendientes p JOIN libres f USING(req,n) WHERE c.id=f.id AND f.disponibles=1 AND (SELECT count(*) FROM pendientes x WHERE x.req=p.req)=1;
CREATE INDEX prep_relacion_candidatura ON relacion_laboral(candidatura_id) WHERE candidatura_id IS NOT NULL;
