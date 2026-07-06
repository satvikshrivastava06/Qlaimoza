import os
import json
import uuid
import tempfile
import zipfile
from typing import Dict, Any, List, Optional
from fastapi import FastAPI, UploadFile, File, Form, HTTPException
from fastapi.responses import FileResponse, JSONResponse, HTMLResponse
from fastapi.staticfiles import StaticFiles
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
import shutil
import config

# Core modules
from agents.schemas import AegisState
from agents.orchestrator import run_aegis_flow
from tools.dark_pattern_detector import detect_dark_patterns
from tools.pdf_generator import generate_appeal_pdf
from tools.google_oauth import get_authorization_url, handle_oauth_callback, credentials_to_dict, get_google_credentials
from tools.gmail_tool import draft_appeal_email
from tools.drive_tool import upload_to_drive
from tools.docs_tool import create_appeal_doc

app = FastAPI(title="Aegis: Claim Appeal Swarm API")

# Serve Frontend static assets
if os.path.exists("static"):
    app.mount("/static", StaticFiles(directory="static"), name="static")

@app.get("/", response_class=HTMLResponse)
def serve_index():
    if os.path.exists("index.html"):
        with open("index.html", "r", encoding="utf-8") as f:
            return f.read()
    return "Aegis API Server is running. Frontend index.html missing."

# Enable CORS for frontend hosting
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# In-memory session store (In production, use Redis/DB. For Capstone demo, memory is clean)
SESSIONS: Dict[str, AegisState] = {}
DARK_PATTERNS: Dict[str, Any] = {}

class InitSessionRequest(BaseModel):
    state_code: str = "CA"

class HITLAnswerRequest(BaseModel):
    session_id: str
    answer: str

class GoogleAuthLinkRequest(BaseModel):
    redirect_uri: str

class WorkspaceActionRequest(BaseModel):
    session_id: str
    recipient: Optional[str] = "appeals@insurance.com"
    pdf_path: Optional[str] = None
    tokens: Optional[dict] = None  # User provides oauth tokens

# Helper to save uploaded file
def save_upload(upload_file: UploadFile, dest_folder="uploads"):
    os.makedirs(dest_folder, exist_ok=True)
    file_id = str(uuid.uuid4())
    ext = os.path.splitext(upload_file.filename)[1]
    file_path = os.path.join(dest_folder, f"{file_id}{ext}")
    
    with open(file_path, "wb") as buffer:
        shutil.copyfileobj(upload_file.file, buffer)
    return file_path

@app.get("/api/health")
def health():
    return {"status": "healthy", "engine": "Aegis Swarm"}

