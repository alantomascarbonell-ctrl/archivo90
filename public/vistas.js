/* ============ ARCHIVO90 - VISTAS ============ */
// Se carga después de scripts.js y reemplaza su función mostrar(),
// para manejar las secciones nuevas sin tocar el resto del código.

const VISTAS = ['jornada', 'archivo', 'agregar', 'ligas'];

mostrar = function (vista) {
  VISTAS.forEach(v => {
    $('#v-' + v).hidden = v !== vista;
  });

  // El formulario pertenece a "Mi archivo".
  const pestana = vista === 'agregar' ? 'archivo' : vista;

  document.querySelectorAll('.tab').forEach(t => {
    t.setAttribute('aria-selected', String(t.dataset.view === pestana));
  });

  if (vista === 'archivo') dibujarArchivo();

  window.scrollTo({ top: 0 });
};

$('#nuevo').addEventListener('click', () => mostrar('agregar'));