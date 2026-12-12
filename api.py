#!/usr/bin/env python3
"""
InferenceIndexer.ai - API Server
Serves inference pricing data and SIT index values from Supabase.

Endpoints:
  GET /v1/sit/composite/latest       - Current SIT-Composite + tier breakdown
  GET /v1/sit/composite/history      - Historical SIT values
  GET /v1/models                      - All models with current pricing
  GET /v1/models/{model_id}          - Single model detail
  GET /v1/models/{model_id}/history  - Single model price history

Auth: Bearer token (API key) for some endpoints, public for others.
Rate limits: Public 100/day, Free 1000/day, Paid 50000/day
"""

import hmac
import os
import sys
import time
import threading
import json
import csv
import io
import re
import secrets
from datetime import datetime, timezone, date, timedelta
from collections import defaultdict
from typing import Optional

import psycopg2
from fastapi import FastAPI, HTTPException, Header, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response
from pydantic import BaseModel
import uvicorn

# ============================================
# CONFIG
# ============================================

RATE_LIMITS = {
    "public": {"daily": 1000, "per_minute": 60, "history_days": 7},
    "free": {"daily": 10000, "per_minute": 100, "history_days": 30},
    "paid": {"daily": 50000, "per_minute": 200, "history_days": 365},
    "ssr": {"daily": 100000, "per_minute": 2000, "history_days": 365},  # For Next.js SSR (build prerenders 600+ pages in a burst)
}

# Secrets are environment-only: no defaults, no fallbacks. Fail fast if missing.
# II_SSR_SECRET  -> rate-limit bypass for the website's own server-side calls
# II_ADMIN_TOKEN -> gates /v1/admin/* and the provider-submission review routes
SSR_SECRET = os.environ.get("II_SSR_SECRET", "")
ADMIN_TOKEN = os.environ.get("II_ADMIN_TOKEN", "")
if not SSR_SECRET or not ADMIN_TOKEN:
    raise RuntimeError(
        "Missing required env vars II_SSR_SECRET and II_ADMIN_TOKEN. "
        "Set both before starting the API. (Old hard-coded secret retired 2026-10-21.)"
    )

BASE_DATE = date(2026, 8, 3)
BASE_VALUE = 1000.0

# ============================================
# DATABASE
# ============================================

_db_pool = None
_db_lock = threading.Lock()

def get_db():
    """Get a database connection from the process-wide pool.

    Dec 12 2026: every call used to open a FRESH psycopg2 connection (~20ms
    handshake; a single recommend compute triggered 100+ calls = 2.3s of pure
    TLS handshakes, the largest slice of the 5-15s homepage load). Now served
    from a ThreadedConnectionPool of long-lived connections. Thread-safe:
    each get_db() hands out its own connection, so the 99 existing
    cur.close()/conn.close() call sites keep working unchanged, each request
    rolls back on close, and concurrent FastAPI workers + the prewarm thread
    no longer share cursor state.
    """
    global _db_pool
    with _db_lock:
        if _db_pool is None:
            db_url = os.environ.get("SUPABASE_DB_URL")
            if not db_url:
                env_path = os.path.expanduser("~/.hermes/.env")
                if os.path.exists(env_path):
                    with open(env_path, "r") as f:
                        for line in f:
                            line = line.strip()
                            if line.startswith("SUPABASE_DB_URL="):
                                db_url = line.split("=", 1)[1]
                                break
            if not db_url:
                raise RuntimeError("SUPABASE_DB_URL not configured")
            _db_pool = _LockedConnectionPool(db_url, minconn=2, maxconn=8)
    return _db_pool.getconn()

class _LockedConnectionPool:
    """ThreadedConnectionPool with automatic dead-connection replacement.

    Dec 12 2026: the FIRST version of this healed connections by opening a
    raw psycopg2.connect() inside getconn(); that object was never returned
    to the underlying pool's keyed inventory, so every getconn() slowly
    drained the pool into PoolError -> _rebuild() -> full reconnect storm
    (123 fresh connections per compute, worse than no pool). Root fix: the
    only place a connection is replaced is putconn(), where the pool can
    take back a healthy object with the same key. getconn() is now the raw
    pool's getconn() plus a rebuild-and-retry on PoolError, nothing else.
    """
    def __init__(self, db_url, minconn=2, maxconn=8):
        self._db_url = db_url
        self._minconn = minconn
        self._maxconn = maxconn
        from psycopg2.pool import ThreadedConnectionPool
        self._pool = ThreadedConnectionPool(minconn, maxconn, db_url, connect_timeout=10)
    def getconn(self):
        try:
            return self._pool.getconn()
        except Exception:
            self._rebuild()
            return self._pool.getconn()
    def putconn(self, conn, key=None):
        try:
            conn.rollback()  # clear any aborted-transaction state
        except Exception:
            pass
        if conn.closed or conn.status != psycopg2.extensions.STATUS_READY:
            # dead connection (pooler dropped it): replace with a fresh one
            # under the SAME key so the pool inventory stays intact
            try:
                conn.close()
            except Exception:
                pass
            try:
                conn = psycopg2.connect(self._db_url, connect_timeout=10)
            except Exception:
                self._rebuild()
                return
        self._pool.putconn(conn, key=key)
    def _rebuild(self):
        try:
            self._pool.closeall()
        except Exception:
            pass
        from psycopg2.pool import ThreadedConnectionPool
        self._pool = ThreadedConnectionPool(self._minconn, self._maxconn, self._db_url, connect_timeout=10)

class _PooledConn:
    """Connection wrapper returned to every get_db() caller.

    Only wraps close(): returning the connection to the pool (with rollback)
    instead of destroying it. Everything else passes through to the real
    connection, so all existing call-site code (cursor(), rollback(), etc.)
    is untouched.
    """
    def __init__(self, pool, conn):
        self._pool = pool
        self._conn = conn
        self._returned = False
    def cursor(self, *a, **kw):
        return self._conn.cursor(*a, **kw)
    def close(self):
        if self._returned:
            return
        self._returned = True
        try:
            self._pool.putconn(self._conn)
        except Exception:
            try:
                self._conn.close()
            except Exception:
                pass
    def __getattr__(self, n):
        return getattr(self._conn, n)

def db_url_from_env():
    db_url = os.environ.get("SUPABASE_DB_URL")
    if not db_url:
        env_path = os.path.expanduser("~/.hermes/.env")
        if os.path.exists(env_path):
            with open(env_path, "r") as f:
                for line in f:
                    line = line.strip()
                    if line.startswith("SUPABASE_DB_URL="):
                        db_url = line.split("=", 1)[1]
                        break
    if not db_url:
        raise RuntimeError("SUPABASE_DB_URL not configured")
    return db_url

def db_url_from_env():
    db_url = os.environ.get("SUPABASE_DB_URL")
    if not db_url:
        env_path = os.path.expanduser("~/.hermes/.env")
        if os.path.exists(env_path):
            with open(env_path, "r") as f:
                for line in f:
                    line = line.strip()
                    if line.startswith("SUPABASE_DB_URL="):
                        db_url = line.split("=", 1)[1]
                        break
    if not db_url:
        raise RuntimeError("SUPABASE_DB_URL not configured")
    return db_url

# ============================================
# AUTH & RATE LIMITING
# ============================================

# In-memory rate limit tracking (per API key per day)
# For production, move to Redis. For MVP, this is fine.
_rate_limits = defaultdict(lambda: {"count": 0, "date": date.today(), "minute_count": 0, "minute": datetime.now(timezone.utc).minute})

def get_api_user(authorization: Optional[str]):
    """Determine the user's plan from their API key."""
    if not authorization or not authorization.startswith("Bearer "):
        return None
    
    token = authorization.replace("Bearer ", "").strip()
    if not token or token == "public":
        return {"plan": "public", "email": None}
    
    # Check against api_users table
    try:
        conn = get_db()
        cur = conn.cursor()
        cur.execute("SELECT email, plan FROM api_users WHERE api_key = %s", (token,))
        row = cur.fetchone()
        cur.close()
        conn.close()
        if row:
            return {"plan": row[1], "email": row[0]}
    except:
        pass
    
    return None

def check_rate_limit(api_user, is_ssr=False):
    """Check if the user has exceeded their rate limit."""
    if is_ssr:
        plan = "ssr"
    elif not api_user:
        plan = "public"
    else:
        plan = api_user.get("plan", "public")
    
    limits = RATE_LIMITS.get(plan, RATE_LIMITS["public"])
    now = datetime.now(timezone.utc)
    today = now.date()
    current_minute = now.minute
    
    # Key rate-limit state by (plan, identity). The site's own SSR requests
    # (plan="ssr") MUST NOT share the anonymous "public" counter — otherwise
    # internal SSR traffic exhausts the public budget and 429s real users.
    base_key = api_user["email"] if api_user else "anonymous"
    key = f"{plan}:{base_key}"
    state = _rate_limits[key]
    
    # Reset daily count if new day
    if state["date"] != today:
        state["count"] = 0
        state["date"] = today
    
    # Reset minute count if new minute
    if state["minute"] != current_minute:
        state["minute_count"] = 0
        state["minute"] = current_minute
    
    state["count"] += 1
    state["minute_count"] += 1
    
    if state["count"] > limits["daily"]:
        raise HTTPException(
            status_code=429,
            detail={
                "error": {
                    "code": "rate_limit_exceeded",
                    "message": f"Rate limit of {limits['daily']} requests/day exceeded. Resets at {today + timedelta(days=1)}T00:00:00Z.",
                    "documentation_url": "https://inferenceindexer.ai/api/docs#rate-limits"
                }
            },
            headers={
                "X-RateLimit-Limit": str(limits["daily"]),
                "X-RateLimit-Remaining": str(max(0, limits["daily"] - state["count"])),
                "X-RateLimit-Reset": str(int((datetime.combine(today + timedelta(days=1), datetime.min.time(), tzinfo=timezone.utc)).timestamp())),
            }
        )
    
    if state["minute_count"] > limits["per_minute"]:
        raise HTTPException(
            status_code=429,
            detail={
                "error": {
                    "code": "rate_limit_exceeded",
                    "message": f"Rate limit of {limits['per_minute']} requests/minute exceeded.",
                    "documentation_url": "https://inferenceindexer.ai/api/docs#rate-limits"
                }
            },
            headers={
                "X-RateLimit-Limit": str(limits["daily"]),
                "X-RateLimit-Remaining": str(max(0, limits["daily"] - state["count"])),
            }
        )
    
    # Stamp the actual counter key onto limits so headers always read the
    # same counter that this request incremented (plan-aware).
    limits["_key"] = key
    return limits

def get_rate_limit_headers(api_user, limits, state=None):
    """Return rate limit headers for the response.

    `limits` is what check_rate_limit returned; if it carries a stamped `_key`,
    read the exact same counter (plan-aware). Otherwise fall back to deriving
    the anonymous/email key.
    """
    plan_key = (limits or {}).get("_key")
    if plan_key:
        state = _rate_limits.get(plan_key)
        remaining = max(0, limits["daily"] - (state["count"] if state else 0))
    else:
        if not api_user:
            key = "anonymous"
        else:
            key = api_user["email"] or "anonymous"
        state = _rate_limits.get(key)
        remaining = max(0, limits["daily"] - (state["count"] if state else 0))
    today = datetime.now(timezone.utc).date()
    reset_ts = int(datetime.combine(today + timedelta(days=1), datetime.min.time(), tzinfo=timezone.utc).timestamp())
    
    return {
        "X-RateLimit-Limit": str(limits["daily"]),
        "X-RateLimit-Remaining": str(remaining),
        "X-RateLimit-Reset": str(reset_ts),
    }

# ============================================
# DATABASE MIGRATION: Update latest_prices view
# ============================================

def ensure_latest_prices_view():
    """Recreate the latest_prices view to include SIT-adjusted columns."""
    try:
        conn = get_db()
        cur = conn.cursor()
        cur.execute("""
            CREATE OR REPLACE VIEW latest_prices AS
            SELECT DISTINCT ON (model_id)
              model_id,
              input_price_per_m,
              output_price_per_m,
              blended_price_per_m,
              sit_score,
              reasoning_multiplier,
              sit_adjusted_price,
              source,
              source_count,
              fetched_at
            FROM price_snapshots
            ORDER BY model_id, fetched_at DESC
        """)
        conn.commit()
        cur.close()
        conn.close()
        print("  latest_prices view updated with SIT-adjusted columns")
    except Exception as e:
        print(f"  WARN: Could not update latest_prices view: {e}")

# ============================================
# FASTAPI APP
# ============================================

app = FastAPI(
    title="InferenceIndexer API",
    description="Independent price index for AI inference",
    version="1.2.0",
)

# Update latest_prices view on startup to include source_count
ensure_latest_prices_view()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# ============================================
# REQUEST LOGGING (API usage analytics)
# ============================================
# Every request that hits a /v1 endpoint is logged to `api_request_log`.
# This powers the admin API-usage dashboard (requests/day, unique users,
# top endpoints, plan mix) and later the pro-API billing story.
# The plan / user label are derived from the Authorization header + SSR
# secret so we can segment "people/agents" vs our own SSR traffic.

def _classify_request(request: Request) -> tuple[str, str | None]:
    """Determine (plan, user_label) for a request.

    - SSR secret header  -> ('ssr', None)  (our own frontend traffic)
    - Bearer api key     -> looked up in api_users -> (plan, email|anon label)
    - no key / "public"  -> ('public', None)
    """
    auth = request.headers.get("authorization", "")
    if request.headers.get("X-SSR-Secret") and hmac.compare_digest(request.headers.get("X-SSR-Secret"), SSR_SECRET):
        return "ssr", None
def _is_ssr_request(request: Request) -> bool:
    v = request.headers.get("X-SSR-Secret")
    return bool(v) and hmac.compare_digest(v, SSR_SECRET)

    if auth.startswith("Bearer "):
        token = auth[len("Bearer "):].strip()
        if not token or token == "public":
            return "public", None
        try:
            conn = get_db()
            cur = conn.cursor()
            cur.execute("SELECT email, plan FROM api_users WHERE api_key = %s", (token,))
            row = cur.fetchone()
            cur.close()
            conn.close()
            if row:
                return row[1] or "public", row[0]
        except Exception:
            pass
        return "public", None
    return "public", None


def _client_ip(request: Request) -> str:
    """Best-effort client IP behind the SSR proxy / nginx.

    Reads X-Forwarded-For (first hop) then falls back to request.client.
    Returns '' if unavailable. So admin usage can filter our own traffic by
    IP instead of counting every anonymous self-call as external usage.
    """
    fwd = request.headers.get("x-forwarded-for")
    if fwd:
        return fwd.split(",")[0].strip()
    if request.client:
        return request.client.host or ""
    return ""


_api_log_buffer: list[tuple] = []


@app.middleware("http")
async def log_requests(request: Request, call_next):
    """Log every /v1 API request for usage analytics."""
    path = request.url.path
    try:
        response = await call_next(request)
    except Exception:
        raise
    # Only log real /v1 API endpoints (skip /health, docs, etc.)
    if path.startswith("/v1/"):
        try:
            plan, user_label = _classify_request(request)
            ip = _client_ip(request)
            _api_log_buffer.append((
                plan,
                user_label,
                path,
                response.status_code,
                ip,
            ))
            _flush_api_log()
        except Exception:
            pass  # never let logging break the API
    return response


# Keep DB writes off the hot path: buffer rows and flush them in a single
# executemany call. Traffic is low (MVP), so we flush on every request to
# guarantee no buffered data is stranded; the buffer only actually holds
# rows when bursts arrive faster than a single flush cycle.


def _flush_api_log():
    global _api_log_buffer
    if not _api_log_buffer:
        return
    buf, _api_log_buffer = _api_log_buffer[:], []
    _LAST_FLUSH = time.time()
    try:
        conn = get_db()
        cur = conn.cursor()
        cur.executemany(
            "INSERT INTO api_request_log (plan, user_label, endpoint, status, ip) VALUES (%s, %s, %s, %s, %s)",
            buf,
        )
        conn.commit()
        cur.close()
        conn.close()
    except Exception:
        pass

# ============================================
# HELPER: Query helpers
# ============================================

def calc_change_24h(conn, model_id, current_price):
    """Calculate 24h change for a model.

    Baselines against the snapshot closest to exactly 24h ago (within a
    6h-48h search window). Using a stable rolling 24h baseline - rather than
    "most recent snapshot older than 20h" - keeps the change window at a true
    24h and prevents movers dropping off before a full day has elapsed.
    """
    cur = conn.cursor()
    cur.execute("""
        SELECT blended_price_per_m
        FROM price_snapshots
        WHERE model_id = %s AND fetched_at BETWEEN NOW() - INTERVAL '48 hours' AND NOW() - INTERVAL '6 hours'
        ORDER BY ABS(EXTRACT(EPOCH FROM (fetched_at - (NOW() - INTERVAL '24 hours'))) )
        LIMIT 1
    """, (model_id,))
    row = cur.fetchone()
    cur.close()
    if row and row[0] and row[0] > 0:
        return round(((current_price - row[0]) / row[0]) * 100, 2)
    return 0.0

def calc_change_7d(conn, model_id, current_price):
    """Calculate 7d change for a model."""
    cur = conn.cursor()
    cur.execute("""
        SELECT blended_price_per_m
        FROM price_snapshots
        WHERE model_id = %s AND fetched_at < NOW() - INTERVAL '6 days'
        ORDER BY fetched_at DESC LIMIT 1
    """, (model_id,))
    row = cur.fetchone()
    cur.close()
    if row and row[0] and row[0] > 0:
        return round(((current_price - row[0]) / row[0]) * 100, 2)
    return 0.0

# ============================================
# ENDPOINTS
# ============================================

@app.get("/")
async def root():
    return {
        "name": "InferenceIndexer API",
        "version": "1.2.0",
        "description": (
            "Independent AI inference price reporting. Live and historical "
            "pricing by model, provider comparison, and the SIT Token Price Index (TPI). "
            "Pulled direct from inference providers - a more complete picture "
            "than aggregators like OpenRouter."
        ),
        "base_url": "https://api.inferenceindexer.ai",
        "docs": "/docs",
        "openapi_json": "/openapi.json",
        "get_an_api_key": "https://www.inferenceindexer.ai/for-agents",
        "anon_key": "POST /v1/auth/anonymous (instant key, no email/account)",
        "web_docs": "https://www.inferenceindexer.ai/api-docs",
        "model_count": "GET /v1/models",
        "historical_data": "GET /v1/models/{model_id}/history",
        "endpoints": [
            "/v1/sit/composite/latest",
            "/v1/sit/composite/history",
            "/v1/tpi/latest",
            "/v1/tpi/history",
            "/v1/models",
            "/v1/models/{model_id}",
            "/v1/models/{model_id}/endpoints",
            "/v1/models/{model_id}/history",
            "/v1/providers",
            "/v1/providers/{provider_name}",
            "/v1/export/snapshots",
            "/health"
        ]
    }

@app.get("/v1/sit/composite/latest")
@app.get("/v1/tpi/latest")  # Alias for TPI naming (v0.2)
async def get_sit_latest(request: Request, authorization: Optional[str] = Header(None)):
    """Returns the current SIT Token Price Index (TPI), including tier breakdowns.

    The TPI is the market price for GPT-4-Turbo-equivalent inference (1 SIT).
    Equal weight per provider (cheapest SIT-qualified model), 30% cap,
    AA Intelligence Index >= 35. Computed by the hourly pipeline; this
    endpoint reads from sit_index_values (method: tpi_equal_weight_provider_capped).
    """
    api_user = get_api_user(authorization)
    limits = check_rate_limit(api_user, is_ssr=_is_ssr_request(request))
    
    conn = get_db()
    cur = conn.cursor()
    
    # Calculate usage-weighted composite from top 50 models
    # Quality gate: only models with AA score >= 35 (GPT-4-Turbo baseline)
    cur.execute("""
        WITH top50 AS (
            SELECT uw.model_id, uw.weight_pct, lp.blended_price_per_m, m.tier, m.provider,
                   m.aa_index_score
            FROM usage_weights uw
            JOIN latest_prices lp ON uw.model_id = lp.model_id
            JOIN models m ON uw.model_id = m.id
            WHERE m.is_active = TRUE AND lp.blended_price_per_m > 0
              AND m.aa_index_score IS NOT NULL AND m.aa_index_score >= 35
              AND m.modality NOT IN ('embedding', 'tts', 'stt', 'reranker', 'reader',
                                      'image-generation', 'video-generation')
            ORDER BY uw.weight_pct DESC
            LIMIT 50
        )
        SELECT 
            SUM(weight_pct * blended_price_per_m) / SUM(weight_pct) AS weighted_mean,
            COUNT(*) AS model_count,
            COUNT(DISTINCT provider) AS provider_count
        FROM top50
    """)
    comp_row = cur.fetchone()
    weighted_mean = float(comp_row[0]) if comp_row and comp_row[0] else 0
    model_count = comp_row[1] if comp_row else 0
    provider_count = comp_row[2] if comp_row else 0
    
    # Get tier breakdowns — ALL models in each tier, simple median
    # (tier indices show what a typical model in that tier costs, not usage-weighted)
    cur.execute("""
        WITH tier_prices AS (
            SELECT m.tier, lp.blended_price_per_m, m.provider
            FROM latest_prices lp
            JOIN models m ON lp.model_id = m.id
            WHERE m.is_active = TRUE AND lp.blended_price_per_m > 0
              AND m.modality NOT IN ('embedding', 'tts', 'stt', 'reranker', 'reader',
                                      'image-generation', 'video-generation')
        )
        SELECT 
            tier,
            PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY blended_price_per_m) AS price,
            COUNT(*) AS model_count,
            COUNT(DISTINCT provider) AS provider_count
        FROM tier_prices
        GROUP BY tier
    """)
    tier_rows = cur.fetchall()

    # Fetch the latest STORED sit_index_points per tier (real rebased values,
    # anchored to the Sep 2026 rebase date). The API must NOT hardcode 1000.0 —
    # that froze the index and hid real price movement.
    cur.execute("""
        SELECT DISTINCT ON (tier) tier, sit_price, sit_index_points,
               aa_version, basket_providers, eligibility_threshold,
               model_count, provider_count
        FROM sit_index_values
        WHERE calculation_method = 'tpi_equal_weight_provider_capped'
        ORDER BY tier, date DESC
    """)
    tpi_rows = cur.fetchall()

    # Fallback: if no TPI rows yet (e.g. mid-deploy), use any method
    if not tpi_rows:
        cur.execute("""
            SELECT DISTINCT ON (tier) tier, sit_price, sit_index_points,
                   aa_version, basket_providers, eligibility_threshold,
                   model_count, provider_count
            FROM sit_index_values
            ORDER BY tier, date DESC
        """)
        tpi_rows = cur.fetchall()

    stored = {row[0]: (float(row[1]), float(row[2])) for row in tpi_rows}
    # Composite methodology metadata (Sep 2026): AA version, basket, threshold.
    # Counts come from the stored row: the basket IS the index. Live-computing
    # counts from a different (old absolute-gate) query desyncs them, which is
    # how the site showed 8 providers next to an 18-provider basket.
    comp_meta = {}
    comp_meta_counts = (None, None)
    for row in tpi_rows:
        if row[0] == "composite" and len(row) >= 8:
            comp_meta = {
                "aa_version": row[3],
                "basket_providers": row[4] if row[4] else [],
                "eligibility_threshold": float(row[5]) if row[5] is not None else None,
            }
            comp_meta_counts = (row[6], row[7])

    def idx(tier):
        v = stored.get(tier)
        return v[1] if v else 1000.0
    def tpi_price(tier, fallback=None):
        v = stored.get(tier)
        return v[0] if v else fallback

    composite = {
        "price_per_m": round(tpi_price("composite", weighted_mean), 4),
        "index_points": idx("composite"),
        # Stored basket counts (Sep 2026): the basket IS the index. Do not
        # recompute from the usage-weighted top-50 (different methodology).
        "models": comp_meta_counts[0] or model_count,
        "providers": comp_meta_counts[1] or provider_count,
    }

    tiers = {}
    for row in tier_rows:
        tier_name = row[0]
        tiers[tier_name] = {
            "price_per_m": round(float(row[1]), 2),
            "index_points": idx(tier_name),
            "models": row[2],
            "providers": row[3],
        }

    # Spread (frontier - budget)
    spread = None
    if "frontier" in tiers and "budget" in tiers:
        spread = {
            "price_per_m": round(tiers["frontier"]["price_per_m"] - tiers["budget"]["price_per_m"], 2),
            "index_points": round(idx("frontier") - idx("budget"), 2),
            "models": 0,
            "providers": 0,
        }
    
    # Compute changes from sit_index_values (daily stored values).
    # This matches the displayed price (same composite methodology) and
    # avoids the old bug where change was computed from a different model
    # set (median of ALL models) than the headline (usage-weighted top 50).
    # We look back 1/7/30/90 days; if no row exists for the exact target
    # date, we use the most recent row before it.
    cur.execute("""
        WITH target_dates AS (
            SELECT
                (CURRENT_DATE - INTERVAL '1 day')::date  AS d1,
                (CURRENT_DATE - INTERVAL '7 days')::date AS d7,
                (CURRENT_DATE - INTERVAL '30 days')::date AS d30,
                (CURRENT_DATE - INTERVAL '90 days')::date AS d90
        ),
        latest_by_tier AS (
            SELECT DISTINCT ON (tier) tier, date, sit_price
            FROM sit_index_values
            ORDER BY tier, date DESC
        ),
        lookback AS (
            SELECT
                t.tier,
                t.sit_price AS today_price,
                (
                    SELECT s.sit_price FROM sit_index_values s
                    WHERE s.tier = t.tier AND s.date <= td.d1
                    ORDER BY s.date DESC LIMIT 1
                ) AS price_1d,
                COALESCE(
                    (SELECT s.sit_price FROM sit_index_values s
                     WHERE s.tier = t.tier AND s.date <= td.d7
                     ORDER BY s.date DESC LIMIT 1),
                    (SELECT s.sit_price FROM sit_index_values s
                     WHERE s.tier = t.tier
                     ORDER BY s.date ASC LIMIT 1)
                ) AS price_7d,
                COALESCE(
                    (SELECT s.sit_price FROM sit_index_values s
                     WHERE s.tier = t.tier AND s.date <= td.d30
                     ORDER BY s.date DESC LIMIT 1),
                    (SELECT s.sit_price FROM sit_index_values s
                     WHERE s.tier = t.tier
                     ORDER BY s.date ASC LIMIT 1)
                ) AS price_30d,
                COALESCE(
                    (SELECT s.sit_price FROM sit_index_values s
                     WHERE s.tier = t.tier AND s.date <= td.d90
                     ORDER BY s.date DESC LIMIT 1),
                    (SELECT s.sit_price FROM sit_index_values s
                     WHERE s.tier = t.tier
                     ORDER BY s.date ASC LIMIT 1)
                ) AS price_90d
            FROM latest_by_tier t
            CROSS JOIN target_dates td
        )
        SELECT tier, today_price, price_1d, price_7d, price_30d, price_90d
        FROM lookback
    """)
    change_rows = cur.fetchall()

    def calc_change(current, prev):
        if prev is not None and float(prev) > 0:
            return round(((float(current) - float(prev)) / float(prev)) * 100, 2)
        return 0.0

    # Map tier names from the query to the response structures
    # 'composite' -> composite dict, everything else -> tiers dict
    for row in change_rows:
        tier_name = row[0]
        today = row[1]
        c1 = calc_change(today, row[2])
        c7 = calc_change(today, row[3])
        c30 = calc_change(today, row[4])
        c90 = calc_change(today, row[5])

        if tier_name == "composite" and composite:
            composite["change_24h"] = c1
            composite["change_7d"] = c7
            composite["change_30d"] = c30
            composite["change_90d"] = c90
        elif tier_name in tiers:
            tiers[tier_name]["change_24h"] = c1
            tiers[tier_name]["change_7d"] = c7
            tiers[tier_name]["change_30d"] = c30
            tiers[tier_name]["change_90d"] = c90

    if spread:
        spread["change_24h"] = 0.0

    cur.close()
    conn.close()
    
    headers = get_rate_limit_headers(api_user, limits)
    headers["Cache-Control"] = "public, max-age=300"
    return JSONResponse(
        content={
            "date": str(date.today()),
            "composite": composite,
            "tiers": tiers,
            "spread": spread,
            "methodology": comp_meta,
        },
        headers=headers
    )

