package com.antang.api.glucose;

import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class GlucoseService {
    private final GlucoseMapper glucoseMapper;

    public GlucoseService(GlucoseMapper glucoseMapper) {
        this.glucoseMapper = glucoseMapper;
    }

    @Transactional
    public GlucoseReading create(UUID patientId, GlucoseCreateRequest request) {
        String id = request.readingId().toString();
        glucoseMapper.insertManual(id, patientId.toString(), request);
        GlucoseReading reading = glucoseMapper.selectOne(patientReadings(patientId)
                .apply("id = CAST({0} AS uuid)", id));
        if (reading == null) {
            throw new IllegalStateException("Could not load the created glucose reading");
        }
        return reading;
    }

    @Transactional
    public boolean revoke(UUID patientId, UUID readingId, OffsetDateTime revokedAt) {
        String id = readingId.toString();
        String user = patientId.toString();
        return glucoseMapper.revoke(id, user, revokedAt) == 1
                || glucoseMapper.wasRevokedAt(id, user, revokedAt);
    }

    public List<GlucoseReading> list(UUID patientId, int days) {
        return glucoseMapper.selectList(patientWindow(patientId, days)
                .orderByDesc("measured_at")
                .last("LIMIT 200"));
    }

    public GlucoseSummary summary(UUID patientId, int days) {
        GlucoseMapper.GlucoseAggregate result = glucoseMapper.aggregate(patientWindow(patientId, days));
        return new GlucoseSummary(days, result.count(), roundAverage(result.average()), result.minimum(),
                result.maximum(), result.belowSeventy());
    }

    public ClinicalPage clinicalPage(UUID patientId, OffsetDateTime begin,
                                     OffsetDateTime beforeTime, UUID beforeId) {
        int pageSize = 200;
        List<GlucoseReading> rows = glucoseMapper.selectList(patientReadings(patientId)
                .isNull("revoked_at")
                .ge("measured_at", begin)
                .apply("(measured_at, id) < ({0}, CAST({1} AS uuid))", beforeTime, beforeId.toString())
                .orderByDesc("measured_at", "id")
                .last("LIMIT 201"));
        return rows.size() > pageSize
                ? new ClinicalPage(rows.subList(0, pageSize), true)
                : new ClinicalPage(rows, false);
    }

    public record ClinicalPage(List<GlucoseReading> points, boolean hasMore) {}

    @Transactional(readOnly = true)
    public ClinicalWindow clinicalWindow(UUID patientId, OffsetDateTime begin, OffsetDateTime finish) {
        int maxPoints = 5_000;
        var aggregate = glucoseMapper.aggregate(clinicalRange(patientId, begin, finish));
        var points = new ArrayList<>(glucoseMapper.selectList(clinicalRange(patientId, begin, finish)
                .orderByDesc("measured_at", "id")
                .last("LIMIT 5000")));
        Collections.reverse(points);
        var summary = new ClinicalSummary(aggregate.count(), roundAverage(aggregate.average()),
                aggregate.minimum(), aggregate.maximum());
        return new ClinicalWindow(summary, points, aggregate.count() > points.size(), maxPoints);
    }

    public record ClinicalSummary(long count, Double averageMgDl, Integer minimumMgDl, Integer maximumMgDl) {}
    public record ClinicalWindow(ClinicalSummary summary, List<GlucoseReading> points, boolean truncated,
                                 int limit) {}

    private QueryWrapper<GlucoseReading> clinicalRange(UUID patientId, OffsetDateTime begin, OffsetDateTime finish) {
        return patientReadings(patientId).isNull("revoked_at").ge("measured_at", begin).lt("measured_at", finish);
    }

    private static Double roundAverage(BigDecimal average) {
        // Match Python's round(float(average), 1), including ties in the binary float.
        return average == null ? null
                : new BigDecimal(average.doubleValue()).setScale(1, RoundingMode.HALF_EVEN).doubleValue();
    }

    private QueryWrapper<GlucoseReading> patientWindow(UUID patientId, int days) {
        OffsetDateTime since = OffsetDateTime.now(ZoneOffset.UTC).minusDays(days);
        return patientReadings(patientId)
                .isNull("revoked_at")
                .ge("measured_at", since);
    }

    private QueryWrapper<GlucoseReading> patientReadings(UUID patientId) {
        return new QueryWrapper<GlucoseReading>()
                .apply("user_id = CAST({0} AS uuid)", patientId.toString());
    }
}
