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
    var secoesPreset = document.getElementById("presetSections");
    var seletorTipos = document.getElementById("presetTypePicker");
    var workspace = document.getElementById("presetWorkspace");
    var botaoVoltar = document.getElementById("backToPresetTypes");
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
    var categoriasSelecionadas = [];
    var filtrosEdicao = {};
    var colunasEdicao = [];
    var tiposPreset = {
        titulos: "Títulos",
        genero: "Gênero",
        ano: "Ano de lançamento",
        popularidade: "Popularidade",
        avaliacao: "Avaliação",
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
        var opcoesColunas = secoesPreset.querySelector("[data-columns]");
        if (!opcoesColunas) return;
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
        var opcoesColunas = secoesPreset.querySelector("[data-columns]");
        if (!opcoesColunas) return colunasEdicao;
        return Array.from(opcoesColunas.querySelectorAll("input:checked")).map(function (checkbox) {
            return checkbox.value;
        });
    }

    function obterFiltrosPreset() {
        var filtros = { generoIds: [], tituloIds: [], anoInicio: null, anoFim: null, avaliacaoMin: null, avaliacaoMax: null, popularidadeMin: null, popularidadeMax: null };
        categoriasSelecionadas.forEach(function (categoria) {
            var secao = secoesPreset.querySelector('[data-category="' + categoria + '"]');
            if (!secao) return;
            if (categoria === "genero") filtros.generoIds = Array.from(secao.querySelectorAll("input[name='generoIds']:checked")).map(function (campo) { return Number(campo.value); });
            if (categoria === "titulos") filtros.tituloIds = (secao.selectedTitleIds || []);
            ["anoInicio", "anoFim", "avaliacaoMin", "avaliacaoMax", "popularidadeMin", "popularidadeMax"].forEach(function (chave) { var campo = secao.querySelector("[name='" + chave + "']"); if (campo && campo.value !== "") filtros[chave] = campo.value; });
        });
        return filtros;
    }

    function categoriasPreset(preset) {
        if (Array.isArray(preset.categorias)) return preset.categorias.filter(function (categoria, indice, lista) { return tiposPreset[categoria] && lista.indexOf(categoria) === indice; });
        if (preset.tipo && preset.tipo !== "combinado" && tiposPreset[preset.tipo]) return [preset.tipo];
        var filtros = preset.filtros || {};
        var ativos = [];
        if ((filtros.generoIds || preset.generos || []).length) ativos.push("genero");
        if (filtros.anoInicio !== null && filtros.anoInicio !== undefined || filtros.anoFim !== null && filtros.anoFim !== undefined) ativos.push("ano");
        if (filtros.avaliacaoMin !== null && filtros.avaliacaoMin !== undefined || filtros.avaliacaoMax !== null && filtros.avaliacaoMax !== undefined) ativos.push("avaliacao");
        if (filtros.popularidadeMin !== null && filtros.popularidadeMin !== undefined || filtros.popularidadeMax !== null && filtros.popularidadeMax !== undefined) ativos.push("popularidade");
        if ((filtros.tituloIds || []).length) ativos.push("titulos");
        if (!ativos.length && preset.tipo === "colunas") ativos.push("colunas");
        return ativos.length ? ativos : ["colunas"];
    }

    function secaoBase(categoria) {
        var fieldset = document.createElement("fieldset"); fieldset.className = "preset-section"; fieldset.dataset.category = categoria;
        var cabecalho = document.createElement("div"); cabecalho.className = "preset-section-header";
        var legenda = document.createElement("legend"); legenda.textContent = tiposPreset[categoria]; cabecalho.appendChild(legenda);
        var remover = document.createElement("button"); remover.type = "button"; remover.className = "preset-section-remove"; remover.textContent = "Remover";
        remover.addEventListener("click", function () { categoriasSelecionadas = categoriasSelecionadas.filter(function (item) { return item !== categoria; }); fieldset.remove(); atualizarCartoesTipos(); });
        cabecalho.appendChild(remover); fieldset.appendChild(cabecalho); return fieldset;
    }

    function atualizarCartoesTipos() {
        document.querySelectorAll("[data-preset-type]").forEach(function (botao) {
            var adicionada = categoriasSelecionadas.indexOf(botao.dataset.presetType) !== -1;
            botao.classList.toggle("is-added", adicionada);
            botao.setAttribute("aria-pressed", adicionada ? "true" : "false");
        });
    }

    function adicionarSecao(categoria) {
        if (!tiposPreset[categoria] || categoriasSelecionadas.indexOf(categoria) !== -1) return;
        categoriasSelecionadas.push(categoria);
        var secao = secaoBase(categoria); var filtros = filtrosEdicao || {};
        if (categoria === "genero") {
            var lista = document.createElement("div"); lista.className = "preset-choice-list";
            generosCatalogo.forEach(function (genero) { var label = document.createElement("label"); var input = document.createElement("input"); input.type = "checkbox"; input.name = "generoIds"; input.value = genero.idGenero; input.checked = (filtros.generoIds || []).map(Number).indexOf(Number(genero.idGenero)) !== -1; var texto = document.createElement("span"); texto.textContent = genero.nome; label.append(input, texto); lista.appendChild(label); });
            secao.appendChild(lista);
        } else if (categoria === "titulos") {
            var busca = document.createElement("input"); busca.type = "search"; busca.placeholder = "Buscar no catálogo"; busca.setAttribute("aria-label", "Buscar títulos no catálogo"); secao.appendChild(busca);
            var resultados = document.createElement("div"); resultados.className = "preset-title-results"; secao.appendChild(resultados);
            var selecionados = document.createElement("div"); selecionados.className = "preset-title-selected"; secao.appendChild(selecionados);
            var ids = (Array.isArray(filtros.tituloIds) ? filtros.tituloIds : []).map(Number).filter(function (id) { return titulos.some(function (titulo) { return Number(titulo.idTitulo) === id; }); });
            function renderizarTitulos() { resultados.replaceChildren(); selecionados.replaceChildren();
                ids.forEach(function (id) { var titulo = titulos.find(function (item) { return Number(item.idTitulo) === id; }); if (!titulo) return; var chip = document.createElement("button"); chip.type = "button"; chip.textContent = "× " + titulo.title; chip.addEventListener("click", function () { ids = ids.filter(function (item) { return item !== id; }); renderizarTitulos(); }); selecionados.appendChild(chip); });
                var termo = busca.value.trim().toLocaleLowerCase("pt-BR"); titulos.filter(function (titulo) { return termo && String(titulo.title).toLocaleLowerCase("pt-BR").includes(termo) && ids.indexOf(Number(titulo.idTitulo)) === -1; }).slice(0, 30).forEach(function (titulo) { var botao = document.createElement("button"); botao.type = "button"; botao.textContent = titulo.title; botao.addEventListener("click", function () { ids.push(Number(titulo.idTitulo)); renderizarTitulos(); }); resultados.appendChild(botao); });
            }
            busca.addEventListener("input", renderizarTitulos); renderizarTitulos();
            Object.defineProperty(secao, "selectedTitleIds", { get: function () { return ids.slice(); } });
        } else if (categoria === "colunas") {
            var grid = document.createElement("div"); grid.className = "preset-columns"; grid.dataset.columns = "true"; secao.appendChild(grid); secoesPreset.appendChild(secao); renderizarOpcoes(colunasEdicao); atualizarCartoesTipos(); return;
        } else {
            var campos = categoria === "ano" ? [["anoInicio", "Ano inicial", "select"], ["anoFim", "Ano final", "select"]] : categoria === "avaliacao" ? [["avaliacaoMin", "Nota mínima", "number"], ["avaliacaoMax", "Nota máxima", "number"]] : [["popularidadeMin", "Popularidade mínima", "number"], ["popularidadeMax", "Popularidade máxima", "number"]];
            campos.forEach(function (item) { var label = document.createElement("label"); label.textContent = item[1]; var input;
                if (item[2] === "select") { input = document.createElement("select"); var vazio = document.createElement("option"); vazio.value = ""; vazio.textContent = "Sem limite"; input.appendChild(vazio); anosCatalogo.forEach(function (ano) { var option = document.createElement("option"); option.value = ano; option.textContent = ano; input.appendChild(option); }); }
                else { input = document.createElement("input"); input.type = "number"; input.min = "0"; input.step = "0.1"; if (categoria === "avaliacao") input.max = "10"; }
                input.name = item[0]; input.value = filtros[item[0]] === null || filtros[item[0]] === undefined ? "" : filtros[item[0]]; label.appendChild(input); secao.appendChild(label); });
        }
        secoesPreset.appendChild(secao); atualizarCartoesTipos();
    }

    function mostrarEditor(categorias, preset) {
        seletorTipos.hidden = false; workspace.hidden = false;
        idPresetEditor = preset ? Number(preset.idPreset) : null; nomePreset.value = preset ? preset.nome : "";
        secoesPreset.replaceChildren(); categoriasSelecionadas = []; colunasEdicao = preset ? preset.colunas : colunasPadrao;
        filtrosEdicao = preset ? Object.assign({}, preset.filtros || {}, { generoIds: (preset.filtros && preset.filtros.generoIds) || preset.generos || [] }) : {};
        (categorias || []).forEach(adicionarSecao); atualizarCartoesTipos();
        botaoSalvar.textContent = preset ? "Salvar alterações" : "Criar preset"; botaoExcluir.hidden = !preset;
        mensagem.textContent = "Adicione uma ou mais categorias, configure-as e salve para aplicar à Dashboard.";
        workspace.scrollIntoView({ behavior: "smooth", block: "start" });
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
            resumo.textContent = categoriasPreset(preset).map(function (categoria) { return tiposPreset[categoria]; }).join(" + ") + " · " + preset.colunas.length + (preset.colunas.length === 1 ? " coluna" : " colunas") +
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
            botaoEditar.addEventListener("click", function () { mostrarEditor(categoriasPreset(preset), preset); });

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
        mostrarEditor(categoriasPreset(preset), preset);
        renderizarLista();
        renderizarTabela();
        mostrarMensagem("Preset \"" + preset.nome + "\" selecionado para uso.");
    }

    function renderizarTabela() {
        var selecionadas = colunasSelecionadas();
        var filtrosGenero = obterFiltrosPreset().generoIds;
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
            anosCatalogo = resultados[3].anos;

            var presetEmEdicao = presets.find(function (preset) { return Number(preset.idPreset) === idPresetEditor; });
            renderizarLista();
            if (presetEmEdicao) mostrarEditor(categoriasPreset(presetEmEdicao), presetEmEdicao);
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
        botao.addEventListener("click", function () { if (!workspace.hidden) adicionarSecao(botao.dataset.presetType); else mostrarEditor([botao.dataset.presetType], null); });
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
        var filtros = obterFiltrosPreset();
        if (!categoriasSelecionadas.length) {
            mostrarMensagem("Adicione ao menos uma categoria ao preset.", true);
            return;
        }
        if (categoriasSelecionadas.indexOf("colunas") !== -1 && selecionadas.length === 0) {
            mostrarMensagem("Selecione pelo menos uma coluna.", true);
            return;
        }
        if (categoriasSelecionadas.indexOf("titulos") !== -1 && !filtros.tituloIds.length || categoriasSelecionadas.indexOf("genero") !== -1 && !filtros.generoIds.length) {
            mostrarMensagem("Selecione ao menos um título ou gênero na categoria escolhida.", true);
            return;
        }

        botaoSalvar.disabled = true;
        requisicao(idPresetEditor ? urlPreset(idPresetEditor) : urlPresets(), {
            method: idPresetEditor ? "PUT" : "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ nome: nomePreset.value, tipo: categoriasSelecionadas.length > 1 ? "combinado" : categoriasSelecionadas[0], categorias: categoriasSelecionadas.slice(), colunas: selecionadas.length ? selecionadas : colunasPadrao,
                generos: filtros.generoIds, filtros: filtros })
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
