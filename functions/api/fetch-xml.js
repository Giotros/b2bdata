// Cloudflare Pages Function: GET /api/fetch-xml?url=<encoded feed URL>
//
// Browsers cannot read most supplier feeds directly because of CORS, so the
// app asks this function to fetch the XML server side and hand it back.
// No secrets or bindings are needed.
//
// It is deliberately a narrow proxy, not an open one: http/https only, no
// credentials in the URL, no localhost or private IP literals, a timeout,
// a size cap, and the response has to actually look like XML.

const MAX_BYTES = 10 * 1024 * 1024;
const TIMEOUT_MS = 20000;
const MAX_REDIRECTS = 5;

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

function jsonError(status, message) {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json; charset=utf-8' },
  });
}

function isPrivateHost(hostname) {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) {
    return true;
  }
  // IPv6 literals: loopback, link-local and unique-local ranges.
  if (host.includes(':')) {
    return host === '::1' || host.startsWith('fe80:') || host.startsWith('fc') || host.startsWith('fd');
  }
  const parts = host.split('.');
  if (parts.length === 4 && parts.every((p) => /^\d+$/.test(p))) {
    const [a, b] = parts.map(Number);
    return (
      a === 0 || a === 10 || a === 127 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127)
    );
  }
  return false;
}

function validateUrl(raw) {
  let url;
  try {
    url = new URL(raw);
  } catch {
    return { error: 'That does not look like a valid URL.' };
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return { error: 'Only http and https feed URLs are supported.' };
  }
  if (url.username || url.password) {
    return { error: 'Feed URLs with embedded credentials are not supported. Download the file and upload it instead.' };
  }
  if (isPrivateHost(url.hostname)) {
    return { error: 'That host is not reachable from here. Download the file and upload it instead.' };
  }
  return { url };
}

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: corsHeaders });
}

export async function onRequestGet({ request }) {
  const raw = new URL(request.url).searchParams.get('url');
  if (!raw) {
    return jsonError(400, 'URL parameter is required');
  }

  let check = validateUrl(raw);
  if (check.error) return jsonError(400, check.error);
  let target = check.url;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), TIMEOUT_MS);

  try {
    let response;
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      response = await fetch(target.toString(), {
        signal: controller.signal,
        redirect: 'manual',
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; B2BData/1.0; +https://github.com/Giotros/b2bdata)',
          'Accept': 'application/xml, text/xml, */*',
          'Accept-Language': 'en-US,en;q=0.9',
        },
      });

      if ([301, 302, 303, 307, 308].includes(response.status)) {
        const location = response.headers.get('location');
        if (!location || hop === MAX_REDIRECTS) {
          return jsonError(502, 'The feed redirected too many times.');
        }
        check = validateUrl(new URL(location, target).toString());
        if (check.error) return jsonError(400, check.error);
        target = check.url;
        continue;
      }
      break;
    }

    if (!response.ok) {
      return jsonError(502, `The feed server answered HTTP ${response.status}.`);
    }

    const declared = Number(response.headers.get('content-length') || 0);
    if (declared > MAX_BYTES) {
      return jsonError(413, 'That feed is larger than 10 MB. Download it and upload the file instead.');
    }

    const data = await response.text();
    if (data.length > MAX_BYTES) {
      return jsonError(413, 'That feed is larger than 10 MB. Download it and upload the file instead.');
    }
    if (!data.replace(/^\uFEFF/, '').trimStart().startsWith('<')) {
      return jsonError(502, 'The response is not XML. The URL may be blocked or behind a login. Download the file and upload it instead.');
    }

    return new Response(data, {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'text/xml; charset=utf-8', 'Cache-Control': 'no-store' },
    });
  } catch (error) {
    if (error && error.name === 'AbortError') {
      return jsonError(504, 'Request timeout. The XML feed took too long to respond.');
    }
    return jsonError(502, 'Failed to fetch the XML feed. Download the file and upload it instead.');
  } finally {
    clearTimeout(timeoutId);
  }
}
