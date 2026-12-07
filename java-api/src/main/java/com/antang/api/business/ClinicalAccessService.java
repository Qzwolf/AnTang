package com.antang.api.business;

import com.antang.api.business.access.GrantRepository;
import com.antang.api.business.account.AccountPasswords;
import com.antang.api.business.account.AccountTokens;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.UUID;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@ConditionalOnProperty(name = "antang.business.enabled", havingValue = "true")
public class ClinicalAccessService {
    private final JdbcClient db;
    private final GrantRepository audits;
    private final AccountPasswords passwords;
    private final AccountTokens tokens;

    public ClinicalAccessService(JdbcClient db, GrantRepository audits, AccountPasswords passwords,
                                 AccountTokens tokens) {
        this.db = db;
        this.audits = audits;
        this.passwords = passwords;
        this.tokens = tokens;
    }

    public Status status(UUID actor, UUID session, String unlock) {
        var user = audits.actor(actor);
        if (user == null || !user.active() || !("clinician".equals(user.role()) || "researcher".equals(user.role()))) {
            throw new BusinessError(HttpStatus.FORBIDDEN, "请使用已审核的医护账号登录");
        }
        boolean configured = password() != null;
        if (!configured || !"clinician".equals(user.role()) || unlock == null || unlock.isEmpty()) {
            return new Status(configured, false, null);
        }
        var valid = db.sql("""
                SELECT a.expires_at FROM clinical_access_sessions a
                JOIN clinical_access_settings s ON s.id = 1 AND a.password_revision = s.revision
                WHERE a.user_id = ? AND a.login_session_id = ? AND a.token_hash = ?
                  AND (a.expires_at IS NULL OR a.expires_at > CURRENT_TIMESTAMP)
                """).params(actor, session, tokens.refreshHash(unlock))
                .query((row, index) -> new Status(true, true, row.getObject("expires_at", OffsetDateTime.class)))
                .optional();
        return valid.orElseGet(() -> new Status(true, false, null));
    }

    @Transactional(noRollbackFor = BusinessError.class)
    public Unlock unlock(UUID actor, UUID session, String suppliedPassword) {
        var user = db.sql("SELECT id, role, is_active AS active FROM users WHERE id = ? FOR UPDATE")
                .param(actor).query(GrantRepository.Actor.class).optional().orElse(null);
        if (user == null || !user.active() || !"clinician".equals(user.role())) {
            throw new BusinessError(HttpStatus.FORBIDDEN, "当前账号没有医护权限");
        }
        OffsetDateTime now = OffsetDateTime.now(ZoneOffset.UTC);
        long failures = db.sql("""
                SELECT COUNT(*) FROM patient_access_audits
                WHERE actor_user_id = ? AND action = 'clinical:unlock:denied' AND created_at >= ?
                """).params(actor, now.minusMinutes(15)).query(Long.class).single();
        if (failures >= 5) {
            throw new BusinessError(HttpStatus.TOO_MANY_REQUESTS, "验证失败次数较多，请 15 分钟后再试");
        }
        var password = password();
        if (password == null) {
            throw new BusinessError(HttpStatus.CONFLICT, "统一密码尚未设置，请联系研发管理人员");
        }
        if (!passwords.matches(suppliedPassword, password.passwordHash())) {
            audits.audit(actor, null, null, null, "clinical:unlock:denied");
            throw new BusinessError(HttpStatus.FORBIDDEN, "统一密码不正确");
        }
        boolean activeSession = db.sql("""
                SELECT EXISTS (SELECT 1 FROM login_sessions WHERE id = ? AND user_id = ?
                 AND revoked_at IS NULL AND expires_at > CURRENT_TIMESTAMP)
                """).params(session, actor).query(Boolean.class).single();
        if (!activeSession) {
            throw BusinessError.unauthorized();
        }
        db.sql("DELETE FROM clinical_access_sessions WHERE expires_at <= ?").param(now).update();
        removeSession(actor, session);
        String token = tokens.newOpaqueToken(32);
        db.sql("""
                INSERT INTO clinical_access_sessions (user_id, login_session_id, token_hash, password_revision)
                VALUES (?, ?, ?, ?)
                """).params(actor, session, tokens.refreshHash(token), password.revision()).update();
        audits.audit(actor, null, null, null, "clinical:unlock:allowed");
        return new Unlock(token, null);
    }

    @Transactional
    public void lock(UUID actor, UUID session) {
        var user = audits.actor(actor);
        if (user == null || !user.active() || !"clinician".equals(user.role())) {
            throw new BusinessError(HttpStatus.FORBIDDEN, "当前账号没有此操作权限");
        }
        removeSession(actor, session);
        audits.audit(actor, null, null, null, "clinical:lock");
    }

    @Transactional
    public void rotate(UUID actor, String accountPassword, String newPassword) {
        String hash = db.sql("""
                SELECT password_hash FROM users WHERE id = ? AND is_active AND role = 'researcher'
                """).param(actor).query(String.class).optional().orElse(null);
        if (hash == null) {
            throw new BusinessError(HttpStatus.FORBIDDEN, "当前账号没有此操作权限");
        }
        if (!passwords.matches(accountPassword, hash)) {
            throw new BusinessError(HttpStatus.FORBIDDEN, "个人账号密码不正确，统一密码未修改");
        }
        db.sql("""
                INSERT INTO clinical_access_settings (id, password_hash, revision, updated_by, updated_at)
                VALUES (1, ?, 1, ?, CURRENT_TIMESTAMP)
                ON CONFLICT (id) DO UPDATE SET password_hash = excluded.password_hash,
                    revision = clinical_access_settings.revision + 1,
                    updated_by = excluded.updated_by, updated_at = excluded.updated_at
                """).params(passwords.encode(newPassword), actor).update();
        db.sql("DELETE FROM clinical_access_sessions").update();
        audits.audit(actor, null, null, null, "clinical:password:rotate");
    }

    private Password password() {
        return db.sql("SELECT password_hash, revision FROM clinical_access_settings WHERE id = 1")
                .query(Password.class).optional().orElse(null);
    }

    private void removeSession(UUID actor, UUID session) {
        db.sql("DELETE FROM clinical_access_sessions WHERE user_id = ? AND login_session_id = ?")
                .params(actor, session).update();
    }

    public record Status(boolean configured, boolean unlocked, OffsetDateTime expiresAt) {}
    public record Unlock(String token, OffsetDateTime expiresAt) {}
    private record Password(String passwordHash, int revision) {}
}
