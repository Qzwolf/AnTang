from datetime import datetime, timedelta, timezone
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from antang_api.database import get_session, lock_user_conversation
from antang_api.models import (
    CarePlan,
    CarePlanStatus,
    LoginSession,
    Message,
    ProactiveCareSettings,
    ProactiveCareTask,
    ProactiveCareTaskKind,
    ProactiveCareTaskStatus,
    PushDelivery,
    PushDeliveryStatus,
    PushInstallation,
    PushPermissionState,
    RoutineCareCadence,
)
from antang_api.proactive_care.quota import weekly_quota
from antang_api.models.proactive_care import PSYCHOLOGICAL_CONTACT_KINDS
from antang_api.psychosocial.store import read_latest_assessment
from antang_api.routers.auth import (
    AuthenticatedSession,
    get_authenticated_session,
    unauthorized,
)
from antang_api.proactive_care.service import cancel_scheduled_plan_tasks, schedule_routine_check_in
from antang_api.schemas.proactive_care import (
    BehaviorCalibrationRequest,
    ProactiveCareSettingsPayload,
    ProactiveCareSettingsView,
    UpcomingCarePlan,
    PushInstallationRequest,
)

router = APIRouter(prefix="/api/v1/proactive-care", tags=["proactive-care"])


def _upcoming_plans(user_id: UUID):
    return (
        select(CarePlan).where(
            CarePlan.user_id == user_id,
            CarePlan.status == CarePlanStatus.ACTIVE,
            select(ProactiveCareTask.id).where(
                ProactiveCareTask.care_plan_id == CarePlan.id,
                ProactiveCareTask.care_plan_revision == CarePlan.revision,
                ProactiveCareTask.status.in_((ProactiveCareTaskStatus.SCHEDULED, ProactiveCareTaskStatus.RUNNING)),
                ProactiveCareTask.expires_at > datetime.now(timezone.utc),
            ).exists(),
        ).order_by(CarePlan.follow_up_at, CarePlan.id)
    )


@router.delete("/plans/{plan_id}", status_code=status.HTTP_204_NO_CONTENT)
async def cancel_appointment(
    plan_id: UUID,
    revision: int,
    authenticated: Annotated[AuthenticatedSession, Depends(get_authenticated_session)],
    session: Annotated[AsyncSession, Depends(get_session)],
) -> Response:
    user_id = authenticated.user.id
    await lock_user_conversation(session, user_id)
    plan = await session.scalar(select(CarePlan).where(
        CarePlan.id == plan_id, CarePlan.user_id == user_id,
    ).with_for_update())
    if plan is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "找不到这次预约")
    if plan.status == CarePlanStatus.CANCELLED:
        return Response(status_code=status.HTTP_204_NO_CONTENT)
    if plan.revision != revision or await session.scalar(_upcoming_plans(user_id).where(CarePlan.id == plan_id)) is None:
        raise HTTPException(status.HTTP_409_CONFLICT, "预约已变更或结束，请重新打开设置查看")
    now = datetime.now(timezone.utc)
    await cancel_scheduled_plan_tasks(session, plan.id, now)
    plan.status = CarePlanStatus.CANCELLED
    plan.resolved_at = now
    plan.revision += 1
    await session.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


async def _with_budget(
    session: AsyncSession,
    *,
    care_settings: ProactiveCareSettings,
    user_id: UUID,
) -> ProactiveCareSettingsPayload:
    """把设置连同「本周联系了几次 / 上限 / 是否自动暂停」一起给出去。

    用户看不到次数才会觉得被打扰是随机的；看见了才觉得可控。
    """

    payload = ProactiveCareSettingsView.model_validate(care_settings)
    plans = await session.scalars(_upcoming_plans(user_id))
    payload.upcoming_plans = [UpcomingCarePlan.model_validate(plan) for plan in plans]
    profile = await read_latest_assessment(session, user_id)
    if care_settings.weekly_contact_limit is None:
        # 患者没自己定，就把评估算出来的剂量显示给他看，并说明是评估给的。
        payload.weekly_contact_limit = (
            profile.weekly_contact_limit if profile is not None else None
        )
        payload.weekly_contact_limit_source = "assessment"
    else:
        payload.weekly_contact_limit_source = "patient"
    quota = await weekly_quota(
        session,
        user_id=user_id,
        now=datetime.now(timezone.utc),
        profile=profile,
        preferred=care_settings.weekly_contact_limit,
    )
    payload.weekly_contact_count = quota.used
    payload.auto_paused = (
        care_settings.routine_cadence == RoutineCareCadence.DISABLED
        and care_settings.auto_paused_at is not None
    )
    payload.auto_downgraded_at = care_settings.auto_downgraded_at
    return payload



