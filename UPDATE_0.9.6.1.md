# Actualización 0.9.6.1 · Elegibles y evaluaciones

Aplicar sobre la **0.9.6** aprobada. Copia el contenido del ZIP de actualización en la carpeta fuente donde ya está `package.json`. Mantén las rutas, revisa el diff y respalda PostgreSQL y el volumen `uploads` antes del despliegue en el ambiente de pruebas. El primer arranque aplica `022_elegibles.sql`.

## Recorrido de la entrega

1. En **Elegibles**, carga un lote de CV con autorización y revisa los datos. GH puede confirmar las fichas que cumplen los mínimos, corregir las incompletas y vincular un CV a una ficha coincidente. Un CV nuevo se agrega al historial de la persona. El CV enlazado a una postulación anterior se conserva.
2. En **Configuración › Elegibles**, ajusta los mínimos y alertas para CV. Se exige nombre y, por defecto, algún medio de contacto. Los motivos de cierre son configurables. Para «Otro» se registra un motivo propio, una clasificación y el comentario final. Hay que confirmar una nueva autorización de contacto para retirar una exclusión solicitada por la persona.
3. Desde una requisición en **Selección**, abre **Agregar desde Elegibles**. Filtra y marca varias personas. Al confirmar el portal evita duplicarlas en esa requisición y guarda el CV con el que se postularon.
4. La rúbrica técnica está adaptada del **APB-GHU-FO-006 Rev. 00**. El solicitante puede abrir **Evaluaciones técnicas** desde su requisición, consultar la ficha precargada y descargarla en PDF. Puede registrar la evaluación mientras la candidatura esté en esa etapa. GH puede consultar también la psicotécnica. Su plantilla inicial es un formato interno con resultado y observaciones; los criterios adicionales se configuran al recibir la plantilla oficial.
5. Cada guardado conserva una versión. Los registros de selección de la 0.9.6 se incorporan tal como existían al migrar. Los cambios que se sobrescribieron antes de la 0.9.6.1 no se pueden reconstruir. Para procesos cerrados antiguos, GH puede clasificarlos desde el historial sin reabrirlos.
6. El análisis de CV puede usar como contexto las calificaciones técnicas que GH autorice. El envío excluye resultados psicotécnicos y anotaciones libres de entrevista. El puntaje del CV sigue basado en su evidencia.
7. En el login, **Recordar mi correo** guarda el correo en el navegador al iniciar sesión correctamente. Un error deja el formulario abierto con lo que se escribió. El favicon GH se muestra en la pestaña. Conciliación se abre desde Empleados cuando hay plazas pendientes de regularizar.

## n8n

- Actualiza el flujo de lectura con `n8n/gh-lectura-cv.json` y conserva el mismo webhook, credencial y URLs de los modelos locales. Verifica que acepte `cv.leer` y `cv.elegible.leer`. Con un CV ficticio, comprueba que el resultado vuelva al lote en el portal. La captura manual queda disponible si el OCR no está operativo.
- Para eventos mínimos, importa **GH · Consulta de evento de Selección**, configura el host interno y la credencial `x-api-key`. Conecta la salida de tu webhook al subflujo siguiendo README.md. Prueba un evento y sus destinatarios antes de establecer `N8N_SELECCION_EVENTOS_MINIMOS=true`. La variable empieza en `false` para que las notificaciones existentes sigan funcionando durante esta transición.

## Pruebas y reversión

Usa los recorridos ELE-01 a UX-01 en PRUEBAS.md. Para revertir después de registrar datos en 0.9.6.1, conserva el respaldo de la nueva base y su volumen antes de restaurar el respaldo de la 0.9.6. La limpieza global de transacciones se bloquea si hay fichas o CV en Elegibles.

Validación local del 08-12-2026 con datos ficticios, PostgreSQL embebido (PGlite) y Edge. Pasaron instalación limpia y actualización desde 0.9.6, ficha técnica precargada y descarga PDF, permisos directos por requisición, versiones de evaluación, clasificación y nueva postulación preservando el CV anterior, consentimiento de contacto, lote con respuesta OCR simulada, intercambio por token, login y filtro en el modal. Quedan la validación en EasyPanel, la ejecución con el OCR real y la transición del flujo de notificaciones.

## Documentos actualizados

- ESTADO.md y PRUEBAS.md registran el alcance y los recorridos críticos.
- README.md documenta el flujo nuevo y su activación.
- UPDATE_0.9.6.1.md acompaña los dos paquetes.

## Comentarios de la entrega

- Pantalla o paso
- Resultado observado
- Ajuste solicitado
