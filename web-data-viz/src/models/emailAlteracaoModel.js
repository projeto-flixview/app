var database = require("../database/config");
var crypto = require("crypto");

async function iniciar(idUsuario, emailNovo, hashToken, expiracao) {
    var conexao = await database.obterConexao();
    try {
        await conexao.beginTransaction();
        var resultadoUsuario = await conexao.execute("SELECT idUsuario, nome, email FROM usuario WHERE idUsuario = ? FOR UPDATE;", [idUsuario]);
        if (!resultadoUsuario[0].length) { await conexao.rollback(); return { tipo: "nao-encontrado" }; }
        var usuario = resultadoUsuario[0][0];
        if (usuario.email.toLowerCase() === emailNovo.toLowerCase()) { await conexao.rollback(); return { tipo: "igual" }; }
        var existentes = await conexao.execute("SELECT idUsuario FROM usuario WHERE LOWER(email) = LOWER(?) LIMIT 1;", [emailNovo]);
        if (existentes[0].length) { await conexao.rollback(); return { tipo: "duplicado" }; }
        var recentes = await conexao.execute("SELECT idAlteracao FROM emailAlteracao WHERE fkUsuario = ? AND dataCriacao > DATE_SUB(CURRENT_TIMESTAMP, INTERVAL 5 MINUTE) LIMIT 1;", [idUsuario]);
        if (recentes[0].length) { await conexao.rollback(); return { tipo: "limite" }; }
        await conexao.execute("UPDATE emailAlteracao SET utilizado = 1 WHERE fkUsuario = ? AND utilizado = 0;", [idUsuario]);
        var insercao = await conexao.execute(
            "INSERT INTO emailAlteracao (fkUsuario, emailAtual, emailNovo, tokenAutorizacaoHash, dataExpiracao) VALUES (?, ?, ?, ?, ?);",
            [idUsuario, usuario.email, emailNovo, hashToken, expiracao]
        );
        await conexao.commit();
        return { tipo: "criado", idAlteracao: insercao[0].insertId, usuario: usuario };
    } catch (erro) {
        await conexao.rollback();
        throw erro;
    } finally { conexao.release(); }
}

async function autorizar(hashToken, hashCodigo) {
    var conexao = await database.obterConexao();
    try {
        await conexao.beginTransaction();
        var encontrados = await conexao.execute(
            "SELECT idAlteracao, fkUsuario, emailNovo FROM emailAlteracao WHERE tokenAutorizacaoHash = ? AND utilizado = 0 AND autorizado = 0 AND dataExpiracao > CURRENT_TIMESTAMP LIMIT 1 FOR UPDATE;",
            [hashToken]
        );
        if (!encontrados[0].length) { await conexao.rollback(); return null; }
        var solicitacao = encontrados[0][0];
        await conexao.execute("UPDATE emailAlteracao SET autorizado = 1, tokenAutorizacaoHash = NULL, codigoConfirmacaoHash = ? WHERE idAlteracao = ?;", [hashCodigo, solicitacao.idAlteracao]);
        await conexao.commit();
        return solicitacao;
    } catch (erro) {
        await conexao.rollback();
        throw erro;
    } finally { conexao.release(); }
}

async function pendente(idUsuario) {
    var resultado = await database.executar(
        "SELECT idAlteracao, emailNovo, autorizado, dataExpiracao FROM emailAlteracao WHERE fkUsuario = ? AND utilizado = 0 AND dataExpiracao > CURRENT_TIMESTAMP ORDER BY idAlteracao DESC LIMIT 1;",
        [idUsuario]
    );
    return resultado[0] || null;
}

async function confirmar(idUsuario, hashCodigo) {
    var conexao = await database.obterConexao();
    try {
        await conexao.beginTransaction();
        var encontrados = await conexao.execute(
            "SELECT idAlteracao, emailAtual, emailNovo, codigoConfirmacaoHash, tentativas FROM emailAlteracao WHERE fkUsuario = ? AND utilizado = 0 AND autorizado = 1 AND dataExpiracao > CURRENT_TIMESTAMP ORDER BY idAlteracao DESC LIMIT 1 FOR UPDATE;",
            [idUsuario]
        );
        if (!encontrados[0].length) { await conexao.rollback(); return { tipo: "ausente" }; }
        var solicitacao = encontrados[0][0];
        if (solicitacao.tentativas >= 5) {
            await conexao.execute("UPDATE emailAlteracao SET utilizado = 1 WHERE idAlteracao = ?;", [solicitacao.idAlteracao]);
            await conexao.commit();
            return { tipo: "limite" };
        }
        var armazenado = Buffer.from(solicitacao.codigoConfirmacaoHash || "", "hex");
        var recebido = Buffer.from(hashCodigo, "hex");
        var valido = armazenado.length === recebido.length && crypto.timingSafeEqual(armazenado, recebido);
        await conexao.execute("UPDATE emailAlteracao SET tentativas = tentativas + 1 WHERE idAlteracao = ?;", [solicitacao.idAlteracao]);
        if (!valido) { await conexao.commit(); return { tipo: "codigo-invalido" }; }
        var atualizar = await conexao.execute("UPDATE usuario SET email = ? WHERE idUsuario = ? AND email = ?;", [solicitacao.emailNovo, idUsuario, solicitacao.emailAtual]);
        if (!atualizar[0].affectedRows) { await conexao.rollback(); return { tipo: "conflito" }; }
        await conexao.execute("UPDATE emailAlteracao SET utilizado = 1, codigoConfirmacaoHash = NULL WHERE idAlteracao = ?;", [solicitacao.idAlteracao]);
        await conexao.commit();
        return { tipo: "concluido", email: solicitacao.emailNovo };
    } catch (erro) {
        await conexao.rollback();
        if (erro.code === "ER_DUP_ENTRY") return { tipo: "duplicado" };
        throw erro;
    } finally { conexao.release(); }
}

async function reenviarCodigo(idUsuario, hashCodigo, expiracao) {
    var conexao = await database.obterConexao();
    try {
        await conexao.beginTransaction();
        var encontrados = await conexao.execute(
            "SELECT idAlteracao, fkUsuario, emailNovo, tentativas FROM emailAlteracao WHERE fkUsuario = ? AND utilizado = 0 AND autorizado = 1 AND dataExpiracao > CURRENT_TIMESTAMP ORDER BY idAlteracao DESC LIMIT 1 FOR UPDATE;",
            [idUsuario]
        );
        if (!encontrados[0].length) { await conexao.rollback(); return { tipo: "ausente" }; }
        var solicitacao = encontrados[0][0];
        if (solicitacao.tentativas >= 5) {
            await conexao.execute("UPDATE emailAlteracao SET utilizado = 1 WHERE idAlteracao = ?;", [solicitacao.idAlteracao]);
            await conexao.commit();
            return { tipo: "limite" };
        }
        await conexao.execute(
            "UPDATE emailAlteracao SET codigoConfirmacaoHash = ?, dataExpiracao = ? WHERE idAlteracao = ?;",
            [hashCodigo, expiracao, solicitacao.idAlteracao]
        );
        await conexao.commit();
        return { tipo: "atualizado", solicitacao: solicitacao };
    } catch (erro) {
        await conexao.rollback();
        throw erro;
    } finally { conexao.release(); }
}

module.exports = { iniciar: iniciar, autorizar: autorizar, pendente: pendente, confirmar: confirmar, reenviarCodigo: reenviarCodigo };
