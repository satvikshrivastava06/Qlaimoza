import os
from dotenv import load_dotenv

# Load .env variables
load_dotenv()

# Gemini Config
GEMINI_API_KEY = os.environ.get("GEMINI_API_KEY", "")

# Google Workspace Auth File
GOOGLE_CLIENT_SECRET_FILE = os.environ.get(
    "GOOGLE_CLIENT_SECRET_FILE", 
    "client_secret_239673452666-14joss9rei84im2t1jcot0tp4icbk0it.apps.googleusercontent.com.json"
)

# Output Paths
APPEAL_OUTPUT_DIR = "appeals"
DB_PATH = os.path.abspath(os.path.join(os.path.dirname(__file__), "data", "aegis.db"))

print("Aegis Config elements loaded.")
