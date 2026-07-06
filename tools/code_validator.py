import sqlite3
import os

DB_PATH = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', 'data', 'aegis.db'))

def validate_medical_code(code: str):
    """
    Look up a CPT or ICD-10 code in the SQLite database to verify its description.
    """
    if not os.path.exists(DB_PATH):
        return {"valid": False, "error": "Database not found."}

    # Clean the input code (remove spaces/dots for robust lookup)
    clean_code = code.replace(".", "").strip().upper()

    conn = sqlite3.connect(DB_PATH)
    cursor = conn.cursor()
    
    # We query by original code or code without periods
    query = """
        SELECT code, type, description, category
        FROM medical_codes
        WHERE UPPER(code) = ? OR REPLACE(UPPER(code), '.', '') = ?
    """
    cursor.execute(query, (code.upper(), clean_code))
    result = cursor.fetchone()
    conn.close()

    if result:
        return {
            "valid": True,
            "code": result[0],
            "type": result[1],
            "description": result[2],
            "category": result[3]
        }
    else:
        return {
            "valid": False,
            "error": f"Medical code '{code}' not found in database. Please verify spelling."
        }

if __name__ == '__main__':
    # Dry run
    print(validate_medical_code("M54.5"))
    print(validate_medical_code("90837"))
    print(validate_medical_code("INVALID"))
