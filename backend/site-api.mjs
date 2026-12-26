// This site's own API surface on the Worker.
//
// Platform-fixed paths (owner-accounts.md) — shapes and storage never vary:
//   POST /api/_site/contact → shipsite_contact_messages (also mounted at the
//     form's own POST /api/contact; same handler, same table, same limits)
//   POST /api/_site/events  → shipsite_events, single {name, path, props, sid}
//   POST /api/_site/reviews → shipsite_reviews, rate-limited 3/day
//   GET  /api/conversion-proof → public shown reviews for the testimonial feed
// Tool contract (backend-contract.md):
//   POST /api/headshots/cloud → metered, auth-gated Replicate batch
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
    .prepare("SELECT COUNT(*) AS n FROM shipsite_contact_messages WHERE payload LIKE ? AND created_at > ?")
    .bind(`%"rl":"${rl}"%`, new Date(Date.now() - 3_600_000).toISOString())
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
    if (kept >= 8) break;
    const v = String(rawValue ?? "").slice(0, 100);
    if (!v) continue;
    props[String(rawKey).slice(0, 40)] = v;
    kept += 1;
  }
  if (visitor.probe) props.probe = "1";
  const sid = String(value.sid ?? "").replace(/[^a-zA-Z0-9:_-]/g, "").slice(0, 100);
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

const ATTIRE = new Set(["dark-suit", "grey-blazer", "crisp-shirt"]);
const BACKGROUNDS = new Set(["studio-grey", "bright-white", "deep-charcoal"]);
const MAX_PHOTO_CHARS = 15 * 1024 * 1024; // 15 MB cap per photo, as uploaded
const MAX_PAYLOAD_CHARS = 60 * 1024 * 1024;
const DATA_URI = /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/;
const BATCH_TTL_MS = 7 * 24 * 3_600_000;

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

async function creditsRemaining(env, userId) {
  const row = await env.DB
    .prepare("SELECT credits_remaining FROM cloud_credits WHERE user_id = ? ORDER BY id DESC LIMIT 1")
    .bind(userId)
    .first();
  return row ? Number(row.credits_remaining) : 0;
}

async function headshotsCloud(request, env) {
  if (request.method !== "POST") return null;
  const user = await currentUser(request, env);
  if (!user) return json({ error: "auth_required" }, 401);
  if (!env.REPLICATE_API_TOKEN || !env.REPLICATE_MODEL) {
    return json({ error: "replicate_not_connected", detail: "owner has not added REPLICATE_API_TOKEN; page shows not connected yet" }, 503);
  }

  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > MAX_PAYLOAD_CHARS) return json({ error: "payload_too_large" }, 413);
  const body = await readJsonBody(request, MAX_PAYLOAD_CHARS);
  if (!body.ok) return json({ error: body.tooLarge ? "payload_too_large" : "invalid_input" }, body.tooLarge ? 413 : 422);
  const value = body.value;
  const selfies = Array.isArray(value?.selfies) ? value.selfies : [];
  const attire = String(value?.attire ?? "");
  const background = String(value?.background ?? "");
  const count = Math.round(Number(value?.count));
  const valid =
    selfies.length >= 4 && selfies.length <= 10 &&
    selfies.every((s) => typeof s === "string" && s.length <= MAX_PHOTO_CHARS && DATA_URI.test(s)) &&
    ATTIRE.has(attire) && BACKGROUNDS.has(background) &&
    count >= 2 && count <= 6;
  if (!valid) return json({ error: "invalid_input" }, 422);

  const idempotencyKey = (request.headers.get("idempotency-key") ?? "").replace(/[^A-Za-z0-9._-]/g, "").slice(0, 100) || null;

  // Durable rate limit: 10 batches per hour per account (contract).
  const recent = await env.DB
    .prepare("SELECT COUNT(*) AS n FROM cloud_batches WHERE user_id = ? AND created_at > ?")
    .bind(user.id, new Date(Date.now() - 3_600_000).toISOString())
    .first();
  if ((recent?.n ?? 0) >= 10) return json({ error: "rate_limited" }, 429);

  // Idempotent replay: the same key returns the same batch, no second
  // decrement, no second Replicate run.
  if (idempotencyKey) {
    const existing = await env.DB
      .prepare("SELECT id, status, candidates, replicate_id FROM cloud_batches WHERE user_id = ? AND idempotency_key = ? ORDER BY created_at DESC LIMIT 1")
      .bind(user.id, idempotencyKey)
      .first();
    if (existing) return finishBatch(env, user, existing.id, existing.status, existing.candidates, existing.replicate_id);
  }

  const credits = await creditsRemaining(env, user.id);
  if (credits < count) return json({ error: "no_credits", detail: "buy a pack to use the cloud lane" }, 402);

  const batchId = shortId("b_");
  const now = new Date();
  await env.DB
    .prepare("INSERT INTO cloud_batches (id, user_id, idempotency_key, status, candidates, replicate_id, created_at, expires_at) VALUES (?, ?, ?, 'processing', '[]', NULL, ?, ?)")
    .bind(batchId, user.id, idempotencyKey, now.toISOString(), new Date(now.getTime() + BATCH_TTL_MS).toISOString())
    .run();
  // Retention cleanup: drop batches past the 7-day window (their URLs are
  // Replicate-hosted and stale by then).
  ctxWaitUntil(env, env.DB.prepare("DELETE FROM cloud_batches WHERE expires_at < ?").bind(now.toISOString()).run());

  const prediction = await fetch("https://api.replicate.com/v1/predictions", {
    method: "POST",
    headers: {
      authorization: `Bearer ${env.REPLICATE_API_TOKEN}`,
      "content-type": "application/json",
      prefer: "wait=45",
    },
    body: JSON.stringify({
      version: env.REPLICATE_MODEL.includes(":") ? env.REPLICATE_MODEL.split(":")[1] : undefined,
      model: env.REPLICATE_MODEL.includes(":") ? undefined : env.REPLICATE_MODEL,
      input: { image: selfies[0], extra_images: selfies.slice(1), attire, background, num_outputs: count },
    }),
  });
  if (!prediction.ok) {
    return json({ error: "render_failed" }, 502);
  }
  const data = await prediction.json();
  const output = Array.isArray(data?.output) ? data.output : typeof data?.output === "string" ? [data.output] : [];
  if (data?.status === "succeeded" && output.length) {
    const candidates = output.map((url, i) => ({ url: String(url), style: `${attire}+${background}`, resolution: "1024px" }));
    return settleBatch(env, user, batchId, idempotencyKey, "complete", candidates, data.id, count);
  }
  // Still rendering: the client re-posts with the same Idempotency-Key; the
  // replay path above polls without a second decrement.
  ctxWaitUntil(env, env.DB.prepare("UPDATE cloud_batches SET replicate_id = ? WHERE id = ?").bind(String(data?.id ?? ""), batchId).run());
  return json({ batch_id: batchId, status: "processing", candidates: [], credits_remaining: credits });
}

