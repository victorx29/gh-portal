# 0.9.7.4 · Notificaciones por etapa

Respalda la base de pruebas. Copia el contenido del ZIP incremental en la raíz de la 0.9.7.3 conservando las rutas y despliega en pruebas. Comprueba que se aplicó 028_avisos_etapa.sql. La instalación empieza sin reglas nuevas. Los avisos generales siguen independientes. Si activas dos avisos para la misma acción y destinatario, pueden llegar dos correos.

## Configuración

En Configuración › Notificaciones › Agregar regla selecciona la etapa, el destinatario y el plazo. Las reglas son corporativas y se aplican por clave de etapa, incluso si distintas empresas la nombran de forma diferente. Requisiciones aplica por solicitud, Selección por candidatura y Preparación por línea de recurso. Dos equipos en compra pueden generar dos avisos.

Usa 0 para avisar al entrar o de 1 a 365 para esperar ese número de períodos completos de 24 horas. Cada regla genera un aviso por entrada. Para avisar a los 3 y 5 días crea dos reglas. Al salir se cancelan los recordatorios pendientes. Volver a entrar reinicia el plazo. Editar o desactivar una regla cancela sus tareas pendientes y en cola. Los cambios se aplican a futuras entradas.

Los equipos internos admiten envío automático o revisión de GH. Para candidatos la revisión es obligatoria. La ventana se muestra a GH al cargar el portal tras el cambio. Elige Confirmar y notificar, Omitir o Más tarde. Los avisos pendientes quedan en Configuración › Notificaciones. Si hay varios, revisa la lista. Antes del envío se comprueban nuevamente los datos del mensaje. Para candidatos se requiere correo válido, consentimiento y autorización de contacto.

Ejemplo de asunto para candidato

Entrevista para {cargo}

Ejemplo de mensaje

Hola, {nombre_candidato}. Queremos coordinar una entrevista para el cargo de {cargo} en {empresa}. Nuestro equipo de Gestión Humana te contactará para acordar la fecha y la hora.

## n8n

Conserva N8N_WEBHOOK_AVISOS_URL, N8N_API_KEY y PORTAL_URL. Si filtras por tipo en n8n, permite aviso.etapa. El cuerpo incluye id, tipo y payload con para (lista), asunto y texto. El campo url se incluye para destinatarios internos. Usa texto plano y evita envíos repetidos para el mismo id. Un registro enviado indica que el webhook respondió satisfactoriamente. Verifica aparte la entrega de correo.

## Cinco comprobaciones en pruebas

1. Con buzones de prueba, crea una regla para una etapa de Selección y revisa que el modal complete el nombre, el cargo y la empresa. Cierra con Más tarde y verifica que siga pendiente.
2. Confirma el mensaje y verifica en n8n un único evento para ese aviso sin enlace interno. Comprueba que GH regresa al tablero.
3. Omite otro aviso y verifica que la candidatura conserve su nueva etapa sin enviar el mensaje.
4. Crea un recordatorio de un día. Mueve una tarjeta antes del plazo y deja otra en la etapa. Solo la segunda debe generar el recordatorio.
5. Configura una regla de Compras para En compra y cambia un recurso en dos empresas distintas. Verifica el mismo grupo corporativo en ambos eventos.
