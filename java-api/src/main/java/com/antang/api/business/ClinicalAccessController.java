package com.antang.api.business;

import com.antang.api.security.InternalToken;
import java.util.UUID;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/internal/business/clinical/access")
@ConditionalOnProperty(name = "antang.business.enabled", havingValue = "true")
public class ClinicalAccessController {
    private final ClinicalAccessService access;
    private final InternalToken internalToken;

    public ClinicalAccessController(ClinicalAccessService access, InternalToken internalToken) {
        this.access = access;
        this.internalToken = internalToken;
    }

    @PostMapping("/status")
    public ClinicalAccessService.Status status(@RequestHeader("X-Internal-Token") String token,
                                              @RequestHeader("X-Actor-Id") UUID actor,
                                              @RequestBody SessionState body) {
        internalToken.require(token);
        return access.status(actor, body.sessionId(), body.unlock());
    }

    @PostMapping("/unlock")
    public ClinicalAccessService.Unlock unlock(@RequestHeader("X-Internal-Token") String token,
                                              @RequestHeader("X-Actor-Id") UUID actor,
                                              @RequestBody Unlock body) {
        internalToken.require(token);
        return access.unlock(actor, body.sessionId(), body.password());
    }

    @PostMapping("/lock")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void lock(@RequestHeader("X-Internal-Token") String token,
                     @RequestHeader("X-Actor-Id") UUID actor, @RequestBody SessionState body) {
        internalToken.require(token);
        access.lock(actor, body.sessionId());
    }

    @PostMapping("/rotate-password")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void rotate(@RequestHeader("X-Internal-Token") String token,
                       @RequestHeader("X-Actor-Id") UUID actor, @RequestBody RotatePassword body) {
        internalToken.require(token);
        access.rotate(actor, body.accountPassword(), body.newPassword());
    }

    public record SessionState(UUID sessionId, String unlock) {}
    public record Unlock(UUID sessionId, String password) {}
    public record RotatePassword(String accountPassword, String newPassword) {}
}
