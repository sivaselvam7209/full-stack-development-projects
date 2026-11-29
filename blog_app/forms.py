from django import forms
from django.contrib.auth.models import User
from .models import UserProfile, Post, Comment, Image

# ---------------- USER FORMS ----------------
class UserForm(forms.ModelForm):
    password = forms.CharField(widget=forms.PasswordInput)

    class Meta:
        model = User
        fields = ["username", "email", "password"]


class UserProfileForm(forms.ModelForm):
    class Meta:
        model = UserProfile
        fields = [
            "first_name",
            "last_name",
            "phone",
            "nickname",
            "email",
            "image",
            "notify_new_comments",
            "notify_updated_comments",
        ]


# ---------------- POST FORMS ----------------
class PostForm(forms.ModelForm):
    class Meta:
        model = Post
        fields = ["title", "content"]


class MultiImageForm(forms.ModelForm):
    class Meta:
        model = Image
        fields = ["title", "image"]


# ---------------- IMAGE FORMS ----------------
class ImageUploadForm(forms.ModelForm):
    class Meta:
        model = Image
        fields = ["title", "image", "post"]

    def __init__(self, *args, **kwargs):
        user = kwargs.pop("user", None)
        super().__init__(*args, **kwargs)
        if user:
            try:
                profile = UserProfile.objects.get(user=user)
                self.fields["post"].queryset = Post.objects.filter(author=profile)
            except UserProfile.DoesNotExist:
                self.fields["post"].queryset = Post.objects.none()
        else:
            self.fields["post"].queryset = Post.objects.none()

    def clean_post(self):
        post = self.cleaned_data.get("post")
        if post and not self.fields["post"].queryset.filter(pk=post.pk).exists():
            raise forms.ValidationError("⚠️ You can only attach images to your own posts.")
        return post


# ---------------- COMMENT FORM ----------------
class CommentForm(forms.ModelForm):
    class Meta:
        model = Comment
        fields = ["content"]


# ============================================================
# 🔑 Forgot password (OTP)
# ============================================================
class ForgotPasswordForm(forms.Form):
    email = forms.EmailField(
        label="Email address",
        widget=forms.EmailInput(attrs={
            "placeholder": "you@example.com",
            "autocomplete": "email",
            "autofocus": True,
        }),
    )

    def clean_email(self):
        return self.cleaned_data["email"].strip().lower()


class OTPVerifyForm(forms.Form):
    otp = forms.RegexField(
        label="6-digit code",
        regex=r"^\d{6}$",
        error_messages={"invalid": "Enter the 6-digit code from your email."},
        widget=forms.TextInput(attrs={
            "inputmode": "numeric",
            "autocomplete": "one-time-code",
            "maxlength": "6",
            "placeholder": "••••••",
            "autofocus": True,
        }),
    )

    def clean_otp(self):
        return self.cleaned_data["otp"].strip()
