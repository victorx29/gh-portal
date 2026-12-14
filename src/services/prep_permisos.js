const etiquetas = {ver:'Ver tablero', lineas:'Agregar y retirar recursos', comentar:'Comentar', compras:'Registrar compras y ERP', equipos:'Gestionar equipos, accesos y asignaciones', gh:'Confirmar candidato, sede y fecha'};
const comunes = ['ver','lineas','comentar'];
const perfiles = {GH:[...comunes,'gh'], Tecnología:[...comunes,'equipos'], Compras:[...comunes,'compras']};
function permisos(u) {
  if (u.roles.some(r=>r.rol==='superadmin')) return Object.keys(etiquetas);
  return u.preparacion_permisos ?? (u.roles.some(r=>r.rol==='gh') ? perfiles.GH : []);
}
module.exports={etiquetas,perfiles,permisos};
