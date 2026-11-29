var test = require("node:test");
var assert = require("node:assert/strict");
var crypto = require("node:crypto");
var model = require("../src/models/emailAlteracaoModel");
var emailService = require("../src/services/emailService");
var service = require("../src/services/emailAlteracaoService");

var iniciarReal = model.iniciar;
var autorizarReal = model.autorizar;
var pendenteReal = model.pendente;
var confirmarReal = model.confirmar;
var enviarAutorizacaoReal = emailService.enviarAutorizacaoEmail;
var enviarCodigoReal = emailService.enviarCodigoAlteracaoEmail;

function hashTeste(valor) {
    var segredo = process.env.SESSION_SECRET || process.env.DB_PASSWORD || "flixview-development-session-key";
    return crypto.createHmac("sha256", segredo).update(valor).digest("hex");
}

test.beforeEach(function () {
    model.iniciar = async function (idUsuario, email, tokenHash, expiracao) {
        model.ultimaSolicitacao = { idUsuario: idUsuario, email: email, tokenHash: tokenHash, expiracao: expiracao };
        return { tipo: "criado", idAlteracao: 1, usuario: { nome: "Teste", email: "atual@example.com" } };
    };
    model.autorizar = async function (tokenHash, codigoHash) {
        model.autorizacao = { tokenHash: tokenHash, codigoHash: codigoHash };
        return { idAlteracao: 1, fkUsuario: 7, emailNovo: "novo@example.com" };
    };
    model.pendente = async function () { return null; };
    model.confirmar = async function (idUsuario, codigoHash) {
        model.confirmacao = { idUsuario: idUsuario, codigoHash: codigoHash };
        return { tipo: "concluido", email: "novo@example.com" };
    };
    emailService.enviarAutorizacaoEmail = async function (usuario, token) { emailService.linkEnviado = { usuario: usuario, token: token }; };
    emailService.enviarCodigoAlteracaoEmail = async function (usuario, codigo) { emailService.codigoEnviado = { usuario: usuario, codigo: codigo }; };
});

test.after(function () {
    model.iniciar = iniciarReal;
    model.autorizar = autorizarReal;
    model.pendente = pendenteReal;
    model.confirmar = confirmarReal;
    emailService.enviarAutorizacaoEmail = enviarAutorizacaoReal;
    emailService.enviarCodigoAlteracaoEmail = enviarCodigoReal;
});

test("solicitação normaliza e-mail e persiste somente o hash do link", async function () {
    await service.solicitar(7, " Novo@Example.com ");
    assert.equal(model.ultimaSolicitacao.email, "novo@example.com");
    assert.equal(model.ultimaSolicitacao.tokenHash.length, 64);
    assert.notEqual(model.ultimaSolicitacao.tokenHash, emailService.linkEnviado.token);
    assert.ok(model.ultimaSolicitacao.expiracao.getTime() > Date.now());
});

test("autorização consome link e envia código ao endereço novo", async function () {
    var token = crypto.randomBytes(32).toString("hex");
    await service.autorizar(token);
    assert.equal(model.autorizacao.tokenHash, hashTeste(token));
    assert.equal(model.autorizacao.codigoHash, hashTeste(emailService.codigoEnviado.codigo));
    assert.match(emailService.codigoEnviado.codigo, /^\d{6}$/);
    assert.equal(emailService.codigoEnviado.usuario.email, "novo@example.com");
});

test("confirmação exige código de seis dígitos e repassa somente o hash", async function () {
    await assert.rejects(service.confirmar(7, "123"), /seis dígitos/);
    await service.confirmar(7, "123456");
    assert.equal(model.confirmacao.idUsuario, 7);
    assert.equal(model.confirmacao.codigoHash, hashTeste("123456"));
});

test("e-mail inválido e solicitações limitadas são rejeitados", async function () {
    await assert.rejects(service.solicitar(7, "invalido"), /e-mail válido/);
    model.iniciar = async function () { return { tipo: "limite" }; };
    await assert.rejects(service.solicitar(7, "novo@example.com"), { status: 429 });
});
