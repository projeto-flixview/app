var test = require("node:test");
var assert = require("node:assert/strict");
var crypto = require("node:crypto");
var fs = require("node:fs");
var path = require("node:path");
var model = require("../src/models/emailAlteracaoModel");
var emailService = require("../src/services/emailService");
var service = require("../src/services/emailAlteracaoService");

var iniciarReal = model.iniciar;
var autorizarReal = model.autorizar;
var pendenteReal = model.pendente;
var confirmarReal = model.confirmar;
var reenviarCodigoReal = model.reenviarCodigo;
var enviarAutorizacaoReal = emailService.enviarAutorizacaoEmail;
var enviarCodigoReal = emailService.enviarCodigoAlteracaoEmail;

function hashTeste(valor) {
    var segredo = process.env.SESSION_SECRET || process.env.DB_PASSWORD || "flixview-development-session-key";
    return crypto.createHmac("sha256", segredo).update(valor).digest("hex");
}

test.beforeEach(function () {
    service.limparControleReenvio();
    model.iniciar = async function (idUsuario, email, tokenHash, expiracao) {
        model.ultimaSolicitacao = { idUsuario: idUsuario, email: email, tokenHash: tokenHash, expiracao: expiracao };
        return { tipo: "criado", idAlteracao: 1, usuario: { nome: "Teste", email: "atual@example.com" } };
    };
    model.autorizar = async function (tokenHash, codigoHash) {
        model.autorizacao = { tokenHash: tokenHash, codigoHash: codigoHash };
        return { idAlteracao: 1, fkUsuario: 7, emailNovo: "novo@example.com" };
    };
    model.pendente = async function () { return null; };
    model.reenviarCodigo = async function (idUsuario, codigoHash, expiracao) {
        model.ultimoReenvio = { idUsuario: idUsuario, codigoHash: codigoHash, expiracao: expiracao };
        return { tipo: "atualizado", solicitacao: { idAlteracao: 1, fkUsuario: idUsuario, emailNovo: "novo@example.com" } };
    };
    model.confirmar = async function (idUsuario, codigoHash) {
        model.confirmacao = { idUsuario: idUsuario, codigoHash: codigoHash };
        return { tipo: "concluido", email: "novo@example.com" };
    };
    emailService.enviarAutorizacaoEmail = async function (usuario, token) { emailService.linkEnviado = { usuario: usuario, token: token }; };
    emailService.enviarCodigoAlteracaoEmail = async function (usuario, codigo) { emailService.codigoEnviado = { usuario: usuario, codigo: codigo }; };
});

test.after(function () {
    service.limparControleReenvio();
    model.iniciar = iniciarReal;
    model.autorizar = autorizarReal;
    model.pendente = pendenteReal;
    model.confirmar = confirmarReal;
    model.reenviarCodigo = reenviarCodigoReal;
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

test("reenvio gera novo código, invalida hash anterior e envia ao novo e-mail", async function () {
    var codigoArmazenadoHash = hashTeste("111111");
    model.pendente = async function () {
        return { idAlteracao: 12, emailNovo: "novo@example.com", autorizado: 1, dataExpiracao: new Date(Date.now() + 600000) };
    };
    model.reenviarCodigo = async function (idUsuario, codigoHash, expiracao) {
        codigoArmazenadoHash = codigoHash;
        model.ultimoReenvio = { idUsuario: idUsuario, codigoHash: codigoHash, expiracao: expiracao };
        return { tipo: "atualizado", solicitacao: { idAlteracao: 12, fkUsuario: idUsuario, emailNovo: "novo@example.com" } };
    };
    model.confirmar = async function (idUsuario, codigoHash) {
        if (codigoHash !== codigoArmazenadoHash) return { tipo: "codigo-invalido" };
        return { tipo: "concluido", email: "novo@example.com" };
    };

    var resultado = await service.reenviarCodigo(7);
    assert.equal(resultado.segundosParaReenvio, 60);
    assert.match(emailService.codigoEnviado.codigo, /^\d{6}$/);
    assert.equal(emailService.codigoEnviado.usuario.email, "novo@example.com");
    assert.equal(model.ultimoReenvio.codigoHash, hashTeste(emailService.codigoEnviado.codigo));
    assert.ok(model.ultimoReenvio.expiracao.getTime() > Date.now());

    await assert.rejects(service.confirmar(7, "111111"), { status: 400 });
    var emailConfirmado = await service.confirmar(7, emailService.codigoEnviado.codigo);
    assert.equal(emailConfirmado, "novo@example.com");
});

test("reenvio dentro do intervalo de segurança é bloqueado sem invalidar código nem enviar e-mail", async function () {
    var chamadasReenvioModel = 0;
    var chamadasEnvioEmail = 0;
    model.pendente = async function () {
        return { idAlteracao: 25, emailNovo: "novo@example.com", autorizado: 1, dataExpiracao: new Date(Date.now() + 600000) };
    };
    model.reenviarCodigo = async function (idUsuario, codigoHash, expiracao) {
        chamadasReenvioModel += 1;
        return { tipo: "atualizado", solicitacao: { idAlteracao: 25, fkUsuario: idUsuario, emailNovo: "novo@example.com" } };
    };
    emailService.enviarCodigoAlteracaoEmail = async function () {
        chamadasEnvioEmail += 1;
    };

    await service.reenviarCodigo(7);
    var consulta = await service.pendente(7);
    assert.ok(consulta.segundosParaReenvio > 0 && consulta.segundosParaReenvio <= 60);

    await assert.rejects(service.reenviarCodigo(7), function (err) {
        return err.status === 429 && err.segundosRestantes > 0;
    });
    assert.equal(chamadasReenvioModel, 1);
    assert.equal(chamadasEnvioEmail, 1);
});

test("reenvio exige solicitação autorizada e não aplica cooldown quando SMTP falha", async function () {
    model.pendente = async function () {
        return { idAlteracao: 30, emailNovo: "novo@example.com", autorizado: 0, dataExpiracao: new Date(Date.now() + 600000) };
    };
    await assert.rejects(service.reenviarCodigo(7), { status: 400 });

    model.pendente = async function () {
        return { idAlteracao: 30, emailNovo: "novo@example.com", autorizado: 1, dataExpiracao: new Date(Date.now() + 600000) };
    };
    emailService.enviarCodigoAlteracaoEmail = async function () {
        throw new Error("SMTP indisponível");
    };
    await assert.rejects(service.reenviarCodigo(7), { status: 503 });

    var consulta = await service.pendente(7);
    assert.equal(consulta.segundosParaReenvio, 0);
});

test("interface exibe o link exato de reenvio na tela de confirmação de código", function () {
    var html = fs.readFileSync(path.join(__dirname, "..", "public", "html", "area-usuario.html"), "utf8");
    assert.ok(html.includes("Não recebeu o email? clique aqui para receber um novo código"));
});
