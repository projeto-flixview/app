
var express = require("express");
var router = express.Router();

var detalhesTituloController = require("../controllers/detalhesTituloController");

router.get("/:id", function (req, res) {
    detalhesTituloController.buscarPorId(req, res);
});

router.get("/:id/reviews", function (req, res) {
    detalhesTituloController.buscarReviews(req, res);
});

router.get("/:id/semelhantes", function (req, res) {
    detalhesTituloController.buscarSemelhantes(req, res);
});

module.exports = router;
