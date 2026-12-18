from urllib.parse import parse_qs
from channels.db import database_sync_to_async
from django.contrib.auth.models import AnonymousUser
from rest_framework_simplejwt.tokens import AccessToken
from apps.accounts.models import User


@database_sync_to_async
def _get_user_from_token(raw_token: str):
    try:
        token = AccessToken(raw_token)
        user_id = token.get("user_id")
        return User.objects.get(id=user_id, is_active=True)
    except Exception:
        return AnonymousUser()


class TokenAuthMiddleware:
    """Authenticates WebSocket connections via ?token=<JWT> query parameter."""

    def __init__(self, inner):
        self.inner = inner

    async def __call__(self, scope, receive, send):
        query_string = scope.get("query_string", b"").decode("utf-8")
        params = parse_qs(query_string)
        raw_token = (params.get("token") or [None])[0]
        if raw_token:
            scope["user"] = await _get_user_from_token(raw_token)
        else:
            scope["user"] = AnonymousUser()
        scope["query_params"] = params
        return await self.inner(scope, receive, send)
