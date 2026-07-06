from pydantic import BaseModel, Field
from typing import List, Optional, Dict, Any

class IntakeResult(BaseModel):
    patient_name: str = Field(description="Full name of the patient / claimant")
    dob: str = Field(description="Date of birth of the patient (MM/DD/YYYY)")
    insurer: str = Field(description="Name of the health insurance company")
    policy_number: str = Field(description="Policy, group, or member ID number")
    claim_id: str = Field(description="Target claim index or reference number")
    denial_date: str = Field(description="Date of the denial letter (MM/DD/YYYY)")
    denied_treatment: str = Field(description="The medical procedure, visit, or pharmaceutical item that was denied")
    denial_reason: str = Field(description="The primary reason cited for denial (e.g. no prior authorization, not medically necessary, lacks conservative therapy)")
    billing_code_cpt: Optional[str] = Field(None, description="Billing code representing treatment / CPT code")
    diagnosis_code_icd10: Optional[str] = Field(None, description="Diagnosis code representing condition / ICD-10 code")
    is_emergency: bool = Field(default=False, description="True if the denial involves emergency department services")

class InvestigationResult(BaseModel):
    intake_data: IntakeResult
    policy_match: str = Field(description="Guidelines or clauses found in the policy manual matching the claim query")
    cpt_validation: Dict[str, Any] = Field(description="Status of CPT code check (isValid, description)")
    icd_validation: Dict[str, Any] = Field(description="Status of ICD-10 code check (isValid, description)")
    legal_frameworks: List[Dict[str, str]] = Field(description="List of applicable state or federal laws and direct citations")
    medical_citations: List[Dict[str, str]] = Field(description="List of peer-reviewed articles matching terms of the claim")
    requires_hitl: bool = Field(default=False, description="True if key details are missing and the user must be queried")
    hitl_question: Optional[str] = Field(None, description="Prompt to show the user to fill in gaps")

class AppealDraft(BaseModel):
    subject: str = Field(description="Subject line for the mail or package header")
    letter_body: str = Field(description="Complete formal appeal letter following professional legal format")
    exhibits_summary: str = Field(description="Brief outline of exhibits attached (medical records, literature)")

class AuditResult(BaseModel):
    approved: bool = Field(description="True if the draft is compliant with guidelines and free of hallucinations")
    score: int = Field(description="Draft quality score from 0 to 100")
    feedback: str = Field(description="Feedback/critique for potential modifications, or reasons for rejection")
    revised_draft: Optional[str] = Field(None, description="Corrected or adjusted draft if minor modifications were made autonomously")

class AegisState(BaseModel):
    """
    Representation of the swarm state managed by the coordinator
    """
    raw_document_text: str = ""
    current_agent: str = "Intake"
    logs: List[Dict[str, str]] = []
    intake: Optional[IntakeResult] = None
    investigation: Optional[InvestigationResult] = None
    draft: Optional[AppealDraft] = None
    audit: Optional[AuditResult] = None
    hitl_inputs: Dict[str, Any] = {}
    audit_iterations: int = 0
    finalized: bool = False
