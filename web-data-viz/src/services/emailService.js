var transporte;

function obterTransporte() {
    var obrigatorias = ["SMTP_HOST", "SMTP_PORT", "SMTP_USER", "SMTP_PASSWORD", "SMTP_FROM", "APP_BASE_URL"];
    var ausentes = obrigatorias.filter(function (nome) {
        return typeof process.env[nome] !== "string" || process.env[nome].trim() === "";
    });
    if (ausentes.length) throw new Error("Configuração de e-mail incompleta: " + ausentes.join(", "));
    var porta = Number(process.env.SMTP_PORT);
    if (!Number.isInteger(porta) || porta < 1 || porta > 65535) {
        throw new Error("SMTP_PORT deve ser uma porta válida entre 1 e 65535.");
    }
    var urlBase;
    try {
        urlBase = new URL(process.env.APP_BASE_URL.trim());
    } catch (erro) {
        throw new Error("APP_BASE_URL deve conter uma URL HTTP ou HTTPS válida.");
    }
    if (urlBase.protocol !== "http:" && urlBase.protocol !== "https:") {
        throw new Error("APP_BASE_URL deve usar HTTP ou HTTPS.");
    }
    if (!transporte) {
        var nodemailer = require("nodemailer");
        transporte = nodemailer.createTransport({
            host: process.env.SMTP_HOST,
            port: porta,
            secure: process.env.SMTP_SECURE === "true",
            auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD }
        });
    }
    return transporte;
}

function escaparHtml(texto) {
    return String(texto).replace(/[&<>"']/g, function (caractere) {
        return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[caractere];
    });
}

function obterBaseAplicacao() {
    var urlBase;
    try { urlBase = new URL((process.env.APP_BASE_URL || "").trim()); }
    catch (erro) { throw new Error("APP_BASE_URL deve conter uma URL HTTP ou HTTPS válida."); }
    if (urlBase.protocol !== "http:" && urlBase.protocol !== "https:" || urlBase.search || urlBase.hash || urlBase.username || urlBase.password) {
        throw new Error("APP_BASE_URL deve ser uma URL HTTP ou HTTPS sem parâmetros, fragmento ou credenciais.");
    }
    var ambienteProducao = process.env.AMBIENTE_PROCESSO === "producao" || process.env.NODE_ENV === "production";
    if (ambienteProducao && /^(localhost|127(?:\.\d{1,3}){3}|\[::1\])$/i.test(urlBase.hostname)) {
        throw new Error("APP_BASE_URL deve usar o endereço público da aplicação em produção.");
    }
    return urlBase.href.replace(/\/$/, "");
}

function obterUrlRetornoAutorizacaoEmail(estado) {
    var estadosPermitidos = ["autorizado", "invalido", "falha"];
    var estadoSeguro = estadosPermitidos.indexOf(estado) === -1 ? "falha" : estado;
    return obterBaseAplicacao() + "/html/area-usuario.html?emailStatus=" + encodeURIComponent(estadoSeguro);
}

function validarConfiguracaoAutorizacaoEmail() {
    obterTransporte();
    obterBaseAplicacao();
}

async function enviarRecuperacao(usuario, token) {
    // Valida SMTP e APP_BASE_URL antes de montar o link para reportar a chave ausente.
    var transporteAtivo = obterTransporte();
    var baseUrl = process.env.APP_BASE_URL.trim().replace(/\/$/, "");
    var link = baseUrl + "/html/recuperacao-senha.html?token=" + encodeURIComponent(token);
    var nome = escaparHtml(usuario.nome || "");
    await transporteAtivo.sendMail({
        from: process.env.SMTP_FROM,
        to: usuario.email,
        subject: "Recuperação de senha | FlixView",
        text: "Olá" + (usuario.nome ? " " + usuario.nome : "") + ",\n\nUse este link para redefinir sua senha (válido por 30 minutos):\n" + link + "\n\nSe você não solicitou esta alteração, ignore este e-mail.",
        html: "<div style=\"font-family:Arial,sans-serif;color:#222;max-width:600px;margin:auto\"><h1>Recuperação de senha</h1><p>Olá " + nome + ",</p><p>Recebemos uma solicitação para redefinir a senha da sua conta FlixView.</p><p><a href=\"" + link + "\" style=\"display:inline-block;padding:12px 20px;background:#e50914;color:#fff;text-decoration:none;border-radius:5px\">Redefinir senha</a></p><p>Este link expira em 30 minutos e pode ser usado uma única vez.</p><p>Se você não solicitou esta alteração, ignore este e-mail.</p></div>"
    });
}

