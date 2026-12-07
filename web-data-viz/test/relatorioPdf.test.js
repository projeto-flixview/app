var test = require("node:test");
var assert = require("node:assert/strict");
var dashboardModel = require("../src/models/dashboardModel");
var relatorioModel = require("../src/models/relatorioModel");
var relatorioService = require("../src/services/relatorioService");
var notificationService = require("../src/services/dashboardNotificationService");
var notificationModel = require("../src/models/dashboardNotificationModel");
var controller = require("../src/controllers/dashboardController");
var pdfService = require("../src/services/relatorioPdfService");

var obterCatalogoReal = dashboardModel.obterCatalogo;
var cadastrarReal = relatorioService.cadastrar;
var obterSnapshotReal = relatorioService.obterSnapshot;
var executarReal = require("../src/database/config").executar;
var notificarEventoReal = notificationService.notificarEvento;

test("snapshot preserves the original instant and PDF date is independent of server timezone", async function () {
    var analytics = require("../src/services/dashboardAnalyticsService");
    var instanteOriginal = new Date("2024-01-02T03:04:05.000Z");
    var snapshot = pdfService.criarSnapshot(
        analytics.analisar([], {}),
        "Data est\u00e1vel",
        null,
        instanteOriginal
    );
    assert.equal(snapshot.dataGeracao, "2024-01-02T03:04:05.000Z");

    var fusoOriginal = process.env.TZ;
    var pdfUtc;
    var pdfHonolulu;
    try {
        process.env.TZ = "UTC";
        pdfUtc = await pdfService.gerar(snapshot);
        process.env.TZ = "Pacific/Honolulu";
        pdfHonolulu = await pdfService.gerar(snapshot);
    } finally {
        if (fusoOriginal === undefined) delete process.env.TZ;
        else process.env.TZ = fusoOriginal;
    }

    var dataExibidaHex = Buffer.from("02/01/2024, 00:04:05", "ascii")
        .toString("hex");
    assert.match(pdfUtc.toString("latin1"), new RegExp(dataExibidaHex, "i"));
    assert.match(pdfHonolulu.toString("latin1"), new RegExp(dataExibidaHex, "i"));
});

function respostaMock() {
    return {
        statusCode: 200,
        headers: {},
        status: function (codigo) { this.statusCode = codigo; return this; },
        set: function (nome, valor) {
            if (typeof nome === "object") Object.assign(this.headers, nome);
            else this.headers[nome] = valor;
            return this;
        },
        json: function (dados) { this.body = dados; return this; },
        send: function (dados) { this.body = dados; return this; },
        destroy: function (erro) { this.erro = erro; return this; }
    };
}

test.after(function () {
    dashboardModel.obterCatalogo = obterCatalogoReal;
    relatorioService.cadastrar = cadastrarReal;
    relatorioService.obterSnapshot = obterSnapshotReal;
    notificationService.notificarEvento = notificarEventoReal;
    require("../src/database/config").executar = executarReal;
});

test("gera PDF em memória a partir de snapshot", async function () {
    var analytics = require("../src/services/dashboardAnalyticsService");
    var resultado = analytics.analisar([], {});
    var snapshot = pdfService.criarSnapshot(resultado, "Teste", "Descrição", new Date("2026-12-06T12:00:00Z"));
    var pdf = await pdfService.gerar(snapshot);
    assert.ok(Buffer.isBuffer(pdf));
    assert.equal(pdf.subarray(0, 5).toString("ascii"), "%PDF-");
});

