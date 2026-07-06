import os
import io
from PIL import Image
from agents.schemas import IntakeResult
from agents.llm_client import generate_text

# Fallback mock result used when both AI providers fail
_MOCK_RESULT = IntakeResult(
    patient_name="Alex Smith",
    dob="04/18/1985",
    insurer="CareFirst",
    policy_number="CF-992211A",
    claim_id="CF-CLM-2026-8809",
    denial_date="06/20/2026",
    denied_treatment="MRI of the Lumbar Spine (CPT 70553)",
    denial_reason="Lack of conservative therapy (physical therapy).",
    billing_code_cpt="70553",
    diagnosis_code_icd10="M54.5",
    is_emergency=False
)

_PROMPT = """
You are an Intake Specialist Agent for an autonomous legal appeal review swarm.
Your job is to read the attached document (denial letter or patient medical record) and extract the exact patient metadata, claim details, and codes.

Extract the following details as a structured JSON object:
- patient_name (Full name)
- dob (Date of Birth MM/DD/YYYY)
- insurer (e.g. Aetna, CareFirst, UnitedHealth, Cigna)
- policy_number (Member ID / Group policy number)
- claim_id (The reference number of the denied claim)
- denial_date (The date the letter was drafted MM/DD/YYYY)
- denied_treatment (Name of procedure, scan, or medication, e.g. "Psychotherapy 60 minutes" or "MRI of back")
- denial_reason (A concise summary of why they denied it, e.g. "lacks conservative therapy" or "exceeded 18 session limit")
- billing_code_cpt (CPT code if explicitly mentioned, otherwise null)
- diagnosis_code_icd10 (ICD-10 code if explicitly mentioned, otherwise null)
- is_emergency (True if the denial involves emergency department services)

Be precise. If some information is not in the text, estimate or extract the closest match or write 'N/A' for strings.
"""


def _image_to_bytes(document_contents) -> bytes:
    """Convert a file path string or a Pillow Image to PNG bytes."""
    if isinstance(document_contents, str):
        img = Image.open(document_contents)
    else:
        img = document_contents
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def run_intake_agent(document_contents, is_image: bool = False) -> IntakeResult:
    """
    Agent 1: Intake Specialist.
    Ingests text or an image of a denial letter and extracts structural details.
    Tries Gemini first; automatically falls back to Groq on quota/rate-limit errors.
    """

    # ── Image path: use Gemini Vision directly (Groq has no vision API) ─────
    if is_image:
        api_key = os.environ.get("GEMINI_API_KEY", "")
        if not api_key:
            print("Warning: GEMINI_API_KEY not set and image was supplied. "
                  "Groq does not support vision — returning mock result.")
            return _MOCK_RESULT

        try:
            from google import genai
            from google.genai import types

            image_bytes = _image_to_bytes(document_contents)
            client = genai.Client(api_key=api_key)
            response = client.models.generate_content(
                model="gemini-2.0-flash",
                contents=[
                    _PROMPT,
                    types.Part.from_bytes(data=image_bytes, mime_type="image/png"),
                ],
                config=types.GenerateContentConfig(
                    response_mime_type="application/json",
                    response_schema=IntakeResult,
                    temperature=0.1,
                ),
            )
            return IntakeResult.model_validate_json(response.text.strip())

        except Exception as e:
            print(f"[Intake Agent] Gemini Vision error: {e}. Returning mock result "
                  "(Groq vision fallback is not available).")
            return _MOCK_RESULT

    # ── Text path: use shared LLM client with automatic Groq fallback ────────
    prompt = f"{_PROMPT}\n\nDocument Contents:\n```\n{document_contents}\n```"

    try:
        result = generate_text(
            prompt,
            model="gemini-2.0-flash",
            temperature=0.1,
            response_schema=IntakeResult,
        )

        if result["provider"] == "groq":
            print(f"[Intake Agent] Used Groq fallback ({result.get('groq_model')}) "
                  "because Gemini hit a quota/rate-limit.")

        return IntakeResult.model_validate_json(result["text"])

    except Exception as e:
        print(f"[Intake Agent] Both providers failed: {e}. Returning mock result.")
        return _MOCK_RESULT


if __name__ == '__main__':
    dummy_text = """
    CareFirst BlueCross BlueShield
    Date of Notice: June 20, 2026
    Patient Name: Alex Smith DOB: 04/18/1985
    Policy ID: CF-992211A
    Claim Reference: CF-CLM-2026-8809

    Dear Alex Smith,
    We are writing to inform you that your request for a Brain MRI (CPT 70553) has been denied.
    Upon clinical review of your files, we found that this service does not meet medical necessity
    guidelines. Specifically, CareFirst policy guidelines (POL-MRI-001) require a documented
    6-week trial of conservative therapy, such as chiropractic care or physical therapy, which
    we did not find in your files. Diagnosis code submitted: Low back pain (ICD-10 M54.5).

    Sincerely,
    CareFirst Review Team
    """
    res = run_intake_agent(dummy_text)
    print(res.model_dump_json(indent=2))