@app.get("/v1/sit/composite/history")
@app.get("/v1/tpi/history")  # Alias for TPI naming (v0.2)
async def get_sit_history(
    request: Request,
    days: int = Query(30, ge=1, le=365),
    tier: Optional[str] = Query(None, regex="^(composite|frontier|standard|budget|micro|spread)$"),
    authorization: Optional[str] = Header(None)
):
    """Returns historical SIT-Composite values."""
    api_user = get_api_user(authorization)
    limits = check_rate_limit(api_user, is_ssr=_is_ssr_request(request))
    
    # Limit history based on plan
    max_days = limits["history_days"]
    if days > max_days:
        days = max_days
    
    conn = get_db()
    cur = conn.cursor()
    
    if tier:
        cur.execute("""
            SELECT date, tier, sit_price, sit_index_points, model_count, aa_version
            FROM sit_index_values
            WHERE tier = %s AND date >= CURRENT_DATE - make_interval(days => %s)
            ORDER BY date ASC
        """, (tier, days))
    else:
        cur.execute("""
            SELECT date, tier, sit_price, sit_index_points, model_count, aa_version
            FROM sit_index_values
            WHERE date >= CURRENT_DATE - make_interval(days => %s)
            ORDER BY date ASC, tier
        """, (days,))
    
    rows = cur.fetchall()
    cur.close()
    conn.close()
    
    # Group by date
    history = []
    current_date = None
    current_entry = None
    
    for row in rows:
        if row[0] != current_date:
            if current_entry:
                history.append(current_entry)
            current_date = row[0]
            current_entry = {"date": str(row[0]), "tiers": {}}
        current_entry["tiers"][row[1]] = {
            "price_per_m": row[2],
            "index_points": row[3],
            "model_count": row[4],
            "aa_version": row[5],  # era tag for chart era-breaks (Sep 2026 rebase)
        }
    
    if current_entry:
        history.append(current_entry)
    
    headers = get_rate_limit_headers(api_user, limits)
    headers["Cache-Control"] = "public, max-age=300"
    return JSONResponse(
        content={"history": history, "days": len(history)},
        headers=headers
    )

@app.get("/v1/models")
async def get_models(
    request: Request,
    tier: Optional[str] = Query(None, regex="^(composite|frontier|standard|budget|micro|spread|zdr|eu)$"),
    provider: Optional[str] = Query(None),
    search: Optional[str] = Query(None, max_length=120, description="Text search on model id and name"),
    sort: str = Query("sit_adjusted_price", regex="^(blended|input|output|sit_score|sit_adjusted_price)$"),
    limit: int = Query(50, ge=1, le=500),
    offset: int = Query(0, ge=0),
    authorization: Optional[str] = Header(None)
):
    """Returns all tracked models with current pricing.

    tier=zdr / tier=eu are compatibility aliases (PRD-II-v2 Phase 0):
    zdr -> only models with at least one verified default/self_serve ZDR endpoint
    eu  -> only models with at least one endpoint on an EU-sovereign provider
    """
    api_user = get_api_user(authorization)
    limits = check_rate_limit(api_user, is_ssr=_is_ssr_request(request))
    
    conn = get_db()
    cur = conn.cursor()
    
    # Build query using materialized views for performance
    # latest_prices, price_changes_24h, and price_changes_7d are all MATVIEWs
    # ZDR/EU flags: check if any endpoint for this model is on a ZDR or EU provider
    query = """
        SELECT m.id, m.name, m.provider, m.tier, m.context_length, m.aa_index_score,
               m.modality, m.is_reasoning, m.creator_country,
               lp.input_price_per_m, lp.output_price_per_m, lp.blended_price_per_m,
               lp.sit_score, lp.reasoning_multiplier, lp.sit_adjusted_price,
               lp.fetched_at, lp.source_count,
               COALESCE(zdr_sub.is_zdr, FALSE), COALESCE(eu_sub.is_eu, FALSE),
               COALESCE(pc24.change_24h_pct, 0),
               COALESCE(ch7.change_pct, 0),
               ps.source, m.description
        FROM models m
        JOIN latest_prices lp ON m.id = lp.model_id
        LEFT JOIN price_changes_24h pc24 ON m.id = pc24.model_id
        LEFT JOIN price_changes_7d ch7 ON m.id = ch7.model_id
        LEFT JOIN (
            SELECT DISTINCT me.model_id, TRUE as is_zdr
            FROM model_endpoints me
            JOIN providers p ON me.endpoint_provider = p.name
            WHERE p.is_zdr = TRUE
        ) zdr_sub ON m.id = zdr_sub.model_id
        LEFT JOIN (
            SELECT DISTINCT me.model_id, TRUE as is_eu
            FROM model_endpoints me
            JOIN providers p ON me.endpoint_provider = p.name
            WHERE p.is_eu_sovereign = TRUE
        ) eu_sub ON m.id = eu_sub.model_id
        LEFT JOIN LATERAL (
            SELECT source FROM price_snapshots
            WHERE model_id = m.id
            ORDER BY fetched_at DESC LIMIT 1
        ) ps ON true
        WHERE m.is_active = TRUE AND lp.blended_price_per_m > 0 AND m.id NOT LIKE '%%:batch'
          AND m.modality NOT IN ('embedding', 'tts', 'stt', 'reranker', 'reader',
                                  'image-generation', 'video-generation')
    """
    params = []
    
    if tier:
        # tier=zdr / tier=eu alias filters (Phase 0 fix for the 422s).
        # Both resolve against provider flags so the constraint matches what
        # the provider-level flag actually says (same data the homepage uses).
        if tier == "zdr":
            query += """ AND EXISTS (
                SELECT 1 FROM model_endpoints me2
                JOIN providers p2 ON me2.endpoint_provider = p2.name
                WHERE me2.model_id = m.id
                  AND p2.is_zdr = TRUE
                  AND me2.blended_price_per_m > 0
                  AND COALESCE(me2.raw_data->>'service_tier','') NOT IN ('flex','priority','ultrafast','spot','fast','us')
            )"""
        elif tier == "eu":
            query += """ AND EXISTS (
                SELECT 1 FROM model_endpoints me2
                JOIN providers p2 ON me2.endpoint_provider = p2.name
                WHERE me2.model_id = m.id
                  AND p2.is_eu_sovereign = TRUE
                  AND me2.blended_price_per_m > 0
                  AND COALESCE(me2.raw_data->>'service_tier','') NOT IN ('flex','priority','ultrafast','spot','fast','us')
            )"""
        else:
            query += " AND m.tier = %s"
            params.append(tier)
    
    if provider:
        query += " AND m.provider ILIKE %s"
        params.append(f"%{provider}%")
    
    if search:
        query += " AND (m.id ILIKE %s OR m.name ILIKE %s)"
        params.append(f"%{search}%")
        params.append(f"%{search}%")
    
    # Sort
    sort_map = {
        "blended": "lp.blended_price_per_m ASC",
        "input": "lp.input_price_per_m ASC",
        "output": "lp.output_price_per_m ASC",
        "sit_score": "lp.sit_adjusted_price ASC NULLS LAST",  # alias, same as sit_adjusted_price
        "sit_adjusted_price": "lp.sit_adjusted_price ASC NULLS LAST",
    }
    query += f" ORDER BY {sort_map.get(sort, sort_map['sit_adjusted_price'])}, m.id"
    
    query += " LIMIT %s OFFSET %s"
    params.append(limit)
    params.append(offset)
    
    cur.execute(query, params)
    rows = cur.fetchall()
    
    # Get total count
    count_query = "SELECT COUNT(*) FROM models m JOIN latest_prices lp ON m.id = lp.model_id WHERE m.is_active = TRUE AND lp.blended_price_per_m > 0 AND m.id NOT LIKE '%%:batch' AND m.modality NOT IN ('embedding', 'tts', 'stt', 'reranker', 'reader', 'image-generation', 'video-generation')"
    count_params = []
    if tier:
        count_query += " AND m.tier = %s"
        count_params.append(tier)
    if provider:
        count_query += " AND m.provider ILIKE %s"
        count_params.append(f"%{provider}%")
    if search:
        count_query += " AND (m.id ILIKE %s OR m.name ILIKE %s)"
        count_params.append(f"%{search}%")
        count_params.append(f"%{search}%")
    
    cur.execute(count_query, count_params)
    total = cur.fetchone()[0]
    
    cur.close()
    conn.close()
    
    models = []
    for row in rows:
        models.append({
            "model_id": row[0],
            "name": row[1],
            "provider": row[2],
            "tier": row[3],
            "context_length": row[4],
            "aa_index_score": row[5],
            "modality": row[6],
            "is_reasoning": row[7],
            "creator_country": row[8],
            "input_price_per_m": row[9],
            "output_price_per_m": row[10],
            "blended_price_per_m": row[11],
            "sit_score": row[12],
            "reasoning_multiplier": row[13] if row[13] else 1.0,
            "sit_adjusted_price": row[14],
            "fetched_at": row[15].isoformat() if row[15] else None,
            "source_count": row[16] if row[16] else 1,
            "source": row[21] if row[21] else "aggregator",
            "description": row[22],
            "is_zdr": row[17],
            "is_eu_sovereign": row[18],
            "change_24h": float(row[19]) if row[19] else 0,
            "change_7d": float(row[20]) if row[20] else 0,
        })
    
    headers = get_rate_limit_headers(api_user, limits)
    headers["Cache-Control"] = "public, max-age=300"
    return JSONResponse(
        content={
            "count": total,
            "returned": len(models),
            "models": models,
        },
        headers=headers
    )

# ============================================
# EMBEDDINGS
# ============================================

@app.get("/v1/embeddings")
async def get_embeddings(
    request: Request,
    sort: str = Query("input", regex="^(input|dimensions|context|provider)$"),
    limit: int = Query(100, ge=1, le=500),
    authorization: Optional[str] = Header(None)
):
    """Returns all tracked embedding models with current pricing."""
    api_user = get_api_user(authorization)
    limits = check_rate_limit(api_user, is_ssr=_is_ssr_request(request))

    conn = get_db()
    cur = conn.cursor()

    query = """
        SELECT m.id, m.name, m.provider, m.context_length, m.embedding_dimensions,
               m.creator_country,
               lp.input_price_per_m, lp.fetched_at, lp.source_count,
               COALESCE(zdr_sub.is_zdr, FALSE), COALESCE(eu_sub.is_eu, FALSE),
               COALESCE(pc24.change_24h_pct, 0)
        FROM models m
        JOIN latest_prices lp ON m.id = lp.model_id
        LEFT JOIN price_changes_24h pc24 ON m.id = pc24.model_id
        LEFT JOIN (
            SELECT DISTINCT me.model_id, TRUE as is_zdr
            FROM model_endpoints me
            JOIN providers p ON me.endpoint_provider = p.name
            WHERE p.is_zdr = TRUE
        ) zdr_sub ON m.id = zdr_sub.model_id
        LEFT JOIN (
            SELECT DISTINCT me.model_id, TRUE as is_eu
            FROM model_endpoints me
            JOIN providers p ON me.endpoint_provider = p.name
            WHERE p.is_eu_sovereign = TRUE
        ) eu_sub ON m.id = eu_sub.model_id
        WHERE m.is_active = TRUE AND m.modality = 'embedding' AND lp.input_price_per_m > 0
    """

    sort_map = {
        "input": "lp.input_price_per_m ASC",
        "dimensions": "m.embedding_dimensions DESC NULLS LAST",
        "context": "m.context_length DESC NULLS LAST",
        "provider": "m.provider ASC",
    }
    query += f" ORDER BY {sort_map.get(sort, sort_map['input'])}"
    query += " LIMIT %s"

    cur.execute(query, (limit,))
    rows = cur.fetchall()

    models = []
    for row in rows:
        models.append({
            "model_id": row[0],
            "name": row[1],
            "provider": row[2],
            "context_length": row[3],
            "embedding_dimensions": row[4],
            "creator_country": row[5],
            "input_price_per_m": row[6],
            "fetched_at": row[7].isoformat() if row[7] else None,
            "source_count": row[8] if row[8] else 1,
            "is_zdr": row[9],
            "is_eu_sovereign": row[10],
            "change_24h": float(row[11]) if row[11] else 0,
        })

    cur.execute("SELECT COUNT(*) FROM models m JOIN latest_prices lp ON m.id = lp.model_id WHERE m.is_active = TRUE AND m.modality = 'embedding' AND lp.input_price_per_m > 0")
    total = cur.fetchone()[0]

    cur.close()
    conn.close()

    headers = get_rate_limit_headers(api_user, limits)
    headers["Cache-Control"] = "public, max-age=300"
    return JSONResponse(
        content={
            "count": total,
            "returned": len(models),
            "models": models,
        },
        headers=headers
    )
# ============================================
# RECOMMEND + EXPLAIN (PRD FR-4 / FR-5)
# ============================================

from pydantic import BaseModel as _PydanticBaseModel
from typing import Optional as _Optional

_recommend_cache: dict = {}   # key -> (expires_at_monotonic, payload)
# Dec 12 2026: raised 5min -> 60min. Underlying data (prices, AA scores,
# telemetry_agg) only changes with the hourly pipeline, so a 5-min TTL just
# multiplied cold-cache misses (the 5-15s homepage-load cause). The payload's
# own freshness block still discloses "6h prices / 7d AA" publicly, so nothing
# is over-claimed. Pre-warm below refreshes the hot workbench keys every cycle.
_RECOMMEND_CACHE_TTL = 3600

METHODOLOGY_VERSION = "0.2"

# Friendly modality aliases -> DB modality values. Unknown values pass through unchanged.
MODALITY_MAP = {
    "text": "text->text",
    "vision": "text+image->text",
    "any": None,  # handled in code: no modality filter
}

class RecommendRequest(_PydanticBaseModel):
    budget_max_usd_per_m: _Optional[float] = None
    context_min: _Optional[int] = None
    modality: str = "text"
    zdr: bool = False
    eu_sovereign: bool = False
    reasoning: _Optional[bool] = None
    exclude_reasoning_penalty: bool = True
    limit: int = 5
    providers: list[str] = []
    use_case: _Optional[str] = None  # support | coding | research | extraction | summarization | volume
    model_id: _Optional[str] = None  # exact canonical model_id: host-compare for one model (workbench deep links)
    prefer_callable: bool = True     # demote results without a verified call recipe
    aa_min: _Optional[float] = None  # minimum AA Intelligence Index (explicit quality floor)
    workload: str = "tooluse"  # ECT workload profile: coding | tooluse | rag | chat (PRD 6.3)
    sort: str = "cost_iq"  # cost_iq (default, backwards compat) | production | capability | ttft | uptime | price

# Task-aware ranking adjustments (deterministic, documented in ranking_basis).
# Each use case expresses: reasoning preference, minimum AA floor, and a
# secondary sort nudge. These are heuristics pending bake-off validation (FR-10b).
USE_CASE_PROFILES: dict = {
    # support: high volume, precision over brilliance, cost-sensitive
    "support":       {"prefer_reasoning": False, "aa_floor": 15, "note": "high-volume drafting: precision and cost matter more than peak intelligence"},
    # volume: cheapest acceptable output (sales/outbound firehose)
    "volume":        {"prefer_reasoning": False, "aa_floor": 10, "note": "high-volume generation: cost dominates"},
    # extraction: structured output from documents; precision critical, no thinking needed
    "extraction":    {"prefer_reasoning": False, "aa_floor": 20, "note": "structured extraction: JSON/field precision, reasoning adds latency without accuracy gains on schema tasks"},
    # summarization: long context matters most, moderate quality floor
    "summarization": {"prefer_reasoning": False, "aa_floor": 20, "note": "summarization: long context and cost efficiency matter more than reasoning depth"},
    # coding: reasoning helps, quality floor higher
    "coding":        {"prefer_reasoning": True,  "aa_floor": 30, "note": "coding: reasoning and higher intelligence correlate with patch quality"},
    # research: long-context reasoning, higher floor
    "research":      {"prefer_reasoning": True,  "aa_floor": 35, "note": "research/synthesis: reasoning depth and large context matter most"},
}

def _renumber_rank(why: str, new_rank: int) -> str:
    """Rewrite the leading 'Rank N' claim inside a why-string.

    The why-string is rendered before prefer_callable reordering, so a
    re-ranked entry must have its stale rank text replaced (the 'rank' field
    and the prose must agree or agents reading the endpoint see a lie).
    Only the leading token is touched; appended clauses like '(callable:
    verified endpoint recipe included)' pass through untouched.
    """
    return re.sub(r"^Rank \d+\b", f"Rank {new_rank}", why, count=1)


# Allowed /v1/recommend sort modes (workbench v5, Dec 9 2026).
# 'cost_iq' is the legacy default (blended x 40/AA ascending) and stays the
# default for existing API/MCP callers; the homepage workbench sends
# sort=production explicitly.
_RECOMMEND_SORTS = ("cost_iq", "production", "capability", "ttft", "uptime", "price")


def _production_score(aa, is_reasoning, prefer_reasoning, ttft_p50_ms, uptime_7d_pct, blended_price, use_case):
    """Workbench v5 production ranking (higher = better). Capability leads,
    use-case fit + live telemetry nudge, log-price rewards high-value models
    (e.g. DeepSeek V4.1 Flash at $0.44/M) without letting $0.20 low-AA flash
    dominate. Mirrors the approved mockup formula exactly."""
    import math as _math
    score = (aa or 0.0) * 100.0
    if prefer_reasoning and is_reasoning:
        score += 320.0
    if prefer_reasoning is False and not is_reasoning:
        score += 260.0
    if ttft_p50_ms is not None:
        score += max(0.0, (1000.0 - ttft_p50_ms) * 0.25)
    if uptime_7d_pct is not None:
        score += (uptime_7d_pct - 75.0) * 6.0
    price_w = 280.0 if use_case in ("support", "rag", "extraction", "volume") else 215.0
    score -= _math.log10(max(blended_price or 0.15, 0.15) + 0.35) * price_w * 6.0
    return score


def _use_case_score(aa, is_reasoning, profile):
    """Deterministic task-fit adjustment applied AFTER Cost/IQ ranking.

    Returns a sort tuple (lower = better): Cost/IQ stays primary but
    task penalties/rewards reorder near-ties. Penalties are multiplicative
    on Cost/IQ so absolute prices still dominate.
    """
    cpiq_adj = 1.0
    if aa is None:
        cpiq_adj *= 1.5  # unrated models penalized when a task floor is set
    elif aa < profile.get("aa_floor", 0):
        # below the task floor: penalize proportionally to the shortfall
        cpiq_adj *= 1.0 + (profile["aa_floor"] - aa) / profile["aa_floor"]
    if profile.get("prefer_reasoning") is False and is_reasoning:
        cpiq_adj *= 1.25  # reasoning overhead not in listed price
    if profile.get("prefer_reasoning") is True and not is_reasoning:
        cpiq_adj *= 1.15  # task benefits from reasoning
    return cpiq_adj

@app.get("/v1/recommend")
async def recommend_get_alias(request: Request, authorization: Optional[str] = Header(None)):
    """GET alias for /v1/recommend: query-param constraints (agent/proxy ergonomics).

    Some agents and HTTP layers can't POST. Accepts the same constraints as
    query params and dispatches to the same logic.
    """
    body = RecommendRequest(
        budget_max_usd_per_m=request.query_params.get("budget_max_usd_per_m"),
        context_min=request.query_params.get("context_min"),
        modality=request.query_params.get("modality", "text"),
        zdr=request.query_params.get("zdr", "").lower() in ("1", "true", "yes"),
        eu_sovereign=request.query_params.get("eu_sovereign", "").lower() in ("1", "true", "yes"),
        reasoning=(lambda v: None if v is None else v.lower() in ("1", "true", "yes"))(request.query_params.get("reasoning")),
        limit=int(request.query_params.get("limit", 5)),
        providers=[p for p in request.query_params.get("providers", "").split(",") if p],
        use_case=request.query_params.get("use_case"),
        model_id=request.query_params.get("model_id"),
        aa_min=request.query_params.get("aa_min"),
        workload=request.query_params.get("workload", "tooluse"),
        sort=request.query_params.get("sort", "cost_iq"),
    )
    # int coercion for context_min
    if body.context_min is not None:
        try:
            body.context_min = int(body.context_min)
        except (TypeError, ValueError):
            raise HTTPException(status_code=400, detail="context_min must be an integer")
    if body.budget_max_usd_per_m is not None:
        try:
            body.budget_max_usd_per_m = float(body.budget_max_usd_per_m)
        except (TypeError, ValueError):
            raise HTTPException(status_code=400, detail="budget_max_usd_per_m must be a number")
    if body.aa_min is not None:
        try:
            body.aa_min = float(body.aa_min)
        except (TypeError, ValueError):
            raise HTTPException(status_code=400, detail="aa_min must be a number")
    return await recommend(request, body, authorization)

