
/* ============ ARCHIVO90 - SCRIPT ============ */

const CLAVE = 'archivo90_matches_v1';
const $ = s => document.querySelector(s);

// Seguridad: escapar texto antes de insertarlo en HTML.
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({
  '&':'&amp;',
  '<':'&lt;',
  '>':'&gt;',
  '"':'&quot;',
  "'":'&#039;'
}[c]));

/* ---- Almacenamiento ---- */

function cargar() {
  try {
    const d = JSON.parse(localStorage.getItem(CLAVE) || '[]');
    return Array.isArray(d) ? d : [];
  } catch {
    return [];
  }
}

function guardar() {
  try {
    localStorage.setItem(CLAVE, JSON.stringify(partidos));
  } catch {}
}

let partidos = cargar();

/* ---- API ESPN ---- */

// Los partidos se obtienen desde nuestro server.js.
let fixtureAPI = [];
let cargandoFixture = false;
let errorFixture = '';
let solicitudActual = 0;

function obtenerFixture() {
  return fixtureAPI;
}

// Fecha actual argentina.
function hoyLocal() {
  const d = new Date();
  return new Date(d - d.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 10);
}

// Consultar los partidos de una fecha.
async function cargarFixture() {

  const solicitud = ++solicitudActual;

  cargandoFixture = true;
  errorFixture = '';

  dibujarFixture();

  try {

    const respuesta = await fetch(
      `/api/fixtures?fecha=${encodeURIComponent(dia)}`,
      { cache: 'no-store' }
    );

    if (!respuesta.ok) {
      throw new Error(`Error del servidor: ${respuesta.status}`);
    }

    const data = await respuesta.json();

    if (!Array.isArray(data.partidos)) {
      throw new Error('La respuesta de ESPN no tiene un formato válido');
    }

    // Ignorar respuestas de fechas anteriores.
    if (solicitud !== solicitudActual) return;

    fixtureAPI = data.partidos;
    errorFixture = '';

    const aviso = $('.aviso');

    if (aviso) {
      aviso.innerHTML =
        `<b>FIXTURE ESPN.</b> Datos de ${data.cantidad} partidos de las competiciones disponibles. Horario argentino (UTC−3).`;
    }

  } catch (error) {

    if (solicitud !== solicitudActual) return;

    console.error('Error cargando ESPN:', error);

    fixtureAPI = [];
    errorFixture = error.message;

  } finally {

    if (solicitud === solicitudActual) {
      cargandoFixture = false;
      dibujarFixture();
    }

  }
}

/* ---- Utilidades ---- */

function estadoDe(p) {

  const estado = p.estado || 'próximo';

  const clases = {
    'próximo': 'e-proximo',
    'en juego': 'e-juego',
    'finalizado': 'e-fin'
  };

  return [
    estado,
    clases[estado] || 'e-proximo'
  ];
}

const fechaLarga = iso =>
  new Date(iso + 'T12:00:00').toLocaleDateString(
    'es-AR',
    {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric'
    }
  );

const fechaCorta = iso =>
  new Date(iso + 'T12:00:00').toLocaleDateString('es-AR');

/* ---- Jornada ---- */

let dia = hoyLocal();
let filtro = 'todos';
let orden = 'liga';

const cerradas = new Set();

const CLS = {
  'próximo': 'est-p',
  'en juego': 'est-v',
  'finalizado': 'est-f'
};

const ETQ = {
  'próximo': 'PRÓX',
  'en juego': 'VIVO',
  'finalizado': 'FIN'
};

const svg = d =>
  `<svg viewBox="0 0 24 24" width="18" height="18"
    fill="none" stroke="currentColor" stroke-width="1.5"
    stroke-linecap="round" stroke-linejoin="round"
    aria-hidden="true"><path d="${d}"/></svg>`;

