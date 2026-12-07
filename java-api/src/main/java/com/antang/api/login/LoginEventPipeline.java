package com.antang.api.login;

import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.annotation.PreDestroy;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.TimeUnit;
import org.apache.rocketmq.client.consumer.DefaultMQPushConsumer;
import org.apache.rocketmq.client.consumer.listener.ConsumeConcurrentlyStatus;
import org.apache.rocketmq.client.consumer.listener.MessageListenerConcurrently;
import org.apache.rocketmq.client.producer.DefaultMQProducer;
import org.apache.rocketmq.client.producer.SendStatus;
import org.apache.rocketmq.common.consumer.ConsumeFromWhere;
import org.apache.rocketmq.common.message.Message;
import org.redisson.api.RLock;
import org.redisson.api.RedissonClient;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

@Component
@ConditionalOnProperty(name = "antang.login-events.enabled", havingValue = "true")
public class LoginEventPipeline {
    private static final Logger log = LoggerFactory.getLogger(LoginEventPipeline.class);
    private static final String TOPIC = "antang-login-events";
    private static final String CONSUMER_GROUP = "antang-login-metrics";
    private final JdbcTemplate postgres;
    private final TransactionTemplate transactions;
    private final ObjectMapper json;
    private final LoginEventStore store;
    private final RedissonClient redis;
    private final String nameserver;
    private DefaultMQProducer producer;
    private DefaultMQPushConsumer consumer;

    public LoginEventPipeline(JdbcTemplate postgres, PlatformTransactionManager transactionManager,
                              ObjectMapper json, LoginEventStore store, RedissonClient redis,
                              @Value("${antang.login-events.nameserver}") String nameserver) {
        this.postgres = postgres;
        this.transactions = new TransactionTemplate(transactionManager);
        this.json = json;
        this.store = store;
        this.redis = redis;
        this.nameserver = nameserver;
    }

    @Scheduled(fixedDelay = 1_000)
    public synchronized void publishNext() {
        try {
            startIfNeeded();
            transactions.executeWithoutResult(transaction -> {
                List<LoginEvent> rows = postgres.query("""
                        SELECT id, kind, occurred_at FROM login_event_outbox
                        WHERE available_at <= CURRENT_TIMESTAMP
                        ORDER BY available_at, id
                        LIMIT 1 FOR UPDATE SKIP LOCKED
                        """, (row, index) -> new LoginEvent(row.getObject("id", UUID.class),
                        row.getString("kind"), row.getObject("occurred_at", OffsetDateTime.class)));
                if (!rows.isEmpty()) {
                    publish(rows.get(0));
                }
            });
        } catch (Exception error) {
            log.warn("Login event publishing is unavailable ({})", error.getClass().getSimpleName());
        }
    }

    private void publish(LoginEvent event) {
        try {
            Message message = new Message(TOPIC, event.kind(), event.id().toString(),
                    json.writeValueAsBytes(event));
            if (producer.send(message, 2_000).getSendStatus() != SendStatus.SEND_OK) {
                throw new IllegalStateException("Broker did not confirm the send");
            }
        } catch (Exception error) {
            if (error instanceof InterruptedException) {
                Thread.currentThread().interrupt();
            }
            postgres.update("""
                    UPDATE login_event_outbox SET available_at = CURRENT_TIMESTAMP + INTERVAL '10 seconds'
                    WHERE id = ?
                    """, event.id());
            log.warn("Login event will be sent again ({})", error.getClass().getSimpleName());
            return;
        }
        postgres.update("DELETE FROM login_event_outbox WHERE id = ?", event.id());
    }

    private void startIfNeeded() throws Exception {
        if (producer != null) {
            return;
        }
        DefaultMQProducer nextProducer = new DefaultMQProducer("antang-login-publisher");
        DefaultMQPushConsumer nextConsumer = new DefaultMQPushConsumer(CONSUMER_GROUP);
        try {
            nextProducer.setNamesrvAddr(nameserver);
            nextProducer.setVipChannelEnabled(false);
            nextProducer.setRetryTimesWhenSendFailed(0);
            nextProducer.start();
            nextConsumer.setNamesrvAddr(nameserver);
            nextConsumer.setVipChannelEnabled(false);
            nextConsumer.setConsumeFromWhere(ConsumeFromWhere.CONSUME_FROM_FIRST_OFFSET);
            nextConsumer.setMaxReconsumeTimes(12);
            nextConsumer.setConsumeMessageBatchMaxSize(1);
            nextConsumer.subscribe(TOPIC, "*");
            nextConsumer.registerMessageListener((MessageListenerConcurrently) (messages, context) -> {
                for (var message : messages) {
                    if (!process(message.getBody())) {
                        return ConsumeConcurrentlyStatus.RECONSUME_LATER;
                    }
                }
                return ConsumeConcurrentlyStatus.CONSUME_SUCCESS;
            });
            nextConsumer.start();
            producer = nextProducer;
            consumer = nextConsumer;
        } catch (Exception error) {
            nextConsumer.shutdown();
            nextProducer.shutdown();
            throw error;
        }
    }

    private boolean process(byte[] payload) {
        try {
            LoginEvent event = json.readValue(payload, LoginEvent.class);
            RLock lock = redis.getLock("antang:login:event:" + event.id());
            // An omitted lease time enables Redisson's watchdog until this consumer releases the lock.
            if (!lock.tryLock(1, TimeUnit.SECONDS)) {
                return false;
            }
            try {
                store.apply(CONSUMER_GROUP, event);
                return true;
            } finally {
                if (lock.isHeldByCurrentThread()) {
                    lock.unlock();
                }
            }
        } catch (InterruptedException error) {
            Thread.currentThread().interrupt();
            return false;
        } catch (Exception error) {
            log.warn("Login event consumption failed ({})", error.getClass().getSimpleName());
            return false;
        }
    }

    public Backlog backlog() {
        return postgres.queryForObject("""
                SELECT COUNT(*) AS pending, MIN(occurred_at) AS oldest_event_at FROM login_event_outbox
                """, (row, index) -> new Backlog(row.getLong("pending"),
                row.getObject("oldest_event_at", OffsetDateTime.class)));
    }

    public record Backlog(long pending, OffsetDateTime oldestEventAt) {}

    @PreDestroy
    synchronized void stop() {
        if (consumer != null) {
            consumer.shutdown();
            producer.shutdown();
        }
    }
}
