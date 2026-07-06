import os
from googleapiclient.discovery import build
from tools.google_oauth import get_google_credentials

def create_appeal_doc(title: str, doc_body_text: str, creds=None):
    """
    Create a new Google Doc with the appeal text.
    If not authenticated, falls back to mock draft text.
    """
    if creds is None:
        creds = get_google_credentials()
    
    if not creds:
        # Fallback Mode
        mock_result = {
            "success": True,
            "mode": "demo_fallback",
            "message": "Google Docs OAuth is not connected. In a normal deployment, the appeal letter is created as a Google Document in your Drive.",
            "title": title,
            "body": doc_body_text
        }
        return mock_result

    try:
        docs_service = build('docs', 'v1', credentials=creds)
        drive_service = build('drive', 'v3', credentials=creds)
        
        # 1. Create blank document
        doc_meta = {'title': title}
        new_doc = docs_service.documents().create(body=doc_meta).execute()
        document_id = new_doc.get('documentId')
        
        # 2. Add text contents
        requests = [
            {
                'insertText': {
                    'location': {
                        'index': 1
                    },
                    'text': doc_body_text
                }
            }
        ]
        docs_service.documents().batchUpdate(documentId=document_id, body={'requests': requests}).execute()
        
        # Get Drive Link
        file_info = drive_service.files().get(fileId=document_id, fields='webViewLink').execute()
        
        return {
            "success": True,
            "mode": "oauth_active",
            "message": f"Successfully created Google Doc '{title}'.",
            "document_id": document_id,
            "link": file_info.get('webViewLink')
        }
    except Exception as e:
        return {
            "success": False,
            "error": f"Failed to create Google Doc via API: {e}",
            "mode": "error"
        }
