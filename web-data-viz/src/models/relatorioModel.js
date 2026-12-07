var database = require("../database/config");

function listarPorUsuario(idUsuario, limite, deslocamento) {
    return Promise.all([
        database.executar(`
            SELECT idRelatorio, nome, descricao, dataGeracao,
                (snapshot IS NOT NULL) AS temSnapshot
            FROM relatorio
            WHERE idUsuario = ?
            ORDER BY dataGeracao DESC, idRelatorio DESC
            LIMIT ? OFFSET ?;
        `, [idUsuario, limite, deslocamento]),
        database.executar(`
            SELECT COUNT(*) AS total
            FROM relatorio
            WHERE idUsuario = ?;
        `, [idUsuario])
    ]).then(function (resultados) {
        var relatorios = resultados[0].map(function (relatorio) {
            return {
                idRelatorio: relatorio.idRelatorio,
                nome: relatorio.nome,
                descricao: relatorio.descricao,
                dataGeracao: relatorio.dataGeracao,
                temSnapshot: Boolean(relatorio.temSnapshot)
            };
        });

        return { relatorios: relatorios, total: Number(resultados[1][0].total) };
    });
}

function buscarPorId(idUsuario, idRelatorio) {
    return database.executar(`
        SELECT idRelatorio, nome, descricao, snapshot, dataGeracao
        FROM relatorio
        WHERE idUsuario = ? AND idRelatorio = ?;
    `, [idUsuario, idRelatorio]).then(function (relatorios) {
        return relatorios.length ? relatorios[0] : null;
    });
}

function cadastrar(idUsuario, nome, descricao, snapshot) {
    return database.executar(`
        INSERT INTO relatorio (nome, descricao, snapshot, idUsuario)
        VALUES (?, ?, ?, ?);
    `, [nome, descricao, JSON.stringify(snapshot), idUsuario]);
}

function deletar(idUsuario, idRelatorio) {
    return database.executar(`
        DELETE FROM relatorio
        WHERE idUsuario = ? AND idRelatorio = ?;
    `, [idUsuario, idRelatorio]);
}

module.exports = {
    listarPorUsuario: listarPorUsuario,
    buscarPorId: buscarPorId,
    cadastrar: cadastrar,
    deletar: deletar
};
