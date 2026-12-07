package com.antang.api.security;

import java.util.Map;
import java.util.Set;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

public final class RolePermissions {
    public enum Permission { READ_OWN_GLUCOSE, WRITE_OWN_GLUCOSE }

    private static final Map<String, Set<Permission>> grants = Map.of(
            "patient", Set.of(Permission.READ_OWN_GLUCOSE, Permission.WRITE_OWN_GLUCOSE));

    private RolePermissions() {}

    public static void require(String role, Permission permission) {
        if (!grants.getOrDefault(role, Set.of()).contains(permission)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        }
    }
}
