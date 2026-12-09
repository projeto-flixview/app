var API_URL = "/catalogos";
var atrasoPesquisa = null;
var controladorPesquisa = null;
var sequenciaPesquisa = 0;
var TAMANHO_LOTE_RENDER = 60;

function carregarOpcoesCatalogo(url, idSelect, propriedade) {
    fetch(API_URL + url)
        .then(function (resposta) {
            if (!resposta.ok) throw new Error("Falha ao carregar filtros do catálogo.");
            return resposta.json();
        })
        .then(function (itens) {
            var select = document.getElementById(idSelect);
            itens.forEach(function (item) {
                var opcao = document.createElement("option");
                opcao.value = item[propriedade];
                opcao.textContent = item[propriedade];
                select.appendChild(opcao);
            });
        })
        .catch(function (erro) { console.error("Erro ao carregar opções do catálogo:", erro); });
}

function carregarGeneros() { carregarOpcoesCatalogo("/generos", "select_genero", "nome"); }
function carregarAnos() { carregarOpcoesCatalogo("/anos", "select_ano", "ano"); }

function parametrosPesquisa() {
    var parametros = new URLSearchParams();
    parametros.set("busca", document.getElementById("input_busca").value.trim());
    parametros.set("genero", document.getElementById("select_genero").value);
    parametros.set("ano", document.getElementById("select_ano").value);
    parametros.set("popularidade", document.getElementById("select_popularidade").value);
    parametros.set("avaliacao", document.getElementById("select_avaliacao").value);
    return parametros;
}

function agendarPesquisa() {
    clearTimeout(atrasoPesquisa);
    atrasoPesquisa = setTimeout(filtrarCatalogo, 250);
}

function filtrarCatalogo() {
    var sequencia = ++sequenciaPesquisa;
    if (controladorPesquisa) controladorPesquisa.abort();
    controladorPesquisa = new AbortController();
    var estado = document.getElementById("estadoPesquisa");
    estado.hidden = false;
    estado.textContent = "Buscando títulos…";

    fetch(API_URL + "?" + parametrosPesquisa().toString(), { signal: controladorPesquisa.signal })
        .then(function (resposta) {
            if (!resposta.ok) throw new Error("Não foi possível buscar os títulos.");
            return resposta.json();
        })
        .then(function (titulos) {
            if (sequencia !== sequenciaPesquisa) return;
            renderizarResultado(titulos, sequencia);
        })
        .catch(function (erro) {
            if (erro.name === "AbortError" || sequencia !== sequenciaPesquisa) return;
            estado.textContent = "Não foi possível carregar os títulos. Tente novamente.";
            console.error("Erro ao carregar catálogo:", erro);
        });
}

function renderizarResultado(lista, sequencia) {
    var grid = document.getElementById("grid");
    var vazio = document.getElementById("vazio");
    var contador = document.getElementById("contador");
    var estado = document.getElementById("estadoPesquisa");
    grid.replaceChildren();

    if (lista.length === 0) {
        grid.style.display = "none";
        vazio.style.display = "block";
        contador.textContent = "";
        estado.hidden = true;
        return;
    }

    grid.style.display = "grid";
    vazio.style.display = "none";
    contador.textContent = lista.length + (lista.length === 1 ? " título encontrado:" : " títulos encontrados:");
    estado.textContent = "Exibindo todos os " + lista.length + " resultados.";

    var inicio = 0;
    function renderizarLote() {
        if (sequencia !== sequenciaPesquisa) return;
        var fragmento = document.createDocumentFragment();
        var fim = Math.min(inicio + TAMANHO_LOTE_RENDER, lista.length);
        for (; inicio < fim; inicio += 1) fragmento.appendChild(criarCard(lista[inicio]));
        grid.appendChild(fragmento);
        if (inicio < lista.length) {
            estado.textContent = "Exibindo " + inicio + " de " + lista.length + " resultados…";
            window.requestAnimationFrame(renderizarLote);
        } else {
            estado.hidden = true;
        }
    }
    window.requestAnimationFrame(renderizarLote);
}

function criarCard(item) {
    var link = document.createElement("a");
    link.className = "card";
    link.href = "detalhes-titulo.html?id=" + encodeURIComponent(item.idTitulo);
    var posterEl = document.createElement("div");
    posterEl.className = "poster";
    if (item.poster_path) {
        var poster = String(item.poster_path);
        if (poster.indexOf("http") !== 0 && poster.indexOf("/") === 0) poster = "https://image.tmdb.org/t/p/w500" + poster;
        var imagem = document.createElement("img");
        imagem.src = poster;
        imagem.alt = item.title || "Título";
        imagem.loading = "lazy";
        posterEl.appendChild(imagem);
    } else {
        var placeholder = document.createElement("div");
        placeholder.className = "poster-placeholder";
        var textoPlaceholder = document.createElement("span");
        textoPlaceholder.textContent = "Imagem indisponível";
        placeholder.appendChild(textoPlaceholder);
        posterEl.appendChild(placeholder);
    }
    var titulo = document.createElement("div");
    titulo.className = "card-title";
    titulo.textContent = item.title || "Sem título";
    posterEl.appendChild(titulo);
    link.appendChild(posterEl);
    return link;
}

document.getElementById("input_busca").addEventListener("input", agendarPesquisa);
["select_genero", "select_ano", "select_popularidade", "select_avaliacao"].forEach(function (id) {
    document.getElementById(id).addEventListener("change", function () {
        clearTimeout(atrasoPesquisa);
        filtrarCatalogo();
    });
});

carregarGeneros();
carregarAnos();
filtrarCatalogo();
