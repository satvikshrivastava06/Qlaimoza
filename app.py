import os
import zipfile
import tempfile
import shutil
from datetime import datetime
import streamlit as st
import streamlit.components.v1 as components
from PIL import Image

# Import configurations & tools
import config
from agents.schemas import AegisState, IntakeResult
from agents.orchestrator import run_aegis_flow
from tools.google_oauth import get_authorization_url, handle_oauth_callback, get_google_credentials
from tools.dark_pattern_detector import detect_dark_patterns
from tools.pdf_generator import generate_appeal_pdf
from tools.gmail_tool import draft_appeal_email
from tools.drive_tool import upload_to_drive
from tools.docs_tool import create_appeal_doc

# Set page config
st.set_page_config(
    page_title="Aegis: Autonomous Appeal Swarm",
    page_icon="🛡️",
    layout="wide",
    initial_sidebar_state="expanded"
)

# Custom Styling for modern premium feel
st.markdown("""
    <style>
        @import url('https://fonts.googleapis.com/css2?family=Inter:wght@300;400;600;700&display=swap');
        
        .main {
            font-family: 'Inter', sans-serif;
            background-color: #F8FAFC;
        }
        h1, h2, h3 {
            color: #0F172A;
            font-weight: 700;
        }
        .aegis-header {
            background: linear-gradient(135deg, #1E1B4B 0%, #312E81 100%);
            padding: 2.5rem;
            border-radius: 12px;
            color: white;
            margin-bottom: 2rem;
            box-shadow: 0 4px 6px -1px rgb(0 0 0 / 0.1), 0 2px 4px -2px rgb(0 0 0 / 0.1);
        }
        .aegis-title {
            font-weight: 700 !important;
            font-size: 2.5rem !important;
            margin-bottom: 0.5rem !important;
            color: #FFFFFF !important;
            letter-spacing: -0.05em;
        }
        .aegis-subtitle {
            font-weight: 300;
            color: #E2E8F0;
            font-size: 1.1rem;
        }
        .agent-card {
            background-color: white;
            border-radius: 8px;
            padding: 1.2rem;
            margin-bottom: 1rem;
            border-left: 5px solid #6366F1;
            box-shadow: 0 1px 3px 0 rgb(0 0 0 / 0.1);
        }
        .log-box {
            background-color: #0F172A;
            color: #38BDF8;
            font-family: 'Courier New', Courier, monospace;
            padding: 1rem;
            border-radius: 6px;
            max-height: 250px;
            overflow-y: auto;
            margin-bottom: 1.5rem;
        }
        .dark-pattern-card {
            background-color: #FFFBEB;
            border-left: 5px solid #F59E0B;
            padding: 1rem;
            border-radius: 6px;
            margin-bottom: 0.75rem;
        }
        .metric-badge {
            background-color: #EEF2F6;
            color: #475569;
            padding: 0.25rem 0.6rem;
            border-radius: 9999px;
            font-size: 0.75rem;
            font-weight: 600;
        }
    </style>
""", unsafe_allow_html=True)

# ----------------- SESSION STATE LOGIC -----------------
if 'aegis_state' not in st.session_state:
    st.session_state.aegis_state = None
if 'processed_file' not in st.session_state:
    st.session_state.processed_file = None
if 'dark_patterns_report' not in st.session_state:
    st.session_state.dark_patterns_report = None
if 'appeal_pdf_path' not in st.session_state:
    st.session_state.appeal_pdf_path = None
if 'is_authenticated' not in st.session_state:
    st.session_state.is_authenticated = False
if 'batch_results' not in st.session_state:
    st.session_state.batch_results = []
if 'state_selection' not in st.session_state:
    st.session_state.state_selection = "CA"

# Determine local Redirect URI for Google OAuth Callback
# Default to localhost if running in typical Streamlit environment
redirect_uri = "http://localhost:8501/"

# Check query parameters for OAuth redirect code
if 'code' in st.query_params:
    code = st.query_params['code']
    try:
        handle_oauth_callback(code, redirect_uri)
        # Clear query parameters once exchanged to avoid reuse error on reload
        st.query_params.clear()
        st.toast("🛡️ Google Workspace authorized successfully!", icon="✅")
    except Exception as e:
        st.error(f"Google OAuth connection failed: {e}")

