function validarSessao() {
    var id = sessionStorage.getItem("ID_USUARIO");
    var email = sessionStorage.getItem("EMAIL_USUARIO");

    if (email == null || id == null) {
        return false;
    } else {
        return true;
    }
}

function guardarCodigoAcesso(codigo) {
    if (codigo) {
        sessionStorage.setItem("CODIGO_ACESSO", codigo);
        sessionStorage.setItem("ID_CARGO", codigo);
    }
}

function obterCodigoAcesso() {
    return sessionStorage.getItem("CODIGO_ACESSO") || sessionStorage.getItem("ID_CARGO");
}

function validarAcessoAreaUsuario() {
    if (!validarSessao()) {
        window.FlixViewFeedback.toast("Acesso restrito. Você precisa estar logado para acessar esta área.", { tipo: "aviso", duracao: 2200 }).then(function () {
            window.location.href = "login-cadastro.html";
        });
        return false;
    }

    validarAcessoBackEnd();
    return true;
}

async function validarAcessoBackEnd() {
    var token = sessionStorage.getItem("TOKEN_SESSAO");
    try {
        var resposta = await fetch("/usuarios/validar-acesso", {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "Authorization": "Bearer " + (token || "")
            },
            body: JSON.stringify({ idUsuarioServer: sessionStorage.getItem("ID_USUARIO") })
        });
        if (!resposta.ok) {
            var dados = await resposta.json().catch(function () { return {}; });
            await window.FlixViewFeedback.toast(dados.mensagem || dados.erro || "Acesso negado pelo servidor.", { tipo: "erro", duracao: 2200 });
            window.location.href = "index.html";
            return false;
        }
        return true;
    } catch (erro) {
        console.warn("Não foi possível validar o acesso à área no servidor:", erro);
        window.location.href = "index.html";
        return false;
    }
}
var validarAcesso = validarAcessoAreaUsuario;
var validarSessaoAreaUsuario = validarAcessoAreaUsuario;

function limparSessao() {
    sessionStorage.clear();
    window.location.reload();
}
