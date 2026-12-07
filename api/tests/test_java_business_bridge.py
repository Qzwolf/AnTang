from uuid import uuid4

import httpx
import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from antang_api.models import User
from antang_api.settings import settings


async def test_java_registration_timeout_does_not_replay_in_python(
    client: httpx.AsyncClient,
    db_session: AsyncSession,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "java_business_enabled", True)
    monkeypatch.setattr(settings, "java_api_base_url", "http://java.test")
    username = "java_" + uuid4().hex[:10]
    real_client = httpx.AsyncClient
    calls: list[str] = []

    def java_did_not_reply(request: httpx.Request) -> httpx.Response:
        calls.append(request.url.path)
        raise httpx.ReadTimeout("synthetic lost acknowledgement", request=request)

    def mock_java_client(**kwargs) -> httpx.AsyncClient:
        return real_client(transport=httpx.MockTransport(java_did_not_reply), **kwargs)

    monkeypatch.setattr("antang_api.java_business.httpx.AsyncClient", mock_java_client)
    result = await client.post(
        "/api/v1/auth/register",
        json={
            "username": username,
            "password": "synthetic-password",
            "consent_accepted": True,
        },
    )
    assert result.status_code == 503
    assert calls == ["/internal/business/accounts/register"]
    assert (
        await db_session.scalar(
            select(User).where(User.username_normalized == username)
        )
        is None
    )


async def test_java_login_preserves_the_public_bearer_error(
    client: httpx.AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(settings, "java_business_enabled", True)
    monkeypatch.setattr(settings, "java_api_base_url", "http://java.test")
    real_client = httpx.AsyncClient

    def java_rejects_login(request: httpx.Request) -> httpx.Response:
        assert request.url.path == "/internal/business/accounts/login"
        return httpx.Response(401, json={"detail": "无效的认证凭证"})

    def mock_java_client(**kwargs) -> httpx.AsyncClient:
        return real_client(transport=httpx.MockTransport(java_rejects_login), **kwargs)

    monkeypatch.setattr("antang_api.java_business.httpx.AsyncClient", mock_java_client)
    result = await client.post(
        "/api/v1/auth/login",
        json={"username": "sample", "password": "incorrect-password"},
    )
    assert result.status_code == 401
    assert result.headers["WWW-Authenticate"] == "Bearer"
    assert result.json() == {"detail": "无效的认证凭证"}


async def test_read_only_account_falls_back_when_java_is_unavailable(
    client: httpx.AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    username = "fallback_" + uuid4().hex[:10]
    account = await client.post(
        "/api/v1/auth/register",
        json={
            "username": username,
            "password": "synthetic-password",
            "consent_accepted": True,
        },
    )
    assert account.status_code == 201
    monkeypatch.setattr(settings, "java_business_enabled", True)
    monkeypatch.setattr(settings, "java_api_base_url", "http://java.test")
    real_client = httpx.AsyncClient
    calls: list[str] = []

    def java_is_down(request: httpx.Request) -> httpx.Response:
        calls.append(request.url.path)
        raise httpx.ConnectError("synthetic outage", request=request)

    def mock_java_client(**kwargs) -> httpx.AsyncClient:
        return real_client(transport=httpx.MockTransport(java_is_down), **kwargs)

    monkeypatch.setattr("antang_api.java_business.httpx.AsyncClient", mock_java_client)
    result = await client.get(
        "/api/v1/auth/me",
        headers={"Authorization": "Bearer " + account.json()["access_token"]},
    )
    assert calls == [f"/internal/business/accounts/{account.json()['user']['id']}"]
    assert result.status_code == 200
    assert result.json()["username"] == username
