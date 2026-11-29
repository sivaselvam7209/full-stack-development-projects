# blog_app/api_views.py
from django.http import JsonResponse
from django.views.decorators.csrf import csrf_exempt
from django.contrib.auth.models import User
from django.contrib.auth import authenticate, login, logout
from .models import Post, UserProfile
import json
from django.contrib.auth.decorators import login_required
from django.utils.decorators import method_decorator
from django.shortcuts import get_object_or_404
from blog_app.models import Image, UserProfile, Post

from rest_framework.decorators import api_view, permission_classes
from rest_framework.response import Response
from rest_framework import status, permissions
from .models import Comment
from .serializers import CommentSerializer



# ----------------- HELPER FUNCTION -----------------
def parse_json(request):
    """Safely parse JSON body"""
    try:
        return json.loads(request.body.decode("utf-8"))
    except Exception as e:
        return None


# ----------------- USER AUTH APIS -----------------

# ✅ Signup
@csrf_exempt
def api_signup(request):
    if request.method == "POST":
        data = parse_json(request)
        if not data:
            return JsonResponse({"error": "Invalid JSON"}, status=400)

        username = data.get("username")
        password = data.get("password")

        if User.objects.filter(username=username).exists():
            return JsonResponse({"error": "Username already exists"}, status=400)

        user = User.objects.create_user(username=username, password=password)
        UserProfile.objects.create(user=user)
        return JsonResponse({"message": "User created successfully"}, status=201)

    return JsonResponse({"error": "Invalid request"}, status=400)


# ✅ Login
@csrf_exempt
def api_login(request):
    if request.method == "POST":
        data = parse_json(request)
        if not data:
            return JsonResponse({"error": "Invalid JSON"}, status=400)

        username = data.get("username")
        password = data.get("password")

        user = authenticate(request, username=username, password=password)
        if user is not None:
            login(request, user)
            return JsonResponse({"message": "Login successful"}, status=200)
        else:
            return JsonResponse({"error": "Invalid credentials"}, status=401)

    return JsonResponse({"error": "Invalid request"}, status=400)


# ✅ Logout
@csrf_exempt
def api_logout(request):
    if request.method == "POST":
        logout(request)
        return JsonResponse({"message": "Logged out successfully"}, status=200)

    return JsonResponse({"error": "Invalid request"}, status=400)


# ----------------- POST CRUD APIS -----------------

# ✅ Create Post
@csrf_exempt
def api_post_create(request):
    if request.method == "POST":
        if not request.user.is_authenticated:
            return JsonResponse({"error": "Authentication required"}, status=401)

        data = parse_json(request)
        if not data:
            return JsonResponse({"error": "Invalid JSON"}, status=400)

        title = data.get("title")
        content = data.get("content")

        profile = UserProfile.objects.get(user=request.user)
        post = Post.objects.create(title=title, content=content, author=profile)

        return JsonResponse({"message": "Post created", "id": post.id}, status=201)

    return JsonResponse({"error": "Invalid request"}, status=400)


# ✅ List Posts
def api_post_list(request):
    posts = Post.objects.all().values("id", "title", "content", "author__user__username", "created_at")
    return JsonResponse(list(posts), safe=False)


# ✅ View Post
def api_post_detail(request, pk):
    try:
        post = Post.objects.get(pk=pk)
        return JsonResponse({
            "id": post.id,
            "title": post.title,
            "content": post.content,
            "author": post.author.user.username,
            "created_at": post.created_at,
        })
    except Post.DoesNotExist:
        return JsonResponse({"error": "Post not found"}, status=404)


# ✅ Update Post
@csrf_exempt
def api_post_update(request, pk):
    if request.method in ["PUT", "POST"]:   # 👈 Accept both
        if not request.user.is_authenticated:
            return JsonResponse({"error": "Authentication required"}, status=401)

        try:
            post = Post.objects.get(pk=pk, author__user=request.user)
        except Post.DoesNotExist:
            return JsonResponse({"error": "Not allowed or post not found"}, status=403)

        try:
            data = json.loads(request.body.decode("utf-8"))
        except Exception as e:
            return JsonResponse({"error": str(e)}, status=400)

        post.title = data.get("title", post.title)
        post.content = data.get("content", post.content)
        post.save()

        return JsonResponse({"message": "Post updated"}, status=200)

    return JsonResponse({"error": "Invalid request"}, status=400)


# ✅ Delete Post
@csrf_exempt
def api_post_delete(request, pk):
    if request.method == "DELETE":
        if not request.user.is_authenticated:
            return JsonResponse({"error": "Authentication required"}, status=401)

        try:
            post = Post.objects.get(pk=pk, author__user=request.user)
        except Post.DoesNotExist:
            return JsonResponse({"error": "Not allowed or post not found"}, status=403)

        post.delete()
        return JsonResponse({"message": "Post deleted"}, status=200)

    return JsonResponse({"error": "Invalid request"}, status=400)

def api_post_list(request):
    posts = Post.objects.all().values("id", "title", "content", "author__user__username", "created_at")
    return JsonResponse(list(posts), safe=False)

# ----------------- Image APIs -----------------

# GET all images
def api_image_list(request):
    images = Image.objects.all().values("id", "title", "image", "uploaded_at", "uploaded_by__user__username")
    return JsonResponse(list(images), safe=False)