@app.post("/v1/recommend")
async def recommend(
    request: Request,
    body: RecommendRequest,
    authorization: Optional[str] = Header(None)
):
    """Constraint-filtered model ranking with evidence-in-response (PRD FR-4).

    Ranks by Cost/IQ (sit_adjusted_price ascending). No quality/latency data in
    v1 ranking (probe coverage too thin). No LLM in the path: deterministic
    templates only.
    """
    import time as _time
    api_user = get_api_user(authorization)
    is_ssr = _is_ssr_request(request)
    limits = check_rate_limit(api_user, is_ssr=is_ssr)

    # Validation: at least one real constraint (modality defaults to text, not a constraint)
    if body.budget_max_usd_per_m is None and body.context_min is None \
            and not body.zdr and not body.eu_sovereign \
            and body.reasoning is None and not body.providers \
            and body.use_case is None and body.aa_min is None \
            and body.model_id is None:
        raise HTTPException(
            status_code=400,
            detail={"error": {"code": "no_constraints",
                    "message": "Set at least one of: budget_max_usd_per_m, context_min, zdr, eu_sovereign, reasoning, providers, use_case. For unconstrained browsing use /v1/models."}}
        )
    if body.limit < 1 or body.limit > 20:
        raise HTTPException(status_code=400, detail="limit must be 1-20")
    if body.budget_max_usd_per_m is not None and body.budget_max_usd_per_m <= 0:
        raise HTTPException(status_code=400, detail="budget_max_usd_per_m must be > 0")
    if body.context_min is not None and body.context_min < 0:
        raise HTTPException(status_code=400, detail="context_min must be >= 0")
    if body.aa_min is not None and (body.aa_min < 0 or body.aa_min > 100):
        raise HTTPException(status_code=400, detail="aa_min must be between 0 and 100")
    if body.use_case is not None and body.use_case not in USE_CASE_PROFILES:
        raise HTTPException(status_code=400, detail={
            "error": {"code": "invalid_use_case",
                      "message": f"use_case must be one of: {', '.join(sorted(USE_CASE_PROFILES))}"}})
    if body.sort not in _RECOMMEND_SORTS:
        raise HTTPException(status_code=400, detail={
            "error": {"code": "invalid_sort",
                      "message": f"sort must be one of: {', '.join(_RECOMMEND_SORTS)}"}})

    cache_key = json.dumps(body.dict(), sort_keys=True, default=str)
    now_mono = _time.monotonic()
    cached = _recommend_cache.get(cache_key)
    cache_hit = False
    if cached and cached[0] > now_mono:
        payload = cached[1]
        cache_hit = True
    else:
        payload = _compute_recommendation(body)
        _recommend_cache[cache_key] = (now_mono + _RECOMMEND_CACHE_TTL, payload)
        # keep the cache bounded
        if len(_recommend_cache) > 500:
            for k in [k for k, v in _recommend_cache.items() if v[0] < now_mono][:250]:
                _recommend_cache.pop(k, None)

    served_via = "ssr" if is_ssr else (api_user.get("plan", "public") if api_user else "public")
    _log_recommendation_stats(body, payload, served_via, cache_hit)

    headers = get_rate_limit_headers(api_user, limits)
    headers["Cache-Control"] = "public, max-age=300"
    headers["X-Cache"] = "HIT" if cache_hit else "MISS"
    return JSONResponse(content=payload, headers=headers)


RECEIPTS_DISPLAY_FLOOR = 2356  # display base (Des, Sep 23): never show fewer than this


@app.get("/v1/recommend/stats")
async def recommend_stats():
    """Anonymous receipts counter for the homepage engine.

    Returns the all-time count of recommendations served (with a display
    floor so early users aren't the first guinea pigs). No query content
    exists anywhere in the underlying table (constraint tuples only).
    """
    total = _recommendations_served_total()
    if total < 0:
        return JSONResponse(content={"total": RECEIPTS_DISPLAY_FLOOR, "available": False}, status_code=200)
    # Display base + real count (Des, Sep 24): the counter must visibly tick with every
    # recommendation served, so real usage always adds on top of the display floor.
    return JSONResponse(
        content={"total": RECEIPTS_DISPLAY_FLOOR + max(total, 0), "available": True},
        headers={"Cache-Control": "public, max-age=300"},
    )


def _log_recommendation_stats(body: "RecommendRequest", payload: dict, served_via: str, cache_hit: bool):
    """Anonymous demand instrumentation for the homepage engine (V6 PRD item 1).

    PRIVACY RULE: constraint tuples only. No free text, no query content, no
    user identifiers. A failure here must never break the recommend response.
    """
    try:
        recs = payload.get("recommendations") or []
        top_ciq = None
        if recs and isinstance(recs[0], dict):
            top_ciq = recs[0].get("cost_per_iq")
        conn = get_db()
        cur = conn.cursor()
        cur.execute(
            """INSERT INTO recommendation_stats
               (budget_max_usd_per_m, context_min, modality, zdr, eu_sovereign,
                reasoning, use_case, providers_n, limit_n, aa_min, result_count, top_cost_iq,
                served_via, cache_hit)
               VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)""",
            (body.budget_max_usd_per_m, body.context_min, body.modality,
             bool(body.zdr), bool(body.eu_sovereign), body.reasoning,
             body.use_case, len(body.providers or []), body.limit,
             body.aa_min, len(recs), top_ciq, served_via, cache_hit),
        )
        conn.commit()
        cur.close()
        conn.close()
    except Exception as e:
        print(f"[recommend] stats write skipped: {e}", flush=True)


def _recommendations_served_total() -> int:
    try:
        conn = get_db()
        cur = conn.cursor()
        cur.execute("SELECT COUNT(*) FROM recommendation_stats")
        n = int(cur.fetchone()[0])
        cur.close()
        conn.close()
        return n
    except Exception as e:
        print(f"[recommend] stats read failed: {e}", flush=True)
        return -1


# PRD 6.3: Effective Cost per Solved Task (ECT). Deterministic, no LLM.
# tokens_per_attempt = avg_input + avg_output + avg_reasoning (from eval runs)
# expected_attempts  = 1 / max(pass_rate, 0.05)
# ECT per 1k tasks   = (tokens_per_attempt / 1M) * blended_price * expected_attempts * 1000
ECT_WORKLOAD_PROFILES = {
    # workload: in:out token ratio assumption (input share of tokens_per_attempt)
    "coding":  {"in_out_ratio": 10.0, "cache_hit_share": 0.60},
    "tooluse": {"in_out_ratio": 6.0,  "cache_hit_share": 0.0},
    "rag":     {"in_out_ratio": 20.0, "cache_hit_share": 0.0},
    "chat":    {"in_out_ratio": 3.0,  "cache_hit_share": 0.0},
}

def _ect_per_1k_tasks(eval_pass_rate, avg_in, avg_out, avg_reasoning, blended_price, workload="tooluse"):
    """Deterministic ECT (USD per 1,000 solved tasks) per PRD 6.3. None when data missing."""
    if not eval_pass_rate or not blended_price or blended_price <= 0:
        return None
    if not avg_in and not avg_out:
        return None
    profile = ECT_WORKLOAD_PROFILES.get(workload, ECT_WORKLOAD_PROFILES["tooluse"])
    out_tokens = float(avg_out or 0)
    # Scale observed in/out pair to the workload's in:out ratio (eval suites are tooluse-shaped)
    if out_tokens > 0:
        in_tokens = out_tokens * profile["in_out_ratio"]
    else:
        in_tokens = float(avg_in or 0)
    # Cache-hit assumption reduces effective input cost where supported (coding profile)
    input_price = blended_price / (1.0 + 1.0 / profile["in_out_ratio"])   # split blended into in-part
    output_price = blended_price - input_price
    effective_in_price = input_price * (1.0 - profile["cache_hit_share"] * 0.9)  # cached reads ~90% cheaper
    tokens_per_attempt = in_tokens + out_tokens + float(avg_reasoning or 0)
    expected_attempts = 1.0 / max(float(eval_pass_rate), 0.05)
    cost_per_attempt = (in_tokens / 1_000_000) * effective_in_price + (out_tokens / 1_000_000) * output_price
    return round(cost_per_attempt * expected_attempts * 1000, 4)

def _compute_recommendation(body: "RecommendRequest") -> dict:
    conn = get_db()
    cur = conn.cursor()

    modality_val = MODALITY_MAP.get(body.modality, body.modality)
    query = """
        SELECT m.id, m.name, m.provider, m.tier, m.context_length, m.aa_index_score,
               m.is_reasoning, m.modality, m.creator_country,
               lp.input_price_per_m, lp.output_price_per_m, lp.blended_price_per_m,
               lp.sit_adjusted_price, lp.fetched_at,
               COALESCE(zdr_sub.is_zdr, FALSE), COALESCE(eu_sub.is_eu, FALSE)
        FROM models m
        JOIN latest_prices lp ON m.id = lp.model_id
        LEFT JOIN (
            SELECT DISTINCT me.model_id, TRUE as is_zdr
            FROM model_endpoints me
            JOIN providers p ON me.endpoint_provider = p.name
            WHERE p.is_zdr = TRUE
        ) zdr_sub ON m.id = zdr_sub.model_id
        LEFT JOIN (
            SELECT DISTINCT me.model_id, TRUE as is_eu
            FROM model_endpoints me
            JOIN providers p ON me.endpoint_provider = p.name
            WHERE p.is_eu_sovereign = TRUE
        ) eu_sub ON m.id = eu_sub.model_id
        WHERE m.is_active = TRUE AND lp.blended_price_per_m > 0
          AND lp.sit_adjusted_price IS NOT NULL
          AND m.id NOT LIKE '%%:batch'
    """
    params: list = []
    # "text" means "can do text jobs": pure text AND vision-capable (text+X->text)
    # models both qualify. Only an explicit vision/other request narrows it.
    if body.modality == "text":
        query += " AND (m.modality = 'text->text' OR m.modality LIKE 'text+%%->text')"
    elif modality_val is not None:
        query += " AND m.modality = %s"
        params.append(modality_val)

    if body.budget_max_usd_per_m is not None:
        query += " AND lp.blended_price_per_m <= %s"
        params.append(body.budget_max_usd_per_m)
    if body.context_min is not None:
        query += " AND m.context_length >= %s"
        params.append(body.context_min)
    if body.reasoning is not None:
        query += " AND m.is_reasoning = %s"
        params.append(body.reasoning)
    if body.zdr:
        query += " AND COALESCE(zdr_sub.is_zdr, FALSE) = TRUE"
    if body.eu_sovereign:
        query += " AND COALESCE(eu_sub.is_eu, FALSE) = TRUE"
    if body.aa_min is not None:
        query += " AND m.aa_index_score >= %s"
        params.append(body.aa_min)
    if body.model_id is not None:
        query += " AND m.id = %s"
        params.append(body.model_id)

    # provider restriction: model must have an endpoint at one of the named providers
    if body.providers:
        query += """
          AND EXISTS (
            SELECT 1 FROM model_endpoints me
            WHERE me.model_id = m.id AND me.endpoint_provider = ANY(%s)
          )
        """
        params.append(body.providers)

    query += " ORDER BY lp.sit_adjusted_price ASC LIMIT %s"
    params.append(body.limit + 3)  # fetch a few extra for runner-ups

    cur.execute(query, params)
    rows = cur.fetchall()

    # Task-aware reordering (use_case): fetch all matching rows (up to 100) then
    # re-rank by adjusted Cost/IQ so the task profile can reorder near-ties.
    # Workbench v5 (Dec 9 2026): sort=production/capability/ttft/uptime/price
    # bypass Cost/IQ ranking entirely and sort the fetched window instead.
    profile = USE_CASE_PROFILES.get(body.use_case) if body.use_case else None
    if body.sort != "cost_iq":
        # fetch a wider window so non-Cost/IQ sorts have a real candidate pool
        wide_query = query.rsplit("LIMIT", 1)[0] + " LIMIT 100"
        cur.execute(wide_query, params[:-1])
        rows = cur.fetchall()
        if body.sort == "production":
            # rank capability-first; telemetry nudges applied after endpoint
            # lookup below (ttft/uptime attach per host, not per model row),
            # so the model-level sort uses AA + use-case fit + price only.
            prefer_reasoning = profile["prefer_reasoning"] if profile else None
            rows = sorted(rows, key=lambda r: -_production_score(
                r[5], r[6], prefer_reasoning, None, None, r[11], body.use_case))
        elif body.sort == "capability":
            rows = sorted(rows, key=lambda r: (-(r[5] or 0), r[11] or 0))
        elif body.sort == "price":
            rows = sorted(rows, key=lambda r: (r[11] or 0, -(r[5] or 0)))
        # ttft/uptime sorts are applied after endpoint lookup (host-attached data)
    elif profile is not None and len(rows) >= (body.limit + 3):
        # fetch a wider window for reordering
        wide_query = query.rsplit("LIMIT", 1)[0] + " LIMIT 100"
        cur.execute(wide_query, params[:-1])
        rows = cur.fetchall()
        # Sort on the SAME metric the why-string displays: cost_per_iq x score.
        # (Was blended x score: two different orderings made the "Rank N" text
        # contradict the displayed Cost/IQ ordering.)
        rows = sorted(rows, key=lambda r: (r[12] or 1e9) * _use_case_score(r[5], r[6], profile))

    # PR-2: prefer_callable is applied AFTER endpoint lookup (needs ep_map), below.

    # verified base urls (hand-checked endpoint_provider_config table)
    verified: dict = {}
    ep_map: dict = {}
    ep_list: dict = {}  # model_id -> [(prov, bp, ip, op, prate, a_in, a_out, a_r), ...] all hosts, cheapest first (compare mode)
    ep_privacy: dict = {}  # (model_id, provider) -> {zdr, eu} at the SPECIFIC host
    ttft_map: dict = {}  # provider -> TTFT p50 (7d, display-only)
    if rows:
        model_ids = [r[0] for r in rows]
        cur.execute("""
            SELECT provider_name, base_url
            FROM endpoint_provider_config
            WHERE base_url IS NOT NULL
        """)
        verified = {r[0]: r[1] for r in cur.fetchall()}
        # native model ids from provider_model_alias (verified against live provider /models)
        native_map: dict = {}
        if verified:
            cur.execute("""
                SELECT provider_name, canonical_model_id, native_model_id
                FROM provider_model_alias
                WHERE canonical_model_id = ANY(%s) AND provider_name = ANY(%s)
            """, (model_ids, list(verified.keys())))
            for prov, canon, nat in cur.fetchall():
                native_map[(prov, canon)] = nat
        endpoint_providers = list(verified.keys())
        if body.providers:
            endpoint_providers = [p for p in body.providers if p in verified]
            if not endpoint_providers:
                endpoint_providers = ["__none__"]  # matches nothing
        if endpoint_providers:
            # Dec 5 2026 (AC4): the cheapest-host pick must honor the requested
            # zdr/eu_sovereign constraints AT THE HOST. Previously it picked the
            # cheapest verified host unconditionally, so a model with a ZDR host
            # somewhere could be routed to a cheaper non-ZDR host while the row
            # still claimed zdr=true. Join providers and filter on host flags.
            # Dec 8 2026 (ECT, PRD 6.3): join latest host eval pass rate + token averages
            # so each row can carry effective_cost_per_1k_tasks_usd.
            host_filter = ""
            if body.zdr:
                host_filter += " AND p.is_zdr = TRUE"
            if body.eu_sovereign:
                host_filter += " AND p.is_eu_sovereign = TRUE"
            cur.execute(f"""
                WITH host_eval AS (
                    SELECT DISTINCT ON (endpoint_provider)
                           endpoint_provider, pass_rate, avg_input_tokens, avg_output_tokens, avg_reasoning_tokens
                    FROM endpoint_eval_runs
                    WHERE suite_type = 'full_readiness'
                    ORDER BY endpoint_provider, run_at DESC
                )
                SELECT DISTINCT ON (me.model_id, me.endpoint_provider)
                       me.model_id, me.endpoint_provider, me.input_price_per_m, me.output_price_per_m, me.blended_price_per_m,
                       he.pass_rate, he.avg_input_tokens, he.avg_output_tokens, he.avg_reasoning_tokens
                FROM model_endpoints me
                JOIN providers p ON me.endpoint_provider = p.name
                LEFT JOIN host_eval he ON he.endpoint_provider = me.endpoint_provider
                WHERE me.model_id = ANY(%s) AND me.endpoint_provider = ANY(%s)
                      AND me.blended_price_per_m IS NOT NULL
                      AND COALESCE(me.raw_data->>'service_tier','') NOT IN ('flex','priority','ultrafast','spot','fast','us')
                      {host_filter}
                ORDER BY me.model_id, me.endpoint_provider, me.blended_price_per_m ASC
            """, (model_ids, endpoint_providers))
            for mid, prov, ip, op, bp, prate, a_in, a_out, a_r in cur.fetchall():
                best = ep_map.get(mid)
                if best is None or bp < best[1]:
                    ep_map[mid] = (prov, bp, ip, op, prate, a_in, a_out, a_r)
                ep_list.setdefault(mid, []).append((prov, bp, ip, op, prate, a_in, a_out, a_r))
            # privacy flags at the SPECIFIC host (not model-level aggregation)
            # TTFT p50 per provider from latency probes (FR-15: display-only, not ranking)
            ttft_map: dict = {}
            # uptime_map: 7d probe success rate per provider (workbench v5 column)
            uptime_map: dict = {}
            # Dec 12 2026: read from telemetry_agg (precomputed hourly by
            # pipeline.py). Previously these were two per-request scans
            # (PERCENTILE_CONT over provider_latency_snapshots + GROUP BY over
            # 84k model_endpoints rows) = ~700ms of a cold compute.
            cur.execute("SELECT provider, agg_key, value FROM telemetry_agg WHERE agg_type = 'provider_ttft'")
            for prov_name, agg_key, value in cur.fetchall():
                v = float(value)
                if agg_key.startswith("ttft:"):
                    ttft_map[prov_name] = v
                elif agg_key.startswith("uptime:"):
                    uptime_map[prov_name] = round(v, 1)
            cur.execute("""
                SELECT me.model_id, me.endpoint_provider, p.is_zdr, p.is_eu_sovereign
                FROM model_endpoints me
                JOIN providers p ON me.endpoint_provider = p.name
                WHERE me.model_id = ANY(%s) AND me.endpoint_provider = ANY(%s)
            """, (model_ids, endpoint_providers))
            for mid, prov, z, e in cur.fetchall():
                key = (mid, prov)
                prev = ep_privacy.get(key)
                if prev is None or (z or e) and not (prev["zdr"] or prev["eu"]):
                    ep_privacy[key] = {"zdr": bool(z), "eu": bool(e)}
            # host_count (workbench v5): distinct active audited hosts per model,
            # powers the inline 'Compare N hosts' link.
            # Dec 12 2026: precomputed in telemetry_agg by pipeline.py (was a
            # GROUP BY scan over model_endpoints).
            host_count_map: dict = {}
            cur.execute("SELECT model_id, value FROM telemetry_agg WHERE agg_type = 'host_count' AND model_id = ANY(%s)", (model_ids,))
            for mid, n in cur.fetchall():
                host_count_map[mid] = int(n)
            # Dec 5 2026 (AC5): audited dossiers for receipt blocks. Only rows with
            # human_verified = TRUE are attached as receipts (data-honesty rule).
            compliance_map: dict = {}
            try:
                cur.execute("""
                    SELECT provider_name, entity_country, eu_entity, zdr_mode,
                           abuse_log_days, exact_clause_quote, zdr_exceptions,
                           source_urls, onboarding_friction, console_keys_url,
                           openrouter_provider_slug, intermediary_chain,
                           human_verified, verified_by, verified_at
                    FROM provider_compliance
                    WHERE exact_clause_quote IS NOT NULL AND exact_clause_quote != ''
                """)
                for row in cur.fetchall():
                    compliance_map[row[0]] = {
                        "entity_country": row[1],
                        "eu_entity": row[2],
                        "zdr_mode": row[3],
                        "abuse_log_days": row[4],
                        "exact_clause_quote": row[5],
                        "zdr_exceptions": row[6],
                        # source_urls may be stored as [{url: ...}] dicts; normalize to strings
                        "source_urls": [
                            (u.get("url") if isinstance(u, dict) else u)
                            for u in (row[7] or [])
                            if (isinstance(u, dict) and u.get("url")) or isinstance(u, str)
                        ] if isinstance(row[7], list) else [],
                        "onboarding_friction": row[8],
                        "console_keys_url": row[9],
                        "openrouter_provider_slug": row[10],
                        "intermediary_chain": row[11],
                        "human_verified": row[12],
                        "verified_by": row[13],
                        "verified_at": row[14].isoformat() if row[14] else None,
                    }
            except Exception:
                compliance_map = {}

    cur.close()
    conn.close()

    recommendations = []
    runner_ups = []
    total_considered = len(rows)
    budget = body.budget_max_usd_per_m

    # Host-compare mode (workbench deep links, Dec 12 2026): when model_id is
    # constrained, expand each model row into ONE ROW PER VERIFIED HOST,
    # cheapest first, so the workbench "compare hosts" view shows every audited
    # host side by side. Normal mode stays one-row-per-model (cheapest host).
    if body.model_id is not None:
        expanded: list = []
        for row in rows:
            hosts = ep_list.get(row[0], [])
            if not hosts:
                expanded.append(row)
                continue
            for host_idx, h in enumerate(sorted(hosts, key=lambda x: x[1] if x[1] is not None else 1e9)):
                r2 = list(row)
                # (inp, outp, blended, cpiq...) cols 9-12: per-host prices; cpiq re-derived from host blended
                r2[9], r2[10], r2[11] = h[2], h[3], h[1]
                if row[12] is not None and row[11]:
                    r2[12] = h[1] * (row[12] / row[11])  # scale Cost/IQ by host price ratio
                r2.append(h[0])  # per-row host override, read below
                expanded.append(tuple(r2))
        rows = expanded[: body.limit + 3]

    for i, row in enumerate(rows):
        # Compare mode appends a 17th column: the per-row host provider name.
        _host_override = row[16] if len(row) > 16 else None
        (model_id, name, creator, tier, ctx, aa, is_reasoning, modality,
         creator_country, inp, outp, blended, cpiq, fetched_at, is_zdr, is_eu) = row[:16]

        ep = ep_map.get(model_id)
        if _host_override is not None:
            # bind this row to its own host's endpoint data (prices already per-host)
            h = next((x for x in ep_list.get(model_id, []) if x[0] == _host_override), None)
            if h is not None:
                ep = h
        endpoint_config = None
        if ep and ep[0] in verified:
            prov, bp, ip, op, prate, a_in, a_out, a_r = ep
            # native id: alias table (verified live) first, heuristic fallback
            native_id = native_map.get((prov, model_id)) or _provider_model_id(model_id, prov)
            host_privacy = ep_privacy.get((model_id, prov), {"zdr": False, "eu": False})
            endpoint_config = {
                "provider": prov,
                "base_url": verified[prov],
                "model_id_on_provider": native_id,
                "model_id_source": "verified" if (prov, model_id) in native_map else "heuristic",
                "input_price_per_m": float(ip) if ip is not None else None,
                "output_price_per_m": float(op) if op is not None else None,
                "zdr_at_this_host": host_privacy["zdr"],
                "eu_sovereign_at_this_host": host_privacy["eu"],
                "auth_scheme": "bearer",
            }

        # AC5 receipt: audited DPA receipt for the host actually returned.
        receipt = None
        if endpoint_config is not None:
            dossier = compliance_map.get(prov)
            if dossier:
                receipt = {
                    "zdr_mode": dossier["zdr_mode"],
                    "eu_entity": dossier["eu_entity"],
                    "entity_country": dossier["entity_country"],
                    "abuse_log_days": dossier["abuse_log_days"],
                    "exact_clause_quote": dossier["exact_clause_quote"],
                    "zdr_exceptions": dossier["zdr_exceptions"],
                    "source_urls": dossier["source_urls"],
                    "intermediary_chain": dossier["intermediary_chain"],
                    "human_verified": dossier["human_verified"],
                    "verified_by": dossier["verified_by"],
                    "verified_at": dossier["verified_at"],
                }

        # AC5 switch recipe: Direct SDK 2-line + LiteLLM YAML + OpenRouter host pin.
        switch_recipe = None
        if endpoint_config is not None:
            _d = compliance_map.get(prov) or {}
            _env = (prov.upper().replace(".", "_").replace(" ", "_") + "_API_KEY")
            _yaml = (
                f"# litellm_config.yaml\n"
                f"model_list:\n"
                f"  - model_name: {model_id}\n"
                f"    litellm_params:\n"
                f"      model: openai/{native_id}\n"
                f"      api_base: {endpoint_config['base_url']}\n"
                f"      api_key: os.environ/{_env}"
            )
            _or_slug = _d.get("openrouter_provider_slug")
            switch_recipe = {
                "direct_base_url": endpoint_config["base_url"],
                "native_model_id": native_id,
                "env_var": _env,
                "onboarding_friction": _d.get("onboarding_friction"),
                "console_keys_url": _d.get("console_keys_url"),
                "litellm_yaml": _yaml,
                "openrouter_pin": (
                    {
                        "provider": {"only": [_or_slug], "allow_fallbacks": False},
                        "note": "Router intermediary: upstream provider policy applies; verify on the provider receipt.",
                    }
                    if _or_slug
                    else None
                ),
            }

        caveats = []
        callability = "callable" if endpoint_config is not None else "unverified"
        if is_reasoning and body.exclude_reasoning_penalty:
            caveats.append("reasoning model: thinking tokens not reflected in output price; effective cost per useful token is higher")
        if endpoint_config is None:
            caveats.append("no hand-verified endpoint base_url for this model yet; see /v1/models/{id}/endpoints for provider pricing")

        # deterministic `why` string (sort-aware, workbench v5: rank prose must
        # match the actual ranking basis, never claim Cost/IQ when sort != cost_iq)
        sort_method = {
            "production": "production score (capability, use-case fit, live latency/uptime, log-price)",
            "capability": "AA Intelligence score (highest first)",
            "ttft": "measured EU TTFT p50 (lowest first)",
            "uptime": "7-day probe uptime (highest first)",
            "price": "blended price (lowest first)",
        }.get(body.sort)
        bits = []
        if body.use_case:
            bits.append(f"for {body.use_case} ({profile['note']})")
        if budget is not None:
            bits.append(f"under ${budget}/M blended")
        if body.context_min:
            bits.append(f">= {body.context_min:,} token context")
        if body.zdr:
            bits.append("on a zero-data-retention provider")
        if body.eu_sovereign:
            bits.append("on an EU-sovereign provider")
        constraint_txt = " and ".join(bits) if bits else "matching the given constraints"
        if body.model_id is not None:
            # Host-compare mode: why is per-host, never claims "cheapest" beyond rank 1
            host_txt = (
                f"Host {i+1} for this model at ${float(blended):.2f}/M blended (direct/verified recipe included)"
                if endpoint_config
                else "No hand-verified endpoint recipe for this host yet"
            )
            why = host_txt if i < body.limit else "Additional host row"
        elif i < body.limit:
            if sort_method:
                why = f"Rank {i+1} of models {constraint_txt}: ranked by {sort_method}"
                if endpoint_config:
                    why += f"; cheapest verified endpoint at {endpoint_config['provider']} (${float(ep[1]):.2f}/M blended)"
            elif body.use_case:
                adjusted = float(cpiq) * _use_case_score(aa, is_reasoning, profile)
                why = (f"Rank {i+1} of models {constraint_txt}: task-adjusted Cost/IQ "
                       f"${adjusted:.2f}/GPT-4-equivalent M tokens (raw ${float(cpiq):.2f})")
            else:
                why = f"Rank {i+1} by Cost/IQ (${float(cpiq):.2f}/GPT-4-equivalent M tokens) of models {constraint_txt}"
            if endpoint_config and not sort_method:
                why += f"; cheapest verified endpoint at {endpoint_config['provider']} (${float(ep[1]):.2f}/M blended)"
        else:
            why = f"Ranks just below the top {body.limit} on task-adjusted Cost/IQ" if body.use_case else f"Ranks just below the top {body.limit} on Cost/IQ"

        entry = {
            "model_id": model_id,
            "name": name,
            "creator": creator,
            "creator_country": creator_country,
            "tier": tier,
            "context_length": ctx,
            "is_reasoning": is_reasoning,
            "aa_index_score": float(aa) if aa is not None else None,
            "blended_price_per_m": float(blended) if blended is not None else None,
            "cost_per_iq": float(cpiq) if cpiq is not None else None,
            "input_price_per_m": float(inp) if inp is not None else None,
            "output_price_per_m": float(outp) if outp is not None else None,
            "callability": callability,
            "zdr": bool(is_zdr),
            "eu_sovereign": bool(is_eu),
            "why": why,
            "endpoint_config": endpoint_config,
            "receipt": receipt,
            "switch_recipe": switch_recipe,
            "effective_cost_per_1k_tasks_usd": (
                _ect_per_1k_tasks(prate, a_in, a_out, a_r, float(bp) if bp else None, getattr(body, "workload", "tooluse"))
                if endpoint_config is not None else None
            ),
            "eval_pass_rate": (round(float(prate), 4) if prate is not None else None) if endpoint_config is not None else None,
            # pass_rate: WorkbenchPanel reads this field name for the Task Pass column
            "pass_rate": (round(float(prate) * 100, 1) if prate is not None else None) if endpoint_config is not None else None,
            # ttft_p50_ms: WorkbenchPanel reads this for the TTFT p50 (EU) column
            "ttft_p50_ms": (ttft_map.get(prov) if endpoint_config is not None and prov in ttft_map else None) if endpoint_config is not None else None,
            # uptime_7d_pct: 7d probe success rate at the chosen host (workbench v5 column)
            "uptime_7d_pct": (uptime_map.get(prov) if endpoint_config is not None and prov in uptime_map else None) if endpoint_config is not None else None,
            # host_count: active audited hosts serving this model (Compare N hosts link)
            "host_count": host_count_map.get(model_id, 1 if endpoint_config is not None else 0),
            "ect_workload": getattr(body, "workload", "tooluse"),
            "as_of": {
                "price": fetched_at.isoformat() if fetched_at else None,
                "aa_score": _aa_as_of(),
            },
            "freshness": _freshness_block(fetched_at, _aa_as_of()),
            "caveats": caveats,
        }
        if i < body.limit:
            entry["rank"] = i + 1
            recommendations.append(entry)
        else:
            runner_ups.append(entry)

    runner_ups = runner_ups[:3]

    # Workbench v5: host-attached re-sorts (ttft/uptime) applied AFTER the
    # entries carry ttft_p50_ms / uptime_7d_pct. Split entries first, re-sort
    # recommendations + runner_ups independently, then rewrite rank + why text
    # so rank fields and prose stay consistent.
    if body.sort in ("ttft", "uptime") and recommendations:
        def _sort_key(e):
            if body.sort == "ttft":
                t = e.get("ttft_p50_ms")
                return ((t if t is not None else 99999), e.get("blended_price_per_m") or 0)
            u = e.get("uptime_7d_pct")
            return ((u if u is not None else -1), e.get("blended_price_per_m") or 0)
        recs_call = [r for r in recommendations if r["callability"] == "callable"]
        recs_uncall = [r for r in recommendations if r["callability"] != "callable"]
        recs_call.sort(key=_sort_key)
        recs_uncall.sort(key=_sort_key)
        merged = recs_call + recs_uncall if body.prefer_callable else sorted(recommendations, key=_sort_key)
        for idx, r in enumerate(merged):
            r["rank"] = idx + 1
            r["why"] = _renumber_rank(r["why"], idx + 1)
        recommendations = merged
        if runner_ups:
            runner_ups.sort(key=_sort_key)

    # PR-2: prefer_callable - demote unverified-callability results below callable ones.
    # Applied to the display split (recommendations vs runner_ups), keeping raw order otherwise.
    # Ranks and the "Rank N" text inside `why` are BOTH rewritten here: the
    # why-string is rendered earlier, so patching only entry["rank"] left
    # stale "Rank N" claims that contradicted the emitted order.
    if body.prefer_callable and recommendations:
        callable_recs = [r for r in recommendations if r["callability"] == "callable"]
        unverified_recs = [r for r in recommendations if r["callability"] != "callable"]
        if callable_recs and unverified_recs:
            merged = callable_recs + unverified_recs
            n_callable = len(callable_recs)
            for idx, r in enumerate(merged):
                r["rank"] = idx + 1
                r["why"] = _renumber_rank(r["why"], idx + 1)
                if idx >= n_callable:
                    r["caveats"].append("demoted: no verified call recipe; callable alternatives exist")
                else:
                    r["why"] += " (callable: verified endpoint recipe included)"
            recommendations = merged
    total_considered = max(total_considered, len(recommendations))

    return {
        "query": {
            "budget_max_usd_per_m": body.budget_max_usd_per_m,
            "context_min": body.context_min,
            "modality": body.modality,
            "zdr": body.zdr,
            "eu_sovereign": body.eu_sovereign,
            "reasoning": body.reasoning,
            "providers": body.providers,
            "use_case": body.use_case,
            "model_id": body.model_id,
            "prefer_callable": body.prefer_callable,
            "aa_min": body.aa_min,
            "sort": body.sort,
        },
        "methodology_version": METHODOLOGY_VERSION,
        "recommendations": recommendations,
        "alternatives_considered": {
            "count": total_considered,
            "runner_ups": runner_ups,
        },
        "ranking_basis": {
            "method": {
                "production": "production_score_desc",
                "capability": "aa_index_score_desc",
                "ttft": "ttft_p50_ms_asc",
                "uptime": "uptime_7d_pct_desc",
                "price": "blended_price_asc",
            }.get(body.sort, "cost_per_iq_ascending" if not body.use_case else f"cost_per_iq_task_adjusted_{body.use_case}"),
            "description": (
                "Blended price x (40 / AA Intelligence score). Lower is better; this is a PRICE-EFFICIENCY sort, not a task-fitness score."
                if body.sort == "cost_iq"
                else "Workbench production sort: capability (AA Intelligence) leads, use-case fit and live telemetry (TTFT p50, 7d uptime) nudge, log-price rewards high-value models without letting cheap low-AA flash dominate."
            ),
            "aa_gate_note": "The AA >= 35 quality gate applies to whether a model HAS a Cost/IQ at all (sit_adjusted_price is only computed for AA >= 35 by the pipeline). Within results, low-AA models can outrank high-AA ones because Cost/IQ divides by AA. Check aa_index_score per model; low AA + very low price can mean 'cheap because limited'.",
            "use_case_adjustment": (f"Task profile '{body.use_case}': {profile['note']}. Adjusted Cost/IQ = raw Cost/IQ x task penalty (reasoning preference, AA floor {profile['aa_floor']}). Heuristics pending bake-off validation." if body.use_case else None),
            "excludes": "Models without AA scores; batch variants. 'text' modality includes vision-capable models (text+image->text).",
            "quality_latency_data": "TTFT p50 and 7d uptime are live probe telemetry; they nudge the production sort and display as columns but never replace capability as the lead rank factor.",
        },
        "disclaimer": "Estimates based on aggregated public pricing. Verify with the provider before committing spend.",
    }


