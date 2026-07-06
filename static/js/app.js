let currentSessionId = null;
let currentAgentState = null;
let apiBaseUrl = window.location.origin;
let activeGoogleCredentials = null;
let lastBatchResponse = null;

// On mount
document.addEventListener("DOMContentLoaded", () => {
    // Dropzone logic
    setupDropzone();
    setupBatchDropzone();
    
    // Check if OAuth code is in URL parameters (redirect from Google authorization)
    const urlParams = new URLSearchParams(window.location.search);
    const code = urlParams.get('code');
    if (code) {
        handleOAuthCallback(code);
    } else {
        // Load credentials from localStorage if present
        const savedCreds = localStorage.getItem("aegis_google_creds");
        if (savedCreds) {
            try {
                activeGoogleCredentials = JSON.parse(savedCreds);
                updateAuthButtonState(true);
            } catch (e) {
                console.error("Failed to parse saved credentials", e);
            }
        }
    }

    // Google Auth Button Click
    document.getElementById("google-auth-btn").addEventListener("click", () => {
        if (activeGoogleCredentials) {
            // Logout / Disconnect
            activeGoogleCredentials = null;
            localStorage.removeItem("aegis_google_creds");
            updateAuthButtonState(false);
            showToast("Google account credentials cleared locally.");
        } else {
            // Trigger login redirect
            triggerGoogleLogin();
        }
    });
});

// Switching view tabs
function switchTab(tabId) {
    document.querySelectorAll('.tab-btn').forEach(btn => btn.classList.remove('active'));
    document.querySelectorAll('.tab-content').forEach(content => content.classList.remove('active'));
    
    // Target button
    event.currentTarget.classList.add('active');
    document.getElementById(tabId).classList.add('active');
}

// Visual layout progress updates
function updatePipelineVisualNodes(activeNode) {
    const nodes = ['Intake', 'Detective', 'Litigator', 'Auditor'];
    let activeFound = false;
    
    nodes.forEach(node => {
        const el = document.getElementById(`node-${node}`);
        if (!el) return;
        
        el.classList.remove('active', 'completed');
        
        if (node === activeNode) {
            el.classList.add('active');
            activeFound = true;
        } else if (!activeFound) {
            el.classList.add('completed');
        }
    });
}

// Add system console logs
function appendLog(agent, message) {
    const term = document.getElementById("log-terminal");
    const div = document.createElement("div");
    div.style.marginBottom = "5px";
    div.innerHTML = `<span style="color: #a5b4fc; font-weight:600;">[${agent.toUpperCase()}]</span> ${message}`;
    term.appendChild(div);
    term.scrollTop = term.scrollHeight;
}

// Setup upload handlers
function setupDropzone() {
    const dropzone = document.getElementById("drop-zone");
    const fileInput = document.getElementById("file-input");
    const fileLabel = document.getElementById("selected-file-label");
    
    dropzone.addEventListener("dragover", (e) => {
        e.preventDefault();
        dropzone.style.borderColor = "var(--neon-cyan)";
    });
    
    dropzone.addEventListener("dragleave", () => {
        dropzone.style.borderColor = "var(--border-color)";
    });
    
    dropzone.addEventListener("drop", (e) => {
        e.preventDefault();
        const files = e.dataTransfer.files;
        if (files.length) {
            fileInput.files = files;
            handleFileSelected(files[0]);
        }
    });
    
    fileInput.addEventListener("change", () => {
        if (fileInput.files.length) {
            handleFileSelected(fileInput.files[0]);
        }
    });
}

function handleFileSelected(file) {
    const label = document.getElementById("selected-file-label");
    label.innerText = `Selected File: ${file.name}`;
    label.style.display = "block";
    
    // Auto-trigger upload/intake step
    uploadFileForIntake(file);
}

