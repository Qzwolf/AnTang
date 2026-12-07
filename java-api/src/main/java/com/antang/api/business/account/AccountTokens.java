package com.antang.api.business.account;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.OffsetDateTime;
import java.util.Base64;
import java.util.HexFormat;
import java.util.Map;
import java.util.UUID;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;
import org.springframework.util.Assert;

@Component
@ConditionalOnProperty(name = "antang.business.enabled", havingValue = "true")
public class AccountTokens {
    private static final Base64.Encoder BASE64 = Base64.getUrlEncoder().withoutPadding();
    private static final String HEADER = BASE64.encodeToString(
            "{\"alg\":\"HS256\",\"typ\":\"JWT\"}".getBytes(StandardCharsets.UTF_8));
    private final ObjectMapper json;
    private final byte[] secret;
    private final int accessMinutes;
    private final SecureRandom random = new SecureRandom();

    public AccountTokens(ObjectMapper json, @Value("${antang.business.jwt-secret}") String secret,
                         @Value("${antang.business.access-token-minutes}") int accessMinutes) {
        Assert.isTrue(secret.codePointCount(0, secret.length()) >= 32, "JWT_SECRET must be at least 32 characters");
        Assert.isTrue(accessMinutes > 0 && accessMinutes <= Integer.MAX_VALUE / 60,
                "ACCESS_TOKEN_MINUTES is out of range");
        this.json = json;
        this.secret = secret.getBytes(StandardCharsets.UTF_8);
        this.accessMinutes = accessMinutes;
    }

    public String newRefreshToken() {
        return newOpaqueToken(48);
    }

    public String newOpaqueToken(int length) {
        byte[] bytes = new byte[length];
        random.nextBytes(bytes);
        return BASE64.encodeToString(bytes);
    }

    public String refreshHash(String token) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                    .digest(token.getBytes(StandardCharsets.UTF_8)));
        } catch (GeneralSecurityException error) {
            throw new IllegalStateException("SHA-256 is unavailable", error);
        }
    }

    public TokenPair issue(UUID userId, UUID sessionId, String refreshToken, OffsetDateTime now) {
        Map<String, Object> claims = Map.of(
                "sub", userId.toString(), "sid", sessionId.toString(), "type", "access",
                "jti", UUID.randomUUID().toString(), "iss", "antang-api", "aud", "antang-mobile",
                "iat", now.toEpochSecond(), "exp", now.plusMinutes(accessMinutes).toEpochSecond());
        try {
            String input = HEADER + "." + BASE64.encodeToString(json.writeValueAsBytes(claims));
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(secret, "HmacSHA256"));
            String access = input + "." + BASE64.encodeToString(mac.doFinal(input.getBytes(StandardCharsets.US_ASCII)));
            return new TokenPair(access, refreshToken, "bearer", accessMinutes * 60);
        } catch (GeneralSecurityException | JsonProcessingException error) {
            throw new IllegalStateException("Could not sign the access token", error);
        }
    }

    public record TokenPair(String accessToken, String refreshToken, String tokenType, int expiresIn) {}
}
