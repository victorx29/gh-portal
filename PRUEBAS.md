# PRUEBAS.md — Pruebas de regresión del Portal de Gestión Humana

Lista acumulada de las pruebas críticas de todas las entregas (0.3 a 0.9.5.1), ordenada por módulo. Mientras
el portal no tenga pruebas automáticas, esta lista es la única forma de saber si una versión rompió algo que
antes funcionaba.

## Cómo se usa

- **Humo (H):** en cada entrega, antes de darla por buena. Son pocas y cubren lo que no puede romperse.
- **Completa (C):** en la versión de estabilización, antes de la 1.0 y antes de cualquier migración grande.
- **Automatizar (A):** candidatas a prueba automática en la versión de estabilización.
- Usar siempre **datos ficticios** (unidades, personas y empresas de prueba). Nunca datos del Listado de
  Activos.
- Cada entrega agrega sus pruebas aquí y marca como obsoletas las que dejan de aplicar (no se borran).
- Resultado de cada ejecución en «Registro de ejecuciones», al final.

**Usuarios de prueba necesarios:** superadmin, GH, gerente de una gerencia, director de su dirección
(«Aprueba»), Presidencia y un segundo gerente de otra rama.

---

## 1. Instalación, actualización y arranque

| ID | Prueba | Tipo | Origen |
|---|---|---|---|
| INS-01 | Instalación desde cero en una base vacía: arranca, el log muestra todas las migraciones (001 a la última) y `/health` responde «ok». | H · A | Instrucciones |
| INS-02 | Actualización desde la versión anterior con datos: arranca, el log muestra solo las migraciones nuevas y los datos previos siguen visibles. | H | Instrucciones |
| INS-03 | Arrancar dos veces seguidas: la segunda no aplica ninguna migración. | C · A | 0.3 |
| INS-04 | La zona horaria de la base es `America/Caracas` (o el aviso de permisos aparece en el log). | C | 0.5 |
| INS-05 | Un adjunto subido sobrevive a un redespliegue (volumen persistente de `uploads`). | C | 0.4 |

## 2. Acceso y permisos

| ID | Prueba | Tipo | Origen |
|---|---|---|---|
| SEG-01 | Sin sesión, cualquier página interna redirige a `/login`. | H · A | 0.3 |
| SEG-02 | Un POST sin el token `_csrf` correcto es rechazado. | C · A | 0.3 |
| SEG-03 | Un gerente no puede abrir rutas de Configuración (estructura, plantilla, perfiles, usuarios) aunque escriba la URL: «Solo Gestión Humana». | H · A | 0.5 |
| SEG-04 | Un usuario desactivado no puede entrar. | C · A | 0.3 |
| SEG-08 | GH no puede desactivar a un superadmin ni quitarle roles; nadie retira ni desactiva al último superadmin activo; crear usuario, asignar o retirar rol y activar o desactivar quedan en el historial. | H · A | 0.8.0 |
| SEG-05 | APB no muestra datos de ARO y viceversa (filtros, listas, eventos). Solo aplica cuando exista la instalación ARO. | C | Instrucciones |
| SEG-06 | **(1.0)** Una cuenta del tenant que no está dada de alta en el portal es rechazada con «No tienes acceso» y queda registrado el intento. | H · A | 1.0, pendiente |
| SEG-07 | **(1.0)** Un usuario desactivado en Entra ID no puede entrar al portal. | C | 1.0, pendiente |

## 3. Estructura organizativa

| ID | Prueba | Tipo | Origen |
|---|---|---|---|
| EST-01 | Hacer que una dirección dependa de una de sus gerencias: se rechaza por ciclo. | H · A | 0.5 |
| EST-02 | Cambiar la dependencia de una unidad: se cierra la anterior con fecha de hoy y se abre la nueva; «Ver estructura al» con fecha de ayer muestra la anterior. | C · A | 0.5 |
| EST-03 | Una dependencia no se puede borrar ni modificar después de cerrada (también por fuera del portal, directo en la base). | C · A | 0.5 |
| EST-04 | Una unidad corporativa sin empresas hereda las de su superior; el detalle dice «hereda de su superior …». | C | 0.5.1 |
| EST-05 | Filtro por división en Estructura: incluye los servicios compartidos que atienden a sus empresas. | C | 0.6 |
| EST-06 | Listas de unidades en escalera; el buscador encuentra «admin» y un código (UO-…), conservando los superiores. | C | 0.6.2 |
| EST-07 | Desactivar una unidad con dependientes, puestos, roles o requisiciones en curso: se rechaza y el detalle lista qué falta. | H · A | 0.7.7 |
| EST-08 | Crear una unidad vacía y desactivarla: pide confirmación y se desactiva. | C | 0.7.7 |

## 4. Aprobación

| ID | Prueba | Tipo | Origen |
|---|---|---|---|
| APR-01 | Gerente solicita en su gerencia → aprueba el director de la primera unidad «Aprueba» hacia arriba. | H · A | 0.5 |
| APR-02 | El detalle muestra la foto de la cadena («Gerencia › Dirección (aprobó)»); cambiar luego la estructura no altera la foto. | C · A | 0.5 |
| APR-03 | Unidad aprobadora sin director: la requisición queda «Sin aprobador», se emite `requisicion.sin_aprobador` y avanza al asignar el director. | C | 0.5 |
| APR-04 | Unidad aprobadora inactiva: la requisición queda retenida con el motivo visible para GH y no sube sola. Al reactivarla, el director la recibe. | C · A | 0.7.7 |
| APR-05 | Cargo nuevo: aprueba el director y después Presidencia; reemplazo: solo el director. | H · A | 0.5 |
| APR-06 | Nadie aprueba su propia requisición; GH no puede aprobar. | C · A | 0.3 |
| APR-07 | Devolver exige comentario y vuelve a borrador; rechazar cierra y pide confirmación. | C | 0.4 / 0.7.3 |
| APR-08 | Regla de transición: un director con rol por empresa sigue aprobando si ninguna unidad de la cadena «Aprueba». | C | 0.5 |

## 5. Requisiciones

| ID | Prueba | Tipo | Origen |
|---|---|---|---|
| REQ-01 | Reemplazo: al elegir la unidad aparecen sus plazas; las congeladas y cerradas no aparecen; el cargo sale del puesto. | H | 0.7.2 |
| REQ-02 | Dos requisiciones con la misma plaza: la segunda se rechaza («en proceso con REQ-…»). | H · A | 0.7.2 |
| REQ-03 | Anular un borrador libera su plaza. | C · A | 0.7.2 |
| REQ-04 | Cargo nuevo aprobado por Presidencia crea la plaza (y el puesto si no existía) enlazada a la requisición. | H · A | 0.7.2 |
| REQ-05 | Plaza «Por definir» toma la empresa de la requisición al aprobarse. | C | 0.7.2 |
| REQ-06 | GH cambia la empresa de una requisición aprobada por Presidencia: pide confirmación, cambia también la plaza, la línea de tiempo muestra «CIM → MDV» y la foto de aprobación no cambia. | C | 0.7.2 |
| REQ-07 | El solicitante solo ve perfiles de la empresa y unidad elegidas; el servidor lo valida al guardar. | C · A | 0.6 |
| REQ-08 | La requisición guarda la versión activa del perfil; editar después el perfil no cambia la versión de la requisición. | C · A | 0.6 |
| REQ-09 | Requisición temporal con equipos y accesos: los datos aparecen en el detalle y en la línea de tiempo. | C | 0.4 |
| REQ-10 | Adjuntar un PDF con acentos en el nombre: otro usuario involucrado lo descarga con el nombre correcto. | C | 0.4 / 0.7.1 |
| REQ-11 | Comentarios no editables; la nota interna solo la ve GH. | C · A | 0.4 |
| REQ-12 | Eliminar solo un borrador nunca enviado y sin comentarios; en otro caso, solo anular. | C | 0.4 |

