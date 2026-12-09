var usuarioModel = require("../models/usuarioModel");
var senhaService = require("../services/senhaService");
var recuperacaoSenhaService = require("../services/recuperacaoSenhaService");
var emailAlteracaoService = require("../services/emailAlteracaoService");
var emailService = require("../services/emailService");
var crypto = require("crypto");

function segredoSessao() {
    return process.env.SESSION_SECRET || process.env.DB_PASSWORD || "flixview-development-session-key";
}

function criarTokenSessao(idUsuario) {
    var payload = Buffer.from(JSON.stringify({ idUsuario: idUsuario, exp: Date.now() + 24 * 60 * 60 * 1000 })).toString("base64url");
    var assinatura = crypto.createHmac("sha256", segredoSessao()).update(payload).digest("base64url");
    return payload + "." + assinatura;
}

function validarTokenSessao(token) {
    if (typeof token !== "string") return null;
    var partes = token.split(".");
    if (partes.length !== 2) return null;
    var assinaturaEsperada = crypto.createHmac("sha256", segredoSessao()).update(partes[0]).digest();
    var assinaturaRecebida;
    try { assinaturaRecebida = Buffer.from(partes[1], "base64url"); } catch (erro) { return null; }
    if (assinaturaRecebida.length !== assinaturaEsperada.length || !crypto.timingSafeEqual(assinaturaRecebida, assinaturaEsperada)) return null;
    try {
        var dados = JSON.parse(Buffer.from(partes[0], "base64url").toString("utf8"));
        return Number.isInteger(dados.idUsuario) && dados.exp > Date.now() ? dados.idUsuario : null;
    } catch (erro) { return null; }
}

function obterUsuarioAutenticado(req, res) {
    var cabecalho = req.headers.authorization || "";
    var idUsuario = validarTokenSessao(cabecalho.indexOf("Bearer ") === 0 ? cabecalho.slice(7) : "");
    if (!idUsuario) {
        res.status(401).json({ erro: "Sessão inválida ou expirada. Entre novamente." });
        return null;
    }
    return idUsuario;
}

function cargoPermitido(usuario) {
    return usuario && (usuario.idCargo === "DATA0001" || usuario.idCargo === "ADM0001");
}

function autenticar(req, res) {
    var dados = req.body || {};
    var email = typeof dados.emailServer === "string" ? dados.emailServer.trim() : "";
    var senha = typeof dados.senhaServer === "string" ? dados.senhaServer : "";

    if (!email || !senha) {
        return res.status(400).json({ erro: "Email e senha são obrigatórios." });
    }

    usuarioModel.autenticar(email, senha)
        .then(async function (usuarios) {
            if (usuarios.length === 0) return res.status(401).json({ erro: "Email ou senha incorretos." });
            var usuario = usuarios[0];
            var senhaValida;
            if (usuario.senha.indexOf("scrypt$") === 0) {
                senhaValida = await senhaService.verificar(senha, usuario.senha);
            } else {
                senhaValida = senha === usuario.senha;
                if (senhaValida) {
                    await usuarioModel.atualizarSenha(usuario.idUsuario, await senhaService.gerarHash(senha));
                }
            }
            if (!senhaValida) return res.status(401).json({ erro: "Email ou senha incorretos." });

            res.status(200).json({
                idUsuario: usuario.idUsuario,
                nome: usuario.nome,
                email: usuario.email,
                idCargo: usuario.idCargo,
                token: criarTokenSessao(usuario.idUsuario)
            });
        })
        .catch(function (erro) {
            console.error("Houve um erro ao autenticar o usuário:", erro);
            res.status(500).json({ erro: "Não foi possível verificar o login no banco de dados." });
        });

}

async function obterPerfil(req, res) {
    var idUsuario = obterUsuarioAutenticado(req, res);
    if (!idUsuario) return;
    try {
        var usuarios = await usuarioModel.obterPerfil(idUsuario);
        if (!usuarios.length) return res.status(404).json({ erro: "Usuário não encontrado." });
        if (!cargoPermitido(usuarios[0])) return res.status(403).json({ erro: "Acesso restrito à Área do Usuário." });
        return res.status(200).json({ usuario: usuarios[0] });
    } catch (erro) {
        console.error("Falha ao carregar perfil:", erro);
        return res.status(500).json({ erro: "Não foi possível carregar os dados da conta." });
    }
}

