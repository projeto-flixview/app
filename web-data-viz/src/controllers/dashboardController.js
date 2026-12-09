var dashboardModel = require("../models/dashboardModel");
var analyticsService = require("../services/dashboardAnalyticsService");
var notificationModel = require("../models/dashboardNotificationModel");
var notificationService = require("../services/dashboardNotificationService");
var relatorioService = require("../services/relatorioService");
var relatorioPdfService = require("../services/relatorioPdfService");
var crypto = require("crypto");

function erroParametro(mensagem) {
    var erro = new Error(mensagem);
    erro.status = 400;
    return erro;
}

function opcionalNumero(valor, nome, regras) {
    if (valor === undefined || valor === null || valor === "") return null;

    var numero = Number(valor);

    if (!Number.isFinite(numero) ||
        (regras.inteiro && !Number.isInteger(numero)) ||
        numero < regras.min ||
        numero > regras.max) {
        throw erroParametro("Parâmetro " + nome + " inválido.");
    }

    return numero;
}

function normalizarFiltros(entrada) {
    entrada = entrada && typeof entrada === "object" && !Array.isArray(entrada)
        ? entrada
        : {};

    var filtros = {
        generoId: opcionalNumero(entrada.generoId, "generoId", {
            inteiro: true, min: 1, max: 2147483647
        }),
        anoInicio: opcionalNumero(entrada.anoInicio, "anoInicio", {
            inteiro: true, min: 1800, max: 9999
        }),
        anoFim: opcionalNumero(entrada.anoFim, "anoFim", {
            inteiro: true, min: 1800, max: 9999
        }),
        avaliacaoMin: opcionalNumero(entrada.avaliacaoMin, "avaliacaoMin", {
            min: 0, max: 10
        }),
        avaliacaoMax: opcionalNumero(entrada.avaliacaoMax, "avaliacaoMax", {
            min: 0, max: 10
        }),
        popularidadeMin: opcionalNumero(entrada.popularidadeMin, "popularidadeMin", {
            min: 0, max: 1000000000000
        }),
        popularidadeMax: opcionalNumero(entrada.popularidadeMax, "popularidadeMax", {
            min: 0, max: 1000000000000
        }),
        tituloIds: []
    };

    if (entrada.generoIds !== undefined) {
        if (!Array.isArray(entrada.generoIds) || entrada.generoIds.length > 100) {
            throw erroParametro("Parâmetro generoIds inválido.");
        }
        var idsUnicos = Array.from(new Set(entrada.generoIds.map(function (id) {
            return opcionalNumero(id, "generoIds", { inteiro: true, min: 1, max: 2147483647 });
        })));
        if (idsUnicos.some(function (id) { return id === null; })) throw erroParametro("Parâmetro generoIds inválido.");
        filtros.generoIds = idsUnicos;
        filtros.generoId = null;
    }

    if (entrada.tituloIds !== undefined) {
        if (!Array.isArray(entrada.tituloIds) || entrada.tituloIds.length > 1000) throw erroParametro("Parâmetro tituloIds inválido.");
        filtros.tituloIds = Array.from(new Set(entrada.tituloIds.map(function (id) { return opcionalNumero(id, "tituloIds", { inteiro: true, min: 1, max: 2147483647 }); })));
        if (filtros.tituloIds.some(function (id) { return id === null; }) || filtros.tituloIds.length !== entrada.tituloIds.length) throw erroParametro("Parâmetro tituloIds inválido.");
    }

    [["anoInicio", "anoFim"], ["avaliacaoMin", "avaliacaoMax"], ["popularidadeMin", "popularidadeMax"]].forEach(function (par) {
        if (filtros[par[0]] !== null &&
            filtros[par[1]] !== null &&
            filtros[par[0]] > filtros[par[1]]) {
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
        return res.status(500).json({
            erro: "Não foi possível carregar as opções de filtro."
        });
    }
}

async function analisar(req, res) {
    try {
        var filtros = normalizarFiltros(req.body && req.body.filtros);
        var idsGenero = Array.isArray(filtros.generoIds) ? filtros.generoIds : (filtros.generoId === null ? [] : [filtros.generoId]);
        if (idsGenero.length) {
            var generosEncontrados = await dashboardModel.listarGenerosPorIds(idsGenero);
            var generosValidos = new Set(generosEncontrados.map(function (item) { return Number(item.idGenero); }));
            if (idsGenero.some(function (id) { return !generosValidos.has(Number(id)); })) {
                return res.status(400).json({ erro: "Um ou mais gêneros não existem no catálogo." });
            }
        }
        if (filtros.tituloIds.length) {
            var titulosEncontrados = await dashboardModel.listarTitulosPorIds(filtros.tituloIds);
            var titulosValidos = new Set(titulosEncontrados.map(function (item) { return Number(item.idTitulo); }));
            if (filtros.tituloIds.some(function (id) { return !titulosValidos.has(Number(id)); })) return res.status(400).json({ erro: "Um ou mais títulos não existem no catálogo." });
        }
        var rows = await dashboardModel.obterCatalogo(filtros);
        var resultado = analyticsService.analisar(rows, filtros);

        return res.status(200).json(resultado);
    } catch (erro) {
        if (erro.status === 400) {
            return res.status(400).json({ erro: erro.message });
        }

        console.error("Falha ao calcular a Dashboard analítica:", erro);
        return res.status(500).json({
            erro: "Não foi possível calcular os indicadores do catálogo."
        });
    }
}

async function reviews(req, res) {
    var limite = Number(req.query.limite === undefined ? 30 : req.query.limite);
    var deslocamento = Number(req.query.deslocamento === undefined ? 0 : req.query.deslocamento);

    if (!Number.isInteger(limite) || limite < 1 || limite > 100 ||
        !Number.isInteger(deslocamento) || deslocamento < 0 || deslocamento > 1000000) {
        return res.status(400).json({ erro: "Paginação de reviews inválida." });
    }

    var busca = typeof req.query.busca === "string" ? req.query.busca.trim() : "";

    if (busca.length > 200) {
        return res.status(400).json({
            erro: "A busca de reviews deve ter até 200 caracteres."
        });
    }

    try {
        var rows = await dashboardModel.listarReviews(limite, deslocamento, busca);

        return res.status(200).json({
            reviews: rows,
            limite: limite,
            deslocamento: deslocamento,
            temMais: rows.length === limite
        });
    } catch (erro) {
        console.error("Falha ao consultar reviews:", erro);
        return res.status(500).json({
            erro: "Não foi possível carregar as reviews."
        });
    }
}

async function buscar(req, res) {
    var termo = typeof req.query.q === "string" ? req.query.q.trim() : "";

    if (termo.length < 2 || termo.length > 100) {
        return res.status(400).json({
            erro: "Informe de 2 a 100 caracteres para pesquisar."
        });
    }

    try {
        return res.status(200).json(await dashboardModel.buscarConteudo(termo));
    } catch (erro) {
        console.error("Falha na busca geral da Dashboard:", erro);
        return res.status(500).json({
            erro: "Não foi possível pesquisar o catálogo, reviews e insights."
        });
    }
}

async function identificarInsights(req, res) {
    try {
        var filtros = normalizarFiltros(req.body && req.body.filtros);
        if (filtros.tituloIds.length) {
            var titulosEncontrados = await dashboardModel.listarTitulosPorIds(filtros.tituloIds);
            var titulosValidos = new Set(titulosEncontrados.map(function (item) { return Number(item.idTitulo); }));
            if (filtros.tituloIds.some(function (id) { return !titulosValidos.has(Number(id)); })) {
                return res.status(400).json({ erro: "Um ou mais títulos não existem no catálogo." });
            }
        }
        var rows = await dashboardModel.obterCatalogo(filtros);
        var resultado = analyticsService.analisar(rows, filtros);
        var novosInsights = await dashboardModel.salvarInsights(
            resultado.scopeHash,
            resultado.insights
        );

        if (novosInsights.length) {
            notificationService.notificarInsights(novosInsights).catch(function (erroEmail) {
                console.error("Falha ao enfileirar e-mails de insights.", erroEmail.message);
            });
        }

        return res.status(200).json(resultado);
    } catch (erro) {
        console.error("Falha ao identificar insights do catálogo:", erro);
        return res.status(500).json({
            erro: "Não foi possível atualizar os insights do catálogo."
        });
    }
}

async function preferenciasNotificacao(req, res) {
    try {
        var prefs = await notificationModel.obterPreferencias(
            req.usuarioAutenticado.idUsuario
        );

        if (!prefs) {
            return res.status(404).json({ erro: "Usuário não encontrado." });
        }

        return res.status(200).json(prefs);
    } catch (erro) {
        console.error("Falha ao obter preferências de notificação:", erro);
        return res.status(500).json({
            erro: "Não foi possível carregar as preferências de e-mail."
        });
    }
}

async function atualizarPreferenciasNotificacao(req, res) {
    var body = req.body || {};
    var eventos = body.eventos || {};
    var categorias = body.categoriasInsights || {};

    var nomesEventos = ["RELATORIO_GERADO", "CATALOGO_ATUALIZADO"];
    var nomesCategorias = analyticsService.CATEGORIAS;

    if (!eventos || !categorias ||
        typeof eventos !== "object" || Array.isArray(eventos) ||
        typeof categorias !== "object" || Array.isArray(categorias) ||
        nomesEventos.some(function (nome) {
            return typeof eventos[nome] !== "boolean";
        }) ||
        nomesCategorias.some(function (nome) {
            return typeof categorias[nome] !== "boolean";
        })) {
        return res.status(400).json({
            erro: "Informe uma preferência booleana para cada evento e categoria."
        });
    }

    try {
        await notificationModel.salvarPreferencias(
            req.usuarioAutenticado.idUsuario,
            {
                eventos: eventos,
                categoriasInsights: categorias
            }
        );

        return res.status(200).json({ mensagem: "Preferências salvas." });
    } catch (erro) {
        console.error("Falha ao salvar preferências de notificação:", erro);
        return res.status(500).json({
            erro: "Não foi possível salvar as preferências de e-mail."
        });
    }
}

function textoEvento(valor, maximo) {
    if (typeof valor !== "string") return "";

    return valor
        .replace(
            /(password|senha|token|secret|credential|authorization)\s*[:=]\s*\S+/gi,
            "$1=[redigido]"
        )
        .replace(/[\u0000-\u001F\u007F]/g, " ")
        .slice(0, maximo);
}

async function receberEventoNotificacao(req, res) {
    var segredo = process.env.FLIXVIEW_NOTIFICATION_EVENT_SECRET || "";
    var recebido = req.get("X-FlixView-Event-Secret") || "";

    if (!segredo ||
        Buffer.byteLength(segredo) !== Buffer.byteLength(recebido) ||
        !crypto.timingSafeEqual(Buffer.from(segredo), Buffer.from(recebido))) {
        return res.status(401).json({
            erro: "Credencial de integração inválida."
        });
    }

    var dados = req.body || {};
    var tipos = ["RELATORIO_GERADO", "CATALOGO_ATUALIZADO"];

    if (tipos.indexOf(dados.tipo) < 0 ||
        typeof dados.eventKey !== "string" ||
        !/^[A-Za-z0-9._:-]{8,191}$/.test(dados.eventKey)) {
        return res.status(400).json({
            erro: "Tipo de evento ou identificador inválido."
        });
    }

    if (dados.tipo === "RELATORIO_GERADO" &&
        (!Number.isSafeInteger(dados.idUsuario) || dados.idUsuario < 1)) {
        return res.status(400).json({
            erro: "Informe o usuário responsável pela geração do relatério."
        });
    }

    var payload = {};
    var assunto;

    if (dados.tipo === "RELATORIO_GERADO") {
        assunto = "Seu relatório foi gerado com sucesso!";

        payload = {
            "Relat\u00f3rio": textoEvento(dados.nomeRelatorio, 150) || "Relat\u00f3rio da Dashboard",
            "Data e horário": textoEvento(dados.dataHora, 80),
            Disponibilidade: "Acesse a seção de relatérios da Dashboard para visualizar e baixar o arquivo."
        };
    } else {
        assunto = "Atualização do catálogo finalizada";

        payload = {
            "Data e horário": textoEvento(dados.dataHora, 80),
            "Títulos afetados": Number.isSafeInteger(dados.titulosAfetados) &&
                dados.titulosAfetados >= 0
                ? dados.titulosAfetados
                : "Não informado",
            Resultado: textoEvento(dados.resultado, 200),
            "Situação": textoEvento(dados.situacao, 160)
        };
    }

    try {
        await notificationService.notificarEvento({
            eventKey: dados.eventKey,
            tipo: dados.tipo,
            idUsuario: dados.tipo === "RELATORIO_GERADO"
                ? dados.idUsuario
                : undefined,
            assunto: assunto,
            payload: payload
        });

        return res.status(202).json({
            recebido: true,
            eventKey: dados.eventKey
        });
    } catch (erro) {
        console.error("Falha ao enfileirar evento de notificação:", erro.message);

        return res.status(503).json({
            erro: "Evento recebido, mas não foi possível enfileirar as notificações."
        });
    }
}

async function historico(req, res) {
    var categoria = req.query.categoria || "";
    var status = req.query.status || "";
    var ordem = req.query.ordem || "desc";
    var dataInicio = req.query.dataInicio || "";
    var dataFim = req.query.dataFim || "";
    var limite = Number(req.query.limite || 100);

    if (categoria && analyticsService.CATEGORIAS.indexOf(categoria) === -1) {
        return res.status(400).json({ erro: "Categoria de insight inválida." });
    }

    if (status && ["ATIVO", "RESOLVIDO"].indexOf(status) === -1) {
        return res.status(400).json({ erro: "Status do insight inválido." });
    }

    var dataValida = function (valor) {
        if (!valor) return true;
        if (!/^\d{4}-\d{2}-\d{2}$/.test(valor)) return false;

        var data = new Date(valor + "T00:00:00Z");

        return !isNaN(data.getTime()) &&
            data.toISOString().slice(0, 10) === valor;
    };

    if (!dataValida(dataInicio) ||
        !dataValida(dataFim) ||
        (dataInicio && dataFim && dataInicio > dataFim)) {
        return res.status(400).json({
            erro: "Período de identificação inválido."
        });
    }

    if (["asc", "desc"].indexOf(ordem) === -1 ||
        !Number.isInteger(limite) ||
        limite < 1 ||
        limite > 200) {
        return res.status(400).json({
            erro: "Parâmetros de consulta do histórico inválidos."
        });
    }

    try {
        var registros = await dashboardModel.listarHistorico({
            categoria: categoria,
            status: status,
            dataInicio: dataInicio,
            dataFim: dataFim,
            ordem: ordem,
            limite: limite
        });

        registros.forEach(function (registro) {
            if (typeof registro.metricas === "string") {
                try {
                    registro.metricas = JSON.parse(registro.metricas);
                } catch (erro) {
                    registro.metricas = {};
                }
            }
        });

        return res.status(200).json({ insights: registros });
    } catch (erro) {
        console.error("Falha ao consultar histórico de insights:", erro);
        return res.status(500).json({
            erro: "Não foi possível carregar o histórico de insights."
        });
    }
}

async function listarRelatorios(req, res) {
    try {
        var resultado = await relatorioService.listarPorUsuario(
            req.usuarioAutenticado.idUsuario,
            { limite: req.query.limite, deslocamento: req.query.deslocamento }
        );
        return res.status(200).json(resultado);
    } catch (erro) {
        if (erro.status === 400) return res.status(400).json({ erro: erro.message });
        console.error("Falha ao listar relatérios do usuário:", erro);
        return res.status(500).json({ erro: "Não foi possível carregar os relatérios." });
    }
}

async function buscarRelatorio(req, res) {
    try {
        var relatorio = await relatorioService.buscarPorId(
            req.usuarioAutenticado.idUsuario,
            req.params.id
        );
        if (!relatorio) return res.status(404).json({ erro: "Relatério não encontrado." });
        return res.status(200).json(relatorio);
    } catch (erro) {
        if (erro.status === 400) return res.status(400).json({ erro: erro.message });
        console.error("Falha ao consultar relatério:", erro);
        return res.status(500).json({ erro: "Não foi possível carregar o relatério." });
    }
}

async function excluirRelatorio(req, res) {
    try {
        var resultado = await relatorioService.deletar(
            req.usuarioAutenticado.idUsuario,
            req.params.id
        );
        if (!resultado.affectedRows) return res.status(404).json({ erro: "Relatério não encontrado." });
        return res.status(200).json({ mensagem: "Relatério excluído." });
    } catch (erro) {
        if (erro.status === 400) return res.status(400).json({ erro: erro.message });
        console.error("Falha ao excluir relatério:", erro);
        return res.status(500).json({ erro: "Não foi possível excluir o relatério." });
    }
}

function nomeArquivoSeguro(nome) {
    var base = String(nome || "relatorio")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^A-Za-z0-9_-]+/g, "_")
        .replace(/^_+|_+$/g, "")
        .slice(0, 80);
    return (base || "relatorio") + ".pdf";
}

