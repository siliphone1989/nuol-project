import { createRemoteJWKSet, jwtVerify, type JWTPayload } from 'jose'
import { AuthUser } from '@/types'

/**
 * OIDC connector for the institutional SSO (Keycloak, Phase 10).
 *
 * Two integration surfaces:
 *  - Browser SSO: authorization-code flow with PKCE
 *    (/api/auth/sso/login → Keycloak → /api/auth/sso/callback)
 *  - API connector: external programs call the panel API with
 *    `Authorization: Bearer <token>` issued by the same Keycloak realm
 *    (client-credentials or user tokens) — verified against the realm JWKS.
 */

const ISSUER = process.env.OIDC_ISSUER ?? ''
const CLIENT_ID = process.env.OIDC_CLIENT_ID ?? 'panel'
const CLIENT_SECRET = process.env.OIDC_CLIENT_SECRET ?? ''
const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000'
const ADMIN_ROLE = process.env.OIDC_ADMIN_ROLE ?? 'panel-admin'
const SCOPES = process.env.OIDC_SCOPES ?? 'openid profile email'

export const REDIRECT_URI = `${APP_URL}/api/auth/sso/callback`

export function ssoEnabled(): boolean {
  return ISSUER.length > 0
}

// ─── Discovery ────────────────────────────────────────────────────────────────

interface DiscoveryDocument {
  authorization_endpoint: string
  token_endpoint: string
  end_session_endpoint?: string
  jwks_uri: string
  issuer: string
}

let discoveryCache: { doc: DiscoveryDocument; fetchedAt: number } | null = null
const DISCOVERY_TTL = 60 * 60 * 1000 // 1 hour

export async function discover(): Promise<DiscoveryDocument> {
  if (!ssoEnabled()) throw new Error('SSO is not configured (OIDC_ISSUER is empty)')
  if (discoveryCache && Date.now() - discoveryCache.fetchedAt < DISCOVERY_TTL) {
    return discoveryCache.doc
  }
  const res = await fetch(`${ISSUER.replace(/\/$/, '')}/.well-known/openid-configuration`)
  if (!res.ok) throw new Error(`OIDC discovery failed: ${res.status}`)
  const doc = (await res.json()) as DiscoveryDocument
  discoveryCache = { doc, fetchedAt: Date.now() }
  return doc
}

let jwks: ReturnType<typeof createRemoteJWKSet> | null = null

async function getJwks() {
  if (!jwks) {
    const { jwks_uri } = await discover()
    jwks = createRemoteJWKSet(new URL(jwks_uri))
  }
  return jwks
}

// ─── PKCE helpers ─────────────────────────────────────────────────────────────

function base64url(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString('base64url')
}

export function randomToken(bytes = 32): string {
  return base64url(crypto.getRandomValues(new Uint8Array(bytes)))
}

export async function pkceChallenge(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))
  return base64url(new Uint8Array(digest))
}

// ─── Authorization-code flow ──────────────────────────────────────────────────

export async function buildAuthorizationUrl(opts: {
  state: string
  nonce: string
  codeChallenge: string
}): Promise<string> {
  const { authorization_endpoint } = await discover()
  const url = new URL(authorization_endpoint)
  url.searchParams.set('client_id', CLIENT_ID)
  url.searchParams.set('response_type', 'code')
  url.searchParams.set('redirect_uri', REDIRECT_URI)
  url.searchParams.set('scope', SCOPES)
  url.searchParams.set('state', opts.state)
  url.searchParams.set('nonce', opts.nonce)
  url.searchParams.set('code_challenge', opts.codeChallenge)
  url.searchParams.set('code_challenge_method', 'S256')
  return url.toString()
}

interface TokenResponse {
  access_token: string
  id_token: string
  refresh_token?: string
  expires_in: number
  token_type: string
}

export async function exchangeCode(code: string, codeVerifier: string): Promise<TokenResponse> {
  const { token_endpoint } = await discover()
  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    client_id: CLIENT_ID,
    code,
    redirect_uri: REDIRECT_URI,
    code_verifier: codeVerifier,
  })
  if (CLIENT_SECRET) body.set('client_secret', CLIENT_SECRET)

  const res = await fetch(token_endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  })
  if (!res.ok) throw new Error(`Token exchange failed: ${res.status} ${await res.text()}`)
  return (await res.json()) as TokenResponse
}

export async function buildEndSessionUrl(idToken?: string): Promise<string | null> {
  const { end_session_endpoint } = await discover()
  if (!end_session_endpoint) return null
  const url = new URL(end_session_endpoint)
  url.searchParams.set('client_id', CLIENT_ID)
  url.searchParams.set('post_logout_redirect_uri', `${APP_URL}/login`)
  if (idToken) url.searchParams.set('id_token_hint', idToken)
  return url.toString()
}

// ─── Token verification & claim mapping ───────────────────────────────────────

interface KeycloakClaims extends JWTPayload {
  email?: string
  name?: string
  preferred_username?: string
  realm_access?: { roles?: string[] }
  resource_access?: Record<string, { roles?: string[] }>
  azp?: string
  nonce?: string
}

function hasAdminRole(claims: KeycloakClaims): boolean {
  const realmRoles = claims.realm_access?.roles ?? []
  const clientRoles = claims.resource_access?.[CLIENT_ID]?.roles ?? []
  return realmRoles.includes(ADMIN_ROLE) || clientRoles.includes(ADMIN_ROLE)
}

export function claimsToAuthUser(claims: KeycloakClaims): AuthUser {
  const username = claims.preferred_username ?? claims.email ?? claims.sub ?? 'unknown'
  return {
    id: claims.sub ?? '',
    email: claims.email ?? `${username}@nuol.edu.la`,
    name: claims.name ?? username,
    role: hasAdminRole(claims) ? 'admin' : 'user',
    proxmoxUsername: username.includes('@') ? username.split('@')[0] : username,
    createdAt: new Date().toISOString(),
  }
}

/** Verify an ID token from the callback (checks signature, issuer, audience, nonce). */
export async function verifyIdToken(idToken: string, expectedNonce: string): Promise<AuthUser> {
  const keys = await getJwks()
  const { payload } = await jwtVerify(idToken, keys, {
    issuer: (await discover()).issuer,
    audience: CLIENT_ID,
  })
  const claims = payload as KeycloakClaims
  if (claims.nonce !== expectedNonce) throw new Error('ID token nonce mismatch')
  return claimsToAuthUser(claims)
}

/**
 * API connector entry point: verify a bearer access token issued by the
 * institutional SSO. Accepts user tokens and service-account tokens
 * (client-credentials grant). Returns null when invalid or SSO is disabled.
 */
export async function verifyBearerToken(token: string): Promise<AuthUser | null> {
  if (!ssoEnabled()) return null
  try {
    const keys = await getJwks()
    const { payload } = await jwtVerify(token, keys, {
      issuer: (await discover()).issuer,
    })
    const claims = payload as KeycloakClaims
    // Accept tokens minted for this client (audience or authorized party)
    const aud = Array.isArray(claims.aud) ? claims.aud : claims.aud ? [claims.aud] : []
    if (!aud.includes(CLIENT_ID) && claims.azp !== CLIENT_ID) return null
    return claimsToAuthUser(claims)
  } catch {
    return null
  }
}
