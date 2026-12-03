#!/usr/bin/env python3
"""DPA Diff Watcher - PRD-II-v2 Phase 1.

Fetches every provider_compliance.source_urls page, hashes content,
and on hash change writes a trust_events row (pending_review) + logs.
State: /home/ubuntu/inference-indexer/data/dpa_hash_state.json

Zero LLM in the diff path. Extraction/summarisation is a later nicety;
the trigger is purely SHA-256 of the raw page bytes.
"""
import os
import sys
import json
import hashlib
import urllib.request
import psycopg2
from datetime import datetime, timezone

STATE_PATH = os.path.expanduser("~/inference-indexer/data/dpa_hash_state.json")
LOG_PATH = os.path.expanduser("~/inference-indexer/data/dpa_watcher.log")
UA = "Mozilla/5.0 (compatible; InferenceIndexer-DPA-Watcher/1.0)"
TIMEOUT = 30


def load_env():
    env = {}
    with open(os.path.expanduser("~/inference-indexer/.env")) as f:
        for line in f:
            line = line.strip()
            if "=" in line:
                k, v = line.split("=", 1)
                env[k] = v
    return env


def fetch(url):
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    try:
        with urllib.request.urlopen(req, timeout=TIMEOUT) as resp:
            return resp.read()
    except Exception as e:
        return b"__ERROR__:" + str(e).encode()


def run():
    env = load_env()
    conn = psycopg2.connect(env["SUPABASE_DB_URL"])
    cur = conn.cursor()
    cur.execute("SELECT provider_name, source_urls FROM provider_compliance")
    providers = cur.fetchall()

    state = {}
    if os.path.exists(STATE_PATH):
        with open(STATE_PATH) as f:
            state = json.load(f)

    new_state = {}
    events = []
    for provider_name, urls_json in providers:
        urls = urls_json if isinstance(urls_json, list) else json.loads(urls_json or "[]")
        for url in urls:
            key = f"{provider_name}|{url}"
            body = fetch(url)
            h = hashlib.sha256(body).hexdigest()

            prev = state.get(key)
            new_state[key] = {"hash": h, "checked": datetime.now(timezone.utc).isoformat()}
            if prev is None:
                continue  # first sighting: baseline, no event
            if prev["hash"] == h:
                continue  # unchanged

            # CHANGE DETECTED
            events.append({
                "event_type": "dpa_diff",
                "provider_name": provider_name,
                "title": f"DPA/page content changed: {provider_name}",
                "summary": f"Hash of {url} changed since last check. Human review required before anything is published.",
                "severity": "warn",
                "source_url": url,
                "raw_diff": "hash change only; diff extraction pending (no LLM in this path)",
            })

    # Write new state atomically
    os.makedirs(os.path.dirname(STATE_PATH), exist_ok=True)
    tmp = STATE_PATH + ".tmp"
    with open(tmp, "w") as f:
        json.dump(new_state, f, indent=1)
    os.replace(tmp, STATE_PATH)

    # Insert events
    for ev in events:
        cur.execute("""
            INSERT INTO trust_events (event_type, provider_name, title, summary, severity, source_url, raw_diff, status)
            VALUES (%s, %s, %s, %s, %s, %s, %s, 'pending_review')
        """, (ev["event_type"], ev["provider_name"], ev["title"], ev["summary"],
              ev["severity"], ev["source_url"], ev["raw_diff"]))
        print(f"EVENT: {ev['provider_name']} - {ev['source_url']}")

    conn.commit()

    # Log line
    with open(LOG_PATH, "a") as f:
        f.write(f"{datetime.now(timezone.utc).isoformat()} checked={len(new_state)} events={len(events)}\n")

    cur.close()
    conn.close()
    print(f"checked={len(new_state)} events={len(events)}")
    return 0


if __name__ == "__main__":
    sys.exit(run())
