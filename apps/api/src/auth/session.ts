import { createHash, randomUUID } from 'node:crypto';
import { jwtVerify, SignJWT, type JWTPayload } from 'jose';
import { config } from '../config.js';

export const SESSION_COOKIE = 'dms_session';
const ISSUER = 'dms';
const AUDIENCE = 'dms-api';
const secret = new TextEncoder().encode(config.authSecret);

export interface SessionClaims extends JWTPayload {
  sid: string;
  tid: string | null;
}

export async function signSession(input: {
  userId: string;
  tenantId: string | null;
  sessionId?: string;
}): Promise<{ token: string; sessionId: string; expiresAt: Date }> {
  const sessionId = input.sessionId ?? randomUUID();
  const issuedAt = Math.floor(Date.now() / 1000);
  const expiresAt = new Date((issuedAt + config.sessionTtlDays * 86_400) * 1000);
  const token = await new SignJWT({ sid: sessionId, tid: input.tenantId })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setSubject(input.userId)
    .setIssuer(ISSUER)
    .setAudience(AUDIENCE)
    .setIssuedAt(issuedAt)
    .setExpirationTime(Math.floor(expiresAt.getTime() / 1000))
    .sign(secret);
  return { token, sessionId, expiresAt };
}

export async function verifySession(token: string): Promise<SessionClaims> {
  const { payload } = await jwtVerify(token, secret, {
    issuer: ISSUER,
    audience: AUDIENCE,
    algorithms: ['HS256'],
  });
  if (typeof payload.sub !== 'string' || typeof payload.sid !== 'string') {
    throw new Error('invalid session token');
  }
  return payload as SessionClaims;
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function extractSessionToken(headers: {
  authorization?: string;
}): string | undefined {
  const header = headers.authorization;
  if (!header) return undefined;
  const [scheme, value] = header.split(' ');
  if (!scheme || !value || scheme.toLowerCase() !== 'bearer') return undefined;
  return value.trim() || undefined;
}
