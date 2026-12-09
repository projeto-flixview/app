var crypto = require("crypto");

var CATEGORIAS = ["Positivo", "Alerta", "Oportunidade", "Risco"];
var QUADRANTES = {
    POPULAR_BEM_AVALIADO: "Alta popularidade e alta avaliação",
    POPULAR_AVALIACAO_BAIXA: "Alta popularidade e baixa avaliação",
    POUCO_POPULAR_BEM_AVALIADO: "Baixa popularidade e alta avaliação",
    POUCO_POPULAR_AVALIACAO_BAIXA: "Baixa popularidade e baixa avaliação"
};

function numeroOuNulo(valor) {
    if (valor === null || valor === undefined || valor === "") return null;
    var numero = Number(valor);
    return Number.isFinite(numero) ? numero : null;
}

function mediana(valores) {
    if (!valores.length) return null;
    var ordenados = valores.slice().sort(function (a, b) { return a - b; });
    var meio = Math.floor(ordenados.length / 2);
    return ordenados.length % 2 ? ordenados[meio] : (ordenados[meio - 1] + ordenados[meio]) / 2;
}

function obterTitulo(row) {
    var popularidade = numeroOuNulo(row.popularity);
    var avaliacao = numeroOuNulo(row.vote_average);
    var votos = numeroOuNulo(row.vote_count);
    if (popularidade !== null && popularidade < 0) popularidade = null;
    if (avaliacao !== null && (avaliacao < 0 || avaliacao > 10)) avaliacao = null;
    if (votos !== null && votos < 0) votos = null;
    var ano = row.release_date instanceof Date
        ? row.release_date.getFullYear()
        : row.release_date ? Number(String(row.release_date).slice(0, 4)) : null;
    var generos = typeof row.generos === "string" && row.generos
        ? row.generos.split("|").filter(Boolean).map(function (item) {
            var separador = item.indexOf(":");
            return { idGenero: Number(item.slice(0, separador)), nome: item.slice(separador + 1) };
        })
        : Array.isArray(row.generos) ? row.generos : [];
    return {
        idTitulo: Number(row.idTitulo),
        titulo: row.title || "Título sem nome",
        ano: Number.isInteger(ano) ? ano : null,
        popularidade: popularidade,
        avaliacao: avaliacao,
        totalVotos: votos,
        generos: generos
    };
}

function classificarQuadrante(titulo, limites) {
    if (titulo.popularidade === null || titulo.avaliacao === null || titulo.totalVotos === null || titulo.totalVotos <= 0) {
        return { codigo: "DADOS_INSUFICIENTES", categoria: "Dados insuficientes", motivo: "Popularidade e avaliação com pelo menos um voto são necessárias para classificar." };
    }
    if (limites.popularidade === null || limites.avaliacao === null) {
        return { codigo: "DADOS_INSUFICIENTES", categoria: "Dados insuficientes", motivo: "Não há dados suficientes no recorte para calcular os limites dos quadrantes." };
    }

    var popAlta = titulo.popularidade >= limites.popularidade;
    var notaAlta = titulo.avaliacao >= limites.avaliacao;
    if (popAlta && notaAlta) return { codigo: "POPULAR_BEM_AVALIADO", categoria: QUADRANTES.POPULAR_BEM_AVALIADO };
    if (popAlta && !notaAlta) return { codigo: "POPULAR_AVALIACAO_BAIXA", categoria: QUADRANTES.POPULAR_AVALIACAO_BAIXA };
    if (!popAlta && notaAlta) return { codigo: "POUCO_POPULAR_BEM_AVALIADO", categoria: QUADRANTES.POUCO_POPULAR_BEM_AVALIADO };
    return { codigo: "POUCO_POPULAR_AVALIACAO_BAIXA", categoria: QUADRANTES.POUCO_POPULAR_AVALIACAO_BAIXA };
}

function hash(valor) {
    return crypto.createHash("sha256").update(valor).digest("hex");
}

function criarInsight(scopeHash, tipo, categoria, titulo, descricao, metricas, envolvidos) {
    var chaves = envolvidos.slice().sort(function (a, b) { return String(a).localeCompare(String(b)); });
    var fingerprint = hash(JSON.stringify({ scopeHash: scopeHash, tipo: tipo, envolvidos: chaves }));
    return { fingerprint: fingerprint, tipo: tipo, categoria: categoria, titulo: titulo, descricao: descricao, metricas: metricas };
}

