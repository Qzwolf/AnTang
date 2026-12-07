"""医护浏览器工作台：个人授权与统一密码解锁的全体患者视图。"""
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Response
from fastapi.responses import FileResponse
from sqlalchemy import String, cast, delete, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from antang_api.clinical_access import assign_unlock_token, clinical_session, require_all_patients, rotate_clinical_password, unlock_all_patients
from antang_api.database import get_session
from antang_api.health_profile.wearable_dashboard import read_wearable_dashboard
from antang_api.models import GlucoseReading, PatientAccessAudit, PatientAccessGrant, User, UserRole
from antang_api.models.clinical_access import ClinicalAccessSession, ClinicalAccessSettings
from antang_api.java_business import java_business_call
from antang_api.patient_access import check_patient_access, get_researcher_user, require_role
from antang_api.settings import settings
from antang_api.routers.auth import AuthenticatedSession, get_authenticated_session
from antang_api.routers.health_profile import read_health_profile
from antang_api.schemas.auth import UserResponse
from antang_api.schemas.clinical import ClinicalAccessStatus, ClinicalGlucose, ClinicalGlucosePage, ClinicalGlucoseSummary, ClinicalOverview, ClinicalPasswordRequest, ClinicalPatientPage, ClinicalScope, ClinicalStudyEvents, ClinicalUnlockRequest, ClinicalUnlockResponse, StudyEventResponse
from antang_api.schemas.glucose import GlucoseReadingResponse
from antang_api.study import read_study
from antang_api.models.study import StudyEvent, StudySubject

router = APIRouter(tags=["clinical-workbench"])
Auth = Annotated[AuthenticatedSession, Depends(get_authenticated_session)]
Database = Annotated[AsyncSession, Depends(get_session)]
Unlock = Annotated[str | None, Header(alias="X-Clinical-Unlock", max_length=256)]
ASSETS = Path(__file__).resolve().parents[1] / "clinical_web"
EXAMPLE_DATASETS = ("UCI Diabetes", "OhioT1DM")
THERAPY_DATASETS = ("OhioT1DM", "模拟演示")
PRIVATE_HEADERS = {"Cache-Control": "no-store", "X-Content-Type-Options": "nosniff"}


@router.get("/clinician", include_in_schema=False)
async def workbench() -> FileResponse:
    return FileResponse(ASSETS / "index.html", headers={
        **PRIVATE_HEADERS,
        "Content-Security-Policy": "default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
        "Referrer-Policy": "no-referrer",
    })


@router.get("/api/v1/clinical/access")
async def access_status(auth: Auth, session: Database, response: Response, unlock: Unlock = None) -> ClinicalAccessStatus:
    if auth.user.role not in (UserRole.CLINICIAN, UserRole.RESEARCHER):
        raise HTTPException(403, "请使用已审核的医护账号登录")
    response.headers["Cache-Control"] = "no-store"
    if settings.java_business_enabled:
        result = await java_business_call(
            "POST", "clinical/access/status", ClinicalAccessStatus, actor_id=auth.user.id,
            body={"session_id": str(auth.login_session.id), "unlock": unlock},
            fallback_on_unavailable=True,
        )
        if result is not None:
            return result
    configured = await session.get(ClinicalAccessSettings, 1)
    access = await clinical_session(session, auth, unlock) if auth.user.role == UserRole.CLINICIAN else None
    return ClinicalAccessStatus(configured=configured is not None, unlocked=access is not None, expires_at=access.expires_at if access else None)


@router.put("/api/v1/admin/clinical-access-password", status_code=204)
async def change_shared_password(payload: ClinicalPasswordRequest, session: Database, user: Annotated[User, Depends(get_researcher_user)]) -> Response:
    if settings.java_business_enabled:
        await java_business_call(
            "POST", "clinical/access/rotate-password", actor_id=user.id, body=payload.model_dump(),
        )
        return Response(status_code=204, headers=PRIVATE_HEADERS)
    await rotate_clinical_password(session, user, payload.account_password, payload.new_password)
    return Response(status_code=204, headers=PRIVATE_HEADERS)