function linkAreaRelatorios() {
    var rota = "/html/dashboard.html#relatorios";
    var base = process.env.APP_BASE_URL;
    if (typeof base !== "string" || !base.trim()) return rota;
    try {
        var urlBase = new URL(base.trim());
        if (urlBase.protocol !== "http:" && urlBase.protocol !== "https:") return rota;
        return new URL(rota, urlBase.origin).toString();
    } catch (erro) {
        return rota;
    }
}

async function gerarRelatorioPdf(req, res) {
    var dados = req.body;
    if (!dados || typeof dados !== "object" || Array.isArray(dados)) {
        return res.status(400).json({ erro: "Informe os dados do relatério." });
    }

    var nome = typeof dados.nome === "string" ? dados.nome.trim() : "";
    var descricao = dados.descricao === undefined || dados.descricao === null
        ? null
        : dados.descricao;
    if (!nome || nome.length > 100 ||
        (descricao !== null && (typeof descricao !== "string" || descricao.length > 255))) {
        return res.status(400).json({ erro: "Nome ou descrição do relatério inválidos." });
    }

    try {
        var filtros = normalizarFiltros(dados.filtros);
        var rows = await dashboardModel.obterCatalogo(filtros);
        var analise = analyticsService.analisar(rows, filtros);
        var dataGeracao = new Date();
        var snapshot = relatorioPdfService.criarSnapshot(analise, nome, descricao, dataGeracao);
        var pdf = await relatorioPdfService.gerar(snapshot);

        // O histórico só � gravado depois que o PDF foi produzido por completo.
        var registro = await relatorioService.cadastrar(req.usuarioAutenticado.idUsuario, {
            nome: nome,
            descricao: descricao
        }, snapshot);

        try {
            await notificationService.notificarEvento({
                eventKey: "relatorio:" + registro.insertId,
                tipo: "RELATORIO_GERADO",
                idUsuario: req.usuarioAutenticado.idUsuario,
                assunto: "Seu relatório foi gerado com sucesso!",
                payload: {
                    "Relatório": nome,
                    "Disponibilidade": "Seu relatório está disponível na Dashboard.",
                    "Acessar relatórios": linkAreaRelatorios()
                }
            });
        } catch (erroNotificacao) {
            console.error("Falha ao enfileirar notificação de relatório:", erroNotificacao.message);
        }

        res.status(200);
        res.set({
            "Content-Type": "application/pdf",
            "Content-Disposition": "attachment; filename=\"" + nomeArquivoSeguro(nome) + "\"",
            "Content-Length": String(pdf.length),
            "Cache-Control": "no-store"
        });
        res.set("X-Relatorio-Id", String(registro.insertId));
        return res.send(pdf);
    } catch (erro) {
        if (erro.status === 400) return res.status(400).json({ erro: erro.message });
        console.error("Falha ao gerar relatério PDF:", erro);
        if (res.headersSent) return res.destroy(erro);
        return res.status(500).json({ erro: "Não foi possível gerar o relatério PDF." });
    }
}

