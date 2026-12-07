var test = require("node:test");
var assert = require("node:assert/strict");
var fs = require("node:fs");
var path = require("node:path");
var EventEmitter = require("node:events");
var https = require("https");
var database = require("../src/database/config");
var tituloModel = require("../src/models/tituloModel");

var obterConexaoReal = database.obterConexao;
var httpsGetReal = https.get;
var tokenTMDBReal = process.env.TMDB_API_READ_ACCESS_TOKEN;

test.before(function () {
    process.env.TMDB_API_READ_ACCESS_TOKEN = "token-de-teste";
});

test.afterEach(function () {
    database.obterConexao = obterConexaoReal;
    https.get = httpsGetReal;
});

test.after(function () {
    if (tokenTMDBReal === undefined) {
        delete process.env.TMDB_API_READ_ACCESS_TOKEN;
    } else {
        process.env.TMDB_API_READ_ACCESS_TOKEN = tokenTMDBReal;
    }
});

function prepararSincronizacao(idTituloExistente) {
    var chamadas = [];
    var conexao = {
        execute: async function (sql, parametros) {
            chamadas.push({ sql: sql, parametros: parametros || [] });
            if (/GET_LOCK/.test(sql)) return [[{ adquirido: 1 }], []];
            if (/SELECT idTitulo FROM titulo WHERE tipoTMDB/.test(sql)) {
                return [idTituloExistente ? [{ idTitulo: idTituloExistente }] : [], []];
            }
            if (/INSERT INTO titulo\s/.test(sql)) return [{ insertId: 812 }, []];
            return [{ affectedRows: 1 }, []];
        },
        beginTransaction: async function () {},
        commit: async function () {},
        rollback: async function () {},
        release: function () {}
    };

    database.obterConexao = async function () { return conexao; };
    https.get = function (url, opcoes, callback) {
        var requisicao = new EventEmitter();
        requisicao.setTimeout = function () {};
        requisicao.destroy = function (erro) { requisicao.emit("error", erro); };
        var resposta = new EventEmitter();
        resposta.statusCode = 200;
        resposta.setEncoding = function () {};
        var corpo = url.pathname.indexOf("/genre/") >= 0
            ? { genres: [{ id: 28, name: "Ação" }] }
            : { results: [{
                id: 1234,
                title: "Título de teste",
                original_title: "Test title",
                original_language: "en",
                genre_ids: [28],
                overview: "Sinopse",
                popularity: 12.5,
                poster_path: "/poster.jpg",
                release_date: "2024-01-02",
                vote_average: 8.2,
                vote_count: 30
            }] };
        process.nextTick(function () {
            callback(resposta);
            resposta.emit("data", JSON.stringify(corpo));
            resposta.emit("end");
        });
        return requisicao;
    };

    return { chamadas: chamadas };
}

test("schema separa ID interno e externo e escopa unicidade pelo tipo TMDB", function () {
    var sql = fs.readFileSync(path.join(__dirname, "../src/database/script-tabelas.sql"), "utf8");
    assert.match(sql, /idTitulo INT PRIMARY KEY AUTO_INCREMENT/);
    assert.match(sql, /idTMDB INT NULL/);
    assert.match(sql, /tipoTMDB ENUM\('movie', 'tv'\) NULL/);
    assert.match(sql, /UNIQUE KEY uq_titulo_tipo_tmdb \(tipoTMDB, idTMDB\)/);
    assert.match(sql, /idTMDB = COALESCE\(idTMDB, idTitulo\)/);
});

test("TMDB insere título com ID interno gerado e relaciona gênero pelo ID interno", async function () {
    var contexto = prepararSincronizacao(null);
    try {
        await tituloModel.sincronizarPopulares(1);
        var busca = contexto.chamadas.find(function (c) { return /SELECT idTitulo FROM titulo WHERE tipoTMDB/.test(c.sql); });
        var insercao = contexto.chamadas.find(function (c) { return /INSERT INTO titulo\s/.test(c.sql); });
        var relacao = contexto.chamadas.find(function (c) { return /INSERT INTO titulo_genero/.test(c.sql); });
        assert.match(busca.sql, /tipoTMDB = 'movie' AND idTMDB = \?/);
        assert.deepEqual(busca.parametros, ["1234"]);
        assert.match(insercao.sql, /\(idTMDB, tipoTMDB,/);
        assert.deepEqual(insercao.parametros.slice(0, 1), ["1234"]);
        assert.deepEqual(relacao.parametros, [812, 28]);
    } finally {
        database.obterConexao = obterConexaoReal;
        https.get = httpsGetReal;
    }
});

test("TMDB atualiza pelo idTitulo interno encontrado via idTMDB e tipo", async function () {
    var contexto = prepararSincronizacao(55);
    try {
        await tituloModel.sincronizarPopulares(1);
        var atualizacao = contexto.chamadas.find(function (c) { return /UPDATE titulo SET/.test(c.sql); });
        var relacao = contexto.chamadas.find(function (c) { return /INSERT INTO titulo_genero/.test(c.sql); });
        assert.deepEqual(atualizacao.parametros.slice(-1), [55]);
        assert.deepEqual(relacao.parametros, [55, 28]);
        assert.equal(contexto.chamadas.some(function (c) { return /INSERT INTO titulo\s/.test(c.sql); }), false);
    } finally {
        database.obterConexao = obterConexaoReal;
        https.get = httpsGetReal;
    }
});
