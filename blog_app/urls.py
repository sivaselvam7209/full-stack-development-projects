from django.urls import path
from django.contrib.auth import views as auth_views
from . import views, api_views
from . import consumers
from . import views_password_reset

urlpatterns = [
    # ==================================================
    # 🔐 AUTHENTICATION & PROFILE
    # ==================================================
    path("signup/", views.signup_view, name="signup"),
    path("login/", views.login_view, name="login"),
    path("logout/", views.logout_view, name="logout"),

    # Forgot password → email OTP → new password
    path("forgot-password/", views_password_reset.forgot_password_view, name="forgot_password"),
    path("forgot-password/search/", views_password_reset.account_search_view, name="password_reset_search"),
    path("forgot-password/resend/", views_password_reset.resend_otp_view, name="password_reset_resend"),
    path("forgot-password/verify/", views_password_reset.verify_otp_view, name="password_reset_verify"),
    path("forgot-password/new/", views_password_reset.set_new_password_view, name="password_reset_new"),

    path("profile/", views.profile_view, name="profile"),
    path("profile/<int:user_id>/", views.profile_view, name="user_profile"),
    path("profile/delete/", views.profile_delete, name="profile_delete"),
    path("", views.home, name="home"),

    # ==================================================
    # 📝 POSTS
    # ==================================================
    path("posts/", views.post_list, name="post_list"),
    path("posts/create/", views.post_create, name="post_create"),
    path("posts/<int:pk>/", views.post_detail, name="post_detail"),
    path("posts/<int:pk>/update/", views.post_update, name="post_update"),
    path("posts/<int:pk>/delete/", views.post_delete, name="post_delete"),
    path("posts/<int:pk>/like/", views.like_post, name="like_post"),

    # ==================================================
    # 🖼️ GALLERY
    # ==================================================
    path("gallery/", views.image_list, name="image_list"),
    path("gallery/upload/", views.image_upload, name="image_upload"),
    path("gallery/<int:pk>/", views.image_detail, name="image_detail"),
    path("gallery/<int:pk>/update/", views.image_update, name="image_update"),
    path("gallery/<int:pk>/delete/", views.image_delete, name="image_delete"),

    # ==================================================
    # 💬 COMMENTS
    # ==================================================
    path("comments/<int:comment_id>/update/", views.comment_update, name="comment_update"),
    path("comments/<int:comment_id>/delete/", views.comment_delete, name="comment_delete"),
    path("comments/<int:comment_id>/like/", views.like_comment, name="like_comment"),
    path("comments/search/", views.comment_search, name="comment_search"),

    # ==================================================
    # 💳 BILLING & SUBSCRIPTION
    # ==================================================
    path("plans/", views.plans_view, name="plans"),
    path("subscribe/<int:plan_id>/", views.subscribe, name="subscribe"),
    path("unsubscribe/", views.unsubscribe, name="unsubscribe"),
    path("billing-history/", views.billing_history, name="billing_history"),
    path("download-receipt/<int:billing_id>/", views.download_receipt, name="download_receipt"),
    path("upload-video/", views.video_upload, name="video_upload"),
    path('plans/', views.subscription_plans, name='subscription_plans'),
    path('cancel-subscription/', views.cancel_subscription, name='cancel_subscription'),

    # ==================================================
    # 🧑‍💻 ADMIN DASHBOARD
    # ==================================================
    path("dashboard/", views.admin_dashboard_view, name="admin_dashboard"),
    path("dashboard/analytics/", views.admin_analytics, name="admin_analytics"),
    path("dashboard/users/", views.admin_manage_users, name="admin_manage_users"),
    path("dashboard/user/<int:user_id>/", views.admin_user_detail, name="admin_user_detail"),
    path("dashboard/user/<int:user_id>/delete/", views.admin_user_delete, name="admin_user_delete"),
    path("dashboard/user/<int:user_id>/make_editor/", views.promote_to_editor, name="make_editor"),
    path("dashboard/user/<int:user_id>/remove_editor/", views.remove_editor, name="remove_editor"),
    path("dashboard/editor/<int:editor_id>/access/", views.manage_editor_access, name="manage_editor_access"),
    path("dashboard/editors/", views.manage_editors, name="manage_editors"),
    path("editor/dashboard/", views.editor_dashboard, name="editor_dashboard"),

    # ==================================================
    # 💬 CHAT & MESSAGING
    # ==================================================
    path("chat/", views.chat_view, name="chat_view"),  # Global chat
    path("chat/private/<str:room_name>/", views.private_chat_room, name="private_chat"),  # Private chat
    path("chat/start/<int:user_id>/", views.start_private_chat, name="start_private_chat"),  # Redirect helper
    path("chat/refresh_online/", views.online_users_partial, name="refresh_online"),  # AJAX refresh
    path("chat/search/", views.search_user, name="search_user"),  # Search user
    path("chat/send/", views.send_message, name="send_message"),  # AJAX send

    # ==================================================
    # 🔔 NOTIFICATIONS
    # ==================================================
    path("notifications/", views.notifications_page, name="notifications_page"),  # Full page
    path("get-notifications/", views.get_notifications, name="get_notifications"),
    path("mark-notifications-read/", views.mark_notifications_read, name="mark_notifications_read"),
    path("clear-notifications/", views.clear_notifications, name="clear_notifications"),
    path("notifications/send-test/", views.create_and_send_notification, name="send_test_notification"),  # Test trigger

    path("support/", views.support_chat, name="support_chat"),
    path("support/admin/", views.admin_support_chat, name="admin_support_chat"),

    # ai chat
    path("ai_chat/", views.ai_chat_view, name="ai_chat_view"),
    path("ai_chat/api/", views.ai_chat_api, name="ai_chat_api"),
    path("dashboard/ai-admin/", views.admin_ai_dashboard, name="admin_ai_dashboard"),

    # ==================================================
    # 🔑 API & AUTH ENDPOINTS
    # ==================================================
    path("api-key/", views.api_key_page, name="api_key_page"),
    path("generate-key/", views.generate_api_key, name="generate_api_key"),
    path("usage/", views.get_api_usage, name="get_api_usage"),
    path("protected/", views.my_protected_view, name="protected_view"),
    path("all-posts/", views.all_posts, name="all_posts"),

    # ==================================================
    # 🔐 PASSWORD CHANGE
    # ==================================================
    path(
        "change-password/",
        auth_views.PasswordChangeView.as_view(
            template_name="change_password.html",
            success_url="/profile/"
        ),
        name="change_password",
    ),

    # ==================================================
    # 📡 API ROUTES (REST)
    # ==================================================
    path("api/signup/", api_views.api_signup, name="api_signup"),
    path("api/login/", api_views.api_login, name="api_login"),
    path("api/logout/", api_views.api_logout, name="api_logout"),

    # Posts API
    path("api/posts/", api_views.api_post_list, name="api_post_list"),
    path("api/posts/create/", api_views.api_post_create, name="api_post_create"),
    path("api/posts/<int:pk>/", api_views.api_post_detail, name="api_post_detail"),
    path("api/posts/<int:pk>/update/", api_views.api_post_update, name="api_post_update"),
    path("api/posts/<int:pk>/delete/", api_views.api_post_delete, name="api_post_delete"),

    # Images API
    path("api/images/upload/", api_views.api_image_upload, name="api_image_upload"),
    path("api/images/<int:pk>/", api_views.api_image_detail, name="api_image_detail"),
    path("api/images/<int:pk>/update/", api_views.api_image_update, name="api_image_update"),
    path("api/images/<int:pk>/delete/", api_views.api_image_delete, name="api_image_delete"),

    # Comments API
    path("api/comments/create/", api_views.api_comment_create, name="api_comment_create"),
    path("api/comments/", api_views.api_comment_list, name="api_comment_list"),
    path("api/comments/<int:pk>/", api_views.api_comment_detail, name="api_comment_detail"),
    path("api/comments/<int:pk>/update/", api_views.api_comment_update, name="api_comment_update"),
    path("api/comments/<int:pk>/delete/", api_views.api_comment_delete, name="api_comment_delete"),
]
