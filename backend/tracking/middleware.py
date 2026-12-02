from django.http import JsonResponse
from django.utils.cache import add_never_cache_headers
from django.utils.deprecation import MiddlewareMixin


class PrivateApiMiddleware(MiddlewareMixin):
    # The GPS upload authenticates the device inside its view.
    public_views = {"session_status", "session_login", "driver_register", "receive_location"}

    def process_view(self, request, view_func, view_args, view_kwargs):
        if (request.path_info.startswith("/api/")
                and request.resolver_match.url_name not in self.public_views
                and not request.user.is_authenticated):
            response = JsonResponse({"detail": "Sign in to continue."}, status=401)
            add_never_cache_headers(response)
            return response