function gerarInsights(titulos, porGenero, limites, filtros, scopeHash) {
    var minimoGrupo = 3;
    var limiteConcentracao = 0.4;
    var maxInsights = 4;
    var grupos = new Map();
    var classificados = titulos.filter(function (titulo) {
        var quadrante = classificarQuadrante(titulo, limites);
        if (quadrante.codigo === "DADOS_INSUFICIENTES") return false;
        if (!grupos.has(quadrante.codigo)) grupos.set(quadrante.codigo, []);
        grupos.get(quadrante.codigo).push(titulo);
        return true;
    });
    var candidatos = [];
    var definicoes = {
        POPULAR_BEM_AVALIADO: { categoria: "Positivo", observacao: "combina interesse e avaliação acima das medianas", atencao: "Essa concentração descreve o núcleo de maior tração do recorte." },
        POPULAR_AVALIACAO_BAIXA: { categoria: "Alerta", observacao: "tem popularidade alta, mas avaliação abaixo da mediana", atencao: "O contraste entre interesse e avaliação merece acompanhamento." },
        POUCO_POPULAR_BEM_AVALIADO: { categoria: "Oportunidade", observacao: "tem avaliação alta, mas popularidade abaixo da mediana", atencao: "A diferença entre avaliação e alcance pode indicar espaço para ampliar a descoberta." },
        POUCO_POPULAR_AVALIACAO_BAIXA: { categoria: "Risco", observacao: "fica abaixo das medianas de popularidade e avaliação", atencao: "A combinação sinaliza um grupo que pode merecer revisão no catálogo." }
    };
    var quantidadeValida = classificados.length;

    if (quantidadeValida >= minimoGrupo) {
        grupos.forEach(function (grupo, codigo) {
            var proporcao = grupo.length / quantidadeValida;
            if (grupo.length < minimoGrupo || proporcao < limiteConcentracao) return;
            var definicao = definicoes[codigo];
            var nomes = grupo.slice().sort(function (a, b) { return b.popularidade - a.popularidade; }).slice(0, 2).map(function (item) { return item.titulo; });
            candidatos.push({
                score: proporcao,
                insight: criarInsight(scopeHash, "CONCENTRACAO_" + codigo, definicao.categoria,
                    "Concentração: " + QUADRANTES[codigo].toLowerCase(),
                    grupo.length + " de " + quantidadeValida + " títulos válidos (" + (proporcao * 100).toFixed(0) + "%) " + definicao.observacao + ". " + definicao.atencao,
                    { quantidade: grupo.length, totalValido: quantidadeValida, proporcao: proporcao,
                        medianaPopularidade: limites.popularidade, medianaAvaliacao: limites.avaliacao,
                        exemplos: nomes, filtros: filtros },
                    ["quadrante:" + codigo].concat(grupo.map(function (item) { return item.idTitulo; })))
            });
        });
    }

    var generosValidos = porGenero.filter(function (genero) {
        return genero.titulosAvaliados >= minimoGrupo && genero.mediaAvaliacao !== null;
    });
    var medianaGenero = mediana(generosValidos.map(function (genero) { return genero.mediaAvaliacao; }));
    var medianaPresenca = mediana(generosValidos.map(function (genero) { return genero.quantidadeTitulos; }));
    if (medianaGenero !== null && medianaPresenca !== null && generosValidos.length >= 2) {
        generosValidos.forEach(function (genero) {
            var diferenca = genero.mediaAvaliacao - medianaGenero;
            var abaixoPresenca = genero.quantidadeTitulos < medianaPresenca;
            if (Math.abs(diferenca) < 0.5 || (diferenca <= 0 && !abaixoPresenca)) return;
            var oportunidade = diferenca > 0 && abaixoPresenca;
            var categoria = oportunidade ? "Oportunidade" : diferenca > 0 ? "Positivo" : "Alerta";
            var descricao = genero.genero + " registra média " + genero.mediaAvaliacao.toFixed(2) + " em " + genero.titulosAvaliados +
                " título(s), " + Math.abs(diferenca).toFixed(2) + " ponto(s) " + (diferenca > 0 ? "acima" : "abaixo") +
                " da mediana dos gêneros (" + medianaGenero.toFixed(2) + ").";
            if (oportunidade) descricao += " Sua presença no catálogo (" + genero.quantidadeTitulos + " título(s)) também fica abaixo da mediana de " + medianaPresenca + ".";
            else if (diferenca < 0) descricao += " A diferença é relevante para acompanhar o desempenho deste gênero.";
            candidatos.push({
                score: Math.abs(diferenca) / 10 + (oportunidade ? 0.1 : 0),
                insight: criarInsight(scopeHash, oportunidade ? "GENERO_AVALIADO_SUBREPRESENTADO" : "DESEMPENHO_GENERO",
                    categoria, oportunidade ? "Boa avaliação com baixa presença: " + genero.genero : "Avaliação de " + genero.genero + " fora do padrão central",
                    descricao,
                    { genero: genero.genero, mediaAvaliacao: genero.mediaAvaliacao, titulosAvaliados: genero.titulosAvaliados,
                        quantidadeTitulos: genero.quantidadeTitulos, medianaAvaliacaoGeneros: medianaGenero,
                        medianaPresencaGeneros: medianaPresenca, filtros: filtros },
                    ["genero:" + genero.idGenero])
            });
        });
    }

    return candidatos.sort(function (a, b) { return b.score - a.score; }).slice(0, maxInsights).map(function (item) { return item.insight; });
}