## 6. Plantilla de puestos y plazas

| ID | Prueba | Tipo | Origen |
|---|---|---|---|
| PL-01 | Segundo puesto jefe en la misma unidad: se rechaza. | C · A | 0.7 |
| PL-02 | Excepción de reporte que crea un ciclo: se rechaza. | C · A | 0.7 |
| PL-03 | Plazas con fecha futura salen como proyectadas; con «Plantilla al» en esa fecha, cuentan en el HC. | C · A | 0.7 |
| PL-04 | Congelar y cerrar plazas piden motivo; una plaza cerrada no se modifica. | H · A | 0.7 |
| PL-05 | Puestos y plazas no se pueden borrar, tampoco directo en la base. | C · A | 0.7 |
| PL-06 | Crear un puesto con un cargo que ya existe en la unidad abre ese puesto con «Agregar plazas». | C | 0.7.3 |
| PL-07 | «Nuevo puesto» filtra perfiles por la unidad (su alcance, superiores y generales); «Mostrar perfiles de otras áreas» muestra todos. | C | 0.7.5 |
| PL-08 | Mover un puesto: conserva sus plazas y códigos, queda en el historial; mover un jefe a una unidad con jefe se rechaza. | C | 0.7.6 |
| PL-09 | Línea punteada entre puestos: se crea con motivo, no cambia a quién reporta, no se repite ni apunta a sí misma; cerrada no se modifica. | C · A | 0.7.11 |
| PL-10 | Un puesto con líneas punteadas vigentes no se desactiva sin cerrarlas. | C | 0.7.11 |
| PL-12 | Línea punteada hacia el jefe directo se rechaza, tanto si es jefe por la regla de la unidad como por excepción; hacia otro puesto se acepta. | C · A | 0.7.12 |
| PL-11 | Pasantes, becarios, aprendices y outsourcing no suman al HC de nómina. | C · A | 0.7 / 0.7.3 |

## 7. Perfiles y cargos

| ID | Prueba | Tipo | Origen |
|---|---|---|---|
| PF-01 | Código automático GH-PF-NNN; editar el contenido crea la versión siguiente y la deja activa. | H · A | 0.6 |
| PF-02 | Activar una versión anterior y luego desactivar el perfil: deja de aparecer en el formulario de requisición. | C | 0.6 |
| PF-03 | Las versiones de perfil no se pueden modificar (también directo en la base). | C · A | 0.6 |
| PF-04 | Importar Word: perfiles nuevos; dos documentos con el mismo cargo bloquean hasta renombrar uno en la vista previa; reimportar da «Sin cambios». | C | 0.7.1 |
| PF-05 | Descripción imprimible: «Departamento» y «Reporta a» salen de la plantilla, no del Word; incluye versión y control documental. | C | 0.7.1 |
| PF-06 | Control documental: la fecha de aprobación no puede ser anterior a la de revisión. | C · A | 0.7.1 |
| PF-07 | Filtros: «Activos sin descripción», «Alcance (área)» con y sin dependientes, «General» y «Sin alcance». | C | 0.7.3 / 0.7.4 |
| PF-08 | Nivel jerárquico inexistente en el Excel de perfiles: error por fila. | C | 0.7.8 |
| PF-09 | Perfiles: un Excel descargado (también uno anterior a la 0.7.13) subido sin cambios no crea versiones, aunque una función tenga «;» dentro; editar una función crea una sola versión y deja las demás enteras; una línea escrita a mano «A; B; C» da tres funciones. | H · A | 0.7.13 |
| PF-10 | Descripción de cargo imprimible: el nombre del grupo sale de la base (Configuración › Empresas › Grupo), no del código. | C | 0.8.0 |

## 8. Cargas masivas (estructura, perfiles, plantilla)

| ID | Prueba | Tipo | Origen |
|---|---|---|---|
| CM-01 | Descargar el Excel y subirlo sin cambios: «No hay nada que aplicar» (estructura, perfiles y plantilla). | H · A | 0.5 / 0.6 / 0.7 |
| CM-02 | Un error en una fila bloquea toda la carga; una advertencia no. | C · A | 0.5 |
| CM-03 | La carga se aplica en una sola transacción: si falla a mitad, no queda nada a medias. | C · A | 0.5 |
| CM-04 | Plantilla: menos plazas en el archivo cierra las sobrantes con fecha de hoy; los puestos ausentes del archivo no se tocan. | C · A | 0.7 |
| CM-05 | Plantilla: columna «Funcional de» vacía cierra las líneas punteadas; un Excel antiguo sin esa columna no las toca. | C | 0.7.11 |
| CM-06 | Archivo que no es .xlsx o mayor de 5 MB: se rechaza con mensaje. | C | 0.5 |
| CM-07 | Plantilla: «Funcional de» con una referencia inexistente da error por fila mostrando la referencia como se escribió; hacia el jefe directo, el aplicar se rechaza («apunta a su jefe directo») y no queda nada aplicado. | C | 0.7.12 |

## 9. Diagrama de estructura

| ID | Prueba | Tipo | Origen |
|---|---|---|---|
| DG-01 | «Ver diagrama» carga toda la estructura sin errores. | H | 0.6.1 |
| DG-02 | CIM + MDV muestra la administración compartida una sola vez; el título lleva ambas razones sociales. | C | 0.6.1 / 0.6.4 |
| DG-03 | «Desde la unidad» = Dirección de Contraloría: aparecen las administraciones de los concesionarios con borde punteado. | C | 0.6.1 |
| DG-04 | Tipos a mostrar: ocultar Gerencia conecta las jefaturas a su dirección con línea gris discontinua. | C | 0.6.3 |
| DG-05 | Disposiciones horizontal, compacta y cascada; imprimir sale en una sola hoja con la orientación correcta. | C | 0.6.3 / 0.6.4 |
| DG-06 | «Ver: Cargos»: clic en una caja abre el puesto, no otra área; «Ver: Unidades» abre la unidad. | H | 0.7.9 |
| DG-07 | Modalidades: por defecto solo nómina propia; al marcar Pasante aparecen y el título lo indica. | C | 0.7.3 |
| DG-08 | Niveles jerárquicos: cada nivel es una fila; un cargo con nivel igual o superior a su jefe se marca en naranja punteado. | C | 0.7.8 |
| DG-09 | Modo edición: «+ Cargo que le reporta» crea el cargo y vuelve al diagrama con el mismo zoom y la caja abierta en el panel. | C | 0.7.9 |
| DG-10 | El panel de edición se desplaza hasta el historial en página normal, pantalla completa y móvil. | C | 0.7.10 |
| DG-11 | Filtro por una empresa que solo tiene plazas en una unidad corporativa: la unidad y su puesto aparecen. | C | 0.7 |
| DG-12 | Línea punteada entre dos cajas de la misma fila con otra caja en medio: va por el pasillo de arriba o de abajo, nunca por debajo de la caja intermedia (en Ver: Cargos y Ver: Unidades, las tres disposiciones). | H | 0.7.12 |

## 10. Pipelines y selección

| ID | Prueba | Tipo | Origen |
|---|---|---|---|
| SEL-01 | Pipeline personalizado con columna «Requiere resultado Apto»: GH no puede mover la tarjeta sin registrar el resultado. | C · A | 0.3 |
| SEL-02 | Cambiar la empresa de una requisición a una cuyo pipeline no tiene su etapa: se bloquea. | C | 0.7.2 |
| SEL-03 | El tablero, Pipelines y Selección muestran la razón social, no el nombre comercial. | C | 0.6.1 |
| SEL-04 | Candidato: la cédula es obligatoria; «V-12.345.678» y «12345678» son la misma persona; la misma cédula en la misma requisición se rechaza y en otra reutiliza la ficha y muestra sus postulaciones anteriores. | H · A | 0.8.0 |

