# blog_app/views.py
from django.shortcuts import render, redirect, get_object_or_404
from django.contrib.auth import login, authenticate, logout
from django.contrib.auth.decorators import login_required
from django.db.models import Q
from django.core.paginator import Paginator
from django.forms import modelformset_factory
from django.core.mail import send_mail
from django.conf import settings
from django.contrib.auth.models import User
from django.http import JsonResponse, HttpResponse
from django.db.models.signals import pre_delete
from django.dispatch import receiver
from .models import Comment
from django.contrib import messages
from .forms import UserProfileForm
from .models import UserProfile
from .models import (
    UserProfile, Post, Comment, Image, PostLike, CommentLike, Activity
)
from .forms import (
    UserForm, UserProfileForm, PostForm, MultiImageForm,
    ImageUploadForm, CommentForm
)
from .utils import log_activity, is_premium_user

from django.shortcuts import render
from django.db.models import Q
from django.contrib import admin

from django.http import HttpResponse
from datetime import date, timedelta
from .models import SubscriptionPlan, BillingHistory, Activity
from reportlab.pdfgen import canvas
import os
from .models import Post, UserProfile, BillingHistory
# from .utils import is_premium_user
from django.core.mail import EmailMessage
from io import BytesIO
from reportlab.lib.pagesizes import letter
from reportlab.lib import colors
from django.http import FileResponse
   # ✅ Activity logger


# ----------------- Auth -----------------
from django.contrib.auth import login
from django.contrib import messages
from django.shortcuts import render, redirect
from django.contrib.auth.models import User
from .models import UserProfile
from .forms import UserForm
from .utils import log_activity  # if you use custom logging

def signup_view(request):
    if request.method == "POST":
        user_form = UserForm(request.POST)

        if user_form.is_valid():
            username = user_form.cleaned_data["username"]
            email = user_form.cleaned_data["email"]

            # 🔹 Check duplicates before saving
            if User.objects.filter(username=username).exists():
                messages.error(request, "⚠️ Username already taken! Please choose another.")
                return redirect("signup")

            if User.objects.filter(email=email).exists():
                messages.error(request, "⚠️ Email already registered! Please use another email.")
                return redirect("signup")

            # 🔹 Create and save user securely
            user = user_form.save(commit=False)
            user.set_password(user.password)
            user.save()

            # 🔹 Create a profile for the user
            UserProfile.objects.create(user=user)

            # 🔹 Optional: Auto-login the user
            login(request, user)

            # 🔹 Log activity (if your project uses it)
            log_activity(user, "Signed up successfully", "User", user.id)

            messages.success(request, "✅ Account created successfully! Welcome aboard 🎉")
            return redirect("profile")

        else:
            messages.error(request, "⚠️ Please correct the errors below and try again.")

    else:
        user_form = UserForm()

    return render(request, "signup.html", {"user_form": user_form})



from django.shortcuts import render, redirect
from django.contrib.auth import authenticate, login
from django.contrib import messages
from blog_app.models import Activity, AdminActivity
  # ✅ if not already imported

# ✅ Your existing log_activity function should already exist in utils or same file
def log_activity(user, action_type, target_type, target_id=None):
    Activity.objects.create(
        user=user,
        action_type=action_type,
        target_type=target_type,
        target_id=target_id
    )


def login_view(request):
    if request.method == "POST":
        username = request.POST.get("username")
        password = request.POST.get("password")

        user = authenticate(request, username=username, password=password)

        if user:
            # ✅ Log in user
            login(request, user)
            log_activity(user, "logged in", "User", user.id)

            # ✅ Redirect based on role
            if user.is_superuser:
                messages.success(request, "Welcome Admin! Redirecting to your Dashboard...")
                return redirect("admin_analytics")  # Admin analytics dashboard
            else:
                messages.success(request, f"Welcome back, {user.username}!")
                return redirect("profile")  # Normal user profile page

        else:
            messages.error(request, "Invalid username or password")
            return redirect("login")

    # GET request → just render login page
    return render(request, "login.html")



from django.contrib.auth import logout, login
from django.shortcuts import redirect
from .utils import log_activity, log_admin_activity  # if needed

def logout_view(request):
    """✅ Properly logs user logout before destroying the session."""
    if request.user.is_authenticated:
        user = request.user  # store real user before logout

        # ✅ Log to both general and admin activity if needed
        log_activity(user, "logged out", "User", user.id)
        if user.is_superuser:
            log_admin_activity(user, f"Admin {user.username} logged out", "User", user.id)

        logout(request)  # now Django makes user Anonymous
    return redirect("login")  # or wherever your login page is




from datetime import date
from django.contrib.auth.decorators import login_required
from django.shortcuts import render, redirect, get_object_or_404
from django.contrib.auth.models import User
from .models import UserProfile, BillingHistory
from .forms import UserProfileForm
from .utils import is_premium_user  # your existing helper
from .models import AIUserControl, AIChatSettings  # ✅ Correct

from datetime import date
from django.shortcuts import render, redirect, get_object_or_404
from django.contrib.auth.decorators import login_required
from django.contrib.auth.models import User
from .models import UserProfile, BillingHistory
from blog_app.models import AIUserControl, AIChatSettings
from .forms import UserProfileForm

@login_required
def profile_view(request, user_id=None):
    """Show and manage user profile, subscription, and AI control."""
    
    # 👇 Step 1: Determine whose profile to show
    if user_id:
        user_obj = get_object_or_404(User, id=user_id)
    else:
        user_obj = request.user

    # 👇 Step 2: Get or create profile for the user being viewed
    profile, _ = UserProfile.objects.get_or_create(user=user_obj)

    # 👇 Step 3: Subscription logic (for the logged-in user)
    today = date.today()
    active_billing = BillingHistory.objects.filter(user=request.user).order_by("-end_date").first()

    if active_billing and active_billing.end_date > today:
        premium = True
        plan_name = active_billing.plan.name
        days_left = (active_billing.end_date - today).days
    else:
        premium = False
        plan_name = None
        days_left = 0

    # 👇 Step 4: AI control logic (refresh from DB to ensure accurate state)
    ai_control = AIUserControl.objects.filter(user=user_obj).first()
    if not ai_control:
        ai_control = AIUserControl.objects.create(user=user_obj)

    ai_settings = AIChatSettings.objects.filter(id=1).first()
    if not ai_settings:
        ai_settings = AIChatSettings.objects.create(id=1)

    ai_control.refresh_from_db()
    ai_settings.refresh_from_db()

    # 👇 Step 5: Handle profile update (only for self)
    if request.method == "POST" and user_obj == request.user:
        form = UserProfileForm(request.POST, request.FILES, instance=profile)
        if form.is_valid():
            form.save()
            return redirect("profile")
    else:
        form = UserProfileForm(instance=profile)

    # 👇 Step 6: Render all data
    context = {
        "profile": profile,
        "form": form,
        "premium": premium,
        "plan_name": plan_name,
        "days_left": days_left,
        "active_billing": active_billing,
        "user_profile": user_obj,   # Whose profile is viewed
        "ai_control": ai_control,   # Individual user AI status
        "settings": ai_settings,    # Global AI toggle
    }

    return render(request, "profile.html", context)



# ----------------- Post Views -----------------
def post_list(request):
    posts = Post.objects.all().order_by("-created_at")
    paginator = Paginator(posts, 5)
    page_number = request.GET.get("page")
    page_obj = paginator.get_page(page_number)
    return render(request, "post_list.html", {"page_obj": page_obj})

# ========================================================================================================================================
# @login_required
# def post_detail(request, pk):
#     post = get_object_or_404(Post, pk=pk)
#     comments = post.comments.filter(parent__isnull=True).order_by("-created_at")

#     if request.method == "POST":
#         form = CommentForm(request.POST, request.FILES)
#         parent_id = request.POST.get("parent_id")
#         if form.is_valid():
#             comment = form.save(commit=False)
#             comment.post = post
#             comment.author = request.user
#             if parent_id:
#                 try:
#                     comment.parent = Comment.objects.get(id=parent_id)
#                 except Comment.DoesNotExist:
#                     pass
#             comment.save()
#             log_activity(request.user, "commented on a post", "Comment", comment.id)  # ✅

#             # ✅ Notify: post author + all previous commenters + commenter (own user)
#             recipients = set()

#             # Post author
#             if post.author.user.email:
#                 recipients.add(post.author.user.email)

#             # Previous commenters
#             prev_commenters = Comment.objects.filter(post=post)
#             for c in prev_commenters:
#                 if c.author.email:
#                     recipients.add(c.author.email)

#             # Current commenter (own user)
#             if request.user.email:
#                 recipients.add(request.user.email)

#             if recipients:
#                 send_mail(
#                     f"💬 New Comment on: {post.title}",
#                     f"{comment.author.username} commented:\n\n{comment.content}",
#                     settings.EMAIL_HOST_USER,
#                     list(recipients),
#                     fail_silently=False,
#                 )

#             return redirect("post_detail", pk=post.pk)
#     else:
#         form = CommentForm()

#     return render(request, "post_detail.html", {
#         "post": post,
#         "comments": comments,
#         "form": form,
#     })
# ===========================================================================================================================================

from django.contrib.auth.decorators import login_required
from django.shortcuts import get_object_or_404, redirect, render
from django.core.mail import send_mail
from django.conf import settings
from django.contrib import messages
from blog_app.models import Post, Comment, Editor, AccessControl
from blog_app.forms import CommentForm
from blog_app.utils import log_activity


@login_required
def post_detail(request, pk):
    """
    ✅ Role-Based post detail view:
       - Loads the post and comments
       - Handles comment creation
       - Logs activity
       - Sends notifications
       - Passes editor permissions for RBAC template logic
    """
    post = get_object_or_404(Post, pk=pk)
    comments = post.comments.filter(parent__isnull=True).order_by("-created_at")

    # ---- RBAC: collect editor permissions ----
    editor_permissions = []
    if hasattr(request.user, "editor_profile"):
        editor = request.user.editor_profile
        editor_permissions = list(
            editor.access_controls.values_list("access_type", flat=True)
        )

    # 👑 Admin can do everything
    if request.user.is_superuser:
        editor_permissions = [choice[0] for choice in AccessControl.ACCESS_CHOICES]

    # ---- Handle new comment ----
    if request.method == "POST":
        form = CommentForm(request.POST, request.FILES)
        parent_id = request.POST.get("parent_id")

        if form.is_valid():
            comment = form.save(commit=False)
            comment.post = post
            comment.author = request.user

            # 🧩 Handle threaded comment
            if parent_id:
                try:
                    comment.parent = Comment.objects.get(id=parent_id)
                except Comment.DoesNotExist:
                    pass

            comment.save()

            # ✅ Log user activity
            log_activity(request.user, "commented on a post", "Comment", comment.id)

            # ✅ Prepare email recipients
            recipients = set()

            # Post author
            if hasattr(post.author, "user") and post.author.user.email:
                recipients.add(post.author.user.email)

            # Previous commenters
            prev_commenters = Comment.objects.filter(post=post)
            for c in prev_commenters:
                if c.author.email:
                    recipients.add(c.author.email)

            # Current commenter (self)
            if request.user.email:
                recipients.add(request.user.email)

            # ✅ Send email notifications
            if recipients:
                send_mail(
                    subject=f"💬 New Comment on: {post.title}",
                    message=f"{comment.author.username} commented:\n\n{comment.content}",
                    from_email=settings.EMAIL_HOST_USER,
                    recipient_list=list(recipients),
                    fail_silently=False,
                )

            messages.success(request, "✅ Your comment was added successfully!")
            return redirect("post_detail", pk=post.pk)

    else:
        form = CommentForm()

    # ---- Render ----
    return render(request, "post_detail.html", {
        "post": post,
        "comments": comments,
        "form": form,
        "editor_permissions": editor_permissions,  # ✅ RBAC access
    })



from datetime import date
from django.contrib import messages
from django.shortcuts import render, redirect
from django.contrib.auth.decorators import login_required
from django.forms import modelformset_factory
from django.core.mail import send_mail
from django.conf import settings
from django.contrib.auth.models import User

from .models import (
    Post, Image, UserProfile, BillingHistory,
    UsageLog, Activity, SubscriptionPlan
)
from .forms import PostForm, MultiImageForm
from .utils import log_activity  # ✅ If you already have this

