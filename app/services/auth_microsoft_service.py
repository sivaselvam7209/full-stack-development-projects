import httpx
import os
import logging
 
logger = logging.getLogger(__name__)
 
async def get_microsoft_data(code: str):
    try:
        token_url = f"https://login.microsoftonline.com/{os.getenv('MS_TENANT_ID')}/oauth2/v2.0/token"
 
        token_data = {
            "client_id": os.getenv("MS_CLIENT_ID"),
            "client_secret": os.getenv("MS_CLIENT_SECRET"),
            "code": code,
            "redirect_uri": os.getenv("MS_REDIRECT_URI"),
            "grant_type": "authorization_code",
            "scope": "openid profile email User.Read"
        }
 
        async with httpx.AsyncClient(timeout=10.0) as client:
 
            # 🔹 Step 1: Get access token
            token_response = await client.post(token_url, data=token_data)
 
            if token_response.status_code != 200:
                logger.error(f"Token Error: {token_response.text}")
                raise Exception("Microsoft token failed")
 
            token_json = token_response.json()
            access_token = token_json.get("access_token")
 
            if not access_token:
                raise Exception("Access token missing")
 
            # 🔹 Step 2: Get user profile
            headers = {"Authorization": f"Bearer {access_token}"}
            user_response = await client.get(
                "https://graph.microsoft.com/v1.0/me",
                headers=headers
            )
 
            if user_response.status_code != 200:
                logger.error(f"Graph Error: {user_response.text}")
                raise Exception("Microsoft user fetch failed")
 
            user_data = user_response.json()
 
            email = user_data.get("mail") or user_data.get("userPrincipalName")
 
            if not email:
                raise Exception("Email not found from Microsoft")
 
            return {
                "email": email,
                "name": user_data.get("displayName"),
                "microsoft_id": user_data.get("id"),
            }
 
    except Exception as e:
        logger.exception("Microsoft OAuth failed")
        raise e