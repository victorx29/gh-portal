# 0.9.7.7 · Selección desde Postulados

Descomprime los archivos del ZIP incremental en la raíz de la versión 0.9.7.5. Aplica la migración 030_postulados_notificacion.sql primero en el entorno de pruebas.

## Flujo

- Toda candidatura nueva entra en Postulados. Desde ahí GH puede leer los CV, analizar con IA y consultar el resumen general. Para avanzar sin un análisis listo, GH debe confirmarlo.
- La migración mueve a Postulados las candidaturas activas que estaban en Seleccionado como etapa inicial y carecen de un avance explícito registrado a esa etapa. Registra el ajuste de cada candidatura y no genera avisos por la migración.
- En Configuración › Notificaciones, edita o crea la regla de la etapa con destinatario Candidato. Usa 0 días para ofrecer el aviso en el modal del movimiento. Elige correo, WhatsApp, ambos o sin notificación. Si habilitas WhatsApp, configura su texto. Las reglas con plazo positivo quedan disponibles al vencer el plazo.
- GH elige si notificar al mover o cerrar la candidatura. Puede editar los textos y completar la cita. Los datos de cita se guardan aparte cuando se selecciona WhatsApp. El botón Notificar al candidato permite retomar el aviso pendiente de la etapa actual.
- Para enviar un aviso desde el modal se requiere correo en la ficha. Si se elige WhatsApp y falta el número, el portal lo solicita y lo guarda en la ficha.

## n8n y verificación

Correo por etapa usa aviso.etapa con payload.para, payload.asunto y payload.texto. WhatsApp usa aviso.whatsapp con payload.telefono y payload.texto. La recepción de n8n se distingue de la entrega por el proveedor.

Prueba con correo y teléfono de ensayo. Carga una candidatura, confirma que queda en Postulados y verifica que cancelar no la mueva. Avanza sin IA y sin notificar, luego abre el aviso desde la ficha. Prueba también un cambio con ambos canales y comprueba el texto en el webhook. Prueba el cierre con un motivo y verifica que la requisición siga abierta.
