var database = require("../database/config");

function obterCatalogo(filtros) {
    var sql = `
        SELECT t.idTitulo, t.title, t.release_date, t.popularity, t.vote_average, t.vote_count,
               GROUP_CONCAT(DISTINCT CONCAT(g.idGenero, ':', g.nome) ORDER BY g.nome SEPARATOR '|') AS generos
        FROM titulo t
        LEFT JOIN titulo_genero tg ON tg.fkTitulo = t.idTitulo
        LEFT JOIN genero g ON g.idGenero = tg.fkGenero
        WHERE 1 = 1`;
    var parametros = [];

    if (Array.isArray(filtros.tituloIds) && filtros.tituloIds.length) {
        sql += " AND t.idTitulo IN (" + filtros.tituloIds.map(function () { return "?"; }).join(",") + ")";
        parametros.push.apply(parametros, filtros.tituloIds);
    }

    if (Array.isArray(filtros.generoIds) && filtros.generoIds.length) {
        var idsGeneros = filtros.generoIds;
        sql += ` AND EXISTS (
            SELECT 1 FROM titulo_genero tg2
            WHERE tg2.fkTitulo = t.idTitulo AND tg2.fkGenero IN (${idsGeneros.map(function () { return "?"; }).join(",")})
        )`;
        parametros.push.apply(parametros, idsGeneros);
    } else if (filtros.generoId !== null) {
        sql += ` AND EXISTS (
            SELECT 1 FROM titulo_genero tg2
            WHERE tg2.fkTitulo = t.idTitulo AND tg2.fkGenero = ?
        )`;
        parametros.push(filtros.generoId);
    }
    if (filtros.anoInicio !== null) {
        sql += " AND YEAR(t.release_date) >= ?";
        parametros.push(filtros.anoInicio);
    }
    if (filtros.anoFim !== null) {
        sql += " AND YEAR(t.release_date) <= ?";
        parametros.push(filtros.anoFim);
    }
    if (filtros.avaliacaoMin !== null) {
        sql += " AND t.vote_average >= ?";
        parametros.push(filtros.avaliacaoMin);
    }
    if (filtros.avaliacaoMax !== null) {
        sql += " AND t.vote_average <= ?";
        parametros.push(filtros.avaliacaoMax);
    }
    if (filtros.popularidadeMin !== null) {
        sql += " AND t.popularity >= ?";
        parametros.push(filtros.popularidadeMin);
    }
    if (filtros.popularidadeMax !== null) {
        sql += " AND t.popularity <= ?";
        parametros.push(filtros.popularidadeMax);
    }

    sql += " GROUP BY t.idTitulo ORDER BY t.title ASC";
    return database.executar(sql, parametros);
}

function obterOpcoesFiltros() {
    return Promise.all([
        database.executar(`
            SELECT DISTINCT g.idGenero, g.nome
            FROM genero g
            INNER JOIN titulo_genero tg ON tg.fkGenero = g.idGenero
            ORDER BY g.nome ASC
        `),
        database.executar(`
            SELECT DISTINCT YEAR(release_date) AS ano
            FROM titulo
            WHERE release_date IS NOT NULL
            ORDER BY ano DESC
        `)
    ]).then(function (resultados) {
        return { generos: resultados[0], anos: resultados[1].map(function (item) { return item.ano; }) };
    });
}

function listarGenerosPorIds(ids) {
    if (!Array.isArray(ids) || !ids.length) return Promise.resolve([]);
    return database.executar("SELECT idGenero FROM genero WHERE idGenero IN (" + ids.map(function () { return "?"; }).join(",") + ")", ids);
}

function listarTitulosPorIds(ids) {
    if (!Array.isArray(ids) || !ids.length) return Promise.resolve([]);
    return database.executar("SELECT idTitulo FROM titulo WHERE idTitulo IN (" + ids.map(function () { return "?"; }).join(",") + ")", ids);
}

function listarReviews(limite, deslocamento, busca) {
    var sql = `
        SELECT r.idReview, r.author, r.content, r.rating, r.fkTitulo, t.title AS titulo
        FROM review r
        INNER JOIN titulo t ON t.idTitulo = r.fkTitulo
        WHERE 1 = 1`;
    var parametros = [];
    if (busca) {
        sql += " AND t.title LIKE ?";
        parametros.push("%" + busca + "%");
    }
    sql += " ORDER BY r.idReview DESC LIMIT ? OFFSET ?";
    parametros.push(limite, deslocamento);
    return database.executar(sql, parametros);
}

