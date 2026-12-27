// Cloudflare Pages Function: /api/analytics
//
// Analytics is optional and off by default. It only turns on when BOTH of
// these are configured on the Pages project:
//   - a KV namespace bound as ANALYTICS_KV
//   - an ADMIN_PASSWORD secret (a fresh one, never reused from anywhere)
//
// Without them, POST quietly accepts and drops events so the app never
// errors, and GET answers 503 so the admin page says analytics is off
// instead of pretending a password was wrong. Nothing is stored.

const ANALYTICS_KEY = 'b2b-analytics-events';
const MAX_EVENTS = 10000;
const MAX_BATCH = 100;

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

function json(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

function isConfigured(env) {
  return Boolean(env && env.ANALYTICS_KV && env.ADMIN_PASSWORD);
}

async function readEvents(env) {
  const stored = await env.ANALYTICS_KV.get(ANALYTICS_KEY);
  if (!stored) return [];
  try {
    const parsed = JSON.parse(stored);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: corsHeaders });
}

export async function onRequestPost({ request, env }) {
  if (!isConfigured(env)) {
    return json(200, { success: true, disabled: true, stored: 0 });
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return json(400, { error: 'Invalid events data' });
  }
  const events = body && body.events;
  if (!Array.isArray(events) || events.length > MAX_BATCH) {
    return json(400, { error: 'Invalid events data' });
  }

  const existing = await readEvents(env);
  const merged = existing.concat(events).slice(-MAX_EVENTS);
  await env.ANALYTICS_KV.put(ANALYTICS_KEY, JSON.stringify(merged));
  return json(200, { success: true, stored: events.length });
}

export async function onRequestGet({ request, env }) {
  if (!isConfigured(env)) {
    return json(503, {
      error: 'Analytics is not configured on this deployment.',
      disabled: true,
    });
  }

  if (request.headers.get('authorization') !== `Bearer ${env.ADMIN_PASSWORD}`) {
    return json(401, { error: 'Unauthorized' });
  }

  const url = new URL(request.url);
  const startDate = url.searchParams.get('startDate');
  const endDate = url.searchParams.get('endDate');
  const eventType = url.searchParams.get('eventType');
  const limit = Math.min(Math.max(parseInt(url.searchParams.get('limit') || '1000', 10) || 1000, 1), MAX_EVENTS);

  let filtered = await readEvents(env);
  if (startDate) filtered = filtered.filter((e) => new Date(e.timestamp) >= new Date(startDate));
  if (endDate) filtered = filtered.filter((e) => new Date(e.timestamp) <= new Date(endDate));
  if (eventType) filtered = filtered.filter((e) => e.event === eventType);

  return json(200, {
    events: filtered.slice(-limit),
    stats: calculateStats(filtered),
    total: filtered.length,
  });
}

function calculateStats(events) {
  const now = Date.now();
  const last24h = now - 24 * 60 * 60 * 1000;
  const last7d = now - 7 * 24 * 60 * 60 * 1000;
  const last30d = now - 30 * 24 * 60 * 60 * 1000;

  const eventsByType = {};
  const eventsByDay = {};
  const uniqueSessions = new Set();
  const browsers = {};
  const languages = {};
  const referrers = {};
  let totalSnapshots = 0;
  let totalComparisons = 0;
  let totalExports = 0;
  let totalErrors = 0;
  const cookieConsents = { accepted: 0, declined: 0 };
  let count24h = 0;
  let count7d = 0;
  let count30d = 0;

  for (const event of events) {
    const time = new Date(event.timestamp).getTime();
    if (Number.isNaN(time)) continue;
    if (time >= last24h) count24h++;
    if (time >= last7d) count7d++;
    if (time >= last30d) count30d++;

    eventsByType[event.event] = (eventsByType[event.event] || 0) + 1;
    const dateKey = new Date(time).toISOString().split('T')[0];
    eventsByDay[dateKey] = (eventsByDay[dateKey] || 0) + 1;
    if (event.sessionId) uniqueSessions.add(event.sessionId);

    const props = event.properties || {};
    if (props.userAgent) {
      const ua = props.userAgent;
      let browser = 'Other';
      if (ua.includes('Chrome') && !ua.includes('Edg')) browser = 'Chrome';
      else if (ua.includes('Safari') && !ua.includes('Chrome')) browser = 'Safari';
      else if (ua.includes('Firefox')) browser = 'Firefox';
      else if (ua.includes('Edg')) browser = 'Edge';
      browsers[browser] = (browsers[browser] || 0) + 1;
    }
    if (props.language) {
      const lang = props.language.split('-')[0];
      languages[lang] = (languages[lang] || 0) + 1;
    }
    if (props.referrer) {
      let ref = 'Direct';
      if (props.referrer !== 'direct') {
        try { ref = new URL(props.referrer).hostname; } catch { ref = 'Direct'; }
      }
      referrers[ref] = (referrers[ref] || 0) + 1;
    }

    if (event.event === 'snapshot_created') totalSnapshots++;
    if (event.event === 'comparison_made') totalComparisons++;
    if (event.event === 'csv_export') totalExports++;
    if (event.event === 'error') totalErrors++;
    if (event.event === 'cookie_consent') {
      if (props.accepted) cookieConsents.accepted++;
      else cookieConsents.declined++;
    }
  }

  return {
    total: {
      events: events.length,
      sessions: uniqueSessions.size,
      snapshots: totalSnapshots,
      comparisons: totalComparisons,
      exports: totalExports,
      errors: totalErrors,
    },
    timeRanges: { last24h: count24h, last7d: count7d, last30d: count30d },
    eventsByType,
    eventsByDay,
    browsers,
    languages,
    referrers,
    cookieConsents,
  };
}
