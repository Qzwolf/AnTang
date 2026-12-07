package com.antang.api.login;

import com.antang.api.security.InternalToken;
import java.time.LocalDate;
import java.util.List;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.dao.DataAccessException;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@ConditionalOnProperty(name = "antang.login-events.enabled", havingValue = "true")
public class LoginMetricsController {
    private final LoginEventStore store;
    private final LoginEventPipeline pipeline;
    private final InternalToken internalToken;

    public LoginMetricsController(LoginEventStore store, LoginEventPipeline pipeline, InternalToken internalToken) {
        this.store = store;
        this.pipeline = pipeline;
        this.internalToken = internalToken;
    }

    @GetMapping("/internal/login-events/outbox")
    public LoginEventPipeline.Backlog backlog(
            @RequestHeader(name = "X-Internal-Token", defaultValue = "") String token) {
        internalToken.require(token);
        return pipeline.backlog();
    }

    @GetMapping("/internal/login-events/counts")
    public List<LoginEventStore.DailyCount> counts(
            @RequestHeader(name = "X-Internal-Token", defaultValue = "") String token,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate day) {
        internalToken.require(token);
        return store.counts(day);
    }

    @ExceptionHandler(DataAccessException.class)
    @ResponseStatus(HttpStatus.SERVICE_UNAVAILABLE)
    public void mysqlUnavailable() {}
}
