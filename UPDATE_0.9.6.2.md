# Portal GH · Actualización 0.9.6.2

Preparada el 13 de diciembre de 2026 sobre el paquete completo 0.9.6.1.

## Instalación en pruebas

1. Comprueba que el código de destino corresponde a 0.9.6.1 y conserva un respaldo del código, PostgreSQL y el volumen de archivos. Si hay cambios locales posteriores, revisa las diferencias antes de copiar.
2. Extrae el ZIP de actualización directamente en la raíz que contiene package.json. Conserva las rutas de las carpetas. El ZIP completo ofrece una copia independiente dentro de gh-portal.
3. El arranque Docker habitual ejecuta la migración 023 antes del servidor. Comprueba el registro de EasyPanel y la ruta /health. La migración agrega tablas y columnas, identifica posibles traslados pendientes y conserva el historial.
4. Para la extracción de grado, título y años, actualiza el flujo n8n/gh-lectura-cv.json. Conserva los valores locales del modelo, OCR, credenciales y direcciones de tu instalación. Evita dos flujos activos con el mismo webhook. El análisis recibe las instrucciones desde el portal.
5. Si necesitas volver atrás tras registrar datos de prueba, restaura conjuntamente el respaldo de aplicación, base, archivos y flujo de n8n.

## Criterios aplicados

- El peso inicial es 70 % para la requisición y 30 % para el perfil. GH puede elegir entre 0 y 100 %. Si solo hay una fuente utilizable, recibe todo el peso. Los campos y líneas de la requisición se reparten su porcentaje en partes iguales. La prioridad indispensable o deseable orienta la revisión de evidencia. GH toma la decisión.
- Las líneas duplicadas se corrigen al guardar. Las breves o genéricas generan una advertencia. El límite es de 40 líneas y 600 caracteres por requisito.
- Elegibles aplica los mínimos al incorporar y editar fichas. Los registros existentes conservan su clasificación hasta la intervención de GH. El grado utiliza el orden del catálogo. Se normalizan puntos, espacios y mayúsculas. Los títulos se comparan por texto, sin distinción de mayúsculas.
- El formato técnico adapta APB-GHU-FO-006 a los criterios configurados. La cabecera usa APB en texto. El solicitante accede a los datos profesionales de su entrevista. Los identificadores privados quedan reservados a GH. Cada descarga con preguntas guarda una copia de las preguntas en la candidatura. Los escaneos y la plantilla psicotécnica aceptan PDF de hasta 5 MB.
- La antigüedad se expresa en días de servicio y cuenta el día de ingreso. El total suma períodos efectivos sin duplicar solapamientos ni sumar interrupciones. El cargo actual reúne períodos consecutivos del mismo nombre. Las fotos se guardan en PostgreSQL con el último autor y fecha. La interfaz permite recortar JPG o PNG de hasta 5 MB.
- Los traslados entre empresas o direcciones quedan sujetos a definición de autoridad. La incorporación formativa reserva cupo al llegar a Ingreso. La confirmación de GH activa a la persona. Una vez completados los cupos se mantiene el cierre de selección del portal.

## Cinco pruebas críticas

1. **Requisición e IA.** Crea una vacante con Oracle como indispensable y MariaDB como deseable. Analiza un CV autorizado y revisa la evidencia por línea. Cambia el peso de la requisición a 60 %, repite el análisis y verifica que el anterior conserva 70 %. Restablece el peso deseado.
2. **Aprobaciones y cupos.** Solicita dos pasantes con justificación. El director del área debe poder aprobarlos sin Presidencia. Intenta incorporar una tercera persona. Comprueba que la plantilla oficial conserve su cantidad de plazas y usa el filtro de formación del organigrama. Una plaza nueva de nómina sí requiere Presidencia.
3. **Traslado y tarjetas.** Postula a una persona activa a otra plaza de la misma empresa y dirección. Cancela el avance desde la tarjeta y confirma que conserva la etapa. Avanza hasta Pendiente de traslado y verifica que solo GH o superadmin pueden confirmar el movimiento, con un único vínculo activo.
4. **Entrevista.** Como solicitante de la requisición, descarga el PDF con y sin preguntas. Revisa la segunda página y el historial. Adjunta el escaneo y registra las notas. Comprueba que otro solicitante carezca de acceso y que la psicotécnica esté reservada a GH.
5. **Elegibles y ficha.** Configura T.S.U. y tres años como mínimos, valida un CV inferior y otro que cumpla. Desde Empleados, filtra, abre la ficha, recorta y guarda una foto. Comprueba las dos antigüedades, los documentos y el regreso al listado filtrado.
