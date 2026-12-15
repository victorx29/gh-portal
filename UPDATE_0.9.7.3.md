# 0.9.7.3 · Notificaciones corporativas

Aplica el ZIP incremental sobre la 0.9.7.2 con respaldo de la base de pruebas. Al desplegar, verifica la migración 027_avisos_grupo.sql.

Configuración › Notificaciones reúne las direcciones de GH, Tecnología y Compras, los eventos activos, la plantilla de invitación y el registro de avisos de toda la instalación. El solicitante y el aprobador se obtienen de cada requisición. La variable {empresa} de la invitación identifica a la empresa de la vacante.

Con una sola configuración anterior o varias equivalentes, la migración las aplica al grupo. Si las reglas difieren, abre la pantalla, consulta las anteriores y guarda la selección corporativa para activar los eventos. Las configuraciones originales se conservan en aviso_config. Revisa los avisos pendientes antes de desplegar porque se validan contra los eventos activos al despachar y pueden cancelarse si están desactivados.

Para probar, guarda una dirección corporativa de Tecnología, activa Recursos por preparar y agrega un equipo en dos requisiciones de empresas diferentes. Verifica ambos avisos en el registro y el mismo destinatario en n8n.
