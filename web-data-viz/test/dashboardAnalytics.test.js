var test = require("node:test");
var assert = require("node:assert/strict");
var analytics = require("../src/services/dashboardAnalyticsService");
var dashboardController = require("../src/controllers/dashboardController");

function linhasCatalogo() {
    return [
        { idTitulo: 1, title: "A", release_date: "2022-01-01", popularity: "100.00", vote_average: "9.0", vote_count: 10, generos: "1:Drama" },
        { idTitulo: 2, title: "B", release_date: "2021-01-01", popularity: "100.00", vote_average: "4.0", vote_count: 2, generos: "2:Thriller" },
        { idTitulo: 3, title: "C", release_date: "2020-01-01", popularity: "10.00", vote_average: "8.0", vote_count: 1, generos: "1:Drama" },
        { idTitulo: 4, title: "D", release_date: null, popularity: "5.00", vote_average: "2.0", vote_count: 0, generos: null },
        { idTitulo: 5, title: "E", release_date: null, popularity: null, vote_average: null, vote_count: null, generos: null }
    ];
}

test("calcula os indicadores ignorando valores incompletos de modo consistente", function () {
    var resultado = analytics.analisar(linhasCatalogo(), {});
    assert.equal(resultado.indicadores.quantidadeTitulos, 5);
    assert.equal(resultado.indicadores.notaMedia, 7);
    assert.equal(resultado.indicadores.popularidadeMedia, 53.75);
    assert.equal(resultado.indicadores.totalAvaliacoes, 13);
    assert.equal(resultado.quadrantes.limites.popularidade, 100);
    assert.equal(resultado.quadrantes.limites.avaliacao, 8);
    assert.equal(resultado.quadrantes.quantidadeTitulosValidos, 3);
});

test("usa os mesmos quadrantes na tabela e no conjunto de pontos", function () {
    var resultado = analytics.analisar(linhasCatalogo(), {});
    var ponto = resultado.quadrantes.pontos.find(function (item) { return item.idTitulo === 2; });
    var linha = resultado.titulosAtencao.find(function (item) { return item.idTitulo === 2; });
    assert.equal(ponto.codigoQuadrante, "POPULAR_AVALIACAO_BAIXA");
    assert.equal(ponto.categoriaEstrategica, linha.categoriaEstrategica);
    assert.equal(resultado.titulosAtencao.find(function (item) { return item.idTitulo === 4; }).codigoQuadrante, "DADOS_INSUFICIENTES");
});

test("gera insights somente para condições encontradas e não preenche categoria vazia", function () {
    var resultado = analytics.analisar(linhasCatalogo(), {});
    assert.equal(resultado.insights.some(function (item) { return item.categoria === "Risco"; }), false);
    assert.equal(resultado.insights.some(function (item) { return item.tipo === "GENEROS_BEM_AVALIADOS_COM_PRESENCA"; }), true);
    var novoRecorte = analytics.analisar(linhasCatalogo(), { generoId: 1 });
    assert.notEqual(resultado.insights[0].fingerprint, novoRecorte.insights[0].fingerprint);
});

test("não classifica catálogo sem votos e permite análise vazia sem insights artificiais", function () {
    var resultado = analytics.analisar([
        { idTitulo: 1, title: "Sem votos", popularity: 4, vote_average: 0, vote_count: 0, generos: null }
    ], {});
    assert.equal(resultado.quadrantes.quantidadeTitulosValidos, 0);
    assert.equal(resultado.insights.length, 0);
    assert.equal(resultado.titulosAtencao[0].categoriaEstrategica, "Dados insuficientes");
});

test("valida filtros combinados e rejeita faixas invertidas", function () {
    var filtros = dashboardController.normalizarFiltros({
        generoId: "3", anoInicio: "2000", anoFim: "2020", avaliacaoMin: "5.5",
        avaliacaoMax: "9", popularidadeMin: "10", popularidadeMax: "100"
    });
    assert.equal(filtros.generoId, 3);
    assert.equal(filtros.anoInicio, 2000);
    assert.equal(filtros.avaliacaoMin, 5.5);
    assert.throws(function () { dashboardController.normalizarFiltros({ avaliacaoMin: 9, avaliacaoMax: 4 }); }, /não pode ser maior/);
    assert.throws(function () { dashboardController.normalizarFiltros({ generoId: "abc" }); }, /inválido/);
});

test("lê o ano de lançamento quando o driver MySQL retorna DATE como Date", function () {
    var resultado = analytics.analisar([
        { idTitulo: 9, title: "Data", release_date: new Date(2020, 5, 15), popularity: 1, vote_average: 7, vote_count: 1, generos: null }
    ], {});
    assert.equal(resultado.titulosAtencao[0].ano, 2020);
});


function respostaMock() {
    return { statusCode: 200, corpo: null, status: function (codigo) { this.statusCode = codigo; return this; }, json: function (corpo) { this.corpo = corpo; return this; } };
}

test("global search rejects short terms before querying the database", async function () {
    var res = respostaMock();
    await dashboardController.buscar({ query: { q: "x" } }, res);
    assert.equal(res.statusCode, 400);
    assert.match(res.corpo.erro, /2 a 100/);
});

test("insight history validates its date range before querying", async function () {
    var res = respostaMock();
    await dashboardController.historico({ query: { dataInicio: "2026-12-31", dataFim: "2026-01-01" } }, res);
    assert.equal(res.statusCode, 400);
    assert.match(res.corpo.erro, /identifica/);
});

test("internal notification event requires its integration secret", async function () {
    var original = process.env.FLIXVIEW_NOTIFICATION_EVENT_SECRET;
    delete process.env.FLIXVIEW_NOTIFICATION_EVENT_SECRET;
    var res = respostaMock();
    await dashboardController.receberEventoNotificacao({ get: function () { return ""; }, body: {} }, res);
    if (original !== undefined) process.env.FLIXVIEW_NOTIFICATION_EVENT_SECRET = original;
    assert.equal(res.statusCode, 401);
});

test("notification preferences reject missing or non-boolean values", async function () {
    var res = respostaMock();
    await dashboardController.atualizarPreferenciasNotificacao({ body: { eventos: {}, categoriasInsights: {} }, usuarioAutenticado: { idUsuario: 1 } }, res);
    assert.equal(res.statusCode, 400);
});

test("insight history rejects impossible calendar dates", async function () {
    var res = respostaMock();
    await dashboardController.historico({ query: { dataInicio: "2026-02-31" } }, res);
    assert.equal(res.statusCode, 400);
});
