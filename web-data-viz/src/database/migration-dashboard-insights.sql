USE flixview;

CREATE TABLE IF NOT EXISTS dashboard_insight_historico (
    idInsight BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    fingerprint CHAR(64) NOT NULL,
    scope_hash CHAR(64) NOT NULL,
    categoria ENUM('Positivo', 'Alerta', 'Oportunidade', 'Risco') NOT NULL,
    titulo VARCHAR(180) NOT NULL,
    descricao TEXT NOT NULL,
    metricas JSON NOT NULL,
    status ENUM('ATIVO', 'RESOLVIDO') NOT NULL DEFAULT 'ATIVO',
    identificado_em TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    atualizado_em TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    resolvido_em TIMESTAMP NULL DEFAULT NULL,
    PRIMARY KEY (idInsight),
    UNIQUE KEY uq_dashboard_insight_fingerprint (fingerprint),
    KEY idx_dashboard_insight_scope_status_data (scope_hash, status, identificado_em),
    KEY idx_dashboard_insight_categoria_data (categoria, identificado_em)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
