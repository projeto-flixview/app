var presetModel = require("../models/presetModel");

var colunasPermitidas = [
    "title",
    "genero",
    "ano",
    "popularidade",
    "avaliacao",
    "votos",
    "sinopse"
];

function inteiroPositivo(valor) {
    var texto = String(valor || "");
    if (!/^\d+$/.test(texto)) {
        return null;
    }

    var numero = Number(texto);
    return Number.isSafeInteger(numero) && numero > 0 ? numero : null;
}

function validarPreset(dados) {
    var nome = typeof dados.nome === "string" ? dados.nome.trim() : "";
    var colunas = dados.colunas;

    if (!nome || nome.length > 100) {
        return { erro: "Informe um nome com até 100 caracteres." };
    }

    if (!Array.isArray(colunas) || colunas.length < 1 || colunas.length > colunasPermitidas.length) {
        return { erro: "Selecione pelo menos uma coluna válida." };
    }

    var unicas = Array.from(new Set(colunas));
    if (unicas.length !== colunas.length || unicas.some(function (coluna) {
        return colunasPermitidas.indexOf(coluna) === -1;
    })) {
        return { erro: "A seleção contém colunas inválidas ou repetidas." };
    }

    return { nome: nome, colunas: unicas };
}

function tratarErroBanco(res, mensagem, erro) {
    if (erro.code === "ER_NO_SUCH_TABLE") {
        return res.status(503).json({
            erro: "A tabela de presets ainda não existe. Execute o script src/database/presets.sql."
        });
    }

    console.error(mensagem, erro);
    res.status(500).json({ erro: mensagem });
}

function listar(req, res) {
    var idUsuario = inteiroPositivo(req.params.idUsuario);
    if (!idUsuario) {
        return res.status(400).json({ erro: "Informe um usuário válido." });
    }

    presetModel.listarPorUsuario(idUsuario)
        .then(function (presets) {
            try {
                presets.forEach(function (preset) {
                    preset.colunas = JSON.parse(preset.colunas);
                });
            } catch (erro) {
                console.error("Um preset armazenado possui colunas inválidas:", erro);
                return res.status(500).json({ erro: "Não foi possível ler os presets salvos." });
            }
            res.status(200).json(presets);
        })
        .catch(function (erro) { tratarErroBanco(res, "Não foi possível carregar os presets.", erro); });
}

function salvar(req, res, atualizar) {
    var idUsuario = inteiroPositivo(req.params.idUsuario);
    var idPreset = atualizar ? inteiroPositivo(req.params.idPreset) : null;
    var preset = validarPreset(req.body || {});
    if (!idUsuario || (atualizar && !idPreset)) {
        return res.status(400).json({ erro: "Informe um usuário e preset válidos." });
    }
    if (preset.erro) {
        return res.status(400).json({ erro: preset.erro });
    }

    var operacao = atualizar
        ? presetModel.buscarPorId(idUsuario, idPreset).then(function (existentes) {
            if (existentes.length === 0) {
                return { naoEncontrado: true };
            }
            return presetModel.atualizar(idUsuario, idPreset, preset.nome, preset.colunas);
        })
        : presetModel.cadastrar(idUsuario, preset.nome, preset.colunas);

    operacao
        .then(function (resultado) {
            if (resultado && resultado.naoEncontrado) {
                return res.status(404).json({ erro: "Preset não encontrado para este usuário." });
            }
            if (resultado && resultado.code === "ER_NO_REFERENCED_ROW_2") {
                return res.status(404).json({ erro: "Usuário não encontrado." });
            }
            res.status(atualizar ? 200 : 201).json({
                idPreset: atualizar ? idPreset : resultado.insertId,
                mensagem: atualizar ? "Preset atualizado com sucesso." : "Preset criado com sucesso."
            });
        })
        .catch(function (erro) {
            if (erro.code === "ER_NO_REFERENCED_ROW_2") {
                return res.status(404).json({ erro: "Usuário não encontrado." });
            }
            tratarErroBanco(res, "Não foi possível salvar o preset.", erro);
        });
}

function cadastrar(req, res) {
    salvar(req, res, false);
}

function atualizar(req, res) {
    salvar(req, res, true);
}

function deletar(req, res) {
    var idUsuario = inteiroPositivo(req.params.idUsuario);
    var idPreset = inteiroPositivo(req.params.idPreset);
    if (!idUsuario || !idPreset) {
        return res.status(400).json({ erro: "Informe um usuário e preset válidos." });
    }

    presetModel.deletar(idUsuario, idPreset)
        .then(function (resultado) {
            if (resultado.affectedRows === 0) {
                return res.status(404).json({ erro: "Preset não encontrado." });
            }
            res.status(200).json({ mensagem: "Preset excluído com sucesso." });
        })
        .catch(function (erro) {
            tratarErroBanco(res, "Não foi possível excluir o preset.", erro);
        });
}

function listarTitulos(req, res) {
    presetModel.listarTitulos()
        .then(function (titulos) {
            res.status(200).json(titulos);
        })
        .catch(function (erro) {
            tratarErroBanco(res, "Não foi possível carregar os dados do catálogo.", erro);
        });
}

module.exports = {
    listar,
    cadastrar,
    atualizar,
    deletar,
    listarTitulos
};