@app.post("/api/session/init")
def init_session(
    file: UploadFile = File(...),
    state_code: str = Form("CA")
):
    """
    Step 1: Upload claim document and start the Swarm project state.
    """
    try:
        # Save document
        file_path = save_upload(file)
        
        # Read contents
        raw_text = ""
        is_img = file.filename.lower().endswith(('.png', '.jpg', '.jpeg', '.webp'))
        
        if file.filename.lower().endswith('.pdf'):
            from pypdf import PdfReader
            reader = PdfReader(file_path)
            for page in reader.pages:
                raw_text += page.extract_text() + "\n"
            # If pdf is scanned (empty text), pass file path to Gemini Vision
            if not raw_text.strip():
                raw_text = file_path
        else:
            raw_text = file_path # Pass local image path
            
        # Run visual audit for dark patterns in background / parallel
        # Saved in local store mapped to file session
        session_id = str(uuid.uuid4())
        
        # Trigger visual dark pattern detection
        dark_report = detect_dark_patterns(file_path)
        DARK_PATTERNS[session_id] = dark_report
        
        # Initialize swarm state
        state = AegisState(
            raw_document_text=raw_text,
            current_agent="Intake"
        )
        SESSIONS[session_id] = state
        
        # Run Intake specialist immediately
        state = run_aegis_flow(state, state_code)
        SESSIONS[session_id] = state
        
        return {
            "session_id": session_id,
            "intake": state.intake,
            "dark_patterns": dark_report,
            "current_agent": state.current_agent,
            "logs": state.logs
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/api/session/detective")
def run_detective(session_id: str = Form(...), state_code: str = Form("CA")):
    """
    Step 2: Execute Policy and medical detective analysis.
    """
    if session_id not in SESSIONS:
        raise HTTPException(status_code=404, detail="Session not found")
        
    state = SESSIONS[session_id]
    if state.current_agent != "Detective":
         raise HTTPException(status_code=400, detail=f"Invalid agent state: {state.current_agent}")
         
    try:
        state = run_aegis_flow(state, state_code)
        SESSIONS[session_id] = state
        
        return {
            "session_id": session_id,
            "investigation": state.investigation,
            "requires_hitl": state.investigation.requires_hitl if state.investigation else False,
            "hitl_question": state.investigation.hitl_question if state.investigation else None,
            "current_agent": state.current_agent,
            "logs": state.logs
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/api/session/hitl")
def submit_hitl(req: HITLAnswerRequest):
    """
    Step 2.5: Submit user answer for Detective loop check
    """
    session_id = req.session_id
    if session_id not in SESSIONS:
        raise HTTPException(status_code=404, detail="Session not found")
        
    state = SESSIONS[session_id]
    
    # Save input variables
    state.hitl_inputs["conservative_therapy"] = req.answer
    state.hitl_inputs["prior_treatments"] = req.answer
    state.hitl_inputs["emergency_symptoms"] = req.answer
    
    # Clear requirements block
    if state.investigation:
        state.investigation.requires_hitl = False
        
    state.logs.append({
        "agent": "Human",
        "message": f"Answer submitted: '{req.answer}'"
    })
    
    # Resume detective workflow
    try:
        state = run_aegis_flow(state)
        SESSIONS[session_id] = state
        
        return {
            "session_id": session_id,
            "investigation": state.investigation,
            "current_agent": state.current_agent,
            "logs": state.logs
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/api/session/litigate")
def run_litigate(session_id: str = Form(...)):
    """
    Step 3 & 4: Draft appeal letters and execute Auditor self-correcting loops.
    """
    if session_id not in SESSIONS:
        raise HTTPException(status_code=404, detail="Session not found")
        
    state = SESSIONS[session_id]
    
    try:
        # Run Litigator drafting
        if state.current_agent == "Litigator":
            state = run_aegis_flow(state)
            SESSIONS[session_id] = state
            
        # Run Auditor review (which might loop back to litigate)
        # We loop until finalized to return the approved product
        max_safety = 5
        while not state.finalized and state.current_agent in ["Litigator", "Auditor"] and max_safety > 0:
            state = run_aegis_flow(state)
            SESSIONS[session_id] = state
            max_safety -= 1
            
        return {
            "session_id": session_id,
            "draft": state.draft,
            "audit": state.audit,
            "finalized": state.finalized,
            "current_agent": state.current_agent,
            "logs": state.logs
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/api/session/compile-pdf")
def compile_pdf(session_id: str = Form(...)):
    """
    Step 5: Generate the legal PDF appeal file.
    """
    if session_id not in SESSIONS:
         raise HTTPException(status_code=404, detail="Session not found")
         
    state = SESSIONS[session_id]
    if not state.draft or not state.intake:
         raise HTTPException(status_code=400, detail="State not ready for PDF compilation")
         
    try:
        # Construct template details mapping
        pdf_data = {
            "patient_name": state.intake.patient_name,
            "dob": state.intake.dob,
            "claim_id": state.intake.claim_id,
            "policy_number": state.intake.policy_number,
            "insurer": state.intake.insurer,
            "denied_treatment": state.intake.denied_treatment,
            "denial_date": state.intake.denial_date,
            "medical_codes_text": f"CPT: {state.intake.billing_code_cpt or 'N/A'}, ICD-10: {state.intake.diagnosis_code_icd10 or 'N/A'}",
            "laws_cited": "\n".join([f"{fw.get('name')}: {fw.get('boilerplate_argument')}" for fw in state.investigation.legal_frameworks]),
            "arguments": state.draft.letter_body,
            "medical_citations": state.investigation.medical_citations
        }
        
        pdf_path = generate_appeal_pdf(pdf_data)
        
        # Cache generated path in session
        return {
            "success": True,
            "pdf_filename": os.path.basename(pdf_path),
            "pdf_url": f"/api/download/pdf?file={os.path.basename(pdf_path)}"
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/api/download/pdf")
def download_pdf(file: str):
    file_path = os.path.join(config.APPEAL_OUTPUT_DIR, file)
    if not os.path.exists(file_path):
        # Also check current directory appeals folder
        file_path = os.path.join("appeals", file)
    if not os.path.exists(file_path):
        raise HTTPException(status_code=404, detail="Appeal file not found")
    return FileResponse(file_path, media_type="application/pdf", filename=file)

# ----------------- GOOGLE OAUTH DYNAMIC CONTROLLERS -----------------
# Frontend sends requests with tokens stored in localStorage to authorize Google APIs.
# The backend converts localStorage authentication objects into credentials structures.
@app.post("/api/oauth/url")
def oauth_url(req: GoogleAuthLinkRequest):
    try:
         url = get_authorization_url(req.redirect_uri)
         return {"url": url}
    except Exception as e:
         raise HTTPException(status_code=500, detail=str(e))

@app.get("/api/oauth/callback")
def oauth_callback(code: str, redirect_uri: str):
    try:
        creds = handle_oauth_callback(code, redirect_uri)
        return JSONResponse({
            "success": True,
            "credentials": credentials_to_dict(creds)
        })
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

# Workspace Integration Endpoints (passing client tokens dynamically)
@app.post("/api/workspace/gmail")
def send_gmail(
    session_id: str = Form(...),
    recipient: str = Form(...),
    subject: str = Form(...),
    token_json: str = Form(...)
):
    if session_id not in SESSIONS:
        raise HTTPException(status_code=404, detail="Session not found")
    state = SESSIONS[session_id]
    token_dict = json.loads(token_json)
    creds = get_google_credentials(token_dict)
    safe_name = state.intake.patient_name.replace(" ", "_")
    pdf_file = None
    output_dir = "appeals"
    if os.path.exists(output_dir):
        files = [os.path.join(output_dir, f) for f in os.listdir(output_dir) if f.startswith(f"Appeal_Package_{safe_name}")]
        if files:
            pdf_file = max(files, key=os.path.getctime)
    try:
        body = f"Hello,\nPlease find attached the official appeal package for Patient {state.intake.patient_name}.\n\n{state.draft.letter_body}"
        res = draft_appeal_email(recipient, subject, body, pdf_file, creds=creds)
        return res
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/api/workspace/drive")
def upload_drive(
    session_id: str = Form(...),
    token_json: str = Form(...)
):
    if session_id not in SESSIONS:
        raise HTTPException(status_code=404, detail="Session not found")
    state = SESSIONS[session_id]
    token_dict = json.loads(token_json)
    creds = get_google_credentials(token_dict)
    safe_name = state.intake.patient_name.replace(" ", "_")
    pdf_file = None
    output_dir = "appeals"
    if os.path.exists(output_dir):
        files = [os.path.join(output_dir, f) for f in os.listdir(output_dir) if f.startswith(f"Appeal_Package_{safe_name}")]
        if files:
            pdf_file = max(files, key=os.path.getctime)
    if not pdf_file:
        raise HTTPException(status_code=400, detail="Please compile the appeal PDF file first.")
    try:
        res = upload_to_drive(pdf_file, creds=creds)
        return res
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/api/workspace/docs")
def send_docs(
    session_id: str = Form(...),
    title: str = Form(...),
    token_json: str = Form(...)
):
    if session_id not in SESSIONS:
        raise HTTPException(status_code=404, detail="Session not found")
    state = SESSIONS[session_id]
    token_dict = json.loads(token_json)
    creds = get_google_credentials(token_dict)
    try:
        res = create_appeal_doc(title, state.draft.letter_body, creds=creds)
        return res
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

# ----------------- B2B BATCH ARCHIVE UPLOAD -----------------
@app.post("/api/batch/process")
def process_batch(file: UploadFile = File(...), state_code: str = Form("CA")):
    """
    Process a ZIP containing multiple denial files. Returns campaign list.
    """
    try:
        temp_dir = tempfile.mkdtemp()
        zip_path = os.path.join(temp_dir, "batch.zip")
        
        with open(zip_path, "wb") as buffer:
            shutil.copyfileobj(file.file, buffer)
            
        with zipfile.ZipFile(zip_path, "r") as zip_ref:
            zip_ref.extractall(temp_dir)
            
        batch_files = []
        for root, dirs, files in os.walk(temp_dir):
            for f in files:
                if f.lower().endswith(('.png', '.jpg', '.jpeg', '.pdf', '.txt')) and not f.startswith("temp_") and not f.startswith("batch.zip"):
                    batch_files.append(os.path.join(root, f))
                    
        results = []
        for idx, filepath in enumerate(batch_files):
            # Parse file text
            raw_text = ""
            is_img = filepath.lower().endswith(('.png', '.jpg', '.jpeg'))
            
            if filepath.lower().endswith(".pdf"):
                from pypdf import PdfReader
                reader = PdfReader(filepath)
                for page in reader.pages:
                    raw_text += page.extract_text() + "\n"
                if not raw_text.strip():
                    raw_text = filepath # fallback to vision parsing
            elif filepath.lower().endswith(".txt"):
                with open(filepath, "r") as r_file:
                    raw_text = r_file.read()
            else:
                raw_text = filepath
                
            # Initialize state
            b_state = AegisState(raw_document_text=raw_text, current_agent="Intake")
            
            # Intake
            b_state = run_aegis_flow(b_state, state_code)
            
            # Auto-fill HITL answers for batch processing
            b_state.current_agent = "Detective"
            b_state.hitl_inputs = {
                "conservative_therapy": "Patient completed 6 weeks of conservative therapy and NSAID regimens as prescribed.",
                "prior_treatments": "Patient trial completed.",
                "emergency_symptoms": "Patient presented with severe acute emergency symptoms."
            }
            b_state = run_aegis_flow(b_state, state_code)
            
            # Litigator
            b_state.current_agent = "Litigator"
            b_state = run_aegis_flow(b_state, state_code)
            
            # Auditor Critic self correction checks
            b_state.current_agent = "Auditor"
            b_state = run_aegis_flow(b_state, state_code)
            
            results.append({
                "filename": os.path.basename(filepath),
                "patient": b_state.intake.patient_name if b_state.intake else "Unknown",
                "insurer": b_state.intake.insurer if b_state.intake else "Unknown",
                "treatment": b_state.intake.denied_treatment if b_state.intake else "Unknown",
                "audit_score": b_state.audit.score if b_state.audit else 0,
                "letter_body": b_state.draft.letter_body if b_state.draft else ""
            })
            
        # Cleanup
        shutil.rmtree(temp_dir)
        return {"success": True, "results": results}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
