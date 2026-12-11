// CORS proxy for the OpenRA Touch content installer on a static host.
//
// GitHub Pages cannot add Access-Control-Allow-Origin, and the freeware
// package mirrors (the zip files listed by www.openra.net) do not send it
// either. The in-browser installer can read the mirror lists, then fails
// when it fetches the zip. This worker fetches those URLs server-side and
// returns them with CORS headers.
//
// Deploy (free Cloudflare account, no other services):
//   1. https://dash.cloudflare.com/ → Workers & Pages → Create → Hello World
//   2. Replace the script with this file and deploy.
//   3. In main.js set CONTENT_PROXY_BASE to the worker origin plus "?url=".
//      The hosted site uses:
//        https://openra-proxy.nathansurvivor007.workers.dev/?url=
//      The game appends the target URL. serve.py on the same origin still wins.
//
// The worker is not an open proxy. It only fetches HTTPS URLs on openra.net
// (mirror lists, news, master server) and the official content-package
// mirrors. It does not store game data.

const PACKAGE_PREFIXES = [
  "https://openra.baxxster.no/openra/",
  "https://openra.ppmsite.com/",
  "https://republic.community/hosted/files/command-and-conquer/openra/",
  "https://openra.0x47.net/",
  "https://srvdonate.ut.mephi.ru/openra/",
];

function allowed(target) {
  if (target.protocol !== "https:") return false;
  const host = target.hostname;
  if (host === "openra.net" || host.endsWith(".openra.net")) return true;
  const href = target.href;
  return PACKAGE_PREFIXES.some((prefix) => href.startsWith(prefix));
}

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
  "Access-Control-Allow-Headers": "*",
  "Access-Control-Expose-Headers": "Content-Length, Content-Type, Content-Disposition",
};

export default {
  async fetch(request) {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS });
    }
    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response("method not allowed", { status: 405, headers: CORS });
    }

    const targetText = new URL(request.url).searchParams.get("url");
    let target;
    try {
      target = new URL(targetText || "");
    } catch {
      return new Response("bad url", { status: 400, headers: CORS });
    }
    if (!allowed(target)) {
      return new Response("host not allowed", { status: 403, headers: CORS });
    }

    const upstream = await fetch(target.href, {
      method: request.method,
      headers: { "User-Agent": "OpenRA" },
      redirect: "follow",
    });

    const headers = new Headers(CORS);
    const type = upstream.headers.get("Content-Type");
    if (type) headers.set("Content-Type", type);
    // Workers already decode Content-Encoding. Copying that header would make
    // the browser try to decode the body a second time.
    const length = upstream.headers.get("Content-Length");
    if (length && !upstream.headers.get("Content-Encoding")) headers.set("Content-Length", length);

    return new Response(request.method === "HEAD" ? null : upstream.body, {
      status: upstream.status,
      headers,
    });
  },
};
