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
    var grupos = new Map();
    titulos.forEach(function (titulo) {
        var quadrante = classificarQuadrante(titulo, limites);
        if (quadrante.codigo === "DADOS_INSUFICIENTES") return;
        if (!grupos.has(quadrante.codigo)) grupos.set(quadrante.codigo, []);
        grupos.get(quadrante.codigo).push(titulo);
    });

    var definicoes = [
        ["POPULAR_BEM_AVALIADO", "Positivo", "Títulos com popularidade e avaliação acima ou na mediana", "Há títulos no quadrante de alta popularidade e alta avaliação."],
        ["POPULAR_AVALIACAO_BAIXA", "Alerta", "Popularidade alta com avaliação abaixo da mediana", "Estes títulos atraem interesse, mas suas avaliações ficam abaixo da mediana do recorte."],
        ["POUCO_POPULAR_BEM_AVALIADO", "Oportunidade", "Títulos bem avaliados com popularidade abaixo da mediana", "Estes títulos têm boa avaliação e podem merecer maior destaque no catálogo."],
        ["POUCO_POPULAR_AVALIACAO_BAIXA", "Risco", "Popularidade e avaliação abaixo da mediana", "Estes títulos aparecem abaixo das medianas nas duas dimensões analisadas."]
    ];
    var insights = [];
    definicoes.forEach(function (definicao) {
        var grupo = grupos.get(definicao[0]) || [];
        if (!grupo.length) return;
        var listaNomes = grupo.slice(0, 5).map(function (item) { return item.titulo; }).join(", ");
        var adicional = grupo.length > 5 ? " e mais " + (grupo.length - 5) + " título(s)" : "";
        insights.push(criarInsight(scopeHash, "QUADRANTE_" + definicao[0], definicao[1], definicao[2],
            definicao[3] + " No recorte: " + listaNomes + adicional + ".",
            { quantidade: grupo.length, titulos: grupo.map(function (item) { return item.idTitulo; }), limites: limites, filtros: filtros },
            grupo.map(function (item) { return item.idTitulo; })));
    });

    var generosValidos = porGenero.filter(function (genero) { return genero.titulosAvaliados > 0 && genero.mediaAvaliacao !== null; });
    var medianaGenero = mediana(generosValidos.map(function (genero) { return genero.mediaAvaliacao; }));
    var medianaPresenca = mediana(porGenero.map(function (genero) { return genero.quantidadeTitulos; }));
    var generosBemAvaliados = generosValidos.filter(function (genero) {
        return genero.titulosAvaliados >= 2 && genero.mediaAvaliacao > medianaGenero && genero.quantidadeTitulos >= medianaPresenca;
    });
    if (generosBemAvaliados.length) {
        var nomesBemAvaliados = generosBemAvaliados.map(function (g) { return g.genero + " (" + g.mediaAvaliacao.toFixed(2) + ")"; }).join(", ");
        insights.push(criarInsight(scopeHash, "GENEROS_BEM_AVALIADOS_COM_PRESENCA", "Positivo",
            "Gêneros com avaliação acima da mediana", nomesBemAvaliados + " apresentam média superior a " + medianaGenero.toFixed(2) +
            " e presença no catálogo igual ou acima da mediana de " + medianaPresenca + " título(s).",
            { generos: generosBemAvaliados.map(function (g) { return { idGenero: g.idGenero, nome: g.genero, media: g.mediaAvaliacao, titulos: g.quantidadeTitulos }; }),
                medianaAvaliacaoGeneros: medianaGenero, medianaPresencaGeneros: medianaPresenca, filtros: filtros },
            generosBemAvaliados.map(function (g) { return "genero:" + g.idGenero; })));
    }

    var generosOportunidade = generosValidos.filter(function (genero) {
        return genero.titulosAvaliados >= 2 && genero.mediaAvaliacao >= medianaGenero && genero.quantidadeTitulos < medianaPresenca;
    });
    if (generosOportunidade.length) {
        var nomesOportunidade = generosOportunidade.map(function (g) { return g.genero + " (média " + g.mediaAvaliacao.toFixed(2) + ", " + g.quantidadeTitulos + " título(s))"; }).join(", ");
        insights.push(criarInsight(scopeHash, "GENEROS_BEM_AVALIADOS_SUBREPRESENTADOS", "Oportunidade",
            "Gêneros bem avaliados com menor presença", nomesOportunidade + " têm média igual ou acima de " + medianaGenero.toFixed(2) +
            ", mas aparecem em menos títulos que a mediana de presença (" + medianaPresenca + ").",
            { generos: generosOportunidade.map(function (g) { return { idGenero: g.idGenero, nome: g.genero, media: g.mediaAvaliacao, titulos: g.quantidadeTitulos }; }),
                medianaAvaliacaoGeneros: medianaGenero, medianaPresencaGeneros: medianaPresenca, filtros: filtros },
            generosOportunidade.map(function (g) { return "genero:" + g.idGenero; })));
    }
    return insights;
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

    var scopeHash = hash(JSON.stringify(filtros));
    var classificados = titulos.map(function (item) {
        var estrategia = classificarQuadrante(item, limites);
        return Object.assign({}, item, { categoriaEstrategica: estrategia.categoria, codigoQuadrante: estrategia.codigo, motivoDadosInsuficientes: estrategia.motivo || null });
    });
    var pontos = pontosValidos.map(function (item) {
        var estrategia = classificarQuadrante(item, limites);
        return { idTitulo: item.idTitulo, titulo: item.titulo, x: item.popularidade, y: item.avaliacao,
            generos: item.generos.map(function (genero) { return genero.nome; }), codigoQuadrante: estrategia.codigo, categoriaEstrategica: estrategia.categoria };
    });
    var insights = gerarInsights(titulos, porGenero, limites, filtros, scopeHash);

    return {
        filtros: filtros,
        indicadores: { quantidadeTitulos: titulos.length, notaMedia: media("avaliacao"), popularidadeMedia: media("popularidade"), totalAvaliacoes: soma("totalVotos") },
        quadrantes: { limites: limites, quantidadeTitulosValidos: pontosValidos.length, pontos: pontos },
        porGenero: porGenero,
        titulosAtencao: classificados,
        insights: insights,
        scopeHash: scopeHash
    };
}

module.exports = { analisar, gerarInsights, classificarQuadrante, mediana, CATEGORIAS, QUADRANTES };
