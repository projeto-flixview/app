var test = require("node:test");
var assert = require("node:assert/strict");
var crypto = require("node:crypto");
var fs = require("node:fs");
var path = require("node:path");
var model = require("../src/models/emailAlteracaoModel");
var emailService = require("../src/services/emailService");
var service = require("../src/services/emailAlteracaoService");
var emailServiceModule = require("../src/services/emailService");
var router = require("../src/routes/usuarios");
var emailController = require("../src/controllers/usuarioController");

var iniciarReal = model.iniciar;
var reenviarAutorizacaoReal = model.reenviarAutorizacao;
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
    model.iniciar = async function (idUsuario, email, tokenHash) {
        model.ultimaSolicitacao = { idUsuario: idUsuario, email: email, tokenHash: tokenHash };
        return { tipo: "criado", idAlteracao: 1, usuario: { nome: "Teste", email: "atual@example.com" } };
    };
    model.reenviarAutorizacao = async function (idUsuario, tokenHash) {
        model.ultimoLinkReenviado = { idUsuario: idUsuario, tokenHash: tokenHash };
        return { tipo: "reenviado", solicitacao: { idAlteracao: 1, emailAtual: "atual@example.com", emailNovo: "novo@example.com", nome: "Teste" } };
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
    model.iniciar = iniciarReal;
    model.reenviarAutorizacao = reenviarAutorizacaoReal;
    model.autorizar = autorizarReal;
    model.pendente = pendenteReal;
    model.confirmar = confirmarReal;
    model.reenviarCodigo = reenviarCodigoReal;
    emailService.enviarAutorizacaoEmail = enviarAutorizacaoReal;
    emailService.enviarCodigoAlteracaoEmail = enviarCodigoReal;
});

test("reenvia link da primeira etapa ao e-mail atual e substitui o token anterior", async function () {
    model.pendente = async function () { return { idAlteracao: 1, emailNovo: "novo@example.com", emailAtual: "atual@example.com", autorizado: 0, dataCriacao: new Date() }; };
    var chamadasReenvioLink = 0;
    model.reenviarAutorizacao = async function (idUsuario, tokenHash) {
        chamadasReenvioLink += 1;
        if (chamadasReenvioLink > 1) return { tipo: "limite", segundosRestantes: 55 };
        model.ultimoLinkReenviado = { idUsuario: idUsuario, tokenHash: tokenHash };
        return { tipo: "reenviado", solicitacao: { idAlteracao: 1, emailAtual: "atual@example.com", emailNovo: "novo@example.com", nome: "Teste" } };
    };
    var tokenAnterior = emailService.linkEnviado && emailService.linkEnviado.token;
    await service.solicitar(7, "novo@example.com");
    tokenAnterior = emailService.linkEnviado.token;
    var resposta = await service.reenviarLink(7);
    var tokenNovo = emailService.linkEnviado.token;

    assert.equal(emailService.linkEnviado.usuario.email, "atual@example.com");
    assert.notEqual(tokenNovo, tokenAnterior);
    assert.equal(model.ultimoLinkReenviado.tokenHash, hashTeste(tokenNovo));
    assert.equal(resposta.segundosParaReenvio, 60);
    await assert.rejects(service.reenviarLink(7), function (err) {
        return err.status === 429 && err.segundosRestantes === 55;
    });
});

test("valida token recém-gerado, rejeita token substituído, inválido e reutilizado", async function () {
    var tokenValido;
    var usados = new Set();
    model.reenviarAutorizacao = async function (idUsuario, tokenHash) {
        tokenValido = tokenHash;
        return { tipo: "reenviado", solicitacao: { idAlteracao: 1, emailAtual: "atual@example.com", emailNovo: "novo@example.com", nome: "Teste" } };
    };
    model.autorizar = async function (tokenHash) {
        if (tokenHash !== tokenValido || usados.has(tokenHash)) return null;
        usados.add(tokenHash);
        return { idAlteracao: 1, fkUsuario: 7, emailNovo: "novo@example.com" };
    };
    model.pendente = async function () { return { idAlteracao: 1, emailNovo: "novo@example.com", emailAtual: "atual@example.com", autorizado: 0, dataCriacao: new Date() }; };
    await service.solicitar(7, "novo@example.com");
    await service.reenviarLink(7);
    var linkRecente = emailService.linkEnviado.token;
    var autorizacao = await service.autorizar(linkRecente);
    assert.equal(autorizacao.mensagem, "Autorização confirmada. Enviamos um código de seis dígitos para o novo e-mail.");
    assert.equal(autorizacao.emailMascarado, "no***@example.com");
    await assert.rejects(service.autorizar(linkRecente), { status: 400 });
    await assert.rejects(service.autorizar("a".repeat(64)), { status: 400 });
});

