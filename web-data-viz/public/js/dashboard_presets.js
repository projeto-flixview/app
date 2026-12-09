(function () {
    var colunas = [
        { chave: "title", rotulo: "Título" },
        { chave: "genero", rotulo: "Gênero" },
        { chave: "ano", rotulo: "Ano de lançamento" },
        { chave: "popularidade", rotulo: "Popularidade" },
        { chave: "avaliacao", rotulo: "Avaliação TMDB" },
        { chave: "votos", rotulo: "Número de votos" },
        { chave: "sinopse", rotulo: "Sinopse" }
    ];

    var idUsuario = Number(sessionStorage.getItem("ID_USUARIO"));
    var token = sessionStorage.getItem("TOKEN_SESSAO") || "";
    var formulario = document.getElementById("presetForm");
    var nomePreset = document.getElementById("presetName");
    var opcoesColunas = document.getElementById("presetColumns");
    var opcoesGeneros = document.getElementById("presetGenres");
    var seletorTipos = document.getElementById("presetTypePicker");
    var workspace = document.getElementById("presetWorkspace");
    var botaoVoltar = document.getElementById("backToPresetTypes");
    var tipoTitulo = document.getElementById("presetTypeTitle");
    var conjuntoCamposFiltro = document.getElementById("presetFilterFields");
    var anoInicio = document.getElementById("presetYearStart");
    var anoFim = document.getElementById("presetYearEnd");
    var botaoSalvar = document.getElementById("savePreset");
    var botaoExcluir = document.getElementById("deletePreset");
    var listaPresets = document.getElementById("savedPresetsList");
    var mensagemVazia = document.getElementById("savedPresetsEmpty");
    var mensagem = document.getElementById("presetMessage");
    var cabecalhoTabela = document.getElementById("presetTableHead");
    var corpoTabela = document.getElementById("presetTableBody");
    var contadorTabela = document.getElementById("previewCount");
    var titulos = [];
    var generosCatalogo = [];
    var anosCatalogo = [];
    var presets = [];
    var idPresetEditor = null;
    var idPresetAtivo = Number(sessionStorage.getItem("ID_PRESET_CATALOGO")) || null;
    var tipoSelecionado = null;
    var tiposPreset = {
        genero: "Gênero",
        ano: "Ano de lançamento",
        popularidade: "Popularidade",
        avaliacao: "Avaliação",
        combinado: "Filtros combinados",
        colunas: "Colunas da tabela"
    };
    var colunasPadrao = colunas.map(function (coluna) { return coluna.chave; });

    if (!Number.isInteger(idUsuario) || idUsuario < 1) {
        window.location.href = "login-cadastro.html";
        return;
    }

    function urlPresets() {
        return "/presets/usuario/" + encodeURIComponent(idUsuario);
    }

    function urlPreset(idPreset) {
        return urlPresets() + "/" + encodeURIComponent(idPreset);
    }

    function requisicao(url, opcoes) {
        opcoes = opcoes || {};
        opcoes.headers = Object.assign({}, opcoes.headers || {}, {
            Authorization: "Bearer " + token
        });
        if (opcoes.body) opcoes.headers["Content-Type"] = "application/json";
        return fetch(url, opcoes).then(function (resposta) {
            return resposta.json().catch(function () {
                return {};
            }).then(function (dados) {
                if (!resposta.ok) {
                    throw new Error(dados.erro || "Não foi possível concluir a operação.");
                }
                return dados;
            });
        });
    }

    function mostrarMensagem(texto, erro) {
        mensagem.textContent = texto;
        mensagem.classList.toggle("error", Boolean(erro));
    }

    function renderizarOpcoes(selecionadas) {
        opcoesColunas.replaceChildren();
        colunas.forEach(function (coluna) {
            var rotulo = document.createElement("label");
            rotulo.className = "preset-column-option";

            var checkbox = document.createElement("input");
            checkbox.type = "checkbox";
            checkbox.name = "colunas";
            checkbox.value = coluna.chave;
            checkbox.checked = selecionadas.indexOf(coluna.chave) !== -1;
            checkbox.addEventListener("change", renderizarTabela);

            var texto = document.createElement("span");
            texto.textContent = coluna.rotulo;
            rotulo.appendChild(checkbox);
            rotulo.appendChild(texto);
            opcoesColunas.appendChild(rotulo);
        });
    }

    function colunasSelecionadas() {
        return Array.from(opcoesColunas.querySelectorAll("input:checked")).map(function (checkbox) {
            return checkbox.value;
        });
    }

    function renderizarGeneros(selecionados) {
        opcoesGeneros.replaceChildren();
        generosCatalogo.forEach(function (genero) {
            var opcao = document.createElement("option");
            opcao.value = String(genero.idGenero);
            opcao.textContent = genero.nome;
            opcao.selected = selecionados.indexOf(Number(genero.idGenero)) !== -1;
            opcoesGeneros.appendChild(opcao);
        });
    }

    function generosSelecionados() {
        return Array.from(opcoesGeneros.selectedOptions).map(function (opcao) { return Number(opcao.value); });
    }

    function obterFiltrosPreset() {
        function valor(id, tipo) { var campo = document.getElementById(id); return tipoPermitido(tipo) && campo.value !== "" ? campo.value : null; }
        return { generoIds: tipoSelecionado === "genero" || tipoSelecionado === "combinado" ? generosSelecionados() : [],
            anoInicio: valor("presetYearStart", "ano"), anoFim: valor("presetYearEnd", "ano"),
            avaliacaoMin: valor("presetRatingMin", "avaliacao"), avaliacaoMax: valor("presetRatingMax", "avaliacao"),
            popularidadeMin: valor("presetPopularityMin", "popularidade"), popularidadeMax: valor("presetPopularityMax", "popularidade") };
    }

    function tipoPermitido(tipo) { return tipoSelecionado === "combinado" || tipoSelecionado === tipo; }

    function inferirTipo(preset) {
        if (preset.tipo && tiposPreset[preset.tipo]) return preset.tipo;
        var filtros = preset.filtros || {};
        var ativos = [];
        if ((filtros.generoIds || preset.generos || []).length) ativos.push("genero");
        if (filtros.anoInicio !== null && filtros.anoInicio !== undefined || filtros.anoFim !== null && filtros.anoFim !== undefined) ativos.push("ano");
        if (filtros.avaliacaoMin !== null && filtros.avaliacaoMin !== undefined || filtros.avaliacaoMax !== null && filtros.avaliacaoMax !== undefined) ativos.push("avaliacao");
        if (filtros.popularidadeMin !== null && filtros.popularidadeMin !== undefined || filtros.popularidadeMax !== null && filtros.popularidadeMax !== undefined) ativos.push("popularidade");
        return ativos.length > 1 ? "combinado" : (ativos[0] || "colunas");
    }

    function mostrarEditor(tipo, preset) {
        tipoSelecionado = tiposPreset[tipo] ? tipo : "colunas";
        seletorTipos.hidden = true;
        workspace.hidden = false;
        tipoTitulo.textContent = tiposPreset[tipoSelecionado];
        conjuntoCamposFiltro.hidden = tipoSelecionado === "colunas";
        document.querySelectorAll("[data-filter-field]").forEach(function (campo) {
            campo.hidden = tipoSelecionado !== "combinado" && campo.dataset.filterField !== tipoSelecionado;
        });
        document.querySelector("[data-field-type='colunas']").hidden = tipoSelecionado !== "colunas";
        idPresetEditor = preset ? Number(preset.idPreset) : null;
        nomePreset.value = preset ? preset.nome : "";
        renderizarOpcoes(preset ? preset.colunas : colunasPadrao);
        carregarFiltrosPreset(preset ? (preset.filtros || { generoIds: preset.generos || [] }) : { generoIds: [] });
        botaoSalvar.textContent = preset ? "Salvar alterações" : "Criar preset";
        botaoExcluir.hidden = !preset;
        mensagem.textContent = "Configure " + tiposPreset[tipoSelecionado].toLocaleLowerCase("pt-BR") + " e salve para aplicar à Dashboard.";
        workspace.scrollIntoView({ behavior: "smooth", block: "start" });
    }

    function carregarFiltrosPreset(filtros) {
        filtros = filtros || {};
        renderizarGeneros(Array.isArray(filtros.generoIds) ? filtros.generoIds.map(Number) : []);
        var campos = { anoInicio: "presetYearStart", anoFim: "presetYearEnd", avaliacaoMin: "presetRatingMin", avaliacaoMax: "presetRatingMax", popularidadeMin: "presetPopularityMin", popularidadeMax: "presetPopularityMax" };
        Object.keys(campos).forEach(function (chave) { document.getElementById(campos[chave]).value = filtros[chave] === null || filtros[chave] === undefined ? "" : filtros[chave]; });
    }

    function renderizarLista() {
        listaPresets.replaceChildren();
        mensagemVazia.hidden = presets.length > 0;

        presets.forEach(function (preset) {
            var item = document.createElement("li");
            item.className = "saved-preset";
            if (Number(preset.idPreset) === idPresetAtivo) item.classList.add("active");

            var detalhes = document.createElement("div");
            detalhes.className = "saved-preset-details";
            var nome = document.createElement("strong");
            nome.textContent = preset.nome;
            var resumo = document.createElement("span");
            var totalGeneros = Array.isArray(preset.generos) ? preset.generos.length : 0;
            resumo.textContent = tiposPreset[inferirTipo(preset)] + " · " + preset.colunas.length + (preset.colunas.length === 1 ? " coluna" : " colunas") +
                (totalGeneros ? " · " + totalGeneros + (totalGeneros === 1 ? " gênero" : " gêneros") : "");
            detalhes.appendChild(nome);
            detalhes.appendChild(resumo);

            var botaoUsar = document.createElement("button");
            botaoUsar.type = "button";
            botaoUsar.textContent = "Aplicar na Dashboard";
            botaoUsar.setAttribute("aria-pressed", Number(preset.idPreset) === idPresetAtivo ? "true" : "false");
            botaoUsar.addEventListener("click", function () {
                idPresetAtivo = Number(preset.idPreset);
                renderizarLista();
                window.location.hash = "#dashboard";
                window.setTimeout(function () {
                    window.dispatchEvent(new CustomEvent("dashboard:aplicarpreset", { detail: { preset: preset } }));
                }, 0);
            });

            var botaoEditar = document.createElement("button");
            botaoEditar.type = "button";
            botaoEditar.className = "preset-edit";
            botaoEditar.textContent = "Editar";
            botaoEditar.addEventListener("click", function () { mostrarEditor(inferirTipo(preset), preset); });

            item.appendChild(detalhes);
            item.appendChild(botaoUsar);
            item.appendChild(botaoEditar);
            listaPresets.appendChild(item);
        });
    }

    function selecionarPreset(preset) {
        idPresetEditor = Number(preset.idPreset);
        idPresetAtivo = idPresetEditor;
        sessionStorage.setItem("ID_PRESET_CATALOGO", String(idPresetAtivo));
        mostrarEditor(inferirTipo(preset), preset);
        renderizarLista();
        renderizarTabela();
        mostrarMensagem("Preset \"" + preset.nome + "\" selecionado para uso.");
    }

    function renderizarTabela() {
        var selecionadas = colunasSelecionadas();
        var filtrosGenero = generosSelecionados();
        var titulosFiltrados = filtrosGenero.length ? titulos.filter(function (titulo) {
            var ids = String(titulo.genero || "").split("|").filter(Boolean).map(function (item) { return Number(item.split(":")[0]); });
            return filtrosGenero.some(function (id) { return ids.indexOf(id) !== -1; });
        }) : titulos;
        cabecalhoTabela.replaceChildren();
        corpoTabela.replaceChildren();
        contadorTabela.textContent = titulosFiltrados.length + (titulosFiltrados.length === 1 ? " título" : " títulos");

        if (selecionadas.length === 0) {
            var linhaVazia = document.createElement("tr");
            var celulaVazia = document.createElement("td");
            celulaVazia.colSpan = 1;
            celulaVazia.textContent = "Selecione ao menos uma coluna para ver a prévia.";
            linhaVazia.appendChild(celulaVazia);
            corpoTabela.appendChild(linhaVazia);
            return;
        }

        var linhaCabecalho = document.createElement("tr");
        selecionadas.forEach(function (chave) {
            var coluna = colunas.find(function (item) { return item.chave === chave; });
            var celula = document.createElement("th");
            celula.scope = "col";
            celula.textContent = coluna ? coluna.rotulo : chave;
            linhaCabecalho.appendChild(celula);
        });
        cabecalhoTabela.appendChild(linhaCabecalho);

        if (titulosFiltrados.length === 0) {
            var linhaSemTitulos = document.createElement("tr");
            var celulaSemTitulos = document.createElement("td");
            celulaSemTitulos.colSpan = selecionadas.length;
            celulaSemTitulos.textContent = "Ainda não há títulos cadastrados no catálogo.";
            linhaSemTitulos.appendChild(celulaSemTitulos);
            corpoTabela.appendChild(linhaSemTitulos);
            return;
        }

        titulosFiltrados.forEach(function (titulo) {
            var linha = document.createElement("tr");
            selecionadas.forEach(function (chave) {
                var celula = document.createElement("td");
                var valor = titulo[chave];
                if (chave === "popularidade" || chave === "avaliacao") {
                    valor = valor === null || valor === undefined
                        ? "—"
                        : Number(valor).toLocaleString("pt-BR", { maximumFractionDigits: 1 });
                } else if (chave === "votos") {
                    valor = valor === null || valor === undefined
                        ? "—"
                        : Number(valor).toLocaleString("pt-BR");
                }
                celula.textContent = valor === null || valor === undefined || valor === ""
                    ? "—"
                    : String(valor);
                linha.appendChild(celula);
            });
            corpoTabela.appendChild(linha);
        });
    }

    function carregarDados() {
        return Promise.all([
            requisicao(urlPresets()),
            requisicao("/presets/titulos"),
            requisicao("/presets/generos"),
            requisicao("/dashboard/filtros")
        ]).then(function (resultados) {
            presets = resultados[0];
            titulos = resultados[1];
            generosCatalogo = resultados[2];
            renderizarGeneros([]);
            anosCatalogo = resultados[3].anos;
            [anoInicio, anoFim].forEach(function (select) {
                while (select.options.length > 1) select.remove(1);
            });
            anosCatalogo.forEach(function (ano) {
                [anoInicio, anoFim].forEach(function (select) {
                    var option = document.createElement("option"); option.value = ano; option.textContent = ano; select.appendChild(option);
                });
            });

            var presetEmEdicao = presets.find(function (preset) { return Number(preset.idPreset) === idPresetEditor; });
            renderizarLista();
            if (presetEmEdicao) mostrarEditor(inferirTipo(presetEmEdicao), presetEmEdicao);
            else { seletorTipos.hidden = false; workspace.hidden = true; }
            renderizarTabela();
        }).catch(function (erro) {
            mostrarMensagem(erro.message, true);
            titulos = [];
            presets = [];
            renderizarLista();
            seletorTipos.hidden = false;
            workspace.hidden = true;
            renderizarTabela();
        });
    }

    document.querySelectorAll("[data-preset-type]").forEach(function (botao) {
        botao.addEventListener("click", function () { mostrarEditor(botao.dataset.presetType, null); });
    });

    botaoVoltar.addEventListener("click", function () {
        idPresetEditor = null;
        idPresetAtivo = null;
        sessionStorage.removeItem("ID_PRESET_CATALOGO");
        workspace.hidden = true;
        seletorTipos.hidden = false;
    });

    formulario.addEventListener("submit", function (evento) {
        evento.preventDefault();
        var selecionadas = colunasSelecionadas();
        var generos = generosSelecionados();
        if (!tipoSelecionado || (tipoSelecionado === "colunas" && selecionadas.length === 0)) {
            mostrarMensagem("Selecione pelo menos uma coluna.", true);
            return;
        }

        botaoSalvar.disabled = true;
        requisicao(idPresetEditor ? urlPreset(idPresetEditor) : urlPresets(), {
            method: idPresetEditor ? "PUT" : "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ nome: nomePreset.value, tipo: tipoSelecionado, colunas: selecionadas.length ? selecionadas : colunasPadrao,
                generos: generos, filtros: obterFiltrosPreset() })
        }).then(function (resultado) {
            idPresetEditor = Number(resultado.idPreset);
            idPresetAtivo = idPresetEditor;
            sessionStorage.setItem("ID_PRESET_CATALOGO", String(idPresetAtivo));
            return carregarDados().then(function () {
                mostrarMensagem(resultado.mensagem);
            });
        }).catch(function (erro) {
            mostrarMensagem(erro.message, true);
        }).finally(function () {
            botaoSalvar.disabled = false;
        });
    });

    botaoExcluir.addEventListener("click", async function () {
        if (!idPresetEditor) return;
        var confirmou = await window.FlixViewFeedback.askConfirmation({
            titulo: "Excluir preset",
            mensagem: "Deseja excluir este preset salvo? Esta ação não pode ser desfeita.",
            confirmarTexto: "Excluir preset"
        });
        if (!confirmou) return;

        botaoExcluir.disabled = true;
        requisicao(urlPreset(idPresetEditor), { method: "DELETE" })
            .then(function (resultado) {
                if (idPresetEditor === idPresetAtivo) idPresetAtivo = null;
                idPresetEditor = null;
                return carregarDados().then(function () {
                    mostrarMensagem(resultado.mensagem);
                });
            })
            .catch(function (erro) { mostrarMensagem(erro.message, true); })
            .finally(function () { botaoExcluir.disabled = false; });
    });

    carregarDados();
}());
