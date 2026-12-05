#!/usr/bin/env python3
"""Privacy fields migration (2026-09-25).

Per Des sign-off 2026-09-25:
1. Add 5 privacy columns to providers (idempotent).
2. Flip 5 providers to is_zdr=TRUE: DeepInfra, Novita, Fireworks, Baseten, Cloudflare.
   Z.AI stays FALSE (Des: poor privacy reputation, hold until absolute proof).
3. Populate zdr_policy/training_data_usage/infra_regions/log_retention/privacy_sources
   for ~19 researched providers. verified_at = now on touched rows.
All claims are provider-stated, sourced via privacy_sources. Dry-run by default.
"""
import os
import sys
import json
from datetime import datetime, timezone

from dotenv import dotenv_values
import psycopg2

# name -> (is_zdr, zdr_policy, training_data_usage, infra_regions, log_retention, sources, zdr_notes)
DATA = {
    # --- FLIPS (is_zdr FALSE -> TRUE) ---
    "DeepInfra": (True, "default", "never",
        "United States",
        "Request content generally not logged; metadata only; personal info removed 30d after account deletion",
        ["https://deepinfra.com/docs/data", "https://deepinfra.com/privacy"],
        "ZDR default: input/output not stored to disk, memory-only during inference. Exceptions: Google/Anthropic models, image-gen outputs short-term, bulk APIs may store encrypted briefly."),
    "Novita": (True, "default", "never",
        "AWS data centers (regions not stated)",
        "API inputs/outputs transient; technical metadata 6 months",
        ["https://trust.novita.ai/faq", "https://novita.ai/legal/terms-of-service"],
        "ZDR default for all endpoints incl. serverless (Trust Center FAQ)."),
    "Fireworks": (True, "default", "never",
        "not_found",
        "Prompt/generation data not logged or stored (open models); Response API store=True retains 30d, opt-out via store=False",
        ["https://docs.fireworks.ai/guides/security_compliance/data_handling", "https://fireworks.ai/privacy-policy"],
        "ZDR by default for open models; opt-in logging for FireOptimizer. Response API exception store=True."),
    "Baseten": (True, "default", "not_found",
        "not_found",
        "Inputs/outputs/weights not stored by default (sync inference); async inputs stored until processed; outputs never stored",
        ["https://docs.baseten.co/observability/security"],
        "ZDR posture out of the box for synchronous inference (docs)."),
    "Cloudflare": (True, "default", "never",
        "not_found",
        "Customer Content not stored unless paired with R2/KV/DO/Vectorize",
        ["https://developers.cloudflare.com/workers-ai/platform/data-usage/"],
        "No training on Customer Content; not made available to other customers."),

    # --- CONFIRMED AS-IS / ENRICHED (no flag change) ---
    "OpenAI": (False, "opt-in", "never",
        "US, Europe (EEA + Switzerland), UAE",
        "Default: abuse monitoring logs up to 30 days; excluded under approved ZDR",
        ["https://developers.openai.com/api/docs/guides/your-data", "https://openai.com/enterprise-privacy/"],
        "ZDR/Modified Abuse Monitoring approval-gated. API data not used for training since Mar 2023."),
    "Azure": (False, "opt-in", "never",
        "Customer-specified geography; Global/DataZone deployment types may vary",
        "Flagged prompts/completions human-reviewed; no stated duration; none for approved modified abuse monitoring",
        ["https://learn.microsoft.com/en-us/azure/foundry/responsible-ai/openai/data-privacy"],
        "Modified abuse monitoring approval-gated. No training on prompts/completions."),
    "Google": (False, "tier-gated", "never",
        "Vertex: customer-selected region at rest; Gemini API: any Google facility (transient)",
        "Paid: logged for a limited period for abuse detection; free tier: human review",
        ["https://ai.google.dev/gemini-api/terms", "https://docs.cloud.google.com/vertex-ai/docs/generative-ai/data-governance"],
        "PAID tier: no training on prompts/responses. FREE tier: Google uses content to improve products (training applies)."),
    "Together": (False, "opt-in", "never",
        "n/a (AWS-hosted)",
        "Retention per policy, no numeric period stated",
        ["https://www.together.ai/privacy", "https://trust.together.ai/"],
        "ZDR opt-in via Privacy & Security settings (s.2.6 of privacy policy). No training without explicit opt-in."),
    "Venice": (True, "default", "never",
        "United States",
        "Prompts/responses not stored or logged; uploads deleted within 1 hour",
        ["https://venice.ai/legal/privacy-policy", "https://docs.venice.ai/overview/privacy"],
        "Re-verified Sep 2026: zero data retention, contract-enforced. 'anonymized' models expose prompts to upstream provider."),
    "Phala": (True, "default", "not_found",
        "TEE CVMs (Intel TDX, NVIDIA GPU TEE)",
        "No-logs claim",
        ["https://phala.com/solutions/private-ai-inference"],
        "TEE-based confidential inference: hardware isolation, GPU operator cannot see prompts."),
    "TensorX": (True, "default", "not_found",
        "EU-dedicated compute",
        "not_found",
        ["https://tensorx.ai/"],
        "ZDR by design + EU-sovereign infra per marketing homepage; source is marketing page, not legal policy doc."),
    "Anthropic": (False, "unclear", "never",
        "not_found",
        "30-day backend deletion (third-party reported, not confirmed on official page)",
        ["https://privacy.claude.com/en/articles/7996868-is-my-data-used-for-model-training"],
        "Commercial products: inputs/outputs not used for training by default. No general ZDR product confirmed."),
    "Alibaba": (False, "unclear", "never",
        "Singapore, US (Virginia), China (Beijing), China (Hong Kong), Japan (Tokyo), Germany (Frankfurt)",
        "not_found",
        ["https://www.alibabacloud.com/help/en/model-studio/what-is-model-studio", "https://www.alibabacloud.com/help/en/model-studio/privacy-notice"],
        "Never use customer data for model training (stated). No ZDR/no-log commitment found on reviewed pages."),

    # --- NOT FOUND (keep FALSE, mark explicitly) ---
    "AtlasCloud": (False, "not_found", "not_found", "not_found", "not_found",
        ["https://www.atlascloud.ai/privacy"], "Only generic ToS found; no API data-handling claims located (checked Jul 2026 doc version)."),
    "SiliconFlow": (False, "not_found", "not_found", "not_found", "not_found",
        ["https://docs.siliconflow.com/en/legals/privacy-policy"], "Privacy policy covers personal data (PDPA Singapore); no API input/output retention or training claim located."),
    "Parasail": (False, "not_found", "not_found", "not_found", "not_found",
        ["https://www.parasail.io/privacy"], "Privacy policy covers personal data only; no API data-handling claims located."),
    "SambaNova": (False, "not_found", "not_found", "not_found", "not_found",
        ["https://www.sambanova.ai/privacy-policy"], "Privacy policy covers personal data only (last revised May 2023); no API data-handling claims located."),
    "CoreWeave": (False, "not_found", "not_found", "US and Europe data centers (trust page)", "not_found",
        ["https://docs.coreweave.com/policies/terms-of-service/privacy-policy", "https://www.coreweave.com/trust"],
        "Processor-role privacy policy; no inference ZDR/training claim located."),
    "GMICloud": (False, "not_found", "not_found", "not_found", "not_found",
        ["https://www.gmicloud.ai/en/privacy-policy"], "Privacy policy page JS-rendered; content not extractable this pass."),
    "StreamLake": (False, "not_found", "not_found", "not_found", "not_found",
        [], "No public privacy/data-handling documentation found."),
    "Z.AI": (False, "unclear", "not_found", "not_found", "not_found",
        ["https://docs.z.ai/legal-agreement/privacy-policy.md"],
        "DPA s.4(b) claims no content storage, BUT main policy s.7 retains input as long as account exists; training language elsewhere; no mechanism disclosed. Des decision 2026-09-25: hold FALSE/unclear until absolute proof."),
}

