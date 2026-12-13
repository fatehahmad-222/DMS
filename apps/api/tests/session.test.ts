import { describe, expect, it } from 'vitest';
import { extractSessionToken, hashToken, signSession, verifySession } from '../src/auth/session.js';

describe('session tokens', () => {
  it('signs and verifies a session with tenant context', async () => {
    const userId = '11111111-1111-4111-8111-111111111111';
    const tenantId = '22222222-2222-4222-8222-222222222222';
    const result = await signSession({ userId, tenantId });

    expect(result.token.split('.')).toHaveLength(3);
    expect(result.sessionId).toMatch(/^[0-9a-f-]{36}$/);

    const claims = await verifySession(result.token);
    expect(claims.sub).toBe(userId);
    expect(claims.sid).toBe(result.sessionId);
    expect(claims.tid).toBe(tenantId);
  });

  it('rejects a tampered token', async () => {
    const result = await signSession({
      userId: '11111111-1111-4111-8111-111111111111',
      tenantId: null,
    });
    const [header, payload, signature] = result.token.split('.');
    const tampered = `${header}.${payload}.${signature?.slice(0, -2)}xx`;

    await expect(verifySession(tampered)).rejects.toThrow();
  });

  it('hashes tokens deterministically', async () => {
    expect(hashToken('token')).toBe(hashToken('token'));
    expect(hashToken('token')).not.toBe(hashToken('other'));
    expect(hashToken('token')).toHaveLength(64);
  });

  it('extracts bearer tokens only', () => {
    expect(extractSessionToken({ authorization: 'Bearer abc.def.ghi' })).toBe('abc.def.ghi');
    expect(extractSessionToken({ authorization: 'bearer abc' })).toBe('abc');
    expect(extractSessionToken({ authorization: 'Basic abc' })).toBeUndefined();
    expect(extractSessionToken({})).toBeUndefined();
  });
});