function analisar(rows, filtros) {
    filtros = filtros || {};
    var titulos = rows.map(obterTitulo);
    var soma = function (campo) {
        return titulos.reduce(function (total, item) { return total + (item[campo] === null ? 0 : item[campo]); }, 0);
    };
    var media = function (campo) {
        var valores = titulos.filter(function (item) {
            return item[campo] !== null && (campo !== "avaliacao" || (item.totalVotos !== null && item.totalVotos > 0));
        }).map(function (item) { return item[campo]; });
        return valores.length ? valores.reduce(function (total, valor) { return total + valor; }, 0) / valores.length : null;
    };
    var pontosValidos = titulos.filter(function (item) {
        return item.popularidade !== null && item.avaliacao !== null && item.avaliacao >= 0 && item.avaliacao <= 10 && item.totalVotos !== null && item.totalVotos > 0;
    });
    var limites = {
        popularidade: mediana(pontosValidos.map(function (item) { return item.popularidade; })),
        avaliacao: mediana(pontosValidos.map(function (item) { return item.avaliacao; }))
    };

    var mapaGeneros = new Map();
    titulos.forEach(function (titulo) {
        titulo.generos.forEach(function (genero) {
            if (!mapaGeneros.has(genero.idGenero)) mapaGeneros.set(genero.idGenero, { idGenero: genero.idGenero, genero: genero.nome, quantidadeTitulos: 0, somaAvaliacao: 0, titulosAvaliados: 0 });
            var registro = mapaGeneros.get(genero.idGenero);
            registro.quantidadeTitulos += 1;
            if (titulo.avaliacao !== null && titulo.totalVotos !== null && titulo.totalVotos > 0) { registro.somaAvaliacao += titulo.avaliacao; registro.titulosAvaliados += 1; }
        });
    });
    var porGenero = Array.from(mapaGeneros.values()).map(function (item) {
        return { genero: item.genero, quantidadeTitulos: item.quantidadeTitulos, titulosAvaliados: item.titulosAvaliados,
            mediaAvaliacao: item.titulosAvaliados ? item.somaAvaliacao / item.titulosAvaliados : null };
    }).sort(function (a, b) { return (b.mediaAvaliacao || -1) - (a.mediaAvaliacao || -1) || b.quantidadeTitulos - a.quantidadeTitulos; });

    var filtrosContexto = Object.assign({}, filtros);
    if (Array.isArray(filtrosContexto.generoIds)) filtrosContexto.generoIds = filtrosContexto.generoIds.slice().sort(function (a, b) { return a - b; });
    var scopeHash = hash(JSON.stringify(filtrosContexto));
    var classificados = titulos.map(function (item) {
        var estrategia = classificarQuadrante(item, limites);
        return Object.assign({}, item, { categoriaEstrategica: estrategia.categoria, codigoQuadrante: estrategia.codigo, motivoDadosInsuficientes: estrategia.motivo || null });
    });
    var pontos = pontosValidos.map(function (item) {
        var estrategia = classificarQuadrante(item, limites);
        return { idTitulo: item.idTitulo, titulo: item.titulo, x: item.popularidade, y: item.avaliacao,
            generos: item.generos.map(function (genero) { return genero.nome; }), codigoQuadrante: estrategia.codigo, categoriaEstrategica: estrategia.categoria };
    });
    var insights = gerarInsights(titulos, porGenero, limites, filtrosContexto, scopeHash);

    return {
        filtros: filtrosContexto,
        indicadores: { quantidadeTitulos: titulos.length, notaMedia: media("avaliacao"), popularidadeMedia: media("popularidade"), totalAvaliacoes: soma("totalVotos") },
        quadrantes: { limites: limites, quantidadeTitulosValidos: pontosValidos.length, pontos: pontos },
        porGenero: porGenero,
        titulosAtencao: classificados,
        insights: insights,
        scopeHash: scopeHash
    };
}

module.exports = { analisar, gerarInsights, classificarQuadrante, mediana, CATEGORIAS, QUADRANTES };
