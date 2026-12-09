var express = require("express");
var router = express.Router();

var usuarioController = require("../controllers/usuarioController");

router.post("/cadastrar", function (req, res) {
    usuarioController.cadastrar(req, res);
});

router.post("/autenticar", function (req, res) {
    usuarioController.autenticar(req, res);
});

router.post("/validar-acesso", function (req, res) {
    usuarioController.validarAcesso(req, res);
});

router.post("/solicitar-recuperacao", function (req, res) {
    usuarioController.solicitarRecuperacao(req, res);
});

router.post("/redefinir-senha", function (req, res) {
    usuarioController.redefinirSenha(req, res);
});

router.post("/validar-token-recuperacao", function (req, res) {
    usuarioController.validarTokenRecuperacao(req, res);
});

router.get("/me", usuarioController.obterPerfil);
router.patch("/me", usuarioController.atualizarPerfil);
router.post("/me/senha", usuarioController.alterarSenha);
router.post("/me/senha/confirmar", usuarioController.confirmarAlteracaoSenha);
router.post("/me/senha/reenviar-codigo", usuarioController.reenviarCodigoAlteracaoSenha);
router.delete("/me", usuarioController.excluirConta);
router.post("/me/email", usuarioController.solicitarAlteracaoEmail);
router.post("/me/email/reenviar-link", usuarioController.reenviarLinkAlteracaoEmail);
router.get("/me/email", usuarioController.obterAlteracaoEmail);
router.post("/email/autorizar", usuarioController.autorizarAlteracaoEmail);
router.get("/email/autorizar/:token", usuarioController.autorizarAlteracaoEmailPorLink);
router.post("/me/email/reenviar-codigo", usuarioController.reenviarCodigoAlteracaoEmail);
router.post("/me/email/confirmar", usuarioController.confirmarAlteracaoEmail);

module.exports = router;