## 10b. Ingreso y empleados

| ID | Prueba | Tipo | Origen |
|---|---|---|---|
| ING-01 | Candidato llega a «Ingreso»: queda «por ingresar» en la plaza de la requisición; la ficha del puesto lo muestra. Un segundo candidato a la misma plaza se rechaza. | H · A | 0.8.0 |
| ING-02 | «Confirmar ingreso»: solo GH; fecha futura se rechaza; con la fecha real la persona ocupa la plaza (aparece en la ficha del puesto con su fecha) y sale el evento `ingreso.confirmado` sin cédula. | H · A | 0.8.0 |
| ING-03 | Reemplazo de una plaza ocupada: el nuevo queda «por ingresar», pero no se confirma mientras el ocupante siga activo. | C · A | 0.8.0 |
| ING-04 | «No se presentó» exige motivo y libera la plaza; una relación cerrada no se modifica ni se borra (también en la base). | C · A | 0.8.0 |
| ING-05 | Movimiento interno: un empleado que ingresa a otra plaza deja la anterior como «movido»; nunca hay dos relaciones activas para la misma persona. | C · A | 0.8.0 |
| ING-06 | Plaza «por regularizar»: no se puede pedir su reemplazo ni confirmar un ingreso en ella. | C · A | 0.8.0 |
| LIM-01 | `npm run limpiar -- transacciones` sin `--aplicar` solo muestra; con `--aplicar` exige PERMITIR_LIMPIEZA=si; borra requisiciones, selección e ingresos de selección; no toca estructura, perfiles, plantilla ni usuarios; el historial queda encadenado y registra la limpieza. | C | 0.8.0 |

## 10c. Base de empleados, importación del Listado y organigrama (0.9.0)

| ID | Prueba | Tipo | Origen |
|---|---|---|---|
| EMP-01 | `/empleados`, la ficha y el egreso son solo de GH: un gerente recibe 403 (también por URL directa). | H · A | 0.9.0 |
| EMP-02 | Abrir una ficha registra la consulta (quién y cuándo) y la ficha muestra las últimas consultas. | C · A | 0.9.0 |
| EMP-03 | Búsqueda por cédula con o sin puntos y «V-» encuentra a la persona; por nombre, por coincidencia parcial. | C | 0.9.0 |
| IMP-01 | Importar el Listado: vista previa con resumen, pendientes por estructura y por equivalencia, advertencias; los títulos de sección y los encabezados repetidos de una hoja no son errores; socios y «APB/ARO GROUP» excluidos. | H | 0.9.0 |
| IMP-02 | Aplicar y volver a subir el mismo Listado: «Sin cambios» para todos, nada que aplicar. | H · A | 0.9.0 |
| IMP-03 | Persona sin plaza autorizada: queda en una plaza «por regularizar» (no cuenta en el HC, ⚑ en el diagrama); con plaza libre del mismo cargo, la ocupa. | C · A | 0.9.0 |
| IMP-04 | Equivalencias: descargar (trae lo que falta del último Listado), subir, vista previa, aplicar; unidad o perfil inexistente es error; queda en el historial con el valor anterior. | C | 0.9.0 |
| IMP-05 | Supervisor inmediato: se vincula por nombre cuando es único; si no, se guarda el texto. | C | 0.9.0 |
| REG-01 | Regularizar exige el soporte (quién autorizó) y un perfil con descripción; después cuenta en el HC y admite reemplazo; no se regulariza dos veces; queda en el historial. | H · A | 0.9.0 |
| EGR-01 | Egreso: solo GH; fecha futura, anterior al ingreso o sin tipo se rechazan; la plaza queda libre; el evento `egreso.registrado` no lleva tipo ni motivo; no se egresa dos veces. | H · A | 0.9.0 |
| EGR-02 | Reemplazo pedido con el ocupante activo (preaviso): el ingreso del nuevo se bloquea hasta registrar el egreso; después se confirma. | C · A | 0.9.0 |
| ORG-01 | Diagrama «Ver: Cargos» + «Personas»: nombre de quien ocupa cada plaza, «Vacante», Ocupadas y Vacantes en el título, bloque de control (elaborado, revisado, aprobado) al imprimir. | H | 0.9.0 |
| ORG-02 | `/organigrama`: GH y Presidencia ven todo; director o gerente con rol de empresa, solo las plazas de su empresa; con rol de unidad, solo su rama (una raíz ajena por URL vuelve a la suya); sin rol, aviso. Solo nombre y cargo. | H · A | 0.9.0 |
| ORG-03 | El día del relevo (egreso y nuevo ingreso en la misma fecha) la plaza muestra solo a quien queda. | C | 0.9.0 |
| LIM-02 | `npm run limpiar -- transacciones` también borra análisis de IA y CV; conserva los empleados importados y sus plazas. | C | 0.9.0 |

### Reubicar en otra plaza (0.9.1)

| ID | Prueba | Tipo | Origen |
|---|---|---|---|
| REU-01 | Reubicar es solo de GH: un gerente recibe 403 en el formulario, en «Revisar» y en «Reubicar» (también por URL directa). | H · A | 0.9.1 |
| REU-02 | Corrección a una plaza vacante: «Revisar» no guarda nada; al confirmar, la relación anterior queda «Corregida», la nueva conserva la fecha de ingreso, toma el cargo del perfil de la plaza y la ficha muestra «Corrección desde la plaza …». | H · A | 0.9.1 |
| REU-03 | La plaza «por regularizar» que queda vacía se cierra sola con motivo y sale de «Plazas por regularizar»; una plaza autorizada que queda vacía sigue vigente como vacante. | H · A | 0.9.1 |
| REU-04 | Organigrama (Personas) después de una corrección: la persona aparece solo en la plaza correcta, nunca en la equivocada. | H | 0.9.1 |
| REU-05 | Corrección hacia una plaza ocupada: se intercambian las dos personas; cada una conserva su fecha de ingreso y su supervisor si se elige «Mantener». | C · A | 0.9.1 |
| REU-06 | Traslado: solo a una plaza vacante; fecha obligatoria, no futura y posterior al ingreso; la relación anterior queda «Movido» hasta el día antes; en una fecha anterior al traslado el organigrama la muestra en la plaza anterior. | H · A | 0.9.1 |
| REU-07 | No se ofrece ni se acepta como destino una plaza cerrada, proyectada, congelada, «por regularizar», con requisición abierta o con alguien por ingresar. | C · A | 0.9.1 |
| REU-08 | Empresa: plaza «Por definir» toma la de la persona (aviso informativo); plaza de otra empresa avisa el cambio antes de confirmar. | C | 0.9.1 |
| REU-09 | Una relación corregida o movida no se modifica (la base lo impide) y no se puede reubicar otra vez; el historial registra «reubicar», «reubicado» y el cierre automático de la plaza. | C · A | 0.9.1 |
| REU-10 | Volver a subir el Listado después de una corrección no mueve a la persona: aparece como aviso «ocupa otra plaza o cargo». | C · A | 0.9.1 |

### Plazas, egreso e interfaz (0.9.2)

