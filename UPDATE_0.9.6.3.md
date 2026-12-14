# Portal GH 0.9.6.3 · Correcciones de selección

## Aplicación en pruebas

Sobre una copia de la 0.9.6.2, extrae el ZIP incremental donde se encuentra package.json, conserva sus rutas y despliega en EasyPanel con el procedimiento habitual. El ZIP completo incluye el directorio gh-portal. Esta actualización utiliza las migraciones y el flujo n8n de la 0.9.6.2. El flujo estándar envía al modelo el mensaje que prepara el portal y devuelve el JSON completo.

## Qué cambia para GH

- Configuración muestra el aporte del perfil al cambiar el porcentaje de la requisición. La ayuda de «Qué buscamos» explica dónde registrar la evidencia y las equivalencias autorizadas.
- Si la requisición especifica grado, Educación del perfil acompaña esa fila como contexto. La ficha muestra la procedencia compartida y avisa cuando las formulaciones difieren. Las reglas educativas que escribió GH acompañan el análisis. El portal reconoce T.S.U., TSU y Técnico Superior Universitario. En los demás temas combina coincidencias textuales normalizadas. Requisitos que necesitan interpretación se contrastan en el análisis.
- Los pesos del perfil se reparten entre sus criterios independientes. Si solo queda una fuente aplicable, concentra el 100 %. Al elegir 0 % requisición con criterios de perfil disponibles, solo puntúa el perfil. Cada nuevo análisis conserva sus entradas.
- Cada pregunta de los análisis nuevos identifica el criterio y su porcentaje efectivo. El modelo recibe las tareas de la vacante y la trayectoria del CV para formular preguntas. El portal ordena las sugerencias usando el peso multiplicado por los puntos que faltan para llegar a cinco. Las preguntas y fortalezas aparecen desplegadas. El solicitante puede incluir las preguntas en el PDF y en el expediente con el flujo de descarga habitual.
- Avanzar y Rechazar se presentan juntos. El rechazo abre un modal para registrar clasificación y motivo, seguido de confirmación. Los selectores de archivo comparten estilo en los formularios de carga individual y por lote.

## Cinco pruebas de aceptación

1. En Configuración de IA, cambia el valor de 70 a 60. El ejemplo debe mostrar 40 puntos para el perfil y 8 para un criterio del 20 %. Verifica el margen y restablece la ponderación deseada.
2. En una vacante con grado T.S.U. y educación en el perfil, pide un análisis nuevo. Verifica una sola calificación académica, la evidencia del CV, la procedencia y la suma de pesos. Repite con grados distintos y revisa la alerta con GH.
3. Con el modelo local, verifica que cada pregunta apunte a una experiencia o brecha concreta, que el porcentaje corresponda al criterio y que fortalezas y preguntas estén abiertas. Descarga como solicitante con y sin preguntas.
4. En una candidatura activa, abre Rechazar. Cancela y verifica la etapa. Con una segunda candidatura de prueba registra un motivo y confirma. Revisa su historial y clasificación.
5. En tema claro y oscuro, elige un CV individual y varios CV en lote, comprueba el nombre o la cantidad y realiza la carga. Repite con un documento de expediente y comprueba los límites de archivo habituales.
