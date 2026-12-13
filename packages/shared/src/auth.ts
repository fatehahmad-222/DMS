export interface RoleSummary {
  id: string;
  code: string;
  name: string;
}

export interface AuthUser {
  id: string;
  tenantId: string;
  email: string;
  fullName: string;
  phone?: string | null;
  isPlatformAdmin: boolean;
  roles: RoleSummary[];
  permissions: string[];
  branchIds: string[];
  routeIds: string[];
  warehouseIds: string[];
  staffId?: string | null;
  retailerId?: string | null;
  locale?: string;
  mustChangePassword?: boolean;
  tenant?: {
    id: string;
    name: string;
    code: string;
    currency: string;
    locale: string;
    status: string;
    logoUrl?: string | null;
  } | null;
}

export interface SessionTokenPayload {
  sub: string;
  tenantId: string;
  email: string;
  roleCodes: string[];
  permissions: string[];
  branchIds?: string[];
  routeIds?: string[];
  platformAdmin?: boolean;
  sid?: string;
}

export interface TenantSummary {
  id: string;
  code: string;
  name: string;
  currency: string;
  locale: string;
  status: string;
  planId?: string | null;
  planName?: string | null;
  planCode?: string | null;
  trialEndsAt?: string | null;
  createdAt?: string;
  usage?: {
    users: number;
    invoicesThisMonth: number;
    storageMb: number;
  };
}

export interface ApiSuccess<T> {
  data: T;
  meta?: Record<string, unknown>;
}