async function enviarAutorizacaoEmail(usuario, token) {
    var transporteAtivo = obterTransporte();
    var link = obterBaseAplicacao() + "/usuarios/email/autorizar/" + encodeURIComponent(token);
    var nome = escaparHtml(usuario.nome || "");
    await transporteAtivo.sendMail({
        from: process.env.SMTP_FROM,
        to: usuario.email,
        subject: "Autorizar alteração de e-mail | FlixView",
        text: "Olá" + (usuario.nome ? " " + usuario.nome : "") + ",\n\nFoi solicitada uma alteração do e-mail da sua conta. Autorize pelo link (válido por 30 minutos e de uso único):\n" + link + "\n\nSe não reconhece a solicitação, ignore esta mensagem.",
        html: "<div style=\"font-family:Arial,sans-serif;color:#222;max-width:600px;margin:auto\"><h1>Alteração de e-mail</h1><p>Olá " + nome + ",</p><p>Recebemos uma solicitação para alterar o e-mail da sua conta FlixView.</p><p><a href=\"" + link + "\" style=\"display:inline-block;padding:12px 20px;background:#e50914;color:#fff;text-decoration:none;border-radius:5px\">Autorizar alteração</a></p><p>Este link expira em 30 minutos e pode ser usado uma única vez. Se não reconhece a solicitação, ignore esta mensagem.</p></div>"
    });
}

async function enviarCodigoAlteracaoEmail(usuario, codigo) {
    var transporteAtivo = obterTransporte();
    var nome = escaparHtml(usuario.nome || "");
    await transporteAtivo.sendMail({
        from: process.env.SMTP_FROM,
        to: usuario.email,
        subject: "Código de confirmação de e-mail | FlixView",
        text: "Olá" + (usuario.nome ? " " + usuario.nome : "") + ",\n\nSeu código para confirmar o novo e-mail é " + codigo + ". Ele expira em 30 minutos e pode ser usado uma única vez.",
        html: "<div style=\"font-family:Arial,sans-serif;color:#222;max-width:600px;margin:auto\"><h1>Confirme seu novo e-mail</h1><p>Olá " + nome + ",</p><p>Use este código para concluir a alteração do e-mail da sua conta FlixView:</p><p style=\"font-size:28px;font-weight:bold;letter-spacing:6px;color:#e50914\">" + codigo + "</p><p>O código expira em 30 minutos e pode ser usado uma única vez.</p></div>"
    });
}

async function enviarCodigoConfirmacaoSenha(usuario, codigo) {
    var transporteAtivo = obterTransporte();
    var nome = escaparHtml(usuario.nome || "");
    await transporteAtivo.sendMail({
        from: process.env.SMTP_FROM,
        to: usuario.email,
        subject: "Confirmacao de alteracao de senha | FlixView",
        text: "Ola" + (usuario.nome ? " " + usuario.nome : "") + ",\n\nSeu codigo para confirmar a alteracao da senha e " + codigo + ". Ele expira em 10 minutos e pode ser usado uma unica vez. Se nao solicitou esta alteracao, ignore esta mensagem.",
        html: "<div style=\"font-family:Arial,sans-serif;color:#222;max-width:600px;margin:auto\"><h1>Confirme sua nova senha</h1><p>Ola " + nome + ",</p><p>Use este codigo para concluir a alteracao da senha da sua conta FlixView:</p><p style=\"font-size:28px;font-weight:bold;letter-spacing:6px;color:#e50914\">" + codigo + "</p><p>O codigo expira em 10 minutos e pode ser usado uma unica vez.</p><p>Se nao solicitou esta alteracao, ignore esta mensagem.</p></div>"
    });
}

module.exports = {
    enviarRecuperacao: enviarRecuperacao,
    enviarAutorizacaoEmail: enviarAutorizacaoEmail,
    enviarCodigoAlteracaoEmail: enviarCodigoAlteracaoEmail,
    enviarCodigoConfirmacaoSenha: enviarCodigoConfirmacaoSenha,
    obterUrlRetornoAutorizacaoEmail: obterUrlRetornoAutorizacaoEmail,
    validarConfiguracaoAutorizacaoEmail: validarConfiguracaoAutorizacaoEmail
};
