var database = require("../database/config");
var crypto = require("crypto");

async function iniciar(idUsuario, emailNovo, hashToken) {
    var conexao = await database.obterConexao();
    try {
        await conexao.beginTransaction();
        var resultadoUsuario = await conexao.execute("SELECT idUsuario, nome, email FROM usuario WHERE idUsuario = ? FOR UPDATE;", [idUsuario]);
        if (!resultadoUsuario[0].length) { await conexao.rollback(); return { tipo: "nao-encontrado" }; }
        var usuario = resultadoUsuario[0][0];
        if (usuario.email.toLowerCase() === emailNovo.toLowerCase()) { await conexao.rollback(); return { tipo: "igual" }; }
        var existentes = await conexao.execute("SELECT idUsuario FROM usuario WHERE LOWER(email) = LOWER(?) LIMIT 1;", [emailNovo]);
        if (existentes[0].length) { await conexao.rollback(); return { tipo: "duplicado" }; }
        await conexao.execute("UPDATE emailAlteracao SET utilizado = 1, tokenAutorizacaoHash = NULL WHERE fkUsuario = ? AND utilizado = 0 AND dataExpiracao <= CURRENT_TIMESTAMP;", [idUsuario]);
        var pendentes = await conexao.execute(
            "SELECT idAlteracao, emailNovo, autorizado, CEIL(GREATEST(0, TIMESTAMPDIFF(MICROSECOND, CURRENT_TIMESTAMP, DATE_ADD(dataCriacao, INTERVAL 60 SECOND)) / 1000000)) AS segundosRestantes FROM emailAlteracao WHERE fkUsuario = ? AND utilizado = 0 AND dataExpiracao > CURRENT_TIMESTAMP ORDER BY idAlteracao DESC LIMIT 1 FOR UPDATE;",
            [idUsuario]
        );
        if (pendentes[0].length) {
            var pendente = pendentes[0][0];
            await conexao.rollback();
            return { tipo: "pendente", usuario: usuario, solicitacao: pendente, mesmoEmail: pendente.emailNovo.toLowerCase() === emailNovo.toLowerCase() };
        }
        var recentes = await conexao.execute("SELECT idAlteracao, CEIL(GREATEST(0, TIMESTAMPDIFF(MICROSECOND, CURRENT_TIMESTAMP, DATE_ADD(dataCriacao, INTERVAL 5 MINUTE)) / 1000000)) AS segundosRestantes FROM emailAlteracao WHERE fkUsuario = ? AND autorizado = 1 AND utilizado = 1 AND codigoConfirmacaoHash IS NULL AND dataCriacao > DATE_SUB(CURRENT_TIMESTAMP, INTERVAL 5 MINUTE) LIMIT 1;", [idUsuario]);
        if (recentes[0].length) { await conexao.rollback(); return { tipo: "limite", segundosRestantes: Number(recentes[0][0].segundosRestantes || 0) }; }
        var insercao = await conexao.execute(
            "INSERT INTO emailAlteracao (fkUsuario, emailAtual, emailNovo, tokenAutorizacaoHash, dataExpiracao) VALUES (?, ?, ?, ?, DATE_ADD(CURRENT_TIMESTAMP, INTERVAL 30 MINUTE));",
            [idUsuario, usuario.email, emailNovo, hashToken]
        );
        await conexao.commit();
        return { tipo: "criado", idAlteracao: insercao[0].insertId, usuario: usuario };
    } catch (erro) {
        await conexao.rollback();
        throw erro;
    } finally { conexao.release(); }
}

async function invalidarEnvioFalho(idUsuario, idAlteracao) {
    return database.executar(
        "UPDATE emailAlteracao SET utilizado = 1, tokenAutorizacaoHash = NULL, codigoConfirmacaoHash = NULL WHERE fkUsuario = ? AND idAlteracao = ? AND utilizado = 0 AND autorizado = 0;",
        [idUsuario, idAlteracao]
    );
}

async function restaurarAutorizacaoFalhaEnvio(idUsuario, idAlteracao, hashNovo, hashAnterior, expiracaoAnterior, criacaoAnterior) {
    return database.executar(
        "UPDATE emailAlteracao SET tokenAutorizacaoHash = ?, dataExpiracao = ?, dataCriacao = ? WHERE fkUsuario = ? AND idAlteracao = ? AND utilizado = 0 AND autorizado = 0 AND tokenAutorizacaoHash = ?;",
        [hashAnterior, expiracaoAnterior, criacaoAnterior, idUsuario, idAlteracao, hashNovo]
    );
}