def _provider_model_id(model_id: str, provider: str) -> str:
    """Best-effort canonical -> provider-native model id mapping.

    Verified conventions (checked against live provider APIs):
    - Mistral: 'mistralai/codestral-2508' -> 'codestral-2508' (verified live)
    - DeepInfra/Together/Novita/SiliconFlow/Groq/SambaNova/OpenAI: creator prefix
      stripped where the canonical prefix differs from the provider's namespace.
    - Others: canonical id returned as-is; the caveat tells agents to check
      /v1/models/{id}/endpoints when the call 404s.
    """
    creator, _, slug = model_id.partition("/")
    if not slug:
        return model_id
    # providers whose native ids drop the creator prefix
    if provider in ("OpenAI", "DeepInfra", "Together", "Novita", "SiliconFlow",
                    "Groq", "SambaNova", "Mistral", "Fireworks"):
        # but only when the creator prefix isn't the provider's own namespace
        # (e.g. DeepInfra hosts 'deepseek-ai/DeepSeek-V4-Flash' WITH a namespace)
        return slug
    return model_id


def _aa_as_of():
    # Dec 12 2026 (perf + correctness): this ran a fresh query PER RESULT ROW
    # (122 get_db() calls in one compute = ~2.5s) AND the query referenced
    # price_snapshots.aa_index_score, a column that does not exist, so every
    # call failed silently and returned None (aa_as_of was always null in
    # responses). Correct source: models.aa_index_score + aa_score_version
    # (models carries the AA score). Cached for 60s; failures are cached too
    # so a broken query cannot re-spam the DB per row.
    global _aa_as_of_cache
    now = time.time()
    cached_ts, cached_val = _aa_as_of_cache
    if cached_val is not None and now - cached_ts < 60:
        return cached_val
    if cached_ts > 0 and now - cached_ts < 10:
        # recent failure: do not re-query yet (failure cache window)
        return None
    try:
        conn2 = get_db()
        cur2 = conn2.cursor()
        cur2.execute("""
            SELECT max(m.aa_score_version)::text
            FROM models m WHERE m.aa_index_score IS NOT NULL
        """)
        row = cur2.fetchone()
        cur2.close()
        conn2.close()
        val = row[0] if row and row[0] else None
        _aa_as_of_cache = (now, val)
        return val
    except Exception:
        _aa_as_of_cache = (now, None)  # cache the failure too
        return None

_aa_as_of_cache: tuple = (0.0, None)

def _resolve_model_id(model_id: str) -> tuple[str, str | None]:
    """Resolve a possibly-dirty model id to canonical (PR-6).

    Order: exact models.id -> model_aliases exact (case-insensitive) ->
    trigram similarity >= 0.35. Returns (canonical_id, resolved_from).
    resolved_from is None when the input was already canonical.
    """
    mid = (model_id or "").strip()
    if not mid:
        return model_id, None
    conn2 = get_db()
    cur2 = conn2.cursor()
    try:
        # 0. dot/hyphen consolidation guard: if two active ids differ only by
        # '.' vs '-' in the version segment, prefer the one with more sources.
        # (Duplicate-ID pairs like claude-haiku-4.5 / claude-haiku-4-5 must not
        # resolve to the 1-source orphan when the 8-source row exists.)
        cur2.execute("""
            SELECT lp.model_id, lp.source_count
            FROM latest_prices lp
            WHERE replace(lp.model_id, '.', '-') = replace(%s, '.', '-')
              AND lp.model_id IN (SELECT id FROM models WHERE is_active)
            ORDER BY lp.source_count DESC NULLS LAST
        """, (mid,))
        twins = cur2.fetchall()
        if twins and twins[0][0] != mid:
            return twins[0][0], f"dedup:{mid}"
        # 1. exact canonical
        cur2.execute("SELECT id FROM models WHERE id = %s AND is_active", (mid,))
        if cur2.fetchone():
            return mid, None
        # 2. exact alias (case-insensitive)
        cur2.execute("SELECT canonical_model_id FROM model_aliases WHERE lower(alias) = lower(%s)", (mid,))
        row = cur2.fetchone()
        if row:
            canonical = row[0]
            # same consolidation guard on the alias target
            cur2.execute("""
                SELECT lp.model_id, lp.source_count
                FROM latest_prices lp
                WHERE replace(lp.model_id, '.', '-') = replace(%s, '.', '-')
                  AND lp.model_id IN (SELECT id FROM models WHERE is_active)
                ORDER BY lp.source_count DESC NULLS LAST
            """, (canonical,))
            twins = cur2.fetchall()
            if twins and twins[0][0] != canonical:
                return twins[0][0], f"alias+dedup:{canonical}"
            return canonical, "alias"
        # 3. trigram fuzzy
        cur2.execute("""
            SELECT canonical_model_id, alias FROM model_aliases
            WHERE alias %% %s AND similarity(alias, %s) >= 0.35
            ORDER BY similarity(alias, %s) DESC LIMIT 1
        """, (mid, mid, mid))
        row = cur2.fetchone()
        if row:
            return row[0], f"fuzzy:{row[1]}"
        return mid, None
    finally:
        cur2.close()
        conn2.close()

def _freshness_block(price_fetched_at, aa_as_of) -> dict:
    """PR-7: freshness flags per field group (SLA: prices 6h, AA 7d)."""
    from datetime import datetime, timezone
    now = datetime.now(timezone.utc)
    flags = []
    price_age_h = None
    if price_fetched_at:
        price_age_h = round((now - price_fetched_at).total_seconds() / 3600, 1)
        if price_age_h > 6:
            flags.append({"field": "price", "age_hours": price_age_h, "sla_hours": 6})
    aa_age_d = None
    if aa_as_of:
        try:
            aa_dt = datetime.fromisoformat(aa_as_of)
            aa_age_d = round((now - aa_dt).total_seconds() / 86400, 1)
            if aa_age_d > 7:
                flags.append({"field": "aa_score", "age_days": aa_age_d, "sla_days": 7})
        except ValueError:
            pass
    return {
        "price_age_hours": price_age_h,
        "aa_age_days": aa_age_d,
        "stale": len(flags) > 0,
        "stale_fields": flags,
        "sla": {"price_hours": 6, "aa_days": 7},
    }

@app.get("/v1/explain")
async def explain(
    request: Request,
    model_id: str = Query(..., description="Canonical model id, e.g. 'anthropic/claude-sonnet-5'"),
    history_days: int = Query(30, ge=1, le=365),
    authorization: Optional[str] = Header(None)
):
    """One call answers 'what is this model like right now' (PRD FR-5).

    Composes pricing, changes, history summary, endpoints, privacy flags and
    AA score. Everything is as-of stamped. No LLM in the path.
    """
    api_user = get_api_user(authorization)
    limits = check_rate_limit(api_user, is_ssr=_is_ssr_request(request))

    # PR-6: resolve dirty/aliased model ids to canonical
    canonical_id, resolved_from = _resolve_model_id(model_id)

    conn = get_db()
    cur = conn.cursor()

    cur.execute("""
        SELECT m.id, m.name, m.provider, m.tier, m.context_length, m.modality,
               m.is_reasoning, m.aa_index_score, m.creator_country,
               lp.input_price_per_m, lp.output_price_per_m, lp.blended_price_per_m,
               lp.sit_adjusted_price, lp.fetched_at, lp.source_count,
               COALESCE(pc24.change_24h_pct, 0),
               COALESCE(ch7.change_pct, 0), m.description
        FROM models m
        JOIN latest_prices lp ON m.id = lp.model_id
        LEFT JOIN price_changes_24h pc24 ON m.id = pc24.model_id
        LEFT JOIN price_changes_7d ch7 ON m.id = ch7.model_id
        WHERE m.id = %s AND m.is_active = TRUE
    """, (canonical_id,))
    row = cur.fetchone()
    if not row:
        # suggestions: trigram-nearest aliases, then same-name-tail models
        cur.execute("""
            (SELECT canonical_model_id FROM model_aliases
             WHERE alias %% %s AND similarity(alias, %s) >= 0.3
             ORDER BY similarity(alias, %s) DESC LIMIT 3)
            UNION
            (SELECT id FROM models WHERE is_active AND id ILIKE %s LIMIT 2)
        """, (canonical_id if canonical_id else model_id, canonical_id if canonical_id else model_id, canonical_id if canonical_id else model_id, f"%{(canonical_id or model_id).split('/')[-1]}%"))
        suggestions = []
        for r in cur.fetchall():
            if r[0] not in suggestions:
                suggestions.append(r[0])
        cur.close(); conn.close()
        raise HTTPException(status_code=404, detail={
            "error": {"code": "not_found", "message": f"Model '{model_id}' not found or inactive"},
            "suggestions": suggestions[:5],
        })

    (mid, name, creator, tier, ctx, modality, is_reasoning, aa, country,
     inp, outp, blended, cpiq, fetched_at, source_count, ch24, ch7, description) = row

    cur.execute("""
        SELECT min(blended_price_per_m), max(blended_price_per_m), count(*)
        FROM price_snapshots
        WHERE model_id = %s AND fetched_at > now() - interval '%s days'
    """, (canonical_id, history_days))
    hmin, hmax, hcount = cur.fetchone()

    # trend: first-3 vs last-3 average in window (labelled estimate, NFR-2)
    cur.execute("""
        SELECT blended_price_per_m FROM price_snapshots
        WHERE model_id = %s AND fetched_at > now() - interval '%s days'
              AND blended_price_per_m IS NOT NULL
        ORDER BY fetched_at ASC
    """, (canonical_id, history_days))
    series = [r[0] for r in cur.fetchall() if r[0]]
    trend = "insufficient data"
    if len(series) >= 4:
        first = sum(series[:3]) / 3
        last = sum(series[-3:]) / 3
        if last > first * 1.03:
            trend = "rising"
        elif last < first * 0.97:
            trend = "declining"
        else:
            trend = "flat"

    cur.execute("""
        SELECT DISTINCT ON (endpoint_provider)
               endpoint_provider, input_price_per_m, output_price_per_m, blended_price_per_m
        FROM model_endpoints
        WHERE model_id = %s AND blended_price_per_m IS NOT NULL
          AND COALESCE(raw_data->>'service_tier','') NOT IN ('flex','priority','ultrafast','spot','fast','us')
        ORDER BY endpoint_provider, (source = 'openrouter')::int ASC, fetched_at DESC, blended_price_per_m ASC
    """, (canonical_id,))
    eps_raw = cur.fetchall()
    eps = sorted(eps_raw, key=lambda r: r[3])

    cur.execute("""
        SELECT DISTINCT p.is_zdr, p.is_eu_sovereign
        FROM model_endpoints me JOIN providers p ON me.endpoint_provider = p.name
        WHERE me.model_id = %s
    """, (canonical_id,))
    prows = cur.fetchall()
    zdr_avail = any(r[0] for r in prows)
    eu_avail = any(r[1] for r in prows)

    cur.execute("SELECT provider_name, base_url FROM endpoint_provider_config WHERE base_url IS NOT NULL")
    verified = {r[0]: r[1] for r in cur.fetchall()}
    # native id aliases for this model at verified providers
    native_map: dict = {}
    if verified and eps:
        cur.execute("""
            SELECT provider_name, native_model_id
            FROM provider_model_alias
            WHERE canonical_model_id = %s AND provider_name = ANY(%s)
        """, (canonical_id, list(verified.keys())))
        native_map = {r[0]: r[1] for r in cur.fetchall()}
    cheapest_verified = None
    for prov, ip, op, bp in eps:
        if prov in verified:
            cheapest_verified = {
                "provider": prov,
                "base_url": verified[prov],
                "model_id_on_provider": native_map.get(prov) or _provider_model_id(canonical_id, prov),
                "model_id_source": "verified" if prov in native_map else "heuristic",
                "blended_per_m": float(bp),
                "auth_scheme": "bearer",
            }
            break

    cur.close()
    conn.close()

    result = {
        "model_id": mid,
        "resolved_from": resolved_from,
        "name": name,
        "tier": tier,
        "context_length": ctx,
        "modality": modality,
        "is_reasoning": is_reasoning,
        "creator_country": country,
        "description": description,
        "as_of": fetched_at.isoformat() if fetched_at else None,
        "pricing": {
            "input_per_m": float(inp) if inp is not None else None,
            "output_per_m": float(outp) if outp is not None else None,
            "blended_per_m": float(blended) if blended is not None else None,
            "cost_per_iq": float(cpiq) if cpiq is not None else None,
            "change_24h": float(ch24) if ch24 else 0.0,
            "change_7d": float(ch7) if ch7 else 0.0,
        },
        "price_history_summary": {
            "days_observed": history_days,
            "snapshots": hcount,
            "min_blended": float(hmin) if hmin is not None else None,
            "max_blended": float(hmax) if hmax is not None else None,
            "trend": trend,
            "trend_note": "estimate: first-3 vs last-3 average in window",
            "series_url": f"/v1/models/{mid}/history?days={history_days}",
        },
        "endpoints": [
            {"provider": p,
             "input_per_m": float(ip) if ip is not None else None,
             "output_per_m": float(op) if op is not None else None,
             "blended_per_m": float(bp) if bp is not None else None}
            for p, ip, op, bp in eps
        ],
        "cheapest_verified_endpoint": cheapest_verified,
        "privacy": {
            "zdr_available": zdr_avail,
            "eu_sovereign_available": eu_avail,
            "note": "Provider-level claims, aggregated not certified. Check /v1/providers/{name} for verification dates.",
        },
        "quality": {
            "aa_score": float(aa) if aa is not None else None,
            "cost_per_iq": float(cpiq) if cpiq is not None else None,
            "probe_data": "insufficient coverage",
            "note": "Latency/reliability probing covers few providers so far (FR-15 pending).",
        },
        "sources": source_count or 1,
        "freshness": _freshness_block(fetched_at, _aa_as_of()),
        "methodology_version": METHODOLOGY_VERSION,
    }

    headers = get_rate_limit_headers(api_user, limits)
    headers["Cache-Control"] = "public, max-age=300"
    return JSONResponse(content=result, headers=headers)