@login_required
def post_create(request):
    ImageFormSet = modelformset_factory(Image, form=MultiImageForm, extra=3)
    user = request.user
    today = date.today()

    # ✅ Check if the user is NEW (joined within last 3 days)
    account_age_days = (today - user.date_joined.date()).days
    is_new_user = account_age_days < 3  # Restrict only new users (example: first 3 days)

    # ✅ Fetch user plan (if any)
    plan, usage = get_user_plan(user)

    # ✅ OLD USERS — no restrictions (unlimited posts)
    if not is_new_user:
        if request.method == "POST":
            post_form = PostForm(request.POST)
            formset = ImageFormSet(request.POST, request.FILES, queryset=Image.objects.none())

            if post_form.is_valid() and formset.is_valid():
                post = post_form.save(commit=False)
                post.author = request.user.userprofile
                post.save()
                log_activity(request.user, "created a post", "Post", post.id)

                for form in formset.cleaned_data:
                    if form:
                        Image.objects.create(
                            post=post,
                            uploaded_by=request.user.userprofile,
                            image=form['image'],
                            title=form['title']
                        )

                # ✅ Email Notification
                recipients = set(u.email for u in User.objects.all() if u.email)
                if request.user.email:
                    recipients.add(request.user.email)
                if recipients:
                    send_mail(
                        f"📰 New Post: {post.title}",
                        f"{request.user.username} published a new post: {post.title}",
                        settings.DEFAULT_FROM_EMAIL,
                        list(recipients),
                        fail_silently=False,
                    )

                messages.success(request, "✅ Post created successfully (old user - no limit).")
                return redirect("post_detail", pk=post.pk)

        else:
            post_form = PostForm()
            formset = ImageFormSet(queryset=Image.objects.none())
        return render(request, "post_form.html", {
            "form": post_form, "formset": formset, "plan": plan, "is_new_user": is_new_user
        })

    # ✅ NEW USERS ONLY — restriction applies
    if not plan:
        messages.error(request, "⚠️ You don’t have an active subscription plan. Please subscribe first.")
        return redirect("plans")

    limit = plan.post_limit_per_day

    # ✅ Unlimited Plan for new users
    if limit == 0:
        if request.method == "POST":
            post_form = PostForm(request.POST)
            formset = ImageFormSet(request.POST, request.FILES, queryset=Image.objects.none())
            if post_form.is_valid() and formset.is_valid():
                post = post_form.save(commit=False)
                post.author = request.user.userprofile
                post.save()
                log_activity(request.user, "created a post", "Post", post.id)

                for form in formset.cleaned_data:
                    if form:
                        Image.objects.create(
                            post=post,
                            uploaded_by=request.user.userprofile,
                            image=form['image'],
                            title=form['title']
                        )

                # ✅ Send notification
                recipients = set(u.email for u in User.objects.all() if u.email)
                if request.user.email:
                    recipients.add(request.user.email)
                if recipients:
                    send_mail(
                        f"📰 New Post: {post.title}",
                        f"{request.user.username} published a new post: {post.title}",
                        settings.DEFAULT_FROM_EMAIL,
                        list(recipients),
                        fail_silently=False,
                    )

                messages.success(request, "✅ Post created successfully (Unlimited Plan).")
                return redirect("post_detail", pk=post.pk)
        else:
            post_form = PostForm()
            formset = ImageFormSet(queryset=Image.objects.none())
        return render(request, "post_form.html", {
            "form": post_form, "formset": formset, "plan": plan, "is_new_user": is_new_user
        })

    # ✅ LIMITED PLAN — check daily usage
    usage, created = UsageLog.objects.get_or_create(user=user, plan=plan, date=today)
    if usage.posts_made >= limit:
        usage.limit_reached = True
        usage.save()
        # ❌ FIXED: Avoid redirect loop — show message or redirect to plans
        messages.error(request, f"🚫 You’ve reached your daily post limit ({limit}/day). Please upgrade your plan.")
        return redirect("plans")  # ✅ instead of redirect("post_create")

    # ✅ Handle POST submission
    if request.method == "POST":
        post_form = PostForm(request.POST)
        formset = ImageFormSet(request.POST, request.FILES, queryset=Image.objects.none())

        if post_form.is_valid() and formset.is_valid():
            post = post_form.save(commit=False)
            post.author = request.user.userprofile
            post.save()
            log_activity(request.user, "created a post", "Post", post.id)

            for form in formset.cleaned_data:
                if form:
                    Image.objects.create(
                        post=post,
                        uploaded_by=request.user.userprofile,
                        image=form['image'],
                        title=form['title']
                    )

            # ✅ Update usage log
            usage.posts_made += 1
            if usage.posts_made >= limit:
                usage.limit_reached = True
            usage.save()

            # ✅ Email Notification
            recipients = set(u.email for u in User.objects.all() if u.email)
            if request.user.email:
                recipients.add(request.user.email)
            if recipients:
                send_mail(
                    f"📰 New Post: {post.title}",
                    f"{request.user.username} published a new post: {post.title}",
                    settings.DEFAULT_FROM_EMAIL,
                    list(recipients),
                    fail_silently=False,
                )

            messages.success(request, f"✅ Post created ({usage.posts_made}/{limit} used today).")
            return redirect("post_detail", pk=post.pk)

    else:
        post_form = PostForm()
        formset = ImageFormSet(queryset=Image.objects.none())

    return render(request, "post_form.html", {
        "form": post_form,
        "formset": formset,
        "plan": plan,
        "usage": usage,
        "is_new_user": is_new_user
    })



# ==============================================================================================================
# @login_required
# def post_update(request, pk):
#     post = get_object_or_404(Post, pk=pk, author=request.user.userprofile)
#     ImageFormSet = modelformset_factory(Image, form=MultiImageForm, extra=2, can_delete=True)
#     if request.method == "POST":
#         post_form = PostForm(request.POST, instance=post)
#         formset = ImageFormSet(request.POST, request.FILES, queryset=post.images.all())
#         if post_form.is_valid() and formset.is_valid():
#             post_form.save()
#             log_activity(request.user, "updated a post", "Post", post.id)  # ✅

#             for form in formset:
#                 if form.cleaned_data:
#                     if form.cleaned_data.get("id") and form.cleaned_data.get("DELETE"):
#                         form.cleaned_data.get("id").delete()
#                     else:
#                         image_obj = form.save(commit=False)
#                         image_obj.post = post
#                         image_obj.uploaded_by = request.user.userprofile
#                         image_obj.save()
#             return redirect("post_detail", pk=post.pk)
#     else:
#         post_form = PostForm(instance=post)
#         formset = ImageFormSet(queryset=post.images.all())
#     return render(request, "post_form.html", {"form": post_form, "formset": formset})
# ======================================================================================================================================================
# ======================================================================================================================================================
# @login_required 
# def post_delete(request, pk):
#     post = get_object_or_404(Post, pk=pk, author=request.user.userprofile)
#     if request.method == "POST":
#         post.delete()
#         log_activity(request.user, "deleted a post", "Post", pk)  # ✅
#         return redirect("post_list")
#     return render(request, "post_confirm_delete.html", {"post": post})
# ======================================================================================================================================================

from django.contrib.auth.decorators import login_required
from django.forms import modelformset_factory
from django.shortcuts import get_object_or_404, redirect, render
from django.contrib import messages
from blog_app.models import Post, Image, Editor, AccessControl
from blog_app.forms import PostForm, MultiImageForm
from blog_app.utils import log_activity


@login_required
def post_update(request, pk):
    """Allow Admins and Editors to update posts."""
    post = get_object_or_404(Post, pk=pk)
    user = request.user

    if user.is_superuser:
        role = "admin"
    elif hasattr(user, "editor_profile"):
        editor = user.editor_profile
        has_access = AccessControl.objects.filter(editor=editor, access_type="post_edit").exists()
        if not has_access:
            return HttpResponseForbidden("⛔ Editor not authorized to edit posts.")
        role = "editor"
    else:
        return HttpResponseForbidden("❌ You cannot edit posts.")

    if request.method == "POST":
        form = PostForm(request.POST, instance=post)
        if form.is_valid():
            form.save()

            action_text = f"Updated post '{post.title}'"
            if role == "admin":
                log_admin_activity(user, action_text, "Post", post.id)
            elif role == "editor":
                log_editor_activity(user, action_text, "Post", post.id)
            else:
                log_activity(user, action_text, "Post", post.id)

            messages.success(request, "✅ Post updated successfully.")
            return redirect("post_detail", pk=post.id)
    else:
        form = PostForm(instance=post)

    return render(request, "post_form.html", {"form": form, "post": post})




from django.contrib.auth.decorators import login_required
from django.shortcuts import get_object_or_404, redirect, render
from blog_app.models import Post, Editor
from blog_app.utils import log_activity  # ✅ ensure you have this function imported

@login_required
def post_delete(request, pk):
    """
    ✅ Allow only Admin (superuser) to delete posts.
    Editors and Viewers cannot delete posts.
    Logs all delete actions into Activity table.
    """
    user = request.user

    # Allow deletion only for Admins
    if not user.is_superuser:
        return render(request, "error.html", {
            "message": "🚫 Only Admins are allowed to delete posts."
        })

    # Fetch the post safely
    post = get_object_or_404(Post, pk=pk)

    if request.method == "POST":
        title = post.title  # store title for activity message
        post.delete()

        # ✅ Log the deletion
        log_activity(user, f"Deleted post '{title}'", target_id=pk, target_type="Post")

        return redirect("post_list")

    # Confirm before delete
    return render(request, "post_confirm_delete.html", {"post": post})

# ----------------- Image Views -----------------
def image_list(request):
    images = Image.objects.all().order_by("-uploaded_at")
    return render(request, "image_list.html", {"images": images})


@login_required
def image_upload(request):
    if request.method == "POST":
        form = ImageUploadForm(request.POST, request.FILES, user=request.user)
        if form.is_valid():
            image = form.save(commit=False)
            image.uploaded_by = request.user.userprofile
            image.save()
            log_activity(request.user, "uploaded an image", "Image", image.id)  # ✅

            # ✅ Notify all registered users
            recipients = [u.email for u in User.objects.all() if u.email and u != request.user]
            if recipients:
                send_mail(
                    f"New Image: {image.title}",
                    f"{request.user.username} uploaded a new image.",
                    settings.EMAIL_HOST_USER,
                    recipients,
                    fail_silently=False
                )

            return redirect("image_list")
    else:
        form = ImageUploadForm(user=request.user)
    return render(request, "image_form.html", {"form": form})


@login_required
def image_detail(request, pk):
    image = get_object_or_404(Image, pk=pk)
    comments = image.comments.filter(parent__isnull=True).order_by("-created_at")

    if request.method == "POST":
        form = CommentForm(request.POST, request.FILES)
        parent_id = request.POST.get("parent_id")
        if form.is_valid():
            comment = form.save(commit=False)
            comment.image = image
            comment.author = request.user
            if parent_id:
                comment.parent = Comment.objects.get(id=parent_id)
            comment.save()
            log_activity(request.user, "commented on an image", "Comment", comment.id)  # ✅

            return redirect("image_detail", pk=image.pk)
    else:
        form = CommentForm()
    return render(request, "image_detail.html", {"image": image, "comments": comments, "form": form})


@login_required
def image_update(request, pk):
    image = get_object_or_404(Image, pk=pk, uploaded_by=request.user.userprofile)
    if request.method == "POST":
        form = ImageUploadForm(request.POST, request.FILES, instance=image, user=request.user)
        if form.is_valid():
            form.save()
            log_activity(request.user, "updated an image", "Image", image.id)  # ✅
            return redirect("image_detail", pk=image.pk)
    else:
        form = ImageUploadForm(instance=image, user=request.user)
    return render(request, "image_form.html", {"form": form})


@login_required
def image_delete(request, pk):
    image = get_object_or_404(Image, pk=pk, uploaded_by=request.user.userprofile)
    if request.method == "POST":
        image.delete()
        log_activity(request.user, "deleted an image", "Image", pk)  # ✅
        return redirect("image_list")
    return render(request, "image_confirm_delete.html", {"image": image})

# ===================================================================================================================================================
# ----------------- Comment Update/Delete -----------------
# @login_required
# def comment_update(request, comment_id):
#     comment = get_object_or_404(Comment, id=comment_id, author=request.user)
#     if request.method == "POST":
#         form = CommentForm(request.POST, request.FILES, instance=comment)
#         if form.is_valid():
#             form.save()
#             log_activity(request.user, "updated a comment", "Comment", comment.id)  # ✅

