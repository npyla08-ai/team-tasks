from dataclasses import dataclass
import hashlib
import hmac
import secrets
import time

from fastapi import HTTPException, status
import httpx


@dataclass
class GitHubUserInfo:
    github_id: str
    github_username: str
    github_email: str
    github_name: str
    avatar_url: str


def sign_oauth_state(secret: str) -> str:
    """Create a short-lived HMAC-signed CSRF state token for GitHub OAuth."""
    nonce = secrets.token_urlsafe(16)
    ts = str(int(time.time()))
    payload = f"{nonce}.{ts}"
    sig = hmac.new(secret.encode("utf-8"), payload.encode("utf-8"), hashlib.sha256).hexdigest()
    return f"{payload}.{sig}"


def verify_oauth_state(secret: str, state: str, max_age_seconds: int = 600) -> bool:
    """Verify HMAC signature and age of a GitHub OAuth state token."""
    parts = state.split(".")
    if len(parts) != 3:
        return False
    nonce, ts_str, sig = parts
    if not nonce or not ts_str.isdigit():
        return False
    payload = f"{nonce}.{ts_str}"
    expected = hmac.new(secret.encode("utf-8"), payload.encode("utf-8"), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(sig, expected):
        return False
    age = int(time.time()) - int(ts_str)
    return 0 <= age <= max_age_seconds


async def exchange_github_code(
    client_id: str,
    client_secret: str,
    code: str,
    redirect_uri: str,
) -> GitHubUserInfo:
    """Exchange a GitHub OAuth authorization code for the user's profile and primary email."""
    async with httpx.AsyncClient(timeout=15.0) as client:
        token_res = await client.post(
            "https://github.com/login/oauth/access_token",
            headers={"Accept": "application/json"},
            json={
                "client_id": client_id,
                "client_secret": client_secret,
                "code": code,
                "redirect_uri": redirect_uri,
            },
        )
        if token_res.status_code != 200:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="Failed to reach GitHub OAuth token endpoint",
            )
        token_data = token_res.json()
        access_token = token_data.get("access_token")
        if not access_token:
            err_desc = token_data.get("error_description") or token_data.get("error") or "Invalid GitHub authorization code"
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"GitHub authentication failed: {err_desc}",
            )

        gh_headers = {
            "Authorization": f"Bearer {access_token}",
            "Accept": "application/vnd.github+json",
            "User-Agent": "ClassTrack-App",
        }
        user_res = await client.get("https://api.github.com/user", headers=gh_headers)
        if user_res.status_code != 200:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="Failed to fetch GitHub user profile",
            )
        user_data = user_res.json()

        github_id = str(user_data.get("id", "")).strip()
        github_username = str(user_data.get("login", "")).strip()
        if not github_id or not github_username:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="GitHub profile did not include an ID and username",
            )

        github_name = str(user_data.get("name") or github_username).strip()
        avatar_url = str(user_data.get("avatar_url") or "").strip()

        email = str(user_data.get("email") or "").strip().lower()
        emails_res = await client.get("https://api.github.com/user/emails", headers=gh_headers)
        if emails_res.status_code == 200:
            emails_list = emails_res.json()
            if isinstance(emails_list, list):
                primary_verified = next(
                    (e for e in emails_list if e.get("primary") and e.get("verified") and e.get("email")),
                    None,
                )
                any_verified = next(
                    (e for e in emails_list if e.get("verified") and e.get("email")),
                    None,
                )
                chosen = primary_verified or any_verified
                if chosen:
                    email = str(chosen["email"]).strip().lower()

        if not email:
            email = f"{github_username.lower()}@users.noreply.github.com"

        return GitHubUserInfo(
            github_id=github_id,
            github_username=github_username,
            github_email=email,
            github_name=github_name,
            avatar_url=avatar_url,
        )
