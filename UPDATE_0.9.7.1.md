# Portal GH 0.9.7.1 · Cierre de ingresos por cupo

## Instalación sobre 0.9.7

Respalda la base de pruebas y los archivos del expediente. Extrae el ZIP incremental en la carpeta que contiene package.json, conserva las rutas y despliega en EasyPanel con el procedimiento habitual. Verifica la aplicación de 025_cierre_ingresos.sql.

## Flujo

Al llegar a Por ingresar, GH ve la fecha tentativa, los documentos obligatorios faltantes y el acceso al expediente. Al confirmar, se guarda la fecha real y la persona aparece en Selección › Historial de ingresos. Una requisición con cupos pendientes sigue en Selección. Cuando se confirma el último, se consulta desde Pipeline › Historial de ingresos.

La confirmación conserva el vínculo candidato–cupo creado en Preparación. Para candidaturas nuevas que llegan a Por ingresar sin un vínculo previo, se toma el primer cupo libre en orden. Si importa qué equipo corresponde a cada persona, GH debe escoger primero el cupo con Confirmar para preparación de ingreso.

La migración revisa las requisiciones que antes pasaron a Ingreso al reservar cupos. Devuelve a Selección las que tengan incorporaciones pendientes o no presentadas y todavía no estén cubiertas. Conserva los vínculos explícitos. Si un caso antiguo tiene varios posibles cupos sin vincular, GH puede identificar el cupo correcto desde la ficha de la candidatura.

En Preparación, la tarjeta pasa al historial cuando se ha confirmado el ingreso y todos los equipos están asignados, los correos y accesos están habilitados o las líneas fueron retiradas. «Listo para asignar» todavía requiere entrega. Si se registra «No se presentó», se conserva el intento anterior y su historial; el cupo queda libre para otro candidato.

## Cinco pruebas en EasyPanel

1. Con dos cupos en una requisición, vincula cada candidato a su cupo y avanza ambos a Por ingresar. Verifica que sigan pendientes.
2. Configura Contrato como obligatorio en pruebas. Comprueba el bloqueo al confirmar sin él, adjúntalo al expediente y confirma la fecha real del primer ingreso.
3. Revisa el historial individual y el avance de la requisición. Debe figurar un ingreso confirmado de dos. Completa el segundo expediente y confirma el último ingreso.
4. Busca la requisición en el historial. En Preparación, busca por serial un equipo listo para asignar del primer ingreso. Marca Asignado y comprueba su paso al historial cuando todos los recursos estén resueltos.
5. En otra requisición registra No se presentó. Comprueba el historial del intento, los recursos anteriores y la disponibilidad del cupo para reemplazo.