#             # ✅ Notify post author + current user
#             recipients = set()

#             if comment.post and comment.post.author.user.email:
#                 recipients.add(comment.post.author.user.email)

#             if request.user.email:
#                 recipients.add(request.user.email)

#             if recipients:
#                 send_mail(
#                     "✏️ Comment Updated",
#                     f"{request.user.username} updated a comment on: {comment.post.title if comment.post else 'an image'}",
#                     settings.EMAIL_HOST_USER,
#                     list(recipients),
#                     fail_silently=True,
#                 )

#             return redirect("post_detail", pk=comment.post.pk if comment.post else comment.image.pk)
#     else:
#         form = CommentForm(instance=comment)
#     return render(request, "comment_form.html", {"form": form})
# ==================================================================================================================================================

from django.core.mail import send_mail
from django.conf import settings
from django.http import HttpResponseForbidden
from django.shortcuts import get_object_or_404, redirect, render
from django.contrib.auth.decorators import login_required
from .models import Comment, AccessControl
from .forms import CommentForm
from .utils import log_activity


from django.shortcuts import render, redirect, get_object_or_404
from django.http import HttpResponseForbidden
from django.contrib.auth.decorators import login_required
from django.core.mail import send_mail
from django.conf import settings
from blog_app.models import Comment, AccessControl
from blog_app.forms import CommentForm
from blog_app.utils import log_activity, log_editor_activity, log_admin_activity


@login_required
def comment_update(request, comment_id):
    """Allow Admins and authorized Editors to edit comments."""
    comment = get_object_or_404(Comment, pk=comment_id)

    # ✅ Role-based access
    if request.user.is_superuser:
        role = "admin"
    elif hasattr(request.user, "editor_profile"):
        editor = request.user.editor_profile
        has_access = AccessControl.objects.filter(editor=editor, access_type="comment_edit").exists()
        if not has_access:
            return HttpResponseForbidden("⛔ Editor not authorized to edit comments")
        role = "editor"
    else:
        return HttpResponseForbidden("❌ You are not authorized")

    # ✅ Process POST
    if request.method == "POST":
        form = CommentForm(request.POST, instance=comment)
        if form.is_valid():
            form.save()

            # ✅ Log activity
            action_text = f"Edited comment ID {comment.id}"
            if role == "admin":
                log_admin_activity(request.user, action_text, "Comment", comment.id)
            elif role == "editor":
                log_editor_activity(request.user, action_text, "Comment", comment.id)
            else:
                log_activity(request.user, action_text, "Comment", comment.id)

            messages.success(request, "✅ Comment updated successfully.")
            return redirect("post_detail", pk=comment.post.id)
    else:
        form = CommentForm(instance=comment)

    return render(request, "comment_form.html", {"form": form, "comment": comment})




@receiver(pre_delete, sender=Comment)
def send_comment_delete_notification(sender, instance, **kwargs):
    if instance.post:  # check existence
        post = instance.post
        # send notification logic here

# ==================================================================================================================================
# @login_required
# def comment_delete(request, comment_id):
#     comment = get_object_or_404(Comment, id=comment_id, author=request.user)
#     if request.method == "POST":
#         target = comment.post.pk if comment.post else comment.image.pk
#         title = comment.post.title if comment.post else "an image"
#         comment.delete()
#         log_activity(request.user, "deleted a comment", "Comment", comment_id)  # ✅

#         # ✅ Notify post author + current user
#         recipients = set()

#         if comment.post and comment.post.author.user.email:
#             recipients.add(comment.post.author.user.email)

#         if request.user.email:
#             recipients.add(request.user.email)

#         if recipients:
#             send_mail(
#                 "🗑️ Comment Deleted",
#                 f"{request.user.username} deleted a comment on: {title}",
#                 settings.EMAIL_HOST_USER,
#                 list(recipients),
#                 fail_silently=True,
#             )

#         return redirect("post_detail", pk=target)
#     return render(request, "comment_confirm_delete.html", {"comment": comment})
# ==================================================================================================================================================
@login_required
def comment_delete(request, comment_id):
    """Allow only Admins or authorized Editors to delete comments."""
    comment = get_object_or_404(Comment, id=comment_id)

    # ✅ Admin can delete all
    if request.user.is_superuser:
        role = "admin"
    # ✅ Editor must have access
    elif hasattr(request.user, "editor_profile"):
        editor = request.user.editor_profile
        has_access = AccessControl.objects.filter(editor=editor, access_type="comment_delete").exists()
        if not has_access:
            return HttpResponseForbidden("⛔ You don't have delete permission.")
        role = "editor"
    else:
        return HttpResponseForbidden("❌ Not authorized to delete comments.")

    if request.method == "POST":
        post_title = comment.post.title if comment.post else "Unknown Post"
        comment_id_copy = comment.id
        comment.delete()

        # ✅ Log deletion
        action_text = f"Deleted comment ID {comment_id_copy} from '{post_title}'"
        if role == "admin":
            log_admin_activity(request.user, action_text, "Comment", comment_id_copy)
        elif role == "editor":
            log_editor_activity(request.user, action_text, "Comment", comment_id_copy)
        else:
            log_activity(request.user, action_text, "Comment", comment_id_copy)

        messages.success(request, "🗑️ Comment deleted successfully.")
        return redirect("home")

    return render(request, "comment_confirm_delete.html", {"comment": comment})





# ----------------- Likes -----------------
@login_required
def like_post(request, pk):
    post = get_object_or_404(Post, pk=pk)
    like, created = PostLike.objects.get_or_create(post=post, user=request.user)

    if not created:
        like.delete()
        action = "unliked"
    else:
        action = "liked"
        # ✅ notify post owner (exclude self)
        if post.author.user.email and post.author.user != request.user:
            send_mail(
                f"👍 Your Post got a {action}!",
                f"{request.user.username} {action} your post: {post.title}",
                settings.EMAIL_HOST_USER,
                [post.author.user.email],
                fail_silently=True,
            )

    return JsonResponse({"status": "ok", "action": action, "likes_count": post.likes.count()})



@login_required
def like_comment(request, comment_id):
    comment = get_object_or_404(Comment, id=comment_id)
    like, created = CommentLike.objects.get_or_create(comment=comment, user=request.user)

    if not created:
        like.delete()
        action = "unliked"
    else:
        action = "liked"
        # ✅ notify comment author (exclude self)
        if comment.author.email and comment.author != request.user:
            send_mail(
                f"👍 Your Comment got a {action}!",
                f"{request.user.username} {action} your comment:\n{comment.content[:50]}",
                settings.EMAIL_HOST_USER,
                [comment.author.email],
                fail_silently=True,
            )

    return JsonResponse({"status": "ok", "action": action, "likes_count": comment.likes.count()})



# ----------------- Activity List -----------------
@login_required
def activity_list(request):
    activities = Activity.objects.select_related("user").order_by("-created_at")
    return render(request, "activity_list.html", {"activities": activities})


def comment_search(request):
    query = request.GET.get("q", "")
    comments = Comment.objects.all()
    if query:
        comments = comments.filter(
            Q(content__icontains=query) |
            Q(author__username__icontains=query) |
            Q(post__title__icontains=query)
        )
    return render(request, "comments/search_results.html", {"comments": comments, "query": query})


@login_required
def profile_delete(request):
    """Allow only the logged-in user to delete their own profile + account"""
    user = request.user
    if request.method == "POST":
        user.delete()  # This also deletes UserProfile (CASCADE)
        messages.success(request, "Your account and profile have been deleted.")
        return redirect("signup")  # Redirect to signup/login after deletion
    return render(request, "profile_confirm_delete.html", {"user": user})



## ============================================================
# ✅ SUBSCRIPTION SYSTEM (Updated for Profile Integration)
# ============================================================


# ✅ Helper: Check if user has active premium plan
def is_premium_user(user):
    today = date.today()
    active = BillingHistory.objects.filter(user=user, end_date__gte=today).order_by("-end_date").first()
    if active:
        days_left = (active.end_date - today).days
        return True, active.plan.name, days_left, active
    return False, None, 0, None


# ✅ Show All Plans
def plans_view(request):
    post_plans = SubscriptionPlan.objects.filter(category="post")
    video_plans = SubscriptionPlan.objects.filter(category="video")
    return render(request, "plans.html", {
        "post_plans": post_plans,
        "video_plans": video_plans
    })




# ✅ Subscribe to a Plan
@login_required
def subscribe(request, plan_id):
    """Activate a new plan, generate invoice (Stackly Style), store plan history, and log activity."""
    from datetime import date, datetime, timedelta
    from io import BytesIO
    from reportlab.pdfgen import canvas
    from reportlab.lib.pagesizes import letter
    from reportlab.lib.utils import ImageReader
    from reportlab.lib import colors
    from reportlab.platypus import Table, TableStyle
    from django.core.mail import EmailMessage
    from django.conf import settings
    from django.shortcuts import get_object_or_404, redirect
    from django.contrib import messages
    import os

    from .models import SubscriptionPlan, BillingHistory, UserPlanHistory
    from .utils import log_activity

    # ======== 1️⃣ Fetch Plan and User ========
    plan = get_object_or_404(SubscriptionPlan, id=plan_id)
    user = request.user

    start_date = date.today()
    start_time = datetime.now().strftime("%I:%M %p")  # 🕒 Subscription Time
    end_date = start_date + timedelta(days=plan.duration)

    # ======== 2️⃣ Expire Old Plans and Add New One ========
    UserPlanHistory.objects.filter(user=user, status='active').update(status='expired')

    user_plan = UserPlanHistory.objects.create(
        user=user,
        plan=plan,
        start_date=start_date,
        end_date=end_date,
        status='active'
    )

    # ======== 3️⃣ Create Billing Record ========
    billing = BillingHistory.objects.create(
        user=user,
        plan=plan,
        start_date=start_date,
        end_date=end_date,
    )

    # Store subscription time (attach for tracking)
    user_plan.subscription_time = start_time
    billing.subscription_time = start_time
    # user_plan.save(update_fields=["subscription_time"])
    billing.save(update_fields=["subscription_time"])

    # ======== 4️⃣ Generate PDF Invoice ========
    buffer = BytesIO()
    p = canvas.Canvas(buffer, pagesize=letter)
    width, height = letter

    logo_path = os.path.join(settings.BASE_DIR, "static", "images", "stackly_logo.png")
    if os.path.exists(logo_path):
        p.drawImage(ImageReader(logo_path), 60, height - 90, width=80, height=40, mask='auto')

    p.setFont("Helvetica-Bold", 16)
    p.drawString(160, height - 60, "Stackly Technologies Pvt. Ltd.")
    p.setFont("Helvetica", 10)
    p.drawString(160, height - 75, "123 Business Street, Chennai, India")
    p.drawString(400, height - 75, "support@stackly.ai")
    p.drawString(400, height - 88, "+91-9876543210")
    p.line(50, height - 95, 550, height - 95)

    p.setFont("Helvetica-Bold", 18)
    p.drawString(250, height - 115, "INVOICE")

    p.setFont("Helvetica-Bold", 12)
    p.drawString(60, height - 145, "Billed To:")
    p.setFont("Helvetica", 10)
    p.drawString(120, height - 160, f"Username: {user.username}")
    p.drawString(120, height - 175, f"Email: {user.email or 'N/A'}")

    invoice_no = f"INV-{start_date.strftime('%Y%m%d')}-{billing.id}"
    p.setFont("Helvetica-Bold", 12)
    p.drawString(60, height - 205, "Invoice Details:")
    p.setFont("Helvetica", 10)
    p.drawString(120, height - 220, f"Invoice No.: {invoice_no}")
    p.drawString(120, height - 235, f"Issued on: {start_date} at {start_time}")
    p.drawString(120, height - 250, f"Payment Due: {end_date}")

    p.setFont("Helvetica-Bold", 12)
    p.drawString(60, height - 280, "Membership Details")

    data = [
        ["Plan", "Duration (days)", "Start Date", "End Date", "Price (INR)"],
        [plan.name, str(plan.duration), str(start_date), str(end_date), f"{plan.price:.2f}"]
    ]
    table = Table(data, colWidths=[100, 100, 100, 100, 100])
    table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#004d40")),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.whitesmoke),
        ("ALIGN", (0, 0), (-1, -1), "CENTER"),
        ("GRID", (0, 0), (-1, -1), 0.5, colors.gray),
        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
        ("FONTNAME", (0, 1), (-1, -1), "Helvetica"),
    ]))
    table.wrapOn(p, width, height)
    table.drawOn(p, 60, height - 350)

    p.setFont("Helvetica-Bold", 12)
    p.drawString(60, height - 380, "Payment Summary")

    data2 = [
        ["Description", "Amount (INR)"],
        [f"Membership Plan - {plan.name}", f"{plan.price:.2f}"],
        ["Taxes", "0.00"],
        ["Total", f"{plan.price:.2f}"]
    ]
    table2 = Table(data2, colWidths=[200, 100])
    table2.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#00796b")),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.whitesmoke),
        ("ALIGN", (0, 0), (-1, -1), "CENTER"),
        ("GRID", (0, 0), (-1, -1), 0.5, colors.gray),
        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
        ("FONTNAME", (0, 1), (-1, -1), "Helvetica"),
    ]))
    table2.wrapOn(p, width, height)
    table2.drawOn(p, 60, height - 460)

    p.setFont("Helvetica-Bold", 12)
    p.drawString(60, height - 490, "Payment Details")
    p.setFont("Helvetica", 10)
    txn_id = f"TXN{billing.id:05d}{start_date.strftime('%H%M')}"
    p.drawString(120, height - 505, "Payment Mode: Credit Card (Simulated)")
    p.drawString(120, height - 520, f"Transaction ID: {txn_id}")
    p.drawString(120, height - 535, f"Payment Date: {start_date} at {start_time}")

    p.setFont("Helvetica-Oblique", 10)
    p.setFillColorRGB(0.2, 0.6, 0.2)
    p.drawString(60, 70, "Thank you for your purchase. If you have any questions, contact us at support@stackly.ai")
    p.setFillColorRGB(0.2, 0.4, 0.6)
    p.drawString(60, 55, "www.stackly.ai.com")

    p.showPage()
    p.save()
    buffer.seek(0)

    # ======== 5️⃣ Save Invoice in MEDIA Folder ========
    os.makedirs(os.path.join(settings.MEDIA_ROOT, "invoices"), exist_ok=True)
    pdf_filename = f"invoice_{user.username}_{plan.name}.pdf"
    relative_path = os.path.join("invoices", pdf_filename)
    absolute_path = os.path.join(settings.MEDIA_ROOT, relative_path)

    with open(absolute_path, "wb") as f:
        f.write(buffer.getvalue())

    billing.invoice.name = relative_path
    billing.save()

    # ======== 6️⃣ Send Confirmation Email ========
    email = EmailMessage(
        subject=f"Subscription Activated - {plan.name}",
        body=f"""
Hi {user.username},

Your subscription to '{plan.name}' is now active ✅

💰 Plan Price: ₹{plan.price}
🗓 Start Date: {start_date} at {start_time}
📅 End Date: {end_date}

A copy of your invoice is attached.

Thank you for supporting BlogApp!
""",
        from_email=settings.DEFAULT_FROM_EMAIL,
        to=[user.email],
    )
    email.attach(pdf_filename, buffer.getvalue(), "application/pdf")
    email.send(fail_silently=True)

    # ======== 7️⃣ Log Actions (Activity Table) ========
    log_activity(user, "subscribe", "Billing", billing.id)
    log_activity(user, "user_plan_created", "UserPlanHistory", user_plan.id)

    # ======== 8️⃣ Success Redirect ========
    messages.success(request, f"✅ You are now subscribed to {plan.name}!")
    return redirect("profile")


