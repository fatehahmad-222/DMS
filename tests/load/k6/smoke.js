import http from 'k6/http';
import { check, sleep } from 'k6';

export const options = { vus: 5, duration: '30s', thresholds: { http_req_failed: ['rate<0.05'], http_req_duration: ['p(95)<8000'] } };
const ENV = globalThis.__ENV ?? {};
const BASE = ENV.BASE_URL || 'http://127.0.0.1:3000';
const COOKIE = ENV.SESSION_COOKIE || '';

export default function () {
  const headers = COOKIE ? { Cookie: `dms_session=${COOKIE}` } : {};
  const res = http.get(`${BASE}/api/dashboard/summary`, { headers });
  check(res, { 'status 200/401': (r) => r.status === 200 || r.status === 401 });
  sleep(1);
}
