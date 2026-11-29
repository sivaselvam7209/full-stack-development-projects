class Translator:
    translations = {
        "not_authenticated": {
            "en": "Not authenticated",
            "ar": "غير مصرح"
        },
        "invalid_token": {
            "en": "Invalid token",
            "ar": "رمز غير صالح"
        },
        "user_not_found": {
            "en": "User not found",
            "ar": "المستخدم غير موجود"
        },
        "login_success": {
            "en": "Login successful",
            "ar": "تم تسجيل الدخول بنجاح"
        },
        "language_updated": {
            "en": "Language updated successfully",
            "ar": "تم تحديث اللغة بنجاح"
        }
    }
    
    def translate(self, key: str, lang: str = "en") -> str:
        return self.translations.get(key, {}).get(lang, key)

translator = Translator()