async function reenviarAutorizacao(idUsuario, hashToken) {
    var conexao = await database.obterConexao();
    try {
        await conexao.beginTransaction();
        var encontrados = await conexao.execute(
            "SELECT e.idAlteracao, e.fkUsuario, e.emailAtual, e.emailNovo, e.tokenAutorizacaoHash, e.dataExpiracao, e.dataCriacao, u.nome, CEIL(GREATEST(0, TIMESTAMPDIFF(MICROSECOND, CURRENT_TIMESTAMP, DATE_ADD(e.dataCriacao, INTERVAL 60 SECOND)) / 1000000)) AS segundosRestantes FROM emailAlteracao e JOIN usuario u ON u.idUsuario = e.fkUsuario WHERE e.fkUsuario = ? AND e.utilizado = 0 AND e.autorizado = 0 AND e.dataExpiracao > CURRENT_TIMESTAMP ORDER BY e.idAlteracao DESC LIMIT 1 FOR UPDATE;",
            [idUsuario]
        );
        if (!encontrados[0].length) { await conexao.rollback(); return { tipo: "ausente" }; }
        var solicitacao = encontrados[0][0];
        if (Number(solicitacao.segundosRestantes) > 0) {
            await conexao.rollback();
            return { tipo: "limite", segundosRestantes: Number(solicitacao.segundosRestantes) };
        }
        await conexao.execute(
            "UPDATE emailAlteracao SET tokenAutorizacaoHash = ?, dataExpiracao = DATE_ADD(CURRENT_TIMESTAMP, INTERVAL 30 MINUTE), dataCriacao = CURRENT_TIMESTAMP WHERE idAlteracao = ? AND utilizado = 0 AND autorizado = 0;",
            [hashToken, solicitacao.idAlteracao]
        );
        await conexao.commit();
        return { tipo: "reenviado", solicitacao: solicitacao };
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
        "SELECT idAlteracao, emailNovo, autorizado, dataExpiracao, dataCriacao, (dataExpiracao <= CURRENT_TIMESTAMP) AS expirado, CEIL(GREATEST(0, TIMESTAMPDIFF(MICROSECOND, CURRENT_TIMESTAMP, DATE_ADD(dataCriacao, INTERVAL 60 SECOND)) / 1000000)) AS segundosRestantes FROM emailAlteracao WHERE fkUsuario = ? AND utilizado = 0 ORDER BY idAlteracao DESC LIMIT 1;",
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
        await conexao.execute("UPDATE emailAlteracao SET utilizado = 1, codigoConfirmacaoHash = NULL, dataCriacao = CURRENT_TIMESTAMP WHERE idAlteracao = ?;", [solicitacao.idAlteracao]);
        await conexao.commit();
        return { tipo: "concluido", email: solicitacao.emailNovo };
    } catch (erro) {
        await conexao.rollback();
        if (erro.code === "ER_DUP_ENTRY") return { tipo: "duplicado" };
        throw erro;
    } finally { conexao.release(); }
}

async function reenviarCodigo(idUsuario, hashCodigo) {
    var conexao = await database.obterConexao();
    try {
        await conexao.beginTransaction();
        var encontrados = await conexao.execute(
            "SELECT idAlteracao, fkUsuario, emailNovo, tentativas, CEIL(GREATEST(0, TIMESTAMPDIFF(MICROSECOND, CURRENT_TIMESTAMP, DATE_ADD(dataCriacao, INTERVAL 60 SECOND)) / 1000000)) AS segundosRestantes FROM emailAlteracao WHERE fkUsuario = ? AND utilizado = 0 AND autorizado = 1 AND dataExpiracao > CURRENT_TIMESTAMP ORDER BY idAlteracao DESC LIMIT 1 FOR UPDATE;",
            [idUsuario]
        );
        if (!encontrados[0].length) { await conexao.rollback(); return { tipo: "ausente" }; }
        var solicitacao = encontrados[0][0];
        if (Number(solicitacao.segundosRestantes) > 0) {
            await conexao.rollback();
            return { tipo: "cooldown", segundosRestantes: Number(solicitacao.segundosRestantes) };
        }
        if (solicitacao.tentativas >= 5) {
            await conexao.execute("UPDATE emailAlteracao SET utilizado = 1 WHERE idAlteracao = ?;", [solicitacao.idAlteracao]);
            await conexao.commit();
            return { tipo: "limite" };
        }
        await conexao.execute(
            "UPDATE emailAlteracao SET codigoConfirmacaoHash = ?, dataExpiracao = DATE_ADD(CURRENT_TIMESTAMP, INTERVAL 30 MINUTE), dataCriacao = CURRENT_TIMESTAMP WHERE idAlteracao = ?;",
            [hashCodigo, solicitacao.idAlteracao]
        );
        await conexao.commit();
        return { tipo: "atualizado", solicitacao: solicitacao };
    } catch (erro) {
        await conexao.rollback();
        throw erro;
    } finally { conexao.release(); }
}

module.exports = { iniciar: iniciar, invalidarEnvioFalho: invalidarEnvioFalho, restaurarAutorizacaoFalhaEnvio: restaurarAutorizacaoFalhaEnvio, reenviarAutorizacao: reenviarAutorizacao, autorizar: autorizar, pendente: pendente, confirmar: confirmar, reenviarCodigo: reenviarCodigo };
