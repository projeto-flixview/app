var relatorioModel = require("../models/relatorioModel");

var LIMITE_PADRAO = 20;
var LIMITE_MAXIMO = 100;

function erroValidacao(mensagem) {
    var erro = new Error(mensagem);
    erro.status = 400;
    return erro;
}

function validarId(valor, nome) {
    var id = typeof valor === "number" ? valor : typeof valor === "string" && /^\d+$/.test(valor) ? Number(valor) : NaN;
    if (!Number.isSafeInteger(id) || id < 1 || id > 2147483647) {
        throw erroValidacao("Informe um " + nome + " v\u00e1lido.");
    }
    return id;
}

function validarPaginacao(valor, nome, padrao, maximo) {
    if (valor === undefined || valor === null || valor === "") return padrao;
    var numero = typeof valor === "number" ? valor : typeof valor === "string" && /^\d+$/.test(valor) ? Number(valor) : NaN;
    if (!Number.isSafeInteger(numero) || numero < 0 || (maximo !== null && numero > maximo)) {
        throw erroValidacao("Informe " + nome + " como um inteiro v\u00e1lido.");
    }
    return numero;
}

function validarNome(nome) {
    if (typeof nome !== "string" || !nome.trim() || nome.trim().length > 100) {
        throw erroValidacao("O nome deve conter de 1 a 100 caracteres.");
    }
    return nome.trim();
}

function validarDescricao(descricao) {
    if (descricao === undefined || descricao === null || descricao === "") return null;
    if (typeof descricao !== "string" || descricao.length > 255) {
        throw erroValidacao("A descri\u00e7\u00e3o deve ter no m\u00e1ximo 255 caracteres.");
    }
    return descricao.trim() || null;
}

function cadastrar(idUsuario, dados, snapshot) {
    var usuarioId = validarId(idUsuario, "idUsuario");
    if (!dados || typeof dados !== "object" || Array.isArray(dados)) {
        throw erroValidacao("Informe os dados do relat\u00f3rio.");
    }
    if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) {
        throw erroValidacao("Informe um snapshot v\u00e1lido para o relat\u00f3rio.");
    }
    return relatorioModel.cadastrar(
        usuarioId,
        validarNome(dados.nome),
        validarDescricao(dados.descricao),
        snapshot
    );
}

function listarPorUsuario(idUsuario, opcoes) {
    var usuarioId = validarId(idUsuario, "idUsuario");
    opcoes = opcoes || {};
    if (typeof opcoes !== "object" || Array.isArray(opcoes)) throw erroValidacao("Informe op\u00e7\u00f5es de pagina\u00e7\u00e3o v\u00e1lidas.");

    var limite = validarPaginacao(opcoes.limite, "limite", LIMITE_PADRAO, LIMITE_MAXIMO);
    if (limite < 1) throw erroValidacao("O limite deve ser maior que zero.");
    var deslocamento = validarPaginacao(opcoes.deslocamento, "deslocamento", 0, null);
    return relatorioModel.listarPorUsuario(usuarioId, limite, deslocamento).then(function (resultado) {
        return {
            relatorios: resultado.relatorios.map(function (relatorio) {
                return {
                    idRelatorio: relatorio.idRelatorio,
                    nome: relatorio.nome,
                    descricao: relatorio.descricao,
                    dataGeracao: relatorio.dataGeracao,
                    temSnapshot: Boolean(relatorio.temSnapshot)
                };
            }),
            total: resultado.total
        };
    });
}

function buscarPorId(idUsuario, idRelatorio) {
    return relatorioModel.buscarPorId(validarId(idUsuario, "idUsuario"), validarId(idRelatorio, "idRelatorio"));
}

function obterSnapshot(idUsuario, idRelatorio) {
    return buscarPorId(idUsuario, idRelatorio).then(function (relatorio) {
        if (!relatorio || !relatorio.snapshot) return null;
        var snapshot = relatorio.snapshot;
        if (typeof snapshot === "string") {
            try { snapshot = JSON.parse(snapshot); } catch (erro) { return null; }
        }
        if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) return null;
        return { relatorio: relatorio, snapshot: snapshot };
    });
}

function deletar(idUsuario, idRelatorio) {
    return relatorioModel.deletar(validarId(idUsuario, "idUsuario"), validarId(idRelatorio, "idRelatorio"));
}

module.exports = {
    cadastrar: cadastrar,
    listarPorUsuario: listarPorUsuario,
    buscarPorId: buscarPorId,
    obterSnapshot: obterSnapshot,
    deletar: deletar,
    LIMITE_PADRAO: LIMITE_PADRAO,
    LIMITE_MAXIMO: LIMITE_MAXIMO
};
