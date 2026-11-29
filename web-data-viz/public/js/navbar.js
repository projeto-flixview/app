(function () {
    var navbar = document.createElement('nav');
    navbar.className = 'navbar';
    navbar.innerHTML = `
        <div class="left">
            <a href="index.html">
                <img src="../assets/imgs/Logo FlixView.png" alt="" class="logo">
            </a>
            <a href="index.html" class="link">Início</a>
            <a href="./catalogo.html" class="link">Títulos</a>
            <a href="./sobre.html" class="link">Sobre</a>
        </div>
        <div class="right">
            <a href="./login-cadastro.html" id="botaoCadastrar"><button class="signup">Cadastrar</button></a>
            <a href="./login-cadastro.html" id="botaoEntrar"><button class="login">Entrar</button></a>
            <button class="login" id="botaoSair" onclick="limparSessao()">Sair</button>
            <a href="./area-usuario.html" class="profile-link" id="botaoPerfil" aria-label="Abrir Área do Usuário" title="Área do Usuário">
                <span class="profile-icon" aria-hidden="true"></span>
            </a>
        </div>`;

    var header = document.querySelector('header');
    header.insertBefore(navbar, header.firstChild);

    if (document.body.dataset.navbarPosition === 'flow') {
        navbar.classList.add('navbar-flow');
    }

    window.addEventListener('load', function () {
        if (typeof validarSessao !== 'function') return;

        var autenticado = validarSessao();
        var cadastrar = document.getElementById('botaoCadastrar');
        var entrar = document.getElementById('botaoEntrar');
        var sair = document.getElementById('botaoSair');
        var perfil = document.getElementById('botaoPerfil');
        var cargo = obterCodigoAcesso();
        var temAcessoArea = cargo === 'DATA0001' || cargo === 'ADMIN001';

        cadastrar.style.display = autenticado ? 'none' : 'block';
        entrar.style.display = autenticado ? 'none' : 'block';
        sair.style.display = autenticado && !temAcessoArea ? 'block' : 'none';
        perfil.style.display = autenticado && temAcessoArea ? 'flex' : 'none';
    });
})();
