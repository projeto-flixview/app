var express = require("express");
var router = express.Router();
var dashboardAuth = require("../middlewares/dashboardAuth");
var dashboardController = require("../controllers/dashboardController");

router.post("/notificacoes/eventos", dashboardController.receberEventoNotificacao);
router.use(dashboardAuth);
router.get("/notificacoes/preferencias", dashboardController.preferenciasNotificacao);
router.put("/notificacoes/preferencias", dashboardController.atualizarPreferenciasNotificacao);
router.get("/filtros", dashboardController.opcoes);
router.post("/analytics", dashboardController.analisar);
router.get("/reviews", dashboardController.reviews);
router.get("/busca", dashboardController.buscar);
router.post("/insights/identificar", dashboardController.identificarInsights);
router.get("/insights/historico", dashboardController.historico);

module.exports = router;
