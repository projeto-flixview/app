var crypto = require("crypto");
var confirmacaoModel = require("../models/confirmacaoSenhaModel");
var usuarioModel = require("../models/usuarioModel");
var senhaService = require("./senhaService");
var emailService = require("./emailService");

var INTERVALO_REENVIO = 60;

function hash(codigo) {
    return crypto.createHmac("sha256", process.env.SESSION_SECRET || process.env.DB_PASSWORD || "flixview-development-session-key").update(codigo).digest("hex");
}

function erro(mensagem, status, segundosRestantes) {
    var resultado = new Error(mensagem);
    resultado.status = status;
    if (segundosRestantes) resultado.segundosRestantes = segundosRestantes;
    return resultado;
}

function gerarCodigo() {
    return String(crypto.randomInt(0, 1000000)).padStart(6, "0");
}

async function enviar(idUsuario, codigo) {
    var perfil = await usuarioModel.obterPerfil(idUsuario);
    if (!perfil.length) throw erro("Usuario nao encontrado.", 404);
    await emailService.enviarCodigoConfirmacaoSenha(perfil[0], codigo);
}

async function solicitar(idUsuario, senhaAtual, novaSenha, confirmarSenha) {
    if (!senhaAtual || !novaSenha || !confirmarSenha) throw erro("Preencha todos os campos de senha.", 400);
    if (!senhaService.validarSenha(novaSenha)) throw erro("A nova senha deve ter de 5 a 50 caracteres, com maiuscula, minuscula, numero e caractere especial.", 400);
    if (novaSenha !== confirmarSenha) throw erro("A confirmacao nao corresponde a nova senha.", 400);
    var senhas = await usuarioModel.obterSenha(idUsuario);
    if (!senhas.length) throw erro("Usuario nao encontrado.", 404);
    var senhaCorreta = senhas[0].senha.indexOf("scrypt$") === 0
        ? await senhaService.verificar(senhaAtual, senhas[0].senha)
        : senhaAtual === senhas[0].senha;
    if (!senhaCorreta) throw erro("A senha atual esta incorreta.", 400);
    emailService.validarConfiguracaoAutorizacaoEmail();
    var codigo = gerarCodigo();
    if (!await confirmacaoModel.criar(idUsuario, hash(codigo))) throw erro("Ja existe um codigo ativo. Aguarde o intervalo para solicitar outro.", 429, INTERVALO_REENVIO);
    try {
        await enviar(idUsuario, codigo);
    } catch (envioErro) {
        await confirmacaoModel.invalidar(idUsuario);
        console.error("Falha ao enviar codigo de confirmacao de senha. Codigo:", envioErro.code || "SMTP_ERROR");
        throw erro("Nao foi possivel enviar o codigo ao e-mail cadastrado. Tente novamente mais tarde.", 503);
    }
    return { mensagem: "Enviamos um codigo de confirmacao ao e-mail cadastrado.", segundosParaReenvio: INTERVALO_REENVIO };
}

async function reenviar(idUsuario) {
    var codigo = gerarCodigo();
    var resultado = await confirmacaoModel.reenviar(idUsuario, hash(codigo));
    if (resultado.tipo === "ausente") throw erro("Nao ha um codigo ativo para reenviar. Solicite uma nova alteracao de senha.", 400);
    if (resultado.tipo === "cooldown") throw erro("Aguarde " + resultado.segundosRestantes + " segundos para solicitar um novo codigo.", 429, resultado.segundosRestantes);
    try {
        await enviar(idUsuario, codigo);
    } catch (envioErro) {
        await confirmacaoModel.invalidar(idUsuario);
        console.error("Falha ao reenviar codigo de confirmacao de senha. Codigo:", envioErro.code || "SMTP_ERROR");
        throw erro("Nao foi possivel reenviar o codigo. Tente novamente mais tarde.", 503);
    }
    return { mensagem: "Novo codigo enviado ao e-mail cadastrado. O codigo anterior foi invalidado.", segundosParaReenvio: INTERVALO_REENVIO };
}

async function confirmar(idUsuario, codigo, novaSenha, confirmarSenha) {
    if (!senhaService.validarSenha(novaSenha)) throw erro("A nova senha deve ter de 5 a 50 caracteres, com maiuscula, minuscula, numero e caractere especial.", 400);
    if (novaSenha !== confirmarSenha) throw erro("A confirmacao nao corresponde a nova senha.", 400);
    if (typeof codigo !== "string" || !/^\d{6}$/.test(codigo)) throw erro("Informe o codigo de seis digitos recebido.", 400);
    var resultado = await confirmacaoModel.confirmar(idUsuario, hash(codigo));
    if (resultado === "expirado") throw erro("O codigo expirou. Solicite um novo codigo.", 400);
    if (resultado === "incorreto") throw erro("Codigo incorreto. Verifique o e-mail e tente novamente.", 400);
    if (resultado === "limite") throw erro("Limite de tentativas atingido. Solicite um novo codigo.", 429);
    await usuarioModel.atualizarSenha(idUsuario, await senhaService.gerarHash(novaSenha));
    return { mensagem: "Senha alterada com sucesso." };
}

module.exports = { solicitar: solicitar, reenviar: reenviar, confirmar: confirmar };