async function atualizarPerfil(req, res) {
    var idUsuario = obterUsuarioAutenticado(req, res);
    if (!idUsuario) return;
    var nome = req.body && typeof req.body.nome === "string" ? req.body.nome.trim() : "";
    if (!nome || nome.length > 100) return res.status(400).json({ erro: "Informe um nome com até 100 caracteres." });
    try {
        var usuarios = await usuarioModel.obterPerfil(idUsuario);
        if (!usuarios.length) return res.status(404).json({ erro: "Usuário não encontrado." });
        if (!cargoPermitido(usuarios[0])) return res.status(403).json({ erro: "Acesso restrito à Área do Usuário." });
        await usuarioModel.atualizarNome(idUsuario, nome);
        return res.status(200).json({ usuario: Object.assign({}, usuarios[0], { nome: nome }) });
    } catch (erro) {
        console.error("Falha ao atualizar perfil:", erro);
        return res.status(500).json({ erro: "Não foi possível salvar os dados da conta." });
    }
}

async function alterarSenha(req, res) {
    var idUsuario = obterUsuarioAutenticado(req, res);
    if (!idUsuario) return;
    var atual = req.body && typeof req.body.senhaAtual === "string" ? req.body.senhaAtual : "";
    var nova = req.body && typeof req.body.novaSenha === "string" ? req.body.novaSenha : "";
    var confirmar = req.body && typeof req.body.confirmarSenha === "string" ? req.body.confirmarSenha : "";
    if (!atual || !nova || !confirmar) return res.status(400).json({ erro: "Preencha todos os campos de senha." });
    if (!senhaService.validarSenha(nova)) return res.status(400).json({ erro: "A nova senha deve ter de 5 a 50 caracteres, com maiúscula, minúscula, número e caractere especial." });
    if (nova !== confirmar) return res.status(400).json({ erro: "A confirmação não corresponde à nova senha." });
    try {
        var usuarios = await usuarioModel.obterSenha(idUsuario);
        if (!usuarios.length) return res.status(404).json({ erro: "Usuário não encontrado." });
        var senhaCorreta = usuarios[0].senha.indexOf("scrypt$") === 0
            ? await senhaService.verificar(atual, usuarios[0].senha)
            : atual === usuarios[0].senha;
        if (!senhaCorreta) return res.status(400).json({ erro: "A senha atual está incorreta." });
        await usuarioModel.atualizarSenha(idUsuario, await senhaService.gerarHash(nova));
        return res.status(200).json({ mensagem: "Senha alterada com sucesso." });
    } catch (erro) {
        console.error("Falha ao alterar senha:", erro);
        return res.status(500).json({ erro: "Não foi possível alterar a senha." });
    }
}

async function excluirConta(req, res) {
    var idUsuario = obterUsuarioAutenticado(req, res);
    if (!idUsuario) return;
    try {
        var usuarios = await usuarioModel.obterPerfil(idUsuario);
        if (!usuarios.length) return res.status(404).json({ erro: "Usuário não encontrado." });
        if (!cargoPermitido(usuarios[0])) return res.status(403).json({ erro: "Acesso restrito à Área do Usuário." });
        await usuarioModel.excluirConta(idUsuario);
        return res.status(200).json({ mensagem: "Conta excluída com sucesso." });
    } catch (erro) {
        console.error("Falha ao excluir conta:", erro);
        return res.status(500).json({ erro: "Não foi possível excluir a conta." });
    }
}

async function solicitarAlteracaoEmail(req, res) {
    var idUsuario = obterUsuarioAutenticado(req, res);
    if (!idUsuario) return;
    try {
        var usuarios = await usuarioModel.obterPerfil(idUsuario);
        if (!usuarios.length) return res.status(404).json({ erro: "Usuário não encontrado." });
        if (!cargoPermitido(usuarios[0])) return res.status(403).json({ erro: "Acesso restrito à Área do Usuário." });
        var resultado = await emailAlteracaoService.solicitar(idUsuario, req.body && req.body.novoEmail);
        return res.status(202).json(typeof resultado === "string" ? { mensagem: resultado } : resultado);
    } catch (erro) {
        if (erro.status) {
            var corpo = { erro: erro.message };
            if (erro.solicitacaoPendente) corpo.solicitacaoPendente = true;
            if (erro.segundosRestantes) corpo.segundosRestantes = erro.segundosRestantes;
            return res.status(erro.status).json(corpo);
        }
        console.error("Falha ao iniciar alteração de e-mail:", erro);
        return res.status(500).json({ erro: "Não foi possível iniciar a alteração de e-mail." });
    }
}

