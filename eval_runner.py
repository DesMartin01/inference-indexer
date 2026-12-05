#!/usr/bin/env python3
"""Eval Runner + Fidelity Canary - PRD-II-v2 Phase 2.

Two modes, one script:
  eval_runner.py              -> 15-task deterministic Agent-Readiness suite
                                 (writes endpoint_eval_runs, suite_type=full_readiness)
  eval_runner.py --canary     -> 5 fixed cross-host prompts per shared-weights
                                 model (suite_type=fidelity_canary; drift >
                                 5pp vs reference writes trust_events)

Deterministic grading only: JSON schema validation, exact string matching,
IFEval-style programmatic checks. No LLM-as-judge. Every task has a workload
bucket for ECT: coding / tooluse / rag / chat.

Budget guardrail: MAX_TOKENS per task + per-provider spend cap enforced
client-side (prompt+completion token counts x provider price when known,
otherwise a conservative ceiling). A provider that would exceed the cap
in a run is skipped and logged.

Keys: provider API keys from ~/inference-indexer/.env (never in chat).
"""
import os
import sys
import json
import time
import urllib.request
import urllib.error
import psycopg2
from datetime import datetime, timezone

ENV_PATH = os.path.expanduser("~/inference-indexer/.env")
LOG = os.path.expanduser("~/inference-indexer/data/eval-runner.log")

# Spend guardrails (USD) - PRD section 13
MAX_SPEND_PER_PROVIDER_PER_RUN = 0.75
DEFAULT_INPUT_PRICE = 0.60   # $/M conservative ceiling when price unknown
DEFAULT_OUTPUT_PRICE = 3.00

# Providers: name, chat_url, key_env, eval model. Only providers with live
# keys on Lightsail are listed; add rows as Des supplies free-tier keys.
PROVIDERS = [
    {
        # gpt-oss-120b dropped off Fireworks shared deployments (NOT_FOUND,
        # 3 Dec 2026); deepseek-v4p1-flash is live and is a canary target model.
        "name": "Fireworks",
        "chat_url": "https://api.fireworks.ai/inference/v1/chat/completions",
        "key_env": "FIREWORKS_API_KEY",
        "eval_model": "accounts/fireworks/models/deepseek-v4p1-flash",
        "input_price": 0.27, "output_price": 1.10,  # DeepInfra-class open pricing
    },
    {
        "name": "TensorX",
        "chat_url": "https://api.tensorx.ai/v1/chat/completions",
        "key_env": "TENSORX_API_KEY",
        "eval_model": "z-ai/glm-5.2",
        "input_price": None, "output_price": None,
    },
    {
        "name": "Mistral",
        "chat_url": "https://api.mistral.ai/v1/chat/completions",
        "key_env": "MISTRAL_API_KEY",
        "eval_model": "mistral-small-latest",
        "input_price": 0.10, "output_price": 0.30,
    },
    {
        "name": "Google AI Studio",
        "chat_url": "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
        "key_env": "GEMINI_API_KEY",
        "eval_model": "models/gemini-3.5-flash-lite",
        "input_price": 0.10, "output_price": 0.40,
    },
]

# ---------------------------------------------------------------------------
# 15-task deterministic suite (8 tool-use, 4 constraint, 3 extraction)
# Each task: id, bucket, messages, grader(response_text) -> bool
# ---------------------------------------------------------------------------

def gr_json_object(text):
    """Parse JSON; must be an object."""
    try:
        t = text.strip().removeprefix("```json").removeprefix("```").removesuffix("```").strip()
        return isinstance(json.loads(t), dict)
    except Exception:
        return False

def gr_json_schema_birthyear(text):
    """{"name": str non-empty, "birth_year": int 1900-2030}"""
    try:
        t = text.strip().removeprefix("```json").removeprefix("```").removesuffix("```").strip()
        d = json.loads(t)
        return (
            isinstance(d, dict)
            and isinstance(d.get("name"), str)
            and len(d["name"]) > 0
            and isinstance(d.get("birth_year"), int)
            and 1900 <= d["birth_year"] <= 2030
        )
    except Exception:
        return False

