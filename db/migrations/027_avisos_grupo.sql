-- Conservar las configuraciones anteriores para resolver cualquier discrepancia.
CREATE TABLE aviso_grupo (
  id boolean PRIMARY KEY DEFAULT true CHECK(id),
  activos text[] NOT NULL DEFAULT '{}',
  gh text[] NOT NULL DEFAULT '{}',
  tecnologia text[] NOT NULL DEFAULT '{}',
  compras text[] NOT NULL DEFAULT '{}',
  plantilla text,
  version int NOT NULL DEFAULT 0
);
INSERT INTO aviso_grupo DEFAULT VALUES;

-- Aplicar al grupo una configuración única o varias equivalentes.
WITH opciones AS (
  SELECT DISTINCT
    ARRAY(SELECT DISTINCT x FROM unnest(activos) x ORDER BY x) activos,
    ARRAY(SELECT DISTINCT lower(trim(x)) FROM unnest(gh) x ORDER BY 1) gh,
    ARRAY(SELECT DISTINCT lower(trim(x)) FROM unnest(tecnologia) x ORDER BY 1) tecnologia,
    ARRAY(SELECT DISTINCT lower(trim(x)) FROM unnest(compras) x ORDER BY 1) compras,
    plantilla
  FROM aviso_config
)
UPDATE aviso_grupo SET activos=o.activos, gh=o.gh, tecnologia=o.tecnologia,
  compras=o.compras, plantilla=o.plantilla, version=1
FROM opciones o WHERE (SELECT count(*) FROM opciones)=1;