# ✅ Unsubscribe (Cancel Plan)
@login_required
def unsubscribe(request):
    """Cancel active plan, update database, generate PDF receipt, and email user."""
    if request.method != "POST":
        messages.warning(request, "⚠️ Invalid request.")
        return redirect("profile")

    from datetime import datetime, date
    from io import BytesIO
    from reportlab.pdfgen import canvas
    from reportlab.lib.pagesizes import letter
    from reportlab.lib.utils import ImageReader
    from django.core.mail import EmailMessage
    import os
    from django.conf import settings
    from .models import BillingHistory, UserPlanHistory
    from .utils import log_activity

    user = request.user

    # ✅ Find Active Billing Record
    active = BillingHistory.objects.filter(
        user=user, end_date__gte=date.today()
    ).order_by("-end_date").first()

    if not active:
        messages.info(request, "You don’t have any active subscription.")
        return redirect("profile")

    # 🕓 Keep track of old date before modifying
    old_end_date = active.end_date
    cancelled_date = date.today()
    cancelled_time = datetime.now().strftime("%I:%M %p")

    # ✅ Cancel Subscription Immediately
    active.end_date = cancelled_date
    active.save(update_fields=["end_date"])

    # ✅ Update UserPlanHistory Status & Record Time
    UserPlanHistory.objects.filter(user=user, status="active").update(
        status="cancelled",
        end_date=cancelled_date,
    )

    # --- Optionally store cancelled_time for recordkeeping ---
    active.cancelled_time = cancelled_time
    active.save(update_fields=["cancelled_time"])

    # === Generate PDF Cancellation Receipt ===
    buffer = BytesIO()
    p = canvas.Canvas(buffer, pagesize=letter)
    width, height = letter

    # --- Header ---
    logo_path = os.path.join(settings.BASE_DIR, "static", "images", "stackly_logo.png")
    if os.path.exists(logo_path):
        p.drawImage(ImageReader(logo_path), 60, height - 100, width=80, height=50, mask='auto')

    p.setFont("Helvetica-Bold", 20)
    p.setFillColorRGB(0.8, 0.1, 0.1)
    p.drawString(180, height - 70, "CANCELLATION RECEIPT")

    p.setFont("Helvetica", 10)
    p.setFillColorRGB(0, 0, 0)
    p.drawString(400, height - 50, "support@stackly.ai")
    p.drawString(400, height - 65, "+91-9876543210")
    p.drawString(400, height - 80, "www.stackly.ai.com")
    p.line(50, height - 90, 550, height - 90)

    # --- Company Info ---
    p.setFont("Helvetica-Bold", 12)
    p.drawString(60, height - 120, "Stackly Technologies Pvt. Ltd.")
    p.setFont("Helvetica", 10)
    p.drawString(60, height - 135, "123 Business Street, Chennai, India")

    # --- Customer Info ---
    p.setFont("Helvetica-Bold", 12)
    p.drawString(60, height - 165, "Billed To:")
    p.setFont("Helvetica", 10)
    p.drawString(120, height - 180, f"Username: {user.username}")
    p.drawString(120, height - 195, f"Email: {user.email or 'N/A'}")

    # --- Cancellation Info ---
    cancel_id = f"CNCL-{cancelled_date.strftime('%Y%m%d')}-{active.id}"
    p.setFont("Helvetica-Bold", 12)
    p.drawString(60, height - 225, "Cancellation Details:")
    p.setFont("Helvetica", 10)
    p.drawString(120, height - 240, f"Cancellation No.: {cancel_id}")
    p.drawString(120, height - 255, f"Cancelled On: {cancelled_date} at {cancelled_time}")
    p.drawString(120, height - 270, f"Original Plan: {active.plan.name}")
    p.drawString(120, height - 285, f"Plan Price: ₹{active.plan.price:.2f}")

    # --- Summary ---
    p.setFont("Helvetica-Bold", 12)
    p.drawString(60, height - 315, "Summary:")
    p.setFont("Helvetica", 10)
    p.drawString(120, height - 330, f"Start Date: {active.start_date}")
    p.drawString(120, height - 345, f"Previous End Date: {old_end_date}")
    p.drawString(120, height - 360, f"Cancelled Time: {cancelled_time}")
    p.drawString(120, height - 375, "Status: ❌ Subscription Cancelled")

    # --- Footer ---
    p.setFont("Helvetica-Oblique", 10)
    p.setFillColorRGB(0.6, 0, 0)
    p.drawString(60, 60, "We’re sorry to see you go. Thank you for using Stackly Premium!")
    p.setFillColorRGB(0, 0, 0)
    p.drawString(60, 45, "If you have any questions, contact us at support@stackly.ai")
    p.setFillColorRGB(0.2, 0.4, 0.6)
    p.drawString(60, 30, "www.stackly.ai.com")

    p.showPage()
    p.save()
    buffer.seek(0)

    # ✅ Save PDF to /media/cancellations
    os.makedirs(os.path.join(settings.MEDIA_ROOT, "cancellations"), exist_ok=True)
    pdf_filename = f"cancel_invoice_{user.username}_{active.plan.name}.pdf"
    pdf_path = os.path.join("cancellations", pdf_filename)
    absolute_path = os.path.join(settings.MEDIA_ROOT, pdf_path)
    with open(absolute_path, "wb") as f:
        f.write(buffer.getvalue())

    active.invoice = pdf_path
    active.save(update_fields=["invoice"])

    # ✅ Log Activity
    log_activity(user, "unsubscribe", "Billing", active.id)
    log_activity(user, "user_plan_cancelled", "UserPlanHistory", active.id)

    # ✅ Send Email Notification
    if user.email:
        email = EmailMessage(
            subject=f"Subscription Cancelled – {active.plan.name}",
            body=f"""
Hi {user.username},

Your subscription to '{active.plan.name}' has been cancelled.

🧾 Cancellation ID: {cancel_id}
🗓 Cancelled On: {cancelled_date} at {cancelled_time}
💰 Plan Price: ₹{active.plan.price}

A receipt is attached for your records.

Thank you for using Stackly Premium!
""",
            from_email=getattr(settings, "DEFAULT_FROM_EMAIL", "no-reply@stackly.ai"),
            to=[user.email],
        )
        email.attach(pdf_filename, buffer.getvalue(), "application/pdf")
        email.send(fail_silently=True)

    messages.success(request, "❌ Your subscription has been cancelled successfully.")
    return redirect("profile")





# ✅ Billing History
@login_required
def billing_history(request):
    """Show all past subscriptions & invoices."""
    history = BillingHistory.objects.filter(user=request.user).order_by("-start_date")
    return render(request, "billing_history.html", {"billings": history})


# ✅ Download Invoice / Receipt Anytime
@login_required
def download_receipt(request, billing_id):
    """Allow user to download any invoice again."""
    billing = get_object_or_404(BillingHistory, id=billing_id, user=request.user)
    file_path = os.path.join(settings.MEDIA_ROOT, billing.invoice.name)

    if not os.path.exists(file_path):
        messages.error(request, "Receipt not available.")
        return redirect("billing_history")

    return FileResponse(open(file_path, "rb"), as_attachment=True, filename=os.path.basename(file_path))

@login_required
def video_upload(request):
    premium, _, _, _ = is_premium_user(request.user)
    if not premium:
        messages.error(request, "⚠️ This feature is available only for Premium users.")
        return redirect("profile")
    return render(request, "video_upload.html")


def create_default_plans():
    from .models import SubscriptionPlan
    plans = [
        ("Normal", 0, 30, 1),
        ("Plus", 299, 60, 3),
        ("Pro", 599, 180, 10),
        ("Premium", 999, 365, 0),  # 0 = unlimited
    ]
    for name, price, duration, limit in plans:
        SubscriptionPlan.objects.get_or_create(
            name=name,
            defaults={'price': price, 'duration': duration, 'post_limit_per_day': limit}
        )
    print("✅ Default plans created or updated.")

from datetime import date
from .models import UserPlanHistory

def get_user_plan(user):
    """Return only active plan, otherwise None."""
    plan_history = UserPlanHistory.objects.filter(
        user=user, 
        status='active', 
        end_date__gte=date.today()
    ).order_by('-end_date').first()
    
    if plan_history:
        return plan_history.plan, plan_history
    return None, None


from django.contrib.auth.decorators import user_passes_test
from django.shortcuts import render
from .models import UserProfile, BillingHistory, Activity

@user_passes_test(lambda u: u.is_superuser)
def admin_dashboard_view(request):
    users = User.objects.all().order_by("username")
    plans = BillingHistory.objects.all().order_by("-start_date")
    activities = Activity.objects.all().order_by("-timestamp")[:50]

    return render(request, "admin_dashboard.html", {
        "users": users,
        "plans": plans,
        "activities": activities
    })


from django.contrib.auth.decorators import login_required, user_passes_test
from django.shortcuts import render
from django.http import HttpResponse


# ✅ Helper — only allow superusers
def admin_required(user):
    return user.is_authenticated and user.is_superuser


# ✅ Admin Dashboard View
from django.contrib.auth.decorators import login_required, user_passes_test
from django.contrib.auth.models import User
from django.db.models import Count
from django.shortcuts import render
from django.utils import timezone
from .models import (
    Post, Comment, PostLike, Image,
    BillingHistory, SubscriptionPlan, Activity, AdminActivity
)


