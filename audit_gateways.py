# Read-only audit: which endpoint providers exist, exclusive model counts, provider_type
import re, os, sys
import psycopg2

env = {}
for line in open("/home/ubuntu/.hermes/.env"):
    m = re.match(r"^([A-Z_]+)=(.*)$", line.strip())
    if m:
        env[m.group(1)] = m.group(2)

conn = psycopg2.connect(env["SUPABASE_DB_URL"], connect_timeout=30)
cur = conn.cursor()

sql = """
WITH ep AS (
  SELECT endpoint_provider, COUNT(DISTINCT model_id) AS n_models
  FROM model_endpoints
  WHERE fetched_at > now() - interval '3 days'
  GROUP BY endpoint_provider
), excl AS (
  SELECT e.endpoint_provider, COUNT(DISTINCT e.model_id) AS n_exclusive
  FROM model_endpoints e
  WHERE e.fetched_at > now() - interval '3 days'
    AND NOT EXISTS (
      SELECT 1 FROM model_endpoints e2
      WHERE e2.model_id = e.model_id
        AND e2.endpoint_provider <> e.endpoint_provider
        AND e2.fetched_at > now() - interval '3 days'
    )
  GROUP BY e.endpoint_provider
)
SELECT ep.endpoint_provider, ep.n_models, COALESCE(excl.n_exclusive, 0),
       COALESCE(p.provider_type, 'NONE')
FROM ep
LEFT JOIN excl ON excl.endpoint_provider = ep.endpoint_provider
LEFT JOIN providers p ON p.name = ep.endpoint_provider
ORDER BY ep.n_models DESC
"""
cur.execute(sql)
print("endpoint_provider | n_models | n_exclusive | provider_type")
for row in cur.fetchall():
    print(" | ".join(str(x) for x in row))

conn.close()
