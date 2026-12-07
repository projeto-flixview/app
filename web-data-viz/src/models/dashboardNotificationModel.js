var database = require("../database/config");

var COLUNAS_EVENTO = {
    RELATORIO_GERADO: "relatorio_gerado",
    CATALOGO_ATUALIZADO: "catalogo_atualizado"
};

var COLUNAS_INSIGHT = {
    Positivo: "insight_positivo",
    Alerta: "insight_alerta",
    Risco: "insight_risco",
    Oportunidade: "insight_oportunidade"
};

function obterPreferencias(idUsuario) {
    return database.executar(`SELECT u.email,
        COALESCE(p.relatorio_gerado, 0) AS relatorio_gerado,
        COALESCE(p.catalogo_atualizado, 0) AS catalogo_atualizado,
        COALESCE(p.insight_positivo, 0) AS insight_positivo,
        COALESCE(p.insight_alerta, 0) AS insight_alerta,
        COALESCE(p.insight_risco, 0) AS insight_risco,
        COALESCE(p.insight_oportunidade, 0) AS insight_oportunidade
        FROM usuario u
        LEFT JOIN dashboard_notification_preferences p ON p.idUsuario = u.idUsuario
        WHERE u.idUsuario = ?`, [idUsuario]).then(function (rows) {
        if (!rows.length) return null;

        var r = rows[0];

        return {
            email: r.email,
            eventos: {
                RELATORIO_GERADO: Boolean(r.relatorio_gerado),
                CATALOGO_ATUALIZADO: Boolean(r.catalogo_atualizado)
            },
            categoriasInsights: {
                Positivo: Boolean(r.insight_positivo),
                Alerta: Boolean(r.insight_alerta),
                Risco: Boolean(r.insight_risco),
                Oportunidade: Boolean(r.insight_oportunidade)
            }
        };
    });
}

function salvarPreferencias(idUsuario, preferencias) {
    var e = preferencias.eventos;
    var i = preferencias.categoriasInsights;

    return database.executar(`INSERT INTO dashboard_notification_preferences
        (idUsuario, relatorio_gerado, catalogo_atualizado,
        insight_positivo, insight_alerta, insight_risco, insight_oportunidade)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE
        relatorio_gerado = VALUES(relatorio_gerado),
        catalogo_atualizado = VALUES(catalogo_atualizado),
        insight_positivo = VALUES(insight_positivo),
        insight_alerta = VALUES(insight_alerta),
        insight_risco = VALUES(insight_risco),
        insight_oportunidade = VALUES(insight_oportunidade)`,
        [
            idUsuario,
            e.RELATORIO_GERADO,
            e.CATALOGO_ATUALIZADO,
            i.Positivo,
            i.Alerta,
            i.Risco,
            i.Oportunidade
        ]);
}

async function enfileirarEvento(evento) {
    var coluna = evento.categoria
        ? COLUNAS_INSIGHT[evento.categoria]
        : COLUNAS_EVENTO[evento.tipo];

    if (!coluna) return 0;

    var consulta = `SELECT p.idUsuario
        FROM dashboard_notification_preferences p
        INNER JOIN usuario u ON u.idUsuario = p.idUsuario
        WHERE p.${coluna} = 1
        AND u.email IS NOT NULL
        AND u.email <> ''`;

    var parametros = [];

    if (evento.tipo === "RELATORIO_GERADO") {
        if (!Number.isSafeInteger(evento.idUsuario) || evento.idUsuario < 1) {
            throw new Error("O evento de relatório exige um idUsuario válido.");
        }

        consulta += " AND p.idUsuario = ?";
        parametros.push(evento.idUsuario);
    }

    var usuarios = await database.executar(consulta, parametros);

    for (var idx = 0; idx < usuarios.length; idx += 1) {
    await database.executar(`INSERT INTO dashboard_notification_outbox
        (idUsuario, event_key, tipo, categoria, assunto, payload, status)
        VALUES (?, ?, ?, ?, ?, ?, 'PENDENTE')
        ON DUPLICATE KEY UPDATE
        proxima_tentativa = IF(status = 'FALHA', CURRENT_TIMESTAMP, proxima_tentativa),
        tentativas = IF(status = 'FALHA', 0, tentativas),
        status = IF(status = 'FALHA', 'PENDENTE', status)`,
        [
            usuarios[idx].idUsuario,
            evento.eventKey,
            evento.tipo,
            evento.categoria || null,
            evento.assunto,
            JSON.stringify(evento.payload)
        ]);
}

    return usuarios.length;
}

module.exports = {
    obterPreferencias,
    salvarPreferencias,
    enfileirarEvento
};