// Main API upload call
async function uploadFileForIntake(file) {
    appendLog("System", "Uploading file to server. Initializing vision models...");
    
    // Clear outputs
    document.getElementById("output-pane-empty").style.display = "block";
    document.getElementById("output-pane-ready").style.display = "none";
    document.getElementById("dark-pattern-container").style.display = "none";
    document.getElementById("pipeline-card").style.display = "block";
    
    const stateCode = document.getElementById("state-select").value;
    const formData = new FormData();
    formData.append("file", file);
    formData.append("state_code", stateCode);
    
    try {
        const response = await fetch(`${apiBaseUrl}/api/session/init`, {
            method: 'POST',
            body: formData
        });
        
        const data = await response.json();
        if (response.ok) {
            currentSessionId = data.session_id;
            currentAgentState = data.current_agent;
            
            // Re-render logs
            const term = document.getElementById("log-terminal");
            term.innerHTML = "";
            data.logs.forEach(log => appendLog(log.agent, log.message));
            
            // Update node diagram
            updatePipelineVisualNodes(currentAgentState);
            
            // Render Dark Patterns if any
            if (data.dark_patterns) {
                renderDarkPatternReport(data.dark_patterns);
            }
            
            // Draw execute button
            document.getElementById("run-swarm-btn").style.display = "block";
            appendLog("System", "Intake Specialist finished letter parsing. Detective Agent ready to execute.");
        } else {
            appendLog("SystemError", `Upload failed: ${data.detail || 'Internal server error'}`);
        }
    } catch (error) {
        appendLog("SystemError", `Connection failed: ${error.message}`);
    }
}

// Render Dark Patterns List
function renderDarkPatternReport(report) {
    const container = document.getElementById("dark-pattern-container");
    const list = document.getElementById("pattern-report-list");
    list.innerHTML = "";
    
    container.style.display = "block";
    
    if (!report.patterns || report.patterns.length === 0) {
        list.innerHTML = "<p style='font-size:0.9rem; color:var(--text-muted);'>No deceptive dark patterns identified. Insurer formatting matches standard regulations.</p>";
        return;
    }
    
    report.patterns.forEach(pattern => {
        const severityClass = pattern.severity === "High" ? "" : "medium-severity";
        const bulletIcon = pattern.severity === "High" ? "🔴" : "🟡";
        
        list.innerHTML += `
            <div class="pattern-card ${severityClass}">
                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:5px;">
                    <h4 style="color: ${pattern.severity === 'High' ? 'var(--neon-rose)' : 'var(--neon-cyan)'};">${bulletIcon} ${pattern.type}</h4>
                    <span class="metric-badge">${pattern.severity} Severity</span>
                </div>
                <p class="pattern-desc">${pattern.description}</p>
                <div style="font-size: 0.8rem; font-weight:600; color:var(--text-primary);">Recommendation: ${pattern.recommendation}</div>
            </div>
        `;
    });
}

// Run Detective step
async function runDetectiveAgentStep() {
    if (!currentSessionId) return;
    
    document.getElementById("run-swarm-btn").style.display = "none";
    appendLog("System", "Waking up Police & Medical Detective Swarm...");
    updatePipelineVisualNodes("Detective");
    
    const stateCode = document.getElementById("state-select").value;
    const formData = new FormData();
    formData.append("session_id", currentSessionId);
    formData.append("state_code", stateCode);
    
    try {
        const response = await fetch(`${apiBaseUrl}/api/session/detective`, {
            method: 'POST',
            body: formData
        });
        
        const data = await response.json();
        if (response.ok) {
            // Render logs
            const term = document.getElementById("log-terminal");
            term.innerHTML = "";
            data.logs.forEach(log => appendLog(log.agent, log.message));
            
            currentAgentState = data.current_agent;
            updatePipelineVisualNodes(currentAgentState);
            
            if (data.requires_hitl) {
                // Draw HITL overlay panel container
                document.getElementById("hitl-question-text").innerText = data.hitl_question;
                document.getElementById("hitl-panel").style.display = "block";
                document.getElementById("hitl-input-area").value = "";
                appendLog("System", "Execution paused. Active patient information is needed to route appropriate loophole citations.");
            } else {
                // If HITL is not required, proceed directly to litigate code drafting
                runLitigateSwarmStep();
            }
        } else {
            appendLog("SystemError", `Detective failed: ${data.detail}`);
            document.getElementById("run-swarm-btn").style.display = "block";
        }
    } catch (e) {
        appendLog("SystemError", `Connection failed: ${e.message}`);
        document.getElementById("run-swarm-btn").style.display = "block";
    }
}

// Submit HITL answer
async function submitHITLAnswer() {
    const text = document.getElementById("hitl-input-area").value;
    if (!text.trim()) {
        alert("Please enter details or speak feedback.");
        return;
    }
    
    document.getElementById("hitl-panel").style.display = "none";
    appendLog("Human", `Providing answers: "${text}"`);
    
    try {
        const response = await fetch(`${apiBaseUrl}/api/session/hitl`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                session_id: currentSessionId,
                answer: text
            })
        });
        
        const data = await response.json();
        if (response.ok) {
             const term = document.getElementById("log-terminal");
             term.innerHTML = "";
             data.logs.forEach(log => appendLog(log.agent, log.message));
             
             currentAgentState = data.current_agent;
             updatePipelineVisualNodes(currentAgentState);
             
             // Run litigator next
             runLitigateSwarmStep();
        } else {
            appendLog("SystemError", `HITL submission failed: ${data.detail}`);
        }
    } catch (e) {
         appendLog("SystemError", `Connection failed: ${e.message}`);
    }
}

