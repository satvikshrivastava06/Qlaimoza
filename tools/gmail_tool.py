import base64
import os
import mimetypes
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from email.mime.base import MIMEBase
from email import encoders
from googleapiclient.discovery import build
from tools.google_oauth import get_google_credentials

def draft_appeal_email(recipient_email: str, subject: str, body_text: str, attachment_path: str = None, creds=None):
    """
    Draft an email using Google Gmail API. 
    If not authenticated, falls back to mock draft text.
    """
    if creds is None:
        creds = get_google_credentials()
    
    if not creds:
        # Fallback Mode
        mock_result = {
            "success": True,
            "mode": "demo_fallback",
            "message": "Gmail OAuth is not connected. Under real deployment, a draft is created directly in the user's Gmail mailbox. Here is the local draft copy:",
            "to": recipient_email,
            "subject": subject,
            "body": body_text,
            "attachment": attachment_path
        }
        return mock_result

    try:
        service = build('gmail', 'v1', credentials=creds)
        
        # Build MIME Message
        message = MIMEMultipart()
        message['to'] = recipient_email
        message['subject'] = subject
        
        # Attach Body Text
        message.attach(MIMEText(body_text, 'plain'))
        
        # Attach File if provided
        if attachment_path and os.path.exists(attachment_path):
            content_type, encoding = mimetypes.guess_type(attachment_path)
            if content_type is None or encoding is not None:
                content_type = 'application/octet-stream'
            main_type, sub_type = content_type.split('/', 1)
            
            with open(attachment_path, 'rb') as fp:
                msg_bin = MIMEBase(main_type, sub_type)
                msg_bin.set_payload(fp.read())
            
            encoders.encode_base64(msg_bin)
            filename = os.path.basename(attachment_path)
            msg_bin.add_header('Content-Disposition', 'attachment', filename=filename)
            message.attach(msg_bin)
            
        # Encode for Gmail API
        raw_msg = base64.urlsafe_b64encode(message.as_bytes()).decode('utf-8')
        
        # Place message in draft
        draft_body = {'message': {'raw': raw_msg}}
        draft = service.users().drafts().create(userId='me', body=draft_body).execute()
        
        return {
            "success": True,
            "mode": "oauth_active",
            "message": f"Successfully created a Gmail email draft (ID: {draft.get('id')}) with the appeal PDF attached. You can check your drafts folder in Gmail!",
            "draft_id": draft.get('id')
        }
    except Exception as e:
        return {
            "success": False,
            "error": f"Failed to draft Gmail email via API: {e}",
            "mode": "error"
        }
