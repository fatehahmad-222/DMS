# k6 smoke

Run against a running DMS web server (authenticated for meaningful results):

```bash
k6 run tests/load/k6/smoke.js -e BASE_URL=http://127.0.0.1:3000 -e SESSION_COOKIE=<dms_session>
```

The script exercises `/api/dashboard/summary` with small load (5 VUs / 30s).

The latency threshold is a baseline for the remote Supabase database (observed p95 around 5s). Tighten it when running against a local Postgres instance.
