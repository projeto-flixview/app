(function () {
    var token = sessionStorage.getItem("TOKEN_SESSAO") || "";
    var limite = 20;
    var deslocamento = 0;
    var carregamentoAtivo = false;

    var lista = document.getElementById("listaRelatorios");
    var estado = document.getElementById("estadoRelatorios");
    var erroLista = document.getElementById("erroRelatorios");
    var tentarCarregar = document.getElementById("tentarCarregarRelatorios");
    var paginaTexto = document.getElementById("relatoriosPagina");
    var botaoAnterior = document.getElementById("relatoriosAnterior");
    var botaoProxima = document.getElementById("relatoriosProxima");
    var formulario = document.getElementById("formGerarRelatorio");
    var botaoGerar = document.getElementById("gerarRelatorio");
    var estadoGerar = document.getElementById("estadoGerarRelatorio");
    var erroGerar = document.getElementById("erroGerarRelatorio");

    function requisicao(url, opcoes) {
        opcoes = opcoes || {};
        opcoes.headers = Object.assign({}, opcoes.headers || {}, {
            Authorization: "Bearer " + token
        });
        if (opcoes.body) opcoes.headers["Content-Type"] = "application/json";
        return fetch(url, opcoes);
    }

    async function lerErro(resposta) {
        var dados = await resposta.json().catch(function () { return {}; });
        return new Error(dados.erro || "Não foi possível concluir a solicitação.");
    }

    function textoSeguro(valor) {
        return String(valor === null || valor === undefined ? "" : valor).replace(/[&<>"']/g, function (caractere) {
            return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[caractere];
        });
    }

    function formatarData(valor) {
        if (!valor) return "Data não disponível";
        var data = new Date(valor);
        return Number.isNaN(data.getTime()) ? "Data não disponível" : data.toLocaleString("pt-BR");
    }

    function baixarBlob(blob, nomeArquivo) {
        var url = URL.createObjectURL(blob);
        var link = document.createElement("a");
        link.href = url;
        link.download = nomeArquivo || "relatorio.pdf";
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    }

    function nomeArquivoDaResposta(resposta, padrao) {
        var disposicao = resposta.headers.get("Content-Disposition") || "";
        var correspondencia = disposicao.match(/filename="?([^";]+)"?/i);
        return correspondencia ? correspondencia[1] : padrao;
    }

    function renderizarRelatorios(relatorios, total) {
        if (!relatorios.length) {
            lista.innerHTML = '<p class="relatorios-vazio">Nenhum relatório salvo ainda.</p>';
        } else {
            lista.innerHTML = relatorios.map(function (relatorio) {
                return '<article class="relatorio-card" data-relatorio-id="' + Number(relatorio.idRelatorio) + '">' +
                    '<div class="relatorio-card-conteudo"><h3>' + textoSeguro(relatorio.nome) + '</h3>' +
                    (relatorio.descricao ? '<p class="relatorio-descricao">' + textoSeguro(relatorio.descricao) + '</p>' : '') +
                    '<p class="relatorio-data">Gerado em ' + textoSeguro(formatarData(relatorio.dataGeracao)) + '</p></div>' +
                    '<div class="relatorio-acoes">' +
                    (relatorio.temSnapshot
                        ? '<button type="button" class="relatorio-baixar">Baixar PDF</button>'
                        : '<span class="relatorio-sem-pdf">PDF indisponível para este relatório antigo</span>') +
                    '<button type="button" class="relatorio-excluir">Excluir</button></div></article>';
            }).join("");
        }

        var pagina = Math.floor(deslocamento / limite) + 1;
        var totalPaginas = Math.max(1, Math.ceil(total / limite));
        paginaTexto.textContent = "Página " + pagina + " de " + totalPaginas + " · " + total + " relatório(s)";
        botaoAnterior.disabled = deslocamento <= 0;
        botaoProxima.disabled = deslocamento + limite >= total;
    }

    async function carregarRelatorios() {
        if (carregamentoAtivo) return;
        carregamentoAtivo = true;
        estado.textContent = "Carregando relatórios…";
        erroLista.hidden = true;
        tentarCarregar.hidden = true;
        botaoAnterior.disabled = true;
        botaoProxima.disabled = true;
        try {
            var query = new URLSearchParams({ limite: String(limite), deslocamento: String(deslocamento) });
            var resposta = await requisicao("/dashboard/relatorios?" + query.toString());
            if (!resposta.ok) throw await lerErro(resposta);
            var dados = await resposta.json();
            var relatorios = Array.isArray(dados.relatorios) ? dados.relatorios : [];
            var total = Number.isSafeInteger(Number(dados.total)) ? Number(dados.total) : relatorios.length;
            renderizarRelatorios(relatorios, total);
            estado.textContent = relatorios.length ? "" : "Seu histórico está vazio.";
        } catch (erro) {
            lista.innerHTML = "";
            estado.textContent = "";
            erroLista.textContent = erro.message || "Não foi possível carregar o histórico.";
            erroLista.hidden = false;
            tentarCarregar.hidden = false;
            paginaTexto.textContent = "";
        } finally {
            carregamentoAtivo = false;
        }
    }

    function obterFiltrosAtuais() {
        var valor = function (id) {
            var campo = document.getElementById(id);
            return campo && campo.value !== "" ? campo.value : null;
        };
        return {
            generoId: valor("filtroGenero"),
            anoInicio: valor("filtroAnoInicio"),
            anoFim: valor("filtroAnoFim"),
            avaliacaoMin: valor("filtroNotaMin"),
            avaliacaoMax: valor("filtroNotaMax"),
            popularidadeMin: valor("filtroPopularidadeMin"),
            popularidadeMax: valor("filtroPopularidadeMax")
        };
    }

    formulario.addEventListener("submit", async function (evento) {
        evento.preventDefault();
        erroGerar.hidden = true;
        estadoGerar.textContent = "Gerando PDF…";
        botaoGerar.disabled = true;

        try {
            var resposta = await requisicao("/dashboard/relatorios/pdf", {
                method: "POST",
                body: JSON.stringify({
                    nome: document.getElementById("relatorioNome").value.trim(),
                    descricao: document.getElementById("relatorioDescricao").value.trim() || null,
                    filtros: obterFiltrosAtuais()
                })
            });
            if (!resposta.ok) throw await lerErro(resposta);
            var blob = await resposta.blob();
            baixarBlob(blob, nomeArquivoDaResposta(resposta, "relatorio.pdf"));
            estadoGerar.textContent = "Relatório gerado e baixado.";
            deslocamento = 0;
            await carregarRelatorios();
        } catch (erro) {
            estadoGerar.textContent = "";
            erroGerar.textContent = erro.message || "Não foi possível gerar o relatório.";
            erroGerar.hidden = false;
        } finally {
            botaoGerar.disabled = false;
        }
    });

    lista.addEventListener("click", async function (evento) {
        var cartao = evento.target.closest("[data-relatorio-id]");
        if (!cartao) return;
        var id = cartao.dataset.relatorioId;
        var acaoBaixar = evento.target.closest(".relatorio-baixar");
        var acaoExcluir = evento.target.closest(".relatorio-excluir");

        if (acaoBaixar) {
            acaoBaixar.disabled = true;
            acaoBaixar.textContent = "Preparando…";
            try {
                var resposta = await requisicao("/dashboard/relatorios/" + encodeURIComponent(id) + "/pdf");
                if (!resposta.ok) throw await lerErro(resposta);
                baixarBlob(await resposta.blob(), nomeArquivoDaResposta(resposta, "relatorio-" + id + ".pdf"));
            } catch (erro) {
                erroLista.textContent = erro.message || "Não foi possível baixar este relatório.";
                erroLista.hidden = false;
            } finally {
                acaoBaixar.disabled = false;
                acaoBaixar.textContent = "Baixar PDF";
            }
        }

        if (acaoExcluir) {
            var confirmou = await window.FlixViewFeedback.askConfirmation({
                titulo: "Excluir relatório",
                mensagem: "Deseja excluir este registro do histórico?",
                confirmarTexto: "Excluir registro"
            });
            if (!confirmou) return;
            acaoExcluir.disabled = true;
            try {
                var respostaExclusao = await requisicao("/dashboard/relatorios/" + encodeURIComponent(id), { method: "DELETE" });
                if (!respostaExclusao.ok) throw await lerErro(respostaExclusao);
                if (deslocamento > 0 && lista.children.length === 1) deslocamento = Math.max(0, deslocamento - limite);
                await carregarRelatorios();
            } catch (erro) {
                erroLista.textContent = erro.message || "Não foi possível excluir o relatório.";
                erroLista.hidden = false;
                acaoExcluir.disabled = false;
            }
        }
    });

    botaoAnterior.addEventListener("click", function () {
        deslocamento = Math.max(0, deslocamento - limite);
        carregarRelatorios();
    });
    botaoProxima.addEventListener("click", function () {
        deslocamento += limite;
        carregarRelatorios();
    });
    tentarCarregar.addEventListener("click", carregarRelatorios);

    window.addEventListener("dashboard:pagechange", function (evento) {
        if (evento.detail.pagina === "relatorios") carregarRelatorios();
    });
    carregarRelatorios();
})();