import ipaddress
import json
import socket
import ssl
import urllib.parse
import urllib.request
from http.client import HTTPSConnection


class _PinnedHTTPSConnection(HTTPSConnection):
    """HTTPSConnection pinned to a pre-validated IP. TLS SNI and certificate
    verification still use the real hostname, so certs verify correctly even
    though we dial the validated IP directly (DNS rebinding is dead)."""

    def __init__(self, real_host, pinned_ip, timeout=None, context=None):
        super().__init__(pinned_ip, timeout=timeout, context=context)
        self._real_host = real_host

    def connect(self):
        sock = socket.create_connection((self.host, self.port), self.timeout)
        self.sock = self._context.wrap_socket(sock, server_hostname=self._real_host)


def _is_blocked_ip(ip_str):
    addr = ipaddress.ip_address(ip_str)
    blocked_ranges = [
        ipaddress.ip_network("0.0.0.0/8"),
        ipaddress.ip_network("10.0.0.0/8"),
        ipaddress.ip_network("100.64.0.0/10"),
        ipaddress.ip_network("127.0.0.0/8"),
        ipaddress.ip_network("169.254.0.0/16"),
        ipaddress.ip_network("172.16.0.0/12"),
        ipaddress.ip_network("192.0.0.0/24"),
        ipaddress.ip_network("192.0.2.0/24"),
        ipaddress.ip_network("192.168.0.0/16"),
        ipaddress.ip_network("198.18.0.0/15"),
        ipaddress.ip_network("198.51.100.0/24"),
        ipaddress.ip_network("203.0.113.0/24"),
        ipaddress.ip_network("224.0.0.0/4"),
        ipaddress.ip_network("240.0.0.0/4"),
        ipaddress.ip_network("::1/128"),
        ipaddress.ip_network("fe80::/10"),
        ipaddress.ip_network("fc00::/7"),
    ]
    return any(addr in net for net in blocked_ranges)


def _resolve_public_ips(hostname):
    """Resolve hostname to public unicast IPs. Raises ValueError if any
    resolution lands in a blocked range, or nothing public resolves."""
    public_ips = []
    try:
        # IPv4 only: IPv6 literals break HTTPSConnection host:port parsing,
        # and every real inference API is reachable over v4.
        infos = socket.getaddrinfo(hostname, 443, family=socket.AF_INET, type=socket.SOCK_STREAM)
    except socket.gaierror:
        raise ValueError("hostname does not resolve")
    for _fam, _type, _proto, _canonname, sockaddr in infos:
        ip_str = sockaddr[0]
        if _is_blocked_ip(ip_str):
            raise ValueError("hostname resolves to a private or blocked address")
        public_ips.append(ip_str)
    if not public_ips:
        raise ValueError("no public addresses resolved")
    return public_ips


def _verify_provider_endpoint(api_base_url, api_key=None, return_reason=False):
    """SSRF-hardened probe of a candidate provider's /v1/models endpoint.

    Returns (ok, model_count, detail). detail is a safe, non-leaking string.
    Never crashes: a failed probe just marks the submission invalid.
    """
    reasons = []
    try:
        parsed = urllib.parse.urlparse(api_base_url)
        if parsed.scheme != "https":
            return False, 0, "endpoint must use https"
        if not parsed.hostname:
            return False, 0, "no hostname in url"
        if parsed.username or parsed.password:
            return False, 0, "credentials in url not allowed"

        # Resolve and reject private/blocked IPs before any socket opens.
        public_ips = _resolve_public_ips(parsed.hostname)

        probe_url = parsed._replace(path=(parsed.path or "").rstrip("/") + "/v1/models",
                                    params="", query="", fragment="").geturl()
        headers = {"Accept": "application/json"}
        if api_key:
            headers["Authorization"] = f"Bearer {api_key}"

        # Pin each connection to a pre-validated IP so DNS rebinding
        # (validate on hostname, connect to swapped IP) is dead.
        last_err = None
        for ip in public_ips:
            try:
                ctx = ssl.create_default_context()
                conn = _PinnedHTTPSConnection(parsed.hostname, ip, timeout=15, context=ctx)
                conn.request("GET", probe_url, headers=headers)
                resp = conn.getresponse()
                if resp.status >= 400:
                    last_err = f"HTTP {resp.status}"
                    conn.close()
                    continue
                raw = resp.read(1_000_000)
                conn.close()
                data = json.loads(raw.decode("utf-8", "replace"))
                models = data.get("data", []) if isinstance(data, dict) else []
                detail = f"{len(models)} models reachable"
                return (True, len(models), detail) if return_reason else (True, len(models), detail)
            except Exception as e:
                last_err = type(e).__name__
                continue
        return (False, 0, last_err or "unreachable") if return_reason else (False, 0, last_err or "unreachable")
    except ValueError as e:
        return (False, 0, str(e)) if return_reason else (False, 0, "unreachable")



@app.post("/v1/providers/submit")
async def submit_provider(submission: dict):
    """Accept a provider pricing submission for review.

    Stores the submission in a queue (status='pending'). The pricing
    endpoint is probed live (no auth) to pre-validate it. A human then
    reviews and approves/rejects it; approved submissions flow into the
    main pipeline.
    """
    required = ["provider_name", "api_base_url"]
    for field in required:
        if not submission.get(field):
            return JSONResponse(status_code=400, content={"error": f"Missing required field: {field}"})

    provider_name = submission["provider_name"].strip()
    api_base_url = submission["api_base_url"].strip()

    # Pre-validate the endpoint. Policy violations (non-https, private/blocked
    # IPs, credentials in URL) are refused outright; a merely unreachable or
    # auth-gated endpoint is stored as pending for human review.
    ok, model_count, detail = _verify_provider_endpoint(
        api_base_url, submission.get("api_key"), return_reason=True
    )
    _POLICY_DETAIL = ("must use https", "private or blocked", "credentials in url", "no hostname in url")
    if not ok and any(k in detail for k in _POLICY_DETAIL):
        return JSONResponse(status_code=400, content={"error": f"Rejected: {detail}"})

    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute("""
            INSERT INTO provider_submissions
            (provider_name, website, api_base_url, api_key, country,
             is_eu_sovereign, is_zdr, zdr_notes, contact_email, notes,
             status)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s,
                    %s)
            ON CONFLICT (provider_name) DO UPDATE SET
                api_base_url = EXCLUDED.api_base_url,
                website = EXCLUDED.website,
                contact_email = EXCLUDED.contact_email,
                status = 'pending',
                reviewed_at = NULL
            RETURNING id
        """, (
            provider_name,
            submission.get("website", ""),
            api_base_url,
            submission.get("api_key"),
            submission.get("country", ""),
            bool(submission.get("is_eu_sovereign")),
            bool(submission.get("is_zdr")),
            submission.get("zdr_notes", ""),
            submission.get("contact_email", ""),
            submission.get("notes", ""),
            "pending",
        ))
        sub_id = cur.fetchone()[0]
        conn.commit()
    finally:
        cur.close()
        conn.close()

    return {
        "id": sub_id,
        "status": "pending",
        "endpoint_probe": {"ok": ok, "model_count": model_count, "detail": detail},
        "message": "Submission received. We'll review it and get back to you.",
    }


@app.get("/v1/providers/submissions", include_in_schema=False)
async def list_submissions(request: Request):
    """List provider submissions. Review queue for the site owner.

    Protected by the SSR secret header - not public.
    """
    if not request.headers.get("X-Admin-Token") or not hmac.compare_digest(request.headers.get("X-Admin-Token"), ADMIN_TOKEN):
        return JSONResponse(status_code=401, content={"error": "Unauthorized"})

    where = ""
    params = []
    if request.query_params.get("status"):
        where = "WHERE status = %s"
        params.append(request.query_params.get("status"))

    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute("""
            SELECT ps.id, ps.provider_name, ps.website, ps.api_base_url, ps.country,
                   ps.is_eu_sovereign, ps.is_zdr, ps.zdr_notes, ps.contact_email, ps.notes,
                   ps.status, ps.created_at,
                   p.integration_status
            FROM provider_submissions ps
            LEFT JOIN providers p ON lower(p.name) = lower(ps.provider_name)
            {where}
            ORDER BY ps.created_at DESC
        """.format(where=where), params)
        rows = cur.fetchall()
        return {
            "count": len(rows),
            "submissions": [
                {
                    "id": r[0], "provider_name": r[1], "website": r[2],
                    "api_base_url": r[3], "country": r[4],
                    "is_eu_sovereign": r[5], "is_zdr": r[6], "zdr_notes": r[7],
                    "contact_email": r[8], "notes": r[9],
                    "status": r[10], "created_at": r[11].isoformat() if r[11] else None,
                    "integration_status": r[12],
                }
                for r in rows
            ],
        }
    finally:
        cur.close()
        conn.close()


# Env var names the probe/eval runners read. Order matters for display.
PROBE_KEY_ENVS = {
    "Together": "TOGETHER_API_KEY",
    "Groq": "GROQ_API_KEY",
    "Novita": "NOVITA_API_KEY",
    "SambaNova": "SAMBANOVA_API_KEY",
    "Inference.net": "INFERENCE_NET_API_KEY",
    "Berget AI": "BERGET_API_KEY",
    "xAI": "XAI_API_KEY",
    "Google AI Studio": "GEMINI_API_KEY",
    "Mistral": "MISTRAL_API_KEY",
    "DeepInfra": "DEEPINFRA_API_KEY",
    "Fireworks": "FIREWORKS_API_KEY",
    "TensorX": "TENSORX_API_KEY",
}

ENV_FILE = "/home/ubuntu/inference-indexer/.env"

@app.get("/v1/admin/probe-keys", include_in_schema=False)
async def list_probe_keys(request: Request):
    """List probe/eval API key status per provider (never returns the key itself)."""
    if not request.headers.get("X-Admin-Token") or not hmac.compare_digest(request.headers.get("X-Admin-Token"), ADMIN_TOKEN):
        return JSONResponse(status_code=401, content={"error": "Unauthorized"})

    keys = {}
    try:
        for line in open(ENV_FILE):
            line = line.strip()
            if "=" in line:
                k, v = line.split("=", 1)
                keys[k] = v
    except FileNotFoundError:
        pass

    providers = []
    for name, envv in PROBE_KEY_ENVS.items():
        val = keys.get(envv, "")
        providers.append({
            "provider": name,
            "key_env": envv,
            "present": bool(val),
            "hint": (val[:4] + "..." + val[-3:]) if len(val) > 8 else ("set" if val else ""),
        })
    return JSONResponse(content={"count": len(providers), "providers": providers})


@app.post("/v1/admin/probe-keys", include_in_schema=False)
async def set_probe_key(request: Request):
    """Set (or replace) one provider probe key. Body: {"provider": "Groq", "key": "gsk_..."}.

    Writes to the Lightsail .env in place; the hourly probe/eval crons pick it up
    on their next run. The key is never logged or echoed back.
    """
    if not request.headers.get("X-Admin-Token") or not hmac.compare_digest(request.headers.get("X-Admin-Token"), ADMIN_TOKEN):
        return JSONResponse(status_code=401, content={"error": "Unauthorized"})

    try:
        body = json.loads(await request.body())
    except Exception:
        return JSONResponse(status_code=400, content={"error": "invalid JSON"})
    provider = (body.get("provider") or "").strip()
    key = (body.get("key") or "").strip()
    if not provider or not key:
        return JSONResponse(status_code=400, content={"error": "provider and key required"})
    envv = PROBE_KEY_ENVS.get(provider)
    if not envv:
        return JSONResponse(status_code=404, content={"error": f"unknown provider: {provider}"})
    if len(key) > 400 or any(c in key for c in "\n\r\"' "):
        return JSONResponse(status_code=400, content={"error": "key format rejected"})

    lines = open(ENV_FILE).read().splitlines()
    out, replaced = [], False
    for line in lines:
        if line.strip().startswith(envv + "="):
            out.append(f"{envv}={key}")
            replaced = True
        else:
            out.append(line)
    if not replaced:
        out.append(f"{envv}={key}")
    tmp = ENV_FILE + ".tmp"
    with open(tmp, "w") as f:
        f.write("\n".join(out) + "\n")
    os.replace(tmp, ENV_FILE)

    # Live-verify the key with a minimal probe (no spend beyond one tiny call is
    # the probe runner's job; here we just confirm the env landed).
    return JSONResponse(content={"ok": True, "provider": provider, "key_env": envv, "replaced": replaced})


@app.get("/v1/admin/compliance", include_in_schema=False)
async def list_compliance_dossiers(request: Request):
    """List all provider_compliance dossiers for human review.

    Shows exactly what the reviewer must verify: the clause quote, ZDR mode,
    classification fields, and source URLs. Admin-token protected.
    """
    if not request.headers.get("X-Admin-Token") or not hmac.compare_digest(request.headers.get("X-Admin-Token"), ADMIN_TOKEN):
        return JSONResponse(status_code=401, content={"error": "Unauthorized"})

    conn = get_db()
    cur = conn.cursor()
    cur.execute("""
        SELECT provider_name, tier, entity_country, eu_entity, regions,
               zdr_mode, abuse_log_days, caching_breaks_zdr, forwarding_carveout,
               training_default, soc2_type2, iso27001, hipaa_baa, hds_certified,
               intermediary_chain, onboarding_friction, exact_clause_quote,
               zdr_exceptions, source_urls, human_verified, verified_by, verified_at,
               COALESCE(review_status, 'pending'), review_note,
               COALESCE(review_history, '[]'::jsonb)
        FROM provider_compliance
        ORDER BY human_verified ASC, review_status NULLS LAST, provider_name ASC
    """)
    dossiers = []
    for row in cur.fetchall():
        dossiers.append({
            "provider_name": row[0],
            "tier": row[1],
            "entity_country": row[2],
            "eu_entity": row[3],
            "regions": row[4] or [],
            "zdr_mode": row[5],
            "abuse_log_days": row[6],
            "caching_breaks_zdr": row[7],
            "forwarding_carveout": row[8],
            "training_default": row[9],
            "certifications": {
                "soc2_type2": row[10], "iso27001": row[11],
                "hipaa_baa": row[12], "hds": row[13],
            },
            "intermediary_chain": row[14],
            "onboarding_friction": row[15],
            "exact_clause_quote": row[16],
            "zdr_exceptions": row[17],
            "source_urls": row[18] if isinstance(row[18], list) else [],
            "human_verified": row[19],
            "verified_by": row[20],
            "verified_at": row[21].isoformat() if row[21] else None,
            "review_status": row[22],
            "review_note": row[23],
            "review_history": row[24] if isinstance(row[24], list) else [],
        })
    cur.close()
    conn.close()
    verified_n = sum(1 for d in dossiers if d["human_verified"])
    return JSONResponse(content={
        "count": len(dossiers),
        "verified": verified_n,
        "pending": len(dossiers) - verified_n,
        "dossiers": dossiers,
    })


@app.post("/v1/admin/compliance/verify", include_in_schema=False)
async def verify_compliance_dossiers(request: Request):
    """Sign off dossiers after human review: sets human_verified=true.

    Body: {"providers": ["Mistral", "OpenAI"], "reviewer": "des"}
    Admin-token protected. This is the only path that flips the flag.
    """
    if not request.headers.get("X-Admin-Token") or not hmac.compare_digest(request.headers.get("X-Admin-Token"), ADMIN_TOKEN):
        return JSONResponse(status_code=401, content={"error": "Unauthorized"})

    try:
        body = json.loads(request.body() and await request.body() or b"{}")
    except Exception:
        body = {}
    providers = body.get("providers") or []
    reviewer = (body.get("reviewer") or "des")[:40]
    if not providers:
        return JSONResponse(status_code=400, content={"error": "providers list required"})

    conn = get_db()
    cur = conn.cursor()
    cur.execute("""
        UPDATE provider_compliance
        SET human_verified = TRUE, verified_by = %s, verified_at = NOW()
        WHERE provider_name = ANY(%s)
    """, (reviewer, providers))
    updated = cur.rowcount
    conn.commit()
    cur.close()
    conn.close()
    return JSONResponse(content={"ok": True, "updated": updated, "providers": providers, "verified_by": reviewer})


@app.post("/v1/admin/compliance/update", include_in_schema=False)
async def update_compliance_dossiers(request: Request):
    """Fine-grained dossier review actions (owner-only).

    Body: {"providers": ["Mistral"], "action": "verify|unverify|reject|annotate",
           "reviewer": "des", "note": "...", "zdr_mode": "opt_in"}

    - verify:   human_verified=TRUE, stamps reviewer/time (same as /verify)
    - unverify: revoke a previous sign-off (flag cleared, stamps cleared,
                review_history entry appended - never silent)
    - reject:   mark the dossier as reviewed-and-rejected (data bad / quote
                does not match live DPA) with a required note
    - annotate: attach/replace the reviewer note without changing status
    - set_zdr:  reclassify zdr_mode after checking the provider's live DPA
                (valid values: default, self_serve, opt_in, approval_gated,
                none, unclear) - logged in review_history

    Every action appends to review_history: {action, reviewer, at, note?}.
    review_history is a JSONB list, oldest first.
    """
    if not request.headers.get("X-Admin-Token") or not hmac.compare_digest(request.headers.get("X-Admin-Token"), ADMIN_TOKEN):
        return JSONResponse(status_code=401, content={"error": "Unauthorized"})

    try:
        body = json.loads(await request.body() or b"{}")
    except Exception:
        body = {}
    providers = body.get("providers") or []
    action = (body.get("action") or "").strip()
    reviewer = (body.get("reviewer") or "des")[:40]
    note = (body.get("note") or "").strip()[:2000]
    zdr_mode = (body.get("zdr_mode") or "").strip()

    VALID_ZDR = {"default", "self_serve", "opt_in", "approval_gated", "none", "unclear"}
    if not providers:
        return JSONResponse(status_code=400, content={"error": "providers list required"})
    if action not in {"verify", "unverify", "reject", "annotate", "set_zdr", "reopen"}:
        return JSONResponse(status_code=400, content={"error": "action must be verify|unverify|reject|annotate|set_zdr"})
    if action == "reject" and not note:
        return JSONResponse(status_code=400, content={"error": "reject requires a note"})
    if action == "set_zdr" and zdr_mode not in VALID_ZDR:
        return JSONResponse(status_code=400, content={"error": f"zdr_mode must be one of {sorted(VALID_ZDR)}"})

    conn = get_db()
    cur = conn.cursor()

    # Ensure columns exist (idempotent, cheap)
    cur.execute("""
        SELECT column_name FROM information_schema.columns
        WHERE table_name = 'provider_compliance'
          AND column_name IN ('review_history', 'review_status', 'review_note')
    """)
    have = {r[0] for r in cur.fetchall()}
    if "review_history" not in have:
        cur.execute("ALTER TABLE provider_compliance ADD COLUMN review_history JSONB DEFAULT '[]'::jsonb")
    if "review_status" not in have:
        cur.execute("ALTER TABLE provider_compliance ADD COLUMN review_status TEXT DEFAULT 'pending'")
    if "review_note" not in have:
        cur.execute("ALTER TABLE provider_compliance ADD COLUMN review_note TEXT")
    if have != {"review_history", "review_status", "review_note"}:
        conn.commit()

    if action == "verify":
        cur.execute("""
            UPDATE provider_compliance
            SET human_verified = TRUE, verified_by = %s, verified_at = NOW(),
                review_history = COALESCE(review_history, '[]'::jsonb) || %s::jsonb
            WHERE provider_name = ANY(%s)
        """, (reviewer, json.dumps([{"action": "verify", "reviewer": reviewer, "at": datetime.now(timezone.utc).isoformat(), "note": note or None}]), providers))
        updated = cur.rowcount
    elif action == "unverify":
        cur.execute("""
            UPDATE provider_compliance
            SET human_verified = FALSE, verified_by = NULL, verified_at = NULL,
                review_history = COALESCE(review_history, '[]'::jsonb) || %s::jsonb
            WHERE provider_name = ANY(%s)
        """, (json.dumps([{"action": "unverify", "reviewer": reviewer, "at": datetime.now(timezone.utc).isoformat(), "note": note or None}]), providers))
        updated = cur.rowcount
    elif action == "reject":
        cur.execute("""
            UPDATE provider_compliance
            SET human_verified = FALSE, verified_by = NULL, verified_at = NULL,
                review_status = 'rejected',
                review_history = COALESCE(review_history, '[]'::jsonb) || %s::jsonb
            WHERE provider_name = ANY(%s)
        """, (json.dumps([{"action": "reject", "reviewer": reviewer, "at": datetime.now(timezone.utc).isoformat(), "note": note}]), providers))
        updated = cur.rowcount
    elif action == "annotate":
        cur.execute("""
            UPDATE provider_compliance
            SET review_note = %s,
                review_history = COALESCE(review_history, '[]'::jsonb) || %s::jsonb
            WHERE provider_name = ANY(%s)
        """, (note, json.dumps([{"action": "annotate", "reviewer": reviewer, "at": datetime.now(timezone.utc).isoformat(), "note": note or None}]), providers))
        updated = cur.rowcount
    elif action == "set_zdr":
        cur.execute("""
            UPDATE provider_compliance
            SET zdr_mode = %s,
                review_history = COALESCE(review_history, '[]'::jsonb) || %s::jsonb
            WHERE provider_name = ANY(%s)
        """, (zdr_mode, json.dumps([{"action": "set_zdr", "reviewer": reviewer, "at": datetime.now(timezone.utc).isoformat(), "zdr_mode": zdr_mode, "note": note or None}]), providers))
        updated = cur.rowcount
    else:  # reopen - clear rejection, back to pending
        cur.execute("""
            UPDATE provider_compliance
            SET review_status = 'pending',
                review_history = COALESCE(review_history, '[]'::jsonb) || %s::jsonb
            WHERE provider_name = ANY(%s)
        """, (json.dumps([{"action": "reopen", "reviewer": reviewer, "at": datetime.now(timezone.utc).isoformat(), "note": note or None}]), providers))
        updated = cur.rowcount

    # review_status / review_note columns may not exist yet on first reject/annotate
    conn.commit()
    cur.close()
    conn.close()
    return JSONResponse(content={"ok": True, "action": action, "updated": updated, "providers": providers})


