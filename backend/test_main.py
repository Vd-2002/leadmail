import json
import logging
import os
import re
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

import main

REPO_ROOT = Path(__file__).resolve().parent.parent
FORBIDDEN_BRAND = ("web" + "rix", "websites that " + "convert")
IGNORE_DIRS = {"node_modules", "venv", ".venv", ".next", "__pycache__", ".git"}


def _words_body(n: int, middle: str) -> str:
    base = (
        f"I noticed your Microsoft 365 and mobile application engineering practice is expanding "
        f"across mid-market clients, and {middle}. Growing IT services firms at that stage often hit "
        f"inconsistent lead conversion or long Enterprise deal cycles when positioning and outbound "
        f"follow-ups remain ad hoc across accounts."
    )
    words = base.split()
    pad = "Aligning your sales process and qualification steps helps turn technical capabilities into predictable pipeline."
    while len(words) < n:
        words.extend(pad.split())
    return " ".join(words[:n])


class LeadMailTests(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(main.app)
        self.lead = {
            "id": "lead-m365",
            "name": "Apex AppWorks",
            "address": "Austin, TX",
            "email": "founder@apexappworks.example",
            "website": "https://apexappworks.example",
            "raw": {
                "Company": "Apex AppWorks",
                "Notes": "Microsoft 365 consulting and custom mobile app development firm",
            },
        }
        self.fake_research = {
            "query": '"Apex AppWorks" apexappworks.example',
            "site_url": "https://apexappworks.example",
            "site_source": "spreadsheet",
            "site_status": "ok",
            "has_website": True,
            "snippets": "- Apex AppWorks launches Microsoft 365 governance & mobile apps (https://apexappworks.example)",
            "site_info": "TITLE: Apex AppWorks\nTEXT: Microsoft 365 consulting and custom iOS/Android mobile app development.",
        }

    def test_no_hardcoded_brand_anywhere_in_repo(self):
        hits = []
        for root, dirs, files in os.walk(REPO_ROOT):
            dirs[:] = [d for d in dirs if d not in IGNORE_DIRS]
            for name in files:
                if name == "package-lock.json":
                    continue
                path = Path(root) / name
                if not (name.startswith(".env") or path.suffix.lower() in {".py", ".js", ".jsx", ".mjs", ".md", ".txt", ".json", ".css"}):
                    continue
                text = path.read_text(encoding="utf-8", errors="ignore").lower()
                for token in FORBIDDEN_BRAND:
                    if token in text:
                        hits.append(f"{path.relative_to(REPO_ROOT)} contains '{token}'")
        self.assertEqual(hits, [], f"Forbidden brand strings found: {hits}")

    def test_missing_or_incomplete_sender_profile_returns_400(self):
        with patch.object(main, "research") as mock_res, patch.object(main, "call_llm") as mock_llm:
            r1 = self.client.post("/api/generate", json={"lead": self.lead})
            self.assertEqual(r1.status_code, 400)
            self.assertIn("Sender Profile", r1.json()["detail"])

            r2 = self.client.post(
                "/api/generate",
                json={
                    "lead": self.lead,
                    "sender_profile": {"full_name": "Kinjal Pambhar", "role_title": "", "offer_description": ""},
                },
            )
            self.assertEqual(r2.status_code, 400)
            mock_res.assert_not_called()
            mock_llm.assert_not_called()

    def test_kinjal_profile_sales_gtm_and_exact_signature(self):
        kinjal_profile = {
            "full_name": "Kinjal Pambhar",
            "role_title": "Business Growth Consultant & Strategic Advisor",
            "years_experience": "10",
            "niche": "Sales & Business Development",
            "offer_description": (
                "sales process optimization, pipeline development, conversion improvement; "
                "GTM and marketing positioning, target audience identification, multi-channel outreach; "
                "strategic partnerships and enterprise connections; pricing and monetization strategy"
            ),
            "expertise_tags": [],
            "target_audience": "SaaS founders, services founders, IT services, IT startups, IT/software companies",
            "proof_points": "10 years advising IT/software services founders on GTM and growth",
            "portfolio_links": [],
            "tone": "formal",
            "language": "en",
            "preferred_cta": "a meeting or call to discuss the issues and connect on a solution",
            "signature": (
                "Best regards,\n"
                "Kinjal Pambhar\n"
                "Business Growth Consultant & Strategic Advisor\n"
                "LinkedIn: https://www.linkedin.com/in/kinjalpambhar/"
            ),
            "claims_to_avoid": "",
        }

        prompts = []

        def fake_llm(system, user, max_tokens=2500):
            prompts.append((system, user))
            if system == main.RESEARCH_SYSTEM:
                return json.dumps({
                    "what_company_does": "Provides Microsoft 365 consulting and custom mobile app development.",
                    "audience": "Mid-market enterprises",
                    "likely_pain_points": ["Scaling enterprise pipeline and shortening sales cycles for services"],
                    "personalization_hooks": ["Microsoft 365 consulting and custom iOS/Android mobile app practice"],
                    "confidence": "high",
                })
            if system == main.VALIDATOR_SYSTEM:
                return json.dumps({"valid": True, "issues": []})

            return json.dumps({
                "no_fit": False,
                "no_fit_reason": "",
                "selected_angle": "Sales process optimization and GTM positioning for IT services",
                "detected_business_type": "IT & Software Services Firm",
                "detected_needs": ["Predictable enterprise pipeline"],
                "recommended_services": ["Pipeline development", "GTM positioning"],
                "confidence": "high",
                "subject": "Strengthening enterprise pipeline for Apex AppWorks",
                "preview_text": "Pipeline development & GTM alignment for IT services growth",
                "greeting": "Dear Founder,",
                "body": _words_body(
                    84,
                    "wanted to share how targeted pipeline development and GTM positioning can help sharpen conversion for software services teams",
                ) + "\n\nBest regards,\nIgnored Model Signoff",
                "cta": "Would you be open to a brief call to discuss your current pipeline goals?",
                "observation": "Microsoft 365 and custom mobile app engineering practice",
                "evidence": "Verified website summary",
            })

        with patch.object(main, "research", return_value=self.fake_research), patch.object(main, "call_llm", side_effect=fake_llm):
            res = self.client.post(
                "/api/generate",
                json={"lead": self.lead, "sender_profile": kinjal_profile},
            )

        self.assertEqual(res.status_code, 200, res.text)
        data = res.json()

        writer_sys = next(sys for sys, _ in prompts if "Actual offer ONLY" in sys)
        self.assertIn("Kinjal Pambhar", writer_sys)
        self.assertIn("pipeline development", writer_sys)
        self.assertNotIn("web" + "rix", writer_sys.lower())

        self.assertFalse(data["no_fit"])
        self.assertFalse(data["needs_review"])
        self.assertEqual(data["signature"], kinjal_profile["signature"])
        self.assertNotIn("Ignored Model Signoff", data["body"])
        self.assertNotIn("web development", data["body"].lower())
        self.assertNotIn("digital marketing", data["body"].lower())
        self.assertNotIn("web" + "rix", (data["body"] + data["signature"] + data["subject"]).lower())
        self.assertNotIn("*", data["body"])
        self.assertNotIn("_", data["body"])
        self.assertNotIn("#", data["body"])
        self.assertNotIn("`", data["body"])
        self.assertIn("pipeline", data["body"].lower())

    def test_markdown_and_duplicate_cleanup_plus_validator_retry(self):
        profile = {
            "full_name": "Kinjal Pambhar",
            "role_title": "Business Growth Consultant",
            "offer_description": "Sales process optimization and pipeline development for IT/software firms.",
            "tone": "formal",
            "language": "en",
            "signature": "Kinjal Pambhar\nBusiness Growth Consultant",
        }

        writer_calls = {"n": 0}

        def fake_llm(system, user, max_tokens=2500):
            if system == main.RESEARCH_SYSTEM:
                return json.dumps({
                    "what_company_does": "Software services firm.",
                    "audience": "Enterprises",
                    "likely_pain_points": ["Pipeline consistency"],
                    "personalization_hooks": ["Microsoft 365 practice"],
                    "confidence": "high",
                })
            if system == main.VALIDATOR_SYSTEM:
                return json.dumps({"valid": True, "issues": []})

            writer_calls["n"] += 1
            if writer_calls["n"] == 1:
                # Contains markdown asterisks + backticks -> validator triggers retry
                return json.dumps({
                    "no_fit": False,
                    "subject": "**Quick note**",
                    "greeting": "Hello,",
                    "body": _words_body(75, "**pipeline optimization** and `GTM` positioning"),
                    "cta": "Open to a call?",
                })
            # Second attempt clean (with an accidental duplicate sentence to test dedupe)
            body = _words_body(76, "pipeline optimization and GTM alignment")
            first_sentence = body.split(".")[0] + "."
            return json.dumps({
                "no_fit": False,
                "subject": "Enterprise pipeline alignment",
                "greeting": "Hello,",
                "body": f"{body} {first_sentence}",
                "cta": "Would a brief call work this week?",
            })

        with patch.object(main, "research", return_value=self.fake_research), patch.object(main, "call_llm", side_effect=fake_llm):
            res = self.client.post("/api/generate", json={"lead": self.lead, "sender_profile": profile})

        self.assertEqual(res.status_code, 200, res.text)
        data = res.json()
        self.assertEqual(writer_calls["n"], 2)
        self.assertEqual(data["subject"], "Enterprise pipeline alignment")
        for ch in ("*", "_", "#", "`"):
            self.assertNotIn(ch, data["body"])
            self.assertNotIn(ch, data["subject"])
        # Duplicate sentence removed
        self.assertEqual(data["body"].count("I noticed your Microsoft 365"), 1)

    def test_distinct_profiles_produce_distinct_emails(self):
        dev_profile = {
            "full_name": "Sam Patel",
            "role_title": "Backend Performance Engineer",
            "offer_description": "API latency reduction and database query tuning for SaaS web apps.",
            "tone": "direct",
            "language": "en",
            "signature": "Sam Patel\nBackend Performance Engineer",
        }
        design_profile = {
            "full_name": "Maya Lin",
            "role_title": "Freelance Product Designer",
            "offer_description": "Onboarding UX audits and Figma design systems for B2B software.",
            "tone": "friendly",
            "language": "en",
            "signature": "Maya Lin\nProduct Designer",
        }

        outputs = []
        for idx, prof in enumerate([dev_profile, design_profile]):
            def fake_llm(system, user, max_tokens=2500, _idx=idx):
                if system == main.RESEARCH_SYSTEM:
                    return json.dumps({
                        "what_company_does": "Custom app engineering firm.",
                        "audience": "Mid-market teams",
                        "likely_pain_points": ["App performance bottlenecks", "Complex user onboarding"],
                        "personalization_hooks": ["Microsoft 365 & mobile apps"],
                        "confidence": "high",
                    })
                if system == main.VALIDATOR_SYSTEM:
                    return json.dumps({"valid": True, "issues": []})
                if _idx == 0:
                    return json.dumps({
                        "no_fit": False,
                        "subject": "Reducing mobile API latency",
                        "greeting": "Hi there,",
                        "body": _words_body(72, "cutting backend SQL and mobile API response times"),
                        "cta": "Open to a quick architecture note?",
                    })
                return json.dumps({
                    "no_fit": False,
                    "subject": "Simplifying your mobile onboarding UX",
                    "greeting": "Hi Alex,",
                    "body": _words_body(72, "streamlining first-run UX flows with clean Figma prototypes"),
                    "cta": "Want a 2-minute UI teardown?",
                })

            with patch.object(main, "research", return_value=self.fake_research), patch.object(main, "call_llm", side_effect=fake_llm):
                res = self.client.post("/api/generate", json={"lead": self.lead, "sender_profile": prof})
            self.assertEqual(res.status_code, 200)
            outputs.append(res.json())

        self.assertNotEqual(outputs[0]["subject"], outputs[1]["subject"])
        self.assertNotEqual(outputs[0]["body"], outputs[1]["body"])
        self.assertNotEqual(outputs[0]["signature"], outputs[1]["signature"])

    def test_stale_persona_cache_ignored_when_hash_differs(self):
        profile = {
            "full_name": "Kinjal Pambhar",
            "role_title": "Business Growth Consultant",
            "offer_description": "GTM positioning and pipeline development for B2B IT services.",
            "tone": "formal",
            "language": "en",
        }
        stale_persona = {
            "niche_category": "Old Stale Niche",
            "one_line_positioning": "Stale Positioning From Old Profile",
            "offer_summary": "Stale offer",
            "value_props": [],
            "pain_points_solved": [],
            "proof_points": [],
            "vocabulary": [],
            "typical_cta": "",
            "tone_rules": "",
            "do_not_claim": [],
        }

        sp = main.SenderProfile.model_validate(profile)
        req = main.GenerateReq(
            lead=self.lead,
            sender_profile=profile,
            persona=stale_persona,
            profile_hash="outdated-stale-hash",
        )
        _, resolved_persona, computed_hash = main._resolve_profile_and_persona(req)
        self.assertEqual(computed_hash, main._compute_profile_hash(sp))
        self.assertNotIn("Stale", resolved_persona.niche_category)
        self.assertEqual(resolved_persona.offer_summary, profile["offer_description"])

    def test_debug_prompts_flag_redacts_secrets_and_lead_email(self):
        with patch.dict(os.environ, {"DEBUG_PROMPTS": "true", "GEMINI_API_KEY": "AIzaSecretTestKey123456"}):
            with self.assertLogs("leadmail", level=logging.INFO) as cm:
                main._debug_log_prompt(
                    "writer",
                    "System prompt with AIzaSecretTestKey123456",
                    "User prompt to founder@apexappworks.example",
                    lead_email="founder@apexappworks.example",
                )
            joined = "\n".join(cm.output)
            self.assertIn("[REDACTED_API_KEY]", joined)
            self.assertIn("[REDACTED_EMAIL]", joined)
            self.assertNotIn("AIzaSecretTestKey123456", joined)
            self.assertNotIn("founder@apexappworks.example", joined)


if __name__ == "__main__":
    unittest.main()
