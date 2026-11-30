var database = require("../database/config");

var COLUNAS_EVENTO = {
    PROCESSAMENTO_CONCLUIDO: "processamento_concluido",
    FALHA_PROCESSAMENTO: "falha_processamento",
    CATALOGO_ATUALIZADO: "catalogo_atualizado"
};
var COLUNAS_INSIGHT = { Positivo: "insight_positivo", Alerta: "insight_alerta", Risco: "insight_risco", Oportunidade: "insight_oportunidade" };

function obterPreferencias(idUsuario) {
    return database.executar(`SELECT u.email,
        COALESCE(p.processamento_concluido, 0) AS processamento_concluido,
        COALESCE(p.falha_processamento, 0) AS falha_processamento,
        COALESCE(p.catalogo_atualizado, 0) AS catalogo_atualizado,
        COALESCE(p.insight_positivo, 0) AS insight_positivo,
        COALESCE(p.insight_alerta, 0) AS insight_alerta,
        COALESCE(p.insight_risco, 0) AS insight_risco,
        COALESCE(p.insight_oportunidade, 0) AS insight_oportunidade
        FROM usuario u LEFT JOIN dashboard_notification_preferences p ON p.idUsuario = u.idUsuario
        WHERE u.idUsuario = ?`, [idUsuario]).then(function (rows) {
        if (!rows.length) return null;
        var r = rows[0];
        return { email: r.email, eventos: {
            PROCESSAMENTO_CONCLUIDO: Boolean(r.processamento_concluido), FALHA_PROCESSAMENTO: Boolean(r.falha_processamento), CATALOGO_ATUALIZADO: Boolean(r.catalogo_atualizado)
        }, categoriasInsights: { Positivo: Boolean(r.insight_positivo), Alerta: Boolean(r.insight_alerta), Risco: Boolean(r.insight_risco), Oportunidade: Boolean(r.insight_oportunidade) } };
    });
}

function salvarPreferencias(idUsuario, preferencias) {
    var e = preferencias.eventos;
    var i = preferencias.categoriasInsights;
    return database.executar(`INSERT INTO dashboard_notification_preferences
        (idUsuario, processamento_concluido, falha_processamento, catalogo_atualizado, insight_positivo, insight_alerta, insight_risco, insight_oportunidade)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE processamento_concluido = VALUES(processamento_concluido),
        falha_processamento = VALUES(falha_processamento), catalogo_atualizado = VALUES(catalogo_atualizado),
        insight_positivo = VALUES(insight_positivo), insight_alerta = VALUES(insight_alerta),
        insight_risco = VALUES(insight_risco), insight_oportunidade = VALUES(insight_oportunidade)`,
    [idUsuario, e.PROCESSAMENTO_CONCLUIDO, e.FALHA_PROCESSAMENTO, e.CATALOGO_ATUALIZADO,
        i.Positivo, i.Alerta, i.Risco, i.Oportunidade]);
}

async function enfileirarEvento(evento) {
    var coluna = evento.categoria ? COLUNAS_INSIGHT[evento.categoria] : COLUNAS_EVENTO[evento.tipo];
    if (!coluna) return 0;
    var usuarios = await database.executar(`SELECT p.idUsuario FROM dashboard_notification_preferences p
        INNER JOIN usuario u ON u.idUsuario = p.idUsuario WHERE p.${coluna} = 1 AND u.email IS NOT NULL AND u.email <> ''`);
    for (var idx = 0; idx < usuarios.length; idx += 1) {
        await database.executar(`INSERT INTO dashboard_notification_outbox
            (idUsuario, event_key, tipo, categoria, assunto, payload, status)
            VALUES (?, ?, ?, ?, ?, ?, 'PENDENTE')
            ON DUPLICATE KEY UPDATE proxima_tentativa = IF(status = 'FALHA', CURRENT_TIMESTAMP, proxima_tentativa),
                status = IF(status = 'FALHA', 'PENDENTE', status)`,
        [usuarios[idx].idUsuario, evento.eventKey, evento.tipo, evento.categoria || null, evento.assunto, JSON.stringify(evento.payload)]);
    }
    return usuarios.length;
}

async function reservarPendentes(limite) {
    var conexao = await database.obterConexao();
    try {
        await conexao.beginTransaction();
        await conexao.execute(`UPDATE dashboard_notification_outbox SET status = 'PENDENTE'
            WHERE status = 'ENVIANDO' AND criado_em < DATE_SUB(CURRENT_TIMESTAMP, INTERVAL 15 MINUTE)`);
        var [rows] = await conexao.execute(`SELECT o.id, o.idUsuario, o.event_key, o.assunto, o.payload, u.email
            FROM dashboard_notification_outbox o INNER JOIN usuario u ON u.idUsuario = o.idUsuario
            WHERE o.status IN ('PENDENTE','FALHA') AND o.proxima_tentativa <= CURRENT_TIMESTAMP
            ORDER BY o.id LIMIT ? FOR UPDATE SKIP LOCKED`, [limite]);
        if (rows.length) {
            await conexao.query(`UPDATE dashboard_notification_outbox SET status = 'ENVIANDO', tentativas = tentativas + 1 WHERE id IN (${rows.map(function () { return "?"; }).join(",")})`, rows.map(function (r) { return r.id; }));
        }
        await conexao.commit();
        return rows;
    } catch (erro) { await conexao.rollback(); throw erro; }
    finally { conexao.release(); }
}

function concluirEnvio(id, falha) {
    if (falha) return database.executar(`UPDATE dashboard_notification_outbox SET status = 'FALHA',
        proxima_tentativa = DATE_ADD(CURRENT_TIMESTAMP, INTERVAL LEAST(POW(2, tentativas), 60) MINUTE)
        WHERE id = ?`, [id]);
    return database.executar(`UPDATE dashboard_notification_outbox SET status = 'ENVIADO', enviado_em = CURRENT_TIMESTAMP WHERE id = ?`, [id]);
}

module.exports = { obterPreferencias, salvarPreferencias, enfileirarEvento, reservarPendentes, concluirEnvio };
