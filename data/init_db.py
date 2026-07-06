import json
import sqlite3
import os

def init_db():
    db_path = os.path.join(os.path.dirname(__file__), 'aegis.db')
    print(f"Initializing database at: {db_path}")
    
    conn = sqlite3.connect(db_path)
    cursor = conn.cursor()
    
    # Create policies table
    cursor.execute('''
    CREATE TABLE IF NOT EXISTS policies (
        id INTEGER PRIMARY KEY,
        insurer TEXT NOT NULL,
        policy_name TEXT NOT NULL,
        policy_code TEXT NOT NULL,
        criteria TEXT NOT NULL,
        appeal_timeline_days INTEGER NOT NULL,
        requires_prior_auth INTEGER NOT NULL
    )
    ''')
    
    # Create medical codes table
    cursor.execute('''
    CREATE TABLE IF NOT EXISTS medical_codes (
        code TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        description TEXT NOT NULL,
        category TEXT NOT NULL
    )
    ''')
    
    # Create legal frameworks table
    cursor.execute('''
    CREATE TABLE IF NOT EXISTS legal_frameworks (
        id INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        scope TEXT NOT NULL,
        plan_type TEXT NOT NULL,
        citation TEXT NOT NULL,
        description TEXT NOT NULL,
        boilerplate_argument TEXT NOT NULL
    )
    ''')
    
    # Load policies
    policies_file = os.path.join(os.path.dirname(__file__), 'policies.json')
    if os.path.exists(policies_file):
        with open(policies_file, 'r') as f:
            policies = json.load(f)
            for p in policies:
                cursor.execute('''
                INSERT OR REPLACE INTO policies (id, insurer, policy_name, policy_code, criteria, appeal_timeline_days, requires_prior_auth)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                ''', (p['id'], p['insurer'], p['policy_name'], p['policy_code'], p['criteria'], p['appeal_timeline_days'], 1 if p['requires_prior_auth'] else 0))
        print("Loaded policies to database.")
        
    # Load medical codes
    codes_file = os.path.join(os.path.dirname(__file__), 'medical_codes.json')
    if os.path.exists(codes_file):
        with open(codes_file, 'r') as f:
            codes = json.load(f)
            for c in codes:
                cursor.execute('''
                INSERT OR REPLACE INTO medical_codes (code, type, description, category)
                VALUES (?, ?, ?, ?)
                ''', (c['code'], c['type'], c['description'], c['category']))
        print("Loaded medical codes to database.")
        
    # Load legal frameworks
    frameworks_file = os.path.join(os.path.dirname(__file__), 'legal_frameworks.json')
    if os.path.exists(frameworks_file):
        with open(frameworks_file, 'r') as f:
            frameworks = json.load(f)
            for fw in frameworks:
                cursor.execute('''
                INSERT OR REPLACE INTO legal_frameworks (id, name, scope, plan_type, citation, description, boilerplate_argument)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                ''', (fw['id'], fw['name'], fw['scope'], fw['plan_type'], fw['citation'], fw['description'], fw['boilerplate_argument']))
        print("Loaded legal frameworks to database.")

    conn.commit()
    conn.close()
    print("Database initialisation complete.")

if __name__ == '__main__':
    init_db()
