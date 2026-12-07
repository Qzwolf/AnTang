package com.antang.api.glucose;

import com.baomidou.mybatisplus.annotation.TableName;
import java.time.OffsetDateTime;

@TableName("glucose_readings")
public record GlucoseReading(String id, Integer valueMgDl, OffsetDateTime measuredAt,
                             String context, String source, String note, OffsetDateTime createdAt) {}
