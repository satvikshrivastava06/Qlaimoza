import os
from googleapiclient.discovery import build
from googleapiclient.http import MediaFileUpload
from tools.google_oauth import get_google_credentials

def upload_to_drive(file_path: str, folder_name: str = "Aegis Appeals", creds=None):
    """
    Upload a local PDF file to the user's Google Drive.
    Creates the folder if it does not exist.
    """
    if creds is None:
        creds = get_google_credentials()
    
    if not creds:
        # Fallback Mode
        mock_result = {
            "success": True,
            "mode": "demo_fallback",
            "message": f"Google Drive OAuth is not connected. In a normal deployment, the appeal PDF is automatically uploaded to Google Drive in your '{folder_name}' folder.",
            "file_name": os.path.basename(file_path),
            "local_path": file_path
        }
        return mock_result

    try:
        service = build('drive', 'v3', credentials=creds)
        file_name = os.path.basename(file_path)
        
        # 1. Search for directory
        query = f"name = '{folder_name}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false"
        folders = service.files().list(q=query, spaces='drive', fields='files(id, name)').execute()
        folder_items = folders.get('files', [])
        
        if folder_items:
            folder_id = folder_items[0]['id']
        else:
            # Create Folder
            folder_meta = {
                'name': folder_name,
                'mimeType': 'application/vnd.google-apps.folder'
            }
            new_folder = service.files().create(body=folder_meta, fields='id').execute()
            folder_id = new_folder.get('id')
            
        # 2. Upload file
        file_meta = {
            'name': file_name,
            'parents': [folder_id]
        }
        media = MediaFileUpload(file_path, mimetype='application/pdf', resumable=True)
        uploaded_file = service.files().create(body=file_meta, media_body=media, fields='id, name, webViewLink').execute()
        
        return {
            "success": True,
            "mode": "oauth_active",
            "message": f"Successfully uploaded appeal package '{file_name}' to Google Drive in folder '{folder_name}'.",
            "file_id": uploaded_file.get('id'),
            "link": uploaded_file.get('webViewLink')
        }
    except Exception as e:
        return {
            "success": False,
            "error": f"Failed to upload to Google Drive via API: {e}",
            "mode": "error"
        }