| ID | Prueba | Tipo | Origen |
|---|---|---|---|
| CNG-01 | Congelar una plaza con ocupante, con alguien por ingresar, con requisición abierta o «por regularizar» se rechaza con el motivo; una vacía se congela y descongela con motivo. El modal de acciones explica por qué no se puede. | H · A | 0.9.2 |
| CNG-02 | Carga masiva de plantilla: pedir más «Congeladas» que plazas vacías da error en la fila y no aplica nada. | C · A | 0.9.2 |
| CNG-03 | Confirmar un ingreso en una plaza congelada se rechaza. | C · A | 0.9.2 |
| EGR-03 | Egreso: sin escribir el nombre, o con otro nombre, se rechaza; mayúsculas, acentos y espacios de más no importan. Con «Congelar la plaza» exige motivo y la plaza queda congelada (si tiene requisición abierta, se rechaza todo). | H · A | 0.9.2 |
| EGR-04 | Anular egreso: solo GH, motivo y nombre obligatorios; la persona vuelve a su plaza con la misma fecha de ingreso; la plaza congelada al egresar se descongela; sale `egreso.anulado` sin cédula; no se anula dos veces ni si otra persona ocupa o tiene por ingresar la plaza, ni con requisición abierta. | H · A | 0.9.2 |
| EGR-05 | La base impide modificar un egreso anulado y, al anular, cambiar otro dato que no sea el estado y los datos de la anulación. | C · A | 0.9.2 |
| PL-13 | Un puesto con todas sus plazas cerradas no se dibuja en el organigrama ni en «Ver: Cargos»; uno que nunca tuvo plazas (Presidente) sí. Desactivar «creado por error» exige motivo y queda en el historial. | H · A | 0.9.2 |
| UI-06 | Acciones de una plaza y «Regularizar» se abren en un modal propio, completas, en escritorio y móvil (nada se corta). | H | 0.9.2 |
| UI-07 | Al guardar desde un modal en una lista filtrada (Plantilla, Empleados, Por regularizar) o desde el diagrama, se vuelve a la misma vista con los mismos filtros y el modal abierto. | H · A | 0.9.2 |
| UI-08 | Al guardar, si tarda, aparece la «O» con «Guardando…» por encima del modal y el botón queda deshabilitado; con «Atrás» del navegador desaparece. | C | 0.9.2 |

### Ficha, campos personalizados, alta manual y conciliación (0.9.3)

| ID | Prueba | Tipo | Origen |
|---|---|---|---|
| FIC-01 | Confirmar ingreso sin fecha de nacimiento, sexo, hijos, nivel académico, título, ubicación o tipo de empleado se rechaza con la lista de lo que falta; «Contratado» exige fin de contrato (también en el navegador); con todo, la ficha queda guardada y la persona ocupa la plaza. | H · A | 0.9.3 |
| FIC-02 | Ubicación y tipo de empleado solo aceptan valores de sus catálogos (Configuración › Ubicaciones y Tipos de empleado); la migración los llena con los valores del Listado importado. | C · A | 0.9.3 |
| FIC-03 | Empleados activos con datos obligatorios faltantes muestran «Ficha incompleta» (lista y ficha) y el filtro «Solo fichas incompletas»; «Editar ficha» permite guardar a medias; el historial registra qué datos se tocaron, sin sus valores. | H · A | 0.9.3 |
| CPE-01 | Campos personalizados: solo GH los crea; tipo lista exige opciones; nombre único entre los activos; no se quitan opciones en uso; el tipo no cambia; desactivar conserva los valores. | C · A | 0.9.3 |
| CPE-02 | Un campo obligatorio del candidato se exige al agregarlo y al guardar sus datos; uno del empleado, al confirmar el ingreso y en el alta manual (no al editar la ficha). | H · A | 0.9.3 |
| CPE-03 | Los campos personalizados no viajan a la IA ni a n8n (tampoco dentro de `candidato_datos` de los eventos de selección). | H · A | 0.9.3 |
| ALT-01 | Alta manual: solo GH; cédula, nombre, fecha no futura, soporte y ficha completa obligatorios; cédula con relación activa se rechaza (usar Reubicar); un egresado reutiliza su ficha; plaza vacante autorizada o, sin ella, plaza «por regularizar» en el puesto; sale `empleado.alta_manual`; un error vuelve al formulario sin perder lo escrito. | H · A | 0.9.3 |
| CNC-01 | Conciliación: lista a quienes están en plazas «por regularizar» con hasta 3 vacantes parecidas de su misma área; «Corregir aquí» abre la revisión de Reubicar y, al confirmar, vuelve a Conciliación. | H | 0.9.3 |
| CNC-02 | Regularizar varias: marcar todas, un soporte; regulariza las que cumplen e informa las que no (perfil sin descripción). | H · A | 0.9.3 |
| CNC-03 | Reubicar a una plaza de otra empresa: la casilla «la plaza toma la empresa de la persona» cambia la empresa de la plaza con motivo en su historial. | C · A | 0.9.3 |
| CNC-04 | Importación: una persona de una empresa sin estructura propia que entra por una equivalencia general aparece como advertencia en la vista previa. | C · A | 0.9.3 |
| PL-14 | Cerrar una plaza con ocupante, ingreso en curso o requisición abierta se rechaza (Acciones lo explica); la carga masiva cierra solo plazas vacías y da error si no alcanzan. | H · A | 0.9.3 |
| UI-09 | Al ir a otra página del portal aparece la «O» con «Cargando…» si tarda; no aparece en descargas de Excel, CV o adjuntos ni en pestañas nuevas. | C | 0.9.3 |
| ORG-04 | La leyenda del organigrama explica ⚑ (por regularizar) y el borde naranja punteado (nivel igual o superior al del jefe). | C | 0.9.3 |

### Expediente documental (0.9.6)

| ID | Prueba | Tipo | Origen |
|---|---|---|---|
| EXP-01 | GH y superadmin pueden abrir el expediente y su configuración. Gerente, Director y Presidencia reciben 403 también mediante URL directa. | H | 0.9.6 |
| EXP-02 | Adjuntar PDF, Word o JPG/PNG; rechazar formatos excluidos, archivos protegidos, tipo falso y archivos que superen el límite. Buscar por nombre, categoría y estado. | H | 0.9.6 |
| EXP-03 | Descarga autenticada y auditada. El archivo no se descarga desde el expediente de otra persona. | H | 0.9.6 |
| EXP-04 | Sustituir, renovar y retirar con motivo y confirmación. Los archivos históricos válidos se descargan. Un archivo retirado se elimina del volumen y deja su registro. | H | 0.9.6 |
| EXP-05 | Marcar una categoría como obligatoria. La confirmación desde Selección queda bloqueada hasta que se carga un documento vigente. | H | 0.9.6 |
| EXP-06 | El CV, adjuntos y evaluaciones de una postulación vinculada aparecen en el expediente. Una postulación ajena se rechaza. | H | 0.9.6 |
| EXP-07 | Configurar un recordatorio de 1 día y un rol. Verificar un solo aviso, con destinatarios activos deduplicados y sin contenido del expediente. | H | 0.9.6 |
| EXP-08 | Actualizar desde 0.9.5.2, comprobar migración 021 y volver a arrancar. Confirmar que la ficha anterior y los archivos se mantienen después del despliegue. | H | 0.9.6 |

Ejecución del 30-11-2026 en PostgreSQL embebido (PGlite) con datos ficticios: flujos principales EXP-01 a EXP-07, instalación limpia y actualización desde el esquema 020 con una ficha previa. Modales comprobados en Edge de escritorio y móvil. Pendiente la parte de EXP-08 en EasyPanel y el envío mediante el flujo real de n8n.

### Elegibles y evaluaciones (0.9.6.1)