@router.post("/api/v1/clinical/access/unlock")
async def unlock_all(payload: ClinicalUnlockRequest, auth: Auth, session: Database, response: Response) -> ClinicalUnlockResponse:
    if settings.java_business_enabled:
        require_role(auth.user, UserRole.CLINICIAN)
        result = await java_business_call(
            "POST", "clinical/access/unlock", ClinicalUnlockResponse, actor_id=auth.user.id,
            body={"session_id": str(auth.login_session.id), "password": payload.password},
        )
        assert result is not None
        response.headers["Cache-Control"] = "no-store"
        return result
    access = await unlock_all_patients(session, auth, payload.password)
    token = assign_unlock_token(access)
    await session.execute(delete(ClinicalAccessSession).where(ClinicalAccessSession.user_id == auth.user.id, ClinicalAccessSession.login_session_id == auth.login_session.id))
    session.add(access)
    session.add(PatientAccessAudit(actor_user_id=auth.user.id, action="clinical:unlock:allowed"))
    await session.commit()
    response.headers["Cache-Control"] = "no-store"
    return ClinicalUnlockResponse(token=token, expires_at=access.expires_at)


@router.post("/api/v1/clinical/access/lock", status_code=204)
async def lock_all(auth: Auth, session: Database) -> Response:
    require_role(auth.user, UserRole.CLINICIAN)
    if settings.java_business_enabled:
        await java_business_call(
            "POST", "clinical/access/lock", actor_id=auth.user.id,
            body={"session_id": str(auth.login_session.id)},
        )
        return Response(status_code=204, headers=PRIVATE_HEADERS)
    await session.execute(delete(ClinicalAccessSession).where(ClinicalAccessSession.user_id == auth.user.id, ClinicalAccessSession.login_session_id == auth.login_session.id))
    session.add(PatientAccessAudit(actor_user_id=auth.user.id, action="clinical:lock"))
    await session.commit()
    return Response(status_code=204, headers=PRIVATE_HEADERS)


@router.get("/api/v1/clinical/patients", response_model=ClinicalPatientPage)
async def patients(auth: Auth, session: Database, response: Response, unlock: Unlock = None, scope: ClinicalScope = "granted", after: UUID | None = None, search: Annotated[str, Query(max_length=100)] = "", limit: Annotated[int, Query(ge=1, le=100)] = 50, dataset: Literal["", "uci", "ohio", "cgm_pdf"] = "") -> ClinicalPatientPage:
    require_role(auth.user, UserRole.CLINICIAN)
    response.headers["Cache-Control"] = "no-store"
    if scope == "all":
        await require_all_patients(session, auth, unlock)
    search_pattern = ""
    if search.strip():
        literal = search.strip().replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
        search_pattern = "%" + literal + "%"
    if settings.java_business_enabled:
        params: dict[str, str | int] = {
            "scope": scope, "search": search_pattern, "dataset": dataset, "limit": limit,
        }
        if after is not None:
            params["after"] = str(after)
        result = await java_business_call(
            "GET", "clinical/patients", ClinicalPatientPage, actor_id=auth.user.id, params=params,
            fallback_on_unavailable=True,
        )
        if result is not None:
            session.add(PatientAccessAudit(actor_user_id=auth.user.id, action=f"clinical:{scope}:list"))
            await session.commit()
            return result
    query = select(User).where(User.role == UserRole.PATIENT, User.is_active.is_(True))
    if scope == "examples":
        query = query.where(User.id.in_(select(StudySubject.user_id).where(StudySubject.dataset.in_(EXAMPLE_DATASETS))))
    if scope == "granted":
        query = query.join(PatientAccessGrant, PatientAccessGrant.patient_id == User.id).where(PatientAccessGrant.clinician_id == auth.user.id, PatientAccessGrant.revoked_at.is_(None))
    if search_pattern:
        query = query.where(or_(User.full_name.ilike(search_pattern, escape="\\"), User.username.ilike(search_pattern, escape="\\"), cast(User.id, String).ilike(search_pattern, escape="\\")))
    # Filter before counting and pagination; preserve the authorized patient scope.
    if dataset == "uci":
        query = query.where(User.username_normalized.startswith("uci_diabetes_", autoescape=True))
    elif dataset:
        dataset_name = {"ohio": "OhioT1DM", "cgm_pdf": "CGM PDF"}[dataset]
        query = query.where(User.id.in_(select(StudySubject.user_id).where(StudySubject.dataset == dataset_name)))
    total = await session.scalar(select(func.count()).select_from(query.subquery()))
    if after is not None:
        query = query.where(User.id > after)
    rows = list(await session.scalars(query.order_by(User.id).limit(limit + 1)))
    result = ClinicalPatientPage(patients=[UserResponse.model_validate(row) for row in rows[:limit]], next_after=str(rows[limit - 1].id) if len(rows) > limit else None, total=total or 0)
    session.add(PatientAccessAudit(actor_user_id=auth.user.id, action=f"clinical:{scope}:list"))
    await session.commit()
    return result


