var usuarioController = require("../controllers/usuarioController");
var usuarioModel = require("../models/usuarioModel");

async function dashboardAuth(req, res, next) {
    var idUsuario = usuarioController.obterUsuarioAutenticado(req, res);
    if (!idUsuario) return;
    try {
        var usuarios = await usuarioModel.obterPerfil(idUsuario);
        if (!usuarios.length) return res.status(401).json({ erro: "Usuário autenticado não encontrado." });
        var usuario = usuarios[0];
        if (!usuarioController.cargoPermitido(usuario)) {
            return res.status(403).json({ erro: "A Dashboard é restrita aos cargos DATA e ADM." });
        }
        req.usuarioAutenticado = usuario;
        return next();
    } catch (erro) {
        console.error("Falha ao autorizar o acesso à Dashboard:", erro);
        return res.status(500).json({ erro: "Não foi possível validar o acesso à Dashboard." });
    }
}

module.exports = dashboardAuth;
