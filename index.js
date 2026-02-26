/**
 * PlanSearch — Cloudflare Worker
 * 
 * Proxies requests to planning APIs that block CORS.
 * Deploy with: npx wrangler deploy
 * 
 * Routes:
 *   /worker/planit?*        → planit.org.uk
 *   /worker/dluhc?*         → planning.data.gov.uk
 *   /worker/health          → upstream health check
 */

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

// Simple in-memory cache using CF's cache API
const CACHE_TTL = 300; // 5 minutes

export default {
  async fetch(request, env, ctx) {
    // Handle CORS preflight
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS });
    }

    const url = new URL(request.url);
    const path = url.pathname;

    try {
      if (path.startsWith('/worker/planit')) {
        return await proxyPlanit(request, url);
      }
      if (path.startsWith('/worker/dluhc')) {
        return await proxyDLUHC(request, url);
      }
      if (path === '/worker/health') {
        return await healthCheck();
      }
    } catch (err) {
      return json({ error: err.message }, 500);
    }

    return json({ error: 'Unknown route', routes: ['/worker/planit', '/worker/dluhc', '/worker/health'] }, 404);
  }
};

// ── planit.org.uk proxy ──────────────────────────────────────────
async function proxyPlanit(request, url) {
  // Forward all query params to planit
  const upstream = new URL('https://www.planit.org.uk' + url.search.replace('?', '/api/applics/geojson?'));

  // Handle POST (polygon boundary search)
  let upstreamReq;
  if (request.method === 'POST') {
    const body = await request.text();
    upstreamReq = new Request('https://www.planit.org.uk/api/applics/geojson', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'PlanSearch/1.0' },
      body
    });
  } else {
    // Rebuild clean planit URL from our params
    const planitUrl = buildPlanitUrl(url.searchParams);
    upstreamReq = new Request(planitUrl, {
      headers: { 'User-Agent': 'PlanSearch/1.0', 'Accept': 'application/json' }
    });
  }

  const cacheKey = upstreamReq.url;
  const cache = caches.default;
  let response = await cache.match(cacheKey);

  if (!response) {
    response = await fetch(upstreamReq);
    if (response.ok) {
      // Clone before caching
      const toCache = new Response(response.clone().body, {
        status: response.status,
        headers: {
          'Content-Type': 'application/json',
          'Cache-Control': `public, max-age=${CACHE_TTL}`,
          ...CORS
        }
      });
      // Cache in background
      response = toCache.clone();
      caches.default.put(cacheKey, toCache);
    }
  }

  const data = await response.text();
  return new Response(data, {
    status: response.status,
    headers: { 'Content-Type': 'application/json', ...CORS }
  });
}

function buildPlanitUrl(params) {
  const base = 'https://www.planit.org.uk/api/applics/geojson';
  const p = new URLSearchParams();

  // Pass through recognised planit params
  const allowed = ['bbox', 'boundary', 'krad', 'lat', 'lng', 'pcode',
    'pg_sz', 'index', 'page', 'app_type', 'app_size', 'app_state',
    'search', 'start_date', 'end_date', 'decided_start', 'decided_end',
    'recent', 'changed', 'auth', 'sort', 'select', 'compress'];

  for (const key of allowed) {
    if (params.has(key)) p.set(key, params.get(key));
  }

  // Always request GeoJSON with useful fields
  if (!p.has('select')) {
    p.set('select', 'name,uid,reference,description,app_type,app_size,app_state,start_date,decided_date,last_changed,url,postcode,area_name,location_x,location_y,other_fields');
  }

  return `${base}?${p.toString()}`;
}

// ── planning.data.gov.uk proxy ───────────────────────────────────
async function proxyDLUHC(request, url) {
  // Strip /worker/dluhc prefix, keep rest of path + params
  const upstreamPath = url.pathname.replace('/worker/dluhc', '') || '/entity.json';
  const upstreamUrl = `https://www.planning.data.gov.uk${upstreamPath}${url.search}`;

  const cache = caches.default;
  const cacheKey = upstreamUrl;
  let cached = await cache.match(cacheKey);

  if (!cached) {
    const resp = await fetch(upstreamUrl, {
      headers: { 'User-Agent': 'PlanSearch/1.0', 'Accept': 'application/json' }
    });
    const data = await resp.text();
    cached = new Response(data, {
      status: resp.status,
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': `public, max-age=${CACHE_TTL}`,
        ...CORS
      }
    });
    caches.default.put(cacheKey, cached.clone());
    return cached;
  }

  return new Response(cached.body, {
    status: cached.status,
    headers: { 'Content-Type': 'application/json', ...CORS }
  });
}

// ── health ───────────────────────────────────────────────────────
async function healthCheck() {
  const results = {};

  const checks = [
    { name: 'planit', url: 'https://www.planit.org.uk/api/applics/geojson?bbox=-2.62,51.44,-2.56,51.48&pg_sz=1' },
    { name: 'dluhc', url: 'https://www.planning.data.gov.uk/entity.json?dataset=planning-application&limit=1' },
  ];

  await Promise.all(checks.map(async ({ name, url }) => {
    const t = Date.now();
    try {
      const r = await fetch(url, { headers: { 'User-Agent': 'PlanSearch/1.0' } });
      results[name] = { ok: r.ok, status: r.status, ms: Date.now() - t };
    } catch (e) {
      results[name] = { ok: false, error: e.message, ms: Date.now() - t };
    }
  }));

  return json({ ok: true, upstreams: results, ts: new Date().toISOString() });
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', ...CORS }
  });
}