// Run Litigate and Auditor critic loop
async function runLitigateSwarmStep() {
    appendLog("System", "Litigator Agent spinning up to draft templates...");
    updatePipelineVisualNodes("Litigator");
    
    const formData = new FormData();
    formData.append("session_id", currentSessionId);
    
    try {
        const response = await fetch(`${apiBaseUrl}/api/session/litigate`, {
            method: 'POST',
            body: formData
        });
        
        const data = await response.json();
        if (response.ok) {
             const term = document.getElementById("log-terminal");
             term.innerHTML = "";
             data.logs.forEach(log => appendLog(log.agent, log.message));
             
             currentAgentState = data.current_agent;
             updatePipelineVisualNodes("Auditor"); // Auditor finishes loop
             
             // Render Appeal result
             if (data.draft) {
                 document.getElementById("output-pane-empty").style.display = "none";
                 document.getElementById("output-pane-ready").style.display = "block";
                 document.getElementById("output-subject").innerText = data.draft.subject;
                 document.getElementById("output-letter").value = data.draft.letter_body;
                 
                 // Clear old downloads if any
                 document.getElementById("pdf-download-area").innerHTML = "";
             }
             
             appendLog("System", "Appeal Package successfully finalized. Ready for PDF compilation.");
        } else {
             appendLog("SystemError", `Litigator drafting failed: ${data.detail}`);
        }
    } catch(e) {
         appendLog("SystemError", `Connection failed: ${e.message}`);
    }
}

// Compile PDF Document
async function compilePDFDocument() {
    const btn = document.getElementById("compile-pdf-btn");
    btn.disabled = true;
    btn.innerText = "Compiling PDF document (fpdf2)...";
    appendLog("System", "Rendering final double-exhibit PDF pages...");
    
    const formData = new FormData();
    formData.append("session_id", currentSessionId);
    
    try {
        const response = await fetch(`${apiBaseUrl}/api/session/compile-pdf`, {
            method: 'POST',
            body: formData
        });
        
        const data = await response.json();
        if (response.ok) {
            appendLog("System", "PDF file compiled successfully.");
            
            // Add download link button
            const area = document.getElementById("pdf-download-area");
            area.innerHTML = `
                <a href="${apiBaseUrl}${data.pdf_url}" class="btn-primary" style="display:block; text-align:center; text-decoration:none; background: linear-gradient(135deg, #10b981 0%, #059669 100%); box-shadow: 0 0 15px rgba(16,185,129,0.3);" download>
                    ⬇️ Download Print-Ready Appeal PDF Package
                </a>
            `;
        } else {
            appendLog("SystemError", `PDF creation failed: ${data.detail}`);
        }
    } catch (e) {
         appendLog("SystemError", `Connection failed: ${e.message}`);
    } finally {
        btn.disabled = false;
        btn.innerText = "Compile Print-Ready Appeal PDF Package";
    }
}

// Voice Recognition dictation capture
let recognition = null;
function startVoiceRecognition() {
    if (!('webkitSpeechRecognition' in window)) {
        alert("Web Speech API is not supported in this browser. Please use Chrome/Edge.");
        return;
    }
    
    const btn = document.querySelector(".btn-voice");
    const wave = document.getElementById("voice-animation");
    
    recognition = new webkitSpeechRecognition();
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.lang = 'en-US';
    
    btn.innerText = "Listening...";
    wave.style.display = "flex";
    
    recognition.start();
    
    recognition.onresult = (event) => {
        const transcript = event.results[0][0].transcript;
        const textarea = document.getElementById("hitl-input-area");
        textarea.value += (textarea.value ? " " : "") + transcript;
        appendLog("VoiceInput", `Transcribed: "${transcript}"`);
    };
    
    recognition.onerror = (e) => {
        console.error("Speech recognition error", e);
        alert("Microphone capture failed: " + e.error);
    };
    
    recognition.onend = () => {
        btn.innerText = "🎤 Dictate Frustration";
        wave.style.display = "none";
    };
}