# ----------------- SIDEBAR -----------------
with st.sidebar:
    st.image("https://images.unsplash.com/photo-1589829545856-d10d557cf95f?auto=format&fit=crop&q=80&w=400", use_container_width=True, caption="Aegis: Standing between patients and corporate AI")
    st.title("🛡️ Aegis Command Center")
    st.markdown("Automated patient appeal workflows.")
    
    st.markdown("---")
    st.subheader("📍 Jurisdiction Select")
    selected_state = st.selectbox(
        "Patient Location (States impose custom laws):",
        ["CA", "TX", "NY", "FL", "IL"],
        index=0
    )
    st.session_state.state_selection = selected_state
    
    st.markdown("---")
    st.subheader("🔐 Google Workspace Auth")
    creds = get_google_credentials()
    
    if creds and st.session_state.get('is_authenticated'):
        st.success("Authenticated with Google!")
        if st.button("Disconnect OAuth"):
            st.session_state.is_authenticated = False
            if 'google_credentials' in st.session_state:
                del st.session_state['google_credentials']
            st.rerun()
    else:
        st.warning("Running in limited Demo Mode (Local Output Only)")
        try:
            auth_url = get_authorization_url(redirect_uri)
            st.markdown(f'''
                <a href="{auth_url}" target="_self" style="text-decoration:none;">
                    <div style="background-color:#E2E8F0; color:#1E293B; border-radius:6px; text-align:center; padding:8px; font-weight:bold; cursor:pointer; border:1px solid #CBD5E1;">
                        Link Google Account
                    </div>
                </a>
            ''', unsafe_allow_html=True)
            st.caption("Sign in with Google to enable automatic draft emailing, drive uploading, and Google Docs rendering.")
        except Exception as e:
            st.error(f"OAuth initialization offline: {e}")
            
    st.markdown("---")
    st.caption("Aegis Swarm v2.6.0 | Google Capstone Project")

# ----------------- MAIN VIEW -----------------
st.markdown("""
    <div class="aegis-header">
        <h1 class="aegis-title">🛡️ AEGIS: APPEALS SWARM</h1>
        <p class="aegis-subtitle">An Autonomous Multi-Agent legal defense swarm designed to dismantle automated insurance claim denials in seconds.</p>
    </div>
""", unsafe_allow_html=True)

# Tabs: Single Appeal vs Provider Batch Mode
tab1, tab2 = st.tabs(["📄 Single Denial Appeal", "🗂️ Provider Batch Mode (Hospital billing)"])

