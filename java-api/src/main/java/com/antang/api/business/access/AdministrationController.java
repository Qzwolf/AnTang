package com.antang.api.business.access;

import com.antang.api.business.access.AdministrationRepository.Application;
import com.antang.api.business.access.AdministrationRepository.Overview;
import com.antang.api.business.access.AdministrationService.ApplicationRequest;
import com.antang.api.business.access.AdministrationService.Applications;
import com.antang.api.business.access.AdministrationService.NewClinician;
import com.antang.api.business.access.AdministrationService.OwnApplication;
import com.antang.api.business.access.AdministrationService.Review;
import com.antang.api.business.access.GrantService.Patients;
import com.antang.api.business.account.AccountRepository.UserView;
import com.antang.api.security.InternalToken;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import java.util.UUID;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/internal/business/administration")
@ConditionalOnProperty(name = "antang.business.enabled", havingValue = "true")
public class AdministrationController {
    private final AdministrationService admin;
    private final InternalToken internalToken;

    public AdministrationController(AdministrationService admin, InternalToken internalToken) {
        this.admin = admin;
        this.internalToken = internalToken;
    }

    @GetMapping("/applications/me")
    public OwnApplication own(@RequestHeader("X-Internal-Token") String token,
                              @RequestHeader("X-Actor-Id") UUID actor) {
        internalToken.require(token);
        return admin.own(actor);
    }

    @PostMapping("/applications")
    public Application submit(@RequestHeader("X-Internal-Token") String token,
                              @RequestHeader("X-Actor-Id") UUID actor, @RequestBody ApplicationRequest body) {
        internalToken.require(token);
        return admin.submit(actor, body);
    }

    @GetMapping("/overview")
    public Overview overview(@RequestHeader("X-Internal-Token") String token,
                             @RequestHeader("X-Actor-Id") UUID actor) {
        internalToken.require(token);
        return admin.overview(actor);
    }

    @GetMapping("/applications")
    public Applications applications(@RequestHeader("X-Internal-Token") String token,
                                     @RequestHeader("X-Actor-Id") UUID actor, @RequestParam String status,
                                     @RequestParam(required = false) UUID after,
                                     @RequestParam @Min(1) @Max(100) int limit) {
        internalToken.require(token);
        return admin.applications(actor, status, after, limit);
    }

    @PostMapping("/applications/{id}/review")
    public Application review(@RequestHeader("X-Internal-Token") String token,
                              @RequestHeader("X-Actor-Id") UUID actor, @PathVariable UUID id,
                              @RequestBody Review body) {
        internalToken.require(token);
        return admin.review(actor, id, body);
    }

    @GetMapping("/clinicians")
    public Patients clinicians(@RequestHeader("X-Internal-Token") String token,
                               @RequestHeader("X-Actor-Id") UUID actor,
                               @RequestParam(required = false) UUID after,
                               @RequestParam @Min(1) @Max(100) int limit) {
        internalToken.require(token);
        return admin.clinicians(actor, after, limit);
    }

    @PostMapping("/clinicians")
    public UserView create(@RequestHeader("X-Internal-Token") String token,
                           @RequestHeader("X-Actor-Id") UUID actor, @RequestBody NewClinician body) {
        internalToken.require(token);
        return admin.createClinician(actor, body);
    }

    @PostMapping("/clinicians/assign")
    public UserView assign(@RequestHeader("X-Internal-Token") String token,
                           @RequestHeader("X-Actor-Id") UUID actor, @RequestBody GrantController.Resolve body) {
        internalToken.require(token);
        return admin.assign(actor, body.normalized());
    }
}