| ID | Prueba crítica |
|---|---|
| ELE-01 | Cerrar una candidatura por oferta no aceptada. Conservar su CV, requisición, comentario y versiones de evaluación. Repostular a otra requisición y evitar duplicados en la misma. |
| ELE-02 | Cargar varios CV, simular lectura de un CV incompleto y otro con contacto válido, revisar coincidencias y confirmar las fichas completas sin perder las excepciones. |
| ELE-03 | Un candidato que pidió que no lo contacten queda fuera del selector. Rehabilitarlo solo con autorización expresa de la persona y auditando el motivo. |
| EVA-01 | El solicitante abre y descarga su ficha técnica precargada, guarda una evaluación y consulta sus versiones. Otro solicitante recibe 403. Psicotécnica se consulta solo con GH o superadmin. |
| N8N-02 | Probar el OCR local y un evento mínimo. La misma credencial con un token de otro evento se rechaza. El flujo recibe un destinatario por consulta, sin credenciales, CV o resultados psicotécnicos en el cuerpo de datos. |
| UX-01 | Un error de login conserva correo y clave en el formulario. Al reabrir el login se recuerda solo el correo si se marcó la casilla. Comprobar favicon y que Conciliación quede fuera de Configuración y solo se acceda desde Empleados si hay plazas pendientes. |

## 10d. Postulados con análisis de CV por IA (0.9.0)

| ID | Prueba | Tipo | Origen |
|---|---|---|---|
| ~~IA-01~~ | (Obsoleta en 0.9.4: ver IA-09.) Sin consentimiento registrado no se analiza; el consentimiento exige indicar cómo se obtuvo; retirarlo impide análisis nuevos. | H · A | 0.9.0 |
| ~~IA-02~~ | (Obsoleta en 0.9.4: ver IA-10.) Subir CV: solo GH (un gerente recibe 403 y no se escribe nada en el disco); PDF, Word o texto hasta 5 MB; otro tipo se rechaza; el enlace descarga el archivo. | H · A | 0.9.0 |
| IA-03 | «Analizar con IA»: crea el evento `cv.analizar` sin datos personales; un segundo pedido en curso se rechaza; sin respuesta en 30 minutos vence y se puede pedir de nuevo. | H · A | 0.9.0 |
| IA-04 | API: sin `x-api-key` 401; token equivocado 404; datos del CV con fecha de nacimiento, estado civil y cédula tachados; reglas para el modelo incluidas. | H · A | 0.9.0 |
| IA-05 | Resultado: puntaje fuera de 0–5 o sin resumen → 400; válido → puntaje 0–100 ponderado por la rúbrica; repetido → 409; el análisis no se modifica ni se borra (base). | H · A | 0.9.0 |
| IA-06 | La ficha del postulado muestra puntaje, criterios con evidencia, resumen, brechas, preguntas y alertas, con el aviso de que la IA no decide; la tarjeta muestra «IA n/100». La IA no mueve al postulado. | H | 0.9.0 |
| ~~IA-07~~ | (Obsoleta en 0.9.5: ver IAC-01.) Configuración › Análisis de CV con IA: pesos 0–100 (el servidor rechaza otros valores); al menos una dimensión activa con peso; cada análisis guarda la rúbrica con la que se hizo. | C | 0.9.0 |
| IA-08 | Flujo de n8n importado: con un CV en Word y otro en PDF, el resultado llega al portal; con un PDF escaneado, llega el error «sin texto legible». | H | 0.9.0 |

### Carga masiva de CV, lectura en n8n y número de candidato (0.9.4)

| ID | Prueba | Tipo | Origen |
|---|---|---|---|
| IA-09 | Consentimiento con la casilla «Confirmo haber notificado al postulado sobre el uso de sus datos»; sin marcarla no se registra; retirarlo impide análisis nuevos. | H · A | 0.9.4 |
| IA-10 | Subir un CV (ficha del candidato): solo GH; PDF, Word (.doc, .docx), texto e imagen (JPG, PNG) hasta 5 MB; otro tipo se rechaza; con la lectura configurada, se pide la lectura en n8n. | H · A | 0.9.4 |
| CVL-01 | «Cargar CV» (solo GH, requisición en Selección): sin la casilla de consentimiento no se envía; con varios archivos crea un candidato por CV con su número (REQ-xxxxx-Cnn), nombre provisional sacado del archivo y consentimiento registrado. | H · A | 0.9.4 |
| CVL-02 | En la misma carga, los formatos no admitidos, el mismo archivo dos veces y un CV ya cargado en la requisición se omiten y el aviso dice cuáles y por qué; el resto se carga. Un archivo de más de 5 MB cancela la carga entera con aviso. | H · A | 0.9.4 |
| CVL-03 | Sin `N8N_WEBHOOK_LECTURA_URL` (o sin clave o PORTAL_URL): el modal lo avisa, los candidatos quedan «sin lectura» y no se crean eventos; «Leer el CV» explica que falta configurarla. | C · A | 0.9.4 |
| CVL-04 | Número de candidato: lo asigna la base al crear (alta manual o carga), correlativo por requisición, no se modifica; las candidaturas existentes quedan numeradas por orden de creación. Aparece en la tarjeta, en la ficha y en los eventos (`candidatura_codigo`). | H · A | 0.9.4 |
| CVL-05 | API de lectura (`/api/cv/lectura/:id`): sin clave 401; token equivocado 404; PDF e imagen viajan en base64, Word y texto como texto; respuesta repetida → 409; con «Reintentar lectura» el token anterior deja de valer. | H · A | 0.9.4 |
| CVL-06 | Resultado de la lectura: llena solo los datos vacíos (no pisa lo que escribió GH), quita el nombre provisional, guarda el texto del OCR para el análisis; alertas por nombre, cédula o correo no encontrados, cédula inválida o distinta de la registrada, poco texto y las que manda n8n. | H · A | 0.9.4 |
| CVL-07 | Cruce de cédula: si ya postuló antes, alerta con sus postulaciones y no se une sola; «Unir con la ficha de…» (o «Editar datos» con la casilla) pasa la candidatura y su CV a la ficha anterior, completa sus datos vacíos y el consentimiento; la ficha provisional queda marcada como unida. Si ya está en la misma requisición, alerta «Duplicado» y no se puede unir. Si es empleado activo, alerta de movimiento interno. | H · A | 0.9.4 |
| CVL-08 | «Editar datos del candidato»: nombre (mínimo 3 letras), cédula (6 a 10 dígitos), correo válido; la cédula no se deja vacía una vez registrada ni se cambia si la persona ya tuvo un ingreso. | C · A | 0.9.4 |
| CVL-09 | Un candidato con nombre provisional no pasa a Ingreso (aviso: corregir en «Editar datos»). | H · A | 0.9.4 |
| CVL-10 | Tablero: chips «Leyendo CV…», «La lectura falló», «Nombre provisional», «n alertas»; resumen arriba (leyendo, alertas, fallas, sin cédula); «Marcar alertas como revisadas» quita el chip y las alertas quedan en la ficha. | H | 0.9.4 |
| ~~CVL-11~~ | (Obsoleta en 0.9.5: ver TAB-01.) Con lecturas o análisis en curso, el tablero consulta cada 15 s y muestra «Llegaron resultados nuevos · Actualizar» sin recargar solo. | C | 0.9.4 |
| CVL-12 | «Analizar todos con IA» (con confirmación): pide el análisis de los candidatos activos con CV y consentimiento que no tienen análisis de su CV actual; informa los omitidos con su motivo (sin CV, sin consentimiento, CV leyéndose, ya analizado, análisis en curso); no analiza rechazados ni ingresados. | H · A | 0.9.4 |
| CVL-13 | «Reintentar análisis» (análisis en curso o fallido): el pendiente queda en error «Reintentado por Gestión Humana» y se pide otro; si n8n responde después al anterior, el portal lo rechaza. Mientras el CV se lee, no se pide análisis. | H · A | 0.9.4 |
| CVL-14 | Flujo de n8n `gh-lectura-cv.json` importado: con un PDF, un Word y una imagen, los datos llegan al portal; con el OCR apagado, llega el error y la tarjeta dice «La lectura falló». | H | 0.9.4 | (0.9.5: el flujo llama al modelo local por la API compatible con OpenAI.)
| HIS-01 | Historial: 30 transacciones escribiendo a la vez terminan todas (sin «deadlock») y la cadena de hash queda sin huecos ni bifurcaciones. | C · A | 0.9.4 |

