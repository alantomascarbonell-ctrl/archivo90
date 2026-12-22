
// ============================================
// ARCHIVO90 - CLOUDFLARE WORKER
// ESPN API - FIXTURES MULTILIGA
// ============================================

const ZONA = 'America/Argentina/Buenos_Aires';
const CACHE_MS = 60 * 1000;

const LIGAS = [
  { codigo: 'arg.1', nombre: 'Liga Profesional' },
  { codigo: 'eng.1', nombre: 'Premier League' },
  { codigo: 'esp.1', nombre: 'La Liga' },
  { codigo: 'ita.1', nombre: 'Serie A' },
  { codigo: 'ger.1', nombre: 'Bundesliga' },
  { codigo: 'fra.1', nombre: 'Ligue 1' },
  { codigo: 'uefa.champions', nombre: 'Champions League' }
];

const ESTADOS = {
  pre: 'próximo',
  in: 'en juego',
  post: 'finalizado'
};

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

      abreviaturaLocal: equipoLocal.abbreviation ?? null,
      abreviaturaVisitante: equipoVisitante.abbreviation ?? null,

      comp: liga.nombre,
      estado,

      detalleEstado:
        evento.status?.type?.shortDetail ?? null,

      golesLocal: hayMarcador ? Number(local.score) : null,
      golesVisitante: hayMarcador ? Number(visitante.score) : null,

      estadio: competicion?.venue?.fullName ?? null
    };
  });
}

// ============================================
// OBTENER FIXTURES DE TODAS LAS LIGAS
// ============================================

async function fixtures(fecha) {
  const guardado = cache.get(fecha);

  if (guardado && Date.now() - guardado.t < CACHE_MS) {
    return guardado.datos;
  }

  const resultados = await Promise.allSettled(
    LIGAS.map(async liga => ({
      liga: liga.nombre,
      partidos: await partidosDeLiga(liga, fecha)
    }))
  );

  const listas = resultados
    .filter(resultado => resultado.status === 'fulfilled')
    .map(resultado => resultado.value);

  if (listas.length === 0) {
    throw new Error('Todas las consultas a ESPN fallaron');
  }

  const datos = listas
    .flatMap(resultado => resultado.partidos)
    .sort((a, b) => a.hora.localeCompare(b.hora));

  cache.set(fecha, {
    t: Date.now(),
    datos
  });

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
// RESPUESTAS JSON
// ============================================

function respuestaJSON(datos, estado = 200) {
  return new Response(JSON.stringify(datos), {
    status: estado,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store'
    }
  });
}

// ============================================
// CLOUDFLARE WORKER
// ============================================

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === '/api/fixtures') {
      const fecha = url.searchParams.get('fecha') ?? '';

      if (!fechaValida(fecha)) {
        return respuestaJSON({
          error: 'Fecha inválida. Usar AAAA-MM-DD'
        }, 400);
      }

      try {
        const partidos = await fixtures(fecha);

        return respuestaJSON({
          fecha,
          cantidad: partidos.length,
          partidos
        });

      } catch (error) {
        return respuestaJSON({
          error: 'No se pudieron obtener los partidos de ESPN'
        }, 502);
      }
    }

    // Entregar HTML, CSS y JavaScript desde public/
    return env.ASSETS.fetch(request);
  }
};
    
