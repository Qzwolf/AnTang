package com.antang.api.business.access;

import com.antang.api.business.access.GrantRepository.GrantView;
import com.antang.api.business.access.GrantService.GrantList;
import com.antang.api.business.access.GrantService.Patients;
import com.antang.api.business.account.AccountRepository.UserView;
import com.antang.api.security.InternalToken;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import java.util.UUID;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/internal/business")
@ConditionalOnProperty(name = "antang.business.enabled", havingValue = "true")
public class GrantController {
    private final GrantService grants;
    private final InternalToken internalToken;

    public GrantController(GrantService grants, InternalToken internalToken) {
        this.grants = grants;
        this.internalToken = internalToken;
    }

    @PostMapping("/grants/resolve")
    public UserView resolve(@RequestHeader("X-Internal-Token") String token,
                            @RequestHeader("X-Actor-Id") UUID actor, @RequestBody Resolve body) {
        internalToken.require(token);
        return grants.resolve(actor, body.normalized());
    }

    @GetMapping("/grants")
    public GrantList list(@RequestHeader("X-Internal-Token") String token,
                          @RequestHeader("X-Actor-Id") UUID actor) {
        internalToken.require(token);
        return grants.list(actor);
    }

    @PostMapping("/grants")
    public GrantView grant(@RequestHeader("X-Internal-Token") String token,
                           @RequestHeader("X-Actor-Id") UUID actor, @RequestBody Grant body) {
        internalToken.require(token);
        return grants.grant(actor, body.clinicianId());
    }

    @DeleteMapping("/grants/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void revoke(@RequestHeader("X-Internal-Token") String token,
                       @RequestHeader("X-Actor-Id") UUID actor, @PathVariable UUID id) {
        internalToken.require(token);
        grants.revoke(actor, id);
    }

    @GetMapping("/patients")
    public Patients patients(@RequestHeader("X-Internal-Token") String token,
                             @RequestHeader("X-Actor-Id") UUID actor,
                             @RequestParam(required = false) UUID after,
                             @RequestParam @Min(1) @Max(100) int limit) {
        internalToken.require(token);
        return grants.patients(actor, after, limit);
    }

    public record Resolve(String normalized) {}
    public record Grant(UUID clinicianId) {}
}
