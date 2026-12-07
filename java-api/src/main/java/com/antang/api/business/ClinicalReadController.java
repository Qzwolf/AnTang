package com.antang.api.business;

import com.antang.api.glucose.GlucoseService;
import com.antang.api.glucose.GlucoseService.ClinicalPage;
import com.antang.api.glucose.GlucoseService.ClinicalWindow;
import com.antang.api.security.InternalToken;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import java.time.OffsetDateTime;
import java.util.UUID;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@ConditionalOnProperty(name = "antang.business.enabled", havingValue = "true")
public class ClinicalReadController {
    private final GlucoseService glucose;
    private final ClinicalReadRepository clinical;
    private final InternalToken internalToken;

    public ClinicalReadController(GlucoseService glucose, ClinicalReadRepository clinical, InternalToken internalToken) {
        this.glucose = glucose;
        this.clinical = clinical;
        this.internalToken = internalToken;
    }

    @GetMapping("/internal/business/clinical/glucose/{patientId}")
    public ClinicalPage page(@RequestHeader("X-Internal-Token") String token, @PathVariable UUID patientId,
                             @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) OffsetDateTime begin,
                             @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) OffsetDateTime beforeTime,
                             @RequestParam UUID beforeId) {
        // The public clinical route checks read scope and records the access before delegation.
        internalToken.require(token);
        return glucose.clinicalPage(patientId, begin, beforeTime, beforeId);
    }

    @GetMapping("/internal/business/clinical/patients")
    public ClinicalReadRepository.Page patients(
            @RequestHeader("X-Internal-Token") String token, @RequestHeader("X-Actor-Id") UUID actor,
            @RequestParam String scope, @RequestParam(defaultValue = "") String search,
            @RequestParam(defaultValue = "") String dataset, @RequestParam(required = false) UUID after,
            @RequestParam @Min(1) @Max(100) int limit) {
        internalToken.require(token);
        return clinical.page(actor, scope, search, dataset, after, limit);
    }

    @GetMapping("/internal/business/clinical/glucose/{patientId}/window")
    public ClinicalWindow window(@RequestHeader("X-Internal-Token") String token, @PathVariable UUID patientId,
                                 @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) OffsetDateTime begin,
                                 @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) OffsetDateTime finish) {
        internalToken.require(token);
        return glucose.clinicalWindow(patientId, begin, finish);
    }

    @GetMapping("/internal/business/clinical/glucose/{patientId}/{readingId}/context")
    public ClinicalReadRepository.Events context(@RequestHeader("X-Internal-Token") String token,
                                                 @PathVariable UUID patientId, @PathVariable UUID readingId) {
        internalToken.require(token);
        return clinical.context(patientId, readingId);
    }
}
