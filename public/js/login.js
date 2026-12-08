(() => {
  const f = document.querySelector('#gh-login');
  if (!f) return;
  const correo = f.elements.email, recordar = f.querySelector('#login-recordar');
  const aviso = f.querySelector('#login-error'), boton = f.querySelector('button[type=submit]');
  const claveLocal = 'gh.correo-recordado';
  try {
    const guardado = localStorage.getItem(claveLocal);
    if (guardado) {
      if (!correo.value) correo.value = guardado;
      recordar.checked = true;
    }
  } catch (_) { /* Navegador sin almacenamiento local. */ }
  recordar.addEventListener('change', () => {
    if (!recordar.checked) try { localStorage.removeItem(claveLocal); } catch (_) {}
  });
  f.addEventListener('submit', async e => {
    e.preventDefault();
    if (boton.disabled) return;
    boton.disabled = true;
    aviso.hidden = true;
    try {
      const r = await fetch('/login', { method: 'POST', credentials: 'same-origin', headers: { Accept: 'application/json' }, body: new URLSearchParams(new FormData(f)) });
      const x = await r.json();
      if (r.ok && x.destino === '/pipeline') {
        try { if (recordar.checked) localStorage.setItem(claveLocal, correo.value.trim()); else localStorage.removeItem(claveLocal); } catch (_) {}
        location.assign(x.destino);
        return;
      }
      aviso.textContent = x.error || 'No se pudo iniciar sesión';
    } catch (_) { aviso.textContent = 'No se pudo iniciar sesión. Revisa la conexión o vuelve a abrir el portal si la página expiró.'; }
    boton.disabled = false;
    aviso.hidden = false;
  });
})();
