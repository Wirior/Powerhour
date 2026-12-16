// Gamma (Chalmers IT) login via OIDC authorization code + PKCE.
// Supabase has no Gamma provider, so the server does the OIDC exchange, finds or
// creates the matching Supabase user, and hands the browser a one-time magic-link
// token hash that it redeems with supabase.auth.verifyOtp for a normal session.
import { createHash, randomBytes } from "node:crypto";

const COOKIE = "gamma_oidc";
const COOKIE_PATH = "/auth/gamma";

interface GammaConfig {
  issuer: string;
  clientId: string;
  clientSecret: string;
}

interface Discovery {
  authorization_endpoint: string;
  token_endpoint: string;
  userinfo_endpoint: string;
}

interface GammaUser {
  sub: string;
  email?: string;
  cid?: string;
  nickname?: string;
  name?: string;
  given_name?: string;
  family_name?: string;
  picture?: string;
}

function config(): GammaConfig | null {
  const clientId = process.env["GAMMA_CLIENT_ID"];
  const clientSecret = process.env["GAMMA_CLIENT_SECRET"];
  if (!clientId || !clientSecret) return null;
  const issuer = (process.env["GAMMA_ISSUER"] ?? "https://auth.chalmers.it").replace(/\/+$/, "");
  return { issuer, clientId, clientSecret };
}

let discoveryCache: { issuer: string; doc: Discovery } | undefined;

async function discover(issuer: string): Promise<Discovery> {
  if (discoveryCache?.issuer === issuer) return discoveryCache.doc;
  const res = await fetch(`${issuer}/.well-known/openid-configuration`);
  if (!res.ok) throw new Error(`Gamma discovery failed (${res.status})`);
  const doc = (await res.json()) as Discovery;
  discoveryCache = { issuer, doc };
  return doc;
}

const b64url = (buf: Buffer) => buf.toString("base64url");

function redirectUri(request: Request): string {
  return process.env["GAMMA_REDIRECT_URI"] ?? `${new URL(request.url).origin}/auth/gamma/callback`;
}

function redirect(location: string, cookie?: string): Response {
  const headers = new Headers({ location, "cache-control": "no-store" });
  if (cookie) headers.append("set-cookie", cookie);
  return new Response(null, { status: 302, headers });
}

function stateCookie(request: Request, value: string, maxAge: number): string {
  const secure = new URL(request.url).protocol === "https:" ? "; Secure" : "";
  return `${COOKIE}=${value}; Path=${COOKIE_PATH}; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}

function readStateCookie(request: Request): { state: string; verifier: string } | null {
  const raw = request.headers
    .get("cookie")
    ?.split(/;\s*/)
    .find((c) => c.startsWith(`${COOKIE}=`))
    ?.slice(COOKIE.length + 1);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(Buffer.from(raw, "base64url").toString("utf8"));
    return typeof parsed?.state === "string" && typeof parsed?.verifier === "string"
      ? parsed
      : null;
  } catch {
    return null;
  }
}

const fail = (request: Request, code: string) =>
  redirect(`/auth?error=${encodeURIComponent(code)}`, stateCookie(request, "", 0));

export async function startGammaLogin(request: Request): Promise<Response> {
  const cfg = config();
  if (!cfg) return fail(request, "not_configured");
  const { authorization_endpoint } = await discover(cfg.issuer);

  const state = b64url(randomBytes(24));
  const verifier = b64url(randomBytes(32));
  const challenge = b64url(createHash("sha256").update(verifier).digest());

  const url = new URL(authorization_endpoint);
  url.search = new URLSearchParams({
    response_type: "code",
    client_id: cfg.clientId,
    redirect_uri: redirectUri(request),
    scope: "openid profile email",
    state,
    code_challenge: challenge,
    code_challenge_method: "S256",
  }).toString();

  const cookie = b64url(Buffer.from(JSON.stringify({ state, verifier })));
  return redirect(url.toString(), stateCookie(request, cookie, 600));
}

export async function finishGammaLogin(request: Request): Promise<Response> {
  const cfg = config();
  if (!cfg) return fail(request, "not_configured");

  const params = new URL(request.url).searchParams;
  if (params.get("error")) return fail(request, "denied");
  const code = params.get("code");
  const saved = readStateCookie(request);
  if (!code || !saved || params.get("state") !== saved.state) return fail(request, "state");

  try {
    const { token_endpoint, userinfo_endpoint } = await discover(cfg.issuer);

    const tokenRes = await fetch(token_endpoint, {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        authorization: `Basic ${Buffer.from(
          `${encodeURIComponent(cfg.clientId)}:${encodeURIComponent(cfg.clientSecret)}`,
        ).toString("base64")}`,
      },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code,
        redirect_uri: redirectUri(request),
        code_verifier: saved.verifier,
      }),
    });
    if (!tokenRes.ok) throw new Error(`token exchange failed (${tokenRes.status})`);
    const { access_token } = (await tokenRes.json()) as { access_token?: string };
    if (!access_token) throw new Error("no access token");

    const infoRes = await fetch(userinfo_endpoint, {
      headers: { authorization: `Bearer ${access_token}` },
    });
    if (!infoRes.ok) throw new Error(`userinfo failed (${infoRes.status})`);
    const gamma = (await infoRes.json()) as GammaUser;
    if (!gamma.sub || !gamma.email) return fail(request, "no_email");

    const tokenHash = await supabaseTokenFor(gamma);
    // Fragment, not query: keeps the one-time token out of server and proxy logs.
    return redirect(
      `/auth/klar#token_hash=${encodeURIComponent(tokenHash)}`,
      stateCookie(request, "", 0),
    );
  } catch (err) {
    console.error("[gamma] login failed", err);
    return fail(request, "failed");
  }
}

async function supabaseTokenFor(gamma: GammaUser): Promise<string> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const email = gamma.email!.toLowerCase();
  const user_metadata = {
    cid: gamma.cid,
    nickname: gamma.nickname,
    full_name: gamma.name ?? [gamma.given_name, gamma.family_name].filter(Boolean).join(" "),
    avatar_url: gamma.picture,
  };
  const app_metadata = { provider: "gamma", gamma_sub: gamma.sub };

  // Gamma emails are verified, so an existing account with the same email is the same person.
  const created = await supabaseAdmin.auth.admin.createUser({
    email,
    email_confirm: true,
    user_metadata,
    app_metadata,
  });
  if (created.error && created.error.code !== "email_exists") throw created.error;

  const link = await supabaseAdmin.auth.admin.generateLink({ type: "magiclink", email });
  if (link.error) throw link.error;

  if (!created.data.user) {
    await supabaseAdmin.auth.admin.updateUserById(link.data.user.id, {
      user_metadata,
      app_metadata: { ...link.data.user.app_metadata, ...app_metadata },
    });
  }
  return link.data.properties.hashed_token;
}
