var test = require("node:test");
var assert = require("node:assert/strict");
var fs = require("node:fs");
var path = require("node:path");
var database = require("../src/database/config");
var relatorioModel = require("../src/models/relatorioModel");
var relatorioService = require("../src/services/relatorioService");
var controller = require("../src/controllers/dashboardController");

var executarReal = database.executar;
var listarModelReal = relatorioModel.listarPorUsuario;
var buscarModelReal = relatorioModel.buscarPorId;
var listarServiceReal = relatorioService.listarPorUsuario;
var obterSnapshotReal = relatorioService.obterSnapshot;
var deletarServiceReal = relatorioService.deletar;

test.after(function () {
    database.executar = executarReal;
    relatorioModel.listarPorUsuario = listarModelReal;
    relatorioModel.buscarPorId = buscarModelReal;
    relatorioService.listarPorUsuario = listarServiceReal;
    relatorioService.obterSnapshot = obterSnapshotReal;
    relatorioService.deletar = deletarServiceReal;
});

test("listagem calcula temSnapshot sem selecionar nem retornar o JSON", async function () {
    var chamadas = [];
    database.executar = async function (sql, parametros) {
        chamadas.push({ sql: sql, parametros: parametros });
        if (/SELECT COUNT/.test(sql)) return [{ total: 2 }];
        return [
            { idRelatorio: 8, nome: "Atual", descricao: null, dataGeracao: "2026-01-02", temSnapshot: 1 },
            { idRelatorio: 3, nome: "Antigo", descricao: "Legado", dataGeracao: "2020-04-05", temSnapshot: 0 }
        ];
    };

    var resultado = await relatorioModel.listarPorUsuario(12, 20, 0);
    assert.equal(chamadas.length, 2);
    assert.deepEqual(chamadas[0].parametros, [12, 20, 0]);
    assert.match(chamadas[0].sql, /snapshot IS NOT NULL\) AS temSnapshot/i);
    assert.doesNotMatch(chamadas[0].sql, /SELECT[^;]*,\s*snapshot\s*(?:,|FROM)/is);
    assert.equal(resultado.relatorios[0].temSnapshot, true);
    assert.equal(resultado.relatorios[1].temSnapshot, false);
    assert.equal(Object.prototype.hasOwnProperty.call(resultado.relatorios[0], "snapshot"), false);
});

test("service retorna apenas metadados e temSnapshot booleano", async function () {
    relatorioModel.listarPorUsuario = async function (idUsuario, limite, deslocamento) {
        assert.deepEqual([idUsuario, limite, deslocamento], [12, 20, 0]);
        return {
            relatorios: [{
                idRelatorio: 8,
                nome: "Atual",
                descricao: null,
                dataGeracao: "2026-01-02",
                temSnapshot: 1,
                snapshot: { conteudo: "não deve sair na listagem" }
            }],
            total: 1
        };
    };

    var resultado = await relatorioService.listarPorUsuario(12, {});
    assert.equal(resultado.relatorios[0].temSnapshot, true);
    assert.deepEqual(Object.keys(resultado.relatorios[0]).sort(), [
        "dataGeracao", "descricao", "idRelatorio", "nome", "temSnapshot"
    ]);
});

test("controller usa o usuário autenticado e inclui temSnapshot na resposta", async function () {
    var argumentos;
    relatorioService.listarPorUsuario = async function (idUsuario, opcoes) {
        argumentos = [idUsuario, opcoes];
        return { relatorios: [{ idRelatorio: 2, temSnapshot: false }], total: 1 };
    };
    var resposta = {
        statusCode: 200,
        status: function (codigo) { this.statusCode = codigo; return this; },
        json: function (corpo) { this.corpo = corpo; return this; }
    };

    await controller.listarRelatorios({
        usuarioAutenticado: { idUsuario: 12 },
        query: { limite: "20", deslocamento: "0" }
    }, resposta);

    assert.equal(resposta.statusCode, 200);
    assert.equal(argumentos[0], 12);
    assert.equal(resposta.corpo.relatorios[0].temSnapshot, false);
});

test("relatório sem snapshot continua com 404 no download e não consulta o catálogo", async function () {
    relatorioModel.buscarPorId = async function (idUsuario, idRelatorio) {
        assert.deepEqual([idUsuario, idRelatorio], [12, 4]);
        return { idRelatorio: 4, nome: "Antigo", snapshot: null };
    };
    var resposta = {
        statusCode: 200,
        status: function (codigo) { this.statusCode = codigo; return this; },
        json: function (corpo) { this.corpo = corpo; return this; }
    };

    await controller.regenerarRelatorioPdf({
        usuarioAutenticado: { idUsuario: 12 },
        params: { id: "4" }
    }, resposta);

    assert.equal(resposta.statusCode, 404);
    assert.match(resposta.corpo.erro, /n.o encontrado/i);
});

test("consultar e excluir continuam filtrados pelo proprietário no Model", async function () {
    relatorioModel.buscarPorId = buscarModelReal;
    var chamadas = [];
    database.executar = async function (sql, parametros) {
        chamadas.push({ sql: sql, parametros: parametros });
        return sql.trim().startsWith("DELETE") ? { affectedRows: 0 } : [];
    };

    await relatorioModel.buscarPorId(19, 4);
    await relatorioModel.deletar(19, 4);

    assert.match(chamadas[0].sql, /WHERE idUsuario = \? AND idRelatorio = \?/);
    assert.match(chamadas[1].sql, /WHERE idUsuario = \? AND idRelatorio = \?/);
    assert.deepEqual(chamadas.map(function (chamada) { return chamada.parametros; }), [[19, 4], [19, 4]]);
});

test("controller exclui usando somente o usuário autenticado", async function () {
    var argumentos;
    relatorioService.deletar = async function (idUsuario, idRelatorio) {
        argumentos = [idUsuario, idRelatorio];
        return { affectedRows: 0 };
    };
    var resposta = {
        statusCode: 200,
        status: function (codigo) { this.statusCode = codigo; return this; },
        json: function (corpo) { this.corpo = corpo; return this; }
    };

    await controller.excluirRelatorio({
        usuarioAutenticado: { idUsuario: 19 },
        params: { id: "4" },
        body: { idUsuario: 73 }
    }, resposta);

    assert.deepEqual(argumentos, [19, "4"]);
    assert.equal(resposta.statusCode, 404);
});

test("frontend oculta o download sem snapshot, informa a indisponibilidade e mantém exclusão", function () {
    var script = fs.readFileSync(path.join(__dirname, "../public/js/dashboard-relatorios.js"), "utf8");
    assert.match(script, /relatorio\.temSnapshot\s*\?/);
    assert.match(script, /PDF indisponível para este relatório antigo/);
    assert.match(script, /class="relatorio-excluir"/);
    assert.match(script, /relatoriosAnterior/);
    assert.match(script, /relatoriosProxima/);
});
