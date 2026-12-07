CREATE DATABASE IF NOT EXISTS flixview;
USE flixview;

CREATE TABLE IF NOT EXISTS cargo (
    idCargo CHAR(8) PRIMARY KEY,
    nomeCargo VARCHAR(50)
);

CREATE TABLE IF NOT EXISTS usuario (
    idUsuario INT PRIMARY KEY AUTO_INCREMENT,
    nome VARCHAR(100) NOT NULL,
    email VARCHAR(150) NOT NULL UNIQUE,
    senha VARCHAR(150) NOT NULL,
    idCargo CHAR(8) NOT NULL,

    CONSTRAINT fk_cargo_usuario
        FOREIGN KEY (idCargo) REFERENCES cargo(idCargo)
);

CREATE TABLE IF NOT EXISTS preset_catalogo (
    idPreset INT PRIMARY KEY AUTO_INCREMENT,
    nome VARCHAR(100) NOT NULL,
    colunas TEXT NOT NULL,
    fkUsuario INT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    modified_at TIMESTAMP NULL,

    CONSTRAINT fk_preset_catalogo_usuario
        FOREIGN KEY (fkUsuario)
        REFERENCES usuario(idUsuario)
);

CREATE TABLE IF NOT EXISTS titulo (
    idTitulo INT PRIMARY KEY AUTO_INCREMENT,
    idTMDB INT NULL,
    tipoTMDB ENUM('movie', 'tv') NULL,
    title VARCHAR(200),
    original_title VARCHAR(200),
    original_language VARCHAR(200),
    director VARCHAR(50),
    cast TEXT,
    duration INT,
    episodes INT,
    seasons INT,
    overview TEXT,
    popularity DECIMAL(10,2),
    poster_path VARCHAR(300),
    release_date DATE,
    vote_average DECIMAL(3,1),
    vote_count INT,
    UNIQUE KEY uq_titulo_tipo_tmdb (tipoTMDB, idTMDB)
);

-- Adapta tabelas existentes, mantendo os idTitulo e as FKs já gravadas.
SET @flixview_titulo_tmdb_upgrade = (
    SELECT COUNT(*) < 2
    FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'titulo'
      AND COLUMN_NAME IN ('idTMDB', 'tipoTMDB')
);

SET @flixview_sql = IF(
    (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'titulo' AND COLUMN_NAME = 'idTMDB') = 0,
    'ALTER TABLE titulo ADD COLUMN idTMDB INT NULL AFTER idTitulo',
    'SELECT 1'
);
PREPARE flixview_stmt FROM @flixview_sql;
EXECUTE flixview_stmt;
DEALLOCATE PREPARE flixview_stmt;

SET @flixview_sql = IF(
    (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'titulo' AND COLUMN_NAME = 'tipoTMDB') = 0,
    'ALTER TABLE titulo ADD COLUMN tipoTMDB ENUM(''movie'', ''tv'') NULL AFTER idTMDB',
    'SELECT 1'
);
PREPARE flixview_stmt FROM @flixview_sql;
EXECUTE flixview_stmt;
DEALLOCATE PREPARE flixview_stmt;

-- O importador anterior gravava o ID TMDB em idTitulo. Nos dados desse fluxo,
-- séries têm episodes/seasons e filmes não; os IDs internos não são alterados.
SET @flixview_sql = IF(
    @flixview_titulo_tmdb_upgrade,
    'UPDATE titulo SET idTMDB = COALESCE(idTMDB, idTitulo), tipoTMDB = COALESCE(tipoTMDB, CASE WHEN episodes IS NOT NULL OR seasons IS NOT NULL THEN ''tv'' ELSE ''movie'' END) WHERE idTMDB IS NULL OR tipoTMDB IS NULL',
    'SELECT 1'
);
PREPARE flixview_stmt FROM @flixview_sql;
EXECUTE flixview_stmt;
DEALLOCATE PREPARE flixview_stmt;

SET @flixview_sql = IF(
    (SELECT COUNT(*) FROM INFORMATION_SCHEMA.STATISTICS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'titulo' AND INDEX_NAME = 'uq_titulo_tipo_tmdb') = 0,
    'ALTER TABLE titulo ADD UNIQUE KEY uq_titulo_tipo_tmdb (tipoTMDB, idTMDB)',
    'SELECT 1'
);
PREPARE flixview_stmt FROM @flixview_sql;
EXECUTE flixview_stmt;
DEALLOCATE PREPARE flixview_stmt;