// Cambiar de fecha y consultar ESPN nuevamente.
function mover(n) {

  const d = new Date(dia + 'T12:00:00');

  d.setDate(d.getDate() + n);

  dia = d.getFullYear() + '-' +
    String(d.getMonth() + 1).padStart(2, '0') + '-' +
    String(d.getDate()).padStart(2, '0');

  cargarFixture();
}

/* ---- Pasar partido al formulario ---- */

function prellenar(p) {

  $('#local').value = p.local;
  $('#visitante').value = p.visitante;
  $('#comp').value = p.comp;
  $('#fecha').value = p.fecha;

  mostrar('agregar');
}

/* ---- Eventos de la jornada ---- */

$('#v-jornada').addEventListener('click', e => {

  const b = e.target.closest('button');

  if (!b) return;

  if (b.id === 'diaPrev') {
    mover(-1);
  }

  else if (b.id === 'diaNext') {
    mover(1);
  }

  else if (b.id === 'diaHoy') {
    dia = hoyLocal();
    cargarFixture();
  }

  else if (b.id === 'ordenBtn') {
    orden = orden === 'liga' ? 'horario' : 'liga';
    dibujarFixture();
  }

  else if (b.dataset.f) {
    filtro = b.dataset.f;
    dibujarFixture();
  }

  else if (b.dataset.comp !== undefined) {

    cerradas.has(b.dataset.comp)
      ? cerradas.delete(b.dataset.comp)
      : cerradas.add(b.dataset.comp);

    dibujarFixture();
  }

  else if (b.dataset.add !== undefined) {

    const partido = fixtureAPI[Number(b.dataset.add)];

    if (partido) {
      prellenar(partido);
    }

  }

});

/* ---- Dibujar fixture ---- */