### IA configurable, resumen general y tablero que se actualiza solo (0.9.5)

| ID | Prueba | Tipo | Origen |
|---|---|---|---|
| IAC-01 | Criterios: los activos deben sumar exactamente 100; el contador «Suma de los activos: n de 100» se pone en rojo al salirse y el servidor rechaza guardar; un criterio activo con peso 0 no se acepta; solo GH. | H · A | 0.9.5 |
| IAC-02 | «+ Criterio»: nombre único; sin campo del perfil exige «qué buscamos»; se crea inactivo y con peso 0; «Editar» cambia nombre, campo y descripción sin cambiar la clave; un criterio no se borra (base). | H · A | 0.9.5 |
| IAC-03 | Instrucciones de la IA (análisis y resumen): guardar crea una versión nueva activa con motivo obligatorio; sin cambios o con más de 6000 caracteres no se guarda; «Restaurar el original» crea otra versión con la v1; las versiones se listan y se ven; no se modifican ni se borran (base). | H · A | 0.9.5 |
| IAC-04 | «Ver prompt completo»: reglas firmes primero, luego las instrucciones de GH y el mensaje de datos, con un perfil de EJEMPLO (sin CV real). | H | 0.9.5 |
| IAC-05 | El prompt del análisis lo arma el portal: reglas firmes antes que las instrucciones; cada criterio con su peso, el requisito del perfil o, si no está ligado, «qué busca GH (vale para todos los cargos)»; marca del CV que n8n reemplaza por el texto tachado; el análisis guarda la versión y la ficha dice «Hecho con las instrucciones vN». | H · A | 0.9.5 |
| IAC-06 | Un perfil «Sin descripción» sigue sin analizarse aunque haya criterios generales de GH (la IA no tendría requisitos del cargo). | C · A | 0.9.5 |
| RSG-01 | «Resumen general» (solo GH): tabla al instante con los candidatos activos con análisis listo, ordenados por puntaje, una columna por criterio, brechas y alertas; lista los que no tienen análisis y cuenta los rechazados o ingresados (no se comparan). En móvil la tabla se desplaza de lado. | H · A | 0.9.5 |
| RSG-02 | «Generar resumen con IA» (con confirmación): exige al menos 2 candidatos con análisis listo; uno a la vez por requisición (vence a los 30 min); evento `cv.resumen`; a la IA solo viajan números de candidato y análisis, nunca nombres, cédulas ni correos. | H · A | 0.9.5 |
| RSG-03 | Resultado: aviso fijo «La IA no decide…»; texto comparativo, terna orientativa (máximo 3, solo números de la comparación; otro número → 400), qué verificar y alertas; se guarda con fecha, quién, versión de las instrucciones, modelo y candidatos comparados; los anteriores se ven abajo; repetido → 409; no se borra (base). | H · A | 0.9.5 |
| RSG-04 | Avisos del resumen: análisis con versiones distintas de las instrucciones o de los criterios («no son del todo comparables»); resumen desactualizado si cambiaron los análisis; «la terna no sigue el orden de los puntajes» si deja fuera a alguien con más puntaje. | H · A | 0.9.5 |
| TAB-01 | Tablero de Selección: con lecturas, análisis o un resumen en curso, se actualiza solo cada 10 s sin recargar la página (un modal abierto no se cierra); muestra «Lectura: n de N CV · Análisis con IA: n de N · Generando el resumen general» con la «O» pequeña; cuando llega el resumen, «El resumen general con IA está listo · Ver». | H | 0.9.5 |
| TAB-02 | La «O» pequeña (`.o-mini`) aparece en «Leyendo CV…», «IA en curso», el avance y la ficha; con «reducir movimiento» no gira. | C | 0.9.5 |
| N8N-01 | Flujo `gh-analisis-cv.json` 0.9.5 importado, con tu modelo local: un análisis y un resumen llegan al portal; si el modelo devuelve algo que el portal rechaza (400), la ficha muestra el error en vez de quedar «en curso». | H | 0.9.5 |
| LIM-03 | `npm run limpiar -- transacciones --aplicar` borra también los resúmenes de IA. | C | 0.9.5 |

## 11. Eventos hacia n8n

| ID | Prueba | Tipo | Origen |
|---|---|---|---|
| EV-01 | Enviar una requisición a aprobación: n8n recibe `requisicion.pend_director` con `aprobadores`, `url` y `detalle.perfil.codigo`. | H | 0.5 / 0.6 |
| EV-02 | Con n8n caído, el portal sigue funcionando y los eventos se envían al volver (reintentos hasta 10). | C | 0.3 |
| EV-03 | Cambiar la empresa de una requisición emite `requisicion.empresa_cambiada`; el evento lleva `detalle.plaza`. | C | 0.7.2 |
| EV-04 | Un evento no se envía dos veces con el mismo `id`. | C · A | 0.3 |
| EV-05 | Con `N8N_WEBHOOK_IA_URL` definida, `cv.analizar` va a ese webhook y el resto al general; sin ella, todo al general. | C | 0.9.0 |
| EV-06 | `cv.leer` sale solo hacia `N8N_WEBHOOK_LECTURA_URL`; sin ella espera sin gastar intentos y sale cuando se configura. | C · A | 0.9.4 |

## 12. Interfaz común

| ID | Prueba | Tipo | Origen |
|---|---|---|---|
| UI-01 | Acciones irreversibles piden confirmación con botón rojo; Cancelar o Esc no ejecutan. | H | 0.7.3 |
| UI-02 | Aviso de éxito se cierra solo; el de error queda hasta cerrarlo. | C | 0.7.3 |
| UI-03 | Tema claro y oscuro: todas las pantallas legibles; el diagrama y la descripción de cargo en hoja blanca. | C | 0.6.1 |
| UI-04 | Móvil: menú horizontal, formularios en una columna, tablas como tarjetas, sin desplazamiento lateral del documento. | C | Instrucciones |
| UI-05 | Las pantallas nuevas respetan DESIGN.md (colores por token, componentes existentes). | H | DESIGN.md |

### Diseño visual A + B (0.9.5.1)

| ID | Prueba | Tipo | Origen |
|---|---|---|---|
| VIS-01 | Tema claro y oscuro (botón del menú y preferencia del sistema): textos, botones, chips, avisos, tablas y modales legibles en las pantallas principales; el botón principal azul con texto blanco y el de peligro rojo en los dos temas. | H | 0.9.5.1 |
| VIS-02 | Roboto se carga desde el propio portal (`/fonts/…woff2`, sin pedir nada a Google); con la red cortada, la letra no cambia. | C | 0.9.5.1 |
| VIS-03 | Pantallas reorganizadas siguen funcionando: inicio de sesión; agregar a un catálogo; crear usuario; editar empresa (3 secciones); crear campo personalizado; filtros de perfiles y empleados; criterios e instrucciones de la IA. | H · A | 0.9.5.1 |
| VIS-04 | Menú carbón con el activo marcado en ámbar y el grupo «Administración»; colapsado sigue funcionando; en móvil pasa a barra superior sin el grupo. | H | 0.9.5.1 |
| VIS-05 | Modales: cabecera carbón con borde ámbar, fija al desplazar; «Cerrar» visible y con foco visible. | H | 0.9.5.1 |
| VIS-06 | Impresión del diagrama, del organigrama y de la descripción de cargo: hoja blanca, sin menú ni franja de marca. | C | 0.9.5.1 |

### Bandeja de selección y fase visual 2 (0.9.5.2)

