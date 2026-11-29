var crypto = require("crypto");
var emailAlteracaoModel = require("../models/emailAlteracaoModel");
var emailService = require("./emailService");

var TEMPO_EXPIRACAO_MS = 30 * 60 * 1000;

function hash(valor) {
    var segredo = process.env.SESSION_SECRET || process.env.DB_PASSWORD || "flixview-development-session-key";
    return crypto.createHmac("sha256", segredo).update(valor).digest("hex");
}

function erro(mensagem, status) {
    var resultado = new Error(mensagem);
    resultado.status = status;
    return resultado;
}

async function solicitar(idUsuario, emailNovo) {
    if (typeof emailNovo !== "string") throw erro("Informe um novo e-mail válido.", 400);
    emailNovo = emailNovo.trim().toLowerCase();
    if (emailNovo.length > 150 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailNovo)) throw erro("Informe um novo e-mail válido.", 400);

    var token = crypto.randomBytes(32).toString("hex");
    var expiracao = new Date(Date.now() + TEMPO_EXPIRACAO_MS);
    var inicio = await emailAlteracaoModel.iniciar(idUsuario, emailNovo, hash(token), expiracao);
    if (inicio.tipo === "igual") throw erro("O novo e-mail é igual ao atual.", 400);
    if (inicio.tipo === "duplicado") throw erro("Este e-mail já está cadastrado.", 409);
    if (inicio.tipo === "limite") throw erro("Aguarde cinco minutos antes de solicitar outra alteração.", 429);
    if (inicio.tipo === "nao-encontrado") throw erro("Usuário não encontrado.", 404);

    try {
        await emailService.enviarAutorizacaoEmail(inicio.usuario, token);
    } catch (envioErro) {
        console.error("Falha ao enviar autorização de alteração de e-mail:", envioErro.message);
        throw erro("Não foi possível enviar o link ao e-mail atual. Tente novamente mais tarde.", 503);
    }
    return "Enviamos um link de autorização para o e-mail atualmente cadastrado. O endereço só será alterado após a confirmação do código.";
}

async function autorizar(token) {
    if (typeof token !== "string" || !/^[a-f0-9]{64}$/i.test(token)) throw erro("Link inválido ou expirado.", 400);
    var codigo = String(crypto.randomInt(0, 1000000)).padStart(6, "0");
    var solicitacao = await emailAlteracaoModel.autorizar(hash(token), hash(codigo));
    if (!solicitacao) throw erro("Link inválido, expirado ou já utilizado.", 400);
    try {
        await emailService.enviarCodigoAlteracaoEmail({ email: solicitacao.emailNovo }, codigo);
    } catch (envioErro) {
        console.error("Falha ao enviar código para novo e-mail:", envioErro.message);
        throw erro("A autorização foi registrada, mas não foi possível enviar o código. Contate o suporte.", 503);
    }
    return "Autorização confirmada. Enviamos um código de seis dígitos para o novo e-mail.";
}

async function pendente(idUsuario) {
    var solicitacao = await emailAlteracaoModel.pendente(idUsuario);
    if (!solicitacao) return { pendente: false, autorizado: false };
    var partes = solicitacao.emailNovo.split("@");
    var nome = partes[0];
    var mascarado = nome.length < 3 ? nome.charAt(0) + "***" : nome.slice(0, 2) + "***";
    return { pendente: true, autorizado: Boolean(solicitacao.autorizado), emailMascarado: mascarado + "@" + partes[1] };
}

async function confirmar(idUsuario, codigo) {
    if (typeof codigo !== "string" || !/^\d{6}$/.test(codigo)) throw erro("Informe o código de seis dígitos recebido.", 400);
    var resultado = await emailAlteracaoModel.confirmar(idUsuario, hash(codigo));
    if (resultado.tipo === "ausente") throw erro("Não há uma solicitação autorizada e válida para confirmar.", 400);
    if (resultado.tipo === "codigo-invalido") throw erro("Código incorreto. Verifique o e-mail e tente novamente.", 400);
    if (resultado.tipo === "limite") throw erro("Limite de tentativas atingido. Inicie uma nova solicitação.", 429);
    if (resultado.tipo === "duplicado") throw erro("Este e-mail já está cadastrado.", 409);
    if (resultado.tipo === "conflito") throw erro("O e-mail da conta foi alterado. Inicie uma nova solicitação.", 409);
    return resultado.email;
}

module.exports = { solicitar: solicitar, autorizar: autorizar, pendente: pendente, confirmar: confirmar };
