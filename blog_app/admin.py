from django.contrib import admin
from django.utils.html import format_html
from .models import (
    UserProfile, Post, Image, Comment, PostLike, CommentLike,
    Activity, AdminActivity, EditorActivity,
    SubscriptionPlan, BillingHistory, UsageLog, UserPlanHistory,
    ChatMessage, ChatActivityLog
)

# ===========================================================
# 👤 USER PROFILE
# ===========================================================
@admin.register(UserProfile)
class UserProfileAdmin(admin.ModelAdmin):
    list_display = ("id", "user", "nickname", "phone", "created_at", "updated_at")
    search_fields = ("user__username", "nickname", "phone")
    list_filter = ("created_at", "updated_at")


# ===========================================================
# 📝 POST
# ===========================================================
@admin.register(Post)
class PostAdmin(admin.ModelAdmin):
    list_display = ("id", "title", "author", "created_at", "updated_at")
    search_fields = ("title", "content", "author__user__username")
    list_filter = ("created_at", "updated_at")


# ===========================================================
# 🖼️ IMAGE
# ===========================================================
@admin.register(Image)
class ImageAdmin(admin.ModelAdmin):
    list_display = ("id", "title", "uploaded_by", "uploaded_at")
    search_fields = ("title", "uploaded_by__user__username")
    list_filter = ("uploaded_at",)


# ===========================================================
# 💬 COMMENT
# ===========================================================
@admin.register(Comment)
class CommentAdmin(admin.ModelAdmin):
    list_display = ("id", "author", "post", "created_at")
    search_fields = ("author__username", "content")
    list_filter = ("created_at",)


# ===========================================================
# ❤️ POST LIKE
# ===========================================================
@admin.register(PostLike)
class PostLikeAdmin(admin.ModelAdmin):
    list_display = ("id", "user", "post", "created_at")
    search_fields = ("user__username", "post__title")
    list_filter = ("created_at",)


# ===========================================================
# 💬 COMMENT LIKE
# ===========================================================
@admin.register(CommentLike)
class CommentLikeAdmin(admin.ModelAdmin):
    list_display = ("id", "user", "comment", "created_at")
    search_fields = ("user__username",)
    list_filter = ("created_at",)


# ===========================================================
# 🌐 GLOBAL ACTIVITY ADMIN
# ===========================================================
@admin.register(Activity)
class ActivityAdmin(admin.ModelAdmin):
    list_display = ("user", "action_type", "target_type", "target_id", "timestamp")
    list_filter = ("action_type", "timestamp")
    search_fields = ("user__username", "action_type", "target_type", "target_id")
    ordering = ("-timestamp",)
    readonly_fields = ("timestamp",)
    list_per_page = 20


# ===========================================================
# 🧑‍💼 ADMIN ACTIVITY ADMIN
# ===========================================================
@admin.register(AdminActivity)
class AdminActivityAdmin(admin.ModelAdmin):
    list_display = ("admin", "action", "target_type", "target_id", "timestamp")
    list_filter = ("timestamp",)
    search_fields = ("admin__username", "action", "target_type")
    ordering = ("-timestamp",)
    readonly_fields = ("timestamp",)
    list_per_page = 20


# ===========================================================
# ✏️ EDITOR ACTIVITY ADMIN
# ===========================================================
@admin.register(EditorActivity)
class EditorActivityAdmin(admin.ModelAdmin):
    list_display = ("editor", "action", "target_type", "target_id", "timestamp")
    list_filter = ("timestamp",)
    search_fields = ("editor__username", "action", "target_type")
    ordering = ("-timestamp",)
    readonly_fields = ("timestamp",)
    list_per_page = 20


# ===========================================================
# 💰 SUBSCRIPTION PLAN
# ===========================================================
@admin.register(SubscriptionPlan)
class SubscriptionPlanAdmin(admin.ModelAdmin):
    list_display = ("name", "price", "duration", "post_limit_per_day", "colored_category")
    list_filter = ("category",)
    search_fields = ("name",)

    def colored_category(self, obj):
        """Show category with color & emoji in Admin"""
        if obj.category == "post":
            color, icon, label = "#28a745", "🖋️", "Post Plan"
        else:
            color, icon, label = "#00bfff", "🎥", "Video Plan"
        return format_html(f'<span style="color:{color}; font-weight:bold;">{icon} {label}</span>')

    colored_category.short_description = "Category"