async function reenviarLinkAlteracaoEmail(req, res) {
    var idUsuario = obterUsuarioAutenticado(req, res);
    if (!idUsuario) return;
    try {
        var usuarios = await usuarioModel.obterPerfil(idUsuario);
        if (!usuarios.length) return res.status(404).json({ erro: "Usuário não encontrado." });
        if (!cargoPermitido(usuarios[0])) return res.status(403).json({ erro: "Acesso restrito à Área do Usuário." });
        return res.status(200).json(await emailAlteracaoService.reenviarLink(idUsuario));
    } catch (erro) {
        if (erro.status) {
            var corpo = { erro: erro.message };
            if (erro.segundosRestantes) corpo.segundosRestantes = erro.segundosRestantes;
            return res.status(erro.status).json(corpo);
        }
        console.error("Falha ao reenviar link de alteração de e-mail:", erro);
        return res.status(500).json({ erro: "Não foi possível reenviar o link de autorização." });
    }
}

async function autorizarAlteracaoEmail(req, res) {
    try {
        var mensagem = await emailAlteracaoService.autorizar(req.body && req.body.token);
        return res.status(200).json({ mensagem: mensagem });
    } catch (erro) {
        if (erro.status) return res.status(erro.status).json({ erro: erro.message });
        console.error("Falha ao autorizar alteração de e-mail:", erro);
        return res.status(500).json({ erro: "Não foi possível autorizar a alteração." });
    }
}

async function autorizarAlteracaoEmailPorLink(req, res) {
    var estado = "autorizado";
    try {
        await emailAlteracaoService.autorizar(req.params.token);
    } catch (erro) {
        estado = erro.status === 400 ? "invalido" : "falha";
        if (!erro.status) console.error("Falha ao processar link de autorização de alteração de e-mail.");
    }
    try { return res.redirect(303, emailService.obterUrlRetornoAutorizacaoEmail(estado)); }
    catch (erroUrl) { return res.status(500).send("Não foi possível abrir a área de usuário. Verifique a configuração da URL pública da aplicação."); }
}

async function obterAlteracaoEmail(req, res) {
    var idUsuario = obterUsuarioAutenticado(req, res);
    if (!idUsuario) return;
    try {
        var usuarios = await usuarioModel.obterPerfil(idUsuario);
        if (!usuarios.length) return res.status(404).json({ erro: "Usuário não encontrado." });
        if (!cargoPermitido(usuarios[0])) return res.status(403).json({ erro: "Acesso restrito à Área do Usuário." });
        return res.status(200).json(await emailAlteracaoService.pendente(idUsuario));
    } catch (erro) {
        console.error("Falha ao consultar alteração de e-mail:", erro);
        return res.status(500).json({ erro: "Não foi possível consultar a confirmação de e-mail." });
    }
}

async function confirmarAlteracaoEmail(req, res) {
    var idUsuario = obterUsuarioAutenticado(req, res);
    if (!idUsuario) return;
    try {
        var usuarios = await usuarioModel.obterPerfil(idUsuario);
        if (!usuarios.length) return res.status(404).json({ erro: "Usuário não encontrado." });
        if (!cargoPermitido(usuarios[0])) return res.status(403).json({ erro: "Acesso restrito à Área do Usuário." });
        var email = await emailAlteracaoService.confirmar(idUsuario, req.body && req.body.codigo);
        return res.status(200).json({ email: email, mensagem: "E-mail atualizado com sucesso." });
    } catch (erro) {
        if (erro.status) return res.status(erro.status).json({ erro: erro.message });
        console.error("Falha ao confirmar novo e-mail:", erro);
        return res.status(500).json({ erro: "Não foi possível confirmar o novo e-mail." });
    }
}

async function reenviarCodigoAlteracaoEmail(req, res) {
    var idUsuario = obterUsuarioAutenticado(req, res);
    if (!idUsuario) return;
    try {
        var usuarios = await usuarioModel.obterPerfil(idUsuario);
        if (!usuarios.length) return res.status(404).json({ erro: "Usuário não encontrado." });
        if (!cargoPermitido(usuarios[0])) return res.status(403).json({ erro: "Acesso restrito à Área do Usuário." });
        var resultado = await emailAlteracaoService.reenviarCodigo(idUsuario);
        return res.status(200).json(resultado);
    } catch (erro) {
        if (erro.status) {
            var corpo = { erro: erro.message };
            if (erro.segundosRestantes) corpo.segundosRestantes = erro.segundosRestantes;
            return res.status(erro.status).json(corpo);
        }
        console.error("Falha ao reenviar código de alteração de e-mail:", erro);
        return res.status(500).json({ erro: "Não foi possível reenviar o código de confirmação." });
    }
}