@router.get("/settings", response_model=ProactiveCareSettingsView)
async def get_care_settings(
    authenticated: Annotated[
        AuthenticatedSession,
        Depends(get_authenticated_session),
    ],
    session: Annotated[AsyncSession, Depends(get_session)],
) -> ProactiveCareSettingsPayload:
    care_settings = await session.get(
        ProactiveCareSettings,
        authenticated.user.id,
    )
    if care_settings is None:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="主动关怀设置不存在",
        )
    return await _with_budget(
        session,
        care_settings=care_settings,
        user_id=authenticated.user.id,
    )


@router.put("/settings", response_model=ProactiveCareSettingsView)
async def put_care_settings(
    request: ProactiveCareSettingsView,
    authenticated: Annotated[
        AuthenticatedSession,
        Depends(get_authenticated_session),
    ],
    session: Annotated[AsyncSession, Depends(get_session)],
) -> ProactiveCareSettingsPayload:
    await lock_user_conversation(session, authenticated.user.id)
    care_settings = await session.scalar(
        select(ProactiveCareSettings)
        .where(ProactiveCareSettings.user_id == authenticated.user.id)
        .with_for_update()
    )
    if care_settings is None:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="主动关怀设置不存在",
        )

    previous_cadence = care_settings.routine_cadence
    previous_check_in_hour = care_settings.check_in_hour
    if "psychological_contacts_paused" in request.model_fields_set:
        if request.psychological_contacts_paused and not care_settings.psychological_contacts_paused:
            now = datetime.now(timezone.utc)
            care_settings.last_psychological_pause_at = now
            await session.execute(update(ProactiveCareTask).where(
                ProactiveCareTask.user_id == authenticated.user.id,
                ProactiveCareTask.kind.in_(PSYCHOLOGICAL_CONTACT_KINDS),
                ProactiveCareTask.status == ProactiveCareTaskStatus.SCHEDULED,
            ).values(status=ProactiveCareTaskStatus.CANCELLED, outcome_reason="psychological_pause", finished_at=now))
        care_settings.psychological_contacts_paused = request.psychological_contacts_paused
    care_settings.routine_cadence = request.routine_cadence
    if (
        request.routine_cadence != RoutineCareCadence.DISABLED
        and previous_cadence == RoutineCareCadence.DISABLED
    ):
        # 用户自己把关怀重新打开：之前是我们替他暂停的，这个标记要清掉。
        care_settings.auto_paused_at = None
        care_settings.auto_downgraded_at = None
        care_settings.unanswered_contacts = 0
    if "psychological_signals_enabled" in request.model_fields_set:
        if care_settings.psychological_signals_enabled and not request.psychological_signals_enabled:
            await session.execute(update(ProactiveCareTask).where(
                ProactiveCareTask.user_id == authenticated.user.id,
                ProactiveCareTask.kind.in_((ProactiveCareTaskKind.BEHAVIOR_SIGNAL, ProactiveCareTaskKind.DUAL_RISK_FOLLOW_UP)),
                ProactiveCareTask.status == ProactiveCareTaskStatus.SCHEDULED,
            ).values(status=ProactiveCareTaskStatus.CANCELLED, outcome_reason="signals_disabled",
                     finished_at=datetime.now(timezone.utc)))
        care_settings.psychological_signals_enabled = request.psychological_signals_enabled
    care_settings.plan_follow_up_enabled = request.plan_follow_up_enabled
    care_settings.health_events_enabled = request.health_events_enabled
    care_settings.timezone = request.timezone
    care_settings.quiet_hours_start = request.quiet_hours_start
    care_settings.quiet_hours_end = request.quiet_hours_end
    # null = 交回给评估决定；非空就是患者自己定的次数（schema 已限制 1–7）。
    care_settings.weekly_contact_limit = request.weekly_contact_limit
    # 几点收到问候：患者自己定的整点。改了就要把已经排好的下一次重排。
    care_settings.check_in_hour = request.check_in_hour
    care_settings.health_notification_preview_enabled = (
        request.health_notification_preview_enabled
    )
    await schedule_routine_check_in(
        session,
        user_id=authenticated.user.id,
        after=datetime.now(timezone.utc),
        reset_existing=previous_cadence != request.routine_cadence,
        realign_existing=previous_check_in_hour != request.check_in_hour,
    )
    await session.commit()
    return await _with_budget(
        session,
        care_settings=care_settings,
        user_id=authenticated.user.id,
    )