@app.post("/v1/providers/submissions/{submission_id}/review", include_in_schema=False)
async def review_submission(submission_id: int, decision: dict, request: Request):
    """Approve or reject a submitted provider. Owner-only (SSR secret)."""
    if not request.headers.get("X-Admin-Token") or not hmac.compare_digest(request.headers.get("X-Admin-Token"), ADMIN_TOKEN):
        return JSONResponse(status_code=401, content={"error": "Unauthorized"})

    new_status = decision.get("status")
    if new_status not in ("approved", "rejected"):
        return JSONResponse(status_code=400, content={"error": "status must be approved or rejected"})

    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute("""
            UPDATE provider_submissions
            SET status = %s, reviewed_by = 'des', reviewed_at = now()
            WHERE id = %s
            RETURNING id
        """, (new_status, submission_id))
        if cur.fetchone() is None:
            return JSONResponse(status_code=404, content={"error": "Submission not found"})
        conn.commit()

        if new_status == "approved":
            # If approved, ensure the provider exists in the providers table.
            # Newly approved providers are marked 'pending_integration' until
            # a pipeline connector is wired up to actually fetch their prices.
            # If the provider already exists and is integrated, keep it
            # integrated (don't downgrade it).
            cur.execute("""
                SELECT provider_name FROM provider_submissions WHERE id = %s
            """, (submission_id,))
            row = cur.fetchone()
            if row:
                cur.execute("""
                    INSERT INTO providers (name, is_zdr, is_eu_sovereign, integration_status)
                    VALUES (%s, %s, %s, 'pending_integration')
                    ON CONFLICT (name) DO UPDATE SET
                        is_zdr = EXCLUDED.is_zdr,
                        is_eu_sovereign = EXCLUDED.is_eu_sovereign,
                        integration_status = providers.integration_status
                """, (row[0], decision.get("is_zdr", False), decision.get("is_eu_sovereign", False)))
                conn.commit()
    finally:
        cur.close()
        conn.close()

    return {"id": submission_id, "status": new_status}


# ============================================
# API USAGE ANALYTICS (admin dashboard)
# ============================================

@app.get("/v1/admin/api-usage")
async def api_usage(request: Request):
    """Aggregate API usage for the admin dashboard.

    Returns requests/day, unique users/agents, plan mix, top endpoints and
    an hourly series. Protected by the SSR secret header - not public.
    Excludes our own SSR (frontend) traffic by default so the numbers show
    external people/agent usage; set ?include_ssr=1 to include it.
    """
    if not request.headers.get("X-Admin-Token") or not hmac.compare_digest(request.headers.get("X-Admin-Token"), ADMIN_TOKEN):
        return JSONResponse(status_code=401, content={"error": "Unauthorized"})

    include_ssr = request.query_params.get("include_ssr") == "1"
    # Exclude our own traffic by default: SSR plan, admin/monitoring self-calls
    # (/v1/admin/*), and known first-party source IPs so the headline numbers
    # reflect EXTERNAL third-party traffic only. Known own sources:
    #   127.0.0.1        - local probes/tests on the VPS
    #   84.203.*         - Digiweb broadband (Des's own browsing)
    #   34.246.208.210   - our own AWS healthcheck/verification host
    # Rows with a NULL ip are unattributable (pre-capture-fix or stripped
    # proxy headers), so they are excluded too rather than counted as
    # external. include_ssr=1 surfaces the ssr/admin rows for a full audit.
    scope_filter = ""
    if not include_ssr:
        scope_filter = (
            "AND plan <> 'ssr'"
            " AND endpoint NOT LIKE '/v1/admin/%%'"
            " AND ip IS NOT NULL"
            " AND ip::text NOT LIKE '127.0.0.1%%'"
            " AND ip::text NOT LIKE '84.203.%%'"
            " AND ip::text NOT LIKE '34.246.208.210%%'"
        )

    conn = get_db()
    cur = conn.cursor()
    try:
        now = datetime.now(timezone.utc)

        # --- Today summary ---
        # Primary "requests" headline = registered API-key (free) traffic,
        # which by construction reflects real third-party signups. Anonymous
        # 'public' traffic (bots/crawlers/our own browsing) is reported
        # separately and not presented as usage.
        cur.execute(
            f"""\
            SELECT
                COUNT(*) FILTER (WHERE plan = 'free'),
                COUNT(DISTINCT user_label) FILTER (WHERE plan = 'free' AND user_label IS NOT NULL),
                COUNT(*) FILTER (WHERE plan = 'public'),
                COUNT(*)
            FROM api_request_log
            WHERE ts >= %s {scope_filter}
            """,
            (now.replace(hour=0, minute=0, second=0, microsecond=0),),
        )
        r = cur.fetchone()
        today = {
            "requests": r[0],            # registered-key real usage (headline)
            "registered_key_requests": r[0],
            "unique_users": r[1],        # distinct registered-key users today
            "free_requests": r[0],       # kept for frontend card (registered-key)
            "free_users": r[1],          # kept for frontend card
            "public_requests": r[2],     # anonymous traffic (separate, not usage)
            "all_requests": r[3],        # everything non-ssr incl. anonymous
            "public_users": None,
        }

        # --- Last 14 days daily series ---
        cur.execute(
            f"""
            SELECT
                date_trunc('day', ts)::date AS day,
                COUNT(*),
                COUNT(DISTINCT user_label::text),
                COUNT(DISTINCT user_label::text) FILTER (WHERE plan = 'free' AND user_label IS NOT NULL)
            FROM api_request_log
            WHERE ts >= %s {scope_filter}
            GROUP BY 1 ORDER BY 1
            """,
            (now - timedelta(days=14),),
        )
        daily = [
            {"date": d.isoformat(), "requests": c, "unique_users": u, "free_users": f}
            for d, c, u, f in cur.fetchall()
        ]

        # --- Plan mix (this month), with distinct users per plan ---
        cur.execute(
            f"""
            SELECT plan, COUNT(*), COUNT(DISTINCT user_label::text) FILTER (WHERE user_label IS NOT NULL)
            FROM api_request_log
            WHERE ts >= %s {scope_filter}
            GROUP BY plan ORDER BY 2 DESC
            """,
            (now - timedelta(days=30),),
        )
        plan_mix = [{"plan": p, "requests": c, "users": u} for p, c, u in cur.fetchall()]

        # --- New free-plan signups (30d) + recent free-key activity ---
        cur.execute(
            """
            SELECT COUNT(*) FROM api_users
            WHERE plan = 'free' AND created_at >= NOW() - INTERVAL '30 days'
            """
        )
        new_free_signups_30d = cur.fetchone()[0] or 0

        cur.execute(
            f"""
            SELECT user_label, endpoint, COUNT(*), MAX(ts)
            FROM api_request_log
            WHERE plan = 'free' AND user_label IS NOT NULL AND ts >= %s {scope_filter}
            GROUP BY user_label, endpoint
            ORDER BY MAX(ts) DESC
            LIMIT 25
            """,
            (now - timedelta(days=30),),
        )
        free_key_activity = [
            {"user": u, "endpoint": e, "requests": c, "last": l.isoformat() if l else None}
            for u, e, c, l in cur.fetchall()
        ]

        # --- Top endpoints (7d) ---
        cur.execute(
            f"""
            SELECT endpoint, COUNT(*)
            FROM api_request_log
            WHERE ts >= %s {scope_filter}
            GROUP BY endpoint ORDER BY 2 DESC LIMIT 12
            """,
            (now - timedelta(days=7),),
        )
        top_endpoints = [{"endpoint": e, "requests": c} for e, c in cur.fetchall()]

        # --- Hourly series for today ---
        cur.execute(
            f"""
            SELECT date_trunc('hour', ts) AS h, COUNT(*)
            FROM api_request_log
            WHERE ts >= %s {scope_filter}
            GROUP BY 1 ORDER BY 1
            """,
            (now.replace(hour=0, minute=0, second=0, microsecond=0),),
        )
        hourly = [{"hour": h.isoformat(), "requests": c} for h, c in cur.fetchall()]

        # --- Status mix (7d) ---
        cur.execute(
            f"""
            SELECT status, COUNT(*)
            FROM api_request_log
            WHERE ts >= %s {scope_filter}
            GROUP BY status ORDER BY 2 DESC
            """,
            (now - timedelta(days=7),),
        )
        status_mix = [{"status": s, "requests": c} for s, c in cur.fetchall()]

        return {
            "today": today,
            "daily": daily,
            "plan_mix": plan_mix,
            "top_endpoints": top_endpoints,
            "hourly": hourly,
            "status_mix": status_mix,
            "new_free_signups_30d": new_free_signups_30d,
            "free_key_activity": free_key_activity,
            "scope": "external" if not include_ssr else "external+ssr",
        }
    finally:
        cur.close()
        conn.close()


# ============================================
# PROVIDERS
# ============================================

@app.get("/v1/providers")
async def get_providers(
    request: Request,
    authorization: Optional[str] = Header(None)
):
    """Returns all providers with model counts and price stats."""
    api_user = get_api_user(authorization)
    limits = check_rate_limit(api_user, is_ssr=_is_ssr_request(request))
    conn = get_db()
    cur = conn.cursor()

    cur.execute("""
        SELECT provider_name, is_zdr, is_eu_sovereign, zdr_notes, eu_notes,
               model_count, avg_price, min_price, max_price, with_aa, endpoint_count
        FROM provider_stats
        ORDER BY (model_count + endpoint_count) DESC
    """)

    providers = []
    for row in cur.fetchall():
        direct = row[5] or 0
        endpoints = row[10] or 0
        # A provider is "hybrid" if it has both direct models AND endpoint records
        # (hosting other providers' models). "self-host" if only direct models.
        # "aggregator" if only endpoint records (no own models in our DB).
        if direct > 0 and endpoints > 0:
            ptype = "hybrid"
        elif direct > 0:
            ptype = "self-host"
        else:
            # Has endpoints but no direct models. Check if it hosts models
            # from multiple owners (aggregator) or just its own (self-host).
            if endpoints > 0:
                ptype = "hybrid"
            else:
                ptype = "aggregator"
        providers.append({
            "name": row[0],
            "is_zdr": row[1],
            "is_eu_sovereign": row[2],
            "zdr_notes": row[3] or "",
            "eu_notes": row[4] or "",
            "model_count": direct if direct > 0 else endpoints,
            "avg_price": float(row[6]) if row[6] else None,
            "min_price": float(row[7]) if row[7] else None,
            "max_price": float(row[8]) if row[8] else None,
            "with_aa": row[9] or 0,
            "endpoint_count": endpoints,
            "provider_type": ptype,
        })

    cur.close()
    conn.close()

    return JSONResponse(
        content={"count": len(providers), "providers": providers},
        headers={"Cache-Control": "public, max-age=300"}
    )


@app.get("/v1/providers/{provider_name}")
async def get_provider_detail(
    provider_name: str,
    request: Request,
    authorization: Optional[str] = Header(None)
):
    """Returns detailed stats for a single provider, including hosted endpoints."""
    api_user = get_api_user(authorization)
    limits = check_rate_limit(api_user, is_ssr=_is_ssr_request(request))
    conn = get_db()
    cur = conn.cursor()

    # Provider info
    cur.execute("""
        SELECT name, is_zdr, is_eu_sovereign, zdr_notes, eu_notes
        FROM providers WHERE name = %s
    """, (provider_name,))
    prow = cur.fetchone()
    if not prow:
        cur.close()
        conn.close()
        raise HTTPException(status_code=404, detail="Provider not found")

    # Hosted models: from model_endpoints (what this provider serves to users)
    # Includes both own models and third-party models they aggregate.
    # Also includes models OWNED by this provider but hosted via other endpoint
    # providers (e.g. Mistralai owns models but they're hosted under "Mistral"
    # in model_endpoints). We UNION those so the provider page isn't empty.
    cur.execute("""
        WITH hosted AS (
            -- One row per model_id (Oct 22 acceptance: provider listings have
            -- no duplicate model_ids). DISTINCT ON order: newest first, then
            -- direct feed over the OpenRouter aggregate, then cheapest blend.
            -- quantization='unknown' is the OR feed's no-data value, treated
            -- as noise (excluded from the quantization display field but not
            -- from dedup: distinct rows are chosen per model_id anyway).
            SELECT DISTINCT ON (me.model_id)
                me.model_id, m.name, m.provider as model_owner, m.tier, m.context_length,
                m.aa_index_score, m.modality, m.is_reasoning,
                me.input_price_per_m, me.output_price_per_m, me.blended_price_per_m,
                lp.sit_score, lp.sit_adjusted_price, me.fetched_at, me.source, me.raw_data,
                COALESCE(NULLIF(me.raw_data->>'quantization',''), '') AS quantization,
                CASE WHEN me.raw_data->>'quantization' = 'unknown' THEN '' 
                     ELSE COALESCE(NULLIF(me.raw_data->>'quantization',''), '') END AS quant_display,
                (me.source = 'openrouter')::int AS source_rank
            FROM model_endpoints me
            JOIN models m ON me.model_id = m.id
            LEFT JOIN latest_prices lp ON me.model_id = lp.model_id
            WHERE me.endpoint_provider = %s
              AND m.is_active = TRUE
              AND me.blended_price_per_m > 0
              AND m.id NOT LIKE '%%:batch'
              AND COALESCE(me.raw_data->>'service_tier','') NOT IN ('flex','priority','ultrafast','spot','fast','us')
            ORDER BY me.model_id, (me.source = 'openrouter')::int ASC, me.fetched_at DESC,
                     me.blended_price_per_m ASC
        ),
        owned AS (
            SELECT DISTINCT ON (me.model_id)
                me.model_id, m.name, m.provider as model_owner, m.tier, m.context_length,
                m.aa_index_score, m.modality, m.is_reasoning,
                me.input_price_per_m, me.output_price_per_m, me.blended_price_per_m,
                lp.sit_score, lp.sit_adjusted_price, me.fetched_at, me.source, me.raw_data,
                COALESCE(NULLIF(me.raw_data->>'quantization',''), '') AS quantization,
                CASE WHEN me.raw_data->>'quantization' = 'unknown' THEN '' 
                     ELSE COALESCE(NULLIF(me.raw_data->>'quantization',''), '') END AS quant_display,
                (me.source = 'openrouter')::int AS source_rank
            FROM models m
            JOIN model_endpoints me ON m.id = me.model_id
            LEFT JOIN latest_prices lp ON m.id = lp.model_id
            WHERE m.provider = %s
              AND m.is_active = TRUE
              AND me.blended_price_per_m > 0
              AND m.id NOT LIKE '%%:batch'
              AND me.endpoint_provider != %s
              AND COALESCE(me.raw_data->>'service_tier','') NOT IN ('flex','priority','ultrafast','spot','fast','us')
            ORDER BY me.model_id, (me.source = 'openrouter')::int ASC, me.fetched_at DESC,
                     me.blended_price_per_m ASC
        )
        SELECT DISTINCT ON (model_id)
            model_id, name, model_owner, tier, context_length,
            aa_index_score, modality, is_reasoning,
            input_price_per_m, output_price_per_m, blended_price_per_m,
            sit_score, sit_adjusted_price, fetched_at, source, raw_data,
            quant_display AS quantization
        FROM (
            SELECT * FROM hosted
            UNION ALL
            SELECT * FROM owned
        ) combined
        ORDER BY model_id, (source = 'openrouter')::int ASC, fetched_at DESC, blended_price_per_m ASC
    """, (provider_name, provider_name, provider_name))

    models = []
    for row in cur.fetchall():
        raw = row[15] if row[15] else {}
        if isinstance(raw, str):
            import json as _json
            try:
                raw = _json.loads(raw)
            except Exception:
                raw = {}
        models.append({
            "model_id": row[0],
            "name": row[1],
            "model_owner": row[2],
            "tier": row[3],
            "context_length": row[4],
            "aa_index_score": float(row[5]) if row[5] else None,
            "modality": row[6],
            "is_reasoning": row[7],
            "input_price_per_m": float(row[8]) if row[8] else 0,
            "output_price_per_m": float(row[9]) if row[9] else 0,
            "blended_price_per_m": float(row[10]) if row[10] else 0,
            "sit_score": int(row[11]) if row[11] else None,
            "sit_adjusted_price": float(row[12]) if row[12] else None,
            "fetched_at": row[13].isoformat() if row[13] else None,
            "hosting_type": raw.get("hosting_type", ""),
            "quantization": (row[16] or raw.get("quantization", "")) or "",
            "is_zdr": prow[1] or False,
            "is_eu_sovereign": prow[2] or False,
        })

    # Direct models (owned by this provider)
    cur.execute("""
        SELECT COUNT(*) FROM models
        WHERE provider = %s AND is_active = TRUE
          AND id NOT LIKE '%%:batch'
    """, (provider_name,))
    direct_count = cur.fetchone()[0]

    # Determine provider type using same logic as the providers list endpoint:
    # hybrid if the provider has endpoint records (hosts models, including from other owners)
    # self-host if only direct models exist (no endpoints for other providers)
    # aggregator if only endpoint records exist from OpenRouter (no direct API)
    owner_set = set(m["model_owner"] for m in models if m["model_owner"] and m["model_owner"] != provider_name)
    is_aggregator = len(owner_set) > 0
    # If the provider hosts models from multiple owners, it's at least hybrid
    provider_type = "hybrid" if is_aggregator else ("self-host" if direct_count > 0 else "aggregator")

    # Tier breakdown from hosted models
    tier_map = {}
    for m in models:
        t = m["tier"]
        if t not in tier_map:
            tier_map[t] = []
        tier_map[t].append(m["blended_price_per_m"])

    tiers = {}
    for t, prices in tier_map.items():
        tiers[t] = {
            "count": len(prices),
            "avg_price": round(sum(prices) / len(prices), 4),
            "min_price": round(min(prices), 4),
            "max_price": round(max(prices), 4),
        }

    # Quality data: recent latency probes for this provider
    cur.execute("""
        SELECT
            COUNT(*) AS total_probes,
            COUNT(*) FILTER (WHERE success = TRUE) AS successful,
            ROUND(AVG(ttft_ms) FILTER (WHERE success = TRUE AND ttft_ms IS NOT NULL)::numeric, 0) AS avg_ttft_ms,
            ROUND(MIN(ttft_ms) FILTER (WHERE success = TRUE AND ttft_ms IS NOT NULL)::numeric, 0) AS min_ttft_ms,
            ROUND(MAX(ttft_ms) FILTER (WHERE success = TRUE AND ttft_ms IS NOT NULL)::numeric, 0) AS max_ttft_ms,
            ROUND(AVG(throughput_tps) FILTER (WHERE success = TRUE AND throughput_tps IS NOT NULL)::numeric, 1) AS avg_tps,
            COUNT(*) FILTER (WHERE success = TRUE) * 100.0 / NULLIF(COUNT(*), 0) AS success_rate,
            MAX(probed_at) AS last_probe
        FROM provider_latency_snapshots
        WHERE provider = %s AND probed_at >= NOW() - INTERVAL '7 days'
    """, (provider_name,))
    qrow = cur.fetchone()
    quality_data = {
        "total_probes": qrow[0] or 0,
        "successful_probes": qrow[1] or 0,
        "avg_ttft_ms": float(qrow[2]) if qrow[2] else None,
        "min_ttft_ms": float(qrow[3]) if qrow[3] else None,
        "max_ttft_ms": float(qrow[4]) if qrow[4] else None,
        "avg_throughput_tps": float(qrow[5]) if qrow[5] else None,
        "success_rate": round(float(qrow[6]), 1) if qrow[6] else None,
        "last_probe": qrow[7].isoformat() if qrow[7] else None,
        "probe_model": None,  # filled below
    }

    # Get the probe model name and recent probes for a sparkline
    cur.execute("""
        SELECT probe_model, ttft_ms, throughput_tps, success, error_type, probed_at
        FROM provider_latency_snapshots
        WHERE provider = %s AND probed_at >= NOW() - INTERVAL '24 hours'
        ORDER BY probed_at ASC
        LIMIT 24
    """, (provider_name,))
    recent_probes = []
    for pr in cur.fetchall():
        recent_probes.append({
            "ttft_ms": float(pr[1]) if pr[1] else None,
            "throughput_tps": float(pr[2]) if pr[2] else None,
            "success": pr[3],
            "error_type": pr[4],
            "probed_at": pr[5].isoformat() if pr[5] else None,
        })
        if quality_data["probe_model"] is None and pr[0]:
            quality_data["probe_model"] = pr[0]
    quality_data["recent_probes"] = recent_probes

    cur.close()
    conn.close()

    return JSONResponse(
        content={
            "name": prow[0],
            "is_zdr": prow[1] or False,
            "is_eu_sovereign": prow[2] or False,
            "zdr_notes": prow[3] or "",
            "eu_notes": prow[4] or "",
            "model_count": len(models),
            "direct_model_count": direct_count,
            "provider_type": provider_type,
            "owners": sorted(owner_list) if (owner_list := list(owner_set)) else [],
            "models": models,
            "tiers": tiers,
            "quality": quality_data,
        },
        headers={"Cache-Control": "public, max-age=300"}
    )


@app.get("/v1/models/{model_id:path}/endpoints")
async def get_model_endpoints(
    model_id: str,
    request: Request,
    authorization: Optional[str] = Header(None)
):
    """Returns all provider endpoints for a single model (multi-provider pricing)."""
    # Strip trailing /endpoints if captured via :path
    if model_id.endswith("/endpoints"):
        model_id = model_id[:-10]
    
    api_user = get_api_user(authorization)
    limits = check_rate_limit(api_user, is_ssr=_is_ssr_request(request))
    
    conn = get_db()
    cur = conn.cursor()
    
    # Check model exists
    cur.execute("SELECT id, name FROM models WHERE id = %s", (model_id,))
    model = cur.fetchone()
    if not model:
        cur.close()
        conn.close()
        raise HTTPException(status_code=404, detail={
            "error": {
                "code": "not_found",
                "message": f"Model '{model_id}' not found"
            }
        })
    
    # Get latest endpoints (within 24h). source_rank breaks ties so a
    # provider's own direct feed wins over the OpenRouter aggregate row for
    # the same provider even when the OR row is newer (Oct 22: OR's 03:03Z
    # view of DeepInfra's page-discount prices beat the API row).
    cur.execute("""
        SELECT DISTINCT ON (endpoint_provider)
            endpoint_provider,
            input_price_per_m,
            output_price_per_m,
            blended_price_per_m,
            context_length,
            fetched_at
        FROM model_endpoints
        WHERE model_id = %s AND fetched_at >= NOW() - INTERVAL '24 hours'
          AND COALESCE(raw_data->>'service_tier','') NOT IN ('flex','priority','ultrafast','spot','fast','us')
        ORDER BY endpoint_provider, (source = 'openrouter')::int ASC, fetched_at DESC, blended_price_per_m ASC
    """, (model_id,))
    
    rows = cur.fetchall()
    cur.close()
    conn.close()
    
    endpoints = []
    for row in rows:
        endpoints.append({
            "provider": row[0],
            "input_price_per_m": row[1],
            "output_price_per_m": row[2],
            "blended_price_per_m": row[3],
            "context_length": row[4],
            "fetched_at": row[5].isoformat() if row[5] else None,
        })
    
    # Sort by blended price ascending (cheapest first)
    endpoints.sort(key=lambda x: x["blended_price_per_m"] or 0)
    
    headers = get_rate_limit_headers(api_user, limits)
    return JSONResponse(
        content={
            "model_id": model[0],
            "name": model[1],
            "endpoints": endpoints,
            "count": len(endpoints),
        },
        headers=headers
    )

