package com.antang.api.business;

import com.antang.api.business.account.AccountRepository.UserView;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

@Repository
@ConditionalOnProperty(name = "antang.business.enabled", havingValue = "true")
public class ClinicalReadRepository {
    private static final String FILTER = """
            FROM users u WHERE u.role = 'patient' AND u.is_active
              AND ( :scope = 'all'
                 OR (:scope = 'granted' AND EXISTS (
                    SELECT 1 FROM patient_access_grants g WHERE g.patient_id = u.id
                      AND g.clinician_id = :actor AND g.revoked_at IS NULL))
                 OR (:scope = 'examples' AND EXISTS (
                    SELECT 1 FROM study_subjects s WHERE s.user_id = u.id
                      AND s.dataset IN ('UCI Diabetes', 'OhioT1DM'))))
              AND (:search = '' OR u.full_name ILIKE :search ESCAPE chr(92)
                   OR u.username ILIKE :search ESCAPE chr(92)
                   OR CAST(u.id AS varchar) ILIKE :search ESCAPE chr(92))
              AND ( :dataset = '' OR (:dataset = 'uci' AND starts_with(u.username_normalized, 'uci_diabetes_'))
                 OR (:dataset IN ('ohio', 'cgm_pdf') AND EXISTS (
                    SELECT 1 FROM study_subjects s WHERE s.user_id = u.id
                    AND s.dataset = CASE :dataset WHEN 'ohio' THEN 'OhioT1DM' ELSE 'CGM PDF' END)))
            """;
    private final JdbcClient db;

    public ClinicalReadRepository(JdbcClient db) {
        this.db = db;
    }

    @Transactional(readOnly = true)
    public Events context(UUID patient, UUID reading) {
        OffsetDateTime sample = db.sql("""
                SELECT measured_at FROM glucose_readings
                WHERE id = ? AND user_id = ? AND revoked_at IS NULL
                """).params(reading, patient).query(OffsetDateTime.class).optional().orElse(null);
        if (sample == null) {
            throw new BusinessError(HttpStatus.NOT_FOUND, "所选血糖记录当前不可访问");
        }
        List<StudyEvent> events = db.sql("""
                SELECT e.kind, e.measured_at, e.ended_at, e.value, e.unit, e.detail, e.source_ref
                FROM study_events e JOIN study_subjects s ON s.user_id = e.user_id
                WHERE e.user_id = :patient AND s.dataset IN ('OhioT1DM', '模拟演示')
                  AND ((e.kind = 'basal' AND e.measured_at <= :sample AND e.ended_at > :sample)
                       OR (e.kind IN ('bolus', 'temp_basal', 'meal') AND e.measured_at <= :finish
                           AND (e.measured_at >= :begin OR e.ended_at > :begin)))
                ORDER BY e.measured_at, e.id
                """).param("patient", patient).param("sample", sample)
                .param("begin", sample.minusHours(2)).param("finish", sample.plusHours(2))
                .query(StudyEvent.class).list();
        return new Events(events);
    }

    @Transactional(readOnly = true)
    public Page page(UUID actor, String scope, String search, String dataset, UUID after, int limit) {
        long total = query("SELECT COUNT(*) " + FILTER, actor, scope, search, dataset)
                .query(Long.class).single();
        List<UserView> rows = query("SELECT u.id, u.username, u.role, u.full_name " + FILTER + """
                 AND (CAST(:after AS uuid) IS NULL OR u.id > CAST(:after AS uuid))
                 ORDER BY u.id LIMIT :limit
                """, actor, scope, search, dataset)
                .param("after", after).param("limit", limit + 1)
                .query((row, index) -> new UserView(row.getObject("id", UUID.class),
                        row.getString("username"), row.getString("role"), row.getString("full_name"), null))
                .list();
        return rows.size() > limit ? new Page(rows.subList(0, limit), rows.get(limit - 1).id(), total)
                : new Page(rows, null, total);
    }

    private JdbcClient.StatementSpec query(String sql, UUID actor, String scope, String search, String dataset) {
        return db.sql(sql).param("actor", actor).param("scope", scope).param("search", search)
                .param("dataset", dataset);
    }

    public record Page(List<UserView> patients, UUID nextAfter, long total) {}
    public record StudyEvent(String kind, OffsetDateTime measuredAt, OffsetDateTime endedAt,
                             double value, String unit, String detail, String sourceRef) {}
    public record Events(List<StudyEvent> events) {}
}
