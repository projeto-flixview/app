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
var tiposPermitidos = ["titulos", "genero", "ano", "popularidade", "avaliacao", "combinado", "colunas"];
var categoriasPermitidas = ["titulos", "genero", "ano", "popularidade", "avaliacao", "colunas"];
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
    var tipo = dados.tipo === undefined ? "combinado" : dados.tipo;

    if (tiposPermitidos.indexOf(tipo) === -1) return { erro: "Selecione um tipo de preset válido." };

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

    var filtros = dados.filtros && typeof dados.filtros === "object" && !Array.isArray(dados.filtros) ? dados.filtros : {};
    var generos = filtros.generoIds !== undefined ? filtros.generoIds : (dados.generos === undefined ? [] : dados.generos);
    if (!Array.isArray(generos) || generos.some(function (id) {
        return !Number.isSafeInteger(Number(id)) || Number(id) < 1;
    }) || new Set(generos.map(Number)).size !== generos.length) {
        return { erro: "A seleção contém gêneros inválidos ou repetidos." };
    }
    var camposNumericos = ["anoInicio", "anoFim", "avaliacaoMin", "avaliacaoMax", "popularidadeMin", "popularidadeMax"];
    var titulos = filtros.tituloIds === undefined ? [] : filtros.tituloIds;
    if (!Array.isArray(titulos) || titulos.length > 1000 || titulos.some(function (id) { return !Number.isSafeInteger(Number(id)) || Number(id) < 1; }) || new Set(titulos.map(Number)).size !== titulos.length) return { erro: "A seleção contém títulos inválidos ou repetidos." };
    titulos = titulos.map(Number);
    var filtrosValidados = { generoIds: generos.map(Number), tituloIds: titulos };
    for (var i = 0; i < camposNumericos.length; i += 1) {
        var campo = camposNumericos[i];
        var valor = filtros[campo];
        if (valor === undefined || valor === null || valor === "") { filtrosValidados[campo] = null; continue; }
        var numero = Number(valor);
        var minimo = campo.indexOf("ano") === 0 ? 1800 : 0;
        var maximo = campo.indexOf("ano") === 0 ? 9999 : (campo.indexOf("avaliacao") === 0 ? 10 : 1000000000000);
        if (!Number.isFinite(numero) || (campo.indexOf("ano") === 0 && !Number.isInteger(numero)) || numero < minimo || numero > maximo) {
            return { erro: "O filtro " + campo + " é inválido." };
        }
        filtrosValidados[campo] = numero;
    }
    [["anoInicio", "anoFim"], ["avaliacaoMin", "avaliacaoMax"], ["popularidadeMin", "popularidadeMax"]].forEach(function (par) {
        if (filtrosValidados[par[0]] !== null && filtrosValidados[par[1]] !== null && filtrosValidados[par[0]] > filtrosValidados[par[1]]) {
            filtrosValidados.erro = "A faixa " + par[0] + " / " + par[1] + " é inválida.";
        }
    });
    if (filtrosValidados.erro) return { erro: filtrosValidados.erro };
    if ((tipo === "genero" || tipo === "combinado") && generos.length) {
        // Os IDs dos gêneros são validados contra o catálogo no fluxo de gravação.
    } else if (tipo === "genero" && !generos.length) {
        return { erro: "Selecione ao menos um gênero para este preset." };
    }
    var filtroAtivo = generos.length > 0 || titulos.length > 0 || camposNumericos.some(function (campo) { return filtrosValidados[campo] !== null; });
    if (tipo !== "colunas" && !filtroAtivo) return { erro: "Configure ao menos um filtro para este preset." };
    if ((tipo === "titulos" && !titulos.length) || (tipo === "ano" && !filtrosValidados.anoInicio && !filtrosValidados.anoFim) ||
        (tipo === "avaliacao" && filtrosValidados.avaliacaoMin === null && filtrosValidados.avaliacaoMax === null) ||
        (tipo === "popularidade" && filtrosValidados.popularidadeMin === null && filtrosValidados.popularidadeMax === null)) {
        return { erro: "Preencha ao menos um campo do tipo de preset escolhido." };
    }
    var categorias = dados.categorias;
    if (categorias === undefined) {
        categorias = [];
        if (titulos.length) categorias.push("titulos");
        if (generos.length) categorias.push("genero");
        if (filtrosValidados.anoInicio !== null || filtrosValidados.anoFim !== null) categorias.push("ano");
        if (filtrosValidados.avaliacaoMin !== null || filtrosValidados.avaliacaoMax !== null) categorias.push("avaliacao");
        if (filtrosValidados.popularidadeMin !== null || filtrosValidados.popularidadeMax !== null) categorias.push("popularidade");
        if (!categorias.length && tipo === "colunas") categorias.push("colunas");
    }
    if (!Array.isArray(categorias) || !categorias.length || categorias.some(function (categoria) { return categoriasPermitidas.indexOf(categoria) === -1; }) || new Set(categorias).size !== categorias.length) return { erro: "Selecione categorias válidas e sem repetição." };
    var verificacoes = [
        ["titulos", Boolean(titulos.length)], ["genero", Boolean(generos.length)],
        ["ano", filtrosValidados.anoInicio !== null || filtrosValidados.anoFim !== null],
        ["avaliacao", filtrosValidados.avaliacaoMin !== null || filtrosValidados.avaliacaoMax !== null],
        ["popularidade", filtrosValidados.popularidadeMin !== null || filtrosValidados.popularidadeMax !== null]
    ];
    if (verificacoes.some(function (item) { return (categorias.indexOf(item[0]) !== -1) !== item[1]; })) return { erro: "Configure os campos das categorias selecionadas." };
    return { nome: nome, tipo: categorias.length > 1 ? "combinado" : categorias[0], categorias: categorias, colunas: unicas, generos: generos.map(Number), filtros: filtrosValidados };
}

