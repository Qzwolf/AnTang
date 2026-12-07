package com.antang.api.login;

import org.redisson.Redisson;
import org.redisson.api.RedissonClient;
import org.redisson.config.Config;
import org.redisson.config.SingleServerConfig;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.util.StringUtils;

@Configuration(proxyBeanMethods = false)
@ConditionalOnProperty(name = "antang.redis.enabled", havingValue = "true")
public class RedisConfig {
    @Bean(destroyMethod = "shutdown")
    RedissonClient redissonClient(@Value("${antang.redis.address}") String address,
                                 @Value("${antang.redis.password}") String password) {
        Config config = new Config();
        config.setLazyInitialization(true);
        config.setLockWatchdogTimeout(30_000);
        SingleServerConfig server = config.useSingleServer()
                .setAddress(address)
                .setConnectionMinimumIdleSize(1)
                .setSubscriptionConnectionMinimumIdleSize(1)
                .setConnectTimeout(1_000)
                .setTimeout(500)
                .setRetryAttempts(0);
        if (StringUtils.hasText(password)) {
            server.setPassword(password);
        }
        return Redisson.create(config);
    }
}
