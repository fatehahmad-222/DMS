import type { FastifyReply } from 'fastify';
import { config } from '../config.js';
import { SESSION_COOKIE } from './session.js';

const baseOptions = {
  path: '/',
  httpOnly: true,
  sameSite: 'lax' as const,
  secure: config.cookieSecure,
  domain: config.cookieDomain,
};

export function setSessionCookie(reply: FastifyReply, token: string): void {
  reply.setCookie(SESSION_COOKIE, token, {
    ...baseOptions,
    maxAge: config.sessionTtlDays * 86_400,
  });
}

export function clearSessionCookie(reply: FastifyReply): void {
  reply.clearCookie(SESSION_COOKIE, baseOptions);
}
