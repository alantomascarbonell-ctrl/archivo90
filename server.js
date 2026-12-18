
// ============================================
// ARCHIVO90 - SERVIDOR LOCAL
// ESPN API - FIXTURES MULTILIGA
// ============================================

const http = require('http');
const fs = require('fs');
const path = require('path');

const PUERTO = 3000;
const ZONA = 'America/Argentina/Buenos_Aires';
const CACHE_MS = 60 * 1000;

// ============================================
// COMPETICIONES DISPONIBLES
// ============================================

const LIGAS = [
  { codigo: 'arg.1', nombre: 'Liga Profesional' },
  { codigo: 'eng.1', nombre: 'Premier League' },
  { codigo: 'esp.1', nombre: 'La Liga' },
  { codigo: 'ita.1', nombre: 'Serie A' },
  { codigo: 'ger.1', nombre: 'Bundesliga' },
  { codigo: 'fra.1', nombre: 'Ligue 1' },
  { codigo: 'uefa.champions', nombre: 'Champions League' }
];

// ============================================
// ESTADOS DE LOS PARTIDOS
// ============================================

const ESTADOS = {
  pre: 'próximo',
  in: 'en juego',
  post: 'finalizado'
};

// ============================================
// ARCHIVOS DE LA PÁGINA
// ============================================

const ARCHIVOS = {
  'index.html': 'text/html; charset=utf-8',
  'styles.css': 'text/css; charset=utf-8',
  'scripts.js': 'text/javascript; charset=utf-8'
};

// ============================================
// SISTEMA DE CACHÉ
// ============================================

const cache = new Map();

// ============================================
// OBTENER PARTIDOS DE UNA LIGA
// ============================================

async function partidosDeLiga(liga, fecha) {

  const fechaESPN = fecha.replaceAll('-', '');

  const url =
    `https://site.api.espn.com/apis/site/v2/sports/soccer/${liga.codigo}/scoreboard?dates=${fechaESPN}`;

  const respuesta = await fetch(url, {
    signal: AbortSignal.timeout(10000)
  });

  if (!respuesta.ok) {
    throw new Error(`ESPN respondió ${respuesta.status}`);
  }

  const data = await respuesta.json();

  return (data.events ?? []).map(evento => {

    const competicion = evento.competitions?.[0];

    const local = competicion?.competitors?.find(
      equipo => equipo.homeAway === 'home'
    );

    const visitante = competicion?.competitors?.find(
      equipo => equipo.homeAway === 'away'
    );

    const equipoLocal = local?.team ?? {};
    const equipoVisitante = visitante?.team ?? {};

    const estadoESPN = evento.status?.type?.state;

    const estado = ESTADOS[estadoESPN] ?? 'próximo';

    const hayMarcador =
      estado !== 'próximo' &&
      local?.score !== undefined &&
      visitante?.score !== undefined;

    return {

      id: evento.id ?? null,

      fecha,

      hora: new Date(evento.date).toLocaleTimeString(
        'es-AR',
        {
          timeZone: ZONA,
          hour: '2-digit',
          minute: '2-digit',
          hour12: false
        }
      ),

      local: equipoLocal.displayName ?? 'Desconocido',

      visitante: equipoVisitante.displayName ?? 'Desconocido',

      escudoLocal:
        equipoLocal.logos?.[0]?.href ??
        equipoLocal.logo ??
        null,

      escudoVisitante:
        equipoVisitante.logos?.[0]?.href ??
        equipoVisitante.logo ??
        null,

      abreviaturaLocal:
        equipoLocal.abbreviation ?? null,

      abreviaturaVisitante:
        equipoVisitante.abbreviation ?? null,

      comp: liga.nombre,

      estado,

      detalleEstado:
        evento.status?.type?.shortDetail ?? null,

      golesLocal: hayMarcador
        ? Number(local.score)
        : null,

      golesVisitante: hayMarcador
        ? Number(visitante.score)
        : null,

      estadio:
        competicion?.venue?.fullName ?? null

    };

  });
}

// ============================================
// OBTENER FIXTURES DE TODAS LAS LIGAS
// ============================================

