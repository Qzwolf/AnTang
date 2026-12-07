package com.antang.api.glucose;

import com.fasterxml.jackson.annotation.JsonProperty;

public record GlucoseSummary(int days, long count, Double averageMgDl, Integer minimumMgDl,
                             Integer maximumMgDl, @JsonProperty("below_70_count") long below70Count) {}