CREATE TABLE IF NOT EXISTS diretores (
    idDiretor INT PRIMARY KEY AUTO_INCREMENT,
    nome VARCHAR(100)
);

CREATE TABLE IF NOT EXISTS titulo_diretores (
    fkTitulo INT,
    fkDiretor INT,

    PRIMARY KEY (fkTitulo, fkDiretor),

    CONSTRAINT fk_titulo_diretor_titulo
        FOREIGN KEY (fkTitulo) REFERENCES titulo(idTitulo),

    CONSTRAINT fk_titulo_diretor_diretor
        FOREIGN KEY (fkDiretor) REFERENCES diretores(idDiretor)
);

CREATE TABLE IF NOT EXISTS elenco (
    idAtor INT PRIMARY KEY AUTO_INCREMENT,
    nome VARCHAR(100)
);

CREATE TABLE IF NOT EXISTS titulo_elenco (
    fkTitulo INT,
    fkElenco INT,

    PRIMARY KEY (fkTitulo, fkElenco),

    CONSTRAINT fk_titulo_elenco_titulo
        FOREIGN KEY (fkTitulo) REFERENCES titulo(idTitulo),

    CONSTRAINT fk_titulo_elenco_elenco
        FOREIGN KEY (fkElenco) REFERENCES elenco(idAtor)
);

CREATE TABLE IF NOT EXISTS genero (
    idGenero INT PRIMARY KEY,
    nome VARCHAR(100)
);

CREATE TABLE IF NOT EXISTS review (
    idReview INT PRIMARY KEY AUTO_INCREMENT,
    author VARCHAR(100),
    content VARCHAR(600),
    rating VARCHAR(45),
    fkTitulo INT,

    CONSTRAINT fk_review_titulo
        FOREIGN KEY (fkTitulo) REFERENCES titulo(idTitulo)
);

CREATE TABLE IF NOT EXISTS titulo_genero (
    fkTitulo INT,
    fkGenero INT,

    PRIMARY KEY (fkTitulo, fkGenero),

    CONSTRAINT fk_titulo_genero_titulo
        FOREIGN KEY (fkTitulo) REFERENCES titulo(idTitulo),

    CONSTRAINT fk_titulo_genero_genero
        FOREIGN KEY (fkGenero) REFERENCES genero(idGenero)
);

CREATE TABLE IF NOT EXISTS tipoLog (
    idLog INT PRIMARY KEY AUTO_INCREMENT,
    tipo VARCHAR(25)
);

CREATE TABLE IF NOT EXISTS log_Java (
    id INT PRIMARY KEY AUTO_INCREMENT,
    msg TEXT,
    statusLog VARCHAR(25),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    created_by VARCHAR(50),
    source VARCHAR(50),
    typeLog INT,

    CONSTRAINT fk_log
        FOREIGN KEY (typeLog) REFERENCES tipoLog(idLog)
);

CREATE TABLE IF NOT EXISTS modificacoes (
    idModificacao INT PRIMARY KEY AUTO_INCREMENT,
    tabela VARCHAR(50) NOT NULL,
    idRegistro INT NOT NULL,
    tipoModificacao VARCHAR(20) NOT NULL,
    dataModificacao TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    usuarioResponsavel VARCHAR(50),
    descricao TEXT
);

CREATE TABLE IF NOT EXISTS recuperacaoSenha (
    idRecuperacao INT PRIMARY KEY AUTO_INCREMENT,
    fkUsuario INT NOT NULL,
    token VARCHAR(255) NOT NULL,
    dataCriacao TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    dataExpiracao TIMESTAMP NOT NULL,
    dataUtilizacao TIMESTAMP NULL,

    CONSTRAINT fk_usuario_recuperacao
        FOREIGN KEY (fkUsuario) REFERENCES usuario(idUsuario),

    UNIQUE (token)
);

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

    CONSTRAINT fk_email_alteracao_usuario
        FOREIGN KEY (fkUsuario) REFERENCES usuario(idUsuario),

    INDEX idx_email_alteracao_usuario (
        fkUsuario,
        utilizado,
        autorizado,
        dataExpiracao
    )
);

