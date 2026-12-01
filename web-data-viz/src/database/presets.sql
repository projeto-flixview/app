USE flixview;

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
