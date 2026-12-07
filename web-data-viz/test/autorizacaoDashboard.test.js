var test = require("node:test");
var assert = require("node:assert/strict");
var usuarioModel = require("../src/models/usuarioModel");
var usuarioController = require("../src/controllers/usuarioController");
var dashboardAuth = require("../src/middlewares/dashboardAuth");

var obterPerfilReal = usuarioModel.obterPerfil;
var verificarPermissaoReal = usuarioModel.verificarPermissao;

test.afterEach(function () {
    usuarioModel.obterPerfil = obterPerfilReal;
    usuarioModel.verificarPermissao = verificarPermissaoReal;
});

function respostaMock() {
    return {
        status: function (codigo) { this.statusCode = codigo; return this; },
        json: function (corpo) { this.body = corpo; return this; }
    };
}

var segredoTeste = "teste-autorizacao-dashboard";
process.env.SESSION_SECRET = segredoTeste;

function tokenPara(idUsuario) {
    var crypto = require("crypto");
    var payload = Buffer.from(JSON.stringify({ idUsuario: idUsuario, exp: Date.now() + 60000 })).toString("base64url");
    var assinatura = crypto.createHmac("sha256", segredoTeste).update(payload).digest("base64url");
    return payload + "." + assinatura;
}
["DATA0001", "ADM0001"].forEach(function (idCargo) {
    test("autoriza " + idCargo + " no endpoint e no middleware da Dashboard", async function () {
        var usuario = { idUsuario: 8, nome: "Analista", idCargo: idCargo };
        usuarioModel.verificarPermissao = async function () { return [usuario]; };
        usuarioModel.obterPerfil = async function () { return [usuario]; };

        var resEndpoint = respostaMock();
        await usuarioController.validarAcesso({
            headers: { authorization: "Bearer " + tokenPara(8) }, body: { idUsuarioServer: 99 }
        }, resEndpoint);
        assert.equal(resEndpoint.statusCode, 200);
        assert.equal(resEndpoint.body.idCargo, idCargo);

        var seguiu = false;
        await dashboardAuth({ headers: { authorization: "Bearer " + tokenPara(8) } }, respostaMock(), function () { seguiu = true; });
        assert.equal(seguiu, true);
    });
});

test("nega USER0001 no endpoint e no middleware da Dashboard", async function () {
    var usuario = { idUsuario: 8, nome: "Usuário", idCargo: "USER0001" };
    usuarioModel.verificarPermissao = async function () { return [usuario]; };
    usuarioModel.obterPerfil = async function () { return [usuario]; };

    var resEndpoint = respostaMock();
    await usuarioController.validarAcesso({ headers: { authorization: "Bearer " + tokenPara(8) } }, resEndpoint);
    assert.equal(resEndpoint.statusCode, 403);
    assert.equal(resEndpoint.body.permitido, false);

    var resMiddleware = respostaMock();
    var seguiu = false;
    await dashboardAuth({ headers: { authorization: "Bearer " + tokenPara(8) } }, resMiddleware, function () { seguiu = true; });
    assert.equal(seguiu, false);
    assert.equal(resMiddleware.statusCode, 403);
});

test("rejeita validação de Dashboard sem token, mesmo com cargo no corpo", async function () {
    var res = respostaMock();
    usuarioModel.verificarPermissao = async function () { throw new Error("não deve consultar"); };
    usuarioController.validarAcesso({ headers: {}, body: { idUsuarioServer: 8, idCargoServer: "DATA0001" } }, res);
    assert.equal(res.statusCode, 401);
});
