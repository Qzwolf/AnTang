CREATE TABLE IF NOT EXISTS login_event_receipts (
    consumer_group VARCHAR(64) NOT NULL,
    event_id CHAR(36) NOT NULL,
    CONSTRAINT uk_consumer_login_event UNIQUE (consumer_group, event_id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS daily_login_counts (
    event_day DATE NOT NULL,
    event_kind VARCHAR(24) NOT NULL,
    event_count BIGINT UNSIGNED NOT NULL,
    PRIMARY KEY (event_day, event_kind)
) ENGINE=InnoDB;
