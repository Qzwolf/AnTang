package com.antang.api.business.account;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.security.crypto.argon2.Argon2PasswordEncoder;
import org.springframework.stereotype.Component;

@Component
@ConditionalOnProperty(name = "antang.business.enabled", havingValue = "true")
public class AccountPasswords {
    private final Argon2PasswordEncoder encoder = new Argon2PasswordEncoder(16, 32, 4, 65_536, 3);

    public String encode(String password) {
        return encoder.encode(password);
    }

    public boolean matches(String password, String hash) {
        return encoder.matches(password, hash);
    }
}