function buscarConteudo(termo) {
    var like = "%" + termo + "%";
    return Promise.all([
        database.executar(`SELECT t.idTitulo, t.title AS titulo, t.release_date AS ano,
            GROUP_CONCAT(DISTINCT g.nome ORDER BY g.nome SEPARATOR ', ') AS generos
            FROM titulo t LEFT JOIN titulo_genero tg ON tg.fkTitulo = t.idTitulo
            LEFT JOIN genero g ON g.idGenero = tg.fkGenero
            WHERE t.title LIKE ? OR t.original_title LIKE ? OR g.nome LIKE ?
            GROUP BY t.idTitulo ORDER BY t.title LIMIT 8`, [like, like, like]),
        database.executar(`SELECT r.idReview, r.author, r.content, r.rating, t.title AS titulo
            FROM review r INNER JOIN titulo t ON t.idTitulo = r.fkTitulo
            WHERE t.title LIKE ? OR r.author LIKE ? OR r.content LIKE ?
            ORDER BY r.idReview DESC LIMIT 8`, [like, like, like]),
        database.executar(`SELECT idInsight, categoria, titulo, descricao, status, identificado_em
            FROM dashboard_insight_historico
            WHERE titulo LIKE ? OR descricao LIKE ? OR categoria LIKE ?
            ORDER BY identificado_em DESC LIMIT 8`, [like, like, like])
    ]).then(function (resultados) { return { titulos: resultados[0], reviews: resultados[1], insights: resultados[2] }; });
}

async function salvarInsights(scopeHash, insights) {
    var conexao = await database.obterConexao();
    var novos = [];
    try {
        await conexao.beginTransaction();
        var fingerprints = insights.map(function (insight) { return insight.fingerprint; });
        if (fingerprints.length) {
            var encontrados = await conexao.execute(`SELECT fingerprint FROM dashboard_insight_historico WHERE fingerprint IN (${fingerprints.map(function () { return "?"; }).join(",")})`, fingerprints);
            var existentes = new Set(encontrados[0].map(function (item) { return item.fingerprint; }));
            novos = insights.filter(function (insight) { return !existentes.has(insight.fingerprint); });
        }
        if (fingerprints.length) {
            var marcadores = fingerprints.map(function () { return "?"; }).join(", ");
            await conexao.execute(`
                UPDATE dashboard_insight_historico
                SET status = 'RESOLVIDO', resolvido_em = CURRENT_TIMESTAMP
                WHERE scope_hash = ? AND status = 'ATIVO' AND fingerprint NOT IN (${marcadores})
            `, [scopeHash].concat(fingerprints));
        } else {
            await conexao.execute(`
                UPDATE dashboard_insight_historico
                SET status = 'RESOLVIDO', resolvido_em = CURRENT_TIMESTAMP
                WHERE scope_hash = ? AND status = 'ATIVO'
            `, [scopeHash]);
        }

        for (var i = 0; i < insights.length; i += 1) {
            var insight = insights[i];
            await conexao.execute(`
                INSERT INTO dashboard_insight_historico
                    (fingerprint, scope_hash, categoria, titulo, descricao, metricas, status,
                     identificado_em, atualizado_em, resolvido_em)
                VALUES (?, ?, ?, ?, ?, ?, 'ATIVO', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, NULL)
                ON DUPLICATE KEY UPDATE
                    categoria = VALUES(categoria), titulo = VALUES(titulo),
                    descricao = VALUES(descricao), metricas = VALUES(metricas),
                    status = 'ATIVO', atualizado_em = CURRENT_TIMESTAMP, resolvido_em = NULL
            `, [insight.fingerprint, scopeHash, insight.categoria, insight.titulo,
                insight.descricao, JSON.stringify(insight.metricas)]);
        }
        await conexao.commit();
        return novos;
    } catch (erro) {
        await conexao.rollback();
        throw erro;
    } finally {
        conexao.release();
    }
}

function listarHistorico(filtros) {
    var sql = `
        SELECT idInsight, categoria, titulo, descricao, metricas, status,
               identificado_em, atualizado_em, resolvido_em
        FROM dashboard_insight_historico WHERE 1 = 1`;
    var parametros = [];
    if (filtros.categoria) { sql += " AND categoria = ?"; parametros.push(filtros.categoria); }
    if (filtros.status) { sql += " AND status = ?"; parametros.push(filtros.status); }
    if (filtros.dataInicio) { sql += " AND identificado_em >= ?"; parametros.push(filtros.dataInicio + " 00:00:00"); }
    if (filtros.dataFim) { sql += " AND identificado_em < DATE_ADD(?, INTERVAL 1 DAY)"; parametros.push(filtros.dataFim); }
    sql += " ORDER BY identificado_em " + (filtros.ordem === "asc" ? "ASC" : "DESC") + ", idInsight " + (filtros.ordem === "asc" ? "ASC" : "DESC") + " LIMIT ?";
    parametros.push(filtros.limite);
    return database.executar(sql, parametros);
}

module.exports = { obterCatalogo, obterOpcoesFiltros, listarGenerosPorIds, listarTitulosPorIds, listarReviews, buscarConteudo, salvarInsights, listarHistorico };