def admin_required(user):
    return user.is_authenticated and user.is_superuser


@login_required
@user_passes_test(admin_required)
def admin_analytics(request):
    """
    Admin dashboard — dynamic real-time analytics
    """

    # ✅ Core Stats
    total_users = User.objects.filter(is_superuser=False).count()
    total_plans = SubscriptionPlan.objects.count()
    total_posts = Post.objects.count()
    total_comments = Comment.objects.count()

    # ✅ API/Activity Tracking
    today = timezone.now().date()
    daily_api_usage = Activity.objects.filter(timestamp__date=today).count()


    # ✅ Determine Top Active User
    top_user = (
        User.objects.filter(is_superuser=False)
        .annotate(total_actions=Count('activities'))
        .order_by('-total_actions')
        .first()
    )
    top_username = top_user.username if top_user else "—"

    # ✅ Prepare user list for dropdown
    users = User.objects.filter(is_superuser=False).annotate(
        post_count=Count('userprofile__posts', distinct=True),
        comment_count=Count('comment', distinct=True),
    )

    # ✅ User selection (for detailed view)
    selected_user_id = request.GET.get("user_id")
    selected_user = None
    user_stats = {}

    if selected_user_id:
        try:
            selected_user = User.objects.get(id=selected_user_id)
            user_stats = {
                "posts": Post.objects.filter(author__user=selected_user).count(),
                "comments": Comment.objects.filter(author=selected_user).count(),
                "likes_given": PostLike.objects.filter(user=selected_user).count(),
                "likes_received": PostLike.objects.filter(post__author__user=selected_user).count(),
                "images_uploaded": Image.objects.filter(uploaded_by__user=selected_user).count(),
                "billing_records": BillingHistory.objects.filter(user=selected_user).count(),
                "activities": Activity.objects.filter(user=selected_user).count(),
            }

            # ✅ Log the admin action
            AdminActivity.objects.create(
                admin=request.user,
                action=f"Viewed analytics for {selected_user.username}",
                target_user=selected_user,
            )

        except User.DoesNotExist:
            selected_user = None

    return render(request, "admin_analytics.html", {
        # Summary stats
        "total_users": total_users,
        "total_plans": total_plans,
        "total_posts": total_posts,
        "total_comments": total_comments,
        "daily_api_usage": daily_api_usage,
        "top_username": top_username,

        # User dropdown + details
        "users": users,
        "selected_user": selected_user,
        "user_stats": user_stats,
    })

from django.shortcuts import render
from django.contrib.auth.decorators import login_required


@login_required
def home(request):
    """
    Home page for normal users.
    """
    return render(request, "home.html")


from django.shortcuts import render
from django.http import JsonResponse
from django.contrib.auth import authenticate
from .models import APIKeyUsage
import secrets
from django.utils import timezone

# ---------------------- API KEY MANAGEMENT ----------------------

def api_key_page(request):
    """Render the API Key & Usage page."""
    return render(request, "api_key.html")


def generate_api_key(request):
    """Generate or regenerate an API key."""
    if request.method == "POST":
        username = request.POST.get("username")
        password = request.POST.get("password")
        user = authenticate(username=username, password=password)

        if not user:
            return JsonResponse({"error": "Invalid credentials"}, status=403)

        api_entry, created = APIKeyUsage.objects.get_or_create(user=user)
        if not created:
            api_entry.regenerate_key()
            message = "🔁 API key regenerated successfully"
        else:
            api_entry.api_key = secrets.token_hex(32)
            api_entry.save()
            message = "✅ New API key generated successfully"

        return JsonResponse({
            "username": user.username,
            "api_key": api_entry.api_key,
            "total_requests": api_entry.total_requests,
            "message": message
        })
    return JsonResponse({"error": "Invalid request"}, status=400)


def get_api_usage(request):
    """Return usage details for a given user."""
    username = request.GET.get("username")
    password = request.GET.get("password")
    user = authenticate(username=username, password=password)

    if not user:
        return JsonResponse({"error": "Invalid credentials"}, status=403)

    try:
        api_entry = APIKeyUsage.objects.get(user=user)
        return JsonResponse({
            "username": user.username,
            "api_key": api_entry.api_key,
            "total_requests": api_entry.total_requests,
            "last_used": api_entry.last_used,
            "created_at": api_entry.created_at
        })
    except APIKeyUsage.DoesNotExist:
        return JsonResponse({"error": "API key not found"}, status=404)

from django.http import JsonResponse
from .utils import track_api_usage  # ✅ import decorator


@track_api_usage
def all_posts(request):
    """
    ✅ Returns all blog posts (protected by API key).
    Each valid request increases API usage count in the database.
    """
    posts = Post.objects.all().values("title", "author__username", "created_at")
    return JsonResponse(list(posts), safe=False)


@track_api_usage
def my_protected_view(request):
    return JsonResponse({"message": "Hello, API key user!"})

@login_required
@user_passes_test(lambda u: u.is_superuser)
def manage_editors(request):
    users = User.objects.all()
    return render(request, "manage_editors.html", {"users": users})


# ==========================
# ✅ Safe Helper Function
# ==========================
def get_editor_permissions(user):
    """Return a list of access types for this user's editor profile, if any."""
    if hasattr(user, "editor_profile"):
        return list(user.editor_profile.permissions.values_list("access_type", flat=True))
    return []

from django.contrib.auth.decorators import login_required
from django.shortcuts import render
from .models import Comment

@login_required
def comment_list(request):
    """Show all comments (edit/delete based on role)."""
    comments = Comment.objects.all().order_by('-created_at')
    return render(request, "comments/comment_list.html", {"comments": comments})


from django.contrib.auth.decorators import user_passes_test
from django.contrib.auth.models import User
from django.shortcuts import render, redirect, get_object_or_404
from django.contrib import messages
from .models import Post, Comment, UserProfile, BillingHistory

# ✅ Admin-only Access
def admin_required(user):
    return user.is_authenticated and user.is_superuser


@login_required
@user_passes_test(lambda u: u.is_superuser)
def admin_manage_users(request):
    users = User.objects.all()
    return render(request, "manage_users.html", {"users": users})


# ✅ Admin user detail view (final fixed version)
from django.shortcuts import render, get_object_or_404, redirect
from django.contrib.auth.decorators import login_required, user_passes_test
from django.contrib.auth.models import User
from .models import UserProfile, Post, Comment, BillingHistory

@login_required
@user_passes_test(lambda u: u.is_superuser)
def admin_user_detail(request, user_id):
    """Admin: View a user's full details — profile, posts, comments, billing"""
    user_obj = get_object_or_404(User, id=user_id)
    profile = UserProfile.objects.filter(user=user_obj).first()

    # ✅ Correct FK usage for each model
    posts = Post.objects.filter(author=profile) if profile else []
    comments = Comment.objects.filter(author=user_obj)
    billings = BillingHistory.objects.filter(user=user_obj)

    context = {
        "user_obj": user_obj,
        "profile": profile,
        "posts": posts,
        "comments": comments,
        "billings": billings,
    }
    return render(request, "user_detail.html", context)




@login_required
@user_passes_test(admin_required)
def admin_user_delete(request, user_id):
    """Allow admin to delete user and all related content."""
    user = get_object_or_404(User, id=user_id)
    if request.method == "POST":
        username = user.username
        user.delete()
        messages.success(request, f"🗑️ User '{username}' and related data deleted successfully.")
        return redirect("admin_manage_users")
    return render(request, "user_confirm_delete.html", {"user_obj": user})



from django.contrib.auth.models import User
from django.contrib import messages

from django.contrib.auth.decorators import login_required
from django.shortcuts import get_object_or_404, redirect
from django.contrib import messages
from django.http import HttpResponseForbidden
from django.contrib.auth.models import User
from .models import Editor
from .utils import log_activity

@login_required
def promote_to_editor(request, user_id):
    """Allow only superusers to promote a normal user into an Editor."""
    if not request.user.is_superuser:
        return HttpResponseForbidden("❌ Only Admin can promote users.")

    user = get_object_or_404(User, id=user_id)

    # ✅ Safe get_or_create prevents duplicate editor entries
    editor, created = Editor.objects.get_or_create(user=user)

    if created:
        log_activity(request.user, f"promoted {user.username} to Editor", "Editor", user.id)
        messages.success(request, f"{user.username} has been promoted to Editor ✅")
    else:
        messages.info(request, f"{user.username} is already an Editor ⚠️")

    return redirect("admin_manage_users")



@login_required
def remove_editor(request, user_id):
    """Admin can remove Editor role."""
    if not request.user.is_superuser:
        return HttpResponseForbidden("❌ Only Admin can remove editors.")

    user = get_object_or_404(User, id=user_id)
    if hasattr(user, "editor"):
        user.editor.delete()
        log_activity(request.user, f"removed editor role from {user.username}", "Editor", user.id)
        messages.success(request, f"{user.username} is no longer an Editor ❌")
    else:
        messages.warning(request, f"{user.username} is not an Editor.")

    return redirect("admin_manage_users")



from django.contrib.auth.decorators import login_required
from django.shortcuts import render, redirect, get_object_or_404
from django.http import HttpResponseForbidden
from django.contrib import messages
from django.contrib.auth.models import User
from .models import Editor, AccessControl
from .utils import log_activity, log_admin_activity


@login_required
def admin_manage_users(request):
    """Admin view: list all users and show actions."""
    if not request.user.is_superuser:
        return HttpResponseForbidden("❌ Only Admin can access this page.")

    users = User.objects.all().select_related("editor_profile")  # ✅ preload editor relation

    return render(request, "manage_users.html", {"users": users})




@login_required
def manage_editor_access(request, editor_id):
    """Admin grants or removes specific access for editors."""
    if not request.user.is_superuser:
        return HttpResponseForbidden("⛔ Only admins can manage editor access.")

    editor = get_object_or_404(Editor, id=editor_id)
    current_access = list(editor.access_controls.values_list("access_type", flat=True))

    if request.method == "POST":
        selected_access = request.POST.getlist("access")

        # Clear old permissions and apply new ones
        AccessControl.objects.filter(editor=editor).delete()
        for access in selected_access:
            AccessControl.objects.create(
                editor=editor,
                access_type=access,
                granted_by=request.user,
            )

        # ✅ Log both admin and global activity
        access_list = ", ".join(selected_access) or "no permissions"
        log_admin_activity(
            request.user,
            f"Updated access for editor '{editor.user.username}' → {access_list}",
            target_type="Editor",
            target_id=editor.id,
        )
        log_activity(
            request.user,
            f"Updated access for editor '{editor.user.username}' → {access_list}",
            "Editor",
            editor.id,
        )

        messages.success(request, f"✅ Access updated for {editor.user.username}")
        return redirect("admin_manage_users")

    return render(
        request,
        "manage_editor_access.html",
        {
            "editor": editor,
            "access_types": [choice[0] for choice in AccessControl.ACCESS_CHOICES],
            "current_access": current_access,
        },
    )





from django.contrib.auth.decorators import login_required, user_passes_test
from django.shortcuts import get_object_or_404, redirect
from django.contrib.auth.models import User
from .models import Editor, AccessControl
from .utils import log_activity


# ✅ Admin-only: Create an editor account for a user
@login_required
@user_passes_test(lambda u: u.is_superuser)
def make_editor(request, user_id):
    """Convert a normal user into an Editor with default access."""
    user = get_object_or_404(User, id=user_id)
    if not hasattr(user, "editor_profile"):
        Editor.objects.create(user=user)
        # Optional: give basic default permission
        AccessControl.objects.create(editor=user.editor_profile, access_type="comment_edit")

        log_activity(request.user, f"Promoted {user.username} to Editor", "Editor", user.id)
    return redirect("manage_editors")


# ✅ Admin-only: Remove editor role
@login_required
@user_passes_test(lambda u: u.is_superuser)
def remove_editor(request, user_id):
    """Revoke editor role and all permissions."""
    user = get_object_or_404(User, id=user_id)
    if hasattr(user, "editor_profile"):
        user.editor_profile.delete()
        log_activity(request.user, f"Removed {user.username} from Editor role", "Editor", user.id)
    return redirect("manage_editors")


