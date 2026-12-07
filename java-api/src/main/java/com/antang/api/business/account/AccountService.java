package com.antang.api.business.account;

import com.antang.api.business.BusinessError;
import com.antang.api.business.account.AccountRepository.Session;
import com.antang.api.business.account.AccountRepository.UserView;
import com.antang.api.business.account.AccountTokens.TokenPair;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.Assert;

@Service
@ConditionalOnProperty(name = "antang.business.enabled", havingValue = "true")
public class AccountService {
    private final AccountRepository accounts;
    private final AccountTokens tokens;
    private final int refreshDays;
    private final AccountPasswords passwords;

    public AccountService(AccountRepository accounts, AccountTokens tokens, AccountPasswords passwords,
                          @Value("${antang.business.refresh-token-days}") int refreshDays) {
        Assert.isTrue(refreshDays > 0, "REFRESH_TOKEN_DAYS must be positive");
        this.accounts = accounts;
        this.tokens = tokens;
        this.passwords = passwords;
        this.refreshDays = refreshDays;
    }

    @Transactional
    public SessionChange register(Registration request, boolean emitEvent) {
        UUID id = UUID.randomUUID();
        OffsetDateTime now = OffsetDateTime.now(ZoneOffset.UTC);
        try {
            accounts.insertUser(id, request.username(), request.normalized(), request.fullName(),
                    passwords.encode(request.password()));
            if ("clinician".equals(request.registrationKind())) {
                accounts.submitClinicianApplication(id, request.fullName(), request.organization());
            }
            SessionChange change = open(id, now, true, null);
            event("registered", now, emitEvent);
            return change;
        } catch (DataIntegrityViolationException error) {
            throw new BusinessError(HttpStatus.CONFLICT, "注册信息与已有记录冲突");
        }
    }

    @Transactional
    public SessionChange login(Credentials request, boolean emitEvent) {
        var account = accounts.findByName(request.normalized());
        if (account == null || !account.active() || !passwords.matches(request.password(), account.passwordHash())) {
            throw BusinessError.unauthorized();
        }
        OffsetDateTime now = OffsetDateTime.now(ZoneOffset.UTC);
        SessionChange change = open(account.id(), now, true, null);
        event("signed_in", now, emitEvent);
        return change;
    }

    @Transactional
    public SessionChange refresh(String refreshToken, boolean emitEvent) {
        OffsetDateTime now = OffsetDateTime.now(ZoneOffset.UTC);
        Session previous = accounts.lockSessionByHash(tokens.refreshHash(refreshToken));
        if (previous == null || previous.revokedAt() != null || !previous.expiresAt().isAfter(now)) {
            throw BusinessError.unauthorized();
        }
        requireUser(previous.userId());
        SessionChange change = open(previous.userId(), now, false, previous.id());
        accounts.rotate(previous.id(), change.activeSessionId(), now);
        event("refreshed", now, emitEvent);
        return change;
    }

    @Transactional
    public SessionChange logout(String refreshToken, boolean emitEvent) {
        Session current = accounts.lockSessionByHash(tokens.refreshHash(refreshToken));
        if (current == null) {
            throw BusinessError.unauthorized();
        }
        List<UUID> chain = new ArrayList<>();
        chain.add(current.id());
        while (current.replacedBySessionId() != null) {
            current = accounts.lockSession(current.replacedBySessionId());
            chain.add(current.id());
        }
        OffsetDateTime now = OffsetDateTime.now(ZoneOffset.UTC);
        if (current.revokedAt() == null) {
            accounts.revoke(current.id(), now);
            event("signed_out", now, emitEvent);
        }
        accounts.disablePush(chain, now);
        return new SessionChange(null, null, null, current.id());
    }

    public UserView me(UUID id) {
        return requireUser(id);
    }

    @Transactional
    public UserView rename(UUID id, String fullName) {
        accounts.rename(id, fullName);
        return requireUser(id);
    }

    private SessionChange open(UUID userId, OffsetDateTime now, boolean includeUser, UUID previousId) {
        UUID id = UUID.randomUUID();
        String refresh = tokens.newRefreshToken();
        accounts.insertSession(id, userId, tokens.refreshHash(refresh), now.plusDays(refreshDays));
        return new SessionChange(tokens.issue(userId, id, refresh, now), includeUser ? requireUser(userId) : null,
                id, previousId);
    }

    private UserView requireUser(UUID userId) {
        UserView user = accounts.userView(userId);
        if (user == null) {
            throw BusinessError.unauthorized();
        }
        return user;
    }

    private void event(String kind, OffsetDateTime now, boolean emit) {
        if (emit) {
            accounts.enqueue(kind, now);
        }
    }

    public record Registration(String username, String normalized, String password, String fullName,
                               String registrationKind, String organization) {}
    public record Credentials(String normalized, String password) {}
    public record SessionChange(TokenPair tokens, UserView user, UUID activeSessionId, UUID revokedSessionId) {}
}
