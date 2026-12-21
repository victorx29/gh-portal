// Comparaciones literales conservadoras. La equivalencia académica de GH viaja al modelo.
function comparar(texto) {
  return String(texto).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
    .replace(/\btecnico superior universitario\b|\bt\.?\s*s\.?\s*u\b\.?/g,'tsu')
    .replace(/\s+/g,' ').trim().replace(/[.;,]+$/,'');
}

function ponderar(perfil, solicitud) {
  const vacante=[];
  const referencias=[];
  function incluir(nombre,texto,campo) {
    if(!texto?.trim()) return;
    const misma=vacante.find(v=>comparar(v.requisito)===comparar(texto));
    if(misma) {
      misma.nombre+=' · '+nombre;
      if(campo) misma.campos.push(campo);
      if(nombre==='indispensable')misma.indispensable=true;
      return;
    }
    vacante.push({clave:'vacante.'+(vacante.length+1),nombre:'Requisición · '+nombre+' · '+texto,
      fuente:'requisicion',requisito:texto,indispensable:nombre==='indispensable',campos:campo?[campo]:[],contraste:[]});
  }
  incluir('Profesión',solicitud.profesion);
  incluir('Grado',solicitud.grado,'educacion');
  incluir('Experiencia',solicitud.experiencia,'experiencia');
  for(const r of solicitud.requisitos||[]) incluir(r.tipo,r.texto);
  const independientes=perfil.filter(d=>{
    const exactamente=vacante.find(v=>comparar(v.requisito)===comparar(d.requisito));
    // Educación expresa el umbral formativo. Ante dos umbrales, prima el de la vacante.
    const destino=(d.campo==='educacion' && vacante.find(v=>v.campos.includes('educacion'))) || exactamente;
    if(!destino) return true;
    destino.contraste.push({criterio:d.nombre,requisito:d.requisito,regla:d.descripcion});
    if(comparar(destino.requisito)!==comparar(d.requisito)) referencias.push('Grado solicitado: '+destino.requisito+'. Perfil: '+d.requisito+
      (d.descripcion?'. Regla de GH: '+d.descripcion:'')+'. Revisar correspondencia.');
    return false;
  });
  // Si GH elige 100 % perfil, sus requisitos siguen siendo la referencia de puntuación.
  const totalPerfil=perfil.reduce((n,x)=>n+x.peso,0);
  if(solicitud.peso===0 && perfil.length) return {
    dims:perfil.map(d=>({...d,fuente:'perfil',peso:100*d.peso/totalPerfil})),
    pesoReq:0,referencias,requisitosEntrevista:vacante.map(d=>({...d,peso:0}))
  };
  const pesoReq=!vacante.length?0:!independientes.length?100:solicitud.peso;
  const total=independientes.reduce((s,d)=>s+d.peso,0);
  const dims=[...independientes.map(d=>({...d,fuente:'perfil',peso:d.peso*(100-pesoReq)/total})),
    ...vacante.map(d=>({...d,peso:pesoReq/vacante.length}))].filter(d=>d.peso>0);
  return {dims,pesoReq,referencias,requisitosEntrevista:vacante.map(d=>({...d,peso:pesoReq/vacante.length}))};
}
module.exports={ponderar};