function dibujarFixture() {

  $('#diaTxt').textContent =
    new Date(dia + 'T12:00:00').toLocaleDateString(
      'es-AR',
      {
        weekday: 'short',
        day: 'numeric',
        month: 'short'
      }
    ) + (dia === hoyLocal() ? ' · hoy' : '');

  $('#fechaHero').textContent = fechaLarga(dia);

  document.querySelectorAll('.pill[data-f]').forEach(b => {
    b.setAttribute(
      'aria-pressed',
      String(b.dataset.f === filtro)
    );
  });

  $('#ordenBtn').textContent =
    orden === 'liga' ? 'Por liga' : 'Por horario';

  // Estado de carga.
  if (cargandoFixture) {

    $('#fixture').innerHTML =
      '<p class="vacio-dia">Consultando partidos de ESPN...</p>';

    return;
  }

  // Estado de error.
  if (errorFixture) {

    $('#fixture').innerHTML = `
      <p class="vacio-dia">
        No se pudo cargar el fixture.
        <br>
        ${esc(errorFixture)}
        <br>
        Comprobá que server.js esté funcionando.
      </p>
      <button class="pill" id="reintentarFixture">
        VOLVER A INTENTAR
      </button>
    `;

    return;
  }

  // Obtener partidos de la fecha seleccionada.
  const delDia = obtenerFixture()
    .map((p, i) => ({
      ...p,
      i,
      est: estadoDe(p)[0]
    }))
    .filter(p => p.fecha === dia);

  // Aplicar filtros.
  const lista = delDia
    .filter(p =>
      filtro === 'todos' || p.est === filtro
    )
    .sort((a, b) => a.hora.localeCompare(b.hora));

  // Si no hay partidos.
  if (!lista.length) {

    $('#fixture').innerHTML = `
      <p class="vacio-dia">
        ${
          delDia.length
            ? 'Ningún partido con este filtro.'
            : 'No hay partidos de las competiciones consultadas para este día.'
        }
      </p>
    `;

    return;
  }

  // Crear filas de partidos.
  const fila = p => {

    const escudoLocal = p.escudoLocal
      ? `<img src="${esc(p.escudoLocal)}"
          alt="" loading="lazy"
          style="width:26px;height:26px;object-fit:contain;vertical-align:middle;margin-right:6px;">`
      : '';

    const escudoVisitante = p.escudoVisitante
      ? `<img src="${esc(p.escudoVisitante)}"
          alt="" loading="lazy"
          style="width:26px;height:26px;object-fit:contain;vertical-align:middle;margin-left:6px;">`
      : '';

    const marcador =
      p.golesLocal !== null && p.golesLocal !== undefined &&
      p.golesVisitante !== null && p.golesVisitante !== undefined
        ? `${p.golesLocal} - ${p.golesVisitante}`
        : 'vs';

    return `
      <div class="fila-p">

        <span class="fp-hora ${CLS[p.est]}">
          ${esc(p.hora)}
          <small>${ETQ[p.est]}</small>
        </span>

        <span class="fp-local">
          ${escudoLocal}${esc(p.local)}
        </span>

        <span class="fp-vs">${esc(marcador)}</span>

        <span class="fp-visita">
          ${esc(p.visitante)}${escudoVisitante}
        </span>

        <button
          class="fp-add"
          data-add="${p.i}"
          aria-label="Agregar ${esc(p.local)} - ${esc(p.visitante)} a mi archivo"
          title="Agregar a mi archivo">
          ${svg('M12 5v14M5 12h14')}
        </button>

      </div>
    `;
  };

  // Agrupar por competición.
  const grupos = new Map();

  for (const p of lista) {

    const k = orden === 'liga'
      ? p.comp
      : 'Todos los partidos';

    if (!grupos.has(k)) {
      grupos.set(k, []);
    }

    grupos.get(k).push(p);
  }

  $('#fixture').innerHTML = [...grupos]
    .map(([comp, ps]) => {

      const abierta = !cerradas.has(comp);

      return `
        <section class="comp-card">

          <button
            class="comp-head"
            data-comp="${esc(comp)}"
            aria-expanded="${abierta}">

            <span>${esc(comp)}</span>

            <span class="n">${ps.length}</span>

            ${svg('M6 9l6 6 6-6')}

          </button>

          <div ${abierta ? '' : 'hidden'}>
            ${ps.map(fila).join('')}
          </div>

        </section>
      `;

    })
    .join('');

}

// Reintentar consulta después de un error.
$('#fixture').addEventListener('click', e => {

  if (e.target.closest('#reintentarFixture')) {
    cargarFixture();
  }

});

/* ---- Navegación entre vistas ---- */

function mostrar(vista) {

  for (const v of ['jornada', 'agregar', 'archivo']) {
    $('#v-' + v).hidden = v !== vista;
  }

  document.querySelectorAll('.tab').forEach(t => {

    t.setAttribute(
      'aria-selected',
      t.dataset.view === vista
    );

  });

  if (vista === 'archivo') {
    dibujarArchivo();
  }

  window.scrollTo({ top: 0 });

}

document.querySelectorAll('.tab').forEach(t => {

  t.addEventListener('click', () => {
    mostrar(t.dataset.view);
  });

});

/* ---- Registro personal ---- */

$('#fecha').value = hoyLocal();

$('#form').addEventListener('submit', e => {

  e.preventDefault();

  const tiempo =
    document.querySelector('[name=tiempo]:checked').value;

  partidos.push({

    id: Date.now(),

    creadoEn: new Date().toISOString(),

    local: $('#local').value.trim(),

    visitante: $('#visitante').value.trim(),

    golesLocal: Number($('#gl').value),

    golesVisitante: Number($('#gv').value),

    fecha: $('#fecha').value,

    competicion:
      $('#comp').value.trim() || 'Sin competición',

    estadio: $('#estadio').value.trim(),

    cancha:
      document.querySelector('[name=modo]:checked').value === 'cancha',

    tiempo,

    minutos: tiempo === 'completo' ? 120 : Number(tiempo)

  });

  guardar();

  e.target.reset();

  $('#fecha').value = hoyLocal();

  mostrar('archivo');

});

