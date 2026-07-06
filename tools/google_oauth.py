import os
from google_auth_oauthlib.flow import Flow
from google.oauth2.credentials import Credentials

CLIENT_SECRET_FILE = os.path.abspath(os.path.join(
    os.path.dirname(__file__), 
    '..', 
    'client_secret_239673452666-14joss9rei84im2t1jcot0tp4icbk0it.apps.googleusercontent.com.json'
))

SCOPES = [
    'https://www.googleapis.com/auth/gmail.compose',
    'https://www.googleapis.com/auth/drive.file',
    'https://www.googleapis.com/auth/documents'
]

def get_auth_flow(redirect_uri: str) -> Flow:
    if not os.path.exists(CLIENT_SECRET_FILE):
        raise FileNotFoundError(f"OAuth Client Secret JSON not found at: {CLIENT_SECRET_FILE}")
    flow = Flow.from_client_secrets_file(
        CLIENT_SECRET_FILE,
        scopes=SCOPES,
        redirect_uri=redirect_uri
    )
    return flow

def get_authorization_url(redirect_uri: str) -> str:
    flow = get_auth_flow(redirect_uri)
    authorization_url, state = flow.authorization_url(
        access_type='offline',
        include_granted_scopes='true',
        prompt='consent'
    )
    return authorization_url

def credentials_to_dict(credentials) -> dict:
    return {
        'token': credentials.token,
        'refresh_token': credentials.refresh_token,
        'token_uri': credentials.token_uri,
        'client_id': credentials.client_id,
        'client_secret': credentials.client_secret,
        'scopes': credentials.scopes
    }

def handle_oauth_callback(code: str, redirect_uri: str):
    """Exchange auth code for tokens and return credentials object."""
    flow = get_auth_flow(redirect_uri)
    flow.fetch_token(code=code)
    return flow.credentials

def get_google_credentials(creds_dict: dict = None):
    """Build a Credentials object from a token dict (from localStorage / request body)."""
    if not creds_dict:
        return None
    return Credentials.from_authorized_user_info(creds_dict, SCOPES)
