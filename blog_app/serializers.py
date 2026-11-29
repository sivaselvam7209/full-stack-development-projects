from rest_framework import serializers
from django.contrib.auth.models import User
from .models import Post, Image, Comment, UserProfile


# 🔹 User Serializer (for showing basic user info)
class UserSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = ["id", "username", "email"]


# 🔹 UserProfile Serializer
class UserProfileSerializer(serializers.ModelSerializer):
    user = UserSerializer(read_only=True)  # nested user details

    class Meta:
        model = UserProfile
        fields = ["id", "user", "first_name", "last_name", "phone", "nickname", "email", "image"]


# 🔹 Post Serializer
class PostSerializer(serializers.ModelSerializer):
    author = UserProfileSerializer(read_only=True)  # show full profile
    images = serializers.StringRelatedField(many=True, read_only=True)  # related images

    class Meta:
        model = Post
        fields = ["id", "title", "content", "author", "images", "created_at", "updated_at"]


# 🔹 Image Serializer
class ImageSerializer(serializers.ModelSerializer):
    uploaded_by = UserProfileSerializer(read_only=True)

    class Meta:
        model = Image
        fields = ["id", "title", "image", "uploaded_by", "post", "uploaded_at"]


# 🔹 Comment Serializer (final, merged)
class CommentSerializer(serializers.ModelSerializer):
    author = UserSerializer(read_only=True)
    replies = serializers.SerializerMethodField()

    class Meta:
        model = Comment
        fields = [
            "id",
            "content",
            "comment_image",
            "post",
            "image",
            "parent",
            "author",
            "created_at",
            "replies",
        ]
        read_only_fields = ["author", "created_at"]

    def get_replies(self, obj):
        replies = obj.replies.all()
        return CommentSerializer(replies, many=True).data