def period(start: datetime | None, end: datetime | None) -> tuple[datetime, datetime]:
    finish = end or datetime.now(UTC)
    begin = start or finish - timedelta(days=14)
    if begin.tzinfo is None or finish.tzinfo is None:
        raise HTTPException(422, "时间范围必须包含时区")
    if begin >= finish or finish - begin > timedelta(days=90):
        raise HTTPException(422, "请选择正向且不超过 90 天的时间范围")
    return begin, finish


async def clinical_patient(
    session: AsyncSession, auth: AuthenticatedSession, patient_id: UUID,
    scope: ClinicalScope, unlock: str | None, operation: str,
) -> User:
    require_role(auth.user, UserRole.CLINICIAN)
    if scope == "examples":
        sample = await session.get(StudySubject, patient_id)
        if sample is None or sample.dataset not in EXAMPLE_DATASETS:
            raise HTTPException(403, "此账号不属于示例数据集")
        session.add(PatientAccessAudit(actor_user_id=auth.user.id, patient_id=patient_id, action=f"clinical:examples:{operation}"))
    elif scope == "all":
        await require_all_patients(session, auth, unlock)
        session.add(PatientAccessAudit(actor_user_id=auth.user.id, patient_id=patient_id, action=f"clinical:all:{operation}"))
    else:
        await check_patient_access(session, clinician=auth.user, patient_id=patient_id, resource=f"clinical_{operation}")
    patient = await session.scalar(select(User).where(User.id == patient_id, User.role == UserRole.PATIENT, User.is_active.is_(True)))
    if patient is None:
        raise HTTPException(404, "患者账号当前不可访问")
    return patient


@router.get("/api/v1/clinical/patients/{patient_id}/glucose-records")
async def glucose_records(
    patient_id: UUID, auth: Auth, session: Database, response: Response,
    before_time: datetime, before_id: UUID, unlock: Unlock = None,
    scope: ClinicalScope = "granted", start: datetime | None = None, end: datetime | None = None,
) -> ClinicalGlucosePage:
    response.headers["Cache-Control"] = "no-store"
    await clinical_patient(session, auth, patient_id, scope, unlock, "glucose_records")
    begin, finish = period(start, end)
    if before_time.tzinfo is None or not begin <= before_time < finish:
        raise HTTPException(422, "血糖记录分页位置不在所选时间范围内")
    if settings.java_business_enabled:
        result = await java_business_call(
            "GET", f"clinical/glucose/{patient_id}", ClinicalGlucosePage,
            params={"begin": begin.isoformat(), "beforeTime": before_time.isoformat(),
                    "beforeId": str(before_id)},
            fallback_on_unavailable=True,
        )
        if result is not None:
            await session.commit()
            return result
    page_size = 200
    rows = list(await session.scalars(
        select(GlucoseReading).where(
            GlucoseReading.user_id == patient_id,
            GlucoseReading.revoked_at.is_(None),
            GlucoseReading.measured_at >= begin,
            or_(
                GlucoseReading.measured_at < before_time,
                (GlucoseReading.measured_at == before_time) & (GlucoseReading.id < before_id),
            ),
        ).order_by(GlucoseReading.measured_at.desc(), GlucoseReading.id.desc()).limit(page_size + 1)
    ))
    await session.commit()
    return ClinicalGlucosePage(
        points=[GlucoseReadingResponse.model_validate(point) for point in rows[:page_size]],
        has_more=len(rows) > page_size,
    )