# ===========================================================
# 🧾 BILLING HISTORY
# ===========================================================
@admin.register(BillingHistory)
class BillingHistoryAdmin(admin.ModelAdmin):
    list_display = ("id", "user", "plan", "start_date", "end_date", "invoice_link")
    search_fields = ("user__username", "plan__name")
    list_filter = ("start_date", "end_date")

    def invoice_link(self, obj):
        """Clickable link to open invoice PDF in admin"""
        if obj.invoice:
            return format_html(f'<a href="{obj.invoice.url}" target="_blank">📄 Open Invoice</a>')
        return "No Invoice"

    invoice_link.short_description = "Invoice File"


# ===========================================================
# 📊 USAGE LOG
# ===========================================================
@admin.register(UsageLog)
class UsageLogAdmin(admin.ModelAdmin):
    list_display = ("id", "user", "plan", "date", "posts_made", "limit_reached")
    list_filter = ("date", "plan", "limit_reached")
    search_fields = ("user__username", "plan__name")


# ===========================================================
# 📆 USER PLAN HISTORY
# ===========================================================
@admin.register(UserPlanHistory)
class UserPlanHistoryAdmin(admin.ModelAdmin):
    list_display = ("id", "user", "plan", "colored_status", "start_date", "end_date")
    list_filter = ("status", "start_date", "end_date")
    search_fields = ("user__username", "plan__name")

    def colored_status(self, obj):
        """Show plan status with color badges in admin"""
        color_map = {
            "active": "#28a745",
            "expired": "#ffc107",
            "cancelled": "#dc3545",
        }
        color = color_map.get(obj.status, "#6c757d")
        icon = "✅" if obj.status == "active" else "⏳" if obj.status == "expired" else "❌"
        return format_html(f'<span style="color:{color}; font-weight:bold;">{icon} {obj.status.title()}</span>')

    colored_status.short_description = "Status"

    class Meta:
        ordering = ['-start_date']


# ===========================================================
# 💬 CHAT MESSAGE
# ===========================================================
@admin.register(ChatMessage)
class ChatMessageAdmin(admin.ModelAdmin):
    list_display = ('user', 'message', 'timestamp')
    list_filter = ('timestamp',)
    search_fields = ('user__username', 'message')
    ordering = ('-timestamp',)


# ===========================================================
# 💡 CHAT ACTIVITY LOG
# ===========================================================
@admin.register(ChatActivityLog)
class ChatActivityLogAdmin(admin.ModelAdmin):
    list_display = ('user', 'activity_type', 'timestamp', 'details')
    search_fields = ('user__username', 'activity_type')
    list_filter = ('activity_type', 'timestamp')
    

# =====================================================================
# Ai chat 
# =====================================================================
from django.contrib import admin
from .models import AIChatMessage, AIChatSettings, AIUserControl

@admin.register(AIChatMessage)
class AIChatMessageAdmin(admin.ModelAdmin):
    list_display = ('user', 'role', 'message', 'response_time', 'timestamp')
    list_filter = ('role', 'timestamp')
    search_fields = ('user__username', 'message')

@admin.register(AIChatSettings)
class AIChatSettingsAdmin(admin.ModelAdmin):
    list_display = ['id', 'auto_response_enabled', 'last_updated']
    list_display_links = ['id']  # make ID clickable
    list_editable = ['auto_response_enabled']


@admin.register(AIUserControl)
class AIUserControlAdmin(admin.ModelAdmin):
    list_display = ['user', 'ai_enabled', 'total_usage_time']
    list_editable = ['ai_enabled']
    search_fields = ['user__username']




# ===========================================================
# 🔑 PASSWORD RESET OTPs (read-only; codes are stored hashed)
# ===========================================================
from .models import PasswordResetOTP


@admin.register(PasswordResetOTP)
class PasswordResetOTPAdmin(admin.ModelAdmin):
    list_display = ["user", "created_at", "expires_at", "attempts", "is_used"]
    list_filter = ["is_used"]
    search_fields = ["user__username", "user__email"]
    exclude = ["code_hash"]
    readonly_fields = ["user", "created_at", "expires_at", "attempts", "is_used"]

    def has_add_permission(self, request):
        return False
