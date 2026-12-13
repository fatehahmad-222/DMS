import type { PoolClient } from 'pg';

export interface AuditInput {
  tenantId?: string | null;
  userId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  before?: unknown;
  after?: unknown;
  ip?: string | null;
  userAgent?: string | null;
  requestId?: string | null;
}

export async function recordAudit(
  executor: Pick<PoolClient, 'query'>,
  input: AuditInput,
): Promise<void> {
  await executor.query(
    `insert into audit_logs
       (tenant_id, user_id, action, entity_type, entity_id, before, after, ip, user_agent, request_id)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
    [
      input.tenantId ?? null,
      input.userId ?? null,
      input.action,
      input.entityType,
      input.entityId ?? null,
      input.before === undefined ? null : JSON.stringify(input.before),
      input.after === undefined ? null : JSON.stringify(input.after),
      input.ip ?? null,
      input.userAgent ?? null,
      input.requestId ?? null,
    ],
  );
}
