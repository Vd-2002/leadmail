import json
import logging
import os
import unittest
from pathlib import Path
from unittest.mock import MagicMock, patch

from fastapi.testclient import TestClient

import main

REPO_ROOT = Path(__file__).resolve().parent.parent
FORBIDDEN_TOKENS = (
    "web" + "rix",
    "websites that " + "convert",
    "vr" + "aj",
    "dar" + "ji",
)
IGNORE_DIRS = {"node_modules", "venv", ".venv", ".next", "__pycache__", ".git"}


def _words_body(n: int, middle: str) -> str:
    base = (
        f"I noticed your software engineering and services teams continue to scale enterprise delivery, "
        f"and {middle}. Growing B2B technology firms at this stage often hit uneven outbound pipeline "
        f"velocity when go-to-market positioning and sales process execution remain ad hoc."
    )
    words = base.split()
    pad = "Aligning qualification steps and multi-channel outreach helps create predictable pipeline."
    while len(words) < n:
        words.extend(pad.split())
    return " ".join(words[:n])


class LeadMailTests(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(main.app)
        self.soft_lead = {
            "id": "lead-soft",
            "name": "Apex AppWorks",
            "address": "Austin, TX",
            "email": "founder@apexappworks.example",
            "website": "https://apexappworks.example",
            "raw": {
                "Company": "Apex AppWorks",
                "Notes": "Microsoft 365 consulting and custom mobile app development firm",
            },
        }
        self.hospital_lead = {
            "id": "lead-hosp",
            "name": "St Vincent's Hospital Sydney",
            "address": "Sydney, NSW",
            "email": "info@svhs.org.au",
            "website": "https://svhs.org.au",
            "raw": {"Company": "St Vincent's Hospital Sydney"},
        }
        self.soft_research = {
            "query": '"Apex AppWorks" apexappworks.example Austin, TX',
            "site_url": "https://apexappworks.example",
            "site_source": "spreadsheet",
            "site_status": "ok",
            "has_website": True,
            "snippets": "- Apex AppWorks launches Microsoft 365 practice (https://apexappworks.example)",
            "snippets_filtered_out": False,
            "site_info": "TITLE: Apex AppWorks\nTEXT: Microsoft 365 consulting and mobile app firm.",
        }
        self.kinjal_profile = {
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
            "proof_points": "Experience advising SaaS and IT services founders",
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

    def test_no_forbidden_brand_or_name_in_repo(self):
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
                for tok in FORBIDDEN_TOKENS:
                    if tok in text:
                        hits.append(f"{path.relative_to(REPO_ROOT)}:{tok}")
        self.assertEqual(hits, [], f"Forbidden tokens present: {hits}")

    def test_version_endpoint(self):
        r = self.client.get("/api/version")
        self.assertEqual(r.status_code, 200)
        v = r.json()
        self.assertEqual(v["service"], "backend")
        self.assertIn("git_sha", v)
        self.assertEqual(v["cache_version"], main.CACHE_VERSION)

    def test_missing_or_incomplete_sender_profile_returns_400(self):
        with patch.object(main, "research") as mock_res, patch.object(main, "call_llm") as mock_llm:
            r1 = self.client.post("/api/generate", json={"lead": self.soft_lead})
            self.assertEqual(r1.status_code, 400)
            self.assertIn("Sender Profile", r1.json()["detail"])

            r2 = self.client.post(
                "/api/generate",
                json={
                    "lead": self.soft_lead,
                    "sender_profile": {"full_name": "Kinjal Pambhar", "role_title": "", "offer_description": ""},
                },
            )
            self.assertEqual(r2.status_code, 400)
            mock_res.assert_not_called()
            mock_llm.assert_not_called()

    def test_hospital_lead_no_fit_for_kinjal(self):
        hosp_research = {
            "query": '"St Vincent\'s Hospital Sydney" svhs.org.au Sydney, NSW',
            "site_url": "https://svhs.org.au",
            "site_source": "spreadsheet",
            "site_status": "ok",
            "has_website": True,
            "snippets": "",
            "snippets_filtered_out": True,
            "site_info": "TITLE: St Vincent's Hospital Sydney\nTEXT: Public healthcare and emergency hospital services in Sydney.",
        }

        def fake_llm(system, user, max_tokens=2500):
            if system == main.RESEARCH_SYSTEM:
                return json.dumps({
                    "what_company_does": "Public acute care hospital in Sydney.",
                    "audience": "Patients and healthcare community",
                    "likely_pain_points": ["Clinical hospital operations"],
                    "personalization_hooks": ["Sydney acute hospital care"],
                    "confidence": "high",
                })
            return json.dumps({
                "matched_offer": "no_fit",
                "fit_reason": "St Vincent's Hospital Sydney is a public hospital rather than a B2B SaaS or IT services buyer.",
                "detected_business_type": "Public Healthcare Hospital",
                "detected_needs": ["Hospital clinical care"],
                "confidence": "medium",
                "subject": "",
                "preview_text": "",
                "greeting": "",
                "body": "",
                "cta": "",
            })

        with patch.object(main, "research", return_value=hosp_research), patch.object(main, "call_llm", side_effect=fake_llm):
            res = self.client.post("/api/generate", json={"lead": self.hospital_lead, "sender_profile": self.kinjal_profile})

        self.assertEqual(res.status_code, 200, res.text)
        data = res.json()
        self.assertEqual(data["matched_offer"], "no_fit")
        self.assertTrue(data["no_fit"])
        self.assertEqual(data["status"], "no_fit")
        self.assertEqual(data["body"], "")
        self.assertEqual(data["signature"], "")
        self.assertNotIn("recommended_services", data)
        # Snippets filtered out -> confidence downgraded from high -> medium
        self.assertEqual(data["confidence"], "medium")

    def test_kinjal_software_lead_matched_offer_and_verbatim_signature(self):
        def fake_llm(system, user, max_tokens=2500):
            if system == main.RESEARCH_SYSTEM:
                return json.dumps({
                    "what_company_does": "Microsoft 365 consulting and custom mobile app development firm.",
                    "audience": "Mid-market businesses",
                    "likely_pain_points": ["Developing consistent enterprise B2B sales pipeline"],
                    "personalization_hooks": ["Microsoft 365 consulting and custom mobile app practice"],
                    "confidence": "high",
                })
            if system == main.VALIDATOR_SYSTEM:
                return json.dumps({"valid": True, "issues": []})

            return json.dumps({
                "matched_offer": "pipeline development & GTM positioning",
                "fit_reason": "Apex AppWorks is an IT/software services firm matching Kinjal's target audience.",
                "detected_business_type": "IT & Software Services Firm",
                "detected_needs": ["Consistent B2B sales pipeline"],
                "confidence": "high",
                "subject": "Strengthening enterprise pipeline at Apex AppWorks",
                "preview_text": "Pipeline development and GTM positioning",
                "greeting": "Dear Founder,",
                "body": _words_body(82, "wanted to share how structured pipeline development and GTM positioning support software services growth") + "\n\nBest regards,\nFake Name",
                "cta": "Would you be open to a brief meeting to discuss your pipeline priorities?",
                "observation": "Microsoft 365 consulting and custom mobile app practice",
                "evidence": "Verified website text",
            })

        with patch.object(main, "research", return_value=self.soft_research), patch.object(main, "call_llm", side_effect=fake_llm):
            res = self.client.post("/api/generate", json={"lead": self.soft_lead, "sender_profile": self.kinjal_profile})

        self.assertEqual(res.status_code, 200, res.text)
        data = res.json()
        self.assertEqual(data["status"], "ok")
        self.assertEqual(data["matched_offer"], "pipeline development & GTM positioning")
        self.assertEqual(data["signature"], self.kinjal_profile["signature"])
        self.assertNotIn("recommended_services", data)
        self.assertNotIn("Fake Name", data["body"])
        self.assertIn("pipeline", data["body"].lower())
        for tok in FORBIDDEN_TOKENS:
            self.assertNotIn(tok, (data["subject"] + data["body"] + data["signature"]).lower())

    def test_brand_and_service_firewall_triggers_retry_and_needs_review(self):
        writer_calls = {"n": 0}

        def fake_llm_firewall(system, user, max_tokens=2500):
            if system == main.RESEARCH_SYSTEM:
                return json.dumps({
                    "what_company_does": "Software firm.",
                    "audience": "B2B",
                    "likely_pain_points": ["Pipeline growth"],
                    "personalization_hooks": ["Microsoft 365 consulting"],
                    "confidence": "high",
                })
            if system == main.VALIDATOR_SYSTEM:
                return json.dumps({"valid": True, "issues": []})
            writer_calls["n"] += 1
            # Both attempts illegally pitch web development & blocked brand -> caught deterministically
            bad_brand = "Web" + "rix"
            return json.dumps({
                "matched_offer": "pipeline development",
                "fit_reason": "IT services firm",
                "subject": "**Web Development offer**",
                "greeting": "Hi Team,",
                "body": _words_body(75, f"reaching out from {bad_brand} to pitch web development and digital marketing"),
                "cta": "Schedule a call?",
            })

        with patch.object(main, "research", return_value=self.soft_research), patch.object(main, "call_llm", side_effect=fake_llm_firewall):
            res = self.client.post("/api/generate", json={"lead": self.soft_lead, "sender_profile": self.kinjal_profile})

        self.assertEqual(res.status_code, 200, res.text)
        data = res.json()
        self.assertEqual(writer_calls["n"], 2)
        self.assertEqual(data["status"], "needs_review")
        self.assertTrue(data["needs_review"])
        self.assertTrue(len(data["validation_issues"]) >= 2)
        # Markdown asterisks stripped even on needs_review output
        self.assertNotIn("*", data["subject"])
        self.assertNotIn("*", data["body"])

    def test_distinct_developer_and_designer_profiles(self):
        dev = {
            "full_name": "Sam Patel",
            "role_title": "Backend Performance Engineer",
            "offer_description": "API latency reduction and database tuning for mobile apps.",
            "tone": "direct",
            "language": "en",
            "signature": "Sam Patel\nBackend Performance Engineer",
        }
        designer = {
            "full_name": "Maya Lin",
            "role_title": "Freelance Product Designer",
            "offer_description": "Onboarding UX audits and Figma design systems for B2B apps.",
            "tone": "friendly",
            "language": "en",
            "signature": "Maya Lin\nProduct Designer",
        }
        out = []
        for idx, prof in enumerate([dev, designer]):
            def fake_llm(system, user, max_tokens=2500, _i=idx):
                if system == main.RESEARCH_SYSTEM:
                    return json.dumps({
                        "what_company_does": "Software engineering firm.",
                        "audience": "Mid-market",
                        "likely_pain_points": ["Slow mobile API", "Onboarding UX dropoff"],
                        "personalization_hooks": ["Custom mobile app practice"],
                        "confidence": "high",
                    })
                if system == main.VALIDATOR_SYSTEM:
                    return json.dumps({"valid": True, "issues": []})
                if _i == 0:
                    return json.dumps({
                        "matched_offer": "API latency reduction",
                        "fit_reason": "Mobile app firm",
                        "subject": "Cutting API response times for your mobile apps",
                        "greeting": "Hi,",
                        "body": _words_body(72, "optimizing Postgres indexes and trimming mobile API latency"),
                        "cta": "Open to a quick note?",
                    })
                return json.dumps({
                    "matched_offer": "Onboarding UX audits",
                    "fit_reason": "Mobile app firm",
                    "subject": "Simplifying first-run UX in your mobile apps",
                    "greeting": "Hi there,",
                    "body": _words_body(72, "refining user onboarding flows inside interactive Figma prototypes"),
                    "cta": "Want a 2-minute UI walkthrough?",
                })

            with patch.object(main, "research", return_value=self.soft_research), patch.object(main, "call_llm", side_effect=fake_llm):
                r = self.client.post("/api/generate", json={"lead": self.soft_lead, "sender_profile": prof})
            self.assertEqual(r.status_code, 200)
            out.append(r.json())

        self.assertNotEqual(out[0]["matched_offer"], out[1]["matched_offer"])
        self.assertNotEqual(out[0]["subject"], out[1]["subject"])
        self.assertNotEqual(out[0]["body"], out[1]["body"])
        self.assertNotEqual(out[0]["signature"], out[1]["signature"])

    def test_irrelevant_ddgs_snippets_filtered_out(self):
        fake_ddgs = MagicMock()
        fake_ddgs.__enter__.return_value = fake_ddgs
        fake_ddgs.text.return_value = [
            {
                "title": "STMicroelectronics - Semiconductor Manufacturer",
                "body": "Global semiconductor and MEMS solutions at ST.",
                "href": "https://www.st.com/content/st_com/en.html",
            },
            {
                "title": "St Vincent's Hospital Sydney - Emergency & Specialist Care",
                "body": "Hospital services in Darlinghurst, Sydney.",
                "href": "https://www.svhs.org.au/our-services",
            },
        ]
        with patch.object(main, "fetch_site_summary", return_value=("TITLE: St Vincent's Hospital Sydney", "ok")), patch.object(main, "DDGS", return_value=fake_ddgs):
            res = main.research(self.hospital_lead)

        self.assertNotIn("STMicroelectronics", res["snippets"])
        self.assertIn("svhs.org.au", res["snippets"])
        self.assertFalse(res["snippets_filtered_out"])

        # When ALL snippets are irrelevant -> dropped & snippets_filtered_out=True
        fake_ddgs.text.return_value = [
            {
                "title": "STMicroelectronics News",
                "body": "Microcontrollers and sensors",
                "href": "https://www.st.com/en.html",
            }
        ]
        with patch.object(main, "fetch_site_summary", return_value=("TITLE: St Vincent's Hospital Sydney", "ok")), patch.object(main, "DDGS", return_value=fake_ddgs):
            res2 = main.research(self.hospital_lead)
        self.assertEqual(res2["snippets"], "")
        self.assertTrue(res2["snippets_filtered_out"])

    def test_debug_prompts_redacts_secrets_and_lead_email(self):
        with patch.dict(os.environ, {"DEBUG_PROMPTS": "true", "GEMINI_API_KEY": "AIzaSecretTestKey123456"}):
            with self.assertLogs("leadmail", level=logging.INFO) as cm:
                main._debug_log_prompt(
                    "writer",
                    "System AIzaSecretTestKey123456",
                    "Lead founder@apexappworks.example",
                    lead_email="founder@apexappworks.example",
                )
            joined = "\n".join(cm.output)
            self.assertIn("[REDACTED_API_KEY]", joined)
            self.assertIn("[REDACTED_EMAIL]", joined)
            self.assertNotIn("AIzaSecretTestKey123456", joined)
            self.assertNotIn("founder@apexappworks.example", joined)


if __name__ == "__main__":
    unittest.main()
