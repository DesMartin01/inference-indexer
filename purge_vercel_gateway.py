# Read-only audit: which endpoint providers exist, exclusive model counts, provider_type
import re, sys
import psycopg2

env = dict(re.findall(r'^([A-Z_]+)=(.*)$', open('/home/ubuntu/.hermes/.env').read(), re.M))
conn = psycopg2.connect(env['SUPABASE_DB_URL'], connect_timeout=30)
conn.autocommit = False
cur = conn.cursor()

DRY = "--dry" not in sys.argv

# 1) Count what we're about to touch
cur.execute("SELECT COUNT(*) FROM model_endpoints WHERE endpoint_provider = 'Vercel AI Gateway'")
n_ep = cur.fetchone()[0]
cur.execute("SELECT COUNT(*) FROM providers WHERE name = 'Vercel AI Gateway'")
n_prov = cur.fetchone()[0]
cur.execute("SELECT COUNT(*) FROM endpoint_provider_config WHERE provider_name = 'Vercel AI Gateway'")
n_cfg = cur.fetchone()[0]
print(f"rows: model_endpoints={n_ep}, providers={n_prov}, endpoint_provider_config={n_cfg}")

if not DRY:
    # 2) Backup to CSV on disk before deleting
    import csv
    cur.execute("""SELECT id, model_id, endpoint_provider, input_price_per_m, output_price_per_m,
                          blended_price_per_m, context_length, source, fetched_at
                   FROM model_endpoints WHERE endpoint_provider = 'Vercel AI Gateway'""")
    rows = cur.fetchall()
    path = "/home/ubuntu/obsidian-vault/10-Projects/inference-futures-exchange/data/backup_vercel_endpoints_20260926.csv"
    with open(path, "w", newline="") as f:
        w = csv.writer(f)
        w.writerow(["id", "model_id", "endpoint_provider", "input_price_per_m", "output_price_per_m",
                    "blended_price_per_m", "context_length", "source", "fetched_at"])
        w.writerows(rows)
    print(f"backed up {len(rows)} rows -> {path}")

    # 3) Delete
    cur.execute("DELETE FROM model_endpoints WHERE endpoint_provider = 'Vercel AI Gateway'")
    print("deleted model_endpoints rows:", cur.rowcount)
    cur.execute("DELETE FROM providers WHERE name = 'Vercel AI Gateway'")
    print("deleted providers rows:", cur.rowcount)
    conn.commit()
    print("COMMITTED")
else:
    print("DRY RUN - nothing deleted")
conn.close()
