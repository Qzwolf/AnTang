package com.antang.api.login;

import com.antang.api.security.InternalToken;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.redisson.api.RScript;
import org.redisson.api.RedissonClient;
import org.redisson.client.RedisException;
import org.redisson.client.codec.StringCodec;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.core.io.ClassPathResource;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
@ConditionalOnProperty(name = "antang.redis.enabled", havingValue = "true")
public class RedisSupportController {
    private static final String PROGRESS_KEY = "antang:chat:progress:";
    private final RedissonClient redis;
    private final InternalToken internalToken;
    private final String tokenBucketScript;
    private final String chatProgressScript;

    public RedisSupportController(RedissonClient redis, InternalToken internalToken) throws IOException {
        this.redis = redis;
        this.internalToken = internalToken;
        this.tokenBucketScript = new ClassPathResource("redis/login-token-bucket.lua")
                .getContentAsString(StandardCharsets.UTF_8);
        this.chatProgressScript = new ClassPathResource("redis/chat-progress.lua")
                .getContentAsString(StandardCharsets.UTF_8);
    }

    @PostMapping("/internal/login-rate-limit")
    public RateLimit consume(
            @RequestHeader(name = "X-Internal-Token", defaultValue = "") String token,
            @Valid @RequestBody Bucket body) {
        internalToken.require(token);
        long retryAfter = redis.getScript(StringCodec.INSTANCE).eval(
                RScript.Mode.READ_WRITE, tokenBucketScript, RScript.ReturnType.INTEGER,
                List.of("antang:login:limits:" + body.bucket()), "8", "10000");
        return new RateLimit(retryAfter);
    }

    @PutMapping("/internal/chat-progress/{runId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void saveProgress(
            @RequestHeader(name = "X-Internal-Token", defaultValue = "") String token,
            @PathVariable UUID runId, @Valid @RequestBody Progress progress) {
        internalToken.require(token);
        redis.getScript(StringCodec.INSTANCE).eval(
                RScript.Mode.READ_WRITE, chatProgressScript, RScript.ReturnType.INTEGER,
                List.of(PROGRESS_KEY + runId), progress.status(),
                progress.phase() == null ? "" : progress.phase(), "600");
    }

    @GetMapping("/internal/chat-progress/{runId}")
    public Progress readProgress(
            @RequestHeader(name = "X-Internal-Token", defaultValue = "") String token,
            @PathVariable UUID runId) {
        internalToken.require(token);
        Map<String, String> values = redis.<String, String>getMap(
                PROGRESS_KEY + runId, StringCodec.INSTANCE).readAllMap();
        if (values.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        }
        String phase = values.get("phase");
        return new Progress(values.get("status"), "".equals(phase) ? null : phase);
    }

    @ExceptionHandler(RedisException.class)
    @ResponseStatus(HttpStatus.SERVICE_UNAVAILABLE)
    public void redisUnavailable() {}

    public record Bucket(@NotNull @Pattern(regexp = "[a-f0-9]{64}") String bucket) {}
    public record RateLimit(long retryAfter) {}
    public record Progress(@NotNull @Pattern(regexp = "running|completed|failed") String status,
                           @Pattern(regexp = "thinking|searching|reading|organizing") String phase) {}
}