@router.put(
    "/behavior-calibration",
    response_model=ProactiveCareSettingsView,
)
async def put_behavior_calibration(
    request: BehaviorCalibrationRequest,
    authenticated: Annotated[
        AuthenticatedSession,
        Depends(get_authenticated_session),
    ],
    session: Annotated[AsyncSession, Depends(get_session)],
) -> ProactiveCareSettingsPayload:
    """开始一段只记不发的校准期；`days=0` 立刻结束。

    阈值是我按公开研究定的，没在真人身上验证过。先记一周、一条都不发，看它本来会
    触发几次：如果一周十几次，那不是他的问题，是阈值的问题。校准期内命中的每一条
    都会落进 `behavior_signal_records`，`dispatched=false`。
    """

    await lock_user_conversation(session, authenticated.user.id)
    care_settings = await session.scalar(
        select(ProactiveCareSettings)
        .where(ProactiveCareSettings.user_id == authenticated.user.id)
        .with_for_update()
    )
    if care_settings is None:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="主动关怀设置不存在",
        )
    now = datetime.now(timezone.utc)
    care_settings.behavior_calibration_until = (
        None if request.days == 0 else now + timedelta(days=request.days)
    )
    await session.commit()
    return await _with_budget(
        session,
        care_settings=care_settings,
        user_id=authenticated.user.id,
    )


