# 0.9.7.9 · Evaluación integral de selección

Aplica el ZIP sobre la 0.9.7.8. El despliegue debe ejecutar la migración 031_evaluacion_integral.sql.

## Puntuación

En Configuración › Elegibles › Formatos de evaluación, Gestión Humana puede cambiar los pesos del proceso y el mínimo de referencia. Los valores iniciales son CV 30 %, entrevista 50 %, psicotécnico 20 % y mínimo 70/100. Los tres pesos deben sumar 100 %. El mínimo muestra un aviso al completar la evaluación y el avance sigue bajo control de Gestión Humana.

La entrevista usa su propia rúbrica. Los criterios iniciales suman 60 % técnico y 40 % conductual. La calificación ponderada sobre 5 se convierte a una nota sobre 100 para calcular el aporte. Una entrevista que sigue pendiente, o una evaluación anterior que carece de la rúbrica ponderada, queda pendiente de nota integral. El registro psicotécnico se muestra y su peso queda reservado hasta que GH defina cómo puntuarlo.

La revisión 01 del PDF se identifica como propuesta de GH. Mantiene Edad como espacio en blanco, Expectativa salarial como campo del formato y las firmas para uso impreso. Las preguntas sugeridas por IA se pueden incluir en un anexo opcional. El PDF y las evaluaciones históricas conservan su formato anterior. Una entrevista abierta puede usar la rúbrica nueva mediante Evaluar con la rúbrica vigente, que guarda otra versión de la evaluación.

## Resumen de selección

El resumen muestra el avance por etapa y los puntos de cada candidato. Generar un nuevo resumen guarda la etapa, las evaluaciones disponibles y la versión de la rúbrica de ese momento. El resumen compara esos datos con la versión anterior y conserva la terna y el historial. El trabajo sigue saliendo por el evento cv.resumen con la misma forma de petición a n8n.

La comparación de IA usa códigos de candidatura. De las evaluaciones humanas comparte el resultado registrado y la nota disponible. Los comentarios, la expectativa salarial y los documentos de evaluación permanecen en el portal.

## Pruebas en el entorno de QA

1. Intenta guardar pesos que sumen 120 %. El portal debe rechazar el cambio. Guarda después los pesos aprobados.
2. Registra una entrevista de prueba, revisa su aporte en la ficha y descarga el PDF con preguntas sugeridas.
3. Genera un resumen, mueve o evalúa una candidatura y genera otro. Comprueba los cambios, el historial y la terna con el flujo real de n8n.