@router.get("/api/v1/clinical/patients/{patient_id}/glucose-records/{reading_id}/context")
async def glucose_record_context(
    patient_id: UUID, reading_id: UUID, auth: Auth, session: Database,
    response: Response, unlock: Unlock = None, scope: ClinicalScope = "granted",
) -> list[StudyEventResponse]:
    response.headers["Cache-Control"] = "no-store"
    await clinical_patient(session, auth, patient_id, scope, unlock, "glucose_context")
    if settings.java_business_enabled:
        result = await java_business_call(
            "GET", f"clinical/glucose/{patient_id}/{reading_id}/context", ClinicalStudyEvents,
            fallback_on_unavailable=True,
        )
        if result is not None:
            await session.commit()
            return result.events
    sample_at = await session.scalar(select(GlucoseReading.measured_at).where(
        GlucoseReading.id == reading_id,
        GlucoseReading.user_id == patient_id,
        GlucoseReading.revoked_at.is_(None),
    ))
    if sample_at is None:
        raise HTTPException(404, "所选血糖记录当前不可访问")
    subject = await session.get(StudySubject, patient_id)
    if subject is None or subject.dataset not in THERAPY_DATASETS:
        await session.commit()
        return []

    begin, finish = sample_at - timedelta(hours=2), sample_at + timedelta(hours=2)
    events = await session.scalars(select(StudyEvent).where(
        StudyEvent.user_id == patient_id,
        or_(
            (StudyEvent.kind == "basal")
            & (StudyEvent.measured_at <= sample_at) & (StudyEvent.ended_at > sample_at),
            StudyEvent.kind.in_(("bolus", "temp_basal", "meal"))
            & (StudyEvent.measured_at <= finish)
            & or_(StudyEvent.measured_at >= begin, StudyEvent.ended_at > begin),
        ),
    ).order_by(StudyEvent.measured_at, StudyEvent.id))
    result = [StudyEventResponse.model_validate(event) for event in events]
    await session.commit()
    return result


@router.get("/api/v1/clinical/patients/{patient_id}/overview", response_model=ClinicalOverview)
async def overview(patient_id: UUID, auth: Auth, session: Database, response: Response, unlock: Unlock = None, scope: ClinicalScope = "granted", start: datetime | None = None, end: datetime | None = None) -> ClinicalOverview:
    require_role(auth.user, UserRole.CLINICIAN)
    response.headers["Cache-Control"] = "no-store"
    begin, finish = period(start, end)
    patient = await clinical_patient(session, auth, patient_id, scope, unlock, "overview")
    glucose = None
    if settings.java_business_enabled:
        glucose = await java_business_call(
            "GET", f"clinical/glucose/{patient_id}/window", ClinicalGlucose,
            params={"begin": begin.isoformat(), "finish": finish.isoformat()},
            fallback_on_unavailable=True,
        )
    if glucose is None:
        glucose = await read_clinical_glucose(session, patient_id, begin, finish)
    result = ClinicalOverview(
        patient=UserResponse.model_validate(patient), period_start=begin, period_end=finish,
        glucose=glucose,
        study=await read_study(session, patient_id, begin, finish),
        profile=await read_health_profile(session, patient_id),
        wearable=await read_wearable_dashboard(session, user_id=patient_id, period_start=begin, period_end=finish),
    )
    await session.commit()
    return result


async def read_clinical_glucose(
    session: AsyncSession, patient_id: UUID, begin: datetime, finish: datetime
) -> ClinicalGlucose:
    condition = (GlucoseReading.user_id == patient_id, GlucoseReading.revoked_at.is_(None), GlucoseReading.measured_at >= begin, GlucoseReading.measured_at < finish)
    count, average, minimum, maximum = (await session.execute(select(func.count(GlucoseReading.id), func.avg(GlucoseReading.value_mg_dl), func.min(GlucoseReading.value_mg_dl), func.max(GlucoseReading.value_mg_dl)).where(*condition))).one()
    points = list(await session.scalars(select(GlucoseReading).where(*condition).order_by(GlucoseReading.measured_at.desc(), GlucoseReading.id.desc()).limit(5000)))
    points.reverse()
    return ClinicalGlucose(
        summary=ClinicalGlucoseSummary(count=count, average_mg_dl=round(float(average), 1) if average is not None else None, minimum_mg_dl=minimum, maximum_mg_dl=maximum),
        points=[GlucoseReadingResponse.model_validate(point) for point in points],
        truncated=count > len(points), limit=5000,
    )