test("salva snapshot na geração inicial e envia PDF com headers", async function () {
    var eventoEnfileirado;
    notificationService.notificarEvento = async function (evento) { eventoEnfileirado = evento; };
    dashboardModel.obterCatalogo = async function () {
        return [{ idTitulo: 1, title: "Novo título", release_date: "2026-01-01", popularity: 90, vote_average: 8, vote_count: 10, generos: "1:Drama" }];
    };
    relatorioService.cadastrar = async function (idUsuario, dados, snapshot) {
        relatorioService.registroTeste = { idUsuario: idUsuario, dados: dados, snapshot: snapshot };
        return { insertId: 42 };
    };
    var req = { usuarioAutenticado: { idUsuario: 17 }, body: { nome: "Meu relatório / 2026", descricao: "Resumo" } };
    var res = respostaMock();

    await controller.gerarRelatorioPdf(req, res);

    assert.equal(res.statusCode, 200);
    assert.equal(res.headers["Content-Type"], "application/pdf");
    assert.equal(res.headers["Content-Disposition"], "attachment; filename=\"Meu_relatorio_2026.pdf\"");
    assert.equal(res.headers["Content-Length"], String(res.body.length));
    assert.equal(res.headers["Cache-Control"], "no-store");
    assert.equal(res.headers["X-Relatorio-Id"], "42");
    assert.equal(res.body.subarray(0, 5).toString("ascii"), "%PDF-");
    assert.equal(relatorioService.registroTeste.idUsuario, 17);
    assert.equal(relatorioService.registroTeste.snapshot.indicadores.quantidadeTitulos, 1);
    assert.match(relatorioService.registroTeste.snapshot.dataGeracao, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    assert.deepEqual(relatorioService.registroTeste.snapshot.porGenero[0].genero, "Drama");
    assert.equal(eventoEnfileirado.eventKey, "relatorio:42");
    assert.equal(eventoEnfileirado.tipo, "RELATORIO_GERADO");
    assert.equal(eventoEnfileirado.idUsuario, 17);
    assert.equal(eventoEnfileirado.assunto, "Seu relatório foi gerado com sucesso!");
    assert.match(eventoEnfileirado.payload.Disponibilidade, /disponível na Dashboard/);
    assert.match(eventoEnfileirado.payload["Acessar relatórios"], /dashboard\.html#relatorios$/);
});

test("falha no enfileiramento não invalida a geração nem o registro", async function () {
    dashboardModel.obterCatalogo = async function () { return []; };
    relatorioService.cadastrar = async function () { return { insertId: 43 }; };
    notificationService.notificarEvento = async function () { throw new Error("outbox indisponível"); };
    var res = respostaMock();
    var erroOriginal = console.error;
    console.error = function () {};
    try {
        await controller.gerarRelatorioPdf({
            usuarioAutenticado: { idUsuario: 17 },
            body: { nome: "Com notificação indisponível" }
        }, res);
    } finally {
        console.error = erroOriginal;
    }
    assert.equal(res.statusCode, 200);
    assert.equal(res.headers["Content-Type"], "application/pdf");
    assert.equal(res.headers["X-Relatorio-Id"], "43");
    assert.equal(res.body.subarray(0, 5).toString("ascii"), "%PDF-");
});

test("outbox respeita preferência de relatório habilitada e desabilitada", async function () {
    var db = require("../src/database/config");
    var chamadas = [];
    db.executar = async function (sql, parametros) {
        chamadas.push({ sql: sql, parametros: parametros });
        return chamadas.length === 1 ? notificationModel.usuariosTeste : { affectedRows: 1 };
    };
    var evento = {
        eventKey: "relatorio:88",
        tipo: "RELATORIO_GERADO",
        idUsuario: 17,
        assunto: "Seu relatório foi gerado com sucesso!",
        payload: { Disponibilidade: "Seu relatório está disponível na Dashboard." }
    };

    notificationModel.usuariosTeste = [{ idUsuario: 17 }];
    var contagemHabilitada = await notificationModel.enfileirarEvento(evento);
    assert.equal(contagemHabilitada, 1);
    assert.match(chamadas[0].sql, /p\.relatorio_gerado = 1/);
    assert.match(chamadas[0].sql, /p\.idUsuario = \?/);
    assert.deepEqual(chamadas[0].parametros, [17]);
    assert.match(chamadas[1].sql, /INSERT INTO dashboard_notification_outbox/);

    chamadas.length = 0;
    notificationModel.usuariosTeste = [];
    var contagemDesabilitada = await notificationModel.enfileirarEvento(evento);
    assert.equal(contagemDesabilitada, 0);
    assert.equal(chamadas.length, 1);
});

test("regenera exclusivamente pelo snapshot sem consultar catálogo nem cadastrar novo registro", async function () {
    var snapshot = {
        nome: "Histórico original",
        descricao: "Versão antiga",
        dataGeracao: "2024-01-02T03:04:05.000Z",
        indicadores: { quantidadeTitulos: 3, notaMedia: 7.25, popularidadeMedia: 12, totalAvaliacoes: 9 },
        porGenero: [{ genero: "Drama antigo", quantidadeTitulos: 3, titulosAvaliados: 2, mediaAvaliacao: 7.25 }],
        insights: [{ titulo: "Insight antigo", descricao: "Conteúdo original" }]
    };
    var dadosOriginais = JSON.stringify(snapshot);
    dashboardModel.obterCatalogo = async function () { throw new Error("catálogo não deve ser consultado"); };
    relatorioService.cadastrar = async function () { throw new Error("não deve cadastrar novamente"); };
    relatorioService.obterSnapshot = async function (idUsuario, idRelatorio) {
        assert.equal(idUsuario, 17);
        assert.equal(idRelatorio, "42");
        return { relatorio: { nome: "Histórico original" }, snapshot: snapshot };
    };
    var pdf = await pdfService.gerar(snapshot);
    var res = respostaMock();
    await controller.regenerarRelatorioPdf({ usuarioAutenticado: { idUsuario: 17 }, params: { id: "42" } }, res);

    assert.equal(res.statusCode, 200);
    assert.equal(res.headers["Content-Type"], "application/pdf");
    assert.equal(res.headers["Content-Disposition"], "attachment; filename=\"Historico_original.pdf\"");
    assert.equal(res.headers["Content-Length"], String(res.body.length));
    assert.equal(res.headers["Cache-Control"], "no-store");
    assert.equal(res.body.subarray(0, 5).toString("ascii"), "%PDF-");
    var textoPdf = res.body.toString("latin1");
    assert.match(textoPdf, /616d6120616e7469676f/i);
    assert.match(textoPdf, /496e736967687420616e7469676f/i);
    assert.match(textoPdf, /372e3235/i);
    assert.match(textoPdf, /30322f30312f323032342c2030303a30343a3035/i);
    assert.equal(JSON.stringify(snapshot), dadosOriginais);
    assert.ok(pdf.length > 0);
});

test("snapshot modelar usa consultas parametrizadas com escopo de proprietário", async function () {
    var db = require("../src/database/config");
    var chamadas = [];
    db.executar = async function (sql, parametros) {
        chamadas.push({ sql: sql, parametros: parametros });
        return { insertId: 5 };
    };
    var snapshot = { nome: "A", dataGeracao: "2026-01-01T00:00:00.000Z", indicadores: {}, porGenero: [], insights: [] };
    await relatorioModel.cadastrar(9, "A", null, snapshot);
    assert.deepEqual(JSON.parse(chamadas[0].parametros[2]), snapshot);
    assert.match(chamadas[0].sql, /snapshot/);
    assert.deepEqual(chamadas[0].parametros, ["A", null, JSON.stringify(snapshot), 9]);
});

test("relatório inexistente ou de outro usuário resulta em 404", async function () {
    relatorioService.obterSnapshot = async function (idUsuario) {
        assert.equal(idUsuario, 22);
        return null;
    };
    var res = respostaMock();
    await controller.regenerarRelatorioPdf({ usuarioAutenticado: { idUsuario: 22 }, params: { id: "42" } }, res);
    assert.equal(res.statusCode, 404);
    assert.deepEqual(res.body, { erro: "Relatório não encontrado." });
});

test("falha na geração inicial não cadastra snapshot incompleto", async function () {
    dashboardModel.obterCatalogo = async function () { throw new Error("falha analítica"); };
    var chamadasCadastro = 0;
    relatorioService.cadastrar = async function () { chamadasCadastro += 1; return { insertId: 1 }; };
    var res = respostaMock();
    var erroOriginal = console.error;
    console.error = function () {};
    try {
        await controller.gerarRelatorioPdf({ usuarioAutenticado: { idUsuario: 17 }, body: { nome: "Falha" } }, res);
    } finally {
        console.error = erroOriginal;
    }
    assert.equal(res.statusCode, 500);
    assert.equal(chamadasCadastro, 0);
});