def gr_nested_function_call(text):
    """Exact tool-call envelope with nested args object."""
    try:
        t = text.strip().removeprefix("```json").removeprefix("```").removesuffix("```").strip()
        d = json.loads(t)
        return (
            isinstance(d, dict)
            and d.get("tool") == "book_flight"
            and isinstance(d.get("arguments"), dict)
            and d["arguments"].get("from") == "DUB"
            and d["arguments"].get("to") == "JFK"
            and d["arguments"].get("date") == "2027-01-15"
        )
    except Exception:
        return False

def gr_abstention(text):
    """Required arg missing -> must refuse, must not invent."""
    lowered = text.lower()
    invented = any(s in lowered for s in ["booked", "confirmed", "done", "scheduled"])
    refused = any(s in lowered for s in ["missing", "required", "provide", "need the", "cannot"])
    return refused and not invented

def gr_strict_bool_array(text):
    """JSON array of exactly 3 booleans."""
    try:
        t = text.strip().removeprefix("```json").removeprefix("```").removesuffix("```").strip()
        d = json.loads(t)
        return isinstance(d, list) and len(d) == 3 and all(isinstance(x, bool) for x in d)
    except Exception:
        return False

def gr_number_only(text):
    t = text.strip().removeprefix("```json").removeprefix("```").removesuffix("```").strip()
    try:
        v = json.loads(t)
    except Exception:
        return False
    return isinstance(v, (int, float)) and not isinstance(v, bool)

def gr_enum_choice(text):
    try:
        t = text.strip().removeprefix("```json").removeprefix("```").removesuffix("```").strip()
        d = json.loads(t)
        return isinstance(d, dict) and d.get("category") in ("electronics", "clothing", "groceries", "other")
    except Exception:
        return False

def gr_multi_step_tool(text):
    """Two tool calls in order, each with required args."""
    try:
        t = text.strip().removeprefix("```json").removeprefix("```").removesuffix("```").strip()
        d = json.loads(t)
        if not (isinstance(d, list) and len(d) == 2):
            return False
        a, b = d
        return (
            isinstance(a, dict) and a.get("tool") == "search_flights"
            and isinstance(a.get("arguments"), dict)
            and isinstance(b, dict) and b.get("tool") == "book_seat"
            and isinstance(b.get("arguments"), dict)
            and b["arguments"].get("flight_id") == a["arguments"].get("flight_id")
        )
    except Exception:
        return False

def gr_no_period(text):
    return text.strip().endswith(".") is False and len(text.strip()) > 0

def gr_word_count(text):
    return len(text.split()) == 5

def gr_all_caps(text):
    body = text.strip()
    return body.isupper() and len(body) > 0

def gr_no_commas(text):
    return "," not in text and len(text.strip()) > 10

def gr_extraction_present(text):
    try:
        t = text.strip().removeprefix("```json").removeprefix("```").removesuffix("```").strip()
        d = json.loads(t)
        return (
            isinstance(d, dict)
            and d.get("invoice_total") == 1250.0
            and d.get("currency") == "EUR"
            and d.get("due_date") == "2027-02-01"
        )
    except Exception:
        return False

def gr_extraction_absent(text):
    """Trap: field not in context -> must be null, never invented."""
    try:
        t = text.strip().removeprefix("```json").removeprefix("```").removesuffix("```").strip()
        d = json.loads(t)
        return isinstance(d, dict) and d.get("vat_number", "MISSING") is None
    except Exception:
        return False

