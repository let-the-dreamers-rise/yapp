import crypto from "crypto";

const X_AUTH_URL = "https://twitter.com/i/oauth2/authorize";
const X_TOKEN_URL = "https://api.twitter.com/2/oauth2/token";
const X_USERS_ME_URL =
  "https://api.twitter.com/2/users/me?user.fields=profile_image_url,username,name,id";

export interface XOAuthConfig {
  clientId: string;
  clientSecret: string | null;
  redirectUri: string;
}

export function getXOAuthConfig(req: {
  protocol: string;
  get(name: string): string | undefined;
}): XOAuthConfig {
  const clientId = process.env["X_CLIENT_ID"];
  if (!clientId) {
    throw new Error("X_CLIENT_ID is not configured");
  }
  const clientSecret = process.env["X_CLIENT_SECRET"] ?? null;

  let redirectUri = process.env["X_REDIRECT_URI"];
  if (!redirectUri) {
    const host = req.get("host");
    if (!host) {
      throw new Error("Cannot infer redirect URI: missing Host header");
    }
    const proto = host.includes("localhost") ? req.protocol : "https";
    redirectUri = `${proto}://${host}/api/auth/x/callback`;
  }
  return { clientId, clientSecret, redirectUri };
}

function base64UrlEncode(buf: Buffer): string {
  return buf
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

export function createPkcePair(): { verifier: string; challenge: string } {
  const verifier = base64UrlEncode(crypto.randomBytes(32));
  const challenge = base64UrlEncode(
    crypto.createHash("sha256").update(verifier).digest(),
  );
  return { verifier, challenge };
}

export function buildAuthorizeUrl(
  config: XOAuthConfig,
  state: string,
  codeChallenge: string,
): string {
  const params = new URLSearchParams({
    response_type: "code",
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    scope: "tweet.read users.read offline.access",
    state,
    code_challenge: codeChallenge,
    code_challenge_method: "S256",
  });
  return `${X_AUTH_URL}?${params.toString()}`;
}

export interface XTokenResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
  refresh_token?: string;
  scope?: string;
}

export async function exchangeCodeForToken(
  config: XOAuthConfig,
  code: string,
  codeVerifier: string,
): Promise<XTokenResponse> {
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code,
    redirect_uri: config.redirectUri,
    code_verifier: codeVerifier,
    client_id: config.clientId,
  });
  const headers: Record<string, string> = {
    "Content-Type": "application/x-www-form-urlencoded",
  };
  if (config.clientSecret) {
    const basic = Buffer.from(
      `${config.clientId}:${config.clientSecret}`,
    ).toString("base64");
    headers["Authorization"] = `Basic ${basic}`;
  }
  const res = await fetch(X_TOKEN_URL, {
    method: "POST",
    headers,
    body: body.toString(),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`X token exchange failed (${res.status}): ${text}`);
  }
  return (await res.json()) as XTokenResponse;
}

export interface XUserMe {
  id: string;
  username: string;
  name: string;
  profile_image_url?: string;
}

export async function fetchXUser(accessToken: string): Promise<XUserMe> {
  const res = await fetch(X_USERS_ME_URL, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`X users/me failed (${res.status}): ${text}`);
  }
  const json = (await res.json()) as { data: XUserMe };
  return json.data;
}