CREATE TABLE IF NOT EXISTS dashboard_notification_preferences (
    idUsuario INT NOT NULL,
    relatorio_gerado BOOLEAN NOT NULL DEFAULT FALSE,
    catalogo_atualizado BOOLEAN NOT NULL DEFAULT FALSE,
    relatorio_gerado BOOLEAN NOT NULL DEFAULT FALSE,
    insight_positivo BOOLEAN NOT NULL DEFAULT FALSE,
    insight_alerta BOOLEAN NOT NULL DEFAULT FALSE,
    insight_risco BOOLEAN NOT NULL DEFAULT FALSE,
    insight_oportunidade BOOLEAN NOT NULL DEFAULT FALSE,
    atualizado_em TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP,

    PRIMARY KEY (idUsuario),

    CONSTRAINT fk_dashboard_notification_preferences_usuario
        FOREIGN KEY (idUsuario)
        REFERENCES usuario(idUsuario)
        ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS dashboard_notification_outbox (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    idUsuario INT NOT NULL,
    event_key VARCHAR(191) NOT NULL,
    tipo VARCHAR(40) NOT NULL,
    categoria VARCHAR(20) NULL,
    assunto VARCHAR(200) NOT NULL,
    payload JSON NOT NULL,
    status ENUM('PENDENTE', 'ENVIANDO', 'ENVIADO', 'FALHA')
        NOT NULL DEFAULT 'PENDENTE',
    tentativas SMALLINT UNSIGNED NOT NULL DEFAULT 0,
    proxima_tentativa DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    enviado_em TIMESTAMP NULL,
    criado_em TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY (id),

    UNIQUE KEY uq_dashboard_notification_user_event (idUsuario, event_key),
    KEY idx_dashboard_notification_pending (status, proxima_tentativa, id),

    CONSTRAINT fk_dashboard_notification_outbox_usuario
        FOREIGN KEY (idUsuario)
        REFERENCES usuario(idUsuario)
        ON DELETE CASCADE
);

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
);

CREATE TABLE IF NOT EXISTS relatorio (
    idRelatorio INT PRIMARY KEY AUTO_INCREMENT,
    nome VARCHAR(100) NOT NULL,
    descricao VARCHAR(255) NULL,
    snapshot JSON NULL,
    dataGeracao DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    idUsuario INT NOT NULL,

    KEY idx_relatorio_usuario_data (idUsuario, dataGeracao),

    CONSTRAINT fk_relatorio_usuario
        FOREIGN KEY (idUsuario) REFERENCES usuario(idUsuario)
        ON DELETE CASCADE
        ON UPDATE CASCADE
);

-- Dados iniciais de referência

INSERT IGNORE INTO cargo (idCargo, nomeCargo) VALUES
    ('USER0001', 'Usuário Comum'),
    ('DATA0001', 'Analista de Dados de Conteúdo'),
    ('ADMIN001', 'Administrador');

INSERT IGNORE INTO genero (idGenero, nome) VALUES
    (1, 'Thriller'),
    (2, 'Drama'),
    (3, 'Crime'),
    (4, 'Romance'),
    (5, 'Fantasia'),
    (6, 'Animação'),
    (7, 'Família'),
    (8, 'Ficção científica'),
    (9, 'Aventura'),
    (10, 'Ação'),
    (11, 'Comédia'),
    (12, 'Terror'),
    (13, 'Música'),
    (14, 'Mistério'),
    (15, 'Guerra'),
    (16, 'Faroeste'),
    (17, 'História'),
    (18, 'Documentário'),
    (19, 'Cinema TV'),
    (20, 'Action & Adventure'),
    (21, 'Reality'),
    (22, 'Kids'),
    (23, 'Sci-Fi & Fantasy'),
    (24, 'War & Politics'),
    (25, 'Soap'),
    (26, '10749'),
    (27, 'Talk');

INSERT IGNORE INTO tipoLog (tipo) VALUES
    ('Sucesso'),
    ('Leitura'),
    ('Inserção'),
    ('Erro'),
    ('Info');
    
