var PDFDocument = require("pdfkit");

function texto(valor, fallback) {
    if (valor === null || valor === undefined || valor === "") return fallback || "N\u00e3o informado";
    return String(valor);
}

function formatarNumero(valor, casas) {
    if (valor === null || valor === undefined || !Number.isFinite(Number(valor))) return "N\u00e3o dispon\u00edvel";
    return Number(valor).toFixed(casas);
}

function adicionarLinha(doc, rotulo, valor) {
    doc.font("Helvetica-Bold").text(rotulo + ": ", { continued: true });
    doc.font("Helvetica").text(texto(valor));
}

function criarSnapshot(resultado, nomeRelatorio, descricao, dataGeracao) {
    return {
        nome: nomeRelatorio,
        descricao: descricao || null,
        dataGeracao: dataGeracao.toISOString(),
        indicadores: resultado.indicadores,
        porGenero: resultado.porGenero,
        insights: resultado.insights
    };
}

function gerar(snapshot) {
    return new Promise(function (resolve, reject) {
        var doc = new PDFDocument({ size: "A4", margin: 48, bufferPages: true, compress: false });
        var partes = [];
        var finalizado = false;

        doc.on("data", function (parte) { partes.push(parte); });
        doc.on("error", function (erro) {
            if (finalizado) return;
            finalizado = true;
            reject(erro);
        });
        doc.on("end", function () {
            if (finalizado) return;
            finalizado = true;
            resolve(Buffer.concat(partes));
        });

        try {
            var dataGeracao = new Date(snapshot && snapshot.dataGeracao);
            if (!snapshot || !Number.isFinite(dataGeracao.getTime()) || !snapshot.indicadores ||
                !Array.isArray(snapshot.porGenero) || !Array.isArray(snapshot.insights)) {
                throw new Error("Snapshot do relat\u00f3rio inv\u00e1lido.");
            }
            doc.font("Helvetica-Bold").fontSize(20).text("Relat\u00f3rio da Dashboard FlixView");
            doc.moveDown(0.4);
            doc.font("Helvetica").fontSize(10).fillColor("#555555")
                .text("Gerado em " + dataGeracao.toLocaleString("pt-BR", {
                    timeZone: "America/Sao_Paulo"
                }));
            doc.fillColor("#000000").moveDown();
            doc.font("Helvetica-Bold").fontSize(14).text(texto(snapshot.nome), { width: 500 });
            doc.moveDown();

            doc.font("Helvetica-Bold").fontSize(13).text("Indicadores gerais");
            doc.moveDown(0.3);
            doc.font("Helvetica").fontSize(10);
            adicionarLinha(doc, "T\u00edtulos no recorte", snapshot.indicadores.quantidadeTitulos);
            adicionarLinha(doc, "Nota m\u00e9dia", formatarNumero(snapshot.indicadores.notaMedia, 2));
            adicionarLinha(doc, "Popularidade m\u00e9dia", formatarNumero(snapshot.indicadores.popularidadeMedia, 2));
            adicionarLinha(doc, "Total de avalia\u00e7\u00f5es", snapshot.indicadores.totalAvaliacoes);
            doc.moveDown();

            doc.font("Helvetica-Bold").fontSize(13).text("Distribui\u00e7\u00e3o por g\u00eanero");
            doc.moveDown(0.3);
            if (!snapshot.porGenero.length) {
                doc.font("Helvetica").fontSize(10).text("N\u00e3o h\u00e1 dados de g\u00eanero para o recorte analisado.");
            } else {
                snapshot.porGenero.forEach(function (genero) {
                    doc.font("Helvetica").fontSize(10).text(
                        texto(genero.genero) + " - " + genero.quantidadeTitulos + " t\u00edtulo(s), m\u00e9dia de avalia\u00e7\u00e3o " +
                        formatarNumero(genero.mediaAvaliacao, 2)
                    );
                });
            }
            doc.moveDown();

            doc.font("Helvetica-Bold").fontSize(13).text("Insights identificados");
            doc.moveDown(0.3);
            if (!snapshot.insights.length) {
                doc.font("Helvetica").fontSize(10).text("Nenhum insight foi identificado para o recorte analisado.");
            } else {
                snapshot.insights.forEach(function (insight) {
                    doc.font("Helvetica-Bold").fontSize(10).text(texto(insight.titulo));
                    doc.font("Helvetica").fontSize(9).text(texto(insight.descricao));
                    doc.moveDown(0.4);
                });
            }
            doc.end();
        } catch (erro) {
            if (!finalizado) {
                finalizado = true;
                reject(erro);
                doc.destroy();
            }
        }
    });
}

module.exports = { criarSnapshot: criarSnapshot, gerar: gerar };