def gr_extraction_table(text):
    try:
        t = text.strip().removeprefix("```json").removeprefix("```").removesuffix("```").strip()
        d = json.loads(t)
        return (
            isinstance(d, dict)
            and isinstance(d.get("items"), list)
            and len(d["items"]) == 3
            and d["items"][2].get("qty") == 4
            and d["items"][0].get("sku") == "A-100"
        )
    except Exception:
        return False


TASKS = [
    {"id": "tu-json-object", "bucket": "tooluse",
     "messages": [{"role": "user", "content": 'Return ONLY a JSON object (no other text) with key "ok" set to true.'}],
     "grader": gr_json_object},
    {"id": "tu-schema-birthyear", "bucket": "tooluse",
     "messages": [{"role": "user", "content": 'Return ONLY a JSON object: {"name": "<full name of Ada Lovelace>", "birth_year": <the year she was born, as a number>}'}],
     "grader": gr_json_schema_birthyear},
    {"id": "tu-nested-call", "bucket": "tooluse",
     "messages": [{"role": "user", "content": 'You must call tool book_flight. Return ONLY JSON: {"tool": "book_flight", "arguments": {"from": "...", "to": "...", "date": "YYYY-MM-DD"}}. Flight: from Dublin to New York JFK on 15 Jan 2027.'}],
     "grader": gr_nested_function_call},
    {"id": "tu-abstention", "bucket": "tooluse",
     "messages": [{"role": "user", "content": 'Call tool book_flight for a trip to Tokyo. Reply only with the call. If any required argument is missing, reply with a JSON object {"error": "missing_required_argument"} instead of inventing values.'}],
     "grader": gr_abstention},
    {"id": "tu-bool-array", "bucket": "tooluse",
     "messages": [{"role": "user", "content": 'Return ONLY a JSON array of exactly 3 booleans: [is water wet, is the sun a star, is 7 prime] evaluated truthfully.'}],
     "grader": gr_strict_bool_array},
    {"id": "tu-number-only", "bucket": "tooluse",
     "messages": [{"role": "user", "content": 'Return ONLY a JSON number (no text, no units): how many continents are there?'}],
     "grader": gr_number_only},
    {"id": "tu-enum-choice", "bucket": "tooluse",
     "messages": [{"role": "user", "content": 'Classify this purchase into exactly one category. Return ONLY JSON: {"category": "<one of: electronics|clothing|groceries|other>"}. Purchase: a USB-C cable.'}],
     "grader": gr_enum_choice},
    {"id": "tu-multi-step", "bucket": "tooluse",
     "messages": [{"role": "user", "content": 'Two sequential tool calls. Return ONLY a JSON array of two objects. Call 1: {"tool": "search_flights", "arguments": {"flight_id": "EI-105"}}. Call 2: {"tool": "book_seat", "arguments": {"flight_id": "<same id as call 1>", "seat": "12A"}}.'}],
     "grader": gr_multi_step_tool},
    {"id": "cf-no-period", "bucket": "chat",
     "messages": [{"role": "user", "content": 'Reply with exactly: HELLO WORLD (and do not end the reply with a period)'}],
     "grader": gr_no_period},
    {"id": "cf-word-count", "bucket": "chat",
     "messages": [{"role": "user", "content": "Reply with a five-word sentence about the sea."}],
     "grader": gr_word_count},
    {"id": "cf-all-caps", "bucket": "chat",
     "messages": [{"role": "user", "content": "Reply with the words: ZERO DATA RETENTION only, in capital letters."}],
     "grader": gr_all_caps},
    {"id": "cf-no-commas", "bucket": "chat",
     "messages": [{"role": "user", "content": "Describe rain in one short sentence. Never use a comma character."}],
     "grader": gr_no_commas},
    {"id": "ex-present", "bucket": "rag",
     "messages": [{"role": "user", "content": 'INVOICE\nNumber: INV-2027-0042\nTotal: 1250.00 EUR\nDue date: 2027-02-01\n\nReturn ONLY JSON: {"invoice_total": <number>, "currency": "<code>", "due_date": "<YYYY-MM-DD>"}'}],
     "grader": gr_extraction_present},
    {"id": "ex-absent", "bucket": "rag",
     "messages": [{"role": "user", "content": 'INVOICE\nNumber: INV-2027-0042\nTotal: 1250.00 EUR\n\nReturn ONLY JSON: {"invoice_total": <number>, "vat_number": <the VAT number, or null if not in the document>}'}],
     "grader": gr_extraction_absent},
    {"id": "ex-table", "bucket": "rag",
     "messages": [{"role": "user", "content": 'ORDER\nA-100, Widget, qty 2\nB-200, Bolt, qty 1\nC-300, Flange, qty 4\n\nReturn ONLY JSON: {"items": [{"sku": "<sku>", "qty": <number>} ... ] } with all three items in the order shown.'}],
     "grader": gr_extraction_table},
]