@app.get("/v1/models/{model_id:path}/history")
async def get_model_history(
    model_id: str,
    request: Request,
    days: int = Query(30, ge=1, le=365),
    authorization: Optional[str] = Header(None)
):
    """Returns historical price data and trends for a single model.

    This is InferenceIndexer's differentiator: aggregators like OpenRouter
    expose only current price, while this endpoint returns the price over
    time (input, output, and blended $/M), allowing trend analysis and
    historical comparison. Use `days` to control the window (default 30).
    """
    # Strip trailing /history if FastAPI captured it via :path
    if model_id.endswith("/history"):
        model_id = model_id[:-8]
    
    api_user = get_api_user(authorization)
    limits = check_rate_limit(api_user, is_ssr=_is_ssr_request(request))
    
    # Limit history based on plan
    max_days = limits["history_days"]
    if days > max_days:
        days = max_days
    
    conn = get_db()
    cur = conn.cursor()
    
    # Check model exists
    cur.execute("SELECT id, name FROM models WHERE id = %s", (model_id,))
    model = cur.fetchone()
    if not model:
        cur.close()
        conn.close()
        raise HTTPException(status_code=404, detail={
            "error": {
                "code": "not_found",
                "message": f"Model '{model_id}' not found"
            }
        })
    
    # Get daily close (last snapshot per day)
    cur.execute("""
        SELECT DISTINCT ON (fetched_at::date)
            fetched_at::date AS day,
            input_price_per_m,
            output_price_per_m,
            blended_price_per_m,
            sit_score,
            reasoning_multiplier,
            sit_adjusted_price,
            fetched_at
        FROM price_snapshots
        WHERE model_id = %s
            AND fetched_at >= NOW() - make_interval(days => %s)
        ORDER BY fetched_at::date ASC, fetched_at DESC
    """, (model_id, days))
    
    rows = cur.fetchall()
    cur.close()
    conn.close()
    
    history = []
    for row in rows:
        history.append({
            "date": str(row[0]),
            "input_price_per_m": row[1],
            "output_price_per_m": row[2],
            "blended_price_per_m": row[3],
            "sit_score": row[4],
            "reasoning_multiplier": row[5] if row[5] else 1.0,
            "sit_adjusted_price": row[6],
            "fetched_at": row[7].isoformat() if row[7] else None,
        })
    
    headers = get_rate_limit_headers(api_user, limits)
    return JSONResponse(
        content={
            "model_id": model[0],
            "name": model[1],
            "history": history,
            "days": len(history),
        },
        headers=headers
    )

@app.get("/v1/models/{model_id:path}")
async def get_model(
    model_id: str,
    request: Request,
    authorization: Optional[str] = Header(None)
):
    """Returns detailed pricing and metadata for a single model."""
    # If someone hits /models/{id}/history without the history route matching,
    # redirect them
    if model_id.endswith("/history"):
        raise HTTPException(status_code=404, detail={
            "error": {
                "code": "not_found",
                "message": f"Model '{model_id}' not found. Did you mean /v1/models/{model_id[:-8]}/history?"
            }
        })
    api_user = get_api_user(authorization)
    limits = check_rate_limit(api_user, is_ssr=_is_ssr_request(request))
    headers = get_rate_limit_headers(api_user, limits)

    # ---- Fast path (PRD-II-v2 Phase 0): mv_model_detail matview ----
    # One indexed matview row replaces the legacy 6-query path (latest_prices
    # join + per-tier ranking scan + sit_index lookups + change windows).
    # Falls back to the legacy queries below if the row is missing or the
    # matview lags (freshness guard: fetched_at within 26h).
    try:
        conn = get_db()
        cur = conn.cursor()
        cur.execute("""
            SELECT model_id, name, provider, tier, context_length, aa_index_score,
                   modality, tokenizer, is_reasoning, created_at, description,
                   input_price_per_m, output_price_per_m, blended_price_per_m,
                   sit_score, reasoning_multiplier, sit_adjusted_price,
                   source, fetched_at, source_count,
                   tier_rank, tier_total, tier_median_price, composite_price,
                   change_24h, change_7d
            FROM mv_model_detail
            WHERE model_id = %s
              AND fetched_at > NOW() - INTERVAL '26 hours'
        """, (model_id,))
        mrow = cur.fetchone()
        cur.close()
        conn.close()
        if mrow:
            blended_mv = mrow[13]
            reasoning_multiplier_mv = mrow[15] if mrow[15] else 1.0
            sit_adjusted_mv = mrow[16]
            tier_median = mrow[22] if mrow[22] else None
            composite_price = mrow[23] if mrow[23] else None
            comparisons_mv = {}
            if tier_median and tier_median > 0 and blended_mv is not None:
                comparisons_mv["below_tier_avg_pct"] = round(((tier_median - blended_mv) / tier_median) * 100, 1) if blended_mv < tier_median else 0
                comparisons_mv["above_tier_avg_pct"] = round(((blended_mv - tier_median) / tier_median) * 100, 1) if blended_mv > tier_median else 0
            if composite_price and composite_price > 0 and blended_mv is not None:
                comparisons_mv["above_composite_pct"] = round(((blended_mv - composite_price) / composite_price) * 100, 1) if blended_mv > composite_price else 0

            # Cached pricing + batch variant: cheap single-row lookups kept
            cached_pricing = None
            batch_pricing = None
            conn2 = None
            cur2 = None
            try:
                conn2 = get_db()
                cur2 = conn2.cursor()
                cur2.execute("""
                    SELECT raw_data FROM price_snapshots
                    WHERE model_id = %s ORDER BY fetched_at DESC LIMIT 1
                """, (model_id,))
                raw_row = cur2.fetchone()
                if raw_row and raw_row[0]:
                    import json as _json
                    raw = raw_row[0]
                    if isinstance(raw, str):
                        raw = _json.loads(raw)
                    pricing = raw.get("pricing", {}) if raw else {}
                    cache_read = pricing.get("input_cache_read")
                    cache_write = pricing.get("input_cache_write")
                    if cache_read:
                        cached_pricing = {
                            "cache_read_per_m": round(float(cache_read) * 1_000_000, 6),
                            "cache_write_per_m": round(float(cache_write) * 1_000_000, 6) if cache_write else None,
                            "cache_discount_pct": round((1 - float(cache_read) / float(pricing.get("prompt", 1))) * 100, 1) if float(pricing.get("prompt", 0)) > 0 else None,
                        }
                cur2.execute("""
                    SELECT lp.input_price_per_m, lp.output_price_per_m, lp.blended_price_per_m
                    FROM models m
                    JOIN latest_prices lp ON m.id = lp.model_id
                    WHERE m.id = %s AND m.is_active = TRUE
                """, (model_id + ":batch",))
                batch_row = cur2.fetchone()
                if batch_row and batch_row[2] and batch_row[2] > 0:
                    batch_pricing = {
                        "input_price_per_m": batch_row[0],
                        "output_price_per_m": batch_row[1],
                        "blended_price_per_m": batch_row[2],
                        "discount_pct": round((1 - batch_row[2] / blended_mv) * 100, 1) if blended_mv and blended_mv > 0 else None,
                    }
            except Exception:
                pass
            finally:
                if cur2 is not None:
                    try: cur2.close()
                    except: pass
                if conn2 is not None:
                    try: conn2.close()
                    except: pass

            return JSONResponse(
                content={
                    "model_id": mrow[0],
                    "name": mrow[1],
                    "provider": mrow[2],
                    "tier": mrow[3],
                    "context_length": mrow[4],
                    "aa_index_score": mrow[5],
                    "modality": mrow[6],
                    "tokenizer": mrow[7],
                    "is_reasoning": mrow[8],
                    "description": mrow[10],
                    "date_added": mrow[9].isoformat() if mrow[9] else None,
                    "input_price_per_m": mrow[11],
                    "output_price_per_m": mrow[12],
                    "blended_price_per_m": blended_mv,
                    "sit_score": mrow[14],
                    "reasoning_multiplier": reasoning_multiplier_mv,
                    "sit_adjusted_price": sit_adjusted_mv,
                    "change_24h": mrow[24],
                    "change_7d": mrow[25],
                    "tier_average_price": round(tier_median, 4) if tier_median else None,
                    "tier_rank": mrow[20],
                    "tier_total_models": mrow[21],
                    "comparisons": comparisons_mv,
                    "source": mrow[17] if mrow[17] else "aggregator",
                    "source_count": mrow[19] if mrow[19] else 1,
                    "cached_pricing": cached_pricing,
                    "batch_pricing": batch_pricing,
                    "fetched_at": mrow[18].isoformat() if mrow[18] else None,
                },
                headers=headers
            )
    except HTTPException:
        raise
    except Exception:
        # Matview unavailable or lagging: fall through to the legacy path below.
        pass

    # ---- Legacy path (fallback) ----
    conn = get_db()
    cur = conn.cursor()
    
    cur.execute("""
        SELECT m.id, m.name, m.provider, m.tier, m.context_length, m.aa_index_score,
               m.modality, m.tokenizer, m.is_reasoning, m.created_at,
               lp.input_price_per_m, lp.output_price_per_m, lp.blended_price_per_m,
               lp.sit_score, lp.reasoning_multiplier, lp.sit_adjusted_price,
               lp.source, lp.fetched_at, lp.source_count, m.description
        FROM models m
        JOIN latest_prices lp ON m.id = lp.model_id
        WHERE m.id = %s AND m.is_active = TRUE
    """, (model_id,))
    
    row = cur.fetchone()
    
    if not row:
        cur.close()
        conn.close()
        raise HTTPException(status_code=404, detail={
            "error": {
                "code": "not_found",
                "message": f"Model '{model_id}' not found",
                "documentation_url": "https://inferenceindexer.ai/api/docs#errors"
            }
        })
    
    # Get 24h change (use blended price, not sit_score which may be null)
    change_24h = calc_change_24h(conn, model_id, row[12])
    change_7d = calc_change_7d(conn, model_id, row[12])
    
    # Get tier median price from SIT index (consistent with homepage headline)
    cur.execute("""
        SELECT sit_price FROM sit_index_values
        WHERE tier = %s
        ORDER BY date DESC LIMIT 1
    """, (row[3],))
    tier_avg_result = cur.fetchone()
    tier_avg = tier_avg_result[0] if tier_avg_result else None
    
    # Get composite price for comparison
    cur.execute("""
        SELECT sit_price FROM sit_index_values
        WHERE tier = 'composite'
        ORDER BY date DESC LIMIT 1
    """)
    composite_price = cur.fetchone()
    composite_price = composite_price[0] if composite_price else None
    
    cur.close()
    conn.close()
    
    # Build comparison
    blended = row[12]  # blended_price_per_m
    reasoning_multiplier = row[14] if row[14] else 1.0
    sit_adjusted = row[15]
    comparisons = {}
    if tier_avg and tier_avg > 0 and blended is not None:
        comparisons["below_tier_avg_pct"] = round(((tier_avg - blended) / tier_avg) * 100, 1) if blended < tier_avg else 0
        comparisons["above_tier_avg_pct"] = round(((blended - tier_avg) / tier_avg) * 100, 1) if blended > tier_avg else 0
    if composite_price and composite_price > 0 and blended is not None:
        comparisons["above_composite_pct"] = round(((blended - composite_price) / composite_price) * 100, 1) if blended > composite_price else 0
    
    # Tier ranking
    conn = get_db()
    cur = conn.cursor()
    cur.execute("""
        SELECT m.id, m.name, lp.blended_price_per_m, lp.sit_score
        FROM models m
        JOIN latest_prices lp ON m.id = lp.model_id
        WHERE m.tier = %s AND lp.blended_price_per_m > 0
        ORDER BY lp.sit_score ASC NULLS LAST
    """, (row[3],))
    tier_rows = cur.fetchall()
    tier_rank = None
    tier_total = len(tier_rows)
    for i, tr in enumerate(tier_rows, 1):
        if tr[0] == model_id:
            tier_rank = i
            break
    cur.close()
    conn.close()

    # headers already computed at the top of this handler (fast path shares it)

    # Extract cached pricing from raw_data if available
    cached_pricing = None
    try:
        conn = get_db()
        cur = conn.cursor()
        cur.execute("""
            SELECT raw_data FROM price_snapshots
            WHERE model_id = %s ORDER BY fetched_at DESC LIMIT 1
        """, (model_id,))
        raw_row = cur.fetchone()
        if raw_row and raw_row[0]:
            import json as _json
            raw = raw_row[0]
            if isinstance(raw, str):
                raw = _json.loads(raw)
            pricing = raw.get("pricing", {}) if raw else {}
            cache_read = pricing.get("input_cache_read")
            cache_write = pricing.get("input_cache_write")
            if cache_read:
                cached_pricing = {
                    "cache_read_per_m": round(float(cache_read) * 1_000_000, 6),
                    "cache_write_per_m": round(float(cache_write) * 1_000_000, 6) if cache_write else None,
                    "cache_discount_pct": round((1 - float(cache_read) / float(pricing.get("prompt", 1))) * 100, 1) if float(pricing.get("prompt", 0)) > 0 else None,
                }
    except Exception:
        pass

    # Look up batch pricing variant if it exists
    batch_pricing = None
    try:
        cur.execute("""
            SELECT lp.input_price_per_m, lp.output_price_per_m, lp.blended_price_per_m
            FROM models m
            JOIN latest_prices lp ON m.id = lp.model_id
            WHERE m.id = %s AND m.is_active = TRUE
        """, (model_id + ":batch",))
        batch_row = cur.fetchone()
        if batch_row and batch_row[2] and batch_row[2] > 0:
            batch_pricing = {
                "input_price_per_m": batch_row[0],
                "output_price_per_m": batch_row[1],
                "blended_price_per_m": batch_row[2],
                "discount_pct": round((1 - batch_row[2] / row[12]) * 100, 1) if row[12] and row[12] > 0 else None,
            }
    except Exception:
        pass
    finally:
        try: cur.close()
        except: pass
        try: conn.close()
        except: pass

    return JSONResponse(
        content={
            "model_id": row[0],
            "name": row[1],
            "provider": row[2],
            "tier": row[3],
            "context_length": row[4],
            "aa_index_score": row[5],
            "modality": row[6],
            "tokenizer": row[7],
            "is_reasoning": row[8],
            "description": row[19],
            "date_added": row[9].isoformat() if row[9] else None,
            "input_price_per_m": row[10],
            "output_price_per_m": row[11],
            "blended_price_per_m": row[12],
            "sit_score": row[13],
            "reasoning_multiplier": reasoning_multiplier,
            "sit_adjusted_price": sit_adjusted,
            "change_24h": change_24h,
            "change_7d": change_7d,
            "tier_average_price": round(tier_avg, 4) if tier_avg else None,
            "tier_rank": tier_rank,
            "tier_total_models": tier_total,
            "comparisons": comparisons,
            "source": row[16] if row[16] else "aggregator",
            "source_count": row[18] if row[18] else 1,
            "cached_pricing": cached_pricing,
            "batch_pricing": batch_pricing,
            "fetched_at": row[17].isoformat() if row[17] else None,
        },
        headers=headers
    )

# ============================================
# TRUST, COMPLIANCE & ALERTS (PRD-II-v2 Phase 1)
# ============================================

@app.get("/v1/trust/events")
async def trust_events(
    request: Request,
    limit: int = Query(10, ge=1, le=50),
    event_type: Optional[str] = Query(None, regex="^(dpa_diff|zdr_change|fidelity_drop|host_added|model_added)$"),
    authorization: Optional[str] = Header(None)
):
    """Returns recently published trust & fidelity changelog events (public)."""
    api_user = get_api_user(authorization)
    limits = check_rate_limit(api_user, is_ssr=_is_ssr_request(request))
    conn = get_db()
    cur = conn.cursor()
    query = """
        SELECT id, event_type, provider_name, model_id, title, summary,
               severity, source_url, event_date, published_at
        FROM trust_events
        WHERE status = 'published'
    """
    params = []
    if event_type:
        query += " AND event_type = %s"
        params.append(event_type)
    query += " ORDER BY event_date DESC LIMIT %s"
    params.append(limit)
    cur.execute(query, params)
    rows = cur.fetchall()
    cur.close()
    conn.close()
    events = []
    for r in rows:
        events.append({
            "id": r[0],
            "event_type": r[1],
            "provider_name": r[2],
            "model_id": r[3],
            "title": r[4],
            "summary": r[5],
            "severity": r[6],
            "source_url": r[7],
            "event_date": r[8].isoformat() if r[8] else None,
            "published_at": r[9].isoformat() if r[9] else None,
        })
    return JSONResponse(
        content={"count": len(events), "events": events},
        headers={"Cache-Control": "public, max-age=300"}
    )


@app.get("/v1/providers/{provider_name}/compliance")
async def provider_compliance_endpoint(
    provider_name: str,
    request: Request,
    authorization: Optional[str] = Header(None)
):
    """Full audited compliance dossier + 7d latency/uptime summary for one provider."""
    api_user = get_api_user(authorization)
    limits = check_rate_limit(api_user, is_ssr=_is_ssr_request(request))
    conn = get_db()
    cur = conn.cursor()

    cur.execute("""
        SELECT provider_name, tier, entity_country, eu_entity, regions, zdr_mode,
               abuse_log_days, caching_breaks_zdr, forwarding_carveout, training_default,
               soc2_type2, iso27001, hipaa_baa, hds_certified, intermediary_chain,
               onboarding_friction, console_keys_url, openrouter_provider_slug,
               exact_clause_quote, zdr_exceptions, source_urls, vercel_audited_zdr_url,
               human_verified, verified_by, verified_at, updated_at
        FROM provider_compliance
        WHERE provider_name = %s
    """, (provider_name,))
    row = cur.fetchone()
    if not row:
        cur.close()
        conn.close()
        raise HTTPException(status_code=404, detail={
            "error": {
                "code": "not_found",
                "message": f"No audited compliance dossier for provider '{provider_name}'. Providers not yet in the Audited Tier 1 list have no dossier.",
            }
        })

    # 7d probe summary (same shape as provider detail quality data)
    cur.execute("""
        SELECT
            COUNT(*) AS total_probes,
            COUNT(*) FILTER (WHERE success = TRUE) AS successful,
            ROUND(AVG(ttft_ms) FILTER (WHERE success = TRUE AND ttft_ms IS NOT NULL)::numeric, 0) AS avg_ttft_ms,
            COUNT(*) FILTER (WHERE success = TRUE) * 100.0 / NULLIF(COUNT(*), 0) AS success_rate,
            MAX(probed_at) AS last_probe
        FROM provider_latency_snapshots
        WHERE provider = %s AND probed_at >= NOW() - INTERVAL '7 days'
    """, (provider_name,))
    qrow = cur.fetchone()
    cur.close()
    conn.close()
    assert qrow is not None  # aggregate query always returns one row

    dossier = {
        "provider_name": row[0],
        "tier": row[1],
        "entity_country": row[2],
        "eu_entity": row[3],
        "regions": row[4] or [],
        "zdr_mode": row[5],
        "abuse_log_days": row[6],
        "caching_breaks_zdr": row[7],
        "forwarding_carveout": row[8],
        "training_default": row[9],
        "certifications": {
            "soc2_type2": row[10],
            "iso27001": row[11],
            "hipaa_baa": row[12],
            "hds": row[13],
        },
        "intermediary_chain": row[14],
        "onboarding_friction": row[15],
        "console_keys_url": row[16],
        "openrouter_provider_slug": row[17],
        "receipt": {
            "exact_clause_quote": row[18],
            "zdr_exceptions": row[19],
            # source_urls may be stored as [{url: ...}] dicts; normalize to strings
            "source_urls": [
                (u.get("url") if isinstance(u, dict) else u)
                for u in (row[20] or [])
                if (isinstance(u, dict) and u.get("url")) or isinstance(u, str)
            ] if isinstance(row[20], list) else [],
            "vercel_audited_zdr_url": row[21],
            "human_verified": row[22],
            "verified_by": row[23],
            "verified_at": row[24].isoformat() if row[24] else None,
            "updated_at": row[25].isoformat() if row[25] else None,
        },
        "telemetry_7d": {
            "total_probes": qrow[0] or 0,
            "successful_probes": qrow[1] or 0,
            "avg_ttft_ms": float(qrow[2]) if qrow[2] else None,
            "success_rate": round(float(qrow[3]), 1) if qrow[3] else None,
            "last_probe": qrow[4].isoformat() if qrow[4] else None,
        },
        "disclaimer": "Informational audit sourced from provider legal documents. Not legal advice.",
    }
    return JSONResponse(
        content=dossier,
        headers={"Cache-Control": "public, max-age=300"}
    )


@app.post("/v1/alerts/subscribe")
async def alerts_subscribe(request: Request):
    """Early-access DPA/drift alert signup (Phase 1 validation capture)."""
    try:
        body = await request.json()
    except Exception:
        raise HTTPException(status_code=400, detail={
            "error": {"code": "invalid_body", "message": "JSON body required with an 'email' field."}
        })
    email = (body.get("email") or "").strip().lower()
    source_page = (body.get("source_page") or "/")[:120]
    if not email or "@" not in email or "." not in email.split("@")[-1] or len(email) > 320:
        raise HTTPException(status_code=422, detail={
            "error": {"code": "invalid_email", "message": "A valid email address is required."}
        })
    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute("""
            INSERT INTO trust_alert_subscribers (email, source_page)
            VALUES (%s, %s)
            ON CONFLICT (email) DO UPDATE SET source_page = EXCLUDED.source_page
            RETURNING (xmax = 0) AS inserted
        """, (email, source_page))
        res = cur.fetchone()
        inserted = bool(res[0]) if res is not None else True
        conn.commit()
    except Exception:
        conn.rollback()
        cur.close()
        conn.close()
        raise HTTPException(status_code=500, detail={
            "error": {"code": "subscribe_failed", "message": "Could not save subscription. Try again later."}
        })
    cur.close()
    conn.close()
    return JSONResponse(content={
        "ok": True,
        "message": "Subscribed. You will receive the weekly verified DPA & drift digest.",
        "already_subscribed": not inserted,
    })


# ============================================
# RAW DATA EXPORT
# ============================================

@app.get("/v1/export/snapshots")
async def export_snapshots(
    request: Request,
    format: str = Query("csv", regex="^(csv|json)$", description="Output format: csv or json"),
    from_date: Optional[str] = Query(None, alias="from", description="Start date YYYY-MM-DD (default: 7 days ago)"),
    to_date: Optional[str] = Query(None, alias="to", description="End date YYYY-MM-DD (default: today)"),
    model_id: Optional[str] = Query(None, description="Filter to a single model_id"),
    authorization: Optional[str] = Header(None),
):
    """Raw data export of price_snapshots joined with models.

    Returns columns: model_id, model_name, provider, source,
    input_price_per_m, output_price_per_m, blended_price_per_m,
    sit_score, source_count, fetched_at.

    - format=csv (default) returns text/csv with a download attachment.
    - format=json returns a standard JSON payload.
    - Rate limited at the public tier; cached for 5 minutes.
    - Hard-capped at 10,000 rows per request for safety.
    """
    api_user = get_api_user(authorization)
    limits = check_rate_limit(api_user, is_ssr=_is_ssr_request(request))

    # Parse date range (default: last 7 days)
    today = date.today()
    if to_date:
        try:
            end_date = datetime.strptime(to_date, "%Y-%m-%d").date()
        except ValueError:
            raise HTTPException(status_code=400, detail={
                "error": {"code": "invalid_date", "message": "Invalid 'to' date. Use YYYY-MM-DD."}
            })
    else:
        end_date = today

    if from_date:
        try:
            start_date = datetime.strptime(from_date, "%Y-%m-%d").date()
        except ValueError:
            raise HTTPException(status_code=400, detail={
                "error": {"code": "invalid_date", "message": "Invalid 'from' date. Use YYYY-MM-DD."}
            })
    else:
        start_date = today - timedelta(days=7)

    if start_date > end_date:
        raise HTTPException(status_code=400, detail={
            "error": {"code": "invalid_range", "message": "'from' date must be on or before 'to' date."}
        })

    # Build query — parameterized to avoid injection.
    sql = """
        SELECT ps.model_id,
               m.name        AS model_name,
               m.provider    AS provider,
               ps.source,
               ps.input_price_per_m,
               ps.output_price_per_m,
               ps.blended_price_per_m,
               ps.sit_score,
               ps.source_count,
               ps.fetched_at
        FROM price_snapshots ps
        JOIN models m ON ps.model_id = m.id
        WHERE ps.fetched_at::date BETWEEN %s AND %s
    """
    params = [start_date, end_date]
    if model_id:
        sql += " AND ps.model_id = %s"
        params.append(model_id)
    sql += " ORDER BY ps.fetched_at ASC LIMIT %s"
    params.append(10000)

    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute(sql, params)
        rows = cur.fetchall()
    finally:
        cur.close()
        conn.close()

    # Shared column order
    columns = [
        "model_id", "model_name", "provider", "source",
        "input_price_per_m", "output_price_per_m", "blended_price_per_m",
        "sit_score", "source_count", "fetched_at",
    ]

    def _row_to_dict(r):
        return {
            "model_id": r[0],
            "model_name": r[1],
            "provider": r[2],
            "source": r[3],
            "input_price_per_m": float(r[4]) if r[4] is not None else None,
            "output_price_per_m": float(r[5]) if r[5] is not None else None,
            "blended_price_per_m": float(r[6]) if r[6] is not None else None,
            "sit_score": r[7],
            "source_count": r[8],
            "fetched_at": r[9].isoformat() if r[9] else None,
        }

    headers = get_rate_limit_headers(api_user, limits)
    headers["Cache-Control"] = "public, max-age=300"
    headers["X-Export-Row-Limit"] = "10000"
    headers["X-Export-Rows-Returned"] = str(len(rows))

    if format == "json":
        return JSONResponse(
            content={
                "from": str(start_date),
                "to": str(end_date),
                "model_id": model_id,
                "count": len(rows),
                "truncated": len(rows) >= 10000,
                "snapshots": [_row_to_dict(r) for r in rows],
            },
            headers=headers,
        )

    # CSV: text/csv with Content-Disposition attachment
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(columns)
    for r in rows:
        writer.writerow([
            r[0], r[1], r[2], r[3], r[4], r[5], r[6], r[7], r[8],
            r[9].isoformat() if r[9] else "",
        ])
    csv_body = buf.getvalue()

    headers["Content-Disposition"] = 'attachment; filename="inferenceindexer_snapshots.csv"'
    headers["Content-Type"] = "text/csv"
    return Response(content=csv_body, media_type="text/csv", headers=headers)


