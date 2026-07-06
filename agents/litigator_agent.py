import os
import json
from agents.schemas import InvestigationResult, AppealDraft
from agents.llm_client import generate_text


def run_litigator_agent(investigation: InvestigationResult, hitl_inputs: dict = None) -> AppealDraft:
    """
    Agent 3: The Litigator.
    Combines clinical evidence, policy guidelines, legal statutes, and HITL answers
    to draft a formal, high-impact legal appeal letter.
    Tries Gemini first; automatically falls back to Groq on quota/rate-limit errors.
    """
    if hitl_inputs is None:
        hitl_inputs = {}

    # Format clinical citations
    literature_summary = ""
    for idx, paper in enumerate(investigation.medical_citations, 1):
        literature_summary += (
            f"[{idx}] \"{paper.get('title')}\", published in "
            f"{paper.get('journal')} ({paper.get('year')}). "
            f"Abstract/Findings: {paper.get('summary')}\n\n"
        )

    # Format legal frameworks
    laws_summary = ""
    for fw in investigation.legal_frameworks:
        laws_summary += (
            f"- Citation: {fw.get('citation')}\n"
            f"  Name: {fw.get('name')}\n"
            f"  Applicability: {fw.get('description')}\n"
            f"  Required Boilerplate/Drafting Argument: {fw.get('boilerplate_argument')}\n\n"
        )

    prompt = f"""
You are the Litigator Agent in an autonomous claim appeal swarm.
Your task is to draft a rigorous, authoritative, and fact-based appeals package contesting a medical claim denial by an insurer.

PATIENT & CLAIM DETAILS:
- Patient: {investigation.intake_data.patient_name}
- DOB: {investigation.intake_data.dob}
- Insurer: {investigation.intake_data.insurer}
- Policy/Member ID: {investigation.intake_data.policy_number}
- Claim Reference ID: {investigation.intake_data.claim_id}
- Notice of Denial Date: {investigation.intake_data.denial_date}
- Service Contested: {investigation.intake_data.denied_treatment} (CPT: {investigation.intake_data.billing_code_cpt})
- Diagnosis Context: ICD-10 Code {investigation.intake_data.diagnosis_code_icd10} ({investigation.icd_validation.get('description', 'N/A')})
- Primary Denial Reason: {investigation.intake_data.denial_reason}

SUPPORTING EVIDENCE AVAILABLE:
1. Insurance Policy Terms:
   {investigation.policy_match}

2. Medical / Clinical Science Citations (Exhibit B):
   {literature_summary}

3. Governing Legal & Statutory Framework (Exhibit A):
   {laws_summary}

4. Active Patient Interview Input (HITL responses):
   {json.dumps(hitl_inputs, indent=2)}

INSTRUCTIONS FOR LETTER WRITING:
- Draft a formal appeal letter. Be firm, professional, and authoritative.
- Cite the specific policy numbers (e.g. POL-MRI-001) and billing/diagnostic codes.
- Directly address the denial reason (e.g. if denied for lack of conservative therapy, use the patient's HITL input about physical therapy to disprove the denial).
- Cite the designated legal frameworks (e.g. California SB 1120 or ERISA) and include the required boilerplate arguments verbatim in-context to demand peer-review proof or internal guidelines.
- Reference the clinical citations to substantiate the medical necessity of the treatment.
- Do not use placeholders. Write a completed final letter body.

Respond with a JSON object with these exact keys:
- subject: Subject line for the email / header
- letter_body: Full letter text (including recipient info, sender signatures, references)
- exhibits_summary: Summary inventory of supporting documents (e.g., Exhibit A: Regulatory Compliance, Exhibit B: Clinical Papers)
"""

    try:
        result = generate_text(
            prompt,
            model="gemini-2.0-flash",
            temperature=0.2,
            response_schema=AppealDraft,
        )

        if result["provider"] == "groq":
            print(f"[Litigator Agent] Used Groq fallback ({result.get('groq_model')}) "
                  "because Gemini hit a quota/rate-limit.")

        return AppealDraft.model_validate_json(result["text"])

    except Exception as e:
        print(f"[Litigator Agent] Both providers failed: {e}. Using manual fallback draft.")

        subject = (
            f"APPEAL: Claim Denial for {investigation.intake_data.patient_name} "
            f"(Claim ID: {investigation.intake_data.claim_id})"
        )
        letter_body = f"""Dear Appeals Committee,

I am writing to formally appeal the denial of coverage for the treatment: {investigation.intake_data.denied_treatment}.
Insurer Reference Claim ID: {investigation.intake_data.claim_id}
Insurer Policy Code: {investigation.intake_data.policy_number}

The clinic ordered this service based on the patient's diagnosis of {investigation.icd_validation.get('description', 'the underlying condition')}.
The insurer's reason for denial was: "{investigation.intake_data.denial_reason}".

This denial is incorrect. The patient has satisfied all eligibility requirements.
Specifically, {hitl_inputs.get('conservative_therapy', 'the client has completed first-line trials')}.

In addition, pursuant to ERISA and applicable state statutes, we demand access to the clinical guidelines and audit logs utilized in making this determination.

Sincerely,
{investigation.intake_data.patient_name}""".strip()

        return AppealDraft(
            subject=subject,
            letter_body=letter_body,
            exhibits_summary="Exhibit A: Code validation; Exhibit B: Patient treatment history.",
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
    draft = run_litigator_agent(inv, hitl)
    print(draft.model_dump_json(indent=2))
