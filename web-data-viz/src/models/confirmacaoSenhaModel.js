var database = require("../database/config");

async function criar(idUsuario, codigoHash) {
    var conexao = await database.obterConexao();
    try {
        await conexao.beginTransaction();
        var [linhas] = await conexao.execute("SELECT idConfirmacao, dataExpiracao FROM confirmacaoSenha WHERE fkUsuario = ? FOR UPDATE;", [idUsuario]);
        if (linhas.length && new Date(linhas[0].dataExpiracao).getTime() > Date.now()) {
            await conexao.rollback();
            return false;
        }
        await conexao.execute("DELETE FROM confirmacaoSenha WHERE fkUsuario = ?;", [idUsuario]);
        await conexao.execute("INSERT INTO confirmacaoSenha (fkUsuario, codigoHash, dataExpiracao, proximoReenvio) VALUES (?, ?, DATE_ADD(NOW(), INTERVAL 10 MINUTE), DATE_ADD(NOW(), INTERVAL 1 MINUTE));", [idUsuario, codigoHash]);
        await conexao.commit();
        return true;
    } catch (erro) {
        await conexao.rollback();
        throw erro;
    } finally { conexao.release(); }
}

async function invalidar(idUsuario) {
    return database.executar("DELETE FROM confirmacaoSenha WHERE fkUsuario = ?;", [idUsuario]);
}

async function reenviar(idUsuario, codigoHash) {
    var resultado = await database.executar("UPDATE confirmacaoSenha SET codigoHash = ?, tentativas = 0, dataExpiracao = DATE_ADD(NOW(), INTERVAL 10 MINUTE), proximoReenvio = DATE_ADD(NOW(), INTERVAL 1 MINUTE) WHERE fkUsuario = ? AND dataExpiracao > NOW() AND proximoReenvio <= NOW();", [codigoHash, idUsuario]);
    if (resultado.affectedRows) return { tipo: "ok" };
    var linhas = await database.executar("SELECT dataExpiracao, proximoReenvio FROM confirmacaoSenha WHERE fkUsuario = ?;", [idUsuario]);
    if (!linhas.length || new Date(linhas[0].dataExpiracao).getTime() <= Date.now()) return { tipo: "ausente" };
    return { tipo: "cooldown", segundosRestantes: Math.max(1, Math.ceil((new Date(linhas[0].proximoReenvio).getTime() - Date.now()) / 1000)) };
}

async function confirmar(idUsuario, codigoHash) {
    var conexao = await database.obterConexao();
    try {
        await conexao.beginTransaction();
        var [linhas] = await conexao.execute("SELECT codigoHash, tentativas, dataExpiracao FROM confirmacaoSenha WHERE fkUsuario = ? FOR UPDATE;", [idUsuario]);
        if (!linhas.length || new Date(linhas[0].dataExpiracao).getTime() <= Date.now()) {
            await conexao.execute("DELETE FROM confirmacaoSenha WHERE fkUsuario = ?;", [idUsuario]);
            await conexao.commit();
            return "expirado";
        }
        var registro = linhas[0];
        if (registro.tentativas >= 5) {
            await conexao.execute("DELETE FROM confirmacaoSenha WHERE fkUsuario = ?;", [idUsuario]);
            await conexao.commit();
            return "limite";
        }
        if (registro.codigoHash !== codigoHash) {
            await conexao.execute("UPDATE confirmacaoSenha SET tentativas = tentativas + 1 WHERE fkUsuario = ?;", [idUsuario]);
            await conexao.commit();
            return "incorreto";
        }
        await conexao.execute("DELETE FROM confirmacaoSenha WHERE fkUsuario = ?;", [idUsuario]);
        await conexao.commit();
        return "ok";
    } catch (erro) {
        await conexao.rollback();
        throw erro;
    } finally { conexao.release(); }
}

module.exports = { criar: criar, invalidar: invalidar, reenviar: reenviar, confirmar: confirmar };
