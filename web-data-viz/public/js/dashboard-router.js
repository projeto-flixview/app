(function () {
    var secoes = Array.from(document.querySelectorAll("[data-dashboard-view]"));
    var titulos = {
        dashboard: "Dashboard - Início",
        insights: "Dashboard - Insights",
        desempenho: "Dashboard - Desempenho de Catálogo",
        reviews: "FlixView - Reviews"
    };

    function abrirPagina() {
        var pagina = (window.location.hash || "#dashboard").slice(1);
        if (!titulos[pagina]) pagina = "dashboard";

        secoes.forEach(function (secao) {
            var ativa = secao.dataset.dashboardView === pagina;
            secao.hidden = !ativa;
            secao.setAttribute("aria-hidden", String(!ativa));
        });

        document.body.classList.remove("pagina-dashboard", "pagina-insights", "pagina-desempenho", "pagina-reviews");
        document.body.classList.add("pagina-" + (pagina === "dashboard" ? "dashboard" : pagina));

        document.title = titulos[pagina];
        window.dispatchEvent(new CustomEvent("dashboard:pagechange", { detail: { pagina: pagina } }));
        window.dispatchEvent(new CustomEvent("dashboard:resizecharts"));
    }

    window.addEventListener("hashchange", abrirPagina);
    abrirPagina();
})();