@login_required
def user_profile_view(request, user_id):
    user_profile = get_object_or_404(User, id=user_id)

    # Admins and Editors can view any profile
    if request.user.is_superuser or hasattr(request.user, "editor_profile"):
        pass
    # Normal users can view only their own
    elif request.user.id != user_profile.id:
        return HttpResponseForbidden("🚫 You are not allowed to view this profile")

    return render(request, "user_profile.html", {"profile_user": user_profile})


@login_required
def post_edit(request, pk):
    post = get_object_or_404(Post, pk=pk)

    # ✅ Admin can always edit
    if request.user.is_superuser:
        pass

    # ✅ Editor must have 'post_edit' permission
    elif hasattr(request.user, "editor_profile"):
        editor = request.user.editor_profile
        has_access = AccessControl.objects.filter(
            editor=editor, access_type="post_edit"
        ).exists()
        if not has_access:
            return HttpResponseForbidden("⛔ You are not authorized to edit posts")

    # ❌ Normal users can only edit their own posts
    elif post.author != request.user:
        return HttpResponseForbidden("⛔ You can edit only your own posts")

    # --- Handle POST ---
    if request.method == "POST":
        form = PostForm(request.POST, instance=post)
        if form.is_valid():
            form.save()
            log_activity(request.user, "edited a post", "Post", post.id)
            return redirect("post_detail", pk=post.pk)
    else:
        form = PostForm(instance=post)

    return render(request, "post_edit.html", {"form": form, "post": post})


@login_required
def comment_edit(request, pk):
    comment = get_object_or_404(Comment, pk=pk)

    # ✅ Admin full access
    if request.user.is_superuser:
        pass

    # ✅ Editor must have 'comment_edit' permission
    elif hasattr(request.user, "editor_profile"):
        editor = request.user.editor_profile
        has_access = AccessControl.objects.filter(
            editor=editor, access_type="comment_edit"
        ).exists()
        if not has_access:
            return HttpResponseForbidden("⛔ Admin has not granted comment edit access to you.")

    # ❌ Normal user — only their own comment
    elif comment.user != request.user:
        return HttpResponseForbidden("🚫 You can edit only your own comments.")

    # --- Form Submission ---
    if request.method == "POST":
        form = CommentForm(request.POST, instance=comment)
        if form.is_valid():
            form.save()
            log_activity(request.user, "edited a comment", "Comment", comment.id)
            return redirect("post_detail", pk=comment.post.pk)
    else:
        form = CommentForm(instance=comment)

    return render(request, "comment_edit.html", {"form": form, "comment": comment})


from django.contrib.auth.decorators import login_required
from django.http import HttpResponseForbidden
from django.contrib.auth.models import User
from .models import Post, Comment

@login_required
def editor_dashboard(request):
    """Dashboard for editors showing users, posts, comments."""
    if not hasattr(request.user, "editor_profile"):
        return HttpResponseForbidden("⛔ Only editors can access this page.")

    users = User.objects.all()
    posts = Post.objects.all().select_related("author")
    comments = Comment.objects.all().select_related("post", "author")

    # ✅ Pull access permissions from AccessControl model
    editor = request.user.editor_profile
    editor_permissions = list(editor.access_controls.values_list("access_type", flat=True))

    print("DEBUG:", editor_permissions)  # optional debug line

    return render(request, "editor_dashboard.html", {
        "users": users,
        "posts": posts,
        "comments": comments,
        "editor_permissions": editor_permissions,
    })

# ====================================================================================================================
# ==============================chat==================================================================================

# from django.shortcuts import render, redirect
# from django.contrib.auth.decorators import login_required
# from django.contrib.auth.models import User
# from django.contrib.sessions.models import Session
# from django.utils import timezone
# from .models import ChatMessage, ChatRoom

# from django.shortcuts import render, redirect
# from django.contrib.auth.decorators import login_required
# from django.contrib.auth.models import User


# # ===============================
# # 🔹 Global Chat View
# # ===============================
# from django.utils import timezone
# from django.contrib.auth.models import User
# from .models import ActiveUser

# def get_online_users():
#     """Return all users active within the last 5 minutes."""
#     active_threshold = timezone.now() - timezone.timedelta(minutes=5)
#     active_user_ids = (
#         ActiveUser.objects
#         .filter(last_seen__gte=active_threshold)
#         .values_list("user_id", flat=True)
#     )
#     return User.objects.filter(id__in=active_user_ids)




# # ===============================
# # 🔹 Chat Room View (with user list)
# # ===============================
# from django.utils import timezone
# from .models import ChatMessage
# from django.contrib.auth.models import User
# from django.db.models import Q

# online_users = set()  # store online usernames temporarily

# @login_required
# def chat_room(request, room_name="global_chat"):
#     """Show global chat with online users and history"""
#     global online_users
#     online_users.add(request.user.username)

#     # Load all chat messages sorted by time
#     messages = ChatMessage.objects.all().order_by("timestamp")
#     users = User.objects.exclude(id=request.user.id)

#     context = {
#         "room_name": room_name,
#         "users": users,
#         "messages": messages,
#         "online_users": list(online_users),
#     }
#     return render(request, "chat.html", context)


# from django.views.decorators.csrf import csrf_exempt
# from django.http import JsonResponse

# @csrf_exempt
# @login_required
# def send_message(request):
#     """Receive message via AJAX and save"""
#     if request.method == "POST":
#         msg = request.POST.get("message", "").strip()
#         if msg:
#             ChatMessage.objects.create(user=request.user, message=msg)
#         return JsonResponse({"status": "ok"})
#     return JsonResponse({"status": "error"})



# # ===============================
# # 🔹 Private Chat Redirect View
# # ===============================
# @login_required
# def start_private_chat(request, user_id):
#     """Redirects to a unique private room between two users."""
#     try:
#         target_user = User.objects.get(id=user_id)
#     except User.DoesNotExist:
#         return redirect('profile')  # fallback if invalid

#     current_user = request.user
#     # Generate a unique room name using both user IDs
#     room_name = f"private_{min(current_user.id, target_user.id)}_{max(current_user.id, target_user.id)}"

#     return redirect('private_chat', room_name=room_name)



# # ✅ Global chat view (shared by everyone)
# from django.contrib.auth.decorators import login_required
# from django.utils import timezone
# from django.contrib.auth.models import User
# from django.shortcuts import render, redirect
# from .models import ChatMessage
#  # remove if this function is in same file


# @login_required
# def chat_view(request):
#     """💬 Global chat room with online + private users below."""
#     room_name = "Global Chat"

#     # Save new global message
#     if request.method == "POST":
#         message_text = request.POST.get("message")
#         if message_text:
#             ChatMessage.objects.create(user=request.user, message=message_text)
#             return redirect("chat_view")

#     # Global messages only (room=None)
#     messages = ChatMessage.objects.filter(room__isnull=True).order_by("timestamp")

#     # Mark unread global messages as read
#     ChatMessage.objects.filter(is_read=False, room__isnull=True).exclude(user=request.user).update(is_read=True)

#     # ✅ Get online users
#     online_users = get_online_users()

#     # ✅ Get users with private chat history
#     private_chats = User.objects.filter(
#         id__in=ChatMessage.objects.filter(room__is_private=True)
#         .exclude(user=request.user)
#         .values_list("user", flat=True)
#         .distinct()
#     )

#     # ✅ Unread message count
#     unread_counts = get_unread_counts(request.user)

#     context = {
#         "room_name": room_name,
#         "messages": messages,
#         "online_users": online_users,
#         "private_chats": private_chats,
#         "unread_counts": unread_counts,
#     }

#     return render(request, "chat.html", context)
# from django.shortcuts import render, redirect
# from django.contrib.auth.decorators import login_required
# from django.contrib.auth.models import User
# from django.utils import timezone
# from django.db.models import Count
# from django.template.loader import render_to_string
# from django.http import JsonResponse
# from django.contrib.sessions.models import Session

# from .models import ChatMessage, ChatRoom, ActiveUser


# # ==========================================================
# # 🟢 ONLINE USERS FUNCTION
# # ==========================================================
# def get_online_users():
#     """Return users currently active (based on ActiveUser and active sessions)."""
#     # 1️⃣ Users with active sessions
#     active_sessions = Session.objects.filter(expire_date__gte=timezone.now())
#     user_ids = [s.get_decoded().get('_auth_user_id') for s in active_sessions if s.get_decoded().get('_auth_user_id')]
#     user_ids = list(set(user_ids))
#     session_users = list(User.objects.filter(id__in=user_ids))

#     # 2️⃣ Users active in the last 3 minutes
#     active_threshold = timezone.now() - timezone.timedelta(minutes=3)
#     recent_user_ids = ActiveUser.objects.filter(last_seen__gte=active_threshold).values_list("user_id", flat=True)
#     recent_users = list(User.objects.filter(id__in=recent_user_ids))

#     # 3️⃣ Merge both lists uniquely
#     final_users = {u.id: u for u in session_users + recent_users}.values()
#     return final_users


# # ==========================================================
# # 🔔 UNREAD MESSAGE COUNTS
# # ==========================================================
# def get_unread_counts(current_user):
#     """Return unread message counts per sender."""
#     unread_data = (
#         ChatMessage.objects
#         .filter(is_read=False)
#         .exclude(user=current_user)
#         .values('user')
#         .annotate(unread_count=Count('id'))
#     )
#     return {entry['user']: entry['unread_count'] for entry in unread_data}


# # ==========================================================
# # 💬 GLOBAL CHAT VIEW
# # ==========================================================
# @login_required
# def chat_view(request):
#     """💬 Global chat page with online users + private chats."""
#     room_name = "Global Chat"

#     # Handle message sending
#     if request.method == "POST":
#         message_text = request.POST.get("message")
#         if message_text:
#             ChatMessage.objects.create(user=request.user, message=message_text)
#             return redirect("chat_view")

#     # Load messages (global only)
#     messages = ChatMessage.objects.filter(room__isnull=True).order_by("timestamp")

#     # Mark global unread messages as read
#     ChatMessage.objects.filter(is_read=False, room__isnull=True).exclude(user=request.user).update(is_read=True)

#     # Fetch online users
#     online_users = get_online_users()

#     # Fetch users with private chat history
#     private_chats = User.objects.filter(
#         id__in=ChatMessage.objects.filter(room__is_private=True)
#         .exclude(user=request.user)
#         .values_list("user", flat=True)
#         .distinct()
#     )

#     # Unread message counts
#     unread_counts = get_unread_counts(request.user)

#     context = {
#         "room_name": room_name,
#         "messages": messages,
#         "online_users": online_users,
#         "private_chats": private_chats,
#         "unread_counts": unread_counts,
#     }
#     return render(request, "chat.html", context)


# # ==========================================================
# # 🔄 PARTIAL AJAX REFRESH
# # ==========================================================
# @login_required
# def online_users_partial(request):
#     """Returns an HTML snippet for refreshing the online user list."""
#     online_users = get_online_users()
#     unread_counts = get_unread_counts(request.user)
#     private_chats = User.objects.exclude(id=request.user.id)

#     html = render_to_string(
#         "partials/online_users.html",
#         {
#             "online_users": online_users,
#             "unread_counts": unread_counts,
#             "private_chats": private_chats,
#             "request": request,
#         },
#     )
#     return JsonResponse({"html": html})




# # ✅ Private chat between two users
# @login_required
# def private_chat_room(request, room_name):
#     """
#     Private chat between two users.
#     Ensures consistent room naming (e.g., private_2_3) 
#     and displays the other user's name dynamically.
#     """

#     # ✅ Step 1: Normalize and extract user IDs safely
#     parts = room_name.replace("private_", "").split("_")
#     if len(parts) != 2:
#         return redirect("chat_view")  # fallback safety

#     user1_id, user2_id = sorted(map(int, parts))
#     room_name = f"private_{user1_id}_{user2_id}"

#     # ✅ Step 2: Create or get private room
#     room, created = ChatRoom.objects.get_or_create(name=room_name, is_private=True)
#     room.participants.add(request.user)

#     # ✅ Step 3: Identify the other user
#     other_user_id = user2_id if request.user.id == user1_id else user1_id
#     other_user = User.objects.get(id=other_user_id)

#     # ✅ Step 4: Handle message submission
#     if request.method == "POST":
#         message_text = request.POST.get("message")
#         if message_text:
#             ChatMessage.objects.create(user=request.user, room=room, message=message_text)
#             return redirect("private_chat", room_name=room_name)  # prevents re-POST

#     # ✅ Step 5: Mark all unread messages from the other user as read
#     ChatMessage.objects.filter(room=room, is_read=False).exclude(user=request.user).update(is_read=True)