# GET single image
def api_image_detail(request, pk):
    image = get_object_or_404(Image, pk=pk)
    return JsonResponse({
        "id": image.id,
        "title": image.title,
        "image": image.image.url if image.image else None,
        "uploaded_by": image.uploaded_by.user.username,
        "uploaded_at": image.uploaded_at,
        "post": image.post.title if image.post else None,
    })


# POST new image
@csrf_exempt
def api_image_upload(request):
    if request.method == "POST":
        title = request.POST.get("title")
        post_id = request.POST.get("post")  # optional
        post = Post.objects.filter(id=post_id).first() if post_id else None

        profile = UserProfile.objects.get(user=request.user)

        image = Image.objects.create(
            title=title,
            image=request.FILES.get("image"),
            uploaded_by=profile,
            post=post
        )
        return JsonResponse({"message": "Image uploaded", "id": image.id})


# PUT update image
from django.views.decorators.csrf import csrf_exempt
from django.http import JsonResponse
from .models import Image

@csrf_exempt
def api_image_update(request, pk):
    if request.method == "PUT" or request.method == "POST":  # allow both
        try:
            image = Image.objects.get(pk=pk)
        except Image.DoesNotExist:
            return JsonResponse({"error": "Image not found"}, status=404)

        # ✅ Get form-data values
        title = request.POST.get("title")
        new_image = request.FILES.get("image")

        if title:
            image.title = title
        if new_image:
            image.image = new_image

        # ✅ Save only updated fields
        image.save(update_fields=["title", "image"])
        return JsonResponse({"message": "Image updated successfully"})

    return JsonResponse({"error": "Invalid request method"}, status=405)


# DELETE image
@csrf_exempt
def api_image_delete(request, pk):
    image = get_object_or_404(Image, pk=pk, uploaded_by__user=request.user)
    if request.method == "DELETE":
        image.delete()
        return JsonResponse({"message": "Image deleted"})

from django.db import transaction, OperationalError
import time

def safe_save(instance, retries=5, delay=0.5):
    for i in range(retries):
        try:
            with transaction.atomic():
                instance.save()
            return True
        except OperationalError:
            if i < retries - 1:
                time.sleep(delay)
            else:
                raise

# ----------comments----------------

# ✅ Create Comment
@api_view(["POST"])
@permission_classes([permissions.IsAuthenticated])
def api_comment_create(request):
    serializer = CommentSerializer(data=request.data)
    if serializer.is_valid():
        serializer.save(author=request.user)
        return Response(serializer.data, status=status.HTTP_201_CREATED)
    return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


# ✅ List Comments
@api_view(["GET"])
def api_comment_list(request):
    comments = Comment.objects.all().order_by("-created_at")
    serializer = CommentSerializer(comments, many=True)
    return Response(serializer.data)


# ✅ Get Single Comment
@api_view(["GET"])
def api_comment_detail(request, pk):
    comment = get_object_or_404(Comment, pk=pk)
    serializer = CommentSerializer(comment)
    return Response(serializer.data)


# ✅ Update Comment (author only)
@api_view(["PUT", "PATCH"])
@permission_classes([permissions.IsAuthenticated])
def api_comment_update(request, pk):
    comment = get_object_or_404(Comment, pk=pk)
    if comment.author != request.user:
        return Response({"error": "You can only edit your own comments."}, status=status.HTTP_403_FORBIDDEN)

    serializer = CommentSerializer(comment, data=request.data, partial=True)
    if serializer.is_valid():
        serializer.save()
        return Response(serializer.data)
    return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


# ✅ Delete Comment (author only)
@api_view(["DELETE"])
@permission_classes([permissions.IsAuthenticated])
def api_comment_delete(request, pk):
    comment = get_object_or_404(Comment, pk=pk)
    if comment.author != request.user:
        return Response({"error": "You can only delete your own comments."}, status=status.HTTP_403_FORBIDDEN)

    comment.delete()
    return Response({"message": "Comment deleted successfully"}, status=status.HTTP_204_NO_CONTENT)

# ===================== COMMENT APIs =====================

# 🔹 List all comments or create a new comment
@api_view(["GET", "POST"])
@permission_classes([permissions.IsAuthenticatedOrReadOnly])
def api_comment_list_create(request):
    if request.method == "GET":
        comments = Comment.objects.all().order_by("-created_at")
        serializer = CommentSerializer(comments, many=True)
        return Response(serializer.data)

    elif request.method == "POST":
        serializer = CommentSerializer(data=request.data)
        if serializer.is_valid():
            serializer.save(author=request.user)
            return Response(serializer.data, status=status.HTTP_201_CREATED)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


# 🔹 Get, update, or delete a single comment
@api_view(["GET", "PUT", "DELETE"])
@permission_classes([permissions.IsAuthenticatedOrReadOnly])
def api_comment_detail(request, pk):
    comment = get_object_or_404(Comment, pk=pk)

    if request.method == "GET":
        serializer = CommentSerializer(comment)
        return Response(serializer.data)

    elif request.method == "PUT":
        if comment.author != request.user:
            return Response({"error": "You can only edit your own comments."},
                            status=status.HTTP_403_FORBIDDEN)

        serializer = CommentSerializer(comment, data=request.data, partial=True)
        if serializer.is_valid():
            serializer.save(author=request.user)
            return Response(serializer.data)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    elif request.method == "DELETE":
        if comment.author != request.user:
            return Response({"error": "You can only delete your own comments."},
                            status=status.HTTP_403_FORBIDDEN)

        comment.delete()
        return Response({"message": "Comment deleted successfully."},
                        status=status.HTTP_204_NO_CONTENT)
