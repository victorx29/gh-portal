# Portal GH 0.9.7.2 · Notificaciones

## Puesta en marcha

1. Respalda la base de pruebas, aplica el ZIP sobre 0.9.7.1 y verifica la migración 026_notificaciones.sql al desplegar.
2. En EasyPanel configura PORTAL_URL con el origen HTTPS del portal, N8N_WEBHOOK_AVISOS_URL con la URL HTTPS del webhook de correo y N8N_API_KEY como secreto compartido. El webhook es independiente del general y de los flujos de CV.
3. En n8n crea un receptor POST con autenticación de cabecera x-api-key. Procesa solo tipos aviso.*. Guarda el id por instalación y por destinatario para evitar correos duplicados al reintentar. Envía el texto como texto plano y agrega el enlace solo si existe. Si hay varios destinatarios, procesa individualmente cada dirección. Responde 2xx cuando el flujo acepte el aviso. El portal registra esa aceptación, con hasta diez intentos para errores de transporte.
4. En Configuración › Notificaciones elige la empresa, registra los correos de área, revisa la plantilla y activa los eventos deseados. El estado inicial es desactivado. Comprueba que el flujo general antiguo no duplique envíos para esos eventos. Mantén los avisos de vencimiento en Configuración › Expediente y en el flujo general.
5. Para probar usa cuentas controladas y verifica los últimos avisos en el portal y la ejecución en n8n. Configura el webhook antes de habilitar eventos para evitar acumular correos pendientes.

## Ejemplo de entrada al webhook

```json
{
  "id": "1002",
  "tipo": "aviso.entrevista",
  "payload": {
    "para": ["solicitante@example.test"],
    "asunto": "Entrevista técnica pendiente · REQ-00004",
    "texto": "Accede al Portal GH con tus credenciales para consultar el detalle.",
    "url": "https://portal.example.test/candidaturas/42/evaluaciones/entrevista_tecnica"
  }
}
```

Tipos internos: aviso.aprobacion, aviso.aprobado, aviso.devuelta, aviso.rechazada, aviso.entrevista, aviso.evaluacion, aviso.preparar, aviso.comprar, aviso.comprado, aviso.fecha, aviso.ingreso y aviso.cancelado. La invitación externa usa aviso.invitacion y omite url.

## Pruebas en EasyPanel

- Envía una requisición al director y aprueba. Revisa los correos del aprobador y los del solicitante y GH.
- Carga varios CV. Avanza uno a Entrevista técnica con la casilla desmarcada. El solicitante debe poder abrir la evaluación mediante el enlace y su sesión.
- Revisa la vista previa desde Notificar. Prueba una invitación con consentimiento y trata de repetirla. Comprueba el bloqueo de No contactar.
- Registra la evaluación técnica y verifica el aviso a GH. Cambia un equipo a En compra y luego confirma la compra para avisar a Tecnología.
- Comprueba la separación por empresa y los reintentos con un receptor de pruebas. No incluyas adjuntos en el flujo del correo.
