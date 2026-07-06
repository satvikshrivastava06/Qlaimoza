import sqlite3
import os

DB_PATH = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', 'data', 'aegis.db'))

def search_policy_database(keyword: str):
    """
    Search the SQLite database for policy guidelines matching a keyword.
    """
    if not os.path.exists(DB_PATH):
        return f"Database not found at {DB_PATH}. Please run database builder."

    conn = sqlite3.connect(DB_PATH)
    cursor = conn.cursor()
    
    # Simple search on policy name, insurer and criteria
    query = """
        SELECT insurer, policy_name, policy_code, criteria, appeal_timeline_days, requires_prior_auth
        FROM policies
        WHERE insurer LIKE ? OR policy_name LIKE ? OR criteria LIKE ? OR policy_code LIKE ?
    """
    search_term = f"%{keyword}%"
    cursor.execute(query, (search_term, search_term, search_term, search_term))
    results = cursor.fetchall()
    conn.close()

    if not results:
        return f"No policies found matching keyword: '{keyword}'"

    formatted_results = []
    for r in results:
        insurer, name, code, criteria, timeline, prior_auth = r
        formatted_results.append(
            f"Insurer: {insurer}\n"
            f"Policy Name: {name} (Code: {code})\n"
            f"Criteria: {criteria}\n"
            f"Appeal Timeline: {timeline} days\n"
            f"Requires Prior Authorization: {'Yes' if prior_auth else 'No'}\n"
            f"---"
        )
    return "\n".join(formatted_results)

if __name__ == '__main__':
    # Dry run
    print(search_policy_database("MRI"))
