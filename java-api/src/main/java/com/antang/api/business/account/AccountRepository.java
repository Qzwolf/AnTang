package com.antang.api.business.account;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
@ConditionalOnProperty(name = "antang.business.enabled", havingValue = "true")
public class AccountRepository {
    private final JdbcClient db;

    public AccountRepository(JdbcClient db) {
        this.db = db;
    }

    public Account findByName(String normalized) {
        return db.sql("""
                SELECT id, password_hash, is_active AS active FROM users WHERE username_normalized = ?
                """).param(normalized).query(Account.class).optional().orElse(null);
    }

    public UserView userView(UUID id) {
        return db.sql("""
                SELECT u.id, u.username, u.role, u.full_name,
                       (SELECT status FROM clinician_applications WHERE user_id = u.id
                        ORDER BY created_at DESC, id DESC LIMIT 1) AS application_status
                FROM users u WHERE u.id = ? AND u.is_active
                """).param(id).query(UserView.class).optional().orElse(null);
    }

    public void insertUser(UUID id, String username, String normalized, String fullName, String passwordHash) {
        insertUser(id, username, normalized, fullName, passwordHash, "patient");
    }

    public void insertUser(UUID id, String username, String normalized, String fullName, String passwordHash,
                           String role) {
        db.sql("""
                INSERT INTO users (id, username, username_normalized, full_name, password_hash, role)
                VALUES (?, ?, ?, ?, ?, ?)
                """).params(id, username, normalized, fullName, passwordHash, role).update();
        db.sql("INSERT INTO personal_profiles (user_id) VALUES (?)").param(id).update();
        db.sql("INSERT INTO proactive_care_settings (user_id) VALUES (?)").param(id).update();
    }

    public void submitClinicianApplication(UUID id, String fullName, String organization) {
        db.sql("""
                INSERT INTO clinician_applications (id, user_id, full_name, organization)
                VALUES (uuidv7(), ?, ?, ?)
                """).params(id, fullName, organization).update();
        auditAccount(id, "clinician_application:submit");
    }

    public void rename(UUID id, String name) {
        db.sql("UPDATE users SET full_name = ? WHERE id = ?").params(name, id).update();
        auditAccount(id, "account:name:update");
    }

    private void auditAccount(UUID actor, String action) {
        db.sql("""
                INSERT INTO patient_access_audits (id, actor_user_id, target_user_id, action)
                VALUES (?, ?, ?, ?)
                """).params(UUID.randomUUID(), actor, actor, action).update();
    }

    public void insertSession(UUID id, UUID userId, String hash, OffsetDateTime expires) {
        db.sql("""
                INSERT INTO login_sessions (id, user_id, refresh_token_hash, expires_at) VALUES (?, ?, ?, ?)
                """).params(id, userId, hash, expires).update();
    }

    public Session lockSessionByHash(String hash) {
        return db.sql("""
                SELECT id, user_id, expires_at, revoked_at, replaced_by_session_id
                FROM login_sessions WHERE refresh_token_hash = ? FOR UPDATE
                """).param(hash).query(Session.class).optional().orElse(null);
    }

    public Session lockSession(UUID id) {
        return db.sql("""
                SELECT id, user_id, expires_at, revoked_at, replaced_by_session_id
                FROM login_sessions WHERE id = ? FOR UPDATE
                """).param(id).query(Session.class).single();
    }

    public void rotate(UUID oldId, UUID newId, OffsetDateTime now) {
        db.sql("UPDATE push_installations SET login_session_id = ? WHERE login_session_id = ?")
                .params(newId, oldId).update();
        db.sql("UPDATE login_sessions SET revoked_at = ?, replaced_by_session_id = ? WHERE id = ?")
                .params(now, newId, oldId).update();
    }

    public void revoke(UUID id, OffsetDateTime now) {
        db.sql("UPDATE login_sessions SET revoked_at = ? WHERE id = ?").params(now, id).update();
    }

    public void disablePush(List<UUID> sessionIds, OffsetDateTime now) {
        List<PushBinding> bindings = db.sql("""
                SELECT id, registration_revision FROM push_installations
                WHERE login_session_id IN (:sessionIds) AND disabled_at IS NULL FOR UPDATE
                """).param("sessionIds", sessionIds).query(PushBinding.class).list();
        for (PushBinding binding : bindings) {
            db.sql("""
                    UPDATE push_deliveries SET status = 'failed', provider_error_code = 'installation_changed',
                        next_attempt_at = NULL, lease_token = NULL, lease_expires_at = NULL
                    WHERE installation_id = ? AND installation_revision = ?
                      AND status IN ('pending', 'sending', 'ticket_accepted', 'retry_wait')
                    """).params(binding.id(), binding.registrationRevision()).update();
            db.sql("""
                    UPDATE push_installations SET registration_revision = registration_revision + 1,
                        disabled_at = ?, disabled_reason = 'logout' WHERE id = ?
                    """).params(now, binding.id()).update();
        }
    }

    public void enqueue(String kind, OffsetDateTime now) {
        db.sql("""
                INSERT INTO login_event_outbox (id, kind, occurred_at, available_at) VALUES (?, ?, ?, ?)
                """).params(UUID.randomUUID(), kind, now, now).update();
    }

    public record Account(UUID id, String passwordHash, boolean active) {}
    public record Session(UUID id, UUID userId, OffsetDateTime expiresAt, OffsetDateTime revokedAt,
                          UUID replacedBySessionId) {}
    public record UserView(UUID id, String username, String role, String fullName, String applicationStatus) {}
    public record PushBinding(UUID id, int registrationRevision) {}
}
