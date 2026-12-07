package com.antang.api.business.access;

import com.antang.api.business.BusinessError;
import com.antang.api.business.access.GrantRepository.Actor;
import com.antang.api.business.access.GrantRepository.GrantView;
import com.antang.api.business.account.AccountRepository.UserView;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@ConditionalOnProperty(name = "antang.business.enabled", havingValue = "true")
public class GrantService {
    private final GrantRepository grants;

    public GrantService(GrantRepository grants) {
        this.grants = grants;
    }

    public UserView resolve(UUID actor, String normalizedName) {
        requireActor(grants.actor(actor), "patient");
        UserView clinician = grants.clinician(normalizedName);
        if (clinician == null) {
            throw new BusinessError(HttpStatus.NOT_FOUND, "未找到可授权的医护账号，请核对完整用户名");
        }
        return clinician;
    }

    public GrantList list(UUID actor) {
        requireActor(grants.actor(actor), "patient");
        return new GrantList(grants.list(actor));
    }

    @Transactional
    public GrantView grant(UUID actor, UUID clinicianId) {
        List<Actor> accounts = grants.lockActors(actor, clinicianId);
        requireActor(find(accounts, actor), "patient");
        if (!hasRole(find(accounts, clinicianId), "clinician")) {
            throw new BusinessError(HttpStatus.NOT_FOUND, "该医护账号当前不可授权");
        }
        UUID id = UUID.randomUUID();
        OffsetDateTime grantedAt = grants.insert(id, actor, clinicianId);
        if (grantedAt == null) {
            throw new BusinessError(HttpStatus.CONFLICT, "已向该医护授权，请刷新列表");
        }
        grants.audit(actor, actor, clinicianId, id, "grant");
        return new GrantView(id, grants.userView(clinicianId), grantedAt, null, true);
    }

    @Transactional
    public void revoke(UUID actor, UUID grantId) {
        requireActor(grants.actor(actor), "patient");
        var grant = grants.lockGrant(grantId, actor);
        if (grant == null) {
            throw new BusinessError(HttpStatus.NOT_FOUND, "授权记录不存在");
        }
        if (grant.revokedAt() == null) {
            grants.revoke(grantId, OffsetDateTime.now(ZoneOffset.UTC));
            grants.audit(actor, actor, grant.clinicianId(), grantId, "revoke");
        }
    }

    @Transactional
    public Patients patients(UUID actor, UUID after, int limit) {
        requireActor(grants.actor(actor), "clinician");
        List<UserView> rows = grants.patients(actor, after, limit + 1);
        grants.audit(actor, null, null, null, "patients:list");
        return rows.size() > limit ? new Patients(rows.subList(0, limit), rows.get(limit - 1).id())
                : new Patients(rows, null);
    }

    private static Actor find(List<Actor> accounts, UUID id) {
        return accounts.stream().filter(account -> id.equals(account.id())).findFirst().orElse(null);
    }

    private static boolean hasRole(Actor actor, String role) {
        return actor != null && actor.active() && role.equals(actor.role());
    }

    private static void requireActor(Actor actor, String role) {
        if (!hasRole(actor, role)) {
            throw new BusinessError(HttpStatus.FORBIDDEN, "当前账号没有此操作权限");
        }
    }

    public record GrantList(List<GrantView> grants) {}
    public record Patients(List<UserView> patients, UUID nextAfter) {}
}
