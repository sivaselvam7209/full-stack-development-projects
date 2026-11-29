import jwt
import os
from datetime import datetime, timedelta
from typing import Any, Union
 
SECRET_KEY = os.getenv("SECRET_KEY")
ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = 60 * 24  # 1 day
 
 
def create_access_token(subject: Union[str, Any]) -> str:
    if not SECRET_KEY:
        raise ValueError("SECRET_KEY not set in environment")
 
    expire = datetime.utcnow() + timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
 
    to_encode = {
        "exp": expire,
        "sub": str(subject),
        "iat": datetime.utcnow()
    }
 
    return jwt.encode(to_encode, SECRET_KEY, algorithm=ALGORITHM)