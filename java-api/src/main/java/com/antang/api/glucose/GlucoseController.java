package com.antang.api.glucose;

import com.antang.api.security.InternalToken;
import com.antang.api.security.RolePermissions;
import com.antang.api.security.RolePermissions.Permission;
import jakarta.validation.Valid;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataAccessException;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.TransactionException;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/internal/glucose-readings")
public class GlucoseController {
    private static final Logger log = LoggerFactory.getLogger(GlucoseController.class);
    private final GlucoseService glucoseService;
    private final InternalToken internalToken;

    public GlucoseController(GlucoseService glucoseService, InternalToken internalToken) {
        this.glucoseService = glucoseService;
        this.internalToken = internalToken;
    }

    @GetMapping
    public List<GlucoseReading> list(
            @RequestHeader(name = "X-Internal-Token", defaultValue = "") String token,
            @RequestHeader(name = "X-User-Role", defaultValue = "") String role,
            @RequestHeader("X-Patient-Id") UUID patientId,
            @RequestParam(defaultValue = "14") int days) {
        checkRead(token, role, days);
        return glucoseService.list(patientId, days);
    }

    @GetMapping("/summary")
    public GlucoseSummary summary(
            @RequestHeader(name = "X-Internal-Token", defaultValue = "") String token,
            @RequestHeader(name = "X-User-Role", defaultValue = "") String role,
            @RequestHeader("X-Patient-Id") UUID patientId,
            @RequestParam(defaultValue = "7") int days) {
        checkRead(token, role, days);
        return glucoseService.summary(patientId, days);
    }

    @GetMapping(value = "/recent.csv", produces = "text/csv;charset=UTF-8")
    public ResponseEntity<String> recentCsv(
            @RequestHeader(name = "X-Internal-Token", defaultValue = "") String token,
            @RequestHeader(name = "X-User-Role", defaultValue = "") String role,
            @RequestHeader("X-Patient-Id") UUID patientId,
            @RequestParam(defaultValue = "14") int days) {
        checkRead(token, role, days);
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore())
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"recent-glucose.csv\"")
                .body(GlucoseCsv.format(glucoseService.list(patientId, days)));
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public GlucoseReading create(
            @RequestHeader(name = "X-Internal-Token", defaultValue = "") String token,
            @RequestHeader(name = "X-User-Role", defaultValue = "") String role,
            @RequestHeader("X-Patient-Id") UUID patientId,
            @Valid @RequestBody GlucoseCreateRequest request) {
        internalToken.require(token);
        RolePermissions.require(role, Permission.WRITE_OWN_GLUCOSE);
        if (request.note() != null && request.note().codePointCount(0, request.note().length()) > 200) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "note must be at most 200 characters");
        }
        return glucoseService.create(patientId, request);
    }

    @DeleteMapping("/{readingId}")
    public GlucoseRevocation revoke(
            @RequestHeader(name = "X-Internal-Token", defaultValue = "") String token,
            @RequestHeader(name = "X-User-Role", defaultValue = "") String role,
            @RequestHeader("X-Patient-Id") UUID patientId,
            @PathVariable UUID readingId,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) OffsetDateTime revokedAt) {
        internalToken.require(token);
        RolePermissions.require(role, Permission.WRITE_OWN_GLUCOSE);
        return new GlucoseRevocation(glucoseService.revoke(patientId, readingId, revokedAt));
    }

    public record GlucoseRevocation(boolean revoked) {}

    @ExceptionHandler({DataAccessException.class, TransactionException.class})
    @ResponseStatus(HttpStatus.SERVICE_UNAVAILABLE)
    public void databaseFailure(RuntimeException error) {
        log.warn("Glucose database operation failed ({})", error.getClass().getSimpleName());
    }

    private void checkRead(String token, String role, int days) {
        internalToken.require(token);
        RolePermissions.require(role, Permission.READ_OWN_GLUCOSE);
        if (days < 1 || days > 90) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "days must be between 1 and 90");
        }
    }

}
