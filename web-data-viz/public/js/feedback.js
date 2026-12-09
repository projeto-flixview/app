(function () {
    var filaModais = [];
    var modalAberto = false;
    var regiaoToasts = null;

    function aguardarBody() {
        if (document.body) return Promise.resolve();
        return new Promise(function (resolve) { document.addEventListener("DOMContentLoaded", resolve, { once: true }); });
    }

    async function obterRegiaoToasts() {
        await aguardarBody();
        if (regiaoToasts && document.body.contains(regiaoToasts)) return regiaoToasts;
        regiaoToasts = document.createElement("div");
        regiaoToasts.className = "flixview-toasts";
        regiaoToasts.setAttribute("role", "region");
        regiaoToasts.setAttribute("aria-label", "Notificações");
        document.body.appendChild(regiaoToasts);
        return regiaoToasts;
    }

    function toast(mensagem, opcoes) {
        opcoes = opcoes || {};
        var duracao = Number.isFinite(opcoes.duracao) ? Math.max(0, opcoes.duracao) : 3600;
        return obterRegiaoToasts().then(function (regiao) {
            return new Promise(function (resolve) {
                var item = document.createElement("div");
                item.className = "flixview-toast " + (opcoes.tipo || "erro");
                item.setAttribute("role", opcoes.tipo === "erro" ? "alert" : "status");
                var texto = document.createElement("span");
                texto.textContent = String(mensagem || "");
                var fechar = document.createElement("button");
                fechar.type = "button";
                fechar.setAttribute("aria-label", "Fechar notificação");
                fechar.textContent = "×";
                var finalizado = false;
                var temporizador = window.setTimeout(concluir, duracao);
                function concluir() {
                    if (finalizado) return;
                    finalizado = true;
                    window.clearTimeout(temporizador);
                    item.classList.add("saindo");
                    window.setTimeout(function () { item.remove(); resolve(); }, 180);
                }
                fechar.addEventListener("click", concluir);
                item.appendChild(texto);
                if (opcoes.acao && opcoes.acao.rotulo) {
                    var acao = document.createElement("a");
                    acao.className = "flixview-toast-action";
                    acao.textContent = opcoes.acao.rotulo;
                    acao.href = opcoes.acao.href || "#";
                    if (typeof opcoes.acao.aoClicar === "function") acao.addEventListener("click", opcoes.acao.aoClicar);
                    item.appendChild(acao);
                }
                item.appendChild(fechar);
                regiao.appendChild(item);
            });
        });
    }

    function mostrarProximoModal() {
        if (modalAberto || !filaModais.length) return;
        modalAberto = true;
        aguardarBody().then(function () {
            var pedido = filaModais.shift();
            var anterior = document.activeElement;
            var camada = document.createElement("div");
            camada.className = "flixview-modal-backdrop";
            camada.setAttribute("role", "presentation");
            var caixa = document.createElement("section");
            caixa.className = "flixview-modal";
            caixa.setAttribute("role", pedido.tipo === "prompt" ? "dialog" : "alertdialog");
            caixa.setAttribute("aria-modal", "true");
            var titulo = document.createElement("h2");
            titulo.id = "flixview-modal-title";
            titulo.textContent = pedido.opcoes.titulo || (pedido.tipo === "prompt" ? "Informação" : "Confirme a ação");
            caixa.setAttribute("aria-labelledby", titulo.id);
            var mensagem = document.createElement("p");
            mensagem.textContent = pedido.opcoes.mensagem || "";
            caixa.appendChild(titulo);
            caixa.appendChild(mensagem);

            var campo = null;
            var erro = null;
            if (pedido.tipo === "prompt") {
                var label = document.createElement("label");
                label.className = "flixview-modal-label";
                label.textContent = pedido.opcoes.label || "Valor";
                campo = document.createElement("input");
                campo.type = pedido.opcoes.inputType || "text";
                campo.value = pedido.opcoes.value || "";
                campo.autocomplete = "off";
                label.appendChild(campo);
                caixa.appendChild(label);
                erro = document.createElement("p");
                erro.className = "flixview-modal-error";
                erro.hidden = true;
                erro.setAttribute("role", "alert");
                caixa.appendChild(erro);
            }

            var acoes = document.createElement("div");
            acoes.className = "flixview-modal-actions";
            var cancelar = document.createElement("button");
            cancelar.type = "button";
            cancelar.className = "flixview-modal-cancel";
            cancelar.textContent = pedido.opcoes.cancelarTexto || "Cancelar";
            var confirmar = document.createElement("button");
            confirmar.type = "button";
            confirmar.className = "flixview-modal-confirm" + (pedido.opcoes.perigo === false ? "" : " perigo");
            confirmar.textContent = pedido.opcoes.confirmarTexto || (pedido.tipo === "prompt" ? "Continuar" : "Confirmar");
            acoes.appendChild(cancelar);
            acoes.appendChild(confirmar);
            caixa.appendChild(acoes);
            camada.appendChild(caixa);
            document.body.appendChild(camada);

            var encerrado = false;
            function fechar(resultado) {
                if (encerrado) return;
                encerrado = true;
                document.removeEventListener("keydown", teclado);
                camada.remove();
                if (anterior && typeof anterior.focus === "function") anterior.focus();
                pedido.resolve(resultado);
                modalAberto = false;
                window.setTimeout(mostrarProximoModal, 0);
            }
            function submeter() {
                if (pedido.tipo === "confirm") { fechar(true); return; }
                var valor = campo.value;
                if (pedido.opcoes.obrigatorio && !valor.trim()) {
                    erro.textContent = pedido.opcoes.mensagemObrigatoria || "Preencha este campo para continuar.";
                    erro.hidden = false;
                    campo.focus();
                    return;
                }
                if (typeof pedido.opcoes.validar === "function") {
                    var resultadoValidacao = pedido.opcoes.validar(valor);
                    if (resultadoValidacao) {
                        erro.textContent = String(resultadoValidacao);
                        erro.hidden = false;
                        campo.focus();
                        return;
                    }
                }
                fechar(valor);
            }
            function teclado(evento) {
                if (evento.key === "Escape") { evento.preventDefault(); fechar(pedido.tipo === "prompt" ? null : false); }
                else if (evento.key === "Enter" && pedido.tipo === "prompt" && document.activeElement === campo) { evento.preventDefault(); submeter(); }
                else if (evento.key === "Tab") {
                    var focaveis = Array.from(caixa.querySelectorAll("button, input")).filter(function (el) { return !el.disabled; });
                    if (!focaveis.length) return;
                    var primeiro = focaveis[0]; var ultimo = focaveis[focaveis.length - 1];
                    if (evento.shiftKey && document.activeElement === primeiro) { evento.preventDefault(); ultimo.focus(); }
                    else if (!evento.shiftKey && document.activeElement === ultimo) { evento.preventDefault(); primeiro.focus(); }
                }
            }
            cancelar.addEventListener("click", function () { fechar(pedido.tipo === "prompt" ? null : false); });
            confirmar.addEventListener("click", submeter);
            camada.addEventListener("click", function (evento) { if (evento.target === camada) fechar(pedido.tipo === "prompt" ? null : false); });
            document.addEventListener("keydown", teclado);
            (campo || cancelar).focus();
            if (campo && pedido.opcoes.selecionarTexto) campo.select();
        });
    }

    function modal(tipo, opcoes) {
        opcoes = typeof opcoes === "string" ? { mensagem: opcoes } : (opcoes || {});
        return new Promise(function (resolve) {
            filaModais.push({ tipo: tipo, opcoes: opcoes, resolve: resolve });
            mostrarProximoModal();
        });
    }

    window.FlixViewFeedback = {
        toast: toast,
        askConfirmation: function (opcoes) { return modal("confirm", opcoes); },
        requestInput: function (opcoes) { return modal("prompt", opcoes); }
    };

    function instalarValidacaoToast() {
        Array.from(document.forms).forEach(function (formulario) { formulario.noValidate = true; });
        document.addEventListener("submit", function (evento) {
            var formulario = evento.target;
            if (!formulario || typeof formulario.checkValidity !== "function" || formulario.checkValidity()) return;
            evento.preventDefault();
            evento.stopImmediatePropagation();
            var invalido = formulario.querySelector(":invalid");
            if (invalido) {
                window.FlixViewFeedback.toast(invalido.validationMessage || "Revise os campos destacados.", { tipo: "aviso" });
                invalido.focus();
            }
        }, true);
    }

    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", instalarValidacaoToast, { once: true });
    else instalarValidacaoToast();
}());
