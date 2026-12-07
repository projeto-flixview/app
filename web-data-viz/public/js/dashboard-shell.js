(function () {
    var corpo = document.body;
    var chaveEstado = "flixview.dashboard.menuRecolhido";
    var paginaAtual = (window.location.hash || "#dashboard").slice(1);

    var botao = document.createElement("button");
    botao.type = "button";
    botao.className = "menu-button";
    botao.id = "menuButton";
    botao.setAttribute("aria-label", "Recolher menu lateral");
    botao.setAttribute("aria-controls", "sidebar");
    botao.setAttribute("aria-expanded", "true");
    botao.innerHTML = "<span></span><span></span><span></span>";

    var sidebar = document.createElement("aside");
    sidebar.className = "sidebar dashboard-sidebar";
    sidebar.id = "sidebar";
    sidebar.innerHTML = `
        <div class="logo"><a href="./index.html" aria-label="FlixView - Início"><img src="../assets/imgs/Logo FlixView.png" alt="FlixView"></a></div>
        <form class="search-box dashboard-global-search" role="search"><span class="search-icon" aria-hidden="true"></span><input type="search" aria-label="Pesquisar na Dashboard" placeholder="Buscar" autocomplete="off"><button type="button" class="search-clear" aria-label="Limpar pesquisa" hidden>&times;</button><div class="dashboard-search-results" role="status" aria-live="polite" hidden></div></form>
        <nav class="menu" aria-label="Navegação da Dashboard">
            <a href="./dashboard.html#dashboard" class="menu-item menu-dashboard" data-pagina="dashboard"><span class="menu-icon" aria-hidden="true"></span><span>Dashboard</span></a>
            <a href="./dashboard.html#insights" class="menu-item menu-insights" data-pagina="insights"><span class="menu-icon" aria-hidden="true"></span><span>Insights</span></a>
            <a href="./dashboard.html#desempenho" class="menu-item menu-desempenho" data-pagina="desempenho"><span class="menu-icon" aria-hidden="true"></span><span>Desempenho de Catálogo</span></a>
            <a href="./dashboard.html#presets" class="menu-item menu-presets" data-pagina="presets"><span class="menu-icon" aria-hidden="true"></span><span>Meus presets</span></a>
            <a href="./dashboard.html#reviews" class="menu-item menu-reviews" data-pagina="reviews"><span class="menu-icon" aria-hidden="true"></span><span>Reviews</span></a>
            <a href="./dashboard.html#relatorios" class="menu-item menu-relatorios" data-pagina="relatorios"><span class="menu-icon" aria-hidden="true"></span><span>Relatórios</span></a>
            <a href="./dashboard.html#notificacoes" class="menu-item menu-notific" aria-label="Notificações" title="Notificações"><span class="menu-icon" aria-hidden="true"></span><span>Notificações</span></a>
            <a href="./area-usuario.html" class="menu-item menu-voltar"><span class="menu-icon" aria-hidden="true">‹</span><span>Área do Usuário</span></a>
        </nav>`;

    corpo.insertBefore(sidebar, corpo.firstChild);
    corpo.insertBefore(botao, sidebar);
    var linksPagina = sidebar.querySelectorAll("[data-pagina]");

    function selecionarPagina(pagina) {
        paginaAtual = pagina;
        linksPagina.forEach(function (link) {
            var ativo = link.dataset.pagina === pagina;
            link.classList.toggle("active", ativo);
            if (ativo) link.setAttribute("aria-current", "page");
            else link.removeAttribute("aria-current");
        });
    }
    selecionarPagina(paginaAtual);
    window.addEventListener("dashboard:pagechange", function (evento) {
        selecionarPagina(evento.detail.pagina);
    });

    var buscaGlobal = sidebar.querySelector(".search-box input");
    var limparBusca = sidebar.querySelector(".search-clear");
    sidebar.querySelector(".search-box").addEventListener("submit", function (evento) { evento.preventDefault(); });
    buscaGlobal.addEventListener("input", function () {
        limparBusca.hidden = !buscaGlobal.value;
        window.dispatchEvent(new CustomEvent("dashboard:search", { detail: { termo: buscaGlobal.value.trim() } }));
    });
    limparBusca.addEventListener("click", function () {
        buscaGlobal.value = "";
        limparBusca.hidden = true;
        buscaGlobal.focus();
        window.dispatchEvent(new CustomEvent("dashboard:search", { detail: { termo: "" } }));
    });

    function ehMobile() {
        return window.matchMedia("(max-width: 700px)").matches;
    }

    function aplicarEstado() {
        var recolhido = ehMobile() ? corpo.classList.contains("menu-aberto") : !corpo.classList.contains("menu-recolhido");
        botao.setAttribute("aria-expanded", String(recolhido));
        botao.setAttribute("aria-label", recolhido ? "Recolher menu lateral" : "Expandir menu lateral");
    }

    if (localStorage.getItem(chaveEstado) === "true") corpo.classList.add("menu-recolhido");
    aplicarEstado();

    botao.addEventListener("click", function () {
        if (ehMobile()) {
            corpo.classList.toggle("menu-aberto");
        } else {
            corpo.classList.toggle("menu-recolhido");
            localStorage.setItem(chaveEstado, String(corpo.classList.contains("menu-recolhido")));
        }
        aplicarEstado();
    });


    sidebar.querySelectorAll(".menu-item[href]").forEach(function (link) {
        link.addEventListener("click", function () {
            if (ehMobile()) {
                corpo.classList.remove("menu-aberto");
                aplicarEstado();
            }
        });
    });

    window.addEventListener("resize", aplicarEstado);
})();