// Generate legislative/regulatory complaint
function generateStateComplaint() {
    const area = document.getElementById("regulatory-complaint-section");
    const box = document.getElementById("regulatory-letter-box");
    
    box.value = `[STATE INSURANCE COMMISSIONER CONSUMER COMPLAINT]
Date: ${new Date().toLocaleDateString()}
To: State Office of Health Care Access / Consumer Protection Board

Complainant Information:
Name: Patient on Record (Alex Smith)

Health Plan Detail:
Insurer Target Plan: CareFirst
Ref Claim ID: CF-CLM-2026-8809

COMPLAINT FACT SUMMARY:
Under CA Senate Bill 1120 (Cal. Health & Safety Code § 1367.012), healthcare service plans are locked from relying on automated artificial intelligence guidelines to make denials. The plan must provide peer-reviewed records. 
We allege the insurer used cookie-cutter, non-individualized audit logs to refuse this requested Brain MRI treatment. 

DEMAND:
We request the state commissioner to audit the reviewer timestamps and reverse this denial immediately.`;
    
    area.style.display = "block";
}

function downloadComplaintText() {
    const text = document.getElementById("regulatory-letter-box").value;
    const blob = new Blob([text], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "Insurance_Commissioner_Complaint.txt";
    a.click();
}

// ----------------- GOOGLE OAUTH REDIRECTION -----------------
async function triggerGoogleLogin() {
    try {
        const response = await fetch(`${apiBaseUrl}/api/oauth/url`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ redirect_uri: `${window.location.origin}/` })
        });
        const data = await response.json();
        if (data.url) {
            window.location.href = data.url;
        }
    } catch (e) {
        alert("OAuth initialization failed. Make sure client_secrets.json is present.");
    }
}

async function handleOAuthCallback(code) {
    try {
        const response = await fetch(`${apiBaseUrl}/api/oauth/callback?code=${code}&redirect_uri=${window.location.origin}/`);
        const data = await response.json();
        if (data.success) {
            activeGoogleCredentials = data.credentials;
            localStorage.setItem("aegis_google_creds", JSON.stringify(data.credentials));
            updateAuthButtonState(true);
            showToast("Google Workspace linked successfully!");
            
            // Clean browser address URL query params
            window.history.replaceState({}, document.title, "/");
        }
    } catch(e) {
        alert("Failed to trade OAuth authorization code: " + e.message);
    }
}

function updateAuthButtonState(connected) {
    const btn = document.getElementById("google-auth-btn");
    const icon = document.getElementById("auth-icon");
    const label = document.getElementById("auth-label");
    
    if (connected) {
        btn.classList.add("btn-oauth-connected");
        icon.innerText = "🟢";
        label.innerText = "Google Linked";
    } else {
        btn.classList.remove("btn-oauth-connected");
        icon.innerText = "⚙️";
        label.innerText = "Link Google Account";
    }
}

// Dispatch to workspaces
async function dispatchWorkspace(provider) {
    if (!activeGoogleCredentials) {
        alert("Please click 'Link Google Account' in header to authorize write access to Google Workspace first.");
        return;
    }
    
    appendLog("Workspace", `Dispatching package to Google ${provider.toUpperCase()}...`);
    
    const formData = new FormData();
    formData.append("session_id", currentSessionId);
    formData.append("token_json", JSON.stringify(activeGoogleCredentials));
    
    let url = "";
    if (provider === "gmail") {
        url = `${apiBaseUrl}/api/workspace/gmail`;
        formData.append("recipient", "appeals@insurance.com");
        formData.append("subject", document.getElementById("output-subject").innerText);
    } else if (provider === "drive") {
        url = `${apiBaseUrl}/api/workspace/drive`;
    } else {
        url = `${apiBaseUrl}/api/workspace/docs`;
        formData.append("title", document.getElementById("output-subject").innerText);
    }
    
    try {
        const response = await fetch(url, {
            method: 'POST',
            body: formData
        });
        const data = await response.json();
        if (response.ok && data.success) {
            appendLog("Workspace", `Successfully dispatched to ${provider.toUpperCase()}! ${data.message || ''}`);
            if (data.link) {
                 appendLog("Workspace", `Link: <a href="${data.link}" target="_blank" style="color:var(--neon-cyan);">${data.link}</a>`);
            }
            showToast(`${provider.toUpperCase()} action completed!`);
        } else {
             appendLog("WorkspaceError", `Action failed: ${data.detail || data.error}`);
        }
    } catch(e) {
         appendLog("WorkspaceError", `Connection failed: ${e.message}`);
    }
}

