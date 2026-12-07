package com.antang.api.glucose;

import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.baomidou.mybatisplus.core.toolkit.Constants;
import java.math.BigDecimal;
import java.time.OffsetDateTime;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

@Mapper
public interface GlucoseMapper extends BaseMapper<GlucoseReading> {
    @Insert("""
            INSERT INTO glucose_readings (id, user_id, value_mg_dl, measured_at, context, source, note)
            VALUES (CAST(#{id} AS uuid), CAST(#{patientId} AS uuid), #{request.valueMgDl},
                    #{request.measuredAt}, #{request.context}, 'manual', #{request.note,jdbcType=VARCHAR})
            ON CONFLICT (id) DO NOTHING
            """)
    int insertManual(@Param("id") String id, @Param("patientId") String patientId,
                     @Param("request") GlucoseCreateRequest request);

    @Update("""
            UPDATE glucose_readings
            SET revoked_at = #{revokedAt}
            WHERE id = CAST(#{id} AS uuid) AND user_id = CAST(#{patientId} AS uuid)
              AND revoked_at IS NULL
            """)
    int revoke(@Param("id") String id, @Param("patientId") String patientId,
               @Param("revokedAt") OffsetDateTime revokedAt);

    @Select("""
            SELECT EXISTS (
                SELECT 1 FROM glucose_readings
                WHERE id = CAST(#{id} AS uuid) AND user_id = CAST(#{patientId} AS uuid)
                  AND revoked_at = #{revokedAt}
            )
            """)
    boolean wasRevokedAt(@Param("id") String id, @Param("patientId") String patientId,
                         @Param("revokedAt") OffsetDateTime revokedAt);

    // MyBatis-Plus generates the WHERE clause from the fixed filters in GlucoseService.
    @Select("""
            SELECT COUNT(*) AS count,
                   AVG(value_mg_dl) AS average,
                   MIN(value_mg_dl) AS minimum,
                   MAX(value_mg_dl) AS maximum,
                   COUNT(*) FILTER (WHERE value_mg_dl < 70) AS below_seventy
            FROM glucose_readings
            ${ew.customSqlSegment}
            """)
    GlucoseAggregate aggregate(@Param(Constants.WRAPPER) QueryWrapper<GlucoseReading> query);

    record GlucoseAggregate(Long count, BigDecimal average, Integer minimum, Integer maximum,
                            Long belowSeventy) {}
}