ALTERS = [
    "ALTER TABLE providers ADD COLUMN IF NOT EXISTS zdr_policy text",
    "ALTER TABLE providers ADD COLUMN IF NOT EXISTS training_data_usage text",
    "ALTER TABLE providers ADD COLUMN IF NOT EXISTS infra_regions text",
    "ALTER TABLE providers ADD COLUMN IF NOT EXISTS log_retention text",
    "ALTER TABLE providers ADD COLUMN IF NOT EXISTS privacy_sources jsonb",
]


def main():
    apply = "--apply" in sys.argv
    vals = dotenv_values(os.path.expanduser("~/.hermes/.env"))
    conn = psycopg2.connect(vals["SUPABASE_DB_URL"], connect_timeout=10)
    cur = conn.cursor()
    now = datetime.now(timezone.utc)

    print(f"Mode: {'APPLY' if apply else 'DRY-RUN'}")

    for stmt in ALTERS:
        print(f"  {stmt}")
        if apply:
            cur.execute(stmt)

    flipped, updated, missing = [], [], []
    for name, (zdr, policy, training, regions, retention, sources, notes) in DATA.items():
        cur.execute("SELECT is_zdr FROM providers WHERE name = %s", (name,))
        row = cur.fetchone()
        if row is None:
            missing.append(name)
            continue
        old_zdr = row[0]
        if old_zdr != zdr:
            flipped.append((name, old_zdr, zdr))
        updated.append(name)
        if apply:
            cur.execute(
                """UPDATE providers SET is_zdr=%s, zdr_policy=%s, training_data_usage=%s,
                       infra_regions=%s, log_retention=%s, privacy_sources=%s,
                       zdr_notes=%s, verified_at=%s WHERE name=%s""",
                (zdr, policy, training, regions, retention,
                 json.dumps(sources), notes, now, name),
            )

    print(f"\nTouched: {len(updated)} providers; missing from table: {missing or 'none'}")
    print("Flag changes:")
    for name, old, new in flipped:
        print(f"  {name}: {old} -> {new}")

    if apply:
        conn.commit()
        # Post-apply verification
        cur.execute("""SELECT count(*) FROM providers WHERE is_zdr=TRUE""")
        print(f"\nPost-apply: is_zdr=TRUE count: {cur.fetchone()[0]}")
        cur.execute("""SELECT name FROM providers WHERE is_zdr=TRUE ORDER BY name""")
        print("ZDR providers:", [r[0] for r in cur.fetchall()])
        cur.execute("""SELECT count(*) FROM providers WHERE zdr_policy IS NOT NULL""")
        print(f"zdr_policy populated: {cur.fetchone()[0]}")
        conn.close()
    else:
        print("\nDry-run only. Re-run with --apply to write.")


if __name__ == "__main__":
    main()
