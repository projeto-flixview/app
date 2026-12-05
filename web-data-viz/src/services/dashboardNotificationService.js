
var model = require("../models/dashboardNotificationModel");

async function notificarEvento(evento) {
    await model.enfileirarEvento(evento);
}

async function notificarInsights(insights) {
    for (var idx = 0; idx < insights.length; idx += 1) {
        var insight = insights[idx];

        await notificarEvento({
            eventKey: "insight:" + insight.fingerprint,
            tipo: "INSIGHT_NOVO",
            categoria: insight.categoria,
            assunto: "Novo insight: " + insight.titulo,
            payload: {
                Categoria: insight.categoria,
                Insight: insight.titulo,
                Descrição: insight.descricao,
                Evidências: JSON.stringify(insight.metricas)
            }
        });
    }
}

module.exports = {
    notificarEvento: notificarEvento,
    notificarInsights: notificarInsights
};
