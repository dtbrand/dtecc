CREATE TABLE IF NOT EXISTS ai_bound_proposals (
    token VARCHAR(96) NOT NULL PRIMARY KEY,
    actor_id INT NOT NULL,
    payload TEXT NOT NULL,
    expires_at BIGINT NOT NULL,
    status VARCHAR(24) NOT NULL DEFAULT 'pending',
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_ai_proposal_expiry (status, expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