async function fixtures(fecha) {

  const guardado = cache.get(fecha);

  if (guardado && Date.now() - guardado.t < CACHE_MS) {
    console.log(`Usando caché para ${fecha}`);
    return guardado.datos;
  }

  console.log('');
  console.log('================================');
  console.log(' ARCHIVO90 - CONSULTANDO ESPN');
  console.log(` Fecha: ${fecha}`);
  console.log('================================');

  const resultados = await Promise.allSettled(

    LIGAS.map(async liga => {

      const partidos = await partidosDeLiga(liga, fecha);

      console.log(
        `${liga.nombre}: ${partidos.length} partidos`
      );

      return {
        liga: liga.nombre,
        partidos
      };

    })

  );

  // Identificar errores individuales.

  resultados.forEach((resultado, i) => {

    if (resultado.status === 'rejected') {

      console.log(
        `${LIGAS[i].nombre}: ERROR - ${resultado.reason.message}`
      );

    }

  });

  // Conservar las ligas que respondieron correctamente.

  const listas = resultados
    .filter(resultado => resultado.status === 'fulfilled')
    .map(resultado => resultado.value);

  if (listas.length === 0) {
    throw new Error('Todas las consultas a ESPN fallaron');
  }

  // Unificar todos los encuentros.

  const datos = listas
    .flatMap(resultado => resultado.partidos)
    .sort((a, b) => a.hora.localeCompare(b.hora));

  // Guardar en caché.

  cache.set(fecha, {
    t: Date.now(),
    datos
  });

  console.log('================================');
  console.log(`TOTAL: ${datos.length} partidos`);
  console.log('================================');
  console.log('');

  return datos;
}

// ============================================
// VALIDAR FECHA
// ============================================

function fechaValida(fecha) {

  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) {
    return false;
  }

  const fechaObjeto = new Date(`${fecha}T12:00:00Z`);

  return (
    !Number.isNaN(fechaObjeto.getTime()) &&
    fechaObjeto.toISOString().slice(0, 10) === fecha
  );

}

// ============================================
// CREAR SERVIDOR
// ============================================

const servidor = http.createServer(async (req, res) => {

  const url = new URL(req.url, 'http://localhost');

  // ==========================================
  // API DE FIXTURES
  // ==========================================

  if (url.pathname === '/api/fixtures') {

    const fecha = url.searchParams.get('fecha') ?? '';

    if (!fechaValida(fecha)) {

      res.writeHead(400, {
        'Content-Type': 'application/json; charset=utf-8'
      });

      return res.end(JSON.stringify({
        error: 'Fecha inválida. Usar AAAA-MM-DD'
      }));

    }

    try {

      const partidos = await fixtures(fecha);

      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store'
      });

      return res.end(JSON.stringify({

        fecha,

        cantidad: partidos.length,

        partidos

      }));

    } catch (error) {

      console.error('Error general:', error.message);

      res.writeHead(502, {
        'Content-Type': 'application/json; charset=utf-8'
      });

      return res.end(JSON.stringify({
        error: 'No se pudieron obtener los partidos de ESPN'
      }));

    }

  }

  // ==========================================
  // ENTREGAR ARCHIVOS DE LA PÁGINA
  // ==========================================

  const nombre =
    url.pathname === '/'
      ? 'index.html'
      : path.basename(url.pathname);

  if (!ARCHIVOS[nombre]) {

    res.writeHead(404);

    return res.end('No encontrado');

  }

  fs.readFile(
    path.join(__dirname, nombre),
    (error, contenido) => {

      if (error) {

        res.writeHead(500);

        return res.end('Error leyendo el archivo');

      }

      res.writeHead(200, {
        'Content-Type': ARCHIVOS[nombre]
      });

      res.end(contenido);

    }

  );

});

// ============================================
// INICIAR SERVIDOR
// ============================================

servidor.listen(PUERTO, () => {

  console.log('');
  console.log('================================');
  console.log('       ARCHIVO90 INICIADO');
  console.log('================================');
  console.log(`Página: http://localhost:${PUERTO}`);
  console.log(`API: http://localhost:${PUERTO}/api/fixtures`);
  console.log(`Competiciones: ${LIGAS.length}`);
  console.log('================================');
  console.log('');

});
