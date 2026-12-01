var model = require("../models/dashboardNotificationModel");
var usuarioModel = require("../models/usuarioModel");
var emailService = require("./emailService");
var execucaoFila = null;
var timerRetry = null;
var filaSolicitada = false;
var workerAgendado = false;

async function processarFila() {
    if (execucaoFila) return execucaoFila;
    execucaoFila = (async function () {
        var pendentes;
        do {
            pendentes = await model.reservarPendentes(20);
            await Promise.all(pendentes.map(async function (item) {
                try {
                    var perfil = await usuarioModel.obterPerfil(item.idUsuario);
                    if (!perfil.length) { await model.concluirEnvio(item.id, false); return; }
                    var payload = typeof item.payload === "string" ? JSON.parse(item.payload) : item.payload;
                    await emailService.enviarNotificacaoDashboard({ email: item.email, nome: perfil[0].nome }, item.assunto, payload);
                    await model.concluirEnvio(item.id, false);
                } catch (erro) {
                    console.error("Falha ao enviar notificação da Dashboard", item.id, erro.message);
                    try { await model.concluirEnvio(item.id, true); } catch (falhaAtualizacao) { console.error("Falha ao atualizar a fila de notificações.", falhaAtualizacao.message); }
                    if (!timerRetry) {
                        var atraso = Math.min(60, Math.pow(2, (item.tentativas || 0) + 1)) * 60 * 1000;
                        timerRetry = setTimeout(function () {
                            timerRetry = null;
                            dispararFilaSemBloquear();
                        }, atraso);
                    }
                }
            }));
        } while (pendentes.length === 20);
    })().finally(function () { execucaoFila = null; });
    return execucaoFila;
}

function dispararFilaSemBloquear() {
    filaSolicitada = true;
    if (workerAgendado) return;
    workerAgendado = true;
    setImmediate(async function () {
        try {
            while (filaSolicitada) {
                filaSolicitada = false;
                await processarFila();
            }
        } catch (erro) { console.error("Falha no processamento da fila de notificações.", erro.message); }
        finally {
            workerAgendado = false;
            if (filaSolicitada) dispararFilaSemBloquear();
        }
    });
}

async function notificarEvento(evento) {
    await model.enfileirarEvento(evento);
    dispararFilaSemBloquear();
}

async function notificarInsights(insights) {
    for (var idx = 0; idx < insights.length; idx += 1) {
        var insight = insights[idx];
        await notificarEvento({
            eventKey: "insight:" + insight.fingerprint,
            tipo: "INSIGHT_NOVO",
            categoria: insight.categoria,
            assunto: "Novo insight: " + insight.titulo,
            payload: { Categoria: insight.categoria, Insight: insight.titulo, Descrição: insight.descricao, Evidências: JSON.stringify(insight.metricas) }
        });
    }
}

function iniciar() {
    var executarComTratamento = function () { processarFila().catch(function (erro) { console.error("Falha ao processar a fila de e-mails.", erro.message); }); };
    setTimeout(executarComTratamento, 5000);
    setInterval(executarComTratamento, 60000);
}

module.exports = { notificarEvento: notificarEvento, notificarInsights: notificarInsights, processarFila: processarFila, iniciar: iniciar };
