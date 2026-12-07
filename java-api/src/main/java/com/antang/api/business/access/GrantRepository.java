package com.antang.api.business.access;

import com.antang.api.business.account.AccountRepository.UserView;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
@ConditionalOnProperty(name = "antang.business.enabled", havingValue = "true")
public class GrantRepository {
    private final JdbcClient db;

    public GrantRepository(JdbcClient db) {
        this.db = db;
    }

    public UserView clinician(String normalizedName) {
        return db.sql("""
                SELECT id, username, role, full_name FROM users
                WHERE username_normalized = ? AND role = 'clinician' AND is_active
                """).param(normalizedName).query((row, index) -> user(row)).optional().orElse(null);
    }

    public Actor actor(UUID id) {
        return db.sql("SELECT id, role, is_active AS active FROM users WHERE id = ?")
                .param(id).query(Actor.class).optional().orElse(null);
    }

    public List<Actor> lockActors(UUID patient, UUID clinician) {
        return db.sql("""
                SELECT id, role, is_active AS active FROM users WHERE id IN (?, ?)
                ORDER BY id FOR UPDATE
                """).params(patient, clinician).query(Actor.class).list();
    }

    public List<GrantView> list(UUID patient) {
        return db.sql("""
                SELECT g.id AS grant_id, g.granted_at, g.revoked_at, u.id, u.username, u.role,
                       u.full_name, u.is_active AND u.role = 'clinician' AND g.revoked_at IS NULL AS available
                FROM patient_access_grants g JOIN users u ON u.id = g.clinician_id
                WHERE g.patient_id = ? ORDER BY g.granted_at DESC, g.id DESC
                """).param(patient).query((row, index) -> new GrantView(
                row.getObject("grant_id", UUID.class), user(row),
                row.getObject("granted_at", OffsetDateTime.class),
                row.getObject("revoked_at", OffsetDateTime.class), row.getBoolean("available"))).list();
    }

    public OffsetDateTime insert(UUID id, UUID patient, UUID clinician) {
        return db.sql("""
                INSERT INTO patient_access_grants (id, patient_id, clinician_id) VALUES (?, ?, ?)
                ON CONFLICT (patient_id, clinician_id) WHERE revoked_at IS NULL DO NOTHING
                RETURNING granted_at
                """).params(id, patient, clinician)
                .query((row, index) -> row.getObject("granted_at", OffsetDateTime.class))
                .optional().orElse(null);
    }

    public UserView userView(UUID id) {
        return db.sql("SELECT id, username, role, full_name FROM users WHERE id = ?")
                .param(id).query((row, index) -> user(row)).single();
    }

    public GrantState lockGrant(UUID id, UUID patient) {
        return db.sql("""
                SELECT clinician_id, revoked_at FROM patient_access_grants WHERE id = ? AND patient_id = ?
                FOR UPDATE
                """).params(id, patient).query(GrantState.class).optional().orElse(null);
    }

    public void revoke(UUID id, OffsetDateTime now) {
        db.sql("UPDATE patient_access_grants SET revoked_at = ? WHERE id = ?").params(now, id).update();
    }

    public List<UserView> patients(UUID clinician, UUID after, int limit) {
        return db.sql("""
                SELECT u.id, u.username, u.role, u.full_name
                FROM users u JOIN patient_access_grants g ON g.patient_id = u.id
                WHERE g.clinician_id = :clinician AND g.revoked_at IS NULL
                  AND u.role = 'patient' AND u.is_active
                  AND (CAST(:after AS uuid) IS NULL OR u.id > CAST(:after AS uuid))
                ORDER BY u.id LIMIT :limit
                """).param("clinician", clinician).param("after", after).param("limit", limit)
                .query((row, index) -> user(row)).list();
    }

    public void audit(UUID actor, UUID patient, UUID target, UUID grant, String action) {
        db.sql("""
                INSERT INTO patient_access_audits (id, actor_user_id, patient_id, target_user_id, grant_id, action)
                VALUES (?, ?, ?, ?, ?, ?)
                """).params(UUID.randomUUID(), actor, patient, target, grant, action).update();
    }

    private static UserView user(ResultSet row) throws SQLException {
        return new UserView(row.getObject("id", UUID.class), row.getString("username"),
                row.getString("role"), row.getString("full_name"), null);
    }

    public record Actor(UUID id, String role, boolean active) {}
    public record GrantState(UUID clinicianId, OffsetDateTime revokedAt) {}
    public record GrantView(UUID id, UserView clinician, OffsetDateTime grantedAt,
                            OffsetDateTime revokedAt, boolean available) {}
}
