package com.antang.api.login;

import com.zaxxer.hikari.HikariConfig;
import com.zaxxer.hikari.HikariDataSource;
import jakarta.annotation.PreDestroy;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.List;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.util.Assert;

@Repository
@ConditionalOnProperty(name = "antang.login-events.enabled", havingValue = "true")
public class LoginEventStore {
    private final HikariDataSource dataSource;
    private final JdbcTemplate mysql;
    private final TransactionTemplate transactions;

    public LoginEventStore(@Value("${antang.login-events.mysql-url}") String url,
                           @Value("${antang.login-events.mysql-user}") String user,
                           @Value("${antang.login-events.mysql-password}") String password) {
        Assert.isTrue(url.startsWith("jdbc:mysql:"), "JAVA_LOGIN_MYSQL_URL must be a MySQL JDBC URL");
        Assert.hasText(user, "JAVA_LOGIN_MYSQL_USER is required");
        HikariConfig config = new HikariConfig();
        config.setJdbcUrl(url);
        config.setUsername(user);
        config.setPassword(password);
        config.setPoolName("login-metrics-mysql");
        config.setMaximumPoolSize(4);
        config.setMinimumIdle(0);
        config.setConnectionTimeout(1_500);
        config.setInitializationFailTimeout(-1);
        this.dataSource = new HikariDataSource(config);
        this.mysql = new JdbcTemplate(dataSource);
        this.transactions = new TransactionTemplate(new DataSourceTransactionManager(dataSource));
    }

    public void apply(String consumerGroup, LoginEvent event) {
        LocalDate day = event.occurredAt().withOffsetSameInstant(ZoneOffset.UTC).toLocalDate();
        transactions.executeWithoutResult(transaction -> {
            try {
                mysql.update("""
                        INSERT INTO login_event_receipts (consumer_group, event_id)
                        VALUES (?, ?)
                        """, consumerGroup, event.id().toString());
            } catch (DuplicateKeyException ignored) {
                return;
            }
            mysql.update("""
                    INSERT INTO daily_login_counts (event_day, event_kind, event_count)
                    VALUES (?, ?, 1)
                    ON DUPLICATE KEY UPDATE event_count = event_count + 1
                    """, day, event.kind());
        });
    }

    public List<DailyCount> counts(LocalDate day) {
        return mysql.query("""
                SELECT event_day, event_kind, event_count FROM daily_login_counts
                WHERE event_day = ? ORDER BY event_kind
                """, (row, index) -> new DailyCount(
                row.getObject("event_day", LocalDate.class),
                row.getString("event_kind"), row.getLong("event_count")), day);
    }

    @PreDestroy
    void close() {
        dataSource.close();
    }

    public record DailyCount(LocalDate day, String kind, long count) {}
}
