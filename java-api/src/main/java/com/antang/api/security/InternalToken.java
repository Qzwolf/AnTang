package com.antang.api.security;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.util.Assert;
import org.springframework.web.server.ResponseStatusException;

@Component
public class InternalToken {
    private final byte[] expected;

    public InternalToken(@Value("${antang.internal-token}") String token) {
        Assert.hasText(token, "JAVA_API_INTERNAL_TOKEN is required");
        this.expected = token.getBytes(StandardCharsets.UTF_8);
    }

    public void require(String token) {
        if (!MessageDigest.isEqual(expected, token.getBytes(StandardCharsets.UTF_8))) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
        }
    }
}
