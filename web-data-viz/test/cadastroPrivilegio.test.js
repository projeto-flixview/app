var test = require("node:test");
var assert = require("node:assert/strict");
var database = require("../src/database/config");
var usuarioModel = require("../src/models/usuarioModel");
var usuarioController = require("../src/controllers/usuarioController");
var senhaService = require("../src/services/senhaService");

var executarReal = database.executar;
var obterCargoReal = usuarioModel.obterCargo;
var cadastrarReal = usuarioModel.cadastrar;
var autenticarReal = usuarioModel.autenticar;
var atualizarSenhaReal = usuarioModel.atualizarSenha;
var gerarHashReal = senhaService.gerarHash;

test.after(function () {
    database.executar = executarReal;
    usuarioModel.obterCargo = obterCargoReal;
    usuarioModel.cadastrar = cadastrarReal;
    usuarioModel.autenticar = autenticarReal;
    usuarioModel.atualizarSenha = atualizarSenhaReal;
    senhaService.gerarHash = gerarHashReal;
});

function requisitarCadastro(body) {
    return new Promise(function (resolve, reject) {
        var timer = setTimeout(function () { reject(new Error("Cadastro não respondeu")); }, 1000);
        var res = {
            status: function (codigo) { this.statusCode = codigo; return this; },
            json: function (corpo) { clearTimeout(timer); resolve({ statusCode: this.statusCode, corpo: corpo }); }
        };
        usuarioController.cadastrar({ body: body }, res);
    });
}

function dadosCadastro(codigoServer) {
    return {
        nomeServer: "Teste",
        emailServer: "teste@example.com",
        senhaServer: "SenhaTeste!1",
        codigoServer: codigoServer
    };
}

["USER0001", "DATA0001"].forEach(function (idCargo) {
    test("cadastro valida e persiste " + idCargo, async function () {
        var cargosConsultados = [];
        var argumentosCadastro;
        usuarioModel.obterCargo = async function (codigo) {
            cargosConsultados.push(codigo);
            return [{ idCargo: codigo }];
        };
        senhaService.gerarHash = async function () { return "hash-de-teste"; };
        usuarioModel.cadastrar = async function () {
            argumentosCadastro = Array.from(arguments);
            return { insertId: 2 };
        };

        var resposta = await requisitarCadastro(dadosCadastro(idCargo));
        assert.equal(resposta.statusCode, 201);
        assert.deepEqual(cargosConsultados, [idCargo]);
        assert.deepEqual(argumentosCadastro, ["Teste", "teste@example.com", "hash-de-teste", idCargo]);
    });
});

test("cadastro sem código continua usando USER0001", async function () {
    var cargoInserido;
    usuarioModel.obterCargo = async function (codigo) { return [{ idCargo: codigo }]; };
    senhaService.gerarHash = async function () { return "hash-de-teste"; };
    usuarioModel.cadastrar = async function (nome, email, senha, idCargo) {
        cargoInserido = idCargo;
        return { insertId: 3 };
    };

    var resposta = await requisitarCadastro(dadosCadastro(""));
    assert.equal(resposta.statusCode, 201);
    assert.equal(cargoInserido, "USER0001");
});

test("código de cargo inexistente impede cadastro antes do INSERT", async function () {
    var inseriu = false;
    usuarioModel.obterCargo = async function () { return []; };
    usuarioModel.cadastrar = async function () { inseriu = true; return { insertId: 4 }; };

    var resposta = await requisitarCadastro(dadosCadastro("FAKE0001"));
    assert.equal(resposta.statusCode, 400);
    assert.match(resposta.corpo.erro, /inexistente/i);
    assert.equal(inseriu, false);
});

test("código malformado impede consulta e cadastro", async function () {
    var consultou = false;
    usuarioModel.obterCargo = async function () { consultou = true; return []; };

    var resposta = await requisitarCadastro(dadosCadastro("DATA"));
    assert.equal(resposta.statusCode, 400);
    assert.match(resposta.corpo.erro, /cargo/);
    assert.equal(consultou, false);
});

test("login devolve o cargo persistido para reconhecimento de perfil DATA", async function () {
    usuarioModel.autenticar = async function () {
        return [{ idUsuario: 8, nome: "Analista", email: "data@example.com", senha: "scrypt$hash", idCargo: "DATA0001" }];
    };
    senhaService.verificar = async function () { return true; };

    var resposta = await new Promise(function (resolve, reject) {
        var timer = setTimeout(function () { reject(new Error("Login não respondeu")); }, 1000);
        var res = {
            status: function (codigo) { this.statusCode = codigo; return this; },
            json: function (corpo) { clearTimeout(timer); resolve({ statusCode: this.statusCode, corpo: corpo }); }
        };
        usuarioController.autenticar({ body: { emailServer: "data@example.com", senhaServer: "SenhaTeste!1" } }, res);
    });

    assert.equal(resposta.statusCode, 200);
    assert.equal(resposta.corpo.idCargo, "DATA0001");
    assert.equal(usuarioController.cargoPermitido({ idCargo: resposta.corpo.idCargo }), true);
});
