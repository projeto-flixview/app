var database = require("../database/config");

function buscarPorId(idTitulo) {

    var instrucaoSql = ` SELECT t.idTitulo, t.title, t.original_title, t.original_language, t.overview, t.popularity, t.poster_path,
            t.release_date, t.vote_average, t.vote_count, t.duration, t.episodes,  t.seasons,
            ( SELECT GROUP_CONCAT(DISTINCT g.nome SEPARATOR ', ') FROM titulo_genero tg INNER JOIN genero g ON tg.fkGenero = g.idGenero WHERE tg.fkTitulo = t.idTitulo ) AS generos,
            ( SELECT GROUP_CONCAT(DISTINCT d.nome SEPARATOR ', ') FROM titulo_diretores td INNER JOIN diretores d ON td.fkDiretor = d.idDiretor WHERE td.fkTitulo = t.idTitulo ) AS diretores,
            ( SELECT GROUP_CONCAT(DISTINCT e.nome SEPARATOR ', ') FROM titulo_elenco te INNER JOIN elenco e ON te.fkElenco = e.idAtor WHERE te.fkTitulo = t.idTitulo ) AS elenco
        FROM titulo t WHERE t.idTitulo = ?; `;

    return database.executar(instrucaoSql, [idTitulo]);
}

function buscarReviews(idTitulo) {

    var instrucaoSql = `SELECT idReview, author, content, rating FROM review WHERE fkTitulo = ? ORDER BY RAND() LIMIT 10;`;

    return database.executar(instrucaoSql, [idTitulo]);
}

function buscarSemelhantes(idTitulo) {

    var instrucaoSql = `
        SELECT t.idTitulo, t.title, t.poster_path, t.release_date, t.vote_average, COUNT(DISTINCT tg.fkGenero) AS generosEmComum FROM titulo t INNER JOIN titulo_genero tg ON tg.fkTitulo = t.idTitulo

        WHERE t.idTitulo <> ?
          AND tg.fkGenero IN (
              SELECT fkGenero
              FROM titulo_genero
              WHERE fkTitulo = ?
          )

        GROUP BY
            t.idTitulo,
            t.title,
            t.poster_path,
            t.release_date,
            t.vote_average

        ORDER BY generosEmComum DESC, RAND()
        LIMIT 30;
    `;

    return database.executar(instrucaoSql, [idTitulo, idTitulo]);
}

module.exports = {
    buscarPorId,
    buscarReviews,
    buscarSemelhantes
};
