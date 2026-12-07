package com.antang.api.login;

import java.time.OffsetDateTime;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;

public record LoginEvent(UUID id, String kind, OffsetDateTime occurredAt) {
    private static final Set<String> KINDS = Set.of("registered", "signed_in", "refreshed", "signed_out");

    public LoginEvent {
        Objects.requireNonNull(id);
        Objects.requireNonNull(occurredAt);
        if (!KINDS.contains(kind)) {
            throw new IllegalArgumentException("Unknown login event");
        }
    }
}
