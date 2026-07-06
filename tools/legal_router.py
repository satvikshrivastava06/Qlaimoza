import sqlite3
import os

DB_PATH = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', 'data', 'aegis.db'))

def route_jurisdiction(plan_type: str, state: str):
    """
    Deduce the governing legal framework based on plan type and geographic state,
    and query the SQLite database for citations and boilerplate arguments.
    """
    if not os.path.exists(DB_PATH):
        return {"error": "Database not found."}
    
    conn = sqlite3.connect(DB_PATH)
    cursor = conn.cursor()
    
    # Determine search keys based on plan type and state
    state = state.strip().upper()
    plan_type_lower = plan_type.lower()
    
    frameworks = []
    
    # Rule 1: California State Regulation (SB 1120)
    # Applies if state is CA and it is state-regulated or NOT explicitly self-insured corporate ERISA
    if state in ["CA", "CALIFORNIA"]:
        cursor.execute("SELECT name, citation, description, boilerplate_argument FROM legal_frameworks WHERE name LIKE '%SB 1120%'")
        row = cursor.fetchone()
        if row:
            frameworks.append({
                "name": row[0],
                "citation": row[1],
                "description": row[2],
                "boilerplate_argument": row[3]
            })

    # Rule 2: ERISA (Employer Group Plans)
    # Most corporate employer plans are governed by ERISA, unless they are government or church plans.
    if "employer" in plan_type_lower or "group" in plan_type_lower or "corporate" in plan_type_lower or "erisa" in plan_type_lower:
        cursor.execute("SELECT name, citation, description, boilerplate_argument FROM legal_frameworks WHERE name LIKE '%ERISA%'")
        row = cursor.fetchone()
        if row:
            frameworks.append({
                "name": row[0],
                "citation": row[1],
                "description": row[2],
                "boilerplate_argument": row[3]
            })

    # Rule 3: emergency visit
    # (can be linked to standard check in case detective suspects ER claim)
    # Let's pull ER guidelines too if requested
    
    conn.close()
    
    if not frameworks:
        # Fallback to general ERISA description or default administrative request
        return {
            "name": "General Administrative Review",
            "citation": "Standard Internal Appeals Guidelines",
            "description": "General claim review standards requiring prompt check of coverage and full access to internal guidelines.",
            "boilerplate_argument": "We demand a full and fair review of this claim denial and require copies of all documents, policies, internal logs, and clinical guidelines used to make this determination, within 30 days."
        }
        
    return frameworks

if __name__ == '__main__':
    # Dry run
    import json
    print(json.dumps(route_jurisdiction("Employer Group Plan", "CA"), indent=2))
