CREATE TABLE IF NOT EXISTS dashboard_notification_preferences (
    idUsuario INT NOT NULL,
    processamento_concluido BOOLEAN NOT NULL DEFAULT FALSE,
    falha_processamento BOOLEAN NOT NULL DEFAULT FALSE,
    catalogo_atualizado BOOLEAN NOT NULL DEFAULT FALSE,
    insight_positivo BOOLEAN NOT NULL DEFAULT FALSE,
    insight_alerta BOOLEAN NOT NULL DEFAULT FALSE,
    insight_risco BOOLEAN NOT NULL DEFAULT FALSE,
    insight_oportunidade BOOLEAN NOT NULL DEFAULT FALSE,
    atualizado_em TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (idUsuario),
    CONSTRAINT fk_dashboard_notification_preferences_usuario
        FOREIGN KEY (idUsuario) REFERENCES usuario(idUsuario) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS dashboard_notification_outbox (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    idUsuario INT NOT NULL,
    event_key VARCHAR(191) NOT NULL,
    tipo VARCHAR(40) NOT NULL,
    categoria VARCHAR(20) NULL,
    assunto VARCHAR(200) NOT NULL,
    payload JSON NOT NULL,
    status ENUM('PENDENTE','ENVIANDO','ENVIADO','FALHA') NOT NULL DEFAULT 'PENDENTE',
    tentativas SMALLINT UNSIGNED NOT NULL DEFAULT 0,
    proxima_tentativa DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    enviado_em TIMESTAMP NULL,
    criado_em TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_dashboard_notification_user_event (idUsuario, event_key),
    KEY idx_dashboard_notification_pending (status, proxima_tentativa, id),
    CONSTRAINT fk_dashboard_notification_outbox_usuario
        FOREIGN KEY (idUsuario) REFERENCES usuario(idUsuario) ON DELETE CASCADE
) ENGINE=InnoDB;
