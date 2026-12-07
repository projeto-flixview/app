var test = require("node:test");
var assert = require("node:assert/strict");
var database = require("../src/database/config");
var usuarioModel = require("../src/models/usuarioModel");
var usuarioController = require("../src/controllers/usuarioController");
var senhaService = require("../src/services/senhaService");

var executarReal = database.executar;
var cadastrarReal = usuarioModel.cadastrar;
var gerarHashReal = senhaService.gerarHash;

test.after(function () {
    database.executar = executarReal;
    usuarioModel.cadastrar = cadastrarReal;
    senhaService.gerarHash = gerarHashReal;
});

test("model de cadastro sempre grava USER0001 mesmo recebendo cargo extra", async function () {
    var chamada;
    database.executar = async function (sql, parametros) {
        chamada = { sql: sql, parametros: parametros };
        return { insertId: 1 };
    };

    await usuarioModel.cadastrar("Teste", "teste@example.com", "hash", "ADMIN001");

    assert.match(chamada.sql, /VALUES \(\?, \?, \?, 'USER0001'\)/);
    assert.deepEqual(chamada.parametros, ["Teste", "teste@example.com", "hash"]);
});

test("controller público ignora códigos de cargo enviados pelo cliente", async function () {
    var argumentosCadastro;
    senhaService.gerarHash = async function () { return "hash-de-teste"; };
    usuarioModel.cadastrar = async function () {
        argumentosCadastro = Array.from(arguments);
        return { insertId: 2 };
    };

    var resposta = await new Promise(function (resolve, reject) {
        var res = {
            status: function (codigo) { this.statusCode = codigo; return this; },
            json: function (corpo) { resolve({ statusCode: this.statusCode, corpo: corpo }); }
        };
        usuarioController.cadastrar({
            body: {
                nomeServer: "Teste",
                emailServer: "teste@example.com",
                senhaServer: "SenhaTeste!1",
                codigoServer: "ADMIN001",
                idCargo: "DATA0001",
                cargo: "ADMIN001"
            }
        }, res);
        setTimeout(function () { reject(new Error("Cadastro não respondeu")); }, 1000);
    });

    assert.equal(resposta.statusCode, 201);
    assert.deepEqual(argumentosCadastro, ["Teste", "teste@example.com", "hash-de-teste"]);
});
