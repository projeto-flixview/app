(function () {
    var secoes = Array.from(document.querySelectorAll("[data-dashboard-view]"));
    var filtrosCatalogo = document.querySelector(".dashboard-filtros");
    var titulos = {
        dashboard: "Dashboard - Início",
        insights: "Dashboard - Insights",
        desempenho: "Dashboard - Desempenho de Catálogo",
        presets: "Dashboard - Meus presets",
        reviews: "FlixView - Reviews",
        notificacoes: "Dashboard - Notificações",
        relatorios: "Dashboard - Relatórios históricos"
    };

    function abrirPagina() {
        var pagina = (window.location.hash || "#dashboard").slice(1);
        if (!titulos[pagina]) pagina = "dashboard";

        secoes.forEach(function (secao) {
            var ativa = secao.dataset.dashboardView === pagina;
            secao.hidden = !ativa;
            secao.setAttribute("aria-hidden", String(!ativa));
        });

        if (filtrosCatalogo) {
            var exibirFiltros = pagina === "dashboard" || pagina === "desempenho";
            filtrosCatalogo.hidden = !exibirFiltros;
            filtrosCatalogo.setAttribute("aria-hidden", String(!exibirFiltros));
        }

        document.body.classList.remove("pagina-dashboard", "pagina-insights", "pagina-desempenho", "pagina-presets", "pagina-reviews", "pagina-notificacoes");
        document.body.classList.add("pagina-" + (pagina === "dashboard" ? "dashboard" : pagina));

        document.title = titulos[pagina];
        window.dispatchEvent(new CustomEvent("dashboard:pagechange", { detail: { pagina: pagina } }));
        window.dispatchEvent(new CustomEvent("dashboard:resizecharts"));
    }

    window.addEventListener("hashchange", abrirPagina);
    abrirPagina();
})();
