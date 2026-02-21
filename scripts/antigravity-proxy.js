/**
 * Forwards POST /api/antigravity-proxy to cloudcode-pa.googleapis.com to avoid CORS.
 * GET returns a health check so you can verify the proxy is reachable (e.g. open in browser).
 */

const ANTIGRAVITY_TARGET = "https://cloudcode-pa.googleapis.com/v1internal:generateContent";
const BODY_TIMEOUT_MS = 15000;
const TARGET_TIMEOUT_MS = 60000;

const FORWARD_HEADERS = [
  "authorization",
  "content-type",
  "user-agent",
  "x-goog-api-client",
  "client-metadata",
];

function setCors(res, req) {
  const origin = req && req.headers && req.headers.origin;
  res.setHeader("Access-Control-Allow-Origin", origin || "*");
}

function forwardPost(req, res) {
  const headers = {};
  for (const name of FORWARD_HEADERS) {
    const value = req.headers[name];
    if (value) headers[name] = value;
  }

  let bodyTimeout;
  const cleanup = () => {
    if (bodyTimeout) clearTimeout(bodyTimeout);
  };

  const send = (body) => {
    cleanup();
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), TARGET_TIMEOUT_MS);
    fetch(ANTIGRAVITY_TARGET, {
      method: "POST",
      headers,
      body: body || undefined,
      signal: controller.signal,
    })
      .then(async (response) => {
        clearTimeout(timeoutId);
        const text = await response.text();
        res.status(response.status);
        response.headers.forEach((v, k) => res.setHeader(k, v));
        setCors(res, req);
        res.end(text);
      })
      .catch((err) => {
        clearTimeout(timeoutId);
        setCors(res, req);
        res.status(502).setHeader("Content-Type", "application/json").end(
          JSON.stringify({
            error: "Proxy request failed",
            message: err.message,
            hint: err.name === "AbortError" ? "Request to Antigravity timed out." : "Antigravity proxy could not reach cloudcode-pa.googleapis.com",
          })
        );
      });
  };

  res.on("close", cleanup);

  if (req.body !== undefined) {
    send(typeof req.body === "string" ? req.body : JSON.stringify(req.body));
    return;
  }

  bodyTimeout = setTimeout(() => {
    bodyTimeout = null;
    setCors(res, req);
    res.status(408).setHeader("Content-Type", "application/json").end(
      JSON.stringify({ error: "Request body timeout", hint: "Proxy did not receive body in time." })
    );
  }, BODY_TIMEOUT_MS);

  let body = "";
  req.on("data", (chunk) => { body += chunk; });
  req.on("end", () => send(body || undefined));
  req.on("error", () => {
    cleanup();
    setCors(res, req);
    res.status(500).setHeader("Content-Type", "application/json").end(JSON.stringify({ error: "Request stream error" }));
  });
}

function healthCheck(req, res) {
  setCors(res, req);
  res.status(200).setHeader("Content-Type", "application/json").end(
    JSON.stringify({ ok: true, message: "antigravity-proxy", target: ANTIGRAVITY_TARGET })
  );
}

function forwardRequest(req, res) {
  if (req.method === "GET") {
    healthCheck(req, res);
    return;
  }
  if (req.method === "POST") {
    forwardPost(req, res);
    return;
  }
  setCors(res, req);
  res.status(405).setHeader("Content-Type", "application/json").end(JSON.stringify({ error: "Method not allowed" }));
}

module.exports = { forwardRequest, ANTIGRAVITY_TARGET };
