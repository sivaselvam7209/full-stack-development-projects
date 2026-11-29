# blog_app/signals.py
from django.db.models.signals import post_save, post_delete
from django.dispatch import receiver
from django.core.mail import send_mail
from django.conf import settings
from .models import Comment
from .models import PostLike, CommentLike
from django.db.models.signals import pre_delete
from .models import Comment, Post


@receiver(post_save, sender=Comment)
def send_comment_notification(sender, instance, created, **kwargs):
    post = instance.post
    if not post:
        return  # skip if comment is for image

    post_author = post.author.user
    comment_author = instance.author

    if created:
        subject = f"💬 New Comment on: {post.title}"
        message = f"{comment_author.username} commented: {instance.content}"
    else:
        subject = f"✏️ Comment Updated on: {post.title}"
        message = f"{comment_author.username} updated their comment: {instance.content}"

    if post_author.email and post_author != comment_author:
        send_mail(subject, message, settings.DEFAULT_FROM_EMAIL, [post_author.email], fail_silently=False)


@receiver(post_delete, sender=Comment)
def send_comment_delete_notification(sender, instance, **kwargs):
    post = instance.post
    if not post:
        return

    post_author = post.author.user
    comment_author = instance.author

    subject = f"🗑️ Comment Deleted on: {post.title}"
    message = f"{comment_author.username} deleted a comment."

    if post_author.email and post_author != comment_author:
        send_mail(subject, message, settings.DEFAULT_FROM_EMAIL, [post_author.email], fail_silently=False)


# blog_app/signals.py

# --- Post Likes ---
@receiver(post_save, sender=PostLike)
def send_post_like_notification(sender, instance, created, **kwargs):
    if created:
        post = instance.post
        liker = instance.user
        post_author = post.author.user
        if post_author.email and post_author != liker:
            subject = f"👍 {liker.username} liked your post"
            message = f"Your post '{post.title}' was liked by {liker.username}."
            send_mail(subject, message, settings.DEFAULT_FROM_EMAIL, [post_author.email], fail_silently=False)

@receiver(post_delete, sender=PostLike)
def send_post_unlike_notification(sender, instance, **kwargs):
    post = instance.post
    liker = instance.user
    post_author = post.author.user
    if post_author.email and post_author != liker:
        subject = f"👎 {liker.username} unliked your post"
        message = f"{liker.username} unliked your post '{post.title}'."
        send_mail(subject, message, settings.DEFAULT_FROM_EMAIL, [post_author.email], fail_silently=False)


# --- Comment Likes ---
@receiver(post_save, sender=CommentLike)
def send_comment_like_notification(sender, instance, created, **kwargs):
    if created:
        comment = instance.comment
        liker = instance.user
        comment_author = comment.author
        if comment_author.email and comment_author != liker:
            subject = f"👍 {liker.username} liked your comment"
            message = f"Your comment on '{comment.post.title}' was liked by {liker.username}."
            send_mail(subject, message, settings.DEFAULT_FROM_EMAIL, [comment_author.email], fail_silently=False)

@receiver(post_delete, sender=CommentLike)
def send_comment_unlike_notification(sender, instance, **kwargs):
    comment = instance.comment
    liker = instance.user
    comment_author = comment.author
    if comment_author.email and comment_author != liker:
        subject = f"👎 {liker.username} unliked your comment"
        message = f"{liker.username} unliked your comment on '{comment.post.title}'."
        send_mail(subject, message, settings.DEFAULT_FROM_EMAIL, [comment_author.email], fail_silently=False)


# ✅ Notify post author + comment author when a comment is deleted
@receiver(pre_delete, sender=Comment)
def notify_users_on_comment_delete(sender, instance, **kwargs):
    subject = "Comment Deleted"
    # Collect recipients (post author + comment author)
    recipients = []

    if instance.post and instance.post.author and instance.post.author.email:
        recipients.append(instance.post.author.email)

    if instance.author and instance.author.email:
        recipients.append(instance.author.email)

    if recipients:  # send only if we have emails
        message = f"""
        Hello, 

        A comment on the post "{instance.post.title}" was deleted. 
        Comment Author: {instance.author.username if instance.author else 'Unknown'}.
        """
        send_mail(subject, message, "admin@example.com", recipients)


# ✅ Notify post author + all comment authors when a post is deleted
@receiver(pre_delete, sender=Post)
def notify_users_on_post_delete(sender, instance, **kwargs):
    subject = "Post Deleted"
    recipients = []

    # Post author
    if instance.author and instance.author.email:
        recipients.append(instance.author.email)

    # All unique comment authors (use related_name="comments")
    commenters = instance.comments.all().values_list("author__email", flat=True).distinct()
    recipients.extend(list(commenters))

    if recipients:
        message = f"""
        Hello,

        The post "{instance.title}" has been deleted.
        """
        send_mail(subject, message, "admin@example.com", recipients)

from django.contrib.auth.signals import user_logged_out
from django.dispatch import receiver
from .models import ActiveUser

@receiver(user_logged_out)
def remove_active_user(sender, user, request, **kwargs):
    ActiveUser.objects.filter(user=user).delete()
