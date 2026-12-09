(function () {
    var token = sessionStorage.getItem("TOKEN_SESSAO") || "";
    var filtros = ["filtroGenero", "filtroAnoInicio", "filtroAnoFim", "filtroNotaMin", "filtroNotaMax", "filtroPopularidadeMin", "filtroPopularidadeMax"];
    var graficoDispersao = null;
    var graficoDesempenho = null;
    var graficoGeneros = null;
    var dadosAtuais = null;
    var buscaReviews = "";
    var deslocamentoReviews = 0;
    var versaoReviews = 0;
    var limiteReviews = 30;
    var timerFiltro = null;
    var timerBusca = null;
    var sequenciaBusca = 0;
    var sequenciaDashboard = 0;
    var presetsDashboard = [];
    var presetAtivoDashboard = null;
    var generosPresetAtivo = null;
    var titulosPresetAtivo = null;
    var atualizandoFiltrosPreset = false;

    var coresQuadrantes = {
        POPULAR_BEM_AVALIADO: "#2ecc71",
        POPULAR_AVALIACAO_BAIXA: "#f1c40f",
        POUCO_POPULAR_BEM_AVALIADO: "#3498db",
        POUCO_POPULAR_AVALIACAO_BAIXA: "#E50914"
    };

    function requisicao(url, opcoes) {
        opcoes = opcoes || {};
        opcoes.headers = Object.assign({}, opcoes.headers || {}, { Authorization: "Bearer " + token });
        if (opcoes.body) opcoes.headers["Content-Type"] = "application/json";
        return fetch(url, opcoes).then(async function (resposta) {
            var dados = await resposta.json().catch(function () { return {}; });
            if (!resposta.ok) throw new Error(dados.erro || "Não foi possível carregar os dados da Dashboard.");
            return dados;
        });
    }

    function textoSeguro(valor) {
        return String(valor === null || valor === undefined ? "" : valor).replace(/[&<>"']/g, function (caractere) {
            return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[caractere];
        });
    }

    function numero(valor, casas) {
        if (valor === null || valor === undefined || !Number.isFinite(Number(valor))) return "—";
        return Number(valor).toLocaleString("pt-BR", { maximumFractionDigits: casas === undefined ? 2 : casas });
    }

    function obterFiltros() {
        var valor = function (id) { var campo = document.getElementById(id); return campo && campo.value !== "" ? campo.value : null; };
        return {
            generoId: generosPresetAtivo && generosPresetAtivo.length > 1 ? null : (generosPresetAtivo && generosPresetAtivo.length === 1 ? generosPresetAtivo[0] : valor("filtroGenero")),
            generoIds: generosPresetAtivo && generosPresetAtivo.length > 1 ? generosPresetAtivo.slice() : undefined,
            tituloIds: titulosPresetAtivo ? titulosPresetAtivo.slice() : undefined,
            anoInicio: valor("filtroAnoInicio"),
            anoFim: valor("filtroAnoFim"),
            avaliacaoMin: valor("filtroNotaMin"),
            avaliacaoMax: valor("filtroNotaMax"),
            popularidadeMin: valor("filtroPopularidadeMin"),
            popularidadeMax: valor("filtroPopularidadeMax")
        };
    }

    function atualizarOpcoes(opcoes) {
        var genero = document.getElementById("filtroGenero");
        opcoes.generos.forEach(function (item) {
            var option = document.createElement("option");
            option.value = item.idGenero;
            option.textContent = item.nome;
            genero.appendChild(option);
        });
        ["filtroAnoInicio", "filtroAnoFim"].forEach(function (id) {
            var campo = document.getElementById(id);
            opcoes.anos.forEach(function (ano) {
                var option = document.createElement("option");
                option.value = ano;
                option.textContent = ano;
                campo.appendChild(option);
            });
        });
    }

    function formatarContexto(limites) {
        return limites.popularidade === null || limites.avaliacao === null
            ? "Medianas indisponíveis: o recorte não tem títulos suficientes com popularidade, avaliação e pelo menos um voto."
            : "Medianas do recorte — popularidade: " + numero(limites.popularidade) + " · avaliação: " + numero(limites.avaliacao, 2) + ". Títulos na análise: " + (dadosAtuais.quadrantes.quantidadeTitulosValidos || 0) + ".";
    }


    function criarGraficoDispersao(canvasId, dados, limites) {
        var canvas = document.getElementById(canvasId);
        if (!canvas || typeof Chart === "undefined") return null;
        var codigos = Object.keys(coresQuadrantes);
        var grupos = codigos.map(function (codigo) {
            return { codigo: codigo, nome: nomeQuadrante(codigo), titulos: dados.quadrantes.pontos.filter(function (ponto) { return ponto.codigoQuadrante === codigo; }) };
        });
        var primeiroGraficoDashboard = canvasId === "graficoDispersao";
        var rotulos = grupos.map(function (grupo) { return grupo.nome.replace(" e ", "\ne "); });
        var ticksEixoX = primeiroGraficoDashboard
            ? { display: false }
            : { color: "#ddd", maxRotation: 0, minRotation: 0, autoSkip: false };
        return new Chart(canvas, {
            type: "bar",
            data: { labels: rotulos, datasets: [{
                label: "Títulos",
                data: grupos.map(function (grupo) { return grupo.titulos.length; }),
                backgroundColor: grupos.map(function (grupo) { return coresQuadrantes[grupo.codigo]; }),
                borderRadius: 5,
                limites: limites,
                titulosPorGrupo: grupos.map(function (grupo) { return grupo.titulos; })
            }] },
            options: {
                responsive: true, maintainAspectRatio: false,
                plugins: {
                    legend: { display: false },
                    tooltip: { callbacks: { label: function (context) {
                        var grupo = context.dataset.titulosPorGrupo[context.dataIndex] || [];
                        return ["Títulos: " + numero(grupo.length, 0),
                            "Mediana de popularidade: " + numero(limites.popularidade),
                            "Mediana de avaliação: " + numero(limites.avaliacao, 2)];
                    }, afterLabel: function (context) {
                        var grupo = context.dataset.titulosPorGrupo[context.dataIndex] || [];
                        return grupo.slice(0, 8).map(function (titulo) {
                            return titulo.titulo + " · popularidade " + numero(titulo.x) + " · avaliação " + numero(titulo.y, 1);
                        }).concat(grupo.length > 8 ? ["e mais " + (grupo.length - 8) + " título(s)"] : []);
                    } } }
                },
                scales: {
                    x: { title: { display: true, text: "Classificação", color: "#ddd", display: !primeiroGraficoDashboard }, ticks: ticksEixoX, grid: { display: false } },
                    y: { beginAtZero: true, title: { display: true, text: "Quantidade de títulos", color: "#ddd" }, ticks: { color: "#bbb", precision: 0 }, grid: { color: "rgba(255,255,255,.1)" } }
                }
            }
        });
    }

    function nomeQuadrante(codigo) {
        return {
            POPULAR_BEM_AVALIADO: "Alta popularidade e alta avaliação",
            POPULAR_AVALIACAO_BAIXA: "Alta popularidade e baixa avaliação",
            POUCO_POPULAR_BEM_AVALIADO: "Baixa popularidade e alta avaliação",
            POUCO_POPULAR_AVALIACAO_BAIXA: "Baixa popularidade e baixa avaliação"
        }[codigo] || "Quadrante";
    }

    function renderizarDispersoes(dados) {
        var limites = dados.quadrantes.limites;
        document.getElementById("limitesQuadrantesDesempenho").textContent = formatarContexto(limites);
        var semDados = dados.quadrantes.pontos.length === 0;
        document.getElementById("semPontos").hidden = !semDados;
        document.getElementById("semPontosDesempenho").hidden = !semDados;
        if (graficoDispersao) graficoDispersao.destroy();
        if (graficoDesempenho) graficoDesempenho.destroy();
        graficoDispersao = criarGraficoDispersao("graficoDispersao", dados, limites);
        graficoDesempenho = criarGraficoDispersao("graficoDesempenho", dados, limites);
    }

    function renderizarGeneros(generos) {
        var tbody = document.getElementById("tabelaGeneros");
        if (!generos.length) tbody.innerHTML = '<tr><td colspan="3">Nenhum gênero encontrado no recorte.</td></tr>';
        else tbody.innerHTML = generos.map(function (item) {
            return "<tr><td>" + textoSeguro(item.genero) + "</td><td>" + numero(item.mediaAvaliacao, 2) + "</td><td>" + numero(item.quantidadeTitulos, 0) + "</td></tr>";
        }).join("");
        configurarListaExpansivel(tbody, document.getElementById("toggleGeneros"), 5);

        if (graficoGeneros) graficoGeneros.destroy();
        if (typeof Chart === "undefined") return;
        var avaliados = generos.filter(function (item) { return item.mediaAvaliacao !== null; }).slice().reverse();
        graficoGeneros = new Chart(document.getElementById("graficoGeneros"), {
            type: "bar",
            data: { labels: avaliados.map(function (item) { return item.genero; }), datasets: [{ label: "Média de avaliação", data: avaliados.map(function (item) { return item.mediaAvaliacao; }), backgroundColor: "#E50914", borderRadius: 4 }] },
            options: { indexAxis: "y", responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: {
                x: { min: 0, max: 10, ticks: { color: "#bbb" }, grid: { color: "rgba(255,255,255,.1)" } },
                y: { ticks: { color: "#ddd" }, grid: { display: false } }
            } }
        });
    }

    function configurarListaExpansivel(tbody, botao, limite) {
        var linhas = Array.from(tbody.querySelectorAll("tr"));
        var expandida = botao.getAttribute("aria-expanded") === "true";
        botao.hidden = linhas.length <= limite;
        linhas.forEach(function (linha, indice) { linha.hidden = !expandida && indice >= limite; });
        botao.textContent = expandida ? "Exibir menos" : "Exibir mais";
        botao.setAttribute("aria-expanded", expandida ? "true" : "false");
    }

    [
        ["toggleGeneros", "tabelaGeneros"],
        ["toggleAtencao", "tabelaAtencao"]
    ].forEach(function (configuracao) {
        var botao = document.getElementById(configuracao[0]);
        botao.addEventListener("click", function () {
            botao.setAttribute("aria-expanded", botao.getAttribute("aria-expanded") === "true" ? "false" : "true");
            configurarListaExpansivel(document.getElementById(configuracao[1]), botao, 5);
        });
    });

    function renderizarAtencao(titulos) {
        var corpo = document.getElementById("tabelaAtencao");
        if (!titulos.length) { corpo.innerHTML = '<tr><td colspan="5">Nenhum título corresponde aos filtros.</td></tr>'; configurarListaExpansivel(corpo, document.getElementById("toggleAtencao"), 5); return; }
        corpo.innerHTML = titulos.map(function (item) {
            var insuficiente = item.codigoQuadrante === "DADOS_INSUFICIENTES";
            var motivo = insuficiente ? ' title="' + textoSeguro(item.motivoDadosInsuficientes) + '"' : "";
            var tag = insuficiente ? " insuficiente" : "";
            return "<tr><td>" + textoSeguro(item.titulo) + "</td><td>" + numero(item.popularidade) + "</td><td>" + numero(item.avaliacao, 1) + "</td><td>" + textoSeguro(item.generos.map(g => g.nome).join(", ") || "—") + "</td><td><span class=\"categoria-estrategica" + tag + "\"" + motivo + ">" + textoSeguro(item.categoriaEstrategica) + "</span></td></tr>";
        }).join("");
        configurarListaExpansivel(corpo, document.getElementById("toggleAtencao"), 5);
    }

    function formatarFiltros(filtrosAplicados) {
        if (!filtrosAplicados) return "Sem filtros adicionais.";
        var nomes = { anoInicio: "ano inicial", anoFim: "ano final", avaliacaoMin: "nota mínima", avaliacaoMax: "nota máxima", popularidadeMin: "popularidade mínima", popularidadeMax: "popularidade máxima" };
        var partes = [];
        var generos = Array.isArray(filtrosAplicados.generoIds) ? filtrosAplicados.generoIds : (filtrosAplicados.generoId ? [filtrosAplicados.generoId] : []);
        if (generos.length) partes.push("gêneros: " + generos.join(", "));
        Object.keys(nomes).forEach(function (key) {
            if (filtrosAplicados[key] !== null && filtrosAplicados[key] !== undefined && filtrosAplicados[key] !== "") partes.push(nomes[key] + ": " + filtrosAplicados[key]);
        });
        return partes.length ? partes.join(" · ") : "Sem filtros adicionais.";
    }

    function renderizarInsights(insights, filtrosAplicados) {
        var alvo = document.getElementById("insightsAtuais");
        var contexto = document.getElementById("insightsContexto");
        contexto.textContent = "Recorte analisado: " + formatarFiltros(filtrosAplicados);
        if (!insights.length) {
            alvo.innerHTML = '<p class="estado-vazio">Não há achados que atinjam os critérios de volume e diferença neste recorte. Com poucos títulos avaliados, as medianas e comparações podem não ser representativas.</p>';
            return;
        }
        var classe = { positivo: "positivo", alerta: "alerta", atenção: "alerta", oportunidade: "oportunidade", risco: "risco" };
        alvo.innerHTML = insights.map(function (insight) {
            var metricas = insight.metricas || {};
            var evidencia;
            if (metricas.proporcao !== undefined) {
                evidencia = metricas.quantidade + " de " + metricas.totalValido + " títulos válidos (" + numero(metricas.proporcao * 100, 0) + "%) · medianas: popularidade " + numero(metricas.medianaPopularidade) + ", avaliação " + numero(metricas.medianaAvaliacao, 2);
                if (metricas.exemplos && metricas.exemplos.length) evidencia += " · exemplos: " + metricas.exemplos.join(", ");
            } else {
                evidencia = metricas.titulosAvaliados + " título(s) avaliados de " + metricas.quantidadeTitulos + " no gênero · média " + numero(metricas.mediaAvaliacao, 2) + " · mediana entre gêneros " + numero(metricas.medianaAvaliacaoGeneros, 2);
                if (metricas.medianaPresencaGeneros !== undefined) evidencia += " · mediana de presença " + numero(metricas.medianaPresencaGeneros, 0);
            }
            var categoriaNormalizada = typeof insight.categoria === "string" ? insight.categoria.trim().toLocaleLowerCase("pt-BR") : "";
            var classeVisual = classe[categoriaNormalizada] || "neutro";
            return '<article class="insight-card ' + classeVisual + '"><span class="insight-categoria">' + textoSeguro(insight.categoria) + '</span><h2>' + textoSeguro(insight.titulo) + '</h2><p>' + textoSeguro(insight.descricao) + '</p><p class="insight-metricas"><strong>Evidência</strong> · ' + textoSeguro(evidencia) + '</p></article>';
        }).join("");
    }

    function renderizarIndicadores(indicadores) {
        document.getElementById("kpiTitulos").textContent = numero(indicadores.quantidadeTitulos, 0);
        document.getElementById("kpiNotaMedia").textContent = numero(indicadores.notaMedia, 2);
        document.getElementById("kpiPopularidade").textContent = numero(indicadores.popularidadeMedia, 2);
        document.getElementById("kpiAvaliacoes").textContent = numero(indicadores.totalAvaliacoes, 0);
    }

    function limparAnalise() {
        renderizarIndicadores({ quantidadeTitulos: null, notaMedia: null, popularidadeMedia: null, totalAvaliacoes: null });
        if (graficoDispersao) graficoDispersao.destroy();
        if (graficoDesempenho) graficoDesempenho.destroy();
        if (graficoGeneros) graficoGeneros.destroy();
        graficoDispersao = graficoDesempenho = graficoGeneros = null;
        document.getElementById("tabelaGeneros").innerHTML = '<tr><td colspan="3">Dados indisponíveis.</td></tr>';
        document.getElementById("tabelaAtencao").innerHTML = '<tr><td colspan="5">Dados indisponíveis.</td></tr>';
        document.getElementById("insightsAtuais").innerHTML = '<p class="estado-vazio">Insights indisponíveis enquanto a análise não puder ser carregada.</p>';
        document.getElementById("limitesQuadrantesDesempenho").textContent = "";
        document.getElementById("semPontos").hidden = false;
        document.getElementById("semPontosDesempenho").hidden = false;
    }

    async function carregarDashboard() {
        var versao = ++sequenciaDashboard;
        var status = document.getElementById("estadoDashboard");
        var erro = document.getElementById("erroDashboard");
        erro.hidden = true;
        status.textContent = "Atualizando análise…";
        try {
            var dados = await requisicao("/dashboard/analytics", { method: "POST", body: JSON.stringify({ filtros: obterFiltros() }) });
            if (versao !== sequenciaDashboard) return;
            dadosAtuais = dados;
            renderizarIndicadores(dados.indicadores);
            renderizarDispersoes(dados);
            renderizarGeneros(dados.porGenero);
            renderizarAtencao(dados.titulosAtencao);
            document.getElementById("insightsAtuais") && renderizarInsights(dados.insights, dados.filtros);
            status.textContent = dados.indicadores.quantidadeTitulos + " título(s) no recorte · classificação válida para " + dados.quadrantes.quantidadeTitulosValidos + " título(s).";
        } catch (falha) {
            if (versao !== sequenciaDashboard) return;
            limparAnalise();
            status.textContent = "";
            erro.textContent = falha.message;
            erro.hidden = false;
        }
    }

    function agendarAtualizacao() {
        clearTimeout(timerFiltro);
        timerFiltro = setTimeout(carregarDashboard, 250);
    }

    function parametrosHistorico() {
        var query = new URLSearchParams();
        var mapa = { historicoCategoria: "categoria", historicoStatus: "status", historicoOrdem: "ordem", historicoDataInicio: "dataInicio", historicoDataFim: "dataFim" };
        Object.keys(mapa).forEach(function (id) {
            var input = document.getElementById(id);
            if (input.value) query.set(mapa[id], input.value);
        });
        return query.toString();
    }

    async function carregarHistorico() {
        var corpo = document.getElementById("tabelaHistorico");
        var status = document.getElementById("estadoHistorico");
        status.textContent = "Carregando histórico…";
        try {
            var dados = await requisicao("/dashboard/insights/historico?" + parametrosHistorico());
            status.textContent = dados.insights.length + " registro(s) exibido(s).";
            if (!dados.insights.length) { corpo.innerHTML = '<tr><td colspan="5">Nenhum insight para estes filtros.</td></tr>'; return; }
            corpo.innerHTML = dados.insights.map(function (item) {
                var evidencias = item.metricas && item.metricas.titulos ? item.metricas.titulos.length + " título(s)" : item.metricas && item.metricas.generos ? item.metricas.generos.length + " gênero(s)" : textoSeguro(item.metricas && item.metricas.genero || "Métricas disponíveis no registro");
                var filtrosTxt = formatarFiltros(item.metricas && item.metricas.filtros);
                var statusCss = item.status === "ATIVO" ? "ativo" : "";
                return "<tr><td>" + textoSeguro(new Date(item.identificado_em).toLocaleString("pt-BR")) + "</td><td>" + textoSeguro(item.categoria) + "</td><td><strong>" + textoSeguro(item.titulo) + "</strong><br>" + textoSeguro(item.descricao) + "</td><td><span class=\"status-insight " + statusCss + "\">" + (item.status === "ATIVO" ? "Ativo" : "Resolvido") + "</span></td><td>" + evidencias + "<br><small>" + textoSeguro(filtrosTxt) + "</small></td></tr>";
            }).join("");
        } catch (falha) {
            status.textContent = falha.message;
            corpo.innerHTML = '<tr><td colspan="5">Não foi possível consultar o histórico.</td></tr>';
        }
    }

    function montarReview(review) {
        var rating = review.rating === null || review.rating === "" ? "Avaliação não informada" : "Avaliação: " + textoSeguro(review.rating);
        return '<article class="review-card"><header class="review-card-header"><div><p class="eyebrow">' + textoSeguro(review.titulo || "Título não identificado") + '</p><h3>' + textoSeguro(review.author || "Autor não informado") + '</h3></div><span class="review-score">' + rating + '</span></header><p class="review-text">' + textoSeguro(review.content || "Conteúdo não informado") + '</p></article>';
    }

    async function carregarReviews(anexar) {
        var versaoAtual = ++versaoReviews;
        var estado = document.getElementById("estadoReviews");
        var erro = document.getElementById("erroReviews");
        var lista = document.getElementById("listaReviews");
        erro.hidden = true;
        estado.textContent = "Carregando reviews…";
        var query = new URLSearchParams({ limite: String(limiteReviews), deslocamento: String(deslocamentoReviews) });
        if (buscaReviews) query.set("busca", buscaReviews);
        try {
            var dados = await requisicao("/dashboard/reviews?" + query.toString());
            if (versaoAtual !== versaoReviews) return;
            if (!anexar) lista.innerHTML = "";
            lista.insertAdjacentHTML("beforeend", dados.reviews.map(montarReview).join(""));
            deslocamentoReviews += dados.reviews.length;
            document.getElementById("maisReviews").hidden = !dados.temMais;
            estado.textContent = dados.reviews.length === 0 && deslocamentoReviews === 0 ? (buscaReviews ? "Nenhuma review encontrada para essa pesquisa." : "Nenhuma review cadastrada.") : deslocamentoReviews + " review(s) carregada(s).";
            if (!lista.children.length) lista.innerHTML = '<p class="estado-vazio">' + (buscaReviews ? "Nenhuma review encontrada para essa pesquisa." : "Nenhuma review cadastrada.") + '</p>';
        } catch (falha) {
            if (versaoAtual !== versaoReviews) return;
            estado.textContent = "";
            erro.textContent = falha.message;
            erro.hidden = false;
            if (!anexar) lista.innerHTML = '<p class="estado-vazio">Não foi possível carregar as reviews.</p>';
        }
    }

    document.getElementById("formBuscaReviews").addEventListener("submit", function (evento) {
        evento.preventDefault();
        buscaReviews = document.getElementById("reviewsBusca").value.trim();
        deslocamentoReviews = 0;
        document.getElementById("listaReviews").innerHTML = "";
        carregarReviews(false);
    });
    document.getElementById("maisReviews").addEventListener("click", function () { carregarReviews(true); });
    document.getElementById("limparFiltros").addEventListener("click", function () {
        filtros.forEach(function (id) { document.getElementById(id).value = ""; });
        document.querySelectorAll("#filtroGenero option").forEach(function (opcao) { opcao.selected = false; });
        presetAtivoDashboard = null;
        generosPresetAtivo = null;
        titulosPresetAtivo = null;
        sessionStorage.removeItem("ID_PRESET_DASHBOARD");
        atualizarIdentificacaoPreset();
        carregarDashboard();
    });
    filtros.forEach(function (id) { document.getElementById(id).addEventListener("input", function () { if (!atualizandoFiltrosPreset) { if (id === "filtroGenero") generosPresetAtivo = null; presetAtivoDashboard = null; sessionStorage.removeItem("ID_PRESET_DASHBOARD"); } atualizarIdentificacaoPreset(); agendarAtualizacao(); }); document.getElementById(id).addEventListener("change", function () { if (!atualizandoFiltrosPreset) { if (id === "filtroGenero") generosPresetAtivo = null; presetAtivoDashboard = null; sessionStorage.removeItem("ID_PRESET_DASHBOARD"); } atualizarIdentificacaoPreset(); agendarAtualizacao(); }); });

    function atualizarIdentificacaoPreset() {
        var alvo = document.getElementById("presetAtivo");
        if (!alvo) return;
        alvo.hidden = !presetAtivoDashboard;
        alvo.replaceChildren();
        if (!presetAtivoDashboard) return;
        alvo.appendChild(document.createTextNode("Preset ativo: " + presetAtivoDashboard.nome + " "));
        var remover = document.createElement("button");
        remover.type = "button";
        remover.className = "botao-secundario";
        remover.textContent = "Remover preset";
        remover.addEventListener("click", removerPresetDashboard);
        alvo.appendChild(remover);
    }

    function aplicarFiltrosNaInterface(filtrosPreset) {
        atualizandoFiltrosPreset = true;
        var generos = Array.isArray(filtrosPreset.generoIds) ? filtrosPreset.generoIds.map(Number) :
            (filtrosPreset.generoId ? [Number(filtrosPreset.generoId)] : []);
        generosPresetAtivo = generos;
        titulosPresetAtivo = Array.isArray(filtrosPreset.tituloIds) ? filtrosPreset.tituloIds.map(Number) : [];
        document.getElementById("filtroGenero").value = generos.length === 1 ? String(generos[0]) : "";
        var mapa = { anoInicio: "filtroAnoInicio", anoFim: "filtroAnoFim", avaliacaoMin: "filtroNotaMin", avaliacaoMax: "filtroNotaMax", popularidadeMin: "filtroPopularidadeMin", popularidadeMax: "filtroPopularidadeMax" };
        Object.keys(mapa).forEach(function (chave) { document.getElementById(mapa[chave]).value = filtrosPreset[chave] === null || filtrosPreset[chave] === undefined ? "" : filtrosPreset[chave]; });
        atualizandoFiltrosPreset = false;
    }

    function aplicarPresetDashboard(preset) {
        presetAtivoDashboard = preset;
        sessionStorage.setItem("ID_PRESET_DASHBOARD", String(preset.idPreset));
        aplicarFiltrosNaInterface(preset.filtros || { generoIds: preset.generos || [] });
        atualizarIdentificacaoPreset();
        carregarDashboard();
    }

    function removerPresetDashboard() {
        presetAtivoDashboard = null;
        generosPresetAtivo = null;
        titulosPresetAtivo = null;
        sessionStorage.removeItem("ID_PRESET_DASHBOARD");
        aplicarFiltrosNaInterface({ generoIds: [], anoInicio: null, anoFim: null, avaliacaoMin: null, avaliacaoMax: null, popularidadeMin: null, popularidadeMax: null });
        atualizarIdentificacaoPreset();
        carregarDashboard();
    }

    window.addEventListener("dashboard:aplicarpreset", function (evento) {
        var preset = evento.detail && evento.detail.preset;
        if (!preset) preset = presetsDashboard.find(function (item) { return Number(item.idPreset) === Number(evento.detail && evento.detail.idPreset); });
        if (preset) aplicarPresetDashboard(preset);
    });
    ["historicoCategoria", "historicoStatus", "historicoOrdem", "historicoDataInicio", "historicoDataFim"].forEach(function (id) { document.getElementById(id).addEventListener("change", carregarHistorico); });

    function atualizarInsights() {
        var alvo = document.getElementById("insightsAtuais");
        alvo.innerHTML = '<p class="estado-vazio">Atualizando achados do recorte selecionado…</p>';
        requisicao("/dashboard/insights/identificar", { method: "POST", body: JSON.stringify({ filtros: obterFiltros() }) }).then(function (dados) {
            renderizarInsights(dados.insights, dados.filtros);
            carregarHistorico();
        }).catch(function (erro) { alvo.innerHTML = '<p class="dashboard-error">' + textoSeguro(erro.message) + '</p>'; });
    }

    function desenharResultadosBusca(dados, mensagem) {
        var painel = document.querySelector(".dashboard-search-results");
        painel.hidden = false;
        if (mensagem) { painel.innerHTML = '<p class="search-result-message">' + textoSeguro(mensagem) + '</p>'; return; }
        var grupos = [
            { chave: "titulos", nome: "Títulos", pagina: "dashboard", texto: function (x) { return x.titulo + (x.ano ? " · " + new Date(x.ano).getFullYear() : "") + (x.generos ? " · " + x.generos : ""); } },
            { chave: "reviews", nome: "Reviews", pagina: "reviews", texto: function (x) { return (x.titulo || "Título") + " · " + (x.author || "Autor não informado") + " · " + (x.content || ""); } },
            { chave: "insights", nome: "Insights", pagina: "insights", texto: function (x) { return x.titulo + " · " + x.categoria + " · " + x.status; } }
        ];
        var html = grupos.map(function (grupo) {
            var itens = dados[grupo.chave] || [];
            if (!itens.length) return "";
            return '<section><h3>' + grupo.nome + '</h3>' + itens.map(function (item) {
                return '<a href="#' + grupo.pagina + '" class="search-result-item">' + textoSeguro(grupo.texto(item)).slice(0, 240) + '</a>';
            }).join("") + '</section>';
        }).join("");
        painel.innerHTML = html || '<p class="search-result-message">Nenhum conteúdo encontrado.</p>';
        painel.querySelectorAll("a").forEach(function (link) { link.addEventListener("click", function () { painel.hidden = true; }); });
    }

    window.addEventListener("dashboard:search", function (evento) {
        var termo = evento.detail.termo;
        var painel = document.querySelector(".dashboard-search-results");
        clearTimeout(timerBusca);
        var versao = ++sequenciaBusca;
        if (termo.length < 2) { painel.hidden = true; painel.innerHTML = ""; return; }
        timerBusca = setTimeout(function () {
            desenharResultadosBusca(null, "Pesquisando títulos, reviews e insights…");
            requisicao("/dashboard/busca?q=" + encodeURIComponent(termo)).then(function (dados) {
                if (versao === sequenciaBusca) desenharResultadosBusca(dados);
            }).catch(function (erro) { if (versao === sequenciaBusca) desenharResultadosBusca(null, erro.message); });
        }, 250);
    });

    async function carregarPreferenciasNotificacao() {
        var estado = document.getElementById("estadoNotificacoes");
        var erroAlvo = document.getElementById("erroNotificacoes");
        estado.textContent = "Carregando preferências…";
        erroAlvo.hidden = true;
        try {
            var dados = await requisicao("/dashboard/notificacoes/preferencias");
            document.querySelectorAll("[data-notification-pref]").forEach(function (campo) { campo.checked = Boolean(dados.eventos[campo.dataset.notificationPref]); });
            document.querySelectorAll("[data-insight-pref]").forEach(function (campo) { campo.checked = Boolean(dados.categoriasInsights[campo.dataset.insightPref]); });
            estado.textContent = "Preferências carregadas para " + textoSeguro(dados.email) + ".";
        } catch (falha) { estado.textContent = ""; erroAlvo.textContent = falha.message; erroAlvo.hidden = false; }
    }

    document.getElementById("salvarNotificacoes").addEventListener("click", async function () {
        var estado = document.getElementById("estadoNotificacoes");
        var erroAlvo = document.getElementById("erroNotificacoes");
        var eventos = {}; var categoriasInsights = {};
        document.querySelectorAll("[data-notification-pref]").forEach(function (campo) { eventos[campo.dataset.notificationPref] = campo.checked; });
        document.querySelectorAll("[data-insight-pref]").forEach(function (campo) { categoriasInsights[campo.dataset.insightPref] = campo.checked; });
        try {
            var retorno = await requisicao("/dashboard/notificacoes/preferencias", { method: "PUT", body: JSON.stringify({ eventos: eventos, categoriasInsights: categoriasInsights }) });
            erroAlvo.hidden = true; estado.textContent = retorno.mensagem;
            window.FlixViewFeedback.toast("Notificações salvas com sucesso", { tipo: "sucesso" });
        } catch (falha) {
            erroAlvo.textContent = falha.message; erroAlvo.hidden = false;
            window.FlixViewFeedback.toast("Não foi possível salvar as notificações.", { tipo: "erro" });
        }
    });

    window.addEventListener("dashboard:pagechange", function (evento) {
        if (evento.detail.pagina === "insights") {
            if (dadosAtuais) renderizarInsights(dadosAtuais.insights, dadosAtuais.filtros);
            else atualizarInsights();
        }
        if (evento.detail.pagina === "notificacoes") carregarPreferenciasNotificacao();
        if (evento.detail.pagina === "reviews" && !document.getElementById("listaReviews").children.length) carregarReviews(false);
        window.setTimeout(function () {
            if (graficoDispersao) graficoDispersao.resize();
            if (graficoDesempenho) graficoDesempenho.resize();
            if (graficoGeneros) graficoGeneros.resize();
        }, 0);
    });

    window.addEventListener("load", function () {
        if (!dadosAtuais || typeof Chart === "undefined") return;
        if (!graficoDispersao || !graficoGeneros || !graficoDesempenho) {
            renderizarDispersoes(dadosAtuais);
            renderizarGeneros(dadosAtuais.porGenero);
        }
    });

    var carregarPresetsDashboard = requisicao("/presets/usuario/" + encodeURIComponent(Number(sessionStorage.getItem("ID_USUARIO"))))
        .catch(function () { return []; });
    Promise.all([requisicao("/dashboard/filtros"), carregarDashboard(), carregarReviews(false), carregarPresetsDashboard])
        .then(function (resultados) {
            atualizarOpcoes(resultados[0]);
            presetsDashboard = resultados[3];
            var presetPersistido = presetsDashboard.find(function (item) { return Number(item.idPreset) === Number(sessionStorage.getItem("ID_PRESET_DASHBOARD")); });
            if (presetPersistido) aplicarPresetDashboard(presetPersistido);
        })
        .catch(function (erro) {
            var aviso = document.getElementById("erroDashboard");
            aviso.textContent = erro.message;
            aviso.hidden = false;
        });
})();
