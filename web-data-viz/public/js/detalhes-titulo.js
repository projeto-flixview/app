
var API_URL = "/detalhes-titulo";

function buscarIdDaUrl() {

    var parametros = new URLSearchParams(window.location.search);

    return parametros.get("id");
}

function carregarDetalhes() {

    var id = buscarIdDaUrl();

    fetch(API_URL + "/" + id)
        .then(function (resposta) {

            if (!resposta.ok) {
                throw new Error("Título não encontrado.");
            }

            return resposta.json();
        })
        .then(function (item) {

            montarPagina(item);

        })
        .catch(function (erro) {

            console.log("Erro ao carregar detalhes:", erro);

            document.querySelector(".detalhes").innerHTML =
                "<p>Título não encontrado.</p>";
        });
}

function montarPagina(item) {

    document.getElementById("nome").innerText = item.title || "Sem título";

    document.getElementById("sinopse").innerText =
        item.overview || "Sinopse indisponível.";

    document.getElementById("nota").innerText =
        item.vote_average ? Number(item.vote_average).toFixed(1) + "/10" : "Sem avaliação";

    document.getElementById("direcao").innerText =
        item.diretores || "Não informado";

    document.getElementById("elenco").innerText =
        item.elenco || "Não informado";

    var ano = item.release_date
        ? item.release_date.substring(0, 4) + " | "
        : "Ano desconhecido";

    var generos = item.generos || "Gêneros não informados";

    var meta = [
        ano,
        generos
    ];

    if (item.duration) {
        meta.splice(1, 0, item.duration + " min" + " | ");
    }

    document.getElementById("meta").innerText = meta.join("    ");

    document.title = "FlixView — " + item.title;

    var posterGrande = document.getElementById("posterGrande");

    if (item.poster_path) {

        var poster = item.poster_path;

        if (poster.indexOf("/") === 0) {
            poster = "https://image.tmdb.org/t/p/w500" + poster;
        }

        posterGrande.innerHTML =
            '<img src="' + poster + '" alt="' + item.title + '">';

    } else {

        posterGrande.innerText = "Imagem indisponível";
    }
    console.log("Dados do título:", item);
    carregarReviews(item.idTitulo);
    carregarSemelhantes(item.idTitulo);
}

function carregarReviews(idTitulo) {

    fetch(API_URL + "/" + idTitulo + "/reviews")
        .then(function (resposta) {
            return resposta.json();
        })
        .then(function (reviews) {
            montarReviews(reviews);
        })
        .catch(function (erro) {
            console.log("Erro ao carregar reviews:", erro);
        });
}

function montarReviews(reviews) {

    var listaReviews = document.getElementById("listaReviews");

    var html = "";

    if (reviews.length === 0) {
        listaReviews.innerHTML = "<p>Nenhuma review encontrada para este título.</p>";
        return;
    }

    for (var i = 0; i < reviews.length; i++) {

        var review = reviews[i];

        html += `
            <div class="review-card">
                <div class="avatar-review"></div>

                <div class="review-conteudo">
                    <strong>${review.author || "Usuário"}</strong>
                    <p>${review.content || "Sem comentário."}</p>
<!--                    <span>♡ 0</span>-->
                </div>

                <div class="review-nota">★ ${review.rating || "N/A"}</div>
            </div>
        `;
    }

    listaReviews.innerHTML = html;
}

function carregarSemelhantes(idTitulo) {

    fetch(API_URL + "/" + idTitulo + "/semelhantes")
        .then(function (resposta) {
            return resposta.json();
        })
        .then(function (titulos) {
            montarSemelhantes(titulos);
        })
        .catch(function (erro) {
            console.log("Erro ao carregar títulos semelhantes:", erro);
        });
}

function montarSemelhantes(titulos) {

    var grid = document.getElementById("gridSemelhantes");

    var html = "";

    if (titulos.length === 0) {
        grid.innerHTML = "<p>Nenhum título semelhante encontrado.</p>";
        return;
    }

    for (var i = 0; i < titulos.length; i++) {

        var item = titulos[i];

        var poster = item.poster_path;

        if (poster) {
            if (poster.indexOf("/") === 0) {
                poster = "https://image.tmdb.org/t/p/w342" + poster;
            }
        } else {
            poster = "";
        }

        var ano = item.release_date
            ? item.release_date.substring(0, 4)
            : "Ano desconhecido";

        var nota = item.vote_average
            ? Number(item.vote_average).toFixed(1)
            : "Sem avaliação";

        html += `
            <a href="detalhes-titulo.html?id=${encodeURIComponent(item.idTitulo)}"
               class="card-semelhante">

                <img
                    class="poster-semelhante"
                    src="${poster}"
                    alt="${item.title}"
                    onerror="this.style.display='none'"
                >

                <div class="info-semelhante">
                    <div class="titulo-semelhante">${item.title}</div>
                    <div class="meta-semelhante">
                        ${ano} • ★ ${nota}
                    </div>
                </div>

            </a>
        `;
    }

    grid.innerHTML = html;
}

carregarDetalhes();