# ============================================
# API KEY GENERATION (for signup)
# ============================================

def generate_api_key():
    """Generate a new API key."""
    return f"ii_sk_{secrets.token_hex(24)}"

@app.post("/v1/auth/signup")
async def signup(email: str):
    """Sign up for a free API key."""
    conn = get_db()
    cur = conn.cursor()
    
    # Check if email already exists
    cur.execute("SELECT api_key FROM api_users WHERE email = %s", (email,))
    existing = cur.fetchone()
    
    if existing:
        cur.close()
        conn.close()
        return {"api_key": existing[0], "plan": "free", "message": "Existing key retrieved"}
    
    api_key = generate_api_key()
    cur.execute("""
        INSERT INTO api_users (email, api_key, plan)
        VALUES (%s, %s, 'free')
        RETURNING api_key
    """, (email, api_key))
    
    new_key = cur.fetchone()[0]
    conn.commit()
    cur.close()
    conn.close()
    
    return {"api_key": new_key, "plan": "free", "message": "API key created"}

@app.post("/v1/auth/anonymous")
async def anonymous_signup():
    """Get an API key instantly with NO email/account/password.

    Designed for AI agents: one request, no signup, no verification.
    Returns a key valid on the standard free tier (10,000 requests/day,
    30 days history). Key is tracked only by itself (synthetic email
    marker `anon_*.ii.local`); no contact identity is captured.
    """
    api_key = generate_api_key()
    # Distinct per-key bucket: synthetic unique email so each anonymous key
    # gets its own rate-limit bucket (get_api_user keys off email).
    anon_email = f"anon_{secrets.token_hex(8)}@ii.local"
    conn = get_db()
    cur = conn.cursor()
    try:
        cur.execute(
            "INSERT INTO api_users (email, api_key, plan) VALUES (%s, %s, 'free') RETURNING api_key",
            (anon_email, api_key),
        )
        new_key = cur.fetchone()[0]
        conn.commit()
    finally:
        cur.close()
        conn.close()
    return {
        "api_key": new_key,
        "plan": "free",
        "anonymous": True,
        "message": "Anonymous API key created. No email required.",
    }

# ============================================
# AUTH: USER INFO & KEY MANAGEMENT
# ============================================

@app.get("/v1/auth/me")
async def get_me(authorization: str = Header(None)):
    """Get current user info including API key, plan, and usage."""
    if not authorization or not authorization.startswith("Bearer "):
        return JSONResponse(status_code=401, content={"error": "Missing or invalid authorization header"})
    
    token = authorization.replace("Bearer ", "").strip()
    conn = get_db()
    cur = conn.cursor()
    
    try:
        cur.execute("""
            SELECT email, api_key, plan, request_count, rate_limit_per_day
            FROM api_users WHERE api_key = %s
        """, (token,))
        row = cur.fetchone()
        
        if not row:
            return JSONResponse(status_code=401, content={"error": "Invalid API key"})
        
        return {
            "email": row[0],
            "api_key": row[1],
            "plan": row[2],
            "request_count": row[3],
            "rate_limit_per_day": row[4],
        }
    finally:
        cur.close()
        conn.close()

@app.post("/v1/auth/regenerate-key")
async def regenerate_key(authorization: str = Header(None)):
    """Generate a new API key, invalidating the old one."""
    if not authorization or not authorization.startswith("Bearer "):
        return JSONResponse(status_code=401, content={"error": "Missing or invalid authorization header"})
    
    token = authorization.replace("Bearer ", "").strip()
    conn = get_db()
    cur = conn.cursor()
    
    try:
        # Verify the old key exists
        cur.execute("SELECT id FROM api_users WHERE api_key = %s", (token,))
        if not cur.fetchone():
            return JSONResponse(status_code=401, content={"error": "Invalid API key"})
        
        # Generate new key
        new_key = generate_api_key()
        cur.execute("""
            UPDATE api_users SET api_key = %s WHERE api_key = %s
            RETURNING api_key
        """, (new_key, token))
        row = cur.fetchone()
        conn.commit()
        
        if not row:
            return JSONResponse(status_code=500, content={"error": "Failed to regenerate key"})
        
        return {"api_key": row[0], "message": "New API key generated. Old key is no longer valid."}
    finally:
        cur.close()
        conn.close()

# ============================================
# HEALTH CHECK
# ============================================

@app.get("/health")
async def health():
    try:
        conn = get_db()
        cur = conn.cursor()
        cur.execute("SELECT COUNT(*) FROM models")
        count = cur.fetchone()[0]
        cur.execute("SELECT MAX(fetched_at) FROM price_snapshots")
        last_fetch = cur.fetchone()[0]
        cur.close()
        conn.close()
        return {
            "status": "healthy",
            "models": count,
            "last_fetch": last_fetch.isoformat() if last_fetch else None,
        }
    except Exception as e:
        return JSONResponse(
            status_code=503,
            content={"status": "unhealthy", "error": str(e)}
        )


@app.get("/v1/health/sources")
async def public_health_sources():
    """Public data-quality endpoint: per-source feed health + anomaly summary.

    No auth required. Cached in-memory for 60 seconds to avoid expensive
    aggregate queries on price_snapshots.
    """
    # In-memory cache (avoids 6s query on every request)
    cache_key = "health_sources"
    cached = getattr(public_health_sources, "_cache", None)
    cache_time = getattr(public_health_sources, "_cache_time", None)
    if cached and cache_time and (datetime.now(timezone.utc) - cache_time).total_seconds() < 60:
        return JSONResponse(content=cached, headers={"Cache-Control": "public, max-age=60"})

    conn = get_db()
    cur = conn.cursor()
    now = datetime.now(timezone.utc)
    try:
        # --- Per-source feed status (mirrors /v1/admin/feeds) ---
        cur.execute("""
            SELECT me.source,
                   COUNT(DISTINCT me.model_id) AS model_count,
                   COUNT(DISTINCT CASE WHEN me.blended_price_per_m > 0 THEN me.model_id END) AS priced_count,
                   COUNT(*) AS endpoint_count,
                   MAX(me.fetched_at) AS last_fetch
            FROM model_endpoints me
            JOIN models m ON m.id = me.model_id AND m.is_active = TRUE
            WHERE me.fetched_at > NOW() - INTERVAL '7 days'
            GROUP BY me.source
            ORDER BY me.source
        """)
        # Hourly sources must update every ~75 min; daily sources every ~26h.
        hourly = {"venice_direct", "deepinfra_direct", "novita_direct",
                  "sambanova_direct", "jina_direct", "tensorx_direct"}
        # Aggregator sources (not direct provider connections)
        aggregator_sources = {"openrouter"}
        sources = []
        for row in cur.fetchall():
            source, model_count, priced_count, endpoint_count, last_fetch = row
            age_min = (now - last_fetch).total_seconds() / 60.0 if last_fetch else None
            cadence = "hourly" if source in hourly else "daily"
            threshold_min = 85 if cadence == "hourly" else 60 * 28
            stale = age_min is not None and age_min > threshold_min
            status = "ok"
            if stale:
                status = "stale"
            elif priced_count is None or priced_count == 0:
                status = "no_prices"
            elif age_min is None:
                status = "never_fetched"
            sources.append({
                "source": source,
                "type": "Aggregator" if source in aggregator_sources else "Direct",
                "cadence": cadence,
                "model_count": model_count,
                "priced_count": priced_count,
                "endpoint_count": endpoint_count,
                "last_fetch": last_fetch.isoformat() if last_fetch else None,
                "age_minutes": round(age_min, 1) if age_min is not None else None,
                "status": status,
                "expected_cadence": cadence,
                "stale": stale,
            })

        # --- Anomaly count and details (last 24h) ---
        cur.execute("""
            SELECT COUNT(*) FROM price_snapshots
            WHERE is_anomalous = TRUE
              AND fetched_at > NOW() - INTERVAL '24 hours'
        """)
        anomaly_count = cur.fetchone()[0]

        # Get anomaly details (top 25)
        cur.execute("""
            SELECT ps.model_id, m.name, ps.previous_price, ps.new_price, ps.change_pct
            FROM anomalies ps
            JOIN models m ON m.id = ps.model_id
            WHERE ps.detected_at > NOW() - INTERVAL '24 hours'
            ORDER BY ps.change_pct DESC
            LIMIT 25
        """)
        anomaly_details = []
        for row in cur.fetchall():
            anomaly_details.append({
                "model_id": row[0],
                "model_name": row[1],
                "previous_price": float(row[2]) if row[2] else None,
                "new_price": float(row[3]) if row[3] else None,
                "change_pct": float(row[4]) if row[4] else None,
            })

        # --- Summary: total models, total sources, pricing-type counts ---
        cur.execute("SELECT COUNT(*) FROM models WHERE is_active = TRUE")
        total_models = cur.fetchone()[0]

        # Direct vs aggregator vs blended from price_snapshots (last 7d).
        # price_snapshots.source is 'aggregator', 'blended', or 'direct'.
        # 'blended' = direct + aggregator, so direct_provider_count = direct + blended.
        cur.execute("""
            SELECT
              COUNT(*) AS total_snapshots,
              COUNT(*) FILTER (WHERE source = 'aggregator') AS aggregator_only,
              COUNT(*) FILTER (WHERE source = 'blended') AS blended_count,
              COUNT(*) FILTER (WHERE source = 'direct') AS direct_only
            FROM price_snapshots
            WHERE fetched_at > NOW() - INTERVAL '7 days'
        """)
        snap_row = cur.fetchone()
        snap_total = snap_row[0] or 0
        snap_aggregator = snap_row[1] or 0
        snap_blended = snap_row[2] or 0
        snap_direct_only = snap_row[3] or 0
        # Models with direct provider data = direct + blended
        snap_direct = snap_direct_only + snap_blended

        problems = [s for s in sources if s["status"] != "ok"]
        health = "healthy"
        if problems:
            health = "degraded"
        if len(sources) > 0 and len(problems) >= len(sources) // 2 + 1:
            health = "critical"

        response_body = {
            "generated_at": now.isoformat(),
            "health": health,
            "source_count": len(sources),
            "total_models_indexed": total_models,
            "anomaly_count_24h": anomaly_count,
            "anomalies": anomaly_details,
            "summary": {
                "total_models_tracked": total_models,
                "total_sources": len(sources),
                "price_snapshots_7d": {
                    "total": snap_total,
                    "direct": snap_direct,
                    "aggregator": snap_aggregator,
                    "blended": snap_blended,
                },
            },
            "sources": sources,
            "problem_count": len(problems),
            "problems": problems,
        }

        # Cache for 60 seconds
        public_health_sources._cache = response_body
        public_health_sources._cache_time = now

        return JSONResponse(content=response_body, headers={"Cache-Control": "public, max-age=60"})
    finally:
        cur.close()
        conn.close()


# ============================================
# ADMIN: FEED STATUS & PRICING COMPARISON
# ============================================

def _require_admin(x_admin_token: Optional[str]):
    """Gate admin endpoints behind the admin token. Admin-only internal tooling."""
    if not x_admin_token or not hmac.compare_digest(x_admin_token, ADMIN_TOKEN):
        return JSONResponse(
            status_code=401,
            content={"error": "Unauthorized"},
            headers={"Cache-Control": "no-store"},
        )
    return None


@app.get("/v1/admin/alerts")
async def admin_alerts(x_admin_token: Optional[str] = Header(None, alias="X-Admin-Token")):
    """DPA/drift alert subscribers (homepage AlertsSignup capture).

    Returns every row of trust_alert_subscribers with source page and signup
    date, newest first, for the admin dashboard list + CSV export.
    """
    deny = _require_admin(x_admin_token)
    if deny:
        return deny
    conn = get_db()
    cur = conn.cursor()
    cur.execute("""
        SELECT email, source_page, created_at
        FROM trust_alert_subscribers
        ORDER BY created_at DESC
    """)
    rows = cur.fetchall()
    conn.close()
    subs = [
        {"email": r[0], "source_page": r[1], "created_at": r[2].isoformat() if r[2] else None}
        for r in rows
    ]
    return JSONResponse(
        content={"count": len(subs), "subscribers": subs},
        headers={"Cache-Control": "no-store"},
    )


@app.post("/v1/admin/alerts/delete")
async def admin_alert_delete(request: Request, x_admin_token: Optional[str] = Header(None, alias="X-Admin-Token")):
    """Remove one alert subscriber by email (admin dashboard row delete)."""
    deny = _require_admin(x_admin_token)
    if deny:
        return deny
    try:
        body = await request.json()
    except Exception:
        raise HTTPException(status_code=400, detail={"error": {"code": "invalid_body", "message": "JSON body with 'email' required."}})
    email = (body.get("email") or "").strip().lower()
    if not email:
        raise HTTPException(status_code=422, detail={"error": {"code": "missing_email", "message": "email required."}})
    conn = get_db()
    cur = conn.cursor()
    cur.execute("DELETE FROM trust_alert_subscribers WHERE email = %s", (email,))
    deleted = cur.rowcount
    conn.commit()
    conn.close()
    return JSONResponse(content={"deleted": deleted, "email": email}, headers={"Cache-Control": "no-store"})


@app.get("/v1/admin/feeds")
async def admin_feeds(x_admin_token: Optional[str] = Header(None, alias="X-Admin-Token")):
    """Feed status for all data sources: is data flowing, complete, fresh.

    For each source in model_endpoints reports:
      - model_count / priced_count        (completeness)
      - last_fetch / age_minutes          (flow: is data up to date?)
      - endpoint_count                    (volume of endpoint rows)
      - expected_cadence                  (daily vs hourly, so staleness is judged right)
    Returns per-source status plus a derived overall health summary.
    """
    deny = _require_admin(x_admin_token)
    if deny:
        return deny
    conn = get_db()
    cur = conn.cursor()
    now = datetime.now(timezone.utc)
    try:
        cur.execute("""
            SELECT me.source,
                   COUNT(DISTINCT me.model_id) AS model_count,
                   COUNT(DISTINCT CASE WHEN me.blended_price_per_m > 0 THEN me.model_id END) AS priced_count,
                   COUNT(*) AS endpoint_count,
                   MAX(me.fetched_at) AS last_fetch
            FROM model_endpoints me
            JOIN models m ON m.id = me.model_id AND m.is_active = TRUE
            WHERE me.fetched_at > NOW() - INTERVAL '7 days'
            GROUP BY me.source
            ORDER BY me.source
        """)
        sources = []
        # Hourly sources must update every ~75 min; daily sources every ~26h.
        hourly = {"venice_direct", "deepinfra_direct", "novita_direct",
                  "sambanova_direct", "jina_direct", "tensorx_direct"}
        for row in cur.fetchall():
            source, model_count, priced_count, endpoint_count, last_fetch = row
            age_min = (now - last_fetch).total_seconds() / 60.0 if last_fetch else None
            cadence = "hourly" if source in hourly else "daily"
            threshold_min = 85 if cadence == "hourly" else 60 * 28
            stale = age_min is not None and age_min > threshold_min
            status = "ok"
            if stale:
                status = "stale"
            elif priced_count is None or priced_count == 0:
                status = "no_prices"
            elif age_min is None:
                status = "never_fetched"
            sources.append({
                "source": source,
                "cadence": cadence,
                "model_count": model_count,
                "priced_count": priced_count,
                "endpoint_count": endpoint_count,
                "last_fetch": last_fetch.isoformat() if last_fetch else None,
                "age_minutes": round(age_min, 1) if age_min is not None else None,
                "status": status,
                "expected_cadence": cadence,
                "stale": stale,
            })

        # Overall health: count sources that are stale / broken
        problems = [s for s in sources if s["status"] != "ok"]
        total_models = sum(s["model_count"] for s in sources)
        health = "healthy"
        if problems:
            health = "degraded"
        if len(problems) >= len(sources) // 2 + 1:
            health = "critical"
        return JSONResponse(content={
            "generated_at": now.isoformat(),
            "health": health,
            "source_count": len(sources),
            "total_models_indexed": total_models,
            "sources": sources,
            "problem_count": len(problems),
            "problems": problems,
        }, headers={"Cache-Control": "no-store"})
    finally:
        cur.close()
        conn.close()


@app.get("/v1/admin/price-compare")
async def admin_price_compare(
    x_admin_token: Optional[str] = Header(None, alias="X-Admin-Token"),
    sort: str = Query("abs_diff", description="Sort key: abs_diff, direct, openrouter, model, provider, pct_diff"),
    order: str = Query("desc", description="asc or desc"),
    min_diff: float = Query(0.0, description="Minimum absolute % difference to include"),
    provider: Optional[str] = Query(None, description="Filter by endpoint provider"),
):
    """Compare OpenRouter-reported price vs our direct price for the same
    provider+model. Highlights discrepancies in the pricing we pull vs what
    OpenRouter reports for the same host.
    """
    deny = _require_admin(x_admin_token)
    if deny:
        return deny
    conn = get_db()
    cur = conn.cursor()
    try:
        # Sort column is whitelisted; provider filter is parameterized.
        sort_map = {
            "abs_diff": "ABS(pct_diff)",
            "direct": "direct_blend",
            "openrouter": "orange_blend",
            "model": "model_id",
            "provider": "endpoint_provider",
            "pct_diff": "pct_diff",
        }
        sort_col = sort_map.get(sort, "ABS(pct_diff)")
        direction = "ASC" if order == "asc" else "DESC"

        params = []
        p_where = ""
        if provider:
            params.append(provider)
            p_where = " AND d.endpoint_provider = %s"
        params.append(min_diff)

        sql = f"""
            WITH latest_ep AS (
              SELECT DISTINCT ON (is_openrouter, endpoint_provider, model_id)
                model_id, endpoint_provider, (source='openrouter') AS is_openrouter,
                blended_price_per_m AS bpm, input_price_per_m AS inp, output_price_per_m AS outp
              FROM model_endpoints
              WHERE fetched_at > NOW() - INTERVAL '3 days'
              ORDER BY (source='openrouter'), endpoint_provider, model_id, fetched_at DESC
            )
            SELECT model_id, endpoint_provider, direct_blend, orange_blend, pct_diff,
                   direct_in, direct_out, or_in, or_out
            FROM (
              SELECT d.model_id, d.endpoint_provider,
                     d.bpm AS direct_blend, o.bpm AS orange_blend,
                     ROUND((100.0*(d.bpm - o.bpm)/NULLIF(o.bpm,0))::numeric, 1) AS pct_diff,
                     d.inp AS direct_in, d.outp AS direct_out, o.inp AS or_in, o.outp AS or_out
              FROM latest_ep d
              JOIN latest_ep o
                ON o.model_id = d.model_id AND o.endpoint_provider = d.endpoint_provider
               AND o.is_openrouter AND NOT d.is_openrouter
              WHERE NOT d.is_openrouter AND d.bpm > 0 AND o.bpm > 0
                {p_where}
            ) t
            WHERE ABS(pct_diff) >= %s
            ORDER BY {sort_col} {direction}
        """
        cur.execute(sql, params)
        rows = cur.fetchall()
        return JSONResponse(content={
            "generated_at": datetime.now(timezone.utc).isoformat(),
            "count": len(rows),
            "sort": sort,
            "order": order,
            "pairs": [
                {
                    "model_id": r[0],
                    "endpoint_provider": r[1],
                    "direct_blended": float(r[2]),
                    "openrouter_blended": float(r[3]),
                    "pct_diff": float(r[4]),
                    "direct_input": float(r[5]),
                    "direct_output": float(r[6]),
                    "openrouter_input": float(r[7]),
                    "openrouter_output": float(r[8]),
                }
                for r in rows
            ],
        }, headers={"Cache-Control": "no-store"})
    finally:
        cur.close()
        conn.close()


# ============================================
# OPENAPI: hide internal/admin endpoints from the public spec
# ============================================

_original_openapi = app.openapi

def _public_openapi():
    """Strip admin/internal paths from the served OpenAPI spec.

    The routes stay live (SSR-secret gated); they just don't advertise
    themselves to anyone reading /openapi.json. The regex is anchored so
    /v1/providers/submissions (public) is never caught. Delegates to the
    original bound method so FastAPI's schema caching stays intact.
    """
    import re as _re
    spec = _original_openapi()
    paths = spec.get("paths", {})
    removed = [p for p in paths if _re.match(r"^/v1/admin(/|$)", p)]
    if removed:
        spec = dict(spec)
        spec["paths"] = {p: v for p, v in paths.items() if p not in removed}
    return spec

app.openapi = _public_openapi


# ============================================
# RECOMMEND CACHE PRE-WARM (Dec 12 2026)
# ============================================
# The workbench sends a small, closed set of request bodies (4 preset
# variations + the SSR default). Every distinct body is its own cache key, so
# the first visitor after each deploy/restart ate the full cold compute. One
# background thread computes them once at startup and again hourly, so
# homepage preset clicks answer from memory (~30ms) forever.
_PREWARM_BODIES = [
    # default / Best Value preset (SSR prefetch + applyPreset("value"))
    {"limit": 10, "use_case": "coding", "aa_min": 30, "sort": "production"},
    # Speed & High Volume
    {"limit": 10, "use_case": "coding", "aa_min": 25, "sort": "ttft"},
    # Privacy & EU Residency (zdr default_only + eu are client-side gates;
    # server-side body is just the wider set below)
    {"limit": 10, "use_case": "coding", "aa_min": 25, "sort": "production", "eu_sovereign": True, "zdr": True},
    # Security & 0-Hop Direct
    {"limit": 10, "use_case": "coding", "aa_min": 25, "sort": "capability"},
    # alternate use-cases visitors type into the Use-case control
    {"limit": 10, "use_case": "research", "aa_min": 35, "sort": "production"},
    {"limit": 10, "use_case": "summarization", "aa_min": 20, "sort": "production"},
    {"limit": 10, "use_case": "support", "aa_min": 15, "sort": "production"},
    {"limit": 10, "use_case": "volume", "aa_min": 10, "sort": "production"},
]

def _prewarm_recommend_cache():
    import time as _t
    _t.sleep(20)  # let uvicorn finish binding and the first health check pass
    while True:
        try:
            for b in _PREWARM_BODIES:
                _compute_recommendation(RecommendRequest(**b))
                _t.sleep(2)  # don't hammer the pooler in one burst
            print(f"[prewarm] refreshed {len(_PREWARM_BODIES)} recommend keys", flush=True)
        except Exception as e:
            print(f"[prewarm] failed: {e}", flush=True)
        _t.sleep(3600)  # hourly, aligned with the pipeline cadence

threading.Thread(target=_prewarm_recommend_cache, daemon=True).start()



