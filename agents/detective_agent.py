import os
from typing import Dict, Any
from agents.schemas import IntakeResult, InvestigationResult
from tools.policy_search import search_policy_database
from tools.code_validator import validate_medical_code
from tools.legal_router import route_jurisdiction
from tools.medical_search import search_medical_literature

def run_detective_agent(intake_data: IntakeResult, patient_state: str = "CA", hitl_inputs: dict = None) -> InvestigationResult:
    """
    Agent 2: Policy & Medical Detective.
    Analyzes the extracted intake data, searches databases, verifies safety guidelines, and identifies gaps.
    """
    if hitl_inputs is None:
        hitl_inputs = {}

    denial_reason = intake_data.denial_reason.lower()
    denied_treatment = intake_data.denied_treatment.lower()

    # 1. Search policies database using treatment keywords
    policy_keyword = "MRI" if "mri" in denied_treatment or "spine" in denied_treatment or "brain" in denied_treatment else ""
    if "psych" in denied_treatment or "therapy" in denied_treatment or "90837" in denied_treatment:
        policy_keyword = "psychotherapy"
    elif "knee" in denied_treatment or "menisc" in denied_treatment or "29881" in denied_treatment:
        policy_keyword = "knee"
    elif "wegovy" in denied_treatment or "ozempic" in denied_treatment or "semaglutide" in denied_treatment or "weight" in denied_treatment:
        policy_keyword = "weight"
    elif intake_data.is_emergency or "emergency" in denied_treatment or "er" in denied_treatment or "visit" in denied_treatment:
        policy_keyword = "ER"

    if not policy_keyword:
        # Default fallback key
        policy_keyword = "MRI"
        
    policy_match = search_policy_database(policy_keyword)

    # 2. Validate billing codes (CPT/ICD-10)
    cpt_validation = {"valid": False, "error": "No CPT code extracted"}
    if intake_data.billing_code_cpt:
        cpt_validation = validate_medical_code(intake_data.billing_code_cpt)
        
    icd_validation = {"valid": False, "error": "No ICD-10 code extracted"}
    if intake_data.diagnosis_code_icd10:
        icd_validation = validate_medical_code(intake_data.diagnosis_code_icd10)

    # 3. Route legal jurisdictions
    plan_type = "Employer Group Plan" # Default mock plan type
    legal_frameworks = route_jurisdiction(plan_type, patient_state)

    # 4. Search PubMed literature
    lit_keyword = intake_data.billing_code_cpt if intake_data.billing_code_cpt else intake_data.denied_treatment
    medical_citations = search_medical_literature(str(lit_keyword))

    # 5. Determine Human-In-The-Loop (HITL) needs
    requires_hitl = False
    hitl_question = None

    # Check for specific loopholes
    # Loophole: MRI requires conservative therapy
    if "conservative" in policy_match.lower() or "therapy" in policy_match.lower() or "physical therapy" in denial_reason:
        # Check if the user has already answered the HITL question
        if "conservative_therapy" not in hitl_inputs:
            requires_hitl = True
            hitl_question = (
                f"The insurer's guidelines for {intake_data.denied_treatment} require a "
                f"documented trial of conservative treatment (like physical therapy or chiropractic visits) "
                f"before approving this scan. Did you undergo any physical therapy, chiropractic visits, "
                f"or did you try conservative treatments before ordering this MRI? If yes, please specify "
                f"the location and duration so we can refute their claim."
            )
            
    # Loophole: Wegovy/Ozempic weight loss trial
    elif "metformin" in policy_match.lower() or "lifestyle" in policy_match.lower():
         if "prior_treatments" not in hitl_inputs:
             requires_hitl = True
             hitl_question = (
                 f"The guidelines for Wegovy/Ozempic require a previous documented trial and failure "
                 f"of Metformin or active participation in a lifestyle modification program for at least 90 days. "
                 f"Did you attempt metformin or another weight management program? If yes, please share the details."
             )

    # Loophole: Emergency Room prudent layperson
    elif intake_data.is_emergency or "emergency" in denial_reason:
         if "emergency_symptoms" not in hitl_inputs:
             requires_hitl = True
             hitl_question = (
                 f"The insurer has contested whether this emergency room visit was medically necessary. "
                 f"Could you describe the severity of the symptoms you were experiencing at intake (e.g. chest pain, "
                 f"unbearable pain)? Citing your subjective symptoms at arrival is crucial under the 'Prudent Layperson' standard."
             )

    # Compile the final investigation package
    return InvestigationResult(
        intake_data=intake_data,
        policy_match=policy_match,
        cpt_validation=cpt_validation,
        icd_validation=icd_validation,
        legal_frameworks=legal_frameworks if isinstance(legal_frameworks, list) else [legal_frameworks],
        medical_citations=medical_citations,
        requires_hitl=requires_hitl,
        hitl_question=hitl_question
    )

if __name__ == '__main__':
    # Test clinical detective
    fake_intake = IntakeResult(
        patient_name="Alex Smith",
        dob="04/18/1985",
        insurer="CareFirst",
        policy_number="CF-992211A",
        claim_id="CF-CLM-2026-8809",
        denial_date="06/20/2026",
        denied_treatment="MRI of the Lumbar Spine (CPT 70553)",
        denial_reason="Deny due to lack of documented conservative therapy.",
        billing_code_cpt="70553",
        diagnosis_code_icd10="M54.5",
        is_emergency=False
    )
    print("Investigating without HITL...")
    res = run_detective_agent(fake_intake, "CA")
    print("Requires HITL?", res.requires_hitl)
    print("Question:", res.hitl_question)

    print("\nInvestigating WITH HITL inputs...")
    res2 = run_detective_agent(fake_intake, "CA", {"conservative_therapy": "Yes, did 6 weeks of physical therapy at Apex Physical Therapy in May."})
    print("Requires HITL?", res2.requires_hitl)
