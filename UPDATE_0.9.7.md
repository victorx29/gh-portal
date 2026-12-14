# Portal GH 0.9.7 · Preparación de ingresos

## Instalación en pruebas

Haz un respaldo de la base de pruebas y aplica el ZIP incremental sobre la carpeta de la versión 0.9.6.4 que contiene package.json. Conserva la estructura de carpetas. Despliega con el procedimiento habitual y verifica que el arranque registre la migración 024_preparacion.sql. El ZIP completo contiene el proyecto bajo gh-portal/.

La migración incorpora los cupos de requisiciones aprobadas que siguen en curso, incluidas las que ya están en Selección. Copia por cupo los equipos, accesos y correo solicitados. GH completa la fecha tentativa, la sede y la vinculación de cada candidato desde Selección.

## Permisos

En Configuración › Usuarios y roles, el superadmin abre «Permisos de preparación». Puede aplicar el perfil inicial de GH, Tecnología o Compras. Para ajustar las acciones elige «Guardar las casillas seleccionadas». Los permisos del tablero tienen alcance de grupo. Para una cuenta dedicada a Compras o Tecnología basta con asignar estos permisos. Las cuentas que ya tienen otros roles conservan el acceso correspondiente. GH tiene acceso inicial al tablero y confirma candidatos. El superadmin tiene acceso completo.

## Cinco pruebas para EasyPanel

1. Abre una requisición con dos cupos ya en Selección y aprueba otra de prueba. Comprueba que cada cupo tiene su tarjeta y sus recursos. Avanzar la requisición debe conservar las tarjetas.
2. Desde la tarjeta de selección confirma una persona para el primer cupo, indica sede y fecha tentativa. Comprueba el contador en Preparación y que el segundo cupo siga sin nombre.
3. Con Compras, registra el número ERP, confirma la compra y comenta la línea. Comenta también la requisición y comprueba que este segundo comentario figura en ambos cupos. Verifica que la cuenta exclusiva de Compras solo acceda a Preparación.
4. Con Tecnología, habilita el correo y asigna un equipo con serial al candidato confirmado. Busca la tarjeta por serial y por ERP. Intenta usar el mismo serial en un segundo recurso activo.
5. Cancela una requisición de prueba desde GH. Reasigna un equipo a otro cupo. Para cambiar de empresa, verifica el aviso de cruce contable y registra el motivo. Revisa el historial de origen y destino.

El número del ERP se introduce manualmente. «Listo para asignar» indica disponibilidad del equipo. «Asignado» registra la entrega a la persona confirmada.