#     # ✅ Step 6: Fetch all messages for this room
#     messages = ChatMessage.objects.filter(room=room).order_by("timestamp")

#     # ✅ Step 7: Get active (online) users — via your ActiveUser table or fallback
#     online_users = get_online_users()

#     # ✅ Step 8: Get unread counts for sidebar badges
#     unread_counts = get_unread_counts(request.user)

#     # ✅ Step 9: Fetch all users with whom current user has private chats
#     private_chats = User.objects.filter(
#         id__in=ChatMessage.objects.filter(room__is_private=True)
#         .exclude(user=request.user)
#         .values_list("user", flat=True)
#         .distinct()
#     )

#     # ✅ Step 10: Render template with full context
#     context = {
#         "room_name": f"💬 Chat with {other_user.username}",
#         "messages": messages,
#         "online_users": online_users,
#         "unread_counts": unread_counts,
#         "other_user": other_user,
#         "private_chats": private_chats,
#     }

#     return render(request, "chat.html", context)

# # blog_app/views.py
# from django.shortcuts import render, redirect
# from django.contrib.auth.models import User
# from .models import ChatMessage, Notification
# from .utils import send_chat_notification  # for WebSocket push

# def private_chat(request, receiver_id):
#     """Send and receive chat messages; trigger DB + live notification."""
#     receiver = User.objects.get(id=receiver_id)

#     if request.method == "POST":
#         message_text = request.POST.get("message")

#         if message_text:
#             # ✅ 1️⃣ Save the chat message
#             ChatMessage.objects.create(
#                 sender=request.user,
#                 receiver=receiver,
#                 message=message_text
#             )

#             # ✅ 2️⃣ Create notification entry in DB
#             notif = Notification.objects.create(
#                 sender=request.user,
#                 receiver=receiver,
#                 message=message_text,
#                 is_read=False
#             )

#             # ✅ 3️⃣ Push live WebSocket notification
#             send_chat_notification(request.user, receiver, message_text)

#         return redirect("private_chat", receiver_id=receiver_id)

#     # ✅ 4️⃣ Load chat history
#     messages = ChatMessage.objects.filter(
#         sender__in=[request.user, receiver],
#         receiver__in=[request.user, receiver]
#     ).order_by("timestamp")

#     return render(request, "chat/private_chat.html", {
#         "messages": messages,
#         "receiver": receiver,
#     })




# from django.contrib.auth.models import User
# from django.db.models.signals import post_save
# from django.dispatch import receiver
# from django.utils import timezone

# @receiver(post_save, sender=User)
# def update_last_active(sender, instance, **kwargs):
#     """Update last active time whenever user is saved."""
#     instance.profile_last_active = timezone.now()



# @login_required
# def search_user(request):
#     """Search a user by username and redirect to private chat if found."""
#     query = request.GET.get("q", "").strip()
#     if not query:
#         return redirect("chat_view")

#     try:
#         user = User.objects.get(username__iexact=query)
#         if user == request.user:
#             return redirect("chat_view")  # can't chat with yourself
#         room_name = f"private_{min(request.user.id, user.id)}_{max(request.user.id, user.id)}"
#         return redirect(f"/chat/private/{room_name}/")
#     except User.DoesNotExist:
#         return render(request, "chat.html", {
#             "messages": [],
#             "room_name": "User not found ❌",
#             "private_chats": User.objects.exclude(id=request.user.id),
#             "unread_counts": {},
#         })


# from asgiref.sync import async_to_sync
# from channels.layers import get_channel_layer
# from .models import Notification

# def notify_user(user, message):
#     Notification.objects.create(user=user, message=message)
#     channel_layer = get_channel_layer()
#     async_to_sync(channel_layer.group_send)(
#         f"notifications_{user.username}",
#         {"type": "send_notification", "message": message},
#     )

# from django.contrib.auth.decorators import login_required
# from django.shortcuts import render
# from .models import Notification

# @login_required
# def notifications_page(request):
#     """Display all notifications for the logged-in user."""
#     user = request.user

#     # Fetch both global and private notifications (optional filters)
#     global_notifs = Notification.objects.filter(receiver=user, message__icontains="Global Chat")
#     private_notifs = Notification.objects.filter(receiver=user, message__icontains="Private Chat")

#     # Combine and order by latest timestamp
#     all_notifs = Notification.objects.filter(receiver=user).order_by('-timestamp')

#     return render(request, "live_notifications.html", {
#         "notifications": all_notifs,
#         "global_notifs": global_notifs,
#         "private_notifs": private_notifs,
#     })


# from blog_app.tasks import send_delayed_notification

# # blog_app/views.py
# from django.contrib.auth.models import User
# from django.http import JsonResponse
# from .models import ChatMessage
# from .utils import send_chat_notification  # ✅ import it

# def send_message(request, room_name):
#     if request.method == "POST":
#         receiver_id = request.POST.get("receiver_id")
#         message = request.POST.get("message")
#         receiver = User.objects.get(id=receiver_id)
#         sender = request.user

#         # ✅ Save message in chat table
#         ChatMessage.objects.create(
#             sender=sender,
#             receiver=receiver,
#             message=message,
#             room_name=room_name
#         )

#         # ✅ Trigger real-time notification
#         send_chat_notification(sender, receiver, message)

#         return JsonResponse({"status": "sent"})



# from django.shortcuts import render
# from django.contrib.auth.decorators import login_required
# from blog_app.models import Notification


# @login_required
# def live_notifications(request):
#     """Render the live notification page."""
#     return render(request, "live_notifications.html")



# from channels.layers import get_channel_layer
# from asgiref.sync import async_to_sync

# def trigger_notification(request):
#     channel_layer = get_channel_layer()
#     async_to_sync(channel_layer.group_send)(
#         "live_notifications",
#         {
#             "type": "send_notification",
#             "message": "📢 New update received!"
#         }
#     )
#     return JsonResponse({"status": "Notification sent!"})

# from .utils import send_chat_notification
# from .utils import send_chat_notification

# from django.contrib.auth.models import User
# from .models import ChatMessage
# from .utils import send_chat_notification

# def chat_message_view(request, receiver_id):
#     if request.method == "POST":
#         receiver = User.objects.get(id=receiver_id)
#         message = request.POST.get("message")

#         # Save chat
#         ChatMessage.objects.create(
#             sender=request.user,
#             receiver=receiver,
#             message=message
#         )

#         # Create notification
#         send_chat_notification(request.user, receiver, message)



# # ===========================
# # ✅ TEST LIVE NOTIFICATION
# # ===========================
# from django.http import JsonResponse
# from asgiref.sync import async_to_sync
# from channels.layers import get_channel_layer
# from django.contrib.auth.decorators import login_required
# from django.utils import timezone
# from .models import Notification


# from django.http import JsonResponse
# from asgiref.sync import async_to_sync
# from channels.layers import get_channel_layer
# from django.utils import timezone
# from django.contrib.auth.decorators import login_required
# from .models import Notification

# # @login_required
# # def send_test_notification(request):
# #     """Creates a notification in DB and sends it live."""
# #     user = request.user
# #     message = f"🔔 Live Test for {user.username} at {timezone.now().strftime('%H:%M:%S')}"

# #     # ✅ 1. Save notification to DB
# #     notif = Notification.objects.create(
# #         user=user,
# #         message=message,
# #         is_read=False,
# #         timestamp=timezone.now()
# #     )

# #     # ✅ 2. Send to WebSocket
# #     channel_layer = get_channel_layer()
# #     async_to_sync(channel_layer.group_send)(
# #         f"notifications_{user.id}",
# #         {
# #             "type": "send_notification",
# #             "message": message,
# #             "timestamp": notif.timestamp.strftime("%d/%m/%Y, %H:%M:%S"),
# #             "read": notif.is_read
# #         }
# #     )

# #     print(f"📢 Saved + Sent Notification for {user.username}")
# #     return JsonResponse({"sent": True, "message": message})

# # ✅ When someone sends a private chat message
# from blog_app.models import Notification
# from django.utils import timezone
# from asgiref.sync import async_to_sync
# from channels.layers import get_channel_layer

# def create_and_send_notification(sender, receiver, message_text):
#     """Create + push live chat notification"""
#     notif_message = f"💬 New message from {sender.username}: {message_text[:40]}"
    
#     # ✅ 1. Save in DB
#     notif = Notification.objects.create(
#         user=receiver,
#         message=notif_message,
#         is_read=False,
#         timestamp=timezone.now()
#     )

#     # ✅ 2. Push to WebSocket group (receiver’s channel)
#     channel_layer = get_channel_layer()
#     async_to_sync(channel_layer.group_send)(
#         f"notifications_{receiver.id}",
#         {
#             "type": "send_notification",
#             "message": notif.message,
#             "timestamp": notif.timestamp.strftime("%d/%m/%Y, %H:%M:%S"),
#             "read": notif.is_read,
#         }
#     )


# @login_required
# def get_notifications(request):
#     """Return the latest notifications (JSON)"""
#     # ✅ Get all notifications for this user
#     user_notifs = Notification.objects.filter(user=request.user).order_by("-timestamp")

#     # ✅ Count unread BEFORE slicing
#     unread = user_notifs.filter(is_read=False).count()

#     # ✅ Take only the latest 10 for display
#     recent_notifs = user_notifs[:10]

#     # ✅ Prepare JSON data
#     data = [
#         {
#             "id": n.id,
#             "message": n.message,
#             "timestamp": n.timestamp.strftime("%d/%m/%Y, %H:%M:%S"),
#             "is_read": n.is_read,
#         }
#         for n in recent_notifs
#     ]
#     return JsonResponse({"notifications": data, "unread_count": unread})

# # blog_app/views.py
# from django.contrib.auth.decorators import login_required
# from django.http import JsonResponse
# from .models import Notification

# @login_required
# def mark_notifications_read(request):
#     """Mark all unread notifications as read for the logged-in user."""
#     Notification.objects.filter(user=request.user, is_read=False).update(is_read=True)
#     return JsonResponse({"status": "ok"})

# blog_app/views.py
from django.shortcuts import render, redirect
from django.http import JsonResponse
from django.contrib.auth.decorators import login_required
from django.contrib.auth.models import User
from django.contrib.sessions.models import Session
from django.utils import timezone
from django.db.models import Count
from django.template.loader import render_to_string
from asgiref.sync import async_to_sync
from channels.layers import get_channel_layer

from .models import ChatMessage, ChatRoom, ActiveUser, Notification


# ==========================================================
# 🟢 ONLINE USERS FUNCTION
# ==========================================================
def get_online_users():
    """Return users currently active (sessions + ActiveUser table)."""
    # Users with active sessions
    active_sessions = Session.objects.filter(expire_date__gte=timezone.now())
    user_ids = [s.get_decoded().get('_auth_user_id') for s in active_sessions if s.get_decoded().get('_auth_user_id')]
    session_users = list(User.objects.filter(id__in=set(user_ids)))

    # Users active in the last 3 minutes
    active_threshold = timezone.now() - timezone.timedelta(minutes=3)
    recent_user_ids = ActiveUser.objects.filter(last_seen__gte=active_threshold).values_list("user_id", flat=True)
    recent_users = list(User.objects.filter(id__in=recent_user_ids))

    # Merge unique
    final_users = {u.id: u for u in session_users + recent_users}.values()
    return final_users


# ==========================================================
# 🔔 UNREAD MESSAGE COUNTS
# ==========================================================
def get_unread_counts(current_user):
    """Return unread message counts per sender."""
    unread_data = (
        ChatMessage.objects
        .filter(is_read=False)
        .exclude(user=current_user)
        .values('user')
        .annotate(unread_count=Count('id'))
    )
    return {entry['user']: entry['unread_count'] for entry in unread_data}


# ==========================================================
# 💬 GLOBAL CHAT VIEW
# ==========================================================
@login_required
def chat_view(request):
    """Global chat view with online users and private chat list."""
    room_name = "Global Chat"

    if request.method == "POST":
        message_text = request.POST.get("message")
        if message_text:
            ChatMessage.objects.create(user=request.user, message=message_text)
            return redirect("chat_view")

    # Load only global messages
    messages = ChatMessage.objects.filter(room__isnull=True).order_by("timestamp")

    # Mark global unread messages as read
    ChatMessage.objects.filter(is_read=False, room__isnull=True).exclude(user=request.user).update(is_read=True)

    context = {
        "room_name": room_name,
        "messages": messages,
        "online_users": get_online_users(),
        "private_chats": User.objects.exclude(id=request.user.id),
        "unread_counts": get_unread_counts(request.user),
    }
    return render(request, "chat.html", context)


