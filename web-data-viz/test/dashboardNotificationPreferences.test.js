var test = require("node:test");
var assert = require("node:assert/strict");
var fs = require("node:fs");
var path = require("node:path");
var database = require("../src/database/config");
var notificationModel = require("../src/models/dashboardNotificationModel");
var notificationService = require("../src/services/dashboardNotificationService");
var controller = require("../src/controllers/dashboardController");

var executarReal = database.executar;
var notificarEventoReal = notificationService.notificarEvento;

test.after(function () {
    database.executar = executarReal;
    notificationService.notificarEvento = notificarEventoReal;
});

test("RELATORIO_GERADO enfileira somente para o usuário cuja preferência está habilitada", async function () {
    var inseridos = [];
    database.executar = async function (sql, parametros) {
        if (/SELECT p\.idUsuario/.test(sql)) {
            assert.match(sql, /p\.relatorio_gerado = 1/);
            assert.match(sql, /p\.idUsuario = \?/);
            var habilitada = { 17: true, 18: false }[parametros[0]];
            return habilitada ? [{ idUsuario: parametros[0] }] : [];
        }

        inseridos.push(parametros);
        return { affectedRows: 1 };
    };

    var base = {
        tipo: "RELATORIO_GERADO",
        assunto: "Seu relatório foi gerado com sucesso!",
        payload: {},
        eventKey: "relatorio:321"
    };

    assert.equal(await notificationModel.enfileirarEvento({ ...base, idUsuario: 17 }), 1);
    assert.equal(await notificationModel.enfileirarEvento({ ...base, idUsuario: 18 }), 0);
    assert.equal(inseridos.length, 1);
    assert.equal(inseridos[0][0], 17);
    assert.equal(inseridos[0][4], "Seu relatório foi gerado com sucesso!");
});

test("as preferências individuais continuam filtrando todas as categorias de insights", async function () {
    var inseridos = [];
    var usuariosPorColuna = {
        insight_positivo: [{ idUsuario: 21 }],
        insight_alerta: [{ idUsuario: 22 }],
        insight_risco: [],
        insight_oportunidade: [{ idUsuario: 24 }]
    };

    database.executar = async function (sql, parametros) {
        if (/SELECT p\.idUsuario/.test(sql)) {
            var coluna = Object.keys(usuariosPorColuna).find(function (nome) {
                return sql.indexOf("p." + nome + " = 1") >= 0;
            });
            assert.ok(coluna, "a consulta deve filtrar uma coluna de preferência de insight");
            return usuariosPorColuna[coluna];
        }

        inseridos.push(parametros);
        return { affectedRows: 1 };
    };

    var categorias = ["Positivo", "Alerta", "Risco", "Oportunidade"];
    for (var idx = 0; idx < categorias.length; idx += 1) {
        await notificationModel.enfileirarEvento({
            eventKey: "insight:evento-" + categorias[idx],
            tipo: "INSIGHT_NOVO",
            categoria: categorias[idx],
            assunto: "Novo insight",
            payload: {}
        });
    }

    assert.deepEqual(inseridos.map(function (parametros) { return parametros[0]; }), [21, 22, 24]);
});

test("evento interno de relatório mantém proprietário e assunto esperados", async function () {
    var segredoOriginal = process.env.FLIXVIEW_NOTIFICATION_EVENT_SECRET;
    var eventoRecebido;
    process.env.FLIXVIEW_NOTIFICATION_EVENT_SECRET = "segredo-de-teste";
    notificationService.notificarEvento = async function (evento) { eventoRecebido = evento; };

    var res = {
        statusCode: 200,
        status: function (codigo) { this.statusCode = codigo; return this; },
        json: function (corpo) { this.corpo = corpo; return this; }
    };

    try {
        await controller.receberEventoNotificacao({
            get: function () { return "segredo-de-teste"; },
            body: { tipo: "RELATORIO_GERADO", idUsuario: 31, eventKey: "relatorio:987", nomeRelatorio: "Resumo" }
        }, res);
    } finally {
        if (segredoOriginal === undefined) delete process.env.FLIXVIEW_NOTIFICATION_EVENT_SECRET;
        else process.env.FLIXVIEW_NOTIFICATION_EVENT_SECRET = segredoOriginal;
    }

    assert.equal(res.statusCode, 202);
    assert.equal(eventoRecebido.idUsuario, 31);
    assert.equal(eventoRecebido.assunto, "Seu relatório foi gerado com sucesso!");
});

test("schema e interface usam RELATORIO_GERADO mantendo as categorias ativas", function () {
    var raiz = path.join(__dirname, "..");
    var sql = fs.readFileSync(path.join(raiz, "src/database/script-tabelas.sql"), "utf8");
    var html = fs.readFileSync(path.join(raiz, "public/html/dashboard.html"), "utf8");
    var migracao = fs.readFileSync(path.join(raiz, "src/database/migracao-preferencias-notificacao.sql"), "utf8");
    var model = fs.readFileSync(path.join(raiz, "src/models/dashboardNotificationModel.js"), "utf8");
    var blocoPreferencias = sql.match(/CREATE TABLE IF NOT EXISTS dashboard_notification_preferences \(([\s\S]*?)\n\);/);

    assert.ok(blocoPreferencias);
    assert.match(blocoPreferencias[1], /relatorio_gerado BOOLEAN NOT NULL DEFAULT FALSE/);
    assert.match(blocoPreferencias[1], /catalogo_atualizado/);
    ["insight_positivo", "insight_alerta", "insight_risco", "insight_oportunidade"].forEach(function (nome) {
        assert.match(blocoPreferencias[1], new RegExp(nome));
    });
    assert.doesNotMatch(blocoPreferencias[1], /processamento_concluido|falha_processamento/);
    assert.match(migracao, /COLUMN_NAME = 'relatorio_gerado'/);
    assert.match(migracao, /SET relatorio_gerado = processamento_concluido/);
    assert.match(model, /RELATORIO_GERADO: "relatorio_gerado"/);
    assert.match(model, /p\.\$\{coluna\} = 1/);
    assert.match(html, /data-notification-pref="RELATORIO_GERADO"/);
    assert.doesNotMatch(html, /data-notification-pref="PROCESSAMENTO_CONCLUIDO"/);
});
