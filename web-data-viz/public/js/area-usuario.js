(function () {
    var token = sessionStorage.getItem("TOKEN_SESSAO");
    var usuario = null;
    var originalNome = "";
    var telaPainel = document.getElementById("tela-painel");
    var telaSuporte = document.getElementById("tela-suporte");
    var telaConfiguracoes = document.getElementById("tela-configuracoes");
    var parametrosUrl = new URLSearchParams(window.location.search);
    var tokenAutorizacaoEmail = parametrosUrl.get("emailToken");
    var estadoRetornoEmail = parametrosUrl.get("emailStatus");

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

    function mostrarFeedbackEmail(mensagem, tipo) {
        var feedback = document.getElementById("feedback-email");
        feedback.textContent = mensagem || "";
        feedback.classList.toggle("erro", tipo === "erro");
        feedback.classList.toggle("sucesso", tipo === "sucesso");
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

    async function mostrarErroAutenticacao(erro) {
        await window.FlixViewFeedback.toast(erro.message + " Faça login novamente.", { tipo: "erro", duracao: 2200 });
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
        mostrarFeedbackEmail("");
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
                            mostrarFeedbackEmail(resultado.mensagem, "sucesso");
                            cancelarEdicao();
                            mostrarFeedbackEmail(resultado.mensagem, "sucesso");
                            return carregarSolicitacaoEmail();
                        });
                }
                cancelarEdicao();
                mostrarFeedbackEmail("Dados atualizados.", "sucesso");
            })
            .catch(function (erro) {
                mostrarFeedbackEmail(erro.message, "erro");
                window.FlixViewFeedback.toast(erro.message, { tipo: "erro" });
                if (erro.dados && erro.dados.solicitacaoPendente) {
                    return carregarSolicitacaoEmail().then(function () { mostrarFeedbackEmail(erro.message, "erro"); });
                }
            });
    });

    var linkReenviarCodigo = document.getElementById("link-reenviar-codigo-email");
    var statusReenvioCodigo = document.getElementById("status-reenvio-codigo-email");
    var contadorCooldownReenvio;
    var fimCooldownReenvio = 0;
    var reenvioCodigoEmAndamento = false;
    var prefixoFeedbackReenvioCodigo = "";
    var linkReenviarLink = document.getElementById("link-reenviar-link-email");
    var statusReenvioLink = document.getElementById("status-reenvio-link-email");
    var contadorCooldownLink;
    var fimCooldownLink = 0;
    var reenvioLinkEmAndamento = false;
    var prefixoFeedbackReenvioLink = "";
    var tipoFeedbackReenvioLink = "sucesso";

    function atualizarControleReenvioLink() {
        var segundos = Math.max(0, Math.ceil((fimCooldownLink - Date.now()) / 1000));
        var bloqueado = reenvioLinkEmAndamento || segundos > 0;
        linkReenviarLink.classList.toggle("desabilitado", bloqueado);
        linkReenviarLink.setAttribute("aria-disabled", bloqueado ? "true" : "false");
        linkReenviarLink.tabIndex = bloqueado ? -1 : 0;
        statusReenvioLink.textContent = reenvioLinkEmAndamento ? "Reenviando link..." : "";
        if (segundos > 0 && prefixoFeedbackReenvioLink) {
            mostrarFeedbackEmail(prefixoFeedbackReenvioLink + " Você poderá solicitar outro link em " + segundos + " segundos.", tipoFeedbackReenvioLink);
        }
    }

    function iniciarCooldownLink(segundos) {
        fimCooldownLink = Date.now() + Number(segundos || 60) * 1000;
        clearInterval(contadorCooldownLink);
        contadorCooldownLink = setInterval(function () {
            if (Date.now() >= fimCooldownLink) clearInterval(contadorCooldownLink);
            atualizarControleReenvioLink();
        }, 1000);
        atualizarControleReenvioLink();
    }

    linkReenviarLink.addEventListener("click", function (evento) {
        evento.preventDefault();
        if (reenvioLinkEmAndamento || Date.now() < fimCooldownLink) return;
        reenvioLinkEmAndamento = true;
        atualizarControleReenvioLink();
        request("/usuarios/me/email/reenviar-link", { method: "POST" })
            .then(function (dados) {
                prefixoFeedbackReenvioLink = "Novo link enviado! O anterior foi invalidado.";
                tipoFeedbackReenvioLink = "sucesso";
                mostrarFeedbackEmail(prefixoFeedbackReenvioLink + " Você poderá solicitar outro link em " + (dados.segundosParaReenvio || 60) + " segundos.", "sucesso");
                window.FlixViewFeedback.toast("Link de autorização reenviado ao e-mail atual.");
                document.getElementById("reenvio-link-email").hidden = false;
                iniciarCooldownLink(dados.segundosParaReenvio || 60);
            })
            .catch(function (erro) {
                prefixoFeedbackReenvioLink = erro.message;
                tipoFeedbackReenvioLink = "erro";
                mostrarFeedbackEmail(erro.message, "erro");
                window.FlixViewFeedback.toast(erro.message, { tipo: "erro" });
                document.getElementById("reenvio-link-email").hidden = false;
                if (erro.dados && erro.dados.segundosRestantes > 0) iniciarCooldownLink(erro.dados.segundosRestantes);
            })
            .finally(function () {
                reenvioLinkEmAndamento = false;
                atualizarControleReenvioLink();
            });
    });

    function atualizarControleReenvio() {
        var segundos = Math.max(0, Math.ceil((fimCooldownReenvio - Date.now()) / 1000));
        var bloqueado = reenvioCodigoEmAndamento || segundos > 0;
        linkReenviarCodigo.classList.toggle("desabilitado", bloqueado);
        linkReenviarCodigo.setAttribute("aria-disabled", bloqueado ? "true" : "false");
        linkReenviarCodigo.tabIndex = bloqueado ? -1 : 0;
        statusReenvioCodigo.textContent = reenvioCodigoEmAndamento ? "Reenviando código..." : "";
        if (segundos > 0 && prefixoFeedbackReenvioCodigo) {
            mostrarFeedbackEmail(prefixoFeedbackReenvioCodigo + " Você poderá solicitar outro código em " + segundos + " segundos.", "sucesso");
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
                document.getElementById("reenvio-link-email").hidden = false;
                prefixoFeedbackReenvioLink = "Solicitação pendente. Autorize pelo link enviado ao seu e-mail atual.";
                mostrarFeedbackEmail(prefixoFeedbackReenvioLink, "preservar-etapa");
                if (dados.segundosParaReenvio > 0) iniciarCooldownLink(dados.segundosParaReenvio);
                else atualizarControleReenvioLink();
            } else if (dados.pendente && dados.autorizado) {
                document.getElementById("reenvio-link-email").hidden = true;
                clearInterval(contadorCooldownLink);
                fimCooldownLink = 0;
                prefixoFeedbackReenvioCodigo = "Autorização concluída. Informe o código enviado para " + dados.emailMascarado + ".";
                mostrarFeedbackEmail(prefixoFeedbackReenvioCodigo, "sucesso");
                if (dados.segundosParaReenvio > 0) {
                    iniciarCooldownReenvio(dados.segundosParaReenvio);
                } else {
                    atualizarControleReenvio();
                }
            } else {
                document.getElementById("reenvio-link-email").hidden = true;
                clearInterval(contadorCooldownLink);
                fimCooldownLink = 0;
                pararCooldownReenvio();
                mostrarFeedbackEmail(dados.expirado ? "A solicitação de alteração expirou. Inicie uma nova solicitação para continuar." : "");
            }
            return dados;
        }).catch(function (erro) {
            mostrarFeedbackEmail(erro.message, "erro");
        });
    }

    linkReenviarCodigo.addEventListener("click", function (evento) {
        evento.preventDefault();
        if (reenvioCodigoEmAndamento || Date.now() < fimCooldownReenvio) return;
        reenvioCodigoEmAndamento = true;
        prefixoFeedbackReenvioCodigo = "";
        mostrarFeedbackEmail("", "preservar-etapa");
        atualizarControleReenvio();
        request("/usuarios/me/email/reenviar-codigo", { method: "POST" })
            .then(function (dados) {
                document.getElementById("codigo-email").value = "";
                prefixoFeedbackReenvioCodigo = "Novo código enviado.";
                mostrarFeedbackEmail(prefixoFeedbackReenvioCodigo + " Você poderá solicitar outro código em " + (dados.segundosParaReenvio || 60) + " segundos.", "sucesso");
                iniciarCooldownReenvio(dados.segundosParaReenvio || 60);
            })
            .catch(function (erro) {
                prefixoFeedbackReenvioCodigo = "";
                mostrarFeedbackEmail(erro.message, "erro");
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
                sessionStorage.setItem("EMAIL_USUARIO", dados.email);
                document.getElementById("email").value = dados.email;
                document.getElementById("form-codigo-email").hidden = true;
                pararCooldownReenvio();
                prefixoFeedbackReenvioCodigo = "";
                mostrarFeedbackEmail(dados.mensagem, "sucesso");
            })
            .catch(function (erro) { mostrarFeedbackEmail(erro.message, "erro"); });
    });

    var fimCooldownSenha = 0;
    var contadorCooldownSenha;
    var reenviandoCodigoSenha = false;
    var senhaConfirmacaoAtiva = false;
    function atualizarControleReenvioSenha() {
        var botao = document.getElementById("btn-reenviar-codigo-senha");
        var segundos = Math.max(0, Math.ceil((fimCooldownSenha - Date.now()) / 1000));
        var bloqueado = reenviandoCodigoSenha || segundos > 0;
        botao.disabled = bloqueado;
        botao.classList.toggle("desabilitado", bloqueado);
        document.getElementById("status-reenvio-senha").textContent = reenviandoCodigoSenha ? "Enviando código..." : segundos ? "Você poderá solicitar outro código em " + segundos + " segundos." : "";
    }
    function iniciarCooldownSenha(segundos) {
        fimCooldownSenha = Date.now() + Number(segundos || 60) * 1000;
        clearInterval(contadorCooldownSenha);
        contadorCooldownSenha = setInterval(function () {
            atualizarControleReenvioSenha();
            if (Date.now() >= fimCooldownSenha) clearInterval(contadorCooldownSenha);
        }, 1000);
        atualizarControleReenvioSenha();
    }
    function limparConfirmacaoSenha() {
        clearInterval(contadorCooldownSenha);
        fimCooldownSenha = 0;
        senhaConfirmacaoAtiva = false;
        document.querySelector("#form-senha button[type=submit]").textContent = "Atualizar senha";
        document.getElementById("confirmacao-senha").hidden = true;
        document.getElementById("codigo-senha").value = "";
    }
    document.getElementById("btn-mudar-senha").addEventListener("click", function () {
        document.getElementById("form-senha").hidden = false;
        document.getElementById("btn-mudar-senha").hidden = true;
        document.getElementById("senha-atual").focus();
    });

    document.getElementById("btn-cancelar-senha").addEventListener("click", function () {
        document.getElementById("form-senha").reset();
        limparConfirmacaoSenha();
        document.getElementById("form-senha").hidden = true;
        document.getElementById("btn-mudar-senha").hidden = false;
        document.getElementById("mensagem-senha").textContent = "";
    });

    document.getElementById("form-senha").addEventListener("submit", function (evento) {
        evento.preventDefault();
        var senha = document.getElementById("senha-nova").value;
        var confirmar = document.getElementById("senha-confirmar").value;
        if (senha !== confirmar) {
            document.getElementById("mensagem-senha").textContent = "A confirmação não corresponde à nova senha.";
            return;
        }
        var mensagem = document.getElementById("mensagem-senha");
        if (!senhaConfirmacaoAtiva) {
            request("/usuarios/me/senha", { method: "POST", body: JSON.stringify({
                senhaAtual: document.getElementById("senha-atual").value,
                novaSenha: senha,
                confirmarSenha: confirmar
            }) }).then(function (dados) {
                senhaConfirmacaoAtiva = true;
                document.querySelector("#form-senha button[type=submit]").textContent = "Confirmar código";
                document.getElementById("confirmacao-senha").hidden = false;
                mensagem.classList.remove("erro");
                mensagem.classList.add("sucesso");
                mensagem.textContent = dados.mensagem;
                document.getElementById("codigo-senha").focus();
                iniciarCooldownSenha(dados.segundosParaReenvio || 60);
            }).catch(function (erro) {
                mensagem.classList.remove("sucesso");
                mensagem.classList.add("erro");
                mensagem.textContent = erro.message;
            });
            return;
        }
        request("/usuarios/me/senha/confirmar", { method: "POST", body: JSON.stringify({
            codigo: document.getElementById("codigo-senha").value.trim(),
            novaSenha: senha,
            confirmarSenha: confirmar
        }) }).then(function (dados) {
            mensagem.classList.remove("erro");
            mensagem.classList.add("sucesso");
            mensagem.textContent = dados.mensagem;
            document.getElementById("form-senha").reset();
            limparConfirmacaoSenha();
            document.getElementById("form-senha").hidden = true;
            document.getElementById("btn-mudar-senha").hidden = false;
        }).catch(function (erro) {
            mensagem.classList.remove("sucesso");
            mensagem.classList.add("erro");
            mensagem.textContent = erro.message;
        });
    });

    document.getElementById("btn-reenviar-codigo-senha").addEventListener("click", function () {
        if (reenviandoCodigoSenha || Date.now() < fimCooldownSenha) return;
        reenviandoCodigoSenha = true;
        atualizarControleReenvioSenha();
        request("/usuarios/me/senha/reenviar-codigo", { method: "POST", body: JSON.stringify({}) }).then(function (dados) {
            document.getElementById("mensagem-senha").textContent = dados.mensagem;
            iniciarCooldownSenha(dados.segundosParaReenvio || 60);
        }).catch(function (erro) {
            document.getElementById("mensagem-senha").textContent = erro.message;
            if (erro.dados && erro.dados.segundosRestantes) iniciarCooldownSenha(erro.dados.segundosRestantes);
        }).finally(function () {
            reenviandoCodigoSenha = false;
            atualizarControleReenvioSenha();
        });
    });

    document.getElementById("btn-excluir").addEventListener("click", async function () {
        var confirmou = await window.FlixViewFeedback.askConfirmation({
            titulo: "Excluir conta",
            mensagem: "Tem certeza de que deseja excluir sua conta? Essa ação não pode ser desfeita.",
            confirmarTexto: "Excluir conta"
        });
        if (!confirmou) return;
        request("/usuarios/me", { method: "DELETE" }).then(function () {
            sessionStorage.clear();
            window.FlixViewFeedback.toast("Conta excluída.", { tipo: "sucesso", duracao: 1800 }).then(function () { window.location.href = "./index.html"; });
        }).catch(function (erro) { window.FlixViewFeedback.toast(erro.message, { tipo: "erro" }); });
    });

    var autorizacaoEmailConcluida = tokenAutorizacaoEmail
        ? fetch("/usuarios/email/autorizar", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ token: tokenAutorizacaoEmail })
        }).then(async function (resposta) {
            var dados = await resposta.json().catch(function () { return {}; });
            if (!resposta.ok) throw new Error(dados.erro || "Não foi possível autorizar a alteração.");
            return dados;
        }).then(function (dados) {
            mostrarFeedbackEmail(dados.mensagem + " O código foi enviado para " + dados.emailMascarado + ". Entre na sua conta para concluir a confirmação.", "sucesso");
            window.history.replaceState({}, "", window.location.pathname + window.location.hash);
            return true;
        }).catch(function (erro) {
            window.history.replaceState({}, "", window.location.pathname + window.location.hash);
            mostrarFeedbackEmail(erro.message, "erro");
            return false;
        })
        : Promise.resolve(false);

    autorizacaoEmailConcluida.then(function (linkAutorizado) {
        if (!token) {
            if (linkAutorizado || tokenAutorizacaoEmail || estadoRetornoEmail) {
                document.getElementById("tela-painel").hidden = false;
                document.getElementById("tela-suporte").hidden = true;
                document.getElementById("tela-configuracoes").hidden = true;
                document.getElementById("boas-vindas").textContent = "Alteração de e-mail";
                document.getElementById("titulo-conta").textContent = "Acesse sua conta para continuar";
                document.getElementById("form-conta").hidden = true;
                document.getElementById("btn-editar").hidden = true;
                document.getElementById("reenvio-link-email").hidden = true;
                document.getElementById("form-codigo-email").hidden = true;
                document.getElementById("login-apos-autorizacao").hidden = false;
                if (linkAutorizado || estadoRetornoEmail === "autorizado") {
                    mostrarFeedbackEmail("O e-mail atual foi autorizado. Entre na sua conta para informar o código enviado ao novo endereço.", "sucesso");
                } else if (estadoRetornoEmail === "invalido") {
                    mostrarFeedbackEmail("Este link é inválido, expirou ou já foi utilizado. Entre na sua conta para consultar a solicitação.", "erro");
                } else {
                    mostrarFeedbackEmail("Não foi possível concluir a autorização. Entre na sua conta para consultar o estado da solicitação.", "erro");
                }
                return;
            }
            return mostrarErroAutenticacao(new Error("Sessão não encontrada."));
        }
        return request("/usuarios/me").then(function (dados) {
        usuario = dados.usuario;
        originalNome = usuario.nome;
        document.getElementById("nome").value = usuario.nome;
        document.getElementById("email").value = usuario.email;
        document.getElementById("cargo").value = usuario.idCargo === "ADM0001" ? "Administrador" : "Analista de Conteúdo";
        document.getElementById("boas-vindas").textContent = "Olá, " + usuario.nome;
        document.getElementById("login-apos-autorizacao").hidden = true;
        if (["#painel", "#suporte", "#configuracoes"].indexOf(window.location.hash) >= 0) {
            exibirTela(window.location.hash.slice(1));
        }
        return carregarSolicitacaoEmail().then(function (solicitacao) {
            if ((linkAutorizado || estadoRetornoEmail === "autorizado") && solicitacao && !solicitacao.pendente) {
                mostrarFeedbackEmail("A autorização foi processada. Entre com a conta que iniciou a solicitação para concluir a alteração.", "sucesso");
            } else if (estadoRetornoEmail === "invalido") {
                mostrarFeedbackEmail("Este link é inválido, expirou ou já foi utilizado.", "erro");
            } else if (estadoRetornoEmail === "falha") {
                mostrarFeedbackEmail("Não foi possível concluir a autorização. Consulte o estado da solicitação ou solicite um novo link.", "erro");
            }
            if (linkAutorizado || estadoRetornoEmail) window.history.replaceState({}, "", window.location.pathname + window.location.hash);
        });
        }).catch(mostrarErroAutenticacao);
    });
})();