function validarGeneros(generos) {
    if (!generos.length) return Promise.resolve(true);
    return presetModel.listarGeneros().then(function (catalogo) {
        var ids = new Set(catalogo.map(function (item) { return Number(item.idGenero); }));
        return generos.every(function (id) { return ids.has(id); });
    });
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
                    var filtros = JSON.parse(preset.colunas);
                    preset.generos = filtros && !Array.isArray(filtros) && Array.isArray(filtros.generos) ? filtros.generos : [];
                    preset.tipo = filtros && !Array.isArray(filtros) && tiposPermitidos.indexOf(filtros.tipo) !== -1 ? filtros.tipo : null;
                    preset.filtros = filtros && !Array.isArray(filtros) && filtros.filtros ? filtros.filtros : { generoIds: preset.generos, anoInicio: null, anoFim: null, avaliacaoMin: null, avaliacaoMax: null, popularidadeMin: null, popularidadeMax: null };
                    if (!preset.filtros.tituloIds) preset.filtros.tituloIds = [];
                    preset.categorias = filtros && !Array.isArray(filtros) && Array.isArray(filtros.categorias) ? filtros.categorias : (preset.tipo === "combinado" ? undefined : (preset.tipo ? [preset.tipo] : undefined));
                    preset.colunas = Array.isArray(filtros) ? filtros : (Array.isArray(filtros.colunas) ? filtros.colunas : []);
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

    return Promise.all([validarGeneros(preset.generos), presetModel.listarTitulosPorIds(preset.filtros.tituloIds)]).then(function (validacoes) {
    var validos = validacoes[0];
    if (!validos) return res.status(400).json({ erro: "Selecione apenas gêneros existentes no catálogo." });
    var titulosValidos = new Set(validacoes[1].map(function (item) { return Number(item.idTitulo); }));
    if (preset.filtros.tituloIds.some(function (id) { return !titulosValidos.has(id); })) return res.status(400).json({ erro: "Selecione apenas títulos existentes no catálogo." });
    var dadosPersistidos = { tipo: preset.tipo, categorias: preset.categorias, colunas: preset.colunas, generos: preset.generos, filtros: preset.filtros };
    var operacao = atualizar
        ? presetModel.buscarPorId(idUsuario, idPreset).then(function (existentes) {
            if (existentes.length === 0) {
                return { naoEncontrado: true };
            }
            return presetModel.atualizar(idUsuario, idPreset, preset.nome, dadosPersistidos);
        })
        : presetModel.cadastrar(idUsuario, preset.nome, dadosPersistidos);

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
    }).catch(function (erro) { tratarErroBanco(res, "Não foi possível validar os filtros do preset.", erro); });
}

function cadastrar(req, res) {
    return salvar(req, res, false);
}

function atualizar(req, res) {
    return salvar(req, res, true);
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

function listarGeneros(req, res) {
    presetModel.listarGeneros().then(function (generos) { res.status(200).json(generos); })
        .catch(function (erro) { tratarErroBanco(res, "Não foi possível carregar os gêneros.", erro); });
}

module.exports = {
    validarPreset,
    listar,
    cadastrar,
    atualizar,
    deletar,
    listarTitulos,
    listarGeneros
};
