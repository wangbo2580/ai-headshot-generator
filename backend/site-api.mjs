// This site's own API surface on the Worker.
//
// Platform-fixed paths (owner-accounts.md) — shapes and storage never vary:
//   POST /api/_site/contact → shipsite_contact_messages (also mounted at the
//     form's own POST /api/contact; same handler, same table, same limits)
//   POST /api/_site/events  → shipsite_events, single {name, path, props, sid}
//   POST /api/_site/reviews → shipsite_reviews, rate-limited 3/day
//   GET  /api/conversion-proof → public shown reviews for the testimonial feed
// Tool contract (backend-contract.md):
//   POST /api/headshots/cloud → reserved for authenticated pass holders (sales paused)
// Pay paths: the site's public sales are closed this version
// (publicSalesAllowed false), so checkout/return/portal answer a redirect to
// the pricing page and the webhook acknowledges without side effects; no
// products, prices or webhook exist at the provider yet.
//
// Photos never touch storage on any path: the cloud lane forwards data URIs
// to Replicate within the request and persists only candidate URLs.

const JSON_HEADERS = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" };

function json(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { ...JSON_HEADERS } });
}

function shortId(prefix) {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  return prefix + [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function sha256Hex(text) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// Server-only funnel ids: the browser never records them, and the ingestion
// endpoint refuses them with 400 (owner-accounts.md).
const SERVER_ONLY_EVENTS = new Set([
  "purchase", "refund", "paid_task", "trial_task",
  "checkout_started", "checkout_completed", "checkout_expired", "payment_failed",
]);
const EVENT_NAME = /^[a-z][a-z0-9_]{1,39}$/;

// Per-isolate burst guard. The durable caps live in D1 (contact counts its
// own rows by a pseudonymous key; the cloud lane counts batches per account).
const RATE = new Map();
function rateHit(key, limit, windowMs) {
  const now = Date.now();
  const entry = RATE.get(key) ?? { count: 0, reset: now + windowMs };
  if (entry.reset <= now) {
    entry.count = 0;
    entry.reset = now + windowMs;
  }
  entry.count += 1;
  RATE.set(key, entry);
  if (RATE.size > 5000) RATE.clear();
  return entry.count <= limit;
}

// Per-visitor key. QA's x-shipsite-qa-visit header wins when present (and
// marks the request as a probe); otherwise the connecting address.
function visitorKey(request) {
  const qa = (request.headers.get("x-shipsite-qa-visit") ?? "").trim();
  if (qa) return { key: "qa:" + qa.replace(/[^a-zA-Z0-9:_-]/g, "").slice(0, 64), probe: true };
  return { key: "ip:" + (request.headers.get("cf-connecting-ip") ?? "unknown"), probe: false };
}

function cleanPath(value, fallback = "/") {
  const raw = String(value ?? "").split("?")[0].slice(0, 200);
  return raw.startsWith("/") ? raw : fallback;
}

async function readJsonBody(request, limit = 200_000) {
  const raw = await request.text();
  if (raw.length > limit) return { ok: false, tooLarge: true };
  try {
    return { ok: true, value: JSON.parse(raw) };
  } catch {
    return { ok: false };
  }
}

// ---------------------------------------------------------------- contact

async function contact(request, env) {
  if (request.method !== "POST") return null;
  const visitor = visitorKey(request);
  if (!rateHit("contact:" + visitor.key, 5, 3_600_000)) return json({ ok: false, error: "rate_limited" }, 429);
  const body = await readJsonBody(request);
  if (!body.ok) return json({ ok: false, error: body.tooLarge ? "payload_too_large" : "invalid_body" }, body.tooLarge ? 413 : 400);
  const value = body.value;
  if (!value || typeof value !== "object" || Array.isArray(value)) return json({ ok: false, error: "invalid_body" }, 400);
  const email = String(value.email ?? "").trim();
  const message = String(value.message ?? "").trim();
  const name = String(value.name ?? "").trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 200) return json({ ok: false, error: "invalid_email" }, 422);
  if (!message || message.length > 10_000) return json({ ok: false, error: "invalid_message" }, 422);
  // Pseudonymous rate-limit key: a SHA-256 of the visitor key, never the raw
  // address, so the durable per-visitor cap counts rows without storing who.
  const rl = await sha256Hex(visitor.key);
  const payload = { name: name.slice(0, 200), email, message, rl };
  const row = {
    id: shortId("msg_"),
    path: cleanPath(value.path ?? request.headers.get("referer"), "/contact/"),
    payload: JSON.stringify(payload),
    created_at: new Date().toISOString(),
  };
  const recent = await env.DB
    .prepare("SELECT COUNT(*) AS n FROM shipsite_contact_messages WHERE json_extract(payload, '$.rl') = ? AND created_at > ?")
    .bind(rl, new Date(Date.now() - 3_600_000).toISOString())
    .first();
  if ((recent?.n ?? 0) >= 5) return json({ ok: false, error: "rate_limited" }, 429);
  await env.DB
    .prepare("INSERT INTO shipsite_contact_messages (id, path, payload, created_at) VALUES (?, ?, ?, ?)")
    .bind(row.id, row.path, row.payload, row.created_at)
    .run();
  return json({ ok: true, id: row.id });
}

// ----------------------------------------------------------------- events

async function events(request, env) {
  if (request.method !== "POST") return null;
  const visitor = visitorKey(request);
  if (!rateHit("events:" + visitor.key, 120, 60_000)) return json({ ok: false, error: "rate_limited" }, 429);
  const body = await readJsonBody(request);
  if (!body.ok) return json({ ok: false, error: body.tooLarge ? "payload_too_large" : "invalid_body" }, body.tooLarge ? 413 : 400);
  const value = body.value;
  // Single {name, path, props, sid} objects only; batches are refused.
  if (!value || typeof value !== "object" || Array.isArray(value)) return json({ ok: false, error: "invalid_body" }, 400);
  const name = String(value.name ?? "");
  if (!EVENT_NAME.test(name)) return json({ ok: false, error: "invalid_name" }, 400);
  if (SERVER_ONLY_EVENTS.has(name)) return json({ ok: false, error: "refused", reason: "server_only" }, 400);
  const propsIn = value.props && typeof value.props === "object" && !Array.isArray(value.props) ? value.props : {};
  const props = {};
  let kept = 0;
  for (const [rawKey, rawValue] of Object.entries(propsIn)) {
    // Aggregate measurement never retains a visitor, attempt or checkout reference.
    if (/^(sid|attempt_?id|session_?id|checkout.*|order_?id|payment_?id|user_?id|email)$/i.test(rawKey)) continue;
    if (kept >= 24 && !/^(site_version_id|retry|probe|moment|offer|variant|experiment|tier)$/.test(rawKey)) continue;
    const v = String(rawValue ?? "").slice(0, 100);
    if (!v) continue;
    props[String(rawKey).slice(0, 40)] = v;
    kept += 1;
  }
  if (visitor.probe) props.probe = "1";
  const sid = "";
  const row = {
    id: shortId("evt_"),
    name,
    path: cleanPath(value.path ?? request.headers.get("referer")),
    props: JSON.stringify(props),
    occurred_at: new Date().toISOString(),
    sid,
  };
  await env.DB
    .prepare("INSERT INTO shipsite_events (id, name, path, props, occurred_at, sid) VALUES (?, ?, ?, ?, ?, ?)")
    .bind(row.id, row.name, row.path, row.props, row.occurred_at, row.sid)
    .run();
  return json({ ok: true });
}

// ---------------------------------------------------------------- reviews

async function reviews(request, env, ctx) {
  if (request.method !== "POST") return null;
  const visitor = visitorKey(request);
  if (!rateHit("reviews:" + visitor.key, 3, 86_400_000)) return json({ ok: false, error: "rate_limited" }, 429);
  const body = await readJsonBody(request);
  if (!body.ok) return json({ ok: false, error: body.tooLarge ? "payload_too_large" : "invalid_body" }, body.tooLarge ? 413 : 400);
  const value = body.value;
  if (!value || typeof value !== "object" || Array.isArray(value)) return json({ ok: false, error: "invalid_body" }, 400);
  const ratingRaw = Math.round(Number(value.rating));
  const rating = ratingRaw >= 1 && ratingRaw <= 5 ? ratingRaw : null;
  const comment = String(value.comment ?? "").trim().slice(0, 1000) || null;
  if (rating === null && !comment) return json({ ok: false, error: "invalid_review" }, 422);
  const wantsPublic = value.public === true && Boolean(comment);
  // Public rows pass a moderation filter: anything carrying links or ads
  // stays hidden as spam. (Abuse wording is not detected; a human can flip
  // status in Studio, which is the retractable-evidence contract.)
  const spam = /https?:\/\/|www\.|\[url=/i.test(comment ?? "");
  const row = {
    id: shortId("rev_"),
    rating,
    comment,
    public: wantsPublic ? 1 : 0,
    path: cleanPath(value.path ?? request.headers.get("referer")),
    version: String(env.SHIPSITE_EVENT_VERSION ?? env.CF_VERSION_METADATA?.id ?? "").slice(0, 100) || null,
    status: wantsPublic && spam ? "hidden_spam" : "shown",
    created_at: new Date().toISOString(),
  };
  await env.DB
    .prepare("INSERT INTO shipsite_reviews (id, rating, comment, public, path, version, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(row.id, row.rating, row.comment, row.public, row.path, row.version, row.status, row.created_at)
    .run();
  try {
    await env.DB
      .prepare("INSERT INTO shipsite_events (id, name, path, props, occurred_at, sid) VALUES (?, ?, ?, ?, ?, ?)")
      .bind(shortId("evt_"), "review_submitted", row.path, JSON.stringify({ rating: rating ?? "", public: wantsPublic ? "1" : "0", probe: visitor.probe ? "1" : "" }), row.created_at, "")
      .run();
  } catch {
    // The review is stored; the analytics mirror is best-effort.
  }
  return json({ ok: true, id: row.id, status: row.status });
}

// ------------------------------------------------------- conversion-proof

async function conversionProof(request, env) {
  if (request.method !== "GET") return null;
  let testimonials = [];
  try {
    const result = await env.DB
      .prepare("SELECT id, rating, comment, created_at FROM shipsite_reviews WHERE public = 1 AND status = 'shown' AND rating IS NOT NULL AND comment IS NOT NULL ORDER BY created_at DESC LIMIT 30")
      .all();
    testimonials = (result?.results ?? []).map((r) => ({
      id: r.id,
      rating: r.rating,
      comment: r.comment,
      date: String(r.created_at ?? "").slice(0, 10),
    }));
  } catch {
    testimonials = [];
  }
  return json({ testimonials });
}

// ------------------------------------------------------- headshots/cloud

// The same signed-in session the sign-in kit issues: shipsite_session
// cookie → sha256 → shipsite_sessions.token_hash.
async function currentUser(request, env) {
  const match = (request.headers.get("cookie") ?? "").match(/(?:^|;\s*)shipsite_session=([A-Za-z0-9._-]+)/);
  if (!match) return null;
  try {
    const row = await env.DB
      .prepare("SELECT user_sub, user_email, expires_at FROM shipsite_sessions WHERE token_hash = ? LIMIT 1")
      .bind(await sha256Hex(match[1]))
      .first();
    if (!row) return null;
    if (row.expires_at && new Date(row.expires_at).getTime() < Date.now()) return null;
    return { id: String(row.user_sub), email: row.user_email ?? null };
  } catch {
    return null; // sessions table not created yet → nobody is signed in
  }
}

async function headshotsCloud(request, env) {
  if (request.method !== 'POST') return json({ error: 'method_not_allowed' },405);
  if (!env.OPENAI_API_KEY) return json({ error: 'api_key_missing' },503);
  const user = await currentUser(request, env);
  if (!user) return json({ error: 'sign_in_required' },401);
  return json({error: 'pass_required'},403);
}

function planCatalog(env) {
  const plans = [['free','Free',0,0],['essential','Essential',29,20],['portfolio','Portfolio',39,40]];
  return {provider:env.PAYMENT_PROVIDER ?? null,currency:'USD',salesOpen:false,
    plans:plans.map(([id,name,amount,cloudHeadshots])=>({id,name,price:{amount,period:'once'},
      entitlements:{onDeviceQualityCheck:true,onDeviceRender:true,downloads:true,cloudHeadshots,validDays:amount?31:null}}))};
}

async function pay(request, env) {
  const pathname = new URL(request.url).pathname;
  if (request.method === "GET" && pathname === "/api/pay/plan") return json(planCatalog(env));
  if (request.method === "GET" && pathname === "/api/pay/status") {
    const live = Boolean(env.PAYMENT_MERCHANT_ID && env.PAYMENT_PRIVATE_KEY);
    const test = Boolean(env.PAYMENT_TEST_MERCHANT_ID && env.PAYMENT_TEST_PRIVATE_KEY);
    return json({
      provider: env.PAYMENT_PROVIDER ?? null,
      keysBound: live || test,
      mode: live ? "live" : "test",
      project: env.SHIPSITE_PROJECT_ID ?? null,
      products: [], // none exist: public sales are closed this version
      salesOpen: false,
    });
  }
  if (request.method === "POST" && pathname === "/api/pay/webhook") return payWebhook(request, env);
  if (request.method === "GET" && ["/api/pay/checkout", "/api/pay/return", "/api/pay/portal"].includes(pathname)) {
    // Sales are closed: no checkout exists anywhere on the site, so a direct
    // visit answers a redirect to the pricing page, not an error page.
    return new Response(null, { status: 302, headers: { location: "/pricing/", "cache-control": "no-store" } });
  }
  return null;
}

// ------------------------------------------------------------------ auth

async function authFallback(request, env) {
  const pathname = new URL(request.url).pathname;
  if (pathname === "/api/auth/config" && request.method === "GET") {
    // The sign-in broker pair is not bound yet; nothing sign-in renders.
    return json({ sign_in_ready: false, unified_broker: false });
  }
  if (pathname === "/api/auth/me" && request.method === "GET") return json({ signedIn: false });
  if (pathname === "/api/auth/logout") {
    return new Response(null, {
      status: 204,
      headers: { "set-cookie": "shipsite_session=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax" },
    });
  }
  if (pathname === "/api/auth/google/start") {
    if ((request.headers.get("accept") ?? "").includes("application/json")) return json({ error: "auth_not_configured" }, 503);
    return Response.redirect(new URL("/?sign-in=unavailable", request.url).href, 302);
  }
  return null;
}

// ------------------------------------------------------------- indexnow

function indexnow(request, env) {
  if (request.method !== "GET") return null;
  const key = env.INDEXNOW_KEY ?? "";
  if (!key) return null;
  return new Response(`${key}\n`, {
    status: 200,
    headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=86400" },
  });
}

// ------------------------------------------------------------- dispatch

export async function handleSiteApi(request, env, ctx) {
  const pathname = new URL(request.url).pathname;
  if (pathname === "/indexnow-key.txt") return indexnow(request, env);
  if (pathname.startsWith("/api/auth/")) return authFallback(request, env);
  if (pathname === "/api/contact" || pathname === "/api/_site/contact") return contact(request, env);
  if (pathname === "/api/_site/events") return events(request, env);
  if (pathname === "/api/_site/reviews") return reviews(request, env, ctx);
  if (pathname === "/api/conversion-proof") return conversionProof(request, env);
  if (pathname === "/api/headshots/cloud") return headshotsCloud(request, env);
  if (pathname.startsWith("/api/pay/")) return pay(request, env);
  return null;
}