# ----------------- TAB 1: SINGLE DENIAL -----------------
with tab1:
    col_left, col_right = st.columns([1, 1.1])
    
    with col_left:
        st.subheader("📤 Step 1: Upload Denial Letter")
        uploaded_file = st.file_uploader(
            "Upload PNG, JPG, or PDF file of your health insurance claim denial letter:",
            type=["png", "jpg", "jpeg", "pdf"],
            key="single_uploader"
        )
        
        # Action area if file uploaded
        if uploaded_file:
            # Check if this is a new file
            if st.session_state.processed_file != uploaded_file.name:
                st.session_state.processed_file = uploaded_file.name
                
                # Write to temp folder to act as local file
                temp_filename = f"temp_{uploaded_file.name}"
                with open(temp_filename, "wb") as f:
                    f.write(uploaded_file.getbuffer())
                
                # Perform Dark Pattern Audit (Gemini Vision)
                with st.spinner("Intelligent design auditor scanning layout for dark patterns..."):
                    st.session_state.dark_patterns_report = detect_dark_patterns(temp_filename)
                
                # Setup initial Swarm State
                raw_contents = ""
                if uploaded_file.name.endswith(".pdf"):
                    # Use PyPDF for pure python extraction
                    from pypdf import PdfReader
                    reader = PdfReader(temp_filename)
                    for page in reader.pages:
                        raw_contents += page.extract_text() + "\n"
                    # Fallback to file name if OCR needed or empty
                    if not raw_contents.strip():
                        raw_contents = temp_filename
                else:
                    raw_contents = temp_filename # Pass file path directly for vision model
                
                st.session_state.aegis_state = AegisState(
                    raw_document_text=raw_contents,
                    current_agent="Intake"
                )
                
                # Clean up temp page file if text extracted
                if not raw_contents.endswith((".png", ".jpg", ".jpeg", ".pdf")):
                    if os.path.exists(temp_filename):
                        os.remove(temp_filename)
            
            # Show Dark Pattern Visual Report
            if st.session_state.dark_patterns_report:
                report = st.session_state.dark_patterns_report
                st.info(f"🚨 **Visual Audit Complete**: Deception Severity Score: **{report.get('score', 0)}/100**")
                
                with st.expander("🔍 View Visual Dark Pattern Report"):
                    for pattern in report.get("patterns", []):
                        severity_color = "🔴" if pattern.get("severity") == "High" else "🟡"
                        st.markdown(f"""
                            <div class="aegis-card" style="border-left-color: {'#EF4444' if pattern.get('severity') == 'High' else '#F59E0B'}">
                                <strong>{severity_color} {pattern.get('type')} [{pattern.get('severity')} Severity]</strong><br/>
                                <p style="font-size:0.9rem; color:#475569; margin: 4px 0;">{pattern.get('description')}</p>
                                <span style="font-size:0.75rem; background-color:#F1F5F9; padding:2px 6px; border-radius:4px; font-weight:600;">Recommendation: {pattern.get('recommendation')}</span>
                            </div>
                        """, unsafe_allow_html=True)
            
            st.markdown("---")
            st.subheader("🏃 Step 2: Run Appeals Swarm")
            
            # Control Loops for Swarm
            state = st.session_state.aegis_state
            
            if state:
                # Live status dashboard
                st.write("**Active Agents Dashboard**:")
                
                # Real-time state indicators
                status_intake = "🟣 Inactive"
                status_detective = "🟣 Inactive"
                status_litigator = "🟣 Inactive"
                status_auditor = "🟣 Inactive"
                
                if state.current_agent == "Intake":
                    status_intake = "🔵 Thinking (Vision)"
                elif state.current_agent == "Detective":
                    status_intake = "🟢 Complete"
                    status_detective = "🔵 Investigating (RAG)"
                elif state.current_agent == "Litigator":
                    status_intake = "🟢 Complete"
                    status_detective = "🟢 Complete"
                    status_litigator = "🔵 Drafting (Contracts)"
                elif state.current_agent == "Auditor":
                    status_intake = "🟢 Complete"
                    status_detective = "🟢 Complete"
                    status_litigator = "🟢 Complete"
                    status_auditor = "🔴 Reviewing (Actor-Critic)"
                elif state.finalized:
                    status_intake = "🟢 Complete"
                    status_detective = "🟢 Complete"
                    status_litigator = "🟢 Complete"
                    status_auditor = "🟢 Approved & Completed"

                col_a, col_b = st.columns(2)
                with col_a:
                    st.write(f"- **Intake Specialist Agent**: {status_intake}")
                    st.write(f"- **Policy & Medical Detective Agent**: {status_detective}")
                with col_b:
                    st.write(f"- **The Litigator Agent**: {status_litigator}")
                    st.write(f"- **Clinical Critic Auditor Agent**: {status_auditor}")
                
                # Active processing button
                if not state.finalized and not state.investigation or (state.investigation and not state.investigation.requires_hitl and not state.finalized):
                    if st.button("Resume/Execute Swarm Work", type="primary"):
                        with st.spinner("Agents discussing strategies..."):
                            st.session_state.aegis_state = run_aegis_flow(state, st.session_state.state_selection)
                        st.rerun()
                
                # Display console logs
                if state.logs:
                    with st.expander("💻 Review Multi-Agent Communication Stream", expanded=True):
                        log_html = "<div class='log-box'>"
                        for log in state.logs:
                            log_html += f"[{log.get('agent', '').upper()}] {log.get('message', '')}<br/>"
                        log_html += "</div>"
                        st.markdown(log_html, unsafe_allow_html=True)
                
                # Human-In-The-Loop Panel
                if state.investigation and state.investigation.requires_hitl and not state.finalized:
                    st.markdown("""
                        <div style="background-color: #FFF5F5; border-left: 5px solid #F87171; padding: 1.25rem; border-radius: 6px; margin: 1rem 0;">
                            <h4 style="color:#B91C1C; margin:0 0 8px 0;">🚨 Action Required: Legal Swarm Paused</h4>
                            <p style="font-size:0.95rem; color:#7F1D1D; font-weight:600; margin-bottom:8px;">Reason: The Detective Agent identified a policy loophole but needs user verification.</p>
                        </div>
                    """, unsafe_allow_html=True)
                    
                    st.write(f"**Question**: {state.investigation.hitl_question}")
                    
                    # Voice input utility
                    st.markdown("**Voice Recognition Tool**:")
                    components.html("""
                        <div style="font-family: sans-serif; display: flex; align-items: center; gap: 10px;">
                            <button id="mic-btn" style="background-color: #EF4444; color: white; border: none; padding: 8px 14px; border-radius: 4px; cursor: pointer; font-weight: bold; font-size: 13px;">
                                🎤 Record Frustration
                            </button>
                            <span id="mic-status" style="font-size: 12px; color: #475569;">Ready</span>
                        </div>
                        <script>
                            const btn = document.getElementById('mic-btn');
                            const status = document.getElementById('mic-status');
                            if (!('webkitSpeechRecognition' in window)) {
                                status.innerText = "Browser Speech API not supported";
                                btn.disabled = true;
                            } else {
                                const recognition = new webkitSpeechRecognition();
                                recognition.continuous = false;
                                recognition.interimResults = false;
                                recognition.lang = 'en-US';
                                
                                btn.onclick = () => {
                                    status.innerText = "Listening closely...";
                                    recognition.start();
                                };
                                recognition.onresult = (event) => {
                                    const transcript = event.results[0][0].transcript;
                                    status.innerText = "Transcribed!";
                                    navigator.clipboard.writeText(transcript);
                                    alert("Voice input copied to clipboard: '" + transcript + "'. Click text field and paste (Ctrl+V) to answer.");
                                    status.innerText = "Copied to clipboard.";
                                };
                                recognition.onerror = (e) => { status.innerText = "Error: " + e.error; };
                            }
                        </script>
                    """, height=35)
                    st.caption("Click 'Record Frustration', speak, and then paste the text directly into the field below.")
                    
                    # Text answers field
                    hitl_answer = st.text_area("Provide details here:", placeholder="Type your answer, or paste your dictated voice transcript here.")
                    
                    if st.button("Submit to Swarm"):
                        if hitl_answer.strip():
                            # Save answers
                            state.hitl_inputs["conservative_therapy"] = hitl_answer
                            state.hitl_inputs["prior_treatments"] = hitl_answer
                            state.hitl_inputs["emergency_symptoms"] = hitl_answer
                            
                            # Clear requirements
                            state.investigation.requires_hitl = False
                            
                            # Log return
                            state.logs.append({
                                "agent": "Human",
                                "message": f"Submitted information: '{hitl_answer}'"
                            })
                            # Trigger processing to next step
                            with st.spinner("Resuming Swarm process..."):
                                st.session_state.aegis_state = run_aegis_flow(state, st.session_state.state_selection)
                            st.rerun()
                        else:
                            st.error("Please enter a response to resume the swarm.")

    with col_right:
        st.subheader("📑 Step 3: Appeal Package Output")
        
        # Check if appeal is finalized
        state = st.session_state.aegis_state
        if state and state.finalized and state.draft:
            st.success("🎉 Appeal Package generated successfully!")
            
            st.markdown(f"**Appeal Subject**: `{state.draft.subject}`")
            
            # Generated Letter body tab and Regulatory tab
            letter_body = state.draft.letter_body
            st.text_area("Generated Appeals Letter:", value=letter_body, height=350)
            
            # Build PDF appeal file
            if st.button("Compile Print-Ready Appeal PDF Package", type="primary"):
                # Prepare data format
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
                st.session_state.appeal_pdf_path = pdf_path
                st.success(f"PDF Appeal created at: `{pdf_path}`")
            
            # PDF Download link
            if st.session_state.appeal_pdf_path:
                with open(st.session_state.appeal_pdf_path, "rb") as f:
                    pdf_bytes = f.read()
                st.download_button(
                    label="⬇️ Download Print-Ready Appeal PDF Package",
                    data=pdf_bytes,
                    file_name=os.path.basename(st.session_state.appeal_pdf_path),
                    mime="application/pdf"
                )
                
            st.markdown("---")
            st.subheader("📮 Step 4: Dispatch Package")
            
            # Sub-columns for Gmail/Drive/Docs dispatch
            act_col1, act_col2, act_col3 = st.columns(3)
            
            with act_col1:
                if st.button("📧 Send via Gmail"):
                    email_body = f"Please find attached the official appeal package for Patient {state.intake.patient_name}.\n\n{letter_body}"
                    res = draft_appeal_email("appeals@insurance.com", state.draft.subject, email_body, st.session_state.appeal_pdf_path)
                    if res.get("success"):
                        st.success("Draft created!")
                        st.info(res.get("message"))
                    else:
                        st.error(res.get("error"))
                        
            with act_col2:
                if st.button("📂 Archive in Drive"):
                    if st.session_state.appeal_pdf_path:
                        res = upload_to_drive(st.session_state.appeal_pdf_path)
                        if res.get("success"):
                            st.success("Uploaded!")
                            if res.get("link"):
                                st.markdown(f"[View in Drive]({res.get('link')})")
                            else:
                                st.info(res.get("message"))
                        else:
                            st.error(res.get("error"))
                    else:
                        st.error("Please render PDF first.")
                        
            with act_col3:
                if st.button("📝 Create Google Doc"):
                    res = create_appeal_doc(state.draft.subject, letter_body)
                    if res.get("success"):
                        st.success("Google Doc created!")
                        if res.get("link"):
                            st.markdown(f"[Edit Google Doc]({res.get('link')})")
                        else:
                            st.info(res.get("message"))
                    else:
                        st.error(res.get("error"))
                        
            st.write("---")
            if st.button("⚖️ Generate Regulatory Complaint"):
                # Render regulatory template
                from jinja2 import Template
                with open("templates/regulatory_complaint.j2", "r") as f:
                    tpl = Template(f.read())
                
                complaint_output = tpl.render(
                    datetime_now=datetime.now().strftime("%m/%d/%Y"),
                    state_jurisdiction=st.session_state.state_selection,
                    patient_name=state.intake.patient_name,
                    insurer=state.intake.insurer,
                    policy_number=state.intake.policy_number,
                    claim_id=state.intake.claim_id,
                    denied_treatment=state.intake.denied_treatment
                )
                
                st.caption("State regulator draft report:")
                st.text_area("Insurance Commissioner Complaint Letter:", value=complaint_output, height=250)
                
                # Enable download
                st.download_button(
                    label="⬇️ Download Complaint Form (.txt)",
                    data=complaint_output,
                    file_name=f"Regulatory_Complaint_{state.intake.patient_name.replace(' ', '_')}.txt",
                    mime="text/plain"
                )

        else:
            st.info("The appeal letter output will be shown here once the multi-agent swarm finishes its investigation loop.")