@router.put(
    "/installations/{installation_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
async def put_installation(
    installation_id: UUID,
    request: PushInstallationRequest,
    authenticated: Annotated[
        AuthenticatedSession,
        Depends(get_authenticated_session),
    ],
    session: Annotated[AsyncSession, Depends(get_session)],
) -> Response:
    """把当前 App 安装幂等绑定到当前仍有效的登录会话。"""

    now = datetime.now(timezone.utc)
    current_login_session = await session.scalar(
        select(LoginSession)
        .where(
            LoginSession.id == authenticated.login_session.id,
            LoginSession.user_id == authenticated.user.id,
        )
        .with_for_update()
    )
    if (
        current_login_session is None
        or current_login_session.revoked_at is not None
        or current_login_session.expires_at <= now
    ):
        await session.rollback()
        raise unauthorized()

    installation = await session.scalar(
        select(PushInstallation)
        .where(PushInstallation.id == installation_id)
        .with_for_update()
    )
    active = (
        request.permission == PushPermissionState.GRANTED
        and request.expo_push_token is not None
    )

    if installation is None:
        installation = PushInstallation(
            id=installation_id,
            login_session_id=current_login_session.id,
            expo_push_token=request.expo_push_token,
            permission=request.permission,
            platform=request.platform,
            app_version=request.app_version,
            last_seen_at=now,
            disabled_at=None if active else now,
            disabled_reason=None if active else "notifications_unavailable",
        )
        session.add(installation)
    else:
        old_login_session = await session.get(
            LoginSession,
            installation.login_session_id,
        )
        if old_login_session is None:
            raise RuntimeError("推送安装绑定的登录会话不存在")

        cross_account_rebind = old_login_session.user_id != authenticated.user.id
        was_active = installation.disabled_at is None
        should_increment_revision = (
            installation.expo_push_token != request.expo_push_token
            or cross_account_rebind
            or was_active != active
        )
        if should_increment_revision:
            await session.execute(
                update(PushDelivery)
                .where(
                    PushDelivery.installation_id == installation.id,
                    PushDelivery.installation_revision
                    == installation.registration_revision,
                    PushDelivery.status.in_(
                        [
                            PushDeliveryStatus.PENDING,
                            PushDeliveryStatus.SENDING,
                            PushDeliveryStatus.TICKET_ACCEPTED,
                            PushDeliveryStatus.RETRY_WAIT,
                        ]
                    ),
                )
                .values(
                    status=PushDeliveryStatus.FAILED,
                    provider_error_code=(
                        "installation_rebound"
                        if cross_account_rebind
                        else "installation_changed"
                    ),
                    next_attempt_at=None,
                    lease_token=None,
                    lease_expires_at=None,
                )
            )
            installation.registration_revision += 1

        installation.login_session_id = current_login_session.id
        installation.expo_push_token = request.expo_push_token
        installation.permission = request.permission
        installation.platform = request.platform
        installation.app_version = request.app_version
        installation.last_seen_at = now
        installation.disabled_at = None if active else now
        installation.disabled_reason = (
            None if active else "notifications_unavailable"
        )

    try:
        await session.commit()
    except IntegrityError as error:
        await session.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Expo Push Token 已绑定到其他安装",
        ) from error

    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(
    "/deliveries/{delivery_id}/opened",
    status_code=status.HTTP_204_NO_CONTENT,
)
async def mark_delivery_opened(
    delivery_id: UUID,
    authenticated: Annotated[
        AuthenticatedSession,
        Depends(get_authenticated_session),
    ],
    session: Annotated[AsyncSession, Depends(get_session)],
) -> Response:
    """幂等记录当前安装打开了属于当前用户的推送消息。"""

    delivery = await session.scalar(
        select(PushDelivery)
        .join(
            PushInstallation,
            PushInstallation.id == PushDelivery.installation_id,
        )
        .join(Message, Message.id == PushDelivery.message_id)
        .where(
            PushDelivery.id == delivery_id,
            PushInstallation.login_session_id == authenticated.login_session.id,
            Message.user_id == authenticated.user.id,
        )
        .with_for_update(of=PushDelivery)
    )
    if delivery is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="找不到推送发送记录",
        )

    if delivery.opened_at is None:
        delivery.opened_at = datetime.now(timezone.utc)
        await session.commit()

    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.delete(
    "/installations/{installation_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
async def delete_installation(
    installation_id: UUID,
    authenticated: Annotated[
        AuthenticatedSession,
        Depends(get_authenticated_session),
    ],
    session: Annotated[AsyncSession, Depends(get_session)],
) -> Response:
    """幂等停用当前登录会话绑定的 App 安装。"""

    now = datetime.now(timezone.utc)
    current_login_session = await session.scalar(
        select(LoginSession)
        .where(
            LoginSession.id == authenticated.login_session.id,
            LoginSession.user_id == authenticated.user.id,
        )
        .with_for_update()
    )
    if (
        current_login_session is None
        or current_login_session.revoked_at is not None
        or current_login_session.expires_at <= now
    ):
        await session.rollback()
        raise unauthorized()

    installation = await session.scalar(
        select(PushInstallation)
        .where(
            PushInstallation.id == installation_id,
            PushInstallation.login_session_id == current_login_session.id,
        )
        .with_for_update()
    )
    if installation is not None and installation.disabled_at is None:
        await session.execute(
            update(PushDelivery)
            .where(
                PushDelivery.installation_id == installation.id,
                PushDelivery.installation_revision
                == installation.registration_revision,
                PushDelivery.status.in_(
                    [
                        PushDeliveryStatus.PENDING,
                        PushDeliveryStatus.SENDING,
                        PushDeliveryStatus.TICKET_ACCEPTED,
                        PushDeliveryStatus.RETRY_WAIT,
                    ]
                ),
            )
            .values(
                status=PushDeliveryStatus.FAILED,
                provider_error_code="installation_changed",
                next_attempt_at=None,
                lease_token=None,
                lease_expires_at=None,
            )
        )
        installation.registration_revision += 1
        installation.disabled_at = now
        installation.disabled_reason = "client_disabled"

    await session.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