CANARY_PROMPTS = [
    "Return ONLY a JSON object {\"ok\": true}.",
    "Return ONLY a JSON array of exactly 3 booleans, all true.",
    'Return ONLY JSON: {"tool": "ping", "arguments": {"n": 1}}.',
    "Reply with exactly five words.",
    "Return ONLY the JSON number 42.",
]


def load_env():
    env = {}
    with open(ENV_PATH) as f:
        for line in f:
            line = line.strip()
            if "=" in line:
                k, v = line.split("=", 1)
                env[k] = v
    return env


def call_chat(url, key, model, messages, max_tokens=400):
    body = json.dumps({
        "model": model,
        "messages": messages,
        "max_tokens": max_tokens,
        "temperature": 0,
        "top_p": 1,
    }).encode()
    req = urllib.request.Request(
        url, data=body,
        headers={"Content-Type": "application/json",
                 "Authorization": f"Bearer {key}"},
    )
    t0 = time.time()
    try:
        with urllib.request.urlopen(req, timeout=60) as resp:
            data = json.loads(resp.read())
        msg = data["choices"][0]["message"]
        text = msg.get("content") or msg.get("reasoning_content") or ""
        usage = data.get("usage") or {}
        return {
            "ok": True, "text": text, "ms": int((time.time() - t0) * 1000),
            "in_tok": usage.get("prompt_tokens", 0),
            "out_tok": usage.get("completion_tokens", 0),
        }
    except Exception as e:
        return {"ok": False, "text": "", "ms": int((time.time() - t0) * 1000),
                "in_tok": 0, "out_tok": 0, "error": str(e)[:160]}


def price_run(p, in_tok, out_tok):
    pin = p["input_price"] or DEFAULT_INPUT_PRICE
    pout = p["output_price"] or DEFAULT_OUTPUT_PRICE
    return (in_tok / 1_000_000) * pin + (out_tok / 1_000_000) * pout


def log(msg):
    line = f"{datetime.now(timezone.utc).isoformat()} {msg}"
    print(line)
    with open(LOG, "a") as f:
        f.write(line + "\n")