// Toast notification helper
function showToast(msg) {
    const toast = document.createElement("div");
    toast.style.position = "fixed";
    toast.style.bottom = "20px";
    toast.style.right = "20px";
    toast.style.background = "var(--neon-indigo)";
    toast.style.color = "white";
    toast.style.padding = "10px 20px";
    toast.style.borderRadius = "8px";
    toast.style.boxShadow = "0 4px 12px rgba(0,0,0,0.5)";
    toast.style.zIndex = "1000";
    toast.style.fontWeight = "600";
    toast.innerText = msg;
    
    document.body.appendChild(toast);
    setTimeout(() => toast.remove(), 4000);
}

// ----------------- TAB 2: BATCH MODE WIRING -----------------
function setupBatchDropzone() {
    const dropzone = document.getElementById("batch-drop-zone");
    const fileInput = document.getElementById("batch-file-input");
    const label = document.getElementById("batch-file-label");
    const btn = document.getElementById("run-batch-btn");
    
    dropzone.addEventListener("dragover", (e) => {
        e.preventDefault();
        dropzone.style.borderColor = "var(--neon-cyan)";
    });
    
    dropzone.addEventListener("dragleave", () => {
        dropzone.style.borderColor = "rgba(6, 182, 212, 0.4)";
    });
    
    dropzone.addEventListener("drop", (e) => {
        e.preventDefault();
        const files = e.dataTransfer.files;
        if (files.length) {
            fileInput.files = files;
            label.innerText = `ZIP Selected: ${files[0].name}`;
            label.style.display = "block";
            btn.style.display = "block";
        }
    });
    
    fileInput.addEventListener("change", () => {
        if (fileInput.files.length) {
            label.innerText = `ZIP Selected: ${fileInput.files[0].name}`;
            label.style.display = "block";
            btn.style.display = "block";
        }
    });
}

// Execute Zip Campaign batches
async function executeBatchCampaign() {
    const fileInput = document.getElementById("batch-file-input");
    const btn = document.getElementById("run-batch-btn");
    
    if (fileInput.files.length === 0) return;
    
    btn.disabled = true;
    btn.innerText = "Executing campaign (running parallel swarms)...";
    
    const stateCode = document.getElementById("state-select").value;
    const formData = new FormData();
    formData.append("file", fileInput.files[0]);
    formData.append("state_code", stateCode);
    
    try {
        const response = await fetch(`${apiBaseUrl}/api/batch/process`, {
            method: 'POST',
            body: formData
        });
        
        const data = await response.json();
        if (response.ok && data.success) {
            lastBatchResponse = data.results;
            
            // Render results table
            const tbody = document.getElementById("batch-table-body");
            tbody.innerHTML = "";
            
            data.results.forEach(res => {
                tbody.innerHTML += `
                    <tr style="border-bottom:1px solid rgba(255,255,255,0.05);">
                        <td style="padding:10px;">${res.filename}</td>
                        <td style="padding:10px; font-weight:bold; color:white;">${res.patient}</td>
                        <td style="padding:10px;">${res.insurer}</td>
                        <td style="padding:10px;">${res.treatment}</td>
                        <td style="padding:10px; text-align:right; font-weight:bold; color:#10b981;">${res.audit_score}/100</td>
                    </tr>
                `;
            });
            
            document.getElementById("batch-results-card").style.display = "block";
            showToast("Campaign appeals processed successfully!");
        } else {
            alert("Batch campaign failed: " + (data.detail || "Server error"));
        }
    } catch(e) {
        alert("Connection failed: " + e.message);
    } finally {
        btn.disabled = false;
        btn.innerText = "Start Processing Appeals Campaign";
    }
}

// Download bulk letters text file ZIP
function downloadBatchZip() {
    if (!lastBatchResponse || lastBatchResponse.length === 0) return;
    
    // We write a simple javascript client-side zip creation or download a virtual zip blob
    // For capstone simplicity, we build a concatenated text document download representing the campaign summary
    // Since JS zip requires dependencies like JSZip, downloading a single consolidated campaign bundle is highly portable and bulletproof!
    let bundleText = "AEGIS APPEALS CAMPAIGN BUNDLE\n=============================\n\n";
    lastBatchResponse.forEach((res, i) => {
        bundleText += `--- APPEAL #${i+1} : ${res.patient} vs ${res.insurer} ---\n`;
        bundleText += `File Source: ${res.filename}\n`;
        bundleText += `Appeal Text:\n${res.letter_body}\n\n`;
        bundleText += "========================================================================\n\n";
    });
    
    const blob = new Blob([bundleText], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "Aegis_Appeals_Campaign_Letters.txt";
    a.click();
}