/* ---- Mi archivo: estadísticas e historial ---- */

function ranking(items) {

  const m = new Map();

  for (const x of items) {

    const k = x.toLowerCase();

    const o = m.get(k) || {
      n: x,
      c: 0
    };

    o.c++;

    m.set(k, o);

  }

  return [...m.values()].sort(
    (a, b) => b.c - a.c || a.n.localeCompare(b.n)
  );

}

function tabla(titulo, filas, max) {

  if (!filas.length) return '';

  const tope = filas[0].c;

  return `
    <div class="tabla">

      <h3>${titulo}</h3>

      ${filas.slice(0, max).map(f => `

        <div class="fila">

          <b>${esc(f.n)}</b>

          <em>${f.c}</em>

          <div
            class="barra"
            style="width:${Math.max(8, f.c / tope * 100)}%">
          </div>

        </div>

      `).join('')}

    </div>
  `;

}

function dibujarArchivo() {

  const total = partidos.length;

  const min = partidos.reduce(
    (s, p) => s + (p.minutos || 0),
    0
  );

  const cancha = partidos.filter(p => p.cancha).length;

  const cifra = (n, t) => `
    <div class="cifra">
      <strong>${n}</strong>
      <span>${t}</span>
    </div>
  `;

  $('#cifras').innerHTML =

    cifra(total, 'PARTIDOS REGISTRADOS') +

    cifra(min.toLocaleString('es-AR'), 'MINUTOS VISTOS') +

    cifra(cancha, 'EN LA CANCHA') +

    cifra(total - cancha, 'POR TV O INTERNET');

  $('#tablas').innerHTML = total

    ? tabla(
        'Equipos que más viste',
        ranking(partidos.flatMap(p => [p.local, p.visitante])),
        5
      ) +

      tabla(
        'Competiciones',
        ranking(partidos.map(p => p.competicion)),
        5
      ) +

      tabla(
        'Partidos por año',
        ranking(partidos.map(p => p.fecha.slice(0, 4)))
          .sort((a, b) => b.n - a.n),
        6
      )

    : '';

  $('#historial').innerHTML = total

    ? [...partidos]

        .sort((a, b) => b.fecha.localeCompare(a.fecha))

        .map(p => `

          <article class="hist">

            <h4>${esc(p.local)} - ${esc(p.visitante)}</h4>

            <div class="res">
              ${Number(p.golesLocal)}-${Number(p.golesVisitante)}
            </div>

            <div class="meta">

              ${fechaCorta(p.fecha)}
              · ${esc(p.competicion)}
              ${p.estadio ? ' · ' + esc(p.estadio) : ''}

              <br>

              ${p.cancha ? 'EN LA CANCHA' : 'TV / INTERNET'}
              · ${
                p.tiempo === 'completo'
                  ? 'PARTIDO COMPLETO'
                  : (p.minutos || 0) + ' MIN'
              }

            </div>

            <button class="borrar" data-id="${p.id}">
              BORRAR
            </button>

          </article>

        `).join('')

    : `
      <div class="vacio">
        <strong>00</strong>
        Todavía no hay partidos. Tu historia empieza con el primero.
      </div>
    `;

}

/* ---- Borrar registros ---- */

$('#historial').addEventListener('click', e => {

  const b = e.target.closest('.borrar');

  if (!b) return;

  if (!b.classList.contains('sure')) {

    b.classList.add('sure');

    b.textContent = 'TOCÁ OTRA VEZ PARA BORRAR';

    return;

  }

  partidos = partidos.filter(
    p => String(p.id) !== b.dataset.id
  );

  guardar();

  dibujarArchivo();

});

/* ---- INICIAR ARCHIVO90 ---- */

// Consultar automáticamente la jornada de hoy.
cargarFixture();