async function regenerarRelatorioPdf(req, res) {
    try {
        var obtido = await relatorioService.obterSnapshot(
            req.usuarioAutenticado.idUsuario,
            req.params.id
        );
        if (!obtido) return res.status(404).json({ erro: "Relat\u00f3rio n\u00e3o encontrado." });

        var pdf = await relatorioPdfService.gerar(obtido.snapshot);
        res.status(200);
        res.set({
            "Content-Type": "application/pdf",
            "Content-Disposition": "attachment; filename=\"" + nomeArquivoSeguro(obtido.relatorio.nome) + "\"",
            "Content-Length": String(pdf.length),
            "Cache-Control": "no-store"
        });
        return res.send(pdf);
    } catch (erro) {
        if (erro.status === 400) return res.status(400).json({ erro: erro.message });
        console.error("Falha ao regenerar relat\u00f3rio PDF:", erro);
        if (res.headersSent) return res.destroy(erro);
        return res.status(500).json({ erro: "N\u00e3o foi poss\u00edvel regenerar o relat\u00f3rio PDF." });
    }
}

module.exports = {
    normalizarFiltros,
    opcoes,
    analisar,
    reviews,
    buscar,
    identificarInsights,
    historico,
    preferenciasNotificacao,
    atualizarPreferenciasNotificacao,
    receberEventoNotificacao,
    listarRelatorios,
    buscarRelatorio,
    excluirRelatorio,
    gerarRelatorioPdf,
    regenerarRelatorioPdf
};
