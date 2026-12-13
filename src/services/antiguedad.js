const dia=86400000;
function numero(v) {
  if (!v) return null;
  const s=v instanceof Date?v.toISOString().slice(0,10):String(v).slice(0,10);
  const t=Date.parse(s+'T00:00:00Z');
  return Number.isFinite(t)?Math.floor(t/dia):null;
}
function resumen(rels,nacimiento,hoy) {
  const fin=numero(hoy), activo=rels.find(r=>r.estado==='activo');
  const periodos=rels.filter(r=>['activo','movido','egresado'].includes(r.estado)).map(r=>({
    a:numero(r.fecha_ingreso),b:r.estado==='activo'?fin:numero(r.fecha_egreso),cargo:r.cargo
  })).sort((a,b)=>a.a-b.a);
  let total=0,ultimo=null,inicioCargo=null,prev=null;
  for (const p of periodos) {
    if (p.a==null||p.b==null||p.a>p.b) continue;
    total+=Math.max(0,p.b-Math.max(p.a,ultimo==null?p.a:ultimo+1)+1);
    ultimo=Math.max(ultimo??p.b,p.b);
    if (!prev || p.a>prev.b+1 || prev.cargo!==p.cargo) inicioCargo=p.a;
    prev=p;
  }
  let edad=null;
  if(numero(nacimiento)!=null){
    const ahora=new Date(fin*dia), fecha=new Date(numero(nacimiento)*dia);
    const cumplePendiente=ahora.toISOString().slice(5,10)<fecha.toISOString().slice(5,10);
    edad=ahora.getUTCFullYear()-fecha.getUTCFullYear()-Number(cumplePendiente);
  }
  return {total:periodos.length&&periodos.every(p=>p.a!=null&&p.b!=null)?total:null,cargo:activo&&inicioCargo!=null&&numero(activo.fecha_ingreso)!=null?fin-inicioCargo+1:null,edad};
}
module.exports={resumen};