package com.antang.api.business;

import org.springframework.http.HttpStatus;

public final class BusinessError extends RuntimeException {
    private final HttpStatus status;

    public BusinessError(HttpStatus status, String detail) {
        super(detail);
        this.status = status;
    }

    public HttpStatus status() {
        return status;
    }

    public static BusinessError unauthorized() {
        return new BusinessError(HttpStatus.UNAUTHORIZED, "无效的认证凭证");
    }
}