test("persistência usa o relógio do MySQL para expiração e compara contra CURRENT_TIMESTAMP", function () {
    var codigo = fs.readFileSync(path.join(__dirname, "..", "src", "models", "emailAlteracaoModel.js"), "utf8");
    assert.match(codigo, /DATE_ADD\(CURRENT_TIMESTAMP, INTERVAL 30 MINUTE\)/);
    assert.match(codigo, /dataExpiracao > CURRENT_TIMESTAMP/);
    assert.match(codigo, /SET tokenAutorizacaoHash = \?, dataExpiracao = DATE_ADD\(CURRENT_TIMESTAMP, INTERVAL 30 MINUTE\)/);
    assert.match(codigo, /TIMESTAMPDIFF\(MICROSECOND, CURRENT_TIMESTAMP, DATE_ADD\(e\.dataCriacao, INTERVAL 60 SECOND\)\)/);
    assert.match(codigo, /FOR UPDATE/);
    assert.match(codigo, /dataCriacao = CURRENT_TIMESTAMP/);
    assert.match(codigo, /codigoConfirmacaoHash = \?, dataExpiracao = DATE_ADD\(CURRENT_TIMESTAMP, INTERVAL 30 MINUTE\), dataCriacao = CURRENT_TIMESTAMP/);
});

test("estado e cooldown da solicitação vêm do banco após reinicialização do serviço", async function () {
    model.pendente = async function () {
        return { idAlteracao: 99, emailNovo: "novo@example.com", autorizado: 0, segundosRestantes: 37 };
    };
    var estado = await service.pendente(7);
    assert.equal(estado.pendente, true);
    assert.equal(estado.segundosParaReenvio, 37);
});

test("interface de link consumido apresenta contexto seguro sem depender de sessão", function () {
    var js = fs.readFileSync(path.join(__dirname, "..", "public", "js", "area-usuario.js"), "utf8");
    assert.match(js, /emailMascarado/);
    assert.match(js, /Confirmação da solicitação/);
    assert.match(js, /if \(!token\)[\s\S]*?if \(linkAutorizado \|\| tokenAutorizacaoEmail\)/);
    assert.match(js, /form-conta.*hidden = true/);
});

test("autorização não atualiza o e-mail da conta antes da confirmação do código", function () {
    var codigo = fs.readFileSync(path.join(__dirname, "..", "src", "models", "emailAlteracaoModel.js"), "utf8");
    var inicioAutorizar = codigo.indexOf("async function autorizar(");
    var fimAutorizar = codigo.indexOf("async function pendente(", inicioAutorizar);
    var inicioConfirmar = codigo.indexOf("async function confirmar(");
    var fimConfirmar = codigo.indexOf("async function reenviarCodigo(", inicioConfirmar);
    assert.equal(codigo.slice(inicioAutorizar, fimAutorizar).includes("UPDATE usuario SET email"), false);
    assert.match(codigo.slice(inicioConfirmar, fimConfirmar), /UPDATE usuario SET email = \?/);
});

test("solicitação normaliza e-mail e persiste somente o hash do link", async function () {
    await service.solicitar(7, " Novo@Example.com ");
    assert.equal(model.ultimaSolicitacao.email, "novo@example.com");
    assert.equal(model.ultimaSolicitacao.tokenHash.length, 64);
    assert.notEqual(model.ultimaSolicitacao.tokenHash, emailService.linkEnviado.token);
    assert.equal(model.ultimaSolicitacao.expiracao, undefined);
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
        return { idAlteracao: 12, emailNovo: "novo@example.com", autorizado: 1, dataExpiracao: new Date(Date.now() + 600000), segundosRestantes: 0 };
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
    assert.equal(model.ultimoReenvio.expiracao, undefined);

    await assert.rejects(service.confirmar(7, "111111"), { status: 400 });
    var emailConfirmado = await service.confirmar(7, emailService.codigoEnviado.codigo);
    assert.equal(emailConfirmado, "novo@example.com");
});

