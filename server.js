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

// Carpeta con los archivos de la página (la misma que publica Cloudflare).
const PUBLICA = path.join(__dirname, 'public');

const LIGAS = [
  { codigo: 'arg.1', nombre: 'Liga Profesional' },
  { codigo: 'eng.1', nombre: 'Premier League' },
  { codigo: 'esp.1', nombre: 'La Liga' },
  { codigo: 'ita.1', nombre: 'Serie A' },
  { codigo: 'ger.1', nombre: 'Bundesliga' },
  { codigo: 'fra.1', nombre: 'Ligue 1' },
  { codigo: 'uefa.champions', nombre: 'Champions League' }
];

const ESTADOS = { pre: 'próximo', in: 'en juego', post: 'finalizado' };

// Tipos de archivo que el servidor puede entregar.
const TIPOS = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml'
};

const cache = new Map();

// ============================================
// ESPN
// ============================================

async function partidosDeLiga(liga, fecha) {
  const fechaESPN = fecha.replaceAll('-', '');
  const url =
    `https://site.api.espn.com/apis/site/v2/sports/soccer/${liga.codigo}/scoreboard?dates=${fechaESPN}`;

  const respuesta = await fetch(url, { signal: AbortSignal.timeout(10000) });

  if (!respuesta.ok) {
    throw new Error(`ESPN respondió ${respuesta.status}`);
  }

  const data = await respuesta.json();

  return (data.events ?? []).map(evento => {
    const competicion = evento.competitions?.[0];
    const local = competicion?.competitors?.find(e => e.homeAway === 'home');
    const visitante = competicion?.competitors?.find(e => e.homeAway === 'away');
    const equipoLocal = local?.team ?? {};
    const equipoVisitante = visitante?.team ?? {};
    const estado = ESTADOS[evento.status?.type?.state] ?? 'próximo';

    const hayMarcador =
      estado !== 'próximo' &&
      local?.score !== undefined &&
      visitante?.score !== undefined;

    return {
      id: evento.id ?? null,
      fecha,
      hora: new Date(evento.date).toLocaleTimeString('es-AR', {
        timeZone: ZONA,
        hour: '2-digit',
        minute: '2-digit',
        hour12: false
      }),
      local: equipoLocal.displayName ?? 'Desconocido',
      visitante: equipoVisitante.displayName ?? 'Desconocido',
      escudoLocal: equipoLocal.logos?.[0]?.href ?? equipoLocal.logo ?? null,
      escudoVisitante: equipoVisitante.logos?.[0]?.href ?? equipoVisitante.logo ?? null,
      abreviaturaLocal: equipoLocal.abbreviation ?? null,
      abreviaturaVisitante: equipoVisitante.abbreviation ?? null,
      comp: liga.nombre,
      estado,
      detalleEstado: evento.status?.type?.shortDetail ?? null,
      golesLocal: hayMarcador ? Number(local.score) : null,
      golesVisitante: hayMarcador ? Number(visitante.score) : null,
      estadio: competicion?.venue?.fullName ?? null
    };
  });
}

async function fixtures(fecha) {
  const guardado = cache.get(fecha);

  if (guardado && Date.now() - guardado.t < CACHE_MS) {
    console.log(`Usando caché para ${fecha}`);
    return guardado.datos;
  }

  console.log(`\nARCHIVO90 - Consultando ESPN: ${fecha}`);

  const resultados = await Promise.allSettled(
    LIGAS.map(liga => partidosDeLiga(liga, fecha))
  );

  resultados.forEach((r, i) => {
    console.log(
      r.status === 'fulfilled'
        ? `${LIGAS[i].nombre}: ${r.value.length} partidos`
        : `${LIGAS[i].nombre}: ERROR - ${r.reason.message}`
    );
  });

  const listas = resultados.filter(r => r.status === 'fulfilled');

  if (listas.length === 0) {
    throw new Error('Todas las consultas a ESPN fallaron');
  }

  const datos = listas
    .flatMap(r => r.value)
    .sort((a, b) => a.hora.localeCompare(b.hora));

  cache.set(fecha, { t: Date.now(), datos });
  console.log(`TOTAL: ${datos.length} partidos\n`);

  return datos;
}

function fechaValida(fecha) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return false;

  const f = new Date(`${fecha}T12:00:00Z`);

  return !Number.isNaN(f.getTime()) && f.toISOString().slice(0, 10) === fecha;
}

function responderJSON(res, estado, datos) {
  res.writeHead(estado, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(JSON.stringify(datos));
}

// ============================================
// SERVIDOR
// ============================================

const servidor = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');

  if (url.pathname === '/api/fixtures') {
    const fecha = url.searchParams.get('fecha') ?? '';

    if (!fechaValida(fecha)) {
      return responderJSON(res, 400, { error: 'Fecha inválida. Usar AAAA-MM-DD' });
    }

    try {
      const partidos = await fixtures(fecha);
      return responderJSON(res, 200, { fecha, cantidad: partidos.length, partidos });
    } catch (error) {
      console.error('Error general:', error.message);
      return responderJSON(res, 502, { error: 'No se pudieron obtener los partidos de ESPN' });
    }
  }

  // Archivos de la carpeta public (incluidas las imágenes).
  let pedido;

  try {
    pedido = decodeURIComponent(url.pathname);
  } catch {
    res.writeHead(400);
    return res.end('Dirección inválida');
  }

  const archivo = path.join(PUBLICA, pedido === '/' ? 'index.html' : pedido);
  const tipo = TIPOS[path.extname(archivo).toLowerCase()];

  // Nunca salir de la carpeta public.
  if (!archivo.startsWith(PUBLICA + path.sep) || !tipo) {
    res.writeHead(404);
    return res.end('No encontrado');
  }

  fs.readFile(archivo, (error, contenido) => {
    if (error) {
      res.writeHead(404);
      return res.end('No encontrado');
    }

    res.writeHead(200, { 'Content-Type': tipo });
    res.end(contenido);
  });
});

// Solo se abre en tu computadora, no en la red.
servidor.listen(PUERTO, '127.0.0.1', () => {
  console.log(`\nARCHIVO90 INICIADO: http://localhost:${PUERTO}\n`);
});
