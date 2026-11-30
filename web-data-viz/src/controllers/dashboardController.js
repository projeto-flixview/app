var dashboardModel = require("../models/dashboardModel");
var analyticsService = require("../services/dashboardAnalyticsService");
var notificationModel = require("../models/dashboardNotificationModel");
var notificationService = require("../services/dashboardNotificationService");
var crypto = require("crypto");

function erroParametro(mensagem) {
    var erro = new Error(mensagem);
    erro.status = 400;
    return erro;
}

function opcionalNumero(valor, nome, regras) {
    if (valor === undefined || valor === null || valor === "") return null;
    var numero = Number(valor);
    if (!Number.isFinite(numero) || (regras.inteiro && !Number.isInteger(numero)) || numero < regras.min || numero > regras.max) {
        throw erroParametro("Parâmetro " + nome + " inválido.");
    }
    return numero;
}

function normalizarFiltros(entrada) {
    entrada = entrada && typeof entrada === "object" && !Array.isArray(entrada) ? entrada : {};
    var filtros = {
        generoId: opcionalNumero(entrada.generoId, "generoId", { inteiro: true, min: 1, max: 2147483647 }),
        anoInicio: opcionalNumero(entrada.anoInicio, "anoInicio", { inteiro: true, min: 1800, max: 9999 }),
        anoFim: opcionalNumero(entrada.anoFim, "anoFim", { inteiro: true, min: 1800, max: 9999 }),
        avaliacaoMin: opcionalNumero(entrada.avaliacaoMin, "avaliacaoMin", { min: 0, max: 10 }),
        avaliacaoMax: opcionalNumero(entrada.avaliacaoMax, "avaliacaoMax", { min: 0, max: 10 }),
        popularidadeMin: opcionalNumero(entrada.popularidadeMin, "popularidadeMin", { min: 0, max: 1000000000000 }),
        popularidadeMax: opcionalNumero(entrada.popularidadeMax, "popularidadeMax", { min: 0, max: 1000000000000 })
    };
    [["anoInicio", "anoFim"], ["avaliacaoMin", "avaliacaoMax"], ["popularidadeMin", "popularidadeMax"]].forEach(function (par) {
        if (filtros[par[0]] !== null && filtros[par[1]] !== null && filtros[par[0]] > filtros[par[1]]) {
            throw erroParametro(par[0] + " não pode ser maior que " + par[1] + ".");
        }
    });
    return filtros;
}

async function opcoes(req, res) {
    try {
        return res.status(200).json(await dashboardModel.obterOpcoesFiltros());
    } catch (erro) {
        console.error("Falha ao carregar filtros da Dashboard:", erro);
        return res.status(500).json({ erro: "Não foi possível carregar as opções de filtro." });
    }
}

async function analisar(req, res) {
    try {
        var filtros = normalizarFiltros(req.body && req.body.filtros);
        var rows = await dashboardModel.obterCatalogo(filtros);
        var resultado = analyticsService.analisar(rows, filtros);
        return res.status(200).json(resultado);
    } catch (erro) {
        if (erro.status === 400) return res.status(400).json({ erro: erro.message });
        console.error("Falha ao calcular a Dashboard analítica:", erro);
        return res.status(500).json({ erro: "Não foi possível calcular os indicadores do catálogo." });
    }
}

async function reviews(req, res) {
    var limite = Number(req.query.limite === undefined ? 30 : req.query.limite);
    var deslocamento = Number(req.query.deslocamento === undefined ? 0 : req.query.deslocamento);
    if (!Number.isInteger(limite) || limite < 1 || limite > 100 || !Number.isInteger(deslocamento) || deslocamento < 0 || deslocamento > 1000000) {
        return res.status(400).json({ erro: "Paginação de reviews inválida." });
    }
    var busca = typeof req.query.busca === "string" ? req.query.busca.trim() : "";
    if (busca.length > 200) return res.status(400).json({ erro: "A busca de reviews deve ter até 200 caracteres." });
    try {
        var rows = await dashboardModel.listarReviews(limite, deslocamento, busca);
        return res.status(200).json({ reviews: rows, limite: limite, deslocamento: deslocamento, temMais: rows.length === limite });
    } catch (erro) {
        console.error("Falha ao consultar reviews:", erro);
        return res.status(500).json({ erro: "Não foi possível carregar as reviews." });
    }
}

