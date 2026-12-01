var tituloModel = require("../models/tituloModel");
var notificationService = require("../services/dashboardNotificationService");
var crypto = require("crypto");

async function sincronizar(req, res) {
    var pagina = req.body.page === undefined ? 1 : Number(req.body.page);
    if (!Number.isInteger(pagina) || pagina < 1) {
        res.status(400).json({ erro: "O campo page deve ser um inteiro positivo." });
        return;
    }

    try {
        var resultado = await tituloModel.sincronizarPopulares(pagina);
        notificationService.notificarEvento({
            eventKey: "catalogo-tmdb:" + crypto.randomBytes(16).toString("hex"),
            tipo: "CATALOGO_ATUALIZADO",
            assunto: "Atualização do catálogo finalizada",
            payload: { "Data e horário": new Date().toLocaleString("pt-BR"), "Títulos processados": resultado.titulosProcessados,
                Resultado: "Sincronização da TMDB concluída", "Situação": "Dados disponíveis na Dashboard" }
        }).catch(function (erroEmail) { console.error("Falha ao enfileirar a notificação de atualização do catálogo.", erroEmail.message); });
        res.json(resultado);
    } catch (erro) {
        console.error("Falha ao sincronizar títulos da TMDB:", erro);
        var status = erro.statusCode || (erro.message.indexOf("Configure ") === 0 ? 503 : 500);
        res.status(status).json({ erro: erro.message });
    }
}

module.exports = {
    sincronizar
};