test("reenvio dentro do intervalo persistido é bloqueado sem invalidar código nem enviar e-mail", async function () {
    var chamadasReenvioModel = 0;
    var chamadasEnvioEmail = 0;
    model.pendente = async function () {
        return { idAlteracao: 25, emailNovo: "novo@example.com", autorizado: 1, dataExpiracao: new Date(Date.now() + 600000), segundosRestantes: chamadasReenvioModel ? 60 : 0 };
    };
    model.reenviarCodigo = async function (idUsuario, codigoHash, expiracao) {
        chamadasReenvioModel += 1;
        if (chamadasReenvioModel > 1) return { tipo: "cooldown", segundosRestantes: 60 };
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
    assert.equal(chamadasReenvioModel, 2);
    assert.equal(chamadasEnvioEmail, 1);
});

test("reenvio exige solicitação autorizada e não aplica cooldown quando SMTP falha", async function () {
    model.pendente = async function () {
        return { idAlteracao: 30, emailNovo: "novo@example.com", autorizado: 0, dataExpiracao: new Date(Date.now() + 600000), segundosRestantes: 0 };
    };
    await assert.rejects(service.reenviarCodigo(7), { status: 400 });

    model.pendente = async function () {
        return { idAlteracao: 30, emailNovo: "novo@example.com", autorizado: 1, dataExpiracao: new Date(Date.now() + 600000), segundosRestantes: 0 };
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

test("rota de autorização usa token próprio sem middleware de sessão", function () {
    var rota = router.stack.find(function (layer) { return layer.route && layer.route.path === "/email/autorizar"; });
    assert.ok(rota);
    assert.deepEqual(rota.route.methods, { post: true });
    assert.equal(rota.route.stack.length, 1);
    assert.equal(rota.route.stack[0].handle, emailController.autorizarAlteracaoEmail);
});

test("controller autoriza token sem ler headers ou sessão", async function () {
    var autorizarOriginal = service.autorizar;
    var tokenRecebido;
    service.autorizar = async function (token) {
        tokenRecebido = token;
        return "Autorização concluída.";
    };
    try {
        var resposta = await new Promise(function (resolve) {
            var res = {
                status: function (codigo) { this.statusCode = codigo; return this; },
                json: function (corpo) { resolve({ statusCode: this.statusCode, corpo: corpo }); }
            };
            emailController.autorizarAlteracaoEmail({ body: { token: "a".repeat(64) } }, res);
        });
        assert.equal(tokenRecebido, "a".repeat(64));
        assert.equal(resposta.statusCode, 200);
    } finally {
        service.autorizar = autorizarOriginal;
    }
});

test("URL de autorização usa APP_BASE_URL e impede localhost em produção", async function () {
    var enviarReal = emailService.enviarAutorizacaoEmail;
    var emailServicePath = require.resolve("../src/services/emailService");
    var variaveis = ["SMTP_HOST", "SMTP_PORT", "SMTP_USER", "SMTP_PASSWORD", "SMTP_FROM", "APP_BASE_URL", "AMBIENTE_PROCESSO"];
    var anteriores = {};
    variaveis.forEach(function (nome) { anteriores[nome] = process.env[nome]; });
    var enviado;
    var nodemailer = require("nodemailer");
    var transporteOriginal = nodemailer.createTransport;
    nodemailer.createTransport = function () { return { sendMail: async function (mensagem) { enviado = mensagem; } }; };
    try {
        process.env.SMTP_HOST = "smtp.example";
        process.env.SMTP_PORT = "587";
        process.env.SMTP_USER = "u";
        process.env.SMTP_PASSWORD = "p";
        process.env.SMTP_FROM = "flix@example.com";
        process.env.AMBIENTE_PROCESSO = "desenvolvimento";
        delete require.cache[emailServicePath];
        var emailServiceFresco = require(emailServicePath);
        process.env.APP_BASE_URL = "http://localhost:8080/";
        await emailServiceFresco.enviarAutorizacaoEmail({ nome: "Teste", email: "atual@example.com" }, "abc123");
        assert.match(enviado.text, /http:\/\/localhost:8080\/html\/area-usuario\.html\?emailToken=abc123/);
        process.env.AMBIENTE_PROCESSO = "producao";
        await assert.rejects(emailServiceFresco.enviarAutorizacaoEmail({ nome: "Teste", email: "atual@example.com" }, "abc123"), /público/);
        process.env.APP_BASE_URL = "https://flixview.example";
        await emailServiceFresco.enviarAutorizacaoEmail({ nome: "Teste", email: "atual@example.com" }, "abc123");
        assert.match(enviado.text, /https:\/\/flixview\.example\/html\/area-usuario\.html\?emailToken=abc123/);
    } finally {
        nodemailer.createTransport = transporteOriginal;
        delete require.cache[emailServicePath];
        variaveis.forEach(function (nome) {
            if (anteriores[nome] === undefined) delete process.env[nome];
            else process.env[nome] = anteriores[nome];
        });
        emailService.enviarAutorizacaoEmail = enviarReal;
    }
});

test("interface usa um único feedback e conteúdo UTF-8 válido", function () {
    var html = fs.readFileSync(path.join(__dirname, "..", "public", "html", "area-usuario.html"), "utf8");
    var js = fs.readFileSync(path.join(__dirname, "..", "public", "js", "area-usuario.js"), "utf8");
    assert.match(html, /<meta charset="UTF-8">/i);
    assert.equal((html.match(/id="feedback-email"/g) || []).length, 1);
    assert.ok(html.includes("Não recebeu o link? Solicitar novo link de autorização"));
    assert.match(js, /Novo link enviado! O anterior foi invalidado/);
    assert.match(js, /Você poderá solicitar outro (?:link|código) em/);
    assert.doesNotMatch(html + js, /NÃ£o|autorizaÃ§Ã£o|VocÃª|�/);
    assert.equal("áéíóúãõç ÁÉÍÓÚÃÕÇ".length, 17);
});
