var database = require("../database/config");

function listarPorUsuario(idUsuario) {
    var instrucaoSql = `
        SELECT idPreset, nome, colunas, created_at, modified_at
        FROM preset_catalogo
        WHERE fkUsuario = ?
        ORDER BY created_at DESC, idPreset DESC;
    `;

    return database.executar(instrucaoSql, [idUsuario]);
}

function buscarPorId(idUsuario, idPreset) {
    var instrucaoSql = `
        SELECT idPreset, nome, colunas, created_at, modified_at
        FROM preset_catalogo
        WHERE fkUsuario = ? AND idPreset = ?;
    `;

    return database.executar(instrucaoSql, [idUsuario, idPreset]);
}

function cadastrar(idUsuario, nome, colunas) {
    var instrucaoSql = `
        INSERT INTO preset_catalogo (nome, colunas, fkUsuario)
        VALUES (?, ?, ?);
    `;

    return database.executar(instrucaoSql, [nome, JSON.stringify(colunas), idUsuario]);
}

function atualizar(idUsuario, idPreset, nome, colunas) {
    var instrucaoSql = `
        UPDATE preset_catalogo
        SET nome = ?, colunas = ?, modified_at = CURRENT_TIMESTAMP
        WHERE fkUsuario = ? AND idPreset = ?;
    `;

    return database.executar(instrucaoSql, [nome, JSON.stringify(colunas), idUsuario, idPreset]);
}

function deletar(idUsuario, idPreset) {
    var instrucaoSql = `
        DELETE FROM preset_catalogo
        WHERE fkUsuario = ? AND idPreset = ?;
    `;

    return database.executar(instrucaoSql, [idUsuario, idPreset]);
}

function listarTitulos() {
    var instrucaoSql = `
        SELECT
            t.idTitulo,
            t.title,
            GROUP_CONCAT(DISTINCT CONCAT(g.idGenero, ':', g.nome) ORDER BY g.nome SEPARATOR '|') AS genero,
            YEAR(t.release_date) AS ano,
            t.popularity AS popularidade,
            t.vote_average AS avaliacao,
            t.vote_count AS votos,
            t.overview AS sinopse
        FROM titulo t
        LEFT JOIN titulo_genero tg ON tg.fkTitulo = t.idTitulo
        LEFT JOIN genero g ON g.idGenero = tg.fkGenero
        GROUP BY t.idTitulo
        ORDER BY t.title ASC;
    `;

    return database.executar(instrucaoSql);
}

function listarGeneros() {
    var instrucaoSql = `
        SELECT DISTINCT g.idGenero, g.nome
        FROM genero g
        INNER JOIN titulo_genero tg ON tg.fkGenero = g.idGenero
        ORDER BY g.nome ASC;
    `;
    return database.executar(instrucaoSql);
}

function listarTitulosPorIds(ids) {
    if (!Array.isArray(ids) || !ids.length) return Promise.resolve([]);
    return database.executar("SELECT idTitulo FROM titulo WHERE idTitulo IN (" + ids.map(function () { return "?"; }).join(",") + ")", ids);
}

module.exports = {
    listarPorUsuario,
    buscarPorId,
    cadastrar,
    atualizar,
    deletar,
    listarTitulos,
    listarGeneros,
    listarTitulosPorIds
};