function ctxWaitUntil(env, promise) {
  // Fire-and-forget maintenance; D1 client calls return promises we do not
  // await on the response path.
  Promise.resolve(promise).catch(() => {});
}

async function finishBatch(env, user, batchId, status, candidatesJson, replicateId) {
  if (status !== "complete") {
    // A processing batch is polled here: same key, same batch, no decrement.
    if (replicateId && env.REPLICATE_API_TOKEN) {
      const poll = await fetch(`https://api.replicate.com/v1/predictions/${encodeURIComponent(String(replicateId))}`, {
        headers: { authorization: `Bearer ${env.REPLICATE_API_TOKEN}` },
      });
      if (poll.ok) {
        const data = await poll.json();
        const output = Array.isArray(data?.output) ? data.output : typeof data?.output === "string" ? [data.output] : [];
        if (data?.status === "succeeded" && output.length) {
          const candidates = output.map((url) => ({ url: String(url), style: "", resolution: "1024px" }));
          return settleBatch(env, user, batchId, null, "complete", candidates, replicateId, null);
        }
      }
    }
    return json({ batch_id: batchId, status: "processing", candidates: [], credits_remaining: await creditsRemaining(env, user.id) });
  }
  let candidates = [];
  try { candidates = JSON.parse(candidatesJson ?? "[]"); } catch { candidates = []; }
  return json({ batch_id: batchId, status: "complete", candidates, credits_remaining: await creditsRemaining(env, user.id) });
}

async function settleBatch(env, user, batchId, _idempotencyKey, status, candidates, replicateId, decrement) {
  if (decrement) {
    await env.DB
      .prepare("UPDATE cloud_credits SET credits_remaining = MAX(credits_remaining - ?, 0), updated_at = ? WHERE user_id = ?")
      .bind(decrement, new Date().toISOString(), user.id)
      .run();
  }
  await env.DB
    .prepare("UPDATE cloud_batches SET status = ?, candidates = ?, replicate_id = COALESCE(?, replicate_id) WHERE id = ?")
    .bind(status, JSON.stringify(candidates), replicateId ?? null, batchId)
    .run();
  return json({ batch_id: batchId, status, candidates, credits_remaining: await creditsRemaining(env, user.id) });
}

// ------------------------------------------------------------------- pay

function planCatalog(env) {
  // The packs the pricing contract and content/pricing.json sell, in USD,
  // one-time. Free stays free and unlimited on-device; packs differ in the
  // cloud headshot count they grant. Public sales are closed this version,
  // so nothing here is purchasable yet.
  return {
    provider: env.PAYMENT_PROVIDER ?? null,
    currency: "USD",
    salesOpen: false,
    plans: [
      {
        id: "free",
        name: "Free",
        price: { amount: 0, period: "once" },
        entitlements: { onDeviceQualityCheck: true, onDeviceRender: true, downloads: true, cloudHeadshots: 0 },
        limits: { selfiesPerBatch: { min: 4, max: 10 } },
      },
      {
        id: "starter",
        name: "Starter Pack",
        price: { amount: 19, period: "once" },
        entitlements: { cloudHeadshots: 60, headshotsExpire: false, higherResolution: true, fasterRender: true },
        limits: { selfiesPerBatch: { min: 4, max: 10 } },
      },
      {
        id: "pro",
        name: "Pro Pack",
        price: { amount: 39, period: "once" },
        entitlements: { cloudHeadshots: 160, headshotsExpire: false, higherResolution: true, fasterRender: true },
        limits: { selfiesPerBatch: { min: 4, max: 10 } },
      },
    ],
  };
}

async function payWebhook(request, env) {
  // No webhook is registered at the provider while public sales are closed,
  // so nothing legitimate arrives here. Anything that does is acknowledged
  // without side effects: no grant, no event, no purchase record.
  try { await request.json(); } catch { /* body shape irrelevant */ }
  return json({ received: true, granted: false, reason: "sales_closed" });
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
