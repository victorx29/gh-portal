# Actualización 0.9.6 · Expediente documental de empleados

## Instalación sobre 0.9.5.2

1. Verifica que la carpeta fuente anclada a GitHub tiene la 0.9.5.2 y revisa si hay cambios locales en los archivos de la entrega. Guarda esos cambios antes de sustituir archivos.
2. Respalda PostgreSQL y el volumen persistente de archivos del entorno de pruebas. Verifica que el volumen está montado en `/app/uploads` o en el directorio de `UPLOADS_DIR`.
3. Abre el ZIP de actualización y copia su contenido en la raíz donde está `package.json`, manteniendo las carpetas internas. Revisa el diff antes de subirlo.
4. Despliega en EasyPanel y mira el arranque. Debe aparecer `migrada 021_expediente.sql` la primera vez. Comprueba `/health` y abre Empleados › Ficha › Expediente.
5. En el flujo general de n8n, añade una rama para `expediente.documento_por_vencer` siguiendo el contrato de README.md. Usa una cuenta ficticia o de prueba para verificar el envío antes de habilitarlo para todos los roles elegidos.

## Qué entrega

- El expediente queda asociado a la persona. Desde la ficha se pueden cargar documentos, buscar por archivo o categoría, filtrar por estado y descargar.
- El historial de selección enlaza los CV y adjuntos existentes y muestra las evaluaciones y análisis de las postulaciones asociadas a la identidad de la candidatura vinculada al ingreso. Los originales permanecen en Selección o Requisiciones.
- Configuración › Expediente documental permite crear, editar y desactivar categorías, definir cuáles se exigen al confirmar ingresos desde Selección, clasificar confidenciales y exigir vencimiento. La migración prepara categorías sin obligatorios activados para evitar bloquear ingresos en curso. El alta manual mantiene su uso para personas que ya trabajan.
- Se admite un archivo por operación hasta 5 MB por defecto. El límite se ajusta entre 1 y 25 MB. Formatos PDF, DOC, DOCX, JPG, JPEG y PNG sin cifrado por contraseña.
- GH y superadmin administran documentos y ajustes. Solo esos roles acceden al expediente, incluidos los confidenciales en 0.9.6. Los permisos granulares se definen para 0.9.7.
- Sustituir y renovar preservan el archivo anterior. Retirar exige motivo y la palabra RETIRAR. La descarga se bloquea desde el retiro y el portal reintenta la eliminación física si falla. El registro y la auditoría se conservan. Una copia de respaldo anterior puede contener el archivo hasta que venza la retención de esa copia.
- El recordatorio se elige al cargar o renovar un documento que vence. Los roles para avisos se configuran entre GH y superadmin. Ambos están seleccionados inicialmente. Cada aviso se envía una vez por anticipación elegida. No se activó una repetición posterior al vencimiento.
- El módulo Elegibles queda para 0.9.6.1.

## Migración y reversión

La migración 021 agrega las tablas del expediente y de sus recordatorios, una marca de cancelación en la cola de eventos e índices. Conserva las fichas y archivos existentes. Los documentos nuevos se guardan bajo `uploads/expedientes` y el registro en PostgreSQL. Para revertir la entrega después de cargar documentos, conserva una copia de ese estado antes de restaurar el respaldo previo de base y volumen.

El comando global de limpieza de transacciones de prueba bloquea la aplicación si afectaría a una persona con expediente documental e historial de selección. Los avisos de expediente quedan fuera de esa limpieza.

## Pruebas críticas en EasyPanel

1. **EXP-01 a EXP-03** Comprueba acceso GH/superadmin, rechazo desde gerente, carga y descarga con filtros.
2. **EXP-04** Renueva, sustituye y retira documentos ficticios. Verifica bitácora y que una descarga retirada ya no esté disponible.
3. **EXP-05 y EXP-06** Marca un documento obligatorio, intenta confirmar un ingreso ficticio antes y después de adjuntarlo, y consulta el historial de selección.
4. **EXP-07** Configura un aviso de 1 día, verifica un envío en n8n y abre el enlace.
5. **EXP-08** Redespliega y verifica que el documento siga disponible.

## Resultado de la revisión local

El 30-11-2026 se comprobó la instalación limpia con 21 migraciones, el segundo arranque y la actualización sobre el esquema 020 con una ficha previa. Con PostgreSQL embebido (PGlite), datos ficticios y un webhook simulado se comprobaron permisos, carga y filtros, descargas protegidas, sustitución, renovación, retiro con auditoría, documentos obligatorios al confirmar ingreso, historial de selección y deduplicación de avisos por rol. Se revisaron las vistas y los modales en Microsoft Edge en tamaños de escritorio y móvil.

EasyPanel, la restauración de su volumen y el envío real de n8n quedan por validar en el entorno de pruebas.

## Documentos actualizados

- ESTADO.md registra la entrega y el alcance.
- PRUEBAS.md registra las pruebas críticas.
- README.md documenta el almacenamiento persistente y el contrato de n8n.
- UPDATE_0.9.6.md acompaña la actualización.

## Comentarios para la siguiente revisión

- Pantalla o paso:
- Resultado observado:
- Ajuste propuesto:
