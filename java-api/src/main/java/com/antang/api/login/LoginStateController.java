package com.antang.api.login;

import com.antang.api.security.InternalToken;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Positive;
import java.time.Duration;
import java.util.UUID;
import org.redisson.api.RBucket;
import org.redisson.api.RedissonClient;
import org.redisson.client.RedisException;
import org.redisson.client.codec.StringCodec;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@ConditionalOnProperty(name = "antang.redis.enabled", havingValue = "true")
@RequestMapping("/internal/login-sessions")
public class LoginStateController {
    private final RedissonClient redis;
    private final InternalToken internalToken;

    public LoginStateController(RedissonClient redis, InternalToken internalToken) {
        this.redis = redis;
        this.internalToken = internalToken;
    }

    @GetMapping("/{sessionId}")
    public SessionState read(@RequestHeader(name = "X-Internal-Token", defaultValue = "") String token,
                             @PathVariable UUID sessionId) {
        internalToken.require(token);
        String value = session(sessionId).get();
        return new SessionState(value == null ? "missing" : value);
    }

    @PutMapping
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void change(@RequestHeader(name = "X-Internal-Token", defaultValue = "") String token,
                       @Valid @RequestBody Change request) {
        internalToken.require(token);
        Duration ttl = Duration.ofSeconds(request.ttlSeconds());
        if (request.revoked() != null) {
            session(request.revoked()).set("revoked", ttl);
        }
        if (request.active() != null) {
            // An authenticated request may finish after logout. Preserve the revocation marker.
            session(request.active()).setIfAbsent("active", ttl);
        }
    }

    @ExceptionHandler(RedisException.class)
    @ResponseStatus(HttpStatus.SERVICE_UNAVAILABLE)
    public void redisUnavailable() {}

    private RBucket<String> session(UUID sessionId) {
        return redis.getBucket("antang:login:session:" + sessionId, StringCodec.INSTANCE);
    }

    public record Change(UUID active, UUID revoked, @Positive long ttlSeconds) {}

    public record SessionState(String state) {}
}
