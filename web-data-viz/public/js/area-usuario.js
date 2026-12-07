(function () {
    var token = sessionStorage.getItem("TOKEN_SESSAO");
    var usuario = null;
    var originalNome = "";
    var telaPainel = document.getElementById("tela-painel");
    var telaSuporte = document.getElementById("tela-suporte");
    var telaConfiguracoes = document.getElementById("tela-configuracoes");
    var parametrosUrl = new URLSearchParams(window.location.search);
    var tokenAutorizacaoEmail = parametrosUrl.get("emailToken");

    function request(url, options) {
        options = options || {};
        options.headers = Object.assign({}, options.headers || {}, { Authorization: "Bearer " + (token || "") });
        if (options.body) options.headers["Content-Type"] = "application/json";
        return fetch(url, options).then(async function (resposta) {
            var dados = await resposta.json().catch(function () { return {}; });
            if (!resposta.ok) {
                var erro = new Error(dados.erro || "Não foi possível concluir a solicitação.");
                erro.status = resposta.status;
                erro.dados = dados;
                throw erro;
            }
            return dados;
        });
    }

    function exibirTela(nome) {
        telaPainel.hidden = nome !== "painel";
        telaSuporte.hidden = nome !== "suporte";
        telaConfiguracoes.hidden = nome !== "configuracoes";
        document.querySelectorAll(".nav-item[data-tela]").forEach(function (link) {
            link.classList.toggle("ativo", link.dataset.tela === nome);
        });
        window.location.hash = nome;
    }

    function encerrarSessao() {
        sessionStorage.clear();
        window.location.href = "./login-cadastro.html";
    }

    function mostrarErroAutenticacao(erro) {
        alert(erro.message + " Faça login novamente.");
        encerrarSessao();
    }

    document.querySelectorAll(".nav-item[data-tela]").forEach(function (link) {
        link.addEventListener("click", function (evento) {
            evento.preventDefault();
            exibirTela(link.dataset.tela);
        });
    });

    document.getElementById("btn-sair").addEventListener("click", encerrarSessao);
    document.getElementById("btn-sair-config").addEventListener("click", encerrarSessao);

    document.getElementById("form-suporte").addEventListener("submit", function (evento) {
        evento.preventDefault();
        var campoAssunto = document.getElementById("assunto-suporte");
        var campoDescricao = document.getElementById("descricao-suporte");
        var assunto = campoAssunto.value.trim();
        var descricao = campoDescricao.value.trim();
        var mensagem = document.getElementById("mensagem-suporte");

        if (assunto.length < 3 || descricao.length < 10) {
            mensagem.textContent = "Informe um assunto com pelo menos 3 caracteres e descreva o problema com pelo menos 10 caracteres.";
            return;
        }

        mensagem.textContent = "Abrindo seu aplicativo de e-mail para revisão e envio.";
        var mailto = "mailto:flixview.suporte@gmail.com?subject=" + encodeURIComponent(assunto) + "&body=" + encodeURIComponent(descricao);
        window.location.href = mailto;
    });

    document.getElementById("btn-editar").addEventListener("click", function () {
        document.getElementById("nome").disabled = false;
        document.getElementById("email").disabled = false;
        document.getElementById("nome").focus();
        document.getElementById("acoes-edicao").hidden = false;
        document.getElementById("btn-editar").hidden = true;
    });

    function cancelarEdicao() {
        document.getElementById("nome").value = originalNome;
        document.getElementById("email").value = usuario ? usuario.email : "";
        document.getElementById("nome").disabled = true;
        document.getElementById("email").disabled = true;
        document.getElementById("acoes-edicao").hidden = true;
        document.getElementById("btn-editar").hidden = false;
        document.getElementById("mensagem-conta").textContent = "";
    }

    document.getElementById("btn-cancelar").addEventListener("click", cancelarEdicao);
    document.getElementById("form-conta").addEventListener("submit", function (evento) {
        evento.preventDefault();
        var nome = document.getElementById("nome").value.trim();
        var emailNovo = document.getElementById("email").value.trim();
        request("/usuarios/me", { method: "PATCH", body: JSON.stringify({ nome: nome }) })
            .then(function (dados) {
                usuario = dados.usuario;
                originalNome = usuario.nome;
                document.getElementById("boas-vindas").textContent = "Olá, " + usuario.nome;
                if (emailNovo.toLowerCase() !== usuario.email.toLowerCase()) {
                    return request("/usuarios/me/email", { method: "POST", body: JSON.stringify({ novoEmail: emailNovo }) })
                        .then(function (resultado) {
                            document.getElementById("mensagem-conta").textContent = resultado.mensagem;
                            cancelarEdicao();
                            document.getElementById("mensagem-conta").textContent = resultado.mensagem;
                        });
                }
                cancelarEdicao();
                document.getElementById("mensagem-conta").textContent = "Dados atualizados.";
            })
            .catch(function (erro) { document.getElementById("mensagem-conta").textContent = erro.message; });
    });

    var linkReenviarCodigo = document.getElementById("link-reenviar-codigo-email");
    var statusReenvioCodigo = document.getElementById("status-reenvio-codigo-email");
    var mensagemCodigoEmail = document.getElementById("mensagem-codigo-email");
    var contadorCooldownReenvio;
    var fimCooldownReenvio = 0;
    var reenvioCodigoEmAndamento = false;

    function definirMensagemCodigoEmail(texto, tipo) {
        mensagemCodigoEmail.textContent = texto || "";
        mensagemCodigoEmail.classList.toggle("sucesso", tipo === "sucesso");
        mensagemCodigoEmail.classList.toggle("erro", tipo === "erro");
    }

    function atualizarControleReenvio() {
        var segundos = Math.max(0, Math.ceil((fimCooldownReenvio - Date.now()) / 1000));
        var bloqueado = reenvioCodigoEmAndamento || segundos > 0;
        linkReenviarCodigo.classList.toggle("desabilitado", bloqueado);
        linkReenviarCodigo.setAttribute("aria-disabled", bloqueado ? "true" : "false");
        linkReenviarCodigo.tabIndex = bloqueado ? -1 : 0;
        if (reenvioCodigoEmAndamento) {
            statusReenvioCodigo.textContent = "Reenviando código...";
        } else if (segundos > 0) {
            statusReenvioCodigo.textContent = "Você poderá solicitar outro código em " + segundos + "s.";
        } else {
            statusReenvioCodigo.textContent = "";
        }
    }

    function pararCooldownReenvio() {
        clearInterval(contadorCooldownReenvio);
        fimCooldownReenvio = 0;
        atualizarControleReenvio();
    }

    function iniciarCooldownReenvio(segundos) {
        var duracao = Number(segundos) > 0 ? Number(segundos) : 60;
        fimCooldownReenvio = Date.now() + duracao * 1000;
        clearInterval(contadorCooldownReenvio);
        contadorCooldownReenvio = setInterval(function () {
            var restantes = Math.max(0, Math.ceil((fimCooldownReenvio - Date.now()) / 1000));
            if (restantes === 0) {
                clearInterval(contadorCooldownReenvio);
            }
            atualizarControleReenvio();
        }, 1000);
        atualizarControleReenvio();
    }

    function carregarSolicitacaoEmail() {
        return request("/usuarios/me/email").then(function (dados) {
            var formCodigo = document.getElementById("form-codigo-email");
            formCodigo.hidden = !dados.pendente || !dados.autorizado;
            if (dados.pendente && !dados.autorizado) {
                document.getElementById("status-email-pendente").textContent = "Aguardando autorização pelo link enviado ao e-mail atual.";
                document.getElementById("mensagem-conta").textContent = "Solicitação pendente: autorize a alteração pelo link enviado ao e-mail atual.";
            } else if (dados.pendente && dados.autorizado) {
                document.getElementById("status-email-pendente").textContent = "Autorização concluída. Verifique a caixa de entrada e informe o código enviado para " + dados.emailMascarado + ".";
                document.getElementById("mensagem-conta").textContent = "A autorização foi concluída. Informe o código enviado ao novo endereço.";
                if (dados.segundosParaReenvio > 0) {
                    iniciarCooldownReenvio(dados.segundosParaReenvio);
                } else {
                    atualizarControleReenvio();
                }
            } else {
                pararCooldownReenvio();
                document.getElementById("mensagem-conta").textContent = "";
            }
        }).catch(function (erro) {
            document.getElementById("mensagem-conta").textContent = erro.message;
        });
    }

    linkReenviarCodigo.addEventListener("click", function (evento) {
        evento.preventDefault();
        if (reenvioCodigoEmAndamento || Date.now() < fimCooldownReenvio) return;
        reenvioCodigoEmAndamento = true;
        definirMensagemCodigoEmail("", "");
        atualizarControleReenvio();
        request("/usuarios/me/email/reenviar-codigo", { method: "POST" })
            .then(function (dados) {
                document.getElementById("codigo-email").value = "";
                definirMensagemCodigoEmail(dados.mensagem, "sucesso");
                iniciarCooldownReenvio(dados.segundosParaReenvio || 60);
            })
            .catch(function (erro) {
                definirMensagemCodigoEmail(erro.message, "erro");
                if (erro.dados && erro.dados.segundosRestantes > 0) {
                    iniciarCooldownReenvio(erro.dados.segundosRestantes);
                }
            })
            .finally(function () {
                reenvioCodigoEmAndamento = false;
                atualizarControleReenvio();
            });
    });

    document.getElementById("form-codigo-email").addEventListener("submit", function (evento) {
        evento.preventDefault();
        var codigo = document.getElementById("codigo-email").value.trim();
        request("/usuarios/me/email/confirmar", { method: "POST", body: JSON.stringify({ codigo: codigo }) })
            .then(function (dados) {
                usuario.email = dados.email;
                document.getElementById("email").value = dados.email;
                document.getElementById("form-codigo-email").hidden = true;
                pararCooldownReenvio();
                definirMensagemCodigoEmail(dados.mensagem, "sucesso");
                document.getElementById("mensagem-conta").textContent = dados.mensagem;
            })
            .catch(function (erro) { definirMensagemCodigoEmail(erro.message, "erro"); });
    });

    document.getElementById("btn-mudar-senha").addEventListener("click", function () {
        document.getElementById("form-senha").hidden = false;
        document.getElementById("btn-mudar-senha").hidden = true;
        document.getElementById("senha-atual").focus();
    });

    document.getElementById("btn-cancelar-senha").addEventListener("click", function () {
        document.getElementById("form-senha").reset();
        document.getElementById("form-senha").hidden = true;
        document.getElementById("btn-mudar-senha").hidden = false;
        document.getElementById("mensagem-senha").textContent = "";
    });

    document.getElementById("form-senha").addEventListener("submit", function (evento) {
        evento.preventDefault();
        var senha = document.getElementById("senha-nova").value;
        if (senha !== document.getElementById("senha-confirmar").value) {
            document.getElementById("mensagem-senha").textContent = "A confirmação não corresponde à nova senha.";
            return;
        }
        request("/usuarios/me/senha", { method: "POST", body: JSON.stringify({
            senhaAtual: document.getElementById("senha-atual").value,
            novaSenha: senha,
            confirmarSenha: document.getElementById("senha-confirmar").value
        }) }).then(function (dados) {
            document.getElementById("mensagem-senha").textContent = dados.mensagem;
            document.getElementById("form-senha").reset();
            document.getElementById("form-senha").hidden = true;
            document.getElementById("btn-mudar-senha").hidden = false;
        }).catch(function (erro) { document.getElementById("mensagem-senha").textContent = erro.message; });
    });

    document.getElementById("btn-excluir").addEventListener("click", function () {
        if (!window.confirm("Tem certeza de que deseja excluir sua conta? Essa ação não pode ser desfeita.")) return;
        request("/usuarios/me", { method: "DELETE" }).then(function () {
            sessionStorage.clear();
            alert("Conta excluída.");
            window.location.href = "./index.html";
        }).catch(function (erro) { alert(erro.message); });
    });

    var autorizacaoEmailConcluida = tokenAutorizacaoEmail
        ? fetch("/usuarios/me/email/autorizar", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ token: tokenAutorizacaoEmail })
        }).then(async function (resposta) {
            var dados = await resposta.json().catch(function () { return {}; });
            if (!resposta.ok) throw new Error(dados.erro || "Não foi possível autorizar a alteração.");
            window.history.replaceState({}, "", window.location.pathname + window.location.hash);
            return dados;
        }).then(function (dados) {
            alert(dados.mensagem);
        }).catch(function (erro) {
            window.history.replaceState({}, "", window.location.pathname + window.location.hash);
            alert(erro.message);
        })
        : Promise.resolve();

    autorizacaoEmailConcluida.then(function () {
        if (!token) return mostrarErroAutenticacao(new Error("Sessão não encontrada."));
        return request("/usuarios/me").then(function (dados) {
        usuario = dados.usuario;
        originalNome = usuario.nome;
        document.getElementById("nome").value = usuario.nome;
        document.getElementById("email").value = usuario.email;
        document.getElementById("cargo").value = usuario.idCargo === "ADMIN001" ? "Administrador" : "Analista de Conteúdo";
        document.getElementById("boas-vindas").textContent = "Olá, " + usuario.nome;
        if (["#painel", "#suporte", "#configuracoes"].indexOf(window.location.hash) >= 0) {
            exibirTela(window.location.hash.slice(1));
        }
        carregarSolicitacaoEmail();
        }).catch(mostrarErroAutenticacao);
    });
})();
