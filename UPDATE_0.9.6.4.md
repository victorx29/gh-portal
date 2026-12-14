# Portal GH 0.9.6.4

## Instalación sobre 0.9.6.3

Descomprime el ZIP incremental en la carpeta que contiene package.json, conserva las rutas y reemplaza los archivos coincidentes. Despliega en EasyPanel con el procedimiento habitual. Esta entrega usa las mismas migraciones y dependencias de la 0.9.6.3.

## Pruebas de aceptación

1. Abre un empleado con foto desde el listado filtrado. Pulsa la foto o «Ver foto». Comprueba la imagen completa, cierra y verifica que sigues en la ficha. Repite desde el enlace directo a la ficha.
2. Abre una ficha sin foto. Debe ofrecer «Actualizar foto». Un solicitante que abra la URL de la foto o del visor debe recibir una denegación de acceso.
3. En Configuración › Pipelines, cambia de tablero y empresa. GH puede consultar el estándar del grupo y personalizarlo para una empresa. El superadmin también puede editar el estándar.
4. En un tablero de prueba, agrega una etapa intermedia y edita sus verificaciones. Comprueba la posición, el resultado «Apto», la lista de verificaciones y los filtros al guardar.
5. Mueve una etapa. Cancela primero y luego confirma. Repite al quitar una etapa vacía. Comprueba que las etapas fijas conservan su posición y que una etapa ocupada conserva sus tarjetas.