# ==========================================================
# 💬 PRIVATE CHAT VIEW
# ==========================================================
@login_required
def private_chat_room(request, room_name):
    """Private chat between two users."""
    # Normalize room name
    try:
        user1_id, user2_id = sorted(map(int, room_name.replace("private_", "").split("_")))
    except ValueError:
        return redirect("chat_view")

    room, _ = ChatRoom.objects.get_or_create(name=f"private_{user1_id}_{user2_id}", is_private=True)
    room.participants.add(request.user)

    other_user_id = user2_id if request.user.id == user1_id else user1_id
    other_user = User.objects.get(id=other_user_id)

    if request.method == "POST":
        msg = request.POST.get("message")
        if msg:
            ChatMessage.objects.create(user=request.user, room=room, message=msg)
            # ✅ Send notification to receiver
            create_and_send_notification(request.user, other_user, msg)
            return redirect("private_chat", room_name=room_name)

    # Mark messages as read
    ChatMessage.objects.filter(room=room, is_read=False).exclude(user=request.user).update(is_read=True)

    context = {
        "room_name": f"💬 Chat with {other_user.username}",
        "messages": ChatMessage.objects.filter(room=room).order_by("timestamp"),
        "online_users": get_online_users(),
        "private_chats": User.objects.exclude(id=request.user.id),
        "unread_counts": get_unread_counts(request.user),
        "other_user": other_user,
    }
    return render(request, "chat.html", context)


# ==========================================================
# 🔄 AJAX PARTIAL REFRESH
# ==========================================================
@login_required
def online_users_partial(request):
    """Return online user list (for AJAX refresh)."""
    html = render_to_string(
        "partials/online_users.html",
        {
            "online_users": get_online_users(),
            "unread_counts": get_unread_counts(request.user),
            "private_chats": User.objects.exclude(id=request.user.id),
            "request": request,
        },
    )
    return JsonResponse({"html": html})


# ==========================================================
# 🔎 USER SEARCH (PRIVATE CHAT)
# ==========================================================
@login_required
def search_user(request):
    """Search username and redirect to private chat."""
    query = request.GET.get("q", "").strip()
    if not query:
        return redirect("chat_view")

    try:
        user = User.objects.get(username__iexact=query)
        if user == request.user:
            return redirect("chat_view")
        room_name = f"private_{min(request.user.id, user.id)}_{max(request.user.id, user.id)}"
        return redirect("private_chat", room_name=room_name)
    except User.DoesNotExist:
        return render(request, "chat.html", {
            "messages": [],
            "room_name": "User not found ❌",
            "online_users": get_online_users(),
            "private_chats": User.objects.exclude(id=request.user.id),
            "unread_counts": {},
        })


# ==========================================================
# 🔔 NOTIFICATIONS (REAL-TIME)
# ==========================================================
from django.utils import timezone
from asgiref.sync import async_to_sync
from channels.layers import get_channel_layer
from .models import Notification


def create_and_send_notification(sender, receiver, message_text):
    """✅ Create a private chat notification and broadcast it live."""
    notif_message = f"💬 New message from {sender.username}: {message_text[:40]}"

    # ✅ Save notification (created_at auto set)
    notif = Notification.objects.create(
        user=receiver,
        title="Private Chat",
        message=notif_message,
        is_read=False,
        notification_type="chat"
    )

    # ✅ Send live WebSocket notification
    channel_layer = get_channel_layer()
    async_to_sync(channel_layer.group_send)(
        f"notifications_{receiver.id}",
        {
            "type": "send_notification",
            "title": notif.title,
            "message": notif.message,
            "time": timezone.localtime(notif.created_at).strftime("%d-%b-%Y %I:%M %p"),
            "is_read": notif.is_read,
        },
    )

    print(f"📨 Notification sent to {receiver.username}: {notif.message}")


from django.http import JsonResponse
from django.contrib.auth.decorators import login_required
from .models import Notification


from django.http import JsonResponse
from django.contrib.auth.decorators import login_required
from .models import Notification

from django.utils import timezone
from django.contrib.auth.decorators import login_required
from django.http import JsonResponse
from .models import Notification


@login_required
def get_notifications(request):
    """✅ Return user's latest notifications separated by type + unread count."""

    user = request.user

    # 🟢 Count unread notifications for this user
    unread_count = Notification.objects.filter(user=user, is_read=False).count()

    # 🌍 Global notifications (visible to everyone)
    global_notifs = Notification.objects.filter(
        notification_type="global_chat"
    ).order_by('-created_at')[:10]

    # 💬 Private notifications — only for this user
    private_notifs = Notification.objects.filter(
        user=user, notification_type="chat"
    ).order_by('-created_at')[:10]

    # 🕒 Format all notifications
    data = {
        "unread_count": unread_count,
        "global": [
            {
                "id": n.id,
                "title": n.title,
                "message": n.message,
                "time": timezone.localtime(n.created_at).strftime("%d-%b-%Y %I:%M %p"),
                "is_read": n.is_read,
            }
            for n in global_notifs
        ],
        "private": [
            {
                "id": n.id,
                "title": n.title,
                "message": n.message,
                "time": timezone.localtime(n.created_at).strftime("%d-%b-%Y %I:%M %p"),
                "is_read": n.is_read,
            }
            for n in private_notifs
        ],
    }

    return JsonResponse(data)


def subscription_plans(request):
    return render(request, "subscription_plans.html")

from django.shortcuts import render

def cancel_subscription(request):
    return render(request, "cancel_subscription.html")



from django.views.decorators.csrf import csrf_exempt

@login_required
@csrf_exempt  # optional if fetch includes csrf header
def mark_notifications_read(request):
    """Mark all user notifications as read when clicked."""
    if request.method == "POST":
        Notification.objects.filter(user=request.user, is_read=False).update(is_read=True)
        return JsonResponse({"status": "ok"})
    return JsonResponse({"status": "invalid"}, status=400)


@login_required
def clear_notifications(request):
    """Clear all user's notifications manually."""
    Notification.objects.filter(user=request.user).delete()
    return JsonResponse({"status": "cleared"})


@login_required
def notifications_page(request):
    """Render notification history page."""
    notifs = Notification.objects.filter(user=request.user).order_by('-timestamp')
    return render(request, "live_notifications.html", {"notifications": notifs})

from django.contrib.auth.models import User
from django.shortcuts import redirect
from django.contrib.auth.decorators import login_required

@login_required
def start_private_chat(request, user_id):
    """Redirect to a private chat room between two users."""
    try:
        target_user = User.objects.get(id=user_id)
    except User.DoesNotExist:
        return redirect('chat_view')

    current_user = request.user
    room_name = f"private_{min(current_user.id, target_user.id)}_{max(current_user.id, target_user.id)}"

    return redirect('private_chat', room_name=room_name)


from django.http import JsonResponse
from django.views.decorators.csrf import csrf_exempt
from django.contrib.auth.decorators import login_required
from asgiref.sync import async_to_sync
from channels.layers import get_channel_layer
from .models import ChatMessage, ChatRoom

@csrf_exempt
@login_required
def send_message(request):
    """Handle AJAX message send (for non-WebSocket fallback)."""
    if request.method == "POST":
        message = request.POST.get("message", "").strip()
        room_name = request.POST.get("room_name", "global_chat")

        if not message:
            return JsonResponse({"error": "Empty message"})

        # ✅ Get or create chat room
        room, _ = ChatRoom.objects.get_or_create(name=room_name)

        # ✅ Save message
        ChatMessage.objects.create(user=request.user, room=room, message=message)

        # ✅ Broadcast via WebSocket group (for real-time update)
        channel_layer = get_channel_layer()
        async_to_sync(channel_layer.group_send)(
            f"chat_{room_name}",
            {
                "type": "chat_message",
                "user": request.user.username,
                "message": message,
            },
        )

        return JsonResponse({"status": "ok"})

    return JsonResponse({"error": "Invalid request"})


# =======================
# 🆘 SUPPORT CHAT VIEWS
# =======================

from django.contrib.auth.decorators import login_required, user_passes_test
from .models import SupportMessage
from django.shortcuts import render

@login_required
def support_chat(request):
    """User support chat page."""
    messages = SupportMessage.objects.filter(user=request.user)
    return render(request, "support_user.html", {"messages": messages})

@user_passes_test(lambda u: u.is_superuser)
def admin_support_chat(request):
    """Admin support dashboard."""
    messages = SupportMessage.objects.all()
    return render(request, "support_admin.html", {"messages": messages})

# ai caht====================================================================================

import time
from django.shortcuts import render
from django.http import JsonResponse
from django.views.decorators.csrf import csrf_exempt
from django.contrib.auth.decorators import login_required
from .models import AIChatMessage, AIChatSettings
import google.generativeai as genai
from django.conf import settings

# Configure Gemini
genai.configure(api_key=settings.GEMINI_API_KEY)
model = genai.GenerativeModel("models/gemini-2.5-flash")

@login_required
def ai_chat_view(request):
    """Render AI chat interface and previous messages"""
    history = AIChatMessage.objects.filter(user=request.user).order_by("timestamp")
    return render(request, "ai_chat.html", {"history": history})

@csrf_exempt
@login_required
def ai_chat_api(request):
    """Handles AJAX message exchange"""
    if request.method == "POST":
        user_msg = request.POST.get("message")

        # Save user message
        AIChatMessage.objects.create(user=request.user, role="user", message=user_msg)

        # Check if auto response is enabled
        setting = AIChatSettings.objects.first()
        if setting and not setting.auto_response_enabled:
            return JsonResponse({"message": "🤖 Auto-response is currently disabled by Admin."})

        # Start timer
        start_time = time.time()

        try:
            response = model.generate_content(user_msg)
            ai_msg = response.text
        except Exception as e:
            ai_msg = f"⚠️ AI Error: {str(e)}"

        end_time = time.time()
        response_time = round(end_time - start_time, 2)

        # Save AI message
        AIChatMessage.objects.create(
            user=request.user,
            role="assistant",
            message=ai_msg,
            response_time=response_time,
        )

        return JsonResponse({
            "message": ai_msg,
            "response_time": response_time,
        })

    return JsonResponse({"error": "Invalid request"}, status=400)

from django.shortcuts import render, redirect
from django.contrib.auth.decorators import user_passes_test
from django.contrib.auth.models import User
from .models import AIChatSettings, AIUserControl, AIChatMessage

@user_passes_test(lambda u: u.is_superuser)
def admin_ai_dashboard(request):
    """Admin Dashboard to control AI system and user permissions."""
    # 🧠 Ensure a global AI settings record exists
    settings_obj, _ = AIChatSettings.objects.get_or_create(id=1)

    # 🧩 Ensure every user has an AIUserControl record
    for user in User.objects.all():
        AIUserControl.objects.get_or_create(user=user)

    # ⚙️ Toggle global AI
    if request.method == "POST" and "toggle_ai" in request.POST:
        settings_obj.auto_response_enabled = not settings_obj.auto_response_enabled
        settings_obj.save()
        return redirect("admin_ai_dashboard")   # ✅ fixes resubmission popup

    # ⚙️ Toggle per-user AI access
    if request.method == "POST" and "user_id" in request.POST:
        uid = request.POST.get("user_id")
        user_control, _ = AIUserControl.objects.get_or_create(user_id=uid)
        user_control.ai_enabled = not user_control.ai_enabled
        user_control.save()
        return redirect("admin_ai_dashboard")   # ✅ fixes resubmission popup

    # 📊 Compute user statistics
    users_data = []
    for ctrl in AIUserControl.objects.select_related("user"):
        chat_count = AIChatMessage.objects.filter(user=ctrl.user).count()
        recent_msgs = AIChatMessage.objects.filter(user=ctrl.user).order_by("-timestamp")[:1]
        last_used = recent_msgs[0].timestamp if recent_msgs else None
        users_data.append({
            "id": ctrl.user.id,
            "username": ctrl.user.username,
            "ai_enabled": ctrl.ai_enabled,
            "total_usage_time": round(ctrl.total_usage_time, 2),
            "chat_count": chat_count,
            "last_used": last_used,
        })

    # 📦 Send data to template
    context = {
        "settings": settings_obj,
        "users_data": users_data,
    }
    return render(request, "admin_ai_dashboard.html", context)

