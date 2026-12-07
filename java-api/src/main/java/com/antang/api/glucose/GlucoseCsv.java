package com.antang.api.glucose;

import java.time.format.DateTimeFormatter;
import java.util.List;

final class GlucoseCsv {
    private GlucoseCsv() {}

    static String format(List<GlucoseReading> readings) {
        var csv = new StringBuilder("measured_at,value_mg_dl\r\n");
        for (GlucoseReading reading : readings) {
            csv.append(DateTimeFormatter.ISO_OFFSET_DATE_TIME.format(reading.measuredAt()))
                    .append(',')
                    .append(reading.valueMgDl())
                    .append("\r\n");
        }
        return csv.toString();
    }
}
