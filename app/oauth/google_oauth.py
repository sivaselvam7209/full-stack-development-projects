# this is important for Oauth login
from fastapi import HTTPException
from starlette.config import Config
from authlib.integrations.starlette_client import OAuth
from authlib.integrations.starlette_client import OAuthError
from app.core.config import settings

# check env variables
if settings.GOOGLE_CLIENT_ID is None or settings.GOOGLE_CLIENT_SECRET is None:
        raise HTTPException(status_code=400,detail="Missing env variables")
    
# OAuth configuration
config_data = {"GOOGLE_CLIENT_ID": settings.GOOGLE_CLIENT_ID,"GOOGLE_CLIENT_SECRET": settings.GOOGLE_CLIENT_SECRET}
starlette_config=Config(environ=config_data)
oauth=OAuth(starlette_config)
oauth.register(name="google",
                   client_id=settings.GOOGLE_CLIENT_ID,
                   client_secret=settings.GOOGLE_CLIENT_SECRET,
                   server_metadata_url="https://accounts.google.com/.well-known/openid-configuration",
                   client_kwargs={
        "scope": "openid email profile"
    })
    