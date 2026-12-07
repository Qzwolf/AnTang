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
public class AdministrationRepository {
    private static final String APPLICATION_ROWS = """
            SELECT a.id AS application_id, a.full_name AS application_name, a.organization,
                   a.status, a.created_at, a.reviewed_at, a.rejection_reason,
                   u.id, u.username, u.role, u.full_name
            FROM clinician_applications a JOIN users u ON u.id = a.user_id
            """;
    private final JdbcClient db;

    public AdministrationRepository(JdbcClient db) {
        this.db = db;
    }

    public Application latest(UUID actor) {
        return db.sql(APPLICATION_ROWS + " WHERE a.user_id = ? ORDER BY a.created_at DESC, a.id DESC LIMIT 1")
                .param(actor).query((row, index) -> application(row)).optional().orElse(null);
    }

    public Application application(UUID id) {
        return db.sql(APPLICATION_ROWS + " WHERE a.id = ?").param(id)
                .query((row, index) -> application(row)).optional().orElse(null);
    }

    public UUID submit(UUID actor, String fullName, String organization) {
        return db.sql("""
                INSERT INTO clinician_applications (id, user_id, full_name, organization)
                VALUES (uuidv7(), ?, ?, ?)
                ON CONFLICT (user_id) WHERE status = 'pending' DO NOTHING RETURNING id
                """).params(actor, fullName, organization).query(UUID.class).optional().orElse(null);
    }

    public void updateName(UUID id, String fullName) {
        db.sql("UPDATE users SET full_name = ? WHERE id = ?").params(fullName, id).update();
    }

    public Overview overview() {
        return db.sql("""
                SELECT count(id) AS total_users,
                       count(id) FILTER (WHERE role = 'patient') AS patients,
                       count(id) FILTER (WHERE role = 'clinician') AS clinicians,
                       count(id) FILTER (WHERE role = 'researcher') AS collaborators,
                       (SELECT count(*) FROM clinician_applications a JOIN users u ON u.id = a.user_id
                        WHERE a.status = 'pending' AND u.role = 'patient' AND u.is_active) AS pending_applications
                FROM users
                """).query(Overview.class).single();
    }

    public List<Application> applications(String status, UUID after, int limit) {
        return db.sql(APPLICATION_ROWS + """
                WHERE a.status = :status AND (:status <> 'pending' OR (u.is_active AND u.role = 'patient'))
                  AND (CAST(:after AS uuid) IS NULL OR a.id > CAST(:after AS uuid))
                ORDER BY a.id LIMIT :limit
                """).param("status", status).param("after", after).param("limit", limit)
                .query((row, index) -> application(row)).list();
    }

    public List<UserView> clinicians(UUID after, int limit) {
        return db.sql("""
                SELECT id, username, role, full_name FROM users WHERE role = 'clinician'
                  AND (CAST(:after AS uuid) IS NULL OR id > CAST(:after AS uuid))
                ORDER BY id LIMIT :limit
                """).param("after", after).param("limit", limit).query((row, index) -> view(row)).list();
    }

    public Person lockPerson(UUID id) {
        return db.sql("SELECT id, role, is_active AS active FROM users WHERE id = ? FOR UPDATE")
                .param(id).query(Person.class).optional().orElse(null);
    }

    public Person lockByName(String normalized) {
        return db.sql("SELECT id, role, is_active AS active FROM users WHERE username_normalized = ? FOR UPDATE")
                .param(normalized).query(Person.class).optional().orElse(null);
    }

    public String lockApplication(UUID id) {
        return db.sql("SELECT status FROM clinician_applications WHERE id = ? FOR UPDATE")
                .param(id).query(String.class).optional().orElse(null);
    }

    public void review(UUID id, UUID actor, String status, String reason, OffsetDateTime now) {
        db.sql("""
                UPDATE clinician_applications SET status = ?, reviewed_by = ?, reviewed_at = ?, rejection_reason = ?
                WHERE id = ?
                """).params(status, actor, now, reason, id).update();
    }

    public void approvePending(UUID target, UUID actor, OffsetDateTime now) {
        db.sql("""
                UPDATE clinician_applications SET status = 'approved', reviewed_by = ?, reviewed_at = ?
                WHERE user_id = ? AND status = 'pending'
                """).params(actor, now, target).update();
    }

    public void promote(UUID target, UUID actor, OffsetDateTime now) {
        String maintainer = "researcher:" + actor;
        db.sql("""
                WITH revoked AS (
                    UPDATE patient_access_grants SET revoked_at = :now
                    WHERE (patient_id = :target OR clinician_id = :target) AND revoked_at IS NULL
                    RETURNING id, patient_id
                )
                INSERT INTO patient_access_audits
                    (id, actor_user_id, maintainer, patient_id, target_user_id, grant_id, action)
                SELECT gen_random_uuid(), :actor, :maintainer, patient_id, :target, id, 'role_change:revoke'
                FROM revoked
                """).param("target", target).param("actor", actor).param("maintainer", maintainer)
                .param("now", now).update();
        db.sql("UPDATE users SET role = 'clinician' WHERE id = ?").param(target).update();
        db.sql("""
                INSERT INTO patient_access_audits (id, actor_user_id, maintainer, target_user_id, action)
                VALUES (?, ?, ?, ?, 'role:patient:clinician')
                """).params(UUID.randomUUID(), actor, maintainer, target).update();
    }

    private static Application application(ResultSet row) throws SQLException {
        return new Application(row.getObject("application_id", UUID.class), view(row),
                row.getString("application_name"), row.getString("organization"), row.getString("status"),
                row.getObject("created_at", OffsetDateTime.class), row.getObject("reviewed_at", OffsetDateTime.class),
                row.getString("rejection_reason"));
    }

    private static UserView view(ResultSet row) throws SQLException {
        return new UserView(row.getObject("id", UUID.class), row.getString("username"), row.getString("role"),
                row.getString("full_name"), null);
    }

    public record Application(UUID id, UserView applicant, String fullName, String organization, String status,
                              OffsetDateTime createdAt, OffsetDateTime reviewedAt, String rejectionReason) {}
    public record Overview(long totalUsers, long patients, long clinicians, long collaborators,
                           long pendingApplications) {}
    public record Person(UUID id, String role, boolean active) {}
}
