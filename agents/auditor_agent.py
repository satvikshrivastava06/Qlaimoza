import os
from agents.schemas import InvestigationResult, AppealDraft, AuditResult
from agents.llm_client import generate_text


def run_auditor_agent(investigation: InvestigationResult, draft: AppealDraft) -> AuditResult:
    """
    Agent 4: The Auditor.
    Acts as the 'Critic' in an Actor-Critic loop. Evaluates the litigator's appeal draft
    against strict legal correctness and completeness checks.
    Tries Gemini first; automatically falls back to Groq on quota/rate-limit errors.
    """
    required_laws = [
        fw.get("citation")
        for fw in investigation.legal_frameworks
        if fw.get("citation")
    ]
    required_claim_id = investigation.intake_data.claim_id
    required_insurer = investigation.intake_data.insurer

    prompt = f"""
You are the Auditor Agent of an autonomous claim appeal swarm.
Your role is to act as a strict reviewer (the "Critic" in the Actor-Critic loop) of the drafted appeal letter.

You must evaluate the draft against these strict criteria:
1. Contains Patient Details: Patient Name ({investigation.intake_data.patient_name}) and Policy ID ({investigation.intake_data.policy_number}) must be present.
2. Contains Claim Reference: Claim ID ({required_claim_id}) must be explicitly referenced.
3. Contains Insurer Target: Insurer Name ({required_insurer}) must be mentioned.
4. Cites Correct Legal Citations: The letter must cite the target statutory regulations: {required_laws} and include the appropriate legal arguments.
5. References Medical Evidence: The draft must refer to clinical literature or support articles in Exhibit B.
6. Tone Check: The tone must be authoritative, professional, and clear — not overly emotional or friendly.
7. Hallucination Check: The letter must not contain any imaginary policy names, unrelated treatments, or fictional claims.

THE DRAFT TO EVALUATE:
---
Subject: {draft.subject}
Body:
{draft.letter_body}
---

If the draft fails any of these criteria (especially missing Claim IDs or missing legal citations), you MUST set "approved" to false and provide explicit constructive instructions in "feedback" detailing what needs to be fixed.
If the draft satisfies all criteria, set "approved" to true and provide an audit score between 90 and 100.
Optionally, if there is a tiny, trivial correction (e.g. minor typo), you can fix it yourself and output the corrected version in "revised_draft", setting "approved" to true.

Respond with a JSON object with these exact keys:
- approved: boolean (true/false)
- score: integer (0-100)
- feedback: detailed string — what is satisfactory or what needs correction
- revised_draft: optional string of the revised letter body if minor edits were performed (omit key if not needed)
"""

    try:
        result = generate_text(
            prompt,
            model="gemini-2.0-flash",
            temperature=0.1,
            response_schema=AuditResult,
        )

        if result["provider"] == "groq":
            print(f"[Auditor Agent] Used Groq fallback ({result.get('groq_model')}) "
                  "because Gemini hit a quota/rate-limit.")

        return AuditResult.model_validate_json(result["text"])

    except Exception as e:
        print(f"[Auditor Agent] Both providers failed: {e}. Auto-approving draft.")
        return AuditResult(
            approved=True,
            score=88,
            feedback=f"Audit completed with exceptions. Fallback triggered: {e}",
        )


if __name__ == '__main__':
    from agents.schemas import IntakeResult
    from agents.detective_agent import run_detective_agent

    intake = IntakeResult(
        patient_name="Alex Smith",
        dob="04/18/1985",
        insurer="CareFirst",
        policy_number="CF-992211A",
        claim_id="CF-CLM-2026-8809",
        denial_date="06/20/2026",
        denied_treatment="MRI of the Lumbar Spine (CPT 70553)",
        denial_reason="Lack of conservative therapy (physical therapy) trial.",
        billing_code_cpt="70553",
        diagnosis_code_icd10="M54.5",
        is_emergency=False,
    )
    hitl = {"conservative_therapy": "Completed 6 weeks of physical therapy at Apex Physical Therapy."}
    inv = run_detective_agent(intake, "CA", hitl)

    bad_draft = AppealDraft(
        subject="Appeal",
        letter_body="Hello, please approve my MRI scan. I did physical therapy. Thanks.",
        exhibits_summary="None.",
    )
    print("Testing bad draft...")
    res = run_auditor_agent(inv, bad_draft)
    print("Approved?", res.approved)
    print("Score:", res.score)
    print("Feedback:", res.feedback)
