# 0.9.7.5 · Correo y WhatsApp desde el portal

Aplica el ZIP incremental sobre la 0.9.7.4 en pruebas. Conserva las rutas y comprueba la migración 029_aviso_whatsapp.sql. Las reglas existentes mantienen su correo. Agrega una plantilla de WhatsApp en la regla de una etapa de Selección cuyo destinatario sea Candidato para habilitar el segundo canal.

## Configuración y uso

1. En Configuración › Notificaciones agrega las sedes habituales con dirección, mapa y contacto.
2. En la regla de la etapa escribe el correo general y, si corresponde, una plantilla de WhatsApp. Ambas aceptan {nombre_candidato}, {cargo}, {empresa} y {etapa}.
3. Al revisar el aviso modifica el asunto o el correo si hace falta. Abre WhatsApp para incluirlo. El teléfono viene de la ficha guardada al procesar el CV. GH puede corregirlo en la ficha si falta o es inválido. Los celulares venezolanos con formato 04 se convierten a +58. Para otros países registra el prefijo internacional.
4. Selecciona una sede y pulsa Agregar datos al mensaje. Fecha, hora, dirección, enlaces y contacto son opcionales. GH puede editar el texto completo antes de confirmarlo.
5. Envía el correo, envía por ambos medios o guarda WhatsApp como borrador. Retoma los borradores en Configuración › Notificaciones. Confirmar solo WhatsApp deja el correo pendiente. Si se cambia la regla usada para un borrador, se invalida ese borrador.

## n8n

Configura las ramas en el webhook existente de avisos (N8N_WEBHOOK_AVISOS_URL). Para saber si debes aplicar una conversión adicional, usa el formato que requiere tu API de WhatsApp.

- Correo por etapa. body.tipo = aviso.etapa. Los campos son body.payload.para, body.payload.asunto y body.payload.texto.
- WhatsApp. body.tipo = aviso.whatsapp. Los campos son body.payload.telefono (internacional con +) y body.payload.texto. body.payload.canal contiene whatsapp.
- Los reintentos mantienen body.id. Usa ese ID para evitar mensajes duplicados. Una respuesta exitosa del webhook confirma la recepción por n8n. La entrega final depende de la API de WhatsApp o del servicio de correo.

## Prueba en EasyPanel y n8n

Usa un correo y un número de prueba. Carga un CV y comprueba que aparezca su teléfono. Configura la plantilla y una sede. Avanza a la etapa, edita el correo, agrega los datos de la sede y guarda WhatsApp como borrador. Comprueba el correo y retoma el borrador. Envía el WhatsApp y verifica el texto en la ejecución de n8n y en el teléfono. Repite con una ficha sin teléfono para verificar que el correo sigue disponible.