| ID | Prueba | Tipo | Origen |
|---|---|---|---|
| BAN-01 | GH ve «Selección» en el menú (entre Pipeline y Organigrama) y lo marca activo en la bandeja y en el tablero. | H | 0.9.5.2 |
| BAN-02 | La bandeja muestra una caja por requisición en Selección (código, días en la etapa, cargo, razón social · unidad, ingresos de plazas con barra, candidatos activos, «IA n de N», en curso, alertas y etapas); una requisición en aprobación u otra etapa no sale. | H · A | 0.9.5.2 |
| BAN-03 | «Resumen general» abre el modal del resumen; «Abrir tablero» lleva al tablero; «← Selección» del tablero vuelve a la bandeja. | H | 0.9.5.2 |
| BAN-04 | Gerente, director y Presidencia no ven «Selección» y `/seleccion` responde 403. | H · A | 0.9.5.2 |
| BAN-05 | Sin requisiciones en Selección, la bandeja muestra el estado vacío con la explicación. | C | 0.9.5.2 |
| VIS-07 | Botones por su lugar: en encabezados de página, cajas, filas de acciones, filtros y secciones, el botón sin papel explícito sale secundario (fondo azul suave); Cancelar/Cerrar discreto; el principal sigue azul. En claro y oscuro. | H | 0.9.5.2 |
| VIS-08 | Ficha del candidato en cajas, en este orden: Datos, Lectura del CV, CV y consentimiento, Análisis con IA, Datos adicionales, Ingreso, registro de la etapa, Decisión. Con nombre provisional o sin cédula, «Editar datos del candidato» viene abierto. | H | 0.9.5.2 |
| VIS-09 | Desde la ficha reorganizada siguen funcionando: guardar datos, marcar alertas revisadas, volver a leer, consentimiento, subir CV, analizar / reintentar, avanzar de etapa, confirmar ingreso y «no se presentó». | H · A | 0.9.5.2 |
| VIS-10 | «Rechazar la candidatura» está dentro de un desplegable en la caja de decisión; sin motivo no se envía; con motivo, rechaza y avisa. | H | 0.9.5.2 |
| VIS-11 | «Nuevo candidato» (Identificación, Contacto, Datos adicionales) y «Cargar CV» (Archivos, Consentimiento) en secciones numeradas; agregan y cargan como antes. | H | 0.9.5.2 |
| VIS-12 | Formulario de requisición en 6 secciones (Cargo, Requisitos, Contratación, Equipos, Accesos y correo, Justificación); guardar borrador y editar funcionan; las secciones que dependen del tipo siguen apareciendo y ocultándose. | H | 0.9.5.2 |
| VIS-13 | Detalle de requisición: caja «Datos de la requisición»; el aprobador ve «Tu decisión» en caja ámbar (Aprobar, Devolver, Rechazar con confirmación); barra de acciones al pie solo si hay acciones; «Cancelar la requisición» en un desplegable. | H | 0.9.5.2 |
| VIS-14 | Resumen general en dos cajas (Comparativo con su conteo; Resumen y terna de la IA); escritorio y móvil. | C | 0.9.5.2 |

## Obsoletas

| ID | Prueba | Motivo |
|---|---|---|
| — | Elegir el número de plazas en la requisición (0.4–0.7.1). | Desde la 0.7.2, una plaza por requisición. |
| IA-01 | El consentimiento exige indicar cómo se obtuvo (0.9.0). | Desde la 0.9.4, una casilla de confirmación (IA-09). |
| IA-02 | Subir CV: PDF, .docx o texto (0.9.0). | Desde la 0.9.4 también .doc e imágenes (IA-10). |
| IA-07 | Pesos de 0 a 100 sin exigir suma (0.9.0). | Desde la 0.9.5 los activos suman exactamente 100 (IAC-01). |
| CVL-11 | Aviso «Llegaron resultados nuevos · Actualizar» (0.9.4). | Desde la 0.9.5 el tablero se actualiza solo (TAB-01). |

---

## Registro de ejecuciones

