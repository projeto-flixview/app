CREATE DATABASE IF NOT EXISTS flixview;
--  DROP DATABASE flixview;
USE flixview;

CREATE TABLE cargo (
    idCargo CHAR(8) PRIMARY KEY,
    nomeCargo VARCHAR(50)
);

CREATE TABLE usuario (
    idUsuario INT PRIMARY KEY AUTO_INCREMENT,
    nome VARCHAR(100) NOT NULL,
    email VARCHAR(150) NOT NULL UNIQUE,
    senha VARCHAR(150) NOT NULL,
    idCargo CHAR(8) NOT NULL,
    CONSTRAINT fk_cargo_usuario
        FOREIGN KEY (idCargo)
        REFERENCES cargo(idCargo)
);

CREATE TABLE configSlack (
    idConfig INT PRIMARY KEY AUTO_INCREMENT,
    slack BOOL,
    telegram BOOL,
    teams BOOL,
    javaMail BOOL,
    idUser INT,
    CONSTRAINT fk_usuario_configSlack
        FOREIGN KEY (idUser)
        REFERENCES usuario(idUsuario)
);

CREATE TABLE titulo (
    idTitulo INT PRIMARY KEY AUTO_INCREMENT,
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
    vote_count INT
);

CREATE TABLE diretores (
	idDiretor INT PRIMARY KEY AUTO_INCREMENT,
    nome VARCHAR(100)
);

CREATE TABLE titulo_diretores (
    fkTitulo INT,
    fkDiretor INT,
    PRIMARY KEY (fkTitulo, fkDiretor),
    CONSTRAINT fk_titulo_diretor_titulo
        FOREIGN KEY (fkTitulo)
        REFERENCES titulo(idTitulo),
    CONSTRAINT fk_titulo_diretor_diretor
        FOREIGN KEY (fkDiretor)
        REFERENCES diretores(idDiretor)
);

CREATE TABLE elenco (
	idAtor INT PRIMARY KEY AUTO_INCREMENT,
    nome VARCHAR(100)
);

CREATE TABLE titulo_elenco (
    fkTitulo INT,
    fkElenco INT,
    PRIMARY KEY (fkTitulo, fkElenco),
    CONSTRAINT fk_titulo_elenco_titulo
        FOREIGN KEY (fkTitulo)
        REFERENCES titulo(idTitulo),
    CONSTRAINT fk_titulo_elenco_elenco
        FOREIGN KEY (fkElenco)
        REFERENCES elenco(idAtor)
);

CREATE TABLE genero (
    idGenero INT PRIMARY KEY,
    nome VARCHAR(100)
);

CREATE TABLE review (
    idReview INT PRIMARY KEY AUTO_INCREMENT,
    author VARCHAR(100),
    content VARCHAR(600),
    rating VARCHAR(45),
    fkTitulo INT,
    CONSTRAINT fk_review_titulo
        FOREIGN KEY (fkTitulo)
        REFERENCES titulo(idTitulo)
);

CREATE TABLE titulo_genero (
    fkTitulo INT,
    fkGenero INT,
    PRIMARY KEY (fkTitulo, fkGenero),
    CONSTRAINT fk_titulo_genero_titulo
        FOREIGN KEY (fkTitulo)
        REFERENCES titulo(idTitulo),
    CONSTRAINT fk_titulo_genero_genero
        FOREIGN KEY (fkGenero)
        REFERENCES genero(idGenero)
);

CREATE TABLE tipoLog (
    idLog INT PRIMARY KEY AUTO_INCREMENT,
    tipo VARCHAR(25)
);

CREATE TABLE log_Java (
    id INT PRIMARY KEY AUTO_INCREMENT,
    msg TEXT,
    statusLog VARCHAR(25),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    created_by VARCHAR(50),
    source VARCHAR(50),
    typeLog INT,
    CONSTRAINT fk_log
        FOREIGN KEY (typeLog)
        REFERENCES tipoLog(idLog)
);

CREATE TABLE modificacoes (
    idModificacao INT PRIMARY KEY AUTO_INCREMENT,
    tabela VARCHAR(50) NOT NULL,
    idRegistro INT NOT NULL,
    tipoModificacao VARCHAR(20) NOT NULL,
    dataModificacao TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    usuarioResponsavel VARCHAR(50),
    descricao TEXT
);

CREATE TABLE recuperacaoSenha (
    idRecuperacao INT PRIMARY KEY AUTO_INCREMENT,
    fkUsuario INT NOT NULL,
    token VARCHAR(255) NOT NULL,
    dataCriacao TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    dataExpiracao TIMESTAMP NOT NULL,
    dataUtilizacao TIMESTAMP NULL,

    CONSTRAINT fk_usuario_recuperacao
        FOREIGN KEY (fkUsuario)
        REFERENCES usuario(idUsuario),

    UNIQUE (token)
);


-- tabelas do nicolas...
CREATE TABLE IF NOT EXISTS notification_outbox (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    title_id INT NOT NULL,
    title VARCHAR(200) NOT NULL,
    title_type VARCHAR(20) NOT NULL,
    release_date DATE NULL,
    status VARCHAR(16) NOT NULL DEFAULT 'PENDING',
    attempt_count INT NOT NULL DEFAULT 0,
    next_attempt_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    locked_until DATETIME NULL,
    last_error TEXT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    sent_at TIMESTAMP NULL DEFAULT NULL,
    PRIMARY KEY (id),
    KEY idx_notification_outbox_pending (status, next_attempt_at, id),
    KEY idx_notification_outbox_lease (status, locked_until, id)
) ENGINE=InnoDB;

DROP TRIGGER IF EXISTS trg_titulo_notification_outbox_ai;

CREATE TRIGGER trg_titulo_notification_outbox_ai
AFTER INSERT ON titulo
FOR EACH ROW
INSERT INTO notification_outbox (title_id, title, title_type, release_date)
VALUES (
    NEW.idTitulo,
    COALESCE(NEW.title, CONCAT('Título #', NEW.idTitulo)),
    CASE
        WHEN NEW.episodes IS NOT NULL OR NEW.seasons IS NOT NULL THEN 'Série'
        ELSE 'Filme'
    END,
    NEW.release_date
); 

CREATE TABLE emailAlteracao (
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

INSERT INTO cargo (idCargo, nomeCargo) VALUES
('USER0001', 'Usuário Comum'),
('DATA0001', 'Analista de Dados de Conteúdo'),
('ADMIN001', 'Administrador');

INSERT INTO genero (idGenero, nome) VALUES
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

INSERT INTO tipoLog (tipo) VALUES
	('Sucesso'),
	('Leitura'),
	('Inserção'),
	('Erro'),
	('Info');