async function buscar(req, res) {
    var termo = typeof req.query.q === "string" ? req.query.q.trim() : "";
    if (termo.length < 2 || termo.length > 100) return res.status(400).json({ erro: "Informe de 2 a 100 caracteres para pesquisar." });
    try { return res.status(200).json(await dashboardModel.buscarConteudo(termo)); }
    catch (erro) {
        console.error("Falha na busca geral da Dashboard:", erro);
        return res.status(500).json({ erro: "Não foi possível pesquisar o catálogo, reviews e insights." });
    }
}

async function identificarInsights(req, res) {
    try {
        var filtros = normalizarFiltros({});
        var rows = await dashboardModel.obterCatalogo(filtros);
        var resultado = analyticsService.analisar(rows, filtros);
        var novosInsights = await dashboardModel.salvarInsights(resultado.scopeHash, resultado.insights);
        if (novosInsights.length) notificationService.notificarInsights(novosInsights).catch(function (erroEmail) { console.error("Falha ao enfileirar e-mails de insights.", erroEmail.message); });
        return res.status(200).json(resultado);
    } catch (erro) {
        console.error("Falha ao identificar insights do catálogo:", erro);
        return res.status(500).json({ erro: "Não foi possível atualizar os insights do catálogo." });
    }
}

async function preferenciasNotificacao(req, res) {
    try {
        var prefs = await notificationModel.obterPreferencias(req.usuarioAutenticado.idUsuario);
        if (!prefs) return res.status(404).json({ erro: "Usuário não encontrado." });
        return res.status(200).json(prefs);
    } catch (erro) {
        console.error("Falha ao obter preferências de notificação:", erro);
        return res.status(500).json({ erro: "Não foi possível carregar as preferências de e-mail." });
    }
}

async function atualizarPreferenciasNotificacao(req, res) {
    var body = req.body || {};
    var eventos = body.eventos || {};
    var categorias = body.categoriasInsights || {};
    var nomesEventos = ["PROCESSAMENTO_CONCLUIDO", "FALHA_PROCESSAMENTO", "CATALOGO_ATUALIZADO"];
    var nomesCategorias = analyticsService.CATEGORIAS;
    if (!eventos || !categorias || typeof eventos !== "object" || typeof categorias !== "object" ||
        nomesEventos.some(function (nome) { return typeof eventos[nome] !== "boolean"; }) ||
        nomesCategorias.some(function (nome) { return typeof categorias[nome] !== "boolean"; })) {
        return res.status(400).json({ erro: "Informe uma preferência booleana para cada evento e categoria." });
    }
    try {
        await notificationModel.salvarPreferencias(req.usuarioAutenticado.idUsuario, { eventos: eventos, categoriasInsights: categorias });
        return res.status(200).json({ mensagem: "Preferências salvas." });
    } catch (erro) {
        console.error("Falha ao salvar preferências de notificação:", erro);
        return res.status(500).json({ erro: "Não foi possível salvar as preferências de e-mail." });
    }
}

function textoEvento(valor, maximo) {
    if (typeof valor !== "string") return "";
    return valor.replace(/(password|senha|token|secret|credential|authorization)\s*[:=]\s*\S+/gi, "$1=[redigido]").slice(0, maximo);
}

