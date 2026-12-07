package com.antang.api.business.account;

import com.antang.api.business.account.AccountRepository.UserView;
import com.antang.api.business.account.AccountService.Credentials;
import com.antang.api.business.account.AccountService.Registration;
import com.antang.api.business.account.AccountService.SessionChange;
import com.antang.api.security.InternalToken;
import java.util.UUID;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/internal/business/accounts")
@ConditionalOnProperty(name = "antang.business.enabled", havingValue = "true")
public class AccountController {
    private final AccountService accounts;
    private final InternalToken internalToken;

    public AccountController(AccountService accounts, InternalToken internalToken) {
        this.accounts = accounts;
        this.internalToken = internalToken;
    }

    @PostMapping("/register")
    public SessionChange register(@RequestHeader("X-Internal-Token") String token,
                                  @RequestHeader(name = "X-Emit-Login-Event", defaultValue = "false") boolean emit,
                                  @RequestBody Registration body) {
        internalToken.require(token);
        return accounts.register(body, emit);
    }

    @PostMapping("/login")
    public SessionChange login(@RequestHeader("X-Internal-Token") String token,
                               @RequestHeader(name = "X-Emit-Login-Event", defaultValue = "false") boolean emit,
                               @RequestBody Credentials body) {
        internalToken.require(token);
        return accounts.login(body, emit);
    }

    @PostMapping("/refresh")
    public SessionChange refresh(@RequestHeader("X-Internal-Token") String token,
                                 @RequestHeader(name = "X-Emit-Login-Event", defaultValue = "false") boolean emit,
                                 @RequestBody Refresh body) {
        internalToken.require(token);
        return accounts.refresh(body.refreshToken(), emit);
    }

    @PostMapping("/logout")
    public SessionChange logout(@RequestHeader("X-Internal-Token") String token,
                                @RequestHeader(name = "X-Emit-Login-Event", defaultValue = "false") boolean emit,
                                @RequestBody Refresh body) {
        internalToken.require(token);
        return accounts.logout(body.refreshToken(), emit);
    }

    @GetMapping("/{id}")
    public UserView me(@RequestHeader("X-Internal-Token") String token, @PathVariable UUID id) {
        internalToken.require(token);
        return accounts.me(id);
    }

    @PatchMapping("/{id}")
    public UserView rename(@RequestHeader("X-Internal-Token") String token, @PathVariable UUID id,
                           @RequestBody Name body) {
        internalToken.require(token);
        return accounts.rename(id, body.fullName());
    }

    public record Refresh(String refreshToken) {}
    public record Name(String fullName) {}
}