# ----------------- TAB 2: BATCH MODE -----------------
with tab2:
    st.subheader("🗂️ Hospital Provider Batch Ingestion")
    st.write("Hospital billing departments deal with thousands of claim denials daily. Aegis allows you to drag-and-drop a zip archive containing multiple denial letters, running parallelized audits and appeal letter draft batches.")
    
    uploaded_zip = st.file_uploader(
        "Upload a ZIP archive containing multiple claim denial letter PDF/images:",
        type=["zip"]
    )
    
    if uploaded_zip:
        if st.button("Process Batch Appeals Campaign", type="primary"):
            # Unpack ZIP
            temp_dir = tempfile.mkdtemp()
            zip_path = os.path.join(temp_dir, "batch.zip")
            with open(zip_path, "wb") as f:
                f.write(uploaded_zip.getbuffer())
                
            with zipfile.ZipFile(zip_path, "r") as zip_ref:
                zip_ref.extractall(temp_dir)
                
            # Scan files
            batch_files = []
            for root, dirs, files in os.walk(temp_dir):
                for f in files:
                    if f.lower().endswith(('.png', '.jpg', '.jpeg', '.pdf', '.txt')) and not f.startswith("temp_") and not f.startswith("batch.zip"):
                        batch_files.append(os.path.join(root, f))
            
            st.write(f"Found {len(batch_files)} target denial letters in zip. Processing...")
            
            st.session_state.batch_results = []
            
            progress_bar = st.progress(0)
            
            for idx, filepath in enumerate(batch_files):
                st.write(f"Processing File [{idx+1}/{len(batch_files)}]: `{os.path.basename(filepath)}`...")
                
                # Single state flow (Skipping HITL pausing in batch mode to avoid UI locks, resolving gaps using default templates)
                raw_text = ""
                is_img = filepath.lower().endswith(('.png', '.jpg', '.jpeg'))
                
                if filepath.lower().endswith(".pdf"):
                    from pypdf import PdfReader
                    reader = PdfReader(filepath)
                    for page in reader.pages:
                        raw_text += page.extract_text() + "\n"
                    if not raw_text.strip():
                        raw_text = filepath # fallback to image vision path
                elif filepath.lower().endswith(".txt"):
                    with open(filepath, "r") as r_file:
                        raw_text = r_file.read()
                else:
                    raw_text = filepath
                    
                # Run swarmed flow
                try:
                    # Initialize state
                    b_state = AegisState(raw_document_text=raw_text, current_agent="Intake")
                    
                    # Intake
                    b_state = run_aegis_flow(b_state, st.session_state.state_selection)
                    
                    # Detective
                    b_state.current_agent = "Detective"
                    # Default mock conservative therapy response for batch execution to proceed without pausing
                    b_state.hitl_inputs = {
                        "conservative_therapy": "Patient completed 6 weeks of conservative therapy and NSAID regimens as prescribed.",
                        "prior_treatments": "Patient trial completed.",
                        "emergency_symptoms": "Patient presented with severe acute emergency symptoms."
                    }
                    b_state = run_aegis_flow(b_state, st.session_state.state_selection)
                    
                    # Litigator
                    b_state.current_agent = "Litigator"
                    b_state = run_aegis_flow(b_state, st.session_state.state_selection)
                    
                    # Auditor
                    b_state.current_agent = "Auditor"
                    b_state = run_aegis_flow(b_state, st.session_state.state_selection)
                    
                    st.session_state.batch_results.append({
                        "filename": os.path.basename(filepath),
                        "patient": b_state.intake.patient_name if b_state.intake else "Unknown",
                        "insurer": b_state.intake.insurer if b_state.intake else "Unknown",
                        "treatment": b_state.intake.denied_treatment if b_state.intake else "Unknown",
                        "audit_score": b_state.audit.score if b_state.audit else 0,
                        "state": b_state
                    })
                except Exception as e:
                    st.error(f"Failed to process {os.path.basename(filepath)}: {e}")
                    
                progress_bar.progress((idx + 1) / len(batch_files))
                
            # Clean up temp files
            shutil.rmtree(temp_dir)
            st.success("Batch campaign processing completed!")
            
    # Show batch campaign details
    if st.session_state.batch_results:
        st.markdown("### 📊 Appeals Campaign Dashboard")
        
        # Display aggregated report table
        table_rows = []
        for res in st.session_state.batch_results:
            table_rows.append({
                "Filename": res["filename"],
                "Patient Name": res["patient"],
                "Health Plan": res["insurer"],
                "Procedure/Service": res["treatment"],
                "Audit Quality Score": f"{res['audit_score']}/100"
            })
        st.table(table_rows)
        
        # Bulk action downloads
        st.markdown("#### 📂 Export Campaign Packages")
        
        # We can pack all generated letters into one download ZIP!
        temp_zip_dir = tempfile.mkdtemp()
        campaign_zip_path = os.path.join(temp_zip_dir, "Aegis_Appeal_Campaign.zip")
        
        with zipfile.ZipFile(campaign_zip_path, "w") as campaign_zip:
            for idx, res in enumerate(st.session_state.batch_results):
                letter_text = res["state"].draft.letter_body if res["state"].draft else "Empty Letter"
                clean_pat = res["patient"].replace(" ", "_")
                filename = f"Appeal_{clean_pat}_{idx+1}.txt"
                filepath = os.path.join(temp_zip_dir, filename)
                with open(filepath, "w") as lf:
                    lf.write(letter_text)
                campaign_zip.write(filepath, arcname=filename)
                
        with open(campaign_zip_path, "rb") as zf:
            zip_bytes = zf.read()
            
        st.download_button(
            label="⬇️ Download Campaign ZIP (All Appeal Letters)",
            data=zip_bytes,
            file_name="Aegis_Appeal_Campaign_Letters.zip",
            mime="application/zip"
        )
        
        shutil.rmtree(temp_zip_dir)
