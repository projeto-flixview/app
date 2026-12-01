var database = require("../database/config");

function autenticar(email, senha) {
    var instrucaoSql = `
        SELECT idUsuario, nome, email, senha, idCargo
        FROM usuario
        WHERE email = ?;
    `;
    return database.executar(instrucaoSql, [email]);
}

function cadastrar(nome, email, senha, idCargo) {
     if (!idCargo) {
        idCargo = 'USER0001';
    }
    
    var instrucaoSql = `
        INSERT INTO usuario (nome, email, senha, idCargo)
        VALUES (?, ?, ?, ?);
    `;
    
    return database.executar(instrucaoSql, [nome, email, senha, idCargo]);
}

function verificarPermissao(idUsuario) {
    var instrucaoSql = `
        SELECT idUsuario, nome, email, idCargo
        FROM usuario
        WHERE idUsuario = ?;
    `;
    return database.executar(instrucaoSql, [idUsuario]);
}

function atualizarSenha(idUsuario, senhaHash) {
    var instrucaoSql = "UPDATE usuario SET senha = ? WHERE idUsuario = ?;";
    return database.executar(instrucaoSql, [senhaHash, idUsuario]);
}

function obterPerfil(idUsuario) {
    return database.executar(`
        SELECT u.idUsuario, u.nome, u.email, u.idCargo, c.nomeCargo
        FROM usuario u JOIN cargo c ON c.idCargo = u.idCargo
        WHERE u.idUsuario = ?;
    `, [idUsuario]);
}

function obterSenha(idUsuario) {
    return database.executar("SELECT senha FROM usuario WHERE idUsuario = ?;", [idUsuario]);
}

function atualizarNome(idUsuario, nome) {
    return database.executar("UPDATE usuario SET nome = ? WHERE idUsuario = ?;", [nome, idUsuario]);
}

async function excluirConta(idUsuario) {
    var conexao = await database.obterConexao();
    try {
        await conexao.beginTransaction();
        await conexao.execute("DELETE FROM recuperacaoSenha WHERE fkUsuario = ?;", [idUsuario]);
        await conexao.execute("DELETE FROM emailAlteracao WHERE fkUsuario = ?;", [idUsuario]);
        await conexao.execute("DELETE FROM preset_catalogo WHERE fkUsuario = ?;", [idUsuario]);
        await conexao.execute("DELETE FROM usuario WHERE idUsuario = ?;", [idUsuario]);
        await conexao.commit();
    } catch (erro) {
        await conexao.rollback();
        throw erro;
    } finally {
        conexao.release();
    }
}

module.exports = {
    autenticar,
    cadastrar,
    verificarPermissao,
    atualizarSenha,
    obterPerfil,
    obterSenha,
    atualizarNome,
    excluirConta
};