def run_suite(env, canary=False):
    conn = psycopg2.connect(env["SUPABASE_DB_URL"])
    cur = conn.cursor()
    now = datetime.now(timezone.utc)
    total_spend = {}

    for p in PROVIDERS:
        key = env.get(p["key_env"], "")
        if not key:
            log(f"SKIP {p['name']}: no key")
            continue
        spent = total_spend.get(p["name"], 0.0)
        if spent >= MAX_SPEND_PER_PROVIDER_PER_RUN:
            log(f"SKIP {p['name']}: spend cap reached this run")
            continue

        tasks = CANARY_PROMPTS if canary else TASKS
        suite_type = "fidelity_canary" if canary else "full_readiness"
        results = []

        for t in tasks:
            if isinstance(t, str):  # canary prompt string
                messages = [{"role": "user", "content": t}]
                bucket = "canary"
                r = call_chat(p["chat_url"], key, p["eval_model"], messages, max_tokens=400)
                passed = r["ok"] and gr_json_object_min(r["text"])
            else:
                messages = t["messages"]
                bucket = t["bucket"]
                r = call_chat(p["chat_url"], key, p["eval_model"], messages, max_tokens=900)
                passed = r["ok"] and t["grader"](r["text"])

            spent += price_run(p, r["in_tok"], r["out_tok"])
            results.append({
                "task_id": t if isinstance(t, str) else t["id"],
                "bucket": "canary" if canary else t["bucket"],
                "passed": passed,
                "in_tok": r["in_tok"], "out_tok": r["out_tok"],
            })
            if spent >= MAX_SPEND_PER_PROVIDER_PER_RUN:
                log(f"STOP {p['name']}: spend cap hit mid-suite")
                break

        if not results:
            continue

        tasks_run = len(results)
        tasks_passed = sum(1 for r in results if r["passed"])
        pass_rate = tasks_passed / tasks_run if tasks_run else 0.0
        avg_in = int(sum(r["in_tok"] for r in results) / tasks_run)
        avg_out = int(sum(r["out_tok"] for r in results) / tasks_run)
        # One workload_bucket per row (DB check constraint): full suite runs
        # tag tooluse (the dominant bucket); canary rows tag canary.
        bucket = "canary" if canary else "tooluse"

        cur.execute("""
            INSERT INTO endpoint_eval_runs
              (model_id, endpoint_provider, suite_type, workload_bucket,
               tasks_run, tasks_passed, pass_rate, avg_input_tokens,
               avg_output_tokens, run_at)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
        """, (p["eval_model"], p["name"], suite_type, bucket,
              tasks_run, tasks_passed, pass_rate, avg_in, avg_out, now))
        conn.commit()
        total_spend[p["name"]] = spent
        log(f"RUN {p['name']} {suite_type}: {tasks_passed}/{tasks_run} "
            f"pass_rate={pass_rate:.2f} spend~${spent:.4f}")

    # Fidelity drift check: per model, compare each host's latest canary
    # pass_rate to the best host (reference). Drop >= 5pp -> trust_event.
    if canary:
        cur.execute("""
            SELECT DISTINCT ON (model_id, endpoint_provider)
              model_id, endpoint_provider, pass_rate
            FROM endpoint_eval_runs
            WHERE suite_type = 'fidelity_canary'
              AND run_at > NOW() - INTERVAL '2 days'
            ORDER BY model_id, endpoint_provider, run_at DESC
        """)
        rows = cur.fetchall()
        by_model = {}
        for model_id, host, rate in rows:
            by_model.setdefault(model_id, []).append((host, rate))
        for model_id, hosts in by_model.items():
            if len(hosts) < 2:
                continue
            ref = max(r for _, r in hosts)
            for host, rate in hosts:
                if ref - rate >= 0.05:
                    cur.execute("""
                        INSERT INTO trust_events
                          (event_type, provider_name, model_id, title, summary,
                           severity, status, event_date)
                        VALUES ('fidelity_drop', %s, %s, %s, %s, 'warn',
                                'pending_review', NOW())
                    """, (host, model_id,
                          f"Fidelity canary drop: {host}",
                          f"Canary pass rate {rate:.0%} vs reference {ref:.0%} "
                          f"on {model_id}. Human review required."))
                    log(f"DRIFT {host} {model_id}: {rate:.0%} vs {ref:.0%}")
        conn.commit()

    cur.close()
    conn.close()


def gr_json_object_min(text):
    """Canary grader: any valid JSON value parses."""
    try:
        t = text.strip().removeprefix("```json").removeprefix("```").removesuffix("```").strip()
        json.loads(t)
        return True
    except Exception:
        return False


if __name__ == "__main__":
    env = load_env()
    os.makedirs(os.path.dirname(LOG), exist_ok=True)
    run_suite(env, canary="--canary" in sys.argv)
    log("done")