function cadastrar(req, res) {
    var dados = req.body || {};
    var nome = typeof dados.nomeServer === "string" ? dados.nomeServer.trim() : "";
    var email = typeof dados.emailServer === "string" ? dados.emailServer.trim() : "";
    var senha = typeof dados.senhaServer === "string" ? dados.senhaServer : "";

    if (!nome || !email || !senha) {
        return res.status(400).json({ erro: "Nome, email e senha são obrigatórios." });
    }

    if (nome.length > 100 || email.length > 150 || senha.length > 50) {
        return res.status(400).json({ erro: "Um ou mais campos excedem o tamanho permitido." });
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return res.status(400).json({ erro: "Informe um email válido." });
    }

    var codigo = typeof dados.codigoServer === "string" ? dados.codigoServer.trim() : "";
    var idCargo = codigo || "USER0001";

    if (!/^[A-Z0-9]{8}$/.test(idCargo)) {
        return res.status(400).json({ erro: "Informe um código de cargo válido." });
    }

    usuarioModel.obterCargo(idCargo).then(function (cargos) {
        if (!cargos.length) {
            var erroCargo = new Error("Código de cargo inexistente.");
            erroCargo.status = 400;
            throw erroCargo;
        }
        return senhaService.gerarHash(senha);
    }).then(function (senhaHash) {
        return usuarioModel.cadastrar(nome, email, senhaHash, idCargo);
    })
        .then(function (resultado) {
            res.status(201).json({
                idUsuario: resultado.insertId,
                mensagem: "Cadastro realizado com sucesso."
            });
        })
        .catch(function (erro) {
            if (erro.status === 400) {
                return res.status(400).json({ erro: erro.message });
            }
            console.error("Houve um erro ao realizar o cadastro:", erro);
            res.status(500).json({ erro: "Não foi possível salvar o cadastro no banco de dados." });
        });
}

async function solicitarRecuperacao(req, res) {
    var email = req.body && req.body.email;
    try {
        var mensagem = await recuperacaoSenhaService.solicitar(email);
        return res.status(202).json({ mensagem: mensagem });
    } catch (erro) {
        if (erro.status === 400) return res.status(400).json({ erro: erro.message });
        console.error("Falha ao processar solicitação de recuperação de senha:", erro.message);
        return res.status(500).json({ erro: "Não foi possível processar a solicitação agora." });
    }
}

async function redefinirSenha(req, res) {
    try {
        await recuperacaoSenhaService.redefinir(req.body || {});
        return res.status(200).json({ mensagem: "Senha redefinida com sucesso." });
    } catch (erro) {
        if (erro.status === 400) return res.status(400).json({ erro: erro.message });
        console.error("Falha ao redefinir senha:", erro.message);
        return res.status(500).json({ erro: "Não foi possível redefinir a senha agora." });
    }
}

async function validarTokenRecuperacao(req, res) {
    try {
        var valido = await recuperacaoSenhaService.validarToken(req.body && req.body.token);
        if (!valido) return res.status(400).json({ valido: false, erro: "Link inválido, expirado ou já utilizado. Solicite uma nova recuperação." });
        return res.status(200).json({ valido: true });
    } catch (erro) {
        console.error("Falha ao validar token de recuperação:", erro.message);
        return res.status(500).json({ valido: false, erro: "Não foi possível validar o link agora." });
    }
}

function validarAcesso(req, res) {
    var idUsuario = obterUsuarioAutenticado(req, res);

    if (!idUsuario) {
        return res.status(401).json({ permitido: false, mensagem: "Usuário não autenticado." });
    }

    usuarioModel.verificarPermissao(idUsuario)
        .then(function (resultado) {
            if (resultado.length === 0) {
                return res.status(404).json({ permitido: false, mensagem: "Usuário não encontrado." });
            }

            var usuario = resultado[0];

            if (!cargoPermitido(usuario)) {
                return res.status(403).json({
                    permitido: false,
                    mensagem: "Acesso negado: esta área é restrita aos cargos DATA e ADM."
                });
            }

            res.status(200).json({
                permitido: true,
                mensagem: "Acesso autorizado.",
                idUsuario: usuario.idUsuario,
                nome: usuario.nome,
                idCargo: usuario.idCargo
            });
        })
        .catch(function (erro) {
            console.error("Houve um erro ao validar acesso do usuário no banco:", erro);
            res.status(500).json({ permitido: false, erro: "Não foi possível verificar as permissões do usuário." });
        });
}

module.exports = {
    autenticar,
    obterUsuarioAutenticado,
    cargoPermitido,
    cadastrar,
    validarAcesso,
    solicitarRecuperacao,
    redefinirSenha,
    validarTokenRecuperacao,
    obterPerfil,
    atualizarPerfil,
    alterarSenha,
    excluirConta,
    solicitarAlteracaoEmail,
    reenviarLinkAlteracaoEmail,
    autorizarAlteracaoEmail,
    autorizarAlteracaoEmailPorLink,
    obterAlteracaoEmail,
    reenviarCodigoAlteracaoEmail,
    confirmarAlteracaoEmail
}