async function receberEventoNotificacao(req, res) {
    var segredo = process.env.FLIXVIEW_NOTIFICATION_EVENT_SECRET || "";
    var recebido = req.get("X-FlixView-Event-Secret") || "";
    if (!segredo || Buffer.byteLength(segredo) !== Buffer.byteLength(recebido) || !crypto.timingSafeEqual(Buffer.from(segredo), Buffer.from(recebido))) {
        return res.status(401).json({ erro: "Credencial de integração inválida." });
    }
    var dados = req.body || {};
    var tipos = ["PROCESSAMENTO_CONCLUIDO", "FALHA_PROCESSAMENTO", "CATALOGO_ATUALIZADO"];
    if (tipos.indexOf(dados.tipo) < 0 || typeof dados.eventKey !== "string" || !/^[A-Za-z0-9._:-]{8,191}$/.test(dados.eventKey)) {
        return res.status(400).json({ erro: "Tipo de evento ou identificador inválido." });
    }
    var payload = {};
    var assunto;
    if (dados.tipo === "PROCESSAMENTO_CONCLUIDO") {
        assunto = "Processamento do catálogo concluído";
        payload = { "Data e horário": textoEvento(dados.dataHora, 80), Resultado: textoEvento(dados.resultado, 200),
            "Registros inseridos": Number.isSafeInteger(dados.inseridos) && dados.inseridos >= 0 ? dados.inseridos : "Não informado",
            "Registros atualizados": Number.isSafeInteger(dados.atualizados) && dados.atualizados >= 0 ? dados.atualizados : "Não informado",
            "Registros processados": Number.isSafeInteger(dados.processados) && dados.processados >= 0 ? dados.processados : "Não informado" };
    } else if (dados.tipo === "FALHA_PROCESSAMENTO") {
        assunto = "Falha no processamento de dados";
        payload = { "Data e horário": textoEvento(dados.dataHora, 80), Etapa: textoEvento(dados.etapa, 120),
            Erro: textoEvento(dados.erro, 500), Situação: textoEvento(dados.situacao, 160) };
    } else {
        assunto = "Atualização do catálogo finalizada";
        payload = { "Data e horário": textoEvento(dados.dataHora, 80),
            "Títulos afetados": Number.isSafeInteger(dados.titulosAfetados) && dados.titulosAfetados >= 0 ? dados.titulosAfetados : "Não informado",
            Resultado: textoEvento(dados.resultado, 200), Situação: textoEvento(dados.situacao, 160) };
    }
    try {
        await notificationService.notificarEvento({ eventKey: dados.eventKey, tipo: dados.tipo, assunto: assunto, payload: payload });
        return res.status(202).json({ recebido: true, eventKey: dados.eventKey });
    } catch (erro) {
        console.error("Falha ao enfileirar evento de notificação:", erro.message);
        return res.status(503).json({ erro: "Evento recebido, mas não foi possível enfileirar as notificações." });
    }
}

async function historico(req, res) {
    var categoria = req.query.categoria || "";
    var status = req.query.status || "";
    var ordem = req.query.ordem || "desc";
    var dataInicio = req.query.dataInicio || "";
    var dataFim = req.query.dataFim || "";
    var limite = Number(req.query.limite || 100);
    if (categoria && analyticsService.CATEGORIAS.indexOf(categoria) === -1) return res.status(400).json({ erro: "Categoria de insight inválida." });
    if (status && ["ATIVO", "RESOLVIDO"].indexOf(status) === -1) return res.status(400).json({ erro: "Status do insight inválido." });
    var dataValida = function (valor) {
        if (!valor) return true;
        if (!/^\d{4}-\d{2}-\d{2}$/.test(valor)) return false;
        var data = new Date(valor + "T00:00:00Z");
        return !isNaN(data.getTime()) && data.toISOString().slice(0, 10) === valor;
    };
    if (!dataValida(dataInicio) || !dataValida(dataFim) || (dataInicio && dataFim && dataInicio > dataFim)) return res.status(400).json({ erro: "Período de identificação inválido." });
    if (["asc", "desc"].indexOf(ordem) === -1 || !Number.isInteger(limite) || limite < 1 || limite > 200) {
        return res.status(400).json({ erro: "Parâmetros de consulta do histórico inválidos." });
    }
    try {
        var registros = await dashboardModel.listarHistorico({ categoria: categoria, status: status, dataInicio: dataInicio, dataFim: dataFim, ordem: ordem, limite: limite });
        registros.forEach(function (registro) {
            if (typeof registro.metricas === "string") {
                try { registro.metricas = JSON.parse(registro.metricas); } catch (erro) { registro.metricas = {}; }
            }
        });
        return res.status(200).json({ insights: registros });
    } catch (erro) {
        console.error("Falha ao consultar histórico de insights:", erro);
        return res.status(500).json({ erro: "Não foi possível carregar o histórico de insights." });
    }
}

module.exports = { normalizarFiltros, opcoes, analisar, reviews, buscar, identificarInsights, historico, preferenciasNotificacao, atualizarPreferenciasNotificacao, receberEventoNotificacao };
