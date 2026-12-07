
var detalhesTituloModel = require("../models/detalhesTituloModel");

function buscarPorId(req, res) {

    var idTitulo = req.params.id;

    detalhesTituloModel.buscarPorId(idTitulo)
        .then(function (resultado) {

            if (resultado.length === 0) {
                res.status(404).json({
                    mensagem: "Título não encontrado."
                });
                return;
            }

            res.status(200).json(resultado[0]);

        })
        .catch(function (erro) {
            console.log(erro);
            res.status(500).json(erro);
        });
}

function buscarReviews(req, res) {

    var idTitulo = req.params.id;

    detalhesTituloModel.buscarReviews(idTitulo)
        .then(function (resultado) {

            res.status(200).json(resultado);

        })
        .catch(function (erro) {

            console.log(erro);
            res.status(500).json(erro);

        });
}

function buscarSemelhantes(req, res) {

    var idTitulo = req.params.id;

    detalhesTituloModel.buscarSemelhantes(idTitulo)
        .then(function (resultado) {
            res.status(200).json(resultado);
        })
        .catch(function (erro) {
            console.log(erro);
            res.status(500).json(erro);
        });
}


module.exports = {
    buscarPorId,
    buscarReviews,
    buscarSemelhantes
};