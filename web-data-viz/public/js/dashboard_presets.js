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
    var botaoSalvar = document.getElementById("savePreset");
    var botaoExcluir = document.getElementById("deletePreset");
    var botaoNovo = document.getElementById("newPreset");
    var listaPresets = document.getElementById("savedPresetsList");
    var mensagemVazia = document.getElementById("savedPresetsEmpty");
    var mensagem = document.getElementById("presetMessage");
    var cabecalhoTabela = document.getElementById("presetTableHead");
    var corpoTabela = document.getElementById("presetTableBody");
    var contadorTabela = document.getElementById("previewCount");
    var titulos = [];
    var presets = [];
    var idPresetEditor = null;
    var idPresetAtivo = Number(sessionStorage.getItem("ID_PRESET_CATALOGO")) || null;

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
            resumo.textContent = preset.colunas.length + (preset.colunas.length === 1 ? " coluna" : " colunas");
            detalhes.appendChild(nome);
            detalhes.appendChild(resumo);

            var botaoUsar = document.createElement("button");
            botaoUsar.type = "button";
            botaoUsar.textContent = Number(preset.idPreset) === idPresetAtivo ? "Em uso" : "Usar preset";
            botaoUsar.setAttribute("aria-pressed", Number(preset.idPreset) === idPresetAtivo ? "true" : "false");
            botaoUsar.addEventListener("click", function () {
                selecionarPreset(preset);
            });

            item.appendChild(detalhes);
            item.appendChild(botaoUsar);
            listaPresets.appendChild(item);
        });
    }

    function selecionarPreset(preset) {
        idPresetEditor = Number(preset.idPreset);
        idPresetAtivo = idPresetEditor;
        sessionStorage.setItem("ID_PRESET_CATALOGO", String(idPresetAtivo));
        nomePreset.value = preset.nome;
        renderizarOpcoes(preset.colunas);
        botaoSalvar.textContent = "Salvar alterações";
        botaoExcluir.hidden = false;
        renderizarLista();
        renderizarTabela();
        mostrarMensagem("Preset \"" + preset.nome + "\" selecionado para uso.");
    }

    function renderizarTabela() {
        var selecionadas = colunasSelecionadas();
        cabecalhoTabela.replaceChildren();
        corpoTabela.replaceChildren();
        contadorTabela.textContent = titulos.length + (titulos.length === 1 ? " título" : " títulos");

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

        if (titulos.length === 0) {
            var linhaSemTitulos = document.createElement("tr");
            var celulaSemTitulos = document.createElement("td");
            celulaSemTitulos.colSpan = selecionadas.length;
            celulaSemTitulos.textContent = "Ainda não há títulos cadastrados no catálogo.";
            linhaSemTitulos.appendChild(celulaSemTitulos);
            corpoTabela.appendChild(linhaSemTitulos);
            return;
        }

        titulos.forEach(function (titulo) {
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
            requisicao("/presets/titulos")
        ]).then(function (resultados) {
            presets = resultados[0];
            titulos = resultados[1];

            var presetAtivo = presets.find(function (preset) {
                return Number(preset.idPreset) === idPresetAtivo;
            }) || presets[0];

            if (presetAtivo) {
                selecionarPreset(presetAtivo);
            } else {
                idPresetEditor = null;
                idPresetAtivo = null;
                sessionStorage.removeItem("ID_PRESET_CATALOGO");
                nomePreset.value = "";
                renderizarOpcoes([]);
                botaoSalvar.textContent = "Criar preset";
                botaoExcluir.hidden = true;
                renderizarLista();
                renderizarTabela();
                mostrarMensagem("Crie um preset para escolher as colunas da prévia.");
            }
        }).catch(function (erro) {
            mostrarMensagem(erro.message, true);
            titulos = [];
            presets = [];
            renderizarLista();
            renderizarOpcoes([]);
            renderizarTabela();
        });
    }

    botaoNovo.addEventListener("click", function () {
        idPresetEditor = null;
        idPresetAtivo = null;
        sessionStorage.removeItem("ID_PRESET_CATALOGO");
        nomePreset.value = "";
        renderizarOpcoes([]);
        botaoSalvar.textContent = "Criar preset";
        botaoExcluir.hidden = true;
        renderizarLista();
        renderizarTabela();
        mostrarMensagem("Configure as colunas e salve o novo preset.");
        nomePreset.focus();
    });

    formulario.addEventListener("submit", function (evento) {
        evento.preventDefault();
        var selecionadas = colunasSelecionadas();
        if (selecionadas.length === 0) {
            mostrarMensagem("Selecione pelo menos uma coluna.", true);
            return;
        }

        botaoSalvar.disabled = true;
        requisicao(idPresetEditor ? urlPreset(idPresetEditor) : urlPresets(), {
            method: idPresetEditor ? "PUT" : "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ nome: nomePreset.value, colunas: selecionadas })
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

    botaoExcluir.addEventListener("click", function () {
        if (!idPresetEditor || !window.confirm("Deseja excluir este preset salvo?")) return;

        botaoExcluir.disabled = true;
        requisicao(urlPreset(idPresetEditor), { method: "DELETE" })
            .then(function (resultado) {
                if (idPresetEditor === idPresetAtivo) {
                    idPresetAtivo = null;
                    sessionStorage.removeItem("ID_PRESET_CATALOGO");
                }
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
