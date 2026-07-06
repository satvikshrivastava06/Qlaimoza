import os
from typing import Dict, Any
from agents.schemas import AegisState, IntakeResult, InvestigationResult, AppealDraft, AuditResult
from agents.intake_agent import run_intake_agent
from agents.detective_agent import run_detective_agent
from agents.litigator_agent import run_litigator_agent
from agents.auditor_agent import run_auditor_agent

def log_transition(state: AegisState, agent: str, message: str):
    state.logs.append({
        "agent": agent,
        "message": message
    })
    state.current_agent = agent
    print(f"[{agent}] {message}")

def run_aegis_flow(state: AegisState, patient_state: str = "CA") -> AegisState:
    """
    Supervisor / Orchestrator state machine.
    Executes the next step in the multi-agent loop based on current state.
    Returns the updated state.
    """
    # Guard: Flow is already completed
    if state.finalized:
        return state

    # Step 1: Intake Specialist
    if state.current_agent == "Intake":
        log_transition(state, "Intake", "Ingested documents. Initializing extraction of patient details & codes via Vision...")
        if not state.raw_document_text:
            log_transition(state, "Intake", "Error: No document text or file path provided to intake.")
            state.finalized = True
            return state
            
        # Check if contents is image path or raw text
        is_image = state.raw_document_text.lower().endswith(('.png', '.jpg', '.jpeg', '.webp'))
        intake_res = run_intake_agent(state.raw_document_text, is_image=is_image)
        state.intake = intake_res
        
        log_transition(state, "Intake", f"Extraction completed. Patient: {intake_res.patient_name}, Insurer: {intake_res.insurer}, Service: {intake_res.denied_treatment}.")
        
        # Advance to Detective
        state.current_agent = "Detective"
        return state
        
    # Step 2: Policy & Medical Detective (RAG & Tools)
    if state.current_agent == "Detective":
        log_transition(state, "Detective", "Executing RAG engine... Querying SQLite policy manual and medical databases.")
        
        # Run detective (pass any hitl_inputs that have been submitted)
        investigation_res = run_detective_agent(state.intake, patient_state, state.hitl_inputs)
        state.investigation = investigation_res
        
        # Check if HITL is triggered
        if investigation_res.requires_hitl:
            log_transition(state, "Detective", f"🚨 Loophole Detected. Suspending execution for active user interview: {investigation_res.hitl_question}")
            # Pauses execution (does NOT change agent to Litigator, stays in Detective)
            return state
            
        log_transition(state, "Detective", f"Investigation completed. Policy violates: '{investigation_res.policy_match[:80]}...'. Citing {len(investigation_res.legal_frameworks)} laws and {len(investigation_res.medical_citations)} medical studies.")
        
        # Advance to Litigator
        state.current_agent = "Litigator"
        return state
        
    # Step 3: Litigator Agent (Drafting)
    if state.current_agent == "Litigator":
        log_transition(state, "Litigator", f"Drafting formal legal letters... (Iteration {state.audit_iterations + 1})")
        
        draft_res = run_litigator_agent(state.investigation, state.hitl_inputs)
        state.draft = draft_res
        
        log_transition(state, "Litigator", f"Draft copy produced. Subject: {draft_res.subject}")
        
        # Advance to Auditor
        state.current_agent = "Auditor"
        return state
        
    # Step 4: Auditor Agent (Actor-Critic / Self-Correction Review)
    if state.current_agent == "Auditor":
        log_transition(state, "Auditor", "Running strict peer review auditor on generated letter...")
        
        audit_res = run_auditor_agent(state.investigation, state.draft)
        state.audit = audit_res
        
        if not audit_res.approved and state.audit_iterations < 2:
            # Rejection -> self correction loops!
            state.audit_iterations += 1
            log_transition(state, "Auditor", f"🔴 Rejection (v{state.audit_iterations} score: {audit_res.score}). Reason: {audit_res.feedback}. Routing back to Litigator for corrective edit.")
            
            # Send back to Litigator
            state.current_agent = "Litigator"
            return state
            
        # Approved or max iterations hit -> finalize
        if audit_res.approved:
            log_transition(state, "Auditor", f"🟢 Approved (Score: {audit_res.score}). feedback: {audit_res.feedback}")
            # If revised by auditor, apply it
            if audit_res.revised_draft:
                state.draft.letter_body = audit_res.revised_draft
        else:
            log_transition(state, "Auditor", f"⚠️ Revisions stopped (Max iterations reached. Quality score: {audit_res.score}).")
            
        state.finalized = True
        log_transition(state, "Completed", "Administrative appeal swarm execution complete. Generated materials ready for package construction.")
        return state
        
    return state
