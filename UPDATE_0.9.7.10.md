# 0.9.7.10 · Entrevista técnica de selección

Base 0.9.7.9. La migración 032 conserva las filas existentes y agrupa las revisiones de la entrevista anterior como un solo registro por candidatura.

## Cambios

- El análisis de CV conserva su rúbrica. La guía técnica usa los requisitos de la requisición y el CV para plantear casos prácticos y aclarar brechas o inconsistencias. El portal valida la referencia y guarda la pregunta y el hallazgo. La descarga con anexo sigue siendo opcional.
- En la ficha de entrevista, «Nueva entrevista» crea una evaluación independiente. «Guardar borrador» permite continuar el mismo registro. «Finalizar evaluación» exige todas las notas y la conclusión, calcula la clasificación en el servidor y guarda la rúbrica, los cortes y la guía usados. GH puede registrar el nombre del entrevistador al transcribir una evaluación. La cuenta que guardó el registro sigue en la auditoría. GH puede corregir una entrevista finalizada con motivo. La corrección crea una revisión del mismo registro.
- El aporte técnico es el promedio de las entrevistas finalizadas multiplicado por el peso de la etapa. Los borradores quedan visibles como pendientes. Las revisiones del mismo registro cuentan una sola vez.
- Los cortes técnicos iniciales son 80, 64 y 50 sobre 100. GH puede cambiarlos en «Formatos de evaluación». Cada entrevista finalizada conserva sus cortes y su resultado. El tablero, la ficha y el resumen usan la configuración integral vigente.
- Se conservaron los controles de acceso de GH y del solicitante autorizado. La calificación de entrevista se registra en el portal. La IA sigue generando un resumen orientativo y el avance conserva las reglas del pipeline. El psicotécnico mantiene su peso reservado.

## Validación antes de desplegar

1. Respalda la base del entorno y ejecuta las migraciones en QA. Verifica que dos revisiones de una entrevista anterior sigan contando una sola vez.
2. Crea tres entrevistas con notas 60, 80 y 100 y un borrador. Con peso técnico de 50 %, verifica promedio 80/100, aporte 40/50 y estado provisional por el borrador.
3. Prueba los cuatro rangos, la validación de notas incompletas, el acceso con un usuario ajeno a la requisición y el historial.
4. Analiza un CV ficticio con el flujo real de n8n. Verifica que la guía evalúe requisitos concretos y pueda descargarse con el PDF. Genera un resumen y comprueba el consolidado.
