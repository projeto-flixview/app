USE flixview;

CREATE TABLE IF NOT EXISTS emailAlteracao (
    idAlteracao INT PRIMARY KEY AUTO_INCREMENT,
    fkUsuario INT NOT NULL,
    emailAtual VARCHAR(150) NOT NULL,
    emailNovo VARCHAR(150) NOT NULL,
    tokenAutorizacaoHash CHAR(64) NULL UNIQUE,
    codigoConfirmacaoHash CHAR(64) NULL,
    autorizado BOOLEAN NOT NULL DEFAULT FALSE,
    tentativas TINYINT UNSIGNED NOT NULL DEFAULT 0,
    dataCriacao TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    dataExpiracao TIMESTAMP NOT NULL,
    utilizado BOOLEAN NOT NULL DEFAULT FALSE,
    CONSTRAINT fk_email_alteracao_usuario FOREIGN KEY (fkUsuario) REFERENCES usuario(idUsuario),
    INDEX idx_email_alteracao_usuario (fkUsuario, utilizado, autorizado, dataExpiracao)
);
