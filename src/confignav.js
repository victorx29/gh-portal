// Menú de Configuración: [clave, ruta, título, icono, descripción, quién lo ve]
module.exports = [
  { sec: 'Organización', items: [
    ['estructura', '/config/estructura', 'Estructura organizativa', 'estructura', 'Unidades, dependencias sólidas y funcionales, y dónde se aprueba', 'gh'],
    ['plantilla', '/config/plantilla', 'Plantilla de puestos', 'plantilla', 'Puestos y plazas autorizadas, congeladas y proyectadas por unidad', 'gh'],
    ['empresas', '/config/empresas', 'Empresas', 'empresa', 'Razón social, siglas, RIF, dirección fiscal y división', 'super'],
    ['divisiones', '/config/maestros?m=divisiones', 'Divisiones', 'division', 'Automotriz, Agroindustrial… y a cuál pertenece cada empresa', 'super']] },
  { sec: 'Personas y acceso', items: [
    ['usuarios', '/usuarios', 'Usuarios y roles', 'usuarios', 'Cuentas y roles por empresa o por unidad', 'gh'],
    ['campos', '/config/campos', 'Campos personalizados', 'mas', 'Datos adicionales del candidato y del empleado que define GH', 'gh'],
    ['expediente', '/config/expediente', 'Expediente documental', 'cargo', 'Categorías, límite por archivo y destinatarios de vencimientos', 'gh']] },
  { sec: 'Procesos', items: [
    ['avisos','/config/notificaciones','Notificaciones','config','Eventos, destinatarios corporativos e invitaciones','gh'],
    ['pipelines', '/config/pipelines', 'Pipelines', 'flujo', 'Columnas y validaciones de cada tablero, por empresa', 'gh'],
    ['evaluacion_seleccion', '/config/elegibles/formatos', 'Evaluación de selección', 'plantilla', 'Pesos, mínimo de referencia y formatos de entrevista', 'gh'],
    ['cargos', '/perfiles', 'Gestión de cargos', 'cargo', 'Perfiles y cargos que usan las requisiciones', 'gh'],
    ['ia', '/config/ia', 'Análisis de CV con IA', 'flujo', 'Pesos de la rúbrica con la que la IA compara el CV con el perfil', 'gh'],
    ['elegibles', '/config/elegibles', 'Elegibles', 'usuarios', 'Criterios de CV y motivos de cierre de candidaturas', 'gh']] },
  { sec: 'Catálogos', items: [
    ['grados', '/config/maestros?m=grados', 'Grados de instrucción', 'grado', 'Opciones del formulario de requisición', 'super'],
    ['equipos', '/config/maestros?m=equipos', 'Equipos', 'equipo', 'Equipos que puede pedir el solicitante', 'super'],
    ['accesos', '/config/maestros?m=accesos', 'Accesos a sistemas', 'acceso', 'Sistemas a los que se solicita acceso', 'super'],
    ['tipos', '/config/maestros?m=tipos', 'Tipos de unidad', 'tipos', 'Presidencia, dirección, gerencia, coordinación…', 'super'],
    ['niveles', '/config/maestros?m=niveles', 'Niveles jerárquicos', 'estructura', 'Orden de los cargos en el organigrama (una fila por nivel)', 'super'],
    ['ubicaciones', '/config/maestros?m=ubicaciones', 'Ubicaciones', 'empresa', 'Sedes donde trabaja cada empleado (ficha del empleado)', 'super'],
    ['tiposemp', '/config/maestros?m=tiposemp', 'Tipos de empleado', 'usuarios', 'Fijo, contratado…; cuáles piden fecha de fin de contrato', 'super']] }
];
