"""Verify actual overlaps between deployed health features and reviewed roles."""

from datetime import UTC, datetime
from uuid import UUID, uuid4

from sqlalchemy import select

from antang_api.health_profile.glucose import (
    record_glucose_reading,
    revoke_glucose_reading,
)
from antang_api.models import UserRole
from antang_api.models.glucose import GlucoseReading
from antang_api.patient_access import set_user_role
from antang_api.settings import settings


async def signup(client, **extra):
    response = await client.post(
        "/api/v1/auth/register",
        json={
            "username": "unified_" + uuid4().hex[:12],
            "password": "unified-password",
            "full_name": "同名体验患者",
            "consent_accepted": True,
            **extra,
        },
    )
    assert response.status_code == 201, response.text
    account = response.json()
    return account, {"Authorization": "Bearer " + account["access_token"]}


async def test_registration_retains_server_consent_and_local_clinician_approval(client):
    payload = {
        "username": "consent_" + uuid4().hex[:12],
        "password": "unified-password",
    }
    assert (await client.post("/api/v1/auth/register", json=payload)).status_code == 422
    assert (
        await client.post(
            "/api/v1/auth/register", json={**payload, "consent_accepted": False}
        )
    ).status_code == 422
    applicant, _ = await signup(
        client, registration_kind="clinician", organization="测试机构"
    )
    assert applicant["user"]["role"] == "patient"
    assert applicant["user"]["application_status"] == "pending"


async def test_glucose_writes_recover_after_losing_java_response(
    client, db_session, monkeypatch
):
    account, headers = await signup(client)
    owner = UUID(account["user"]["id"])
    path = "/api/v1/health-profile/glucose-readings"
    monkeypatch.setattr(settings, "java_api_base_url", "http://java.test")
    java_creates = []
    java_revokes = []

    async def create_then_lose_response(patient, reading_id, payload):
        await record_glucose_reading(
            db_session,
            user_id=patient.id,
            reading_id=reading_id,
            **payload.model_dump(),
        )
        await db_session.commit()
        java_creates.append(reading_id)
        return None

    async def revoke_then_lose_response(patient, reading_id, revoked_at):
        await revoke_glucose_reading(
            db_session,
            user_id=patient.id,
            reading_id=reading_id,
            operation_time=revoked_at,
        )
        await db_session.commit()
        java_revokes.append(reading_id)
        return None

    monkeypatch.setattr(
        "antang_api.routers.health_profile.create_java_glucose", create_then_lose_response
    )
    monkeypatch.setattr(
        "antang_api.routers.health_profile.revoke_java_glucose", revoke_then_lose_response
    )
    response = await client.post(
        path,
        headers=headers,
        json={"value_mg_dl": 102, "measured_at": datetime.now(UTC).isoformat()},
    )
    assert response.status_code == 201, response.text
    readings = (
        await db_session.scalars(
            select(GlucoseReading).where(GlucoseReading.user_id == owner)
        )
    ).all()
    assert [str(reading.id) for reading in readings] == [response.json()["id"]]
    assert java_creates == [readings[0].id]
    item_path = f"{path}/{readings[0].id}"
    assert (await client.delete(item_path, headers=headers)).status_code == 204
    assert readings[0].revoked_at is not None
    assert java_revokes == [readings[0].id]
    assert (await client.delete(item_path, headers=headers)).status_code == 404


async def test_added_patient_health_routes_respect_roles_and_preserve_existing_data(
    client, db_session
):
    patient, headers = await signup(client)
    _, second_headers = await signup(client)
    recorded = await client.post(
        "/api/v1/health-profile/glucose-readings",
        headers=headers,
        json={
            "value_mg_dl": 105,
            "measured_at": datetime.now(UTC).isoformat(),
            "context": "fasting",
        },
    )
    assert recorded.status_code == 201, recorded.text
    assert (
        len(
            (
                await client.get(
                    "/api/v1/health-profile/glucose-readings", headers=headers
                )
            ).json()
        )
        == 1
    )
    assert (
        await client.get(
            "/api/v1/health-profile/glucose-readings", headers=second_headers
        )
    ).json() == []
    for role in (UserRole.CLINICIAN, UserRole.RESEARCHER):
        await set_user_role(
            db_session,
            username=patient["user"]["username"],
            role=role,
            maintainer="test-sync",
        )
        for path in ("glucose-readings", "fear-summary", "fear-behavior"):
            assert (
                await client.get("/api/v1/health-profile/" + path, headers=headers)
            ).status_code == 403
        assert (
            await client.post(
                "/api/v1/voice/transcribe",
                headers=headers,
                files={"file": ("voice.wav", b"test-only", "audio/wav")},
            )
        ).status_code == 403


async def test_server_account_deletion_remains_available_with_new_roles(client):
    account, headers = await signup(client)
    response = await client.request(
        "DELETE",
        "/api/v1/auth/account",
        headers=headers,
        json={"password": "unified-password"},
    )
    assert response.status_code == 204, response.text
    assert (
        await client.post(
            "/api/v1/auth/login",
            json={
                "username": account["user"]["username"],
                "password": "unified-password",
            },
        )
    ).status_code == 401


async def test_deployed_instrument_remains_available_only_to_patients(client, db_session):
    path = "/api/v1/health-profile/psychosocial-instrument"
    assert (await client.get(path)).status_code == 401
    patient, headers = await signup(client)
    response = await client.get(path, headers=headers)
    assert response.status_code == 200
    instrument = response.json()
    assert instrument["id"] == "antang-behavior-v1"
    assert len(instrument["questions"]) == 6
    assert {q["kind"] for q in instrument["questions"]} == {"behavior", "worry"}
    assert [option["value"] for option in instrument["options"]] == list(range(5))
    assert [option["value"] for option in instrument["gold_options"]] == list(range(1, 8))
    assert "不是标准化量表" in instrument["disclaimer"]
    for role in (UserRole.CLINICIAN, UserRole.RESEARCHER):
        await set_user_role(db_session, username=patient["user"]["username"], role=role, maintainer="test-sync")
        assert (await client.get(path, headers=headers)).status_code == 403
