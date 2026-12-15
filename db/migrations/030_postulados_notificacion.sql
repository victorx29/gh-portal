ALTER TABLE candidatura ALTER COLUMN etapa SET DEFAULT 'postulados';
ALTER TABLE aviso_regla ADD COLUMN canal text NOT NULL DEFAULT 'correo'
  CHECK (canal IN ('correo','whatsapp','ambos','ninguno'));
UPDATE aviso_regla SET canal='ambos' WHERE destino='candidato' AND whatsapp<>'';
ALTER TABLE aviso_tarea ADD COLUMN recordar boolean NOT NULL DEFAULT true;
ALTER TABLE aviso_tarea ADD COLUMN cita jsonb;

UPDATE etapa e SET orden=e.orden+1, clase=CASE WHEN e.clase='inicio' THEN 'normal' ELSE e.clase END
FROM pipeline p WHERE p.id=e.pipeline_id AND p.tipo='seleccion' AND e.clave<>'postulados';
INSERT INTO etapa(pipeline_id,clave,nombre,orden,clase)
SELECT id,'postulados','Postulados',1,'inicio' FROM pipeline WHERE tipo='seleccion'
ON CONFLICT(pipeline_id,clave) DO UPDATE SET nombre='Postulados', orden=1, clase='inicio', activa=true;

ALTER TABLE candidatura DISABLE TRIGGER aviso_cand;
WITH trasladadas AS (
  UPDATE candidatura ca SET etapa='postulados'
  FROM requisicion r WHERE ca.requisicion_id=r.id AND r.estado='seleccion'
    AND ca.etapa='seleccionado' AND NOT EXISTS (
      SELECT 1 FROM historial h WHERE h.entidad='candidatura' AND h.entidad_id=ca.id::text
        AND h.accion='avanzar' AND h.detalle->>'a'='seleccionado'
    )
  RETURNING ca.id
)
INSERT INTO historial(entidad,entidad_id,accion,detalle)
SELECT 'candidatura',id::text,'ajustar_etapa_inicial',jsonb_build_object('de','seleccionado','a','postulados')
FROM trasladadas;
UPDATE aviso_tarea t SET estado='cancelado',actualizado=now()
FROM aviso_regla a, candidatura ca
WHERE a.id=t.regla AND a.tablero='seleccion' AND a.etapa='seleccionado' AND ca.id=t.entidad
  AND ca.etapa='postulados' AND t.estado IN ('pendiente','encolado');
ALTER TABLE candidatura ENABLE TRIGGER aviso_cand;
