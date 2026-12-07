package com.antang.api.glucose;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import java.time.OffsetDateTime;
import java.util.UUID;

public record GlucoseCreateRequest(
        @NotNull UUID readingId,
        @NotNull @Min(20) @Max(600) Integer valueMgDl,
        @NotNull OffsetDateTime measuredAt,
        @NotNull @Pattern(regexp = "fasting|pre_meal|post_meal|bedtime|night|other") String context,
        String note) {}
