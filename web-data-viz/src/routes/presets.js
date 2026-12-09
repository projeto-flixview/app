var express = require("express");
var router = express.Router();
var presetController = require("../controllers/presetController");
var dashboardAuth = require("../middlewares/dashboardAuth");

function validarDonoPreset(req, res, next) {
    if (Number(req.params.idUsuario) !== req.usuarioAutenticado.idUsuario) {
        return res.status(403).json({ erro: "Acesso negado aos presets de outro usuário." });
    }
    return next();
}

router.use(dashboardAuth);

router.get("/titulos", function (req, res) {
    presetController.listarTitulos(req, res);
});

router.get("/generos", function (req, res) {
    presetController.listarGeneros(req, res);
});

router.get("/usuario/:idUsuario", validarDonoPreset, function (req, res) {
    presetController.listar(req, res);
});

router.post("/usuario/:idUsuario", validarDonoPreset, function (req, res) {
    presetController.cadastrar(req, res);
});

router.put("/usuario/:idUsuario/:idPreset", validarDonoPreset, function (req, res) {
    presetController.atualizar(req, res);
});

router.delete("/usuario/:idUsuario/:idPreset", validarDonoPreset, function (req, res) {
    presetController.deletar(req, res);
});

module.exports = router;