| Versión | Fecha | Tipo (H/C) | Resultado | Fallos (ID) | Quién |
|---|---|---|---|---|---|
| 0.7.11 | 17-11-2026 | H + críticas 0.7.11 + PL-09/10, CM-05 | Pasa con 1 fallo y 2 ajustes (corregidos en 0.7.12). Probado: INS-01/02/03, SEG-01/03, APR-01/02/05/06, REQ-02/04, PL-05/09/10, CM-01 (las tres cargas), CM-05, DG-01/06/10, UI-01/03/04. No probado: EasyPanel, n8n, imprimir/PDF, imagen, Safari. | Línea punteada bajo otra caja (DG-12); punteada hacia el jefe por regla aceptada (PL-12); referencia en minúsculas en el error (CM-07) | Claude (entorno aislado, PostgreSQL 16) |
| 0.7.12 | 18-11-2026 | H + críticas 0.7.11 y 0.7.12 | Pasa. INS-01, INS-02 (0.7.11 → 0.7.12 sin migraciones), SEG-01/03, APR-01/02/05/06, REQ-02/04, EV-01 (con PORTAL_URL), PL-05/09/10/12, CM-01, CM-03, CM-05, CM-07, DG-01/06/12 (tres disposiciones, escritorio y móvil), sin errores JS. No probado: EasyPanel, envío real a n8n, imprimir/PDF, imagen, Safari. | — | Claude (entorno aislado, PostgreSQL 16) |
| 0.7.13 | 19-11-2026 | PF-09, CM-01 (perfiles) con la base copiada de EasyPanel + carga de organigramas | Pasa. Instalación desde cero (12 migraciones) y actualización sin migraciones; PF-04 (Word, vista previa); carga de organigramas aplicada en la copia: 214 plazas, 0 cierres. No probado: EasyPanel, formulario de perfil con una sola línea que lleva «;». | — | Claude (entorno aislado, PostgreSQL 16) |
| 0.8.0 | 20-11-2026 | H + nuevas (SEG-08, SEL-04, ING-01 a 06, LIM-01, PF-10) | Pasa. Copia de la base de EasyPanel con los Excel de organigramas cargados: migración 013 sin errores, limpieza de prueba (5 requisiciones, 3 candidatos, 1 ingreso, avisos) con historial encadenado intacto, flujo completo de ingreso; instalación desde cero (13 migraciones); humo 0.7.12 sin regresiones; escritorio y móvil sin errores JS. No probado: EasyPanel, envío real a n8n. | — | Claude (entorno aislado, PostgreSQL 16) |
| 0.9.0 | 20-11-2026 | H + nuevas (EMP, IMP, REG, EGR, ORG, LIM-02, IA-01 a 07, EV-05) | Pasa. Copia de la base de EasyPanel (0.8.0) → migraciones 014 y 015 sin errores; importación del Listado real en la copia (252 personas, 66 por regularizar, 106 pendientes, idempotente); 50 pruebas de servicio, 38 de pantallas (escritorio y móvil, sin errores JS), 5 de alcance del organigrama, 3 de seguridad; código de los nodos de n8n probado fuera de n8n; envío de eventos a dos webhooks simulados (cv.* al de IA, el resto al general). Instalación desde cero (15 migraciones). Regresión: 0.8.0 (23/23) por la ruta de actualización, 0.7.12 (18/18) y humo de requisiciones en instalación nueva. No probado: EasyPanel, n8n real con un modelo (IA-08), imprimir/PDF, Safari. | — | Claude (entorno aislado, PostgreSQL 16) |
| 0.9.1 | 23-11-2026 | Nuevas REU-01 a 10 + INS-01/02 + LIM-01 | Pasa. Base 0.9.0 con estructura de Tecnología y un Listado FICTICIOS cargados con el código 0.9.0 → migración 016 sin errores; 16 pruebas de servicio (ruta de actualización e instalación desde cero, 16 migraciones); pantallas en escritorio y móvil (corrección, intercambio, traslado con supervisor sugerido, error sin fecha), sin errores JS. `limpiar -- transacciones` se detiene si hay traslados reales. No probado: la base real de EasyPanel (no hubo volcado), EasyPanel, Safari. | — | Claude (entorno aislado, PostgreSQL 16) |
| 0.9.2 | 23-11-2026 | Nuevas CNG, EGR-03 a 05, PL-13, UI-06 a 08 + regresión REU (0.9.1) + INS-01/02 | Pasa. Base 0.9.1 con datos ficticios → migración 017 sin errores; 13 pruebas de servicio; regresión 0.9.1 (16/16) por la ruta 0.9.0 → 0.9.2 y en instalación desde cero (17 migraciones); pantallas en escritorio y móvil (acciones de plaza, egreso con nombre, anular, regularizar, «O» de carga en claro y oscuro, volver a la vista en Plantilla y en el diagrama), sin errores JS. No probado: EasyPanel, envío real de `egreso.anulado` a n8n, restaurar la posición de desplazamiento, «Atrás» con la «O» puesta, anular con requisición abierta, Safari. | — | Claude (entorno aislado, PostgreSQL 16) |
| 0.9.3 | 23-11-2026 | Nuevas FIC, CPE, ALT, CNC, PL-14, UI-09, ORG-04 + regresión 0.9.2 (13/13) y 0.9.1 (16/16) + INS-01/02 | Pasa. 14 pruebas de servicio; flujo completo con datos ficticios (requisición → aprobación → selección → candidato con campo obligatorio → ingreso con ficha completa); rutas 0.9.0 → 0.9.3 y 0.9.1 → 0.9.3 e instalación desde cero (18 migraciones); pantallas en escritorio y móvil (campos personalizados, confirmar ingreso, ficha incompleta y edición, alta manual con error que conserva datos, regularizar varias, conciliación con «Corregir aquí», leyenda, «O» al navegar y no en descargas), sin errores JS. Corregido en la revisión: los eventos de selección llevaban todos los datos del candidato (ahora sin campos personalizados). No probado: EasyPanel, n8n real, Safari. | — | Claude (entorno aislado, PostgreSQL 16 y Chromium) |
| 0.9.4 | 24-11-2026 | Nuevas IA-09/10, CVL-01 a 13, EV-06, HIS-01 + regresión 0.9.3 (14/14), 0.9.2 (13/13), 0.9.1 (16/16) + INS-01/02 | Pasa. 15 pruebas de servicio con PostgreSQL 16; ruta 0.9.3 → 0.9.4 (migración 019), ruta 0.9.0 → 0.9.4 e instalación desde cero (19 migraciones); flujo completo en Chromium con un n8n simulado por HTTP (carga de 6 CV + 1 formato no admitido, lecturas en paralelo, alertas, lectura fallida y reintento, «Analizar todos», «Reintentar análisis», aviso de resultados nuevos), escritorio y móvil, sin errores JS; nodos de código de `gh-lectura-cv.json` probados fuera de n8n. Encontrado y corregido: deadlock del historial con escrituras en paralelo (HIS-01). No probado: EasyPanel, n8n real con Mistral OCR y el modelo local (CVL-14), Safari. | — | Claude (entorno aislado, PostgreSQL 16) |
| 0.9.5 | 24-11-2026 | Nuevas IAC-01 a 06, RSG-01 a 04, TAB-01/02, LIM-03 + regresión 0.9.4 (15/15), 0.9.3 (14/14), 0.9.2 (13/13), 0.9.1 (16/16), HIS-01 + INS-01/02 | Pasa. 11 pruebas de servicio con PostgreSQL 16; ruta 0.9.3 → 0.9.5 (migraciones 019 y 020) e instalación desde cero (20 migraciones); flujo completo en Chromium con un n8n simulado por HTTP con el contrato 0.9.5 (criterio nuevo y pesos, versión nueva de las instrucciones, carga de 5 CV, tablero que se actualiza solo durante la lectura, el análisis y el resumen, terna con avisos), escritorio y móvil, sin errores JS; nodos de código de los dos flujos de n8n probados fuera de n8n. No probado: EasyPanel, n8n real con tu modelo y tu OCR (N8N-01, CVL-14), Safari. | — | Claude (entorno aislado, PostgreSQL 16) |
| 0.9.5.1 | 24-11-2026 | Nuevas VIS-01 a 06 + flujo 0.9.5 (TAB-01, RSG, IAC) en el navegador | Pasa. Sin cambios de servicios ni de base. 67 vistas compiladas; 19 pantallas y 4 modales revisados en claro y oscuro (1366 px) y 6 en móvil (390 px), sin errores de consola ni respuestas 500; formularios reorganizados probados (catálogo, usuario, empresa, campo, filtros, tema); flujo completo 0.9.5 repetido con el diseño nuevo (criterios, instrucciones, carga de CV, tablero que se actualiza solo, resumen). No probado: impresión (VIS-06), Safari, EasyPanel. | — | Claude (entorno aislado, PostgreSQL 16) |
| 0.9.5.2 | 24-11-2026 | Nuevas BAN-01 a 04, VIS-07 a 14 + regresión 0.9.5 (11/11), 0.9.4 (15/15), 0.9.3 (14/14), 0.9.2 (13/13), HIS-01 + INS-01/02 | Pasa. Sin migración ni cambio de base; un servicio nuevo de solo lectura (bandeja). 24 pruebas de pantalla en Chromium con PostgreSQL 16 y n8n simulado (GH, gerente y director): bandeja y menú, permisos 403, ficha del candidato reorganizada (guardar datos, alertas, rechazar con y sin motivo, avanzar), nuevo candidato, carga de CV, requisición en 6 secciones con borrador guardado, aprobación desde «Tu decisión»; mismos campos y acciones que la 0.9.5.1 en las 8 vistas tocadas (comparación automática); 12 pantallas y modales en claro, oscuro y móvil, sin errores de consola ni respuestas 500; 23 pantallas de la 0.9.5.1 repasadas con las reglas nuevas de botones. Instalación desde cero (20 migraciones) y arranque. REU (0.9.1): no se encontró su base ficticia original; da el mismo resultado con el código 0.9.5.1 y el 0.9.5.2 (la entrega no toca empleados). No probado: EasyPanel, Safari, impresión, confirmar ingreso desde la ficha nueva (VIS-09, parcial). | — | Claude (entorno aislado, PostgreSQL 16) |

## Pruebas críticas de 0.9.6.2

1. **Requisición e IA.** Crea una vacante con Oracle como indispensable y MariaDB como deseable. Analiza un CV autorizado y revisa la evidencia por línea. Cambia el peso de la requisición a 60 %, repite el análisis y verifica que el anterior conserva 70 %. Restablece el peso deseado.
2. **Aprobaciones y cupos.** Solicita dos pasantes con justificación. El director del área debe poder aprobarlos sin Presidencia. Intenta incorporar una tercera persona. Comprueba que la plantilla oficial conserve su cantidad de plazas y usa el filtro de formación del organigrama. Una plaza nueva de nómina sí requiere Presidencia.
3. **Traslado y tarjetas.** Postula a una persona activa a otra plaza de la misma empresa y dirección. Cancela el avance desde la tarjeta y confirma que conserva la etapa. Avanza hasta Pendiente de traslado y verifica que solo GH o superadmin pueden confirmar el movimiento, con un único vínculo activo.
4. **Entrevista.** Como solicitante de la requisición, descarga el PDF con y sin preguntas. Revisa la segunda página y el historial. Adjunta el escaneo y registra las notas. Comprueba que otro solicitante carezca de acceso y que la psicotécnica esté reservada a GH.
5. **Elegibles y ficha.** Configura T.S.U. y tres años como mínimos, valida un CV inferior y otro que cumpla. Desde Empleados, filtra, abre la ficha, recorta y guarda una foto. Comprueba las dos antigüedades, los documentos y el regreso al listado filtrado.
