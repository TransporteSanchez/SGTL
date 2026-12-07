(function () {
    'use strict';

    var TITULOS = { FAC: 'FACTURA', REC: 'RECIBO', NC: 'NOTA DE CRÉDITO', ND: 'NOTA DE DÉBITO' };
    var ARCHIVOS = { FAC: 'Factura', REC: 'Recibo', NC: 'Nota_de_Credito', ND: 'Nota_de_Debito' };

    function texto(valor) { return valor == null || valor === '' ? '-' : String(valor); }
    function fecha(valor) { return texto(SGTL.fecha(valor)); }
    function dinero(valor) { return '$ ' + Number(valor || 0).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
    function mayusculaInicial(valor) {
        var limpio = String(valor == null ? '' : valor).trim();
        return limpio && limpio.charAt(0).toUpperCase() + limpio.slice(1).toLowerCase();
    }

    function titulo(comprobante) {
        return TITULOS[comprobante.Tipo] || String(comprobante.TipoDescripcion || '').trim().toLocaleUpperCase('es-AR');
    }

    function nombreArchivo(comprobante) {
        var nombre = ARCHIVOS[comprobante.Tipo] || String(comprobante.TipoDescripcion || '').trim().normalize('NFD')
            .replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/gi, '_').replace(/^_+|_+$/g, '');
        return nombre + '_' + texto(comprobante.Numero).replace(/[^a-z0-9_-]/gi, '_') + '.pdf';
    }

    function proformasIncluidas(comprobante) {
        var numeros = (comprobante.Proformas || []).map(function (p) { return p.Numero; }).filter(Boolean);
        return numeros.length || !comprobante.ProformaNumero ? numeros : [comprobante.ProformaNumero];
    }

    function construir(c, empresa) {
        var doc = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4' });
        var ancho = doc.internal.pageSize.getWidth(), alto = doc.internal.pageSize.getHeight();
        var margen = 9, anchoUtil = ancho - margen * 2, mitad = ancho / 2, y = margen;

        function trazo() { doc.setTextColor(20); doc.setDrawColor(25); doc.setLineWidth(0.35); }
        function letra(estilo, tamanio, color) { doc.setFont('helvetica', estilo); doc.setFontSize(tamanio); doc.setTextColor(color == null ? 20 : color); }
        function renglon(valor, anchoMaximo) { return doc.splitTextToSize(String(valor), anchoMaximo)[0] || ''; }
        function nuevaPaginaSiHaceFalta(espacio) { if (y + espacio > alto - 31) { doc.addPage(); y = margen; } }
        function dato(etiqueta, valor, x, renglonY) {
            letra('bold', 7.5);
            doc.text(etiqueta, x, renglonY);
            var anchoEtiqueta = doc.getTextWidth(etiqueta);
            letra('normal', 7.5);
            doc.text(texto(valor), x + anchoEtiqueta + 1, renglonY);
        }
        function recuadro(tituloRecuadro, lineas) {
            var cuerpo = doc.splitTextToSize(lineas.join('\n'), anchoUtil - 6);
            var altoRecuadro = Math.max(13, 8 + cuerpo.length * 3.5);
            nuevaPaginaSiHaceFalta(altoRecuadro + 4);
            trazo();
            doc.rect(margen, y, anchoUtil, altoRecuadro);
            doc.setFillColor(245);
            doc.rect(margen, y, anchoUtil, 5, 'F');
            letra('bold', 7.5);
            doc.text(tituloRecuadro, margen + 3, y + 3.5);
            letra('normal', 7.5);
            doc.text(cuerpo, margen + 3, y + 9);
            y += altoRecuadro + 5;
        }

        trazo();
        doc.rect(margen, y, anchoUtil, 44);
        doc.line(mitad, y, mitad, y + 44);
        doc.setFillColor(255);
        doc.rect(mitad - 8, y, 16, 22, 'FD');
        letra('bold', 24);
        doc.text('I', mitad, y + 11, { align: 'center' });
        doc.setFontSize(6.5);
        doc.text('INTERNO', mitad, y + 16, { align: 'center' });
        letra('normal', 5.2);
        doc.text('SIN VALIDEZ', mitad, y + 18.6, { align: 'center' });
        doc.text('FISCAL', mitad, y + 20.8, { align: 'center' });

        var nombreX = margen + 4, limite = mitad - 10, lineas = empresa.lineas.slice();
        if (empresa.logo) {
            var medida = SGTLEmpresa.medidaLogo(empresa.logo, 31, 14);
            try { doc.addImage(empresa.logo.datos, 'PNG', nombreX, y + 5 + (14 - medida.alto) / 2, medida.ancho, medida.alto); nombreX += medida.ancho + 4; } catch (e) { }
        }
        var tamanio = 13;
        letra('bold', tamanio);
        while (tamanio > 9 && doc.getTextWidth(empresa.nombre) > limite - nombreX) doc.setFontSize(tamanio -= 0.5);
        doc.text(renglon(empresa.nombre, limite - nombreX), nombreX, y + 12);
        letra('normal', 7.5, 90);
        if (empresa.nombre !== empresa.razonSocial) doc.text(renglon(lineas.shift(), limite - nombreX), nombreX, y + 17);
        lineas.slice(0, 3).forEach(function (linea, i) { doc.text(renglon(linea, limite - margen - 4), margen + 4, y + 23.5 + i * 3.6); });
        letra('bold', 7.2);
        doc.setTextColor(155, 0, 0);
        doc.text('NO VÁLIDO COMO COMPROBANTE FISCAL', margen + 4, y + 35);
        letra('normal', 6.8, 90);
        doc.text('Emitido por el sistema de gestión.', margen + 4, y + 40);

        var derechaX = mitad + 10, nombreTitulo = titulo(c);
        letra('bold', nombreTitulo.length > 16 ? 12.5 : 15);
        doc.text(nombreTitulo, derechaX, y + 11);
        doc.setFontSize(10);
        doc.text(texto(c.Numero), derechaX, y + 19);
        letra('normal', 8);
        doc.text('Fecha de emisión: ' + fecha(c.FechaEmision), derechaX, y + 27);
        if (c.FechaVencimiento) doc.text('Fecha de vencimiento: ' + fecha(c.FechaVencimiento), derechaX, y + 33);
        letra('bold', 6.8);
        doc.setTextColor(155, 0, 0);
        doc.text('DOCUMENTO DE USO INTERNO', derechaX, y + 40);
        y += 47;

        trazo();
        doc.rect(margen, y, anchoUtil, 33);
        doc.setFillColor(245);
        doc.rect(margen, y, anchoUtil, 6, 'F');
        letra('bold', 8);
        doc.text('RECEPTOR / CLIENTE', margen + 3, y + 4);
        var clienteX = margen + 3, clienteDerechaX = mitad + 4;
        dato('Nombre: ', c.RazonSocial, clienteX, y + 12);
        dato('CUIT: ', SGTLEmpresa.cuitConGuiones(c.CUIT), clienteDerechaX, y + 12);
        letra('bold', 7.5);
        doc.text('Domicilio: ', clienteX, y + 18);
        letra('normal', 7.5);
        doc.text(doc.splitTextToSize(texto(c.Domicilio), 78).slice(0, 2), clienteX + 16, y + 18);
        dato('Condición fiscal: ', mayusculaInicial(c.CondicionFiscal), clienteDerechaX, y + 20);
        dato('Condición de venta: ', c.CondicionComercial, clienteDerechaX, y + 26);
        y += 37;

        var cancelados = c.ComprobantesCancelados || [];
        if (cancelados.length || c.ComprobanteReferenciaNumero) {
            recuadro('COMPROBANTES RELACIONADOS / IMPUTADOS', cancelados.length
                ? cancelados.map(function (x) { return texto(x.Numero) + ' - ' + fecha(x.FechaEmision) + ' - Importe aplicado: ' + dinero(x.ImporteAplicado); })
                : ['Comprobante relacionado: ' + c.ComprobanteReferenciaNumero]);
        }

        var proformas = proformasIncluidas(c);
        if (c.Tipo === 'FAC' || proformas.length) {
            recuadro('PROFORMAS INCLUIDAS', proformas.length ? proformas : ['Sin proformas asociadas.']);
        } else {
            var filas = (c.Detalle || []).map(function (d) {
                return [texto(d.Codigo), texto(d.Concepto) + (d.Descripcion ? '\n' + d.Descripcion : '') + (d.Unidad ? '\nUnidad: ' + d.Unidad : ''),
                    Number(d.Cantidad || 0).toLocaleString('es-AR', { maximumFractionDigits: 2 }), dinero(d.PrecioUnitario), dinero(d.Total)];
            });
            doc.autoTable({
                head: [['Código', 'Descripción', 'Cantidad', 'P. unitario', 'Importe']],
                body: filas.length ? filas : [['', texto(c.Concepto), '1', dinero(c.Neto), dinero(c.Total)]],
                startY: y,
                margin: { left: margen, right: margen, bottom: 34 },
                theme: 'grid',
                styles: { fontSize: 8, cellPadding: 1.6, overflow: 'linebreak', lineColor: [70, 70, 70], lineWidth: 0.15 },
                headStyles: { fillColor: [235, 235, 235], textColor: [15, 15, 15], halign: 'center', fontStyle: 'bold', lineColor: [45, 45, 45] },
                columnStyles: {
                    0: { cellWidth: 23 }, 1: { cellWidth: 'auto' }, 2: { halign: 'right', cellWidth: 22 },
                    3: { halign: 'right', cellWidth: 31 }, 4: { halign: 'right', cellWidth: 31 }
                }
            });
            y = doc.lastAutoTable.finalY + 5;
        }

        if (c.Observaciones) recuadro('OBSERVACIONES', [c.Observaciones]);

        var totales = [['Subtotal', c.Subtotal], ['Descuento', c.Descuentos], ['Neto', c.Neto], ['IVA', c.IVA], ['Otros impuestos', c.OtrosImpuestos]];
        var altoTotales = 14 + totales.length * 5, anchoTotales = 76, totalesX = ancho - margen - anchoTotales;
        nuevaPaginaSiHaceFalta(altoTotales + 3);
        y = Math.max(y, alto - 76);
        trazo();
        doc.rect(totalesX, y, anchoTotales, altoTotales);
        letra('normal', 8);
        var totalY = y + 6;
        totales.forEach(function (fila) {
            doc.text(fila[0] + ':', totalesX + 4, totalY);
            doc.text(dinero(fila[1]), totalesX + anchoTotales - 4, totalY, { align: 'right' });
            totalY += 5;
        });
        doc.setDrawColor(45);
        doc.line(totalesX + 3, totalY - 2, totalesX + anchoTotales - 3, totalY - 2);
        letra('bold', 10);
        doc.text('TOTAL:', totalesX + 4, totalY + 4);
        doc.text(dinero(c.Total), totalesX + anchoTotales - 4, totalY + 4, { align: 'right' });

        trazo();
        doc.rect(margen, y, totalesX - margen - 4, 25);
        letra('bold', 7.5);
        doc.text('ESTADO DEL COMPROBANTE', margen + 3, y + 6);
        letra('normal', 8);
        doc.text('Documental: ' + texto(c.EstadoDocumental), margen + 3, y + 12);
        doc.text('Financiero: ' + texto(c.EstadoFinanciero), margen + 3, y + 17);
        doc.text('Aplicado: ' + dinero(c.ImporteAplicado), margen + 3, y + 22);
        doc.text('Saldo pendiente: ' + dinero(c.SaldoPendiente), totalesX - 7, y + 22, { align: 'right' });

        var generado = SGTL.fecha(new Date(), { hora: true }) + ' - Usuario: ' + texto(localStorage.getItem('username'));
        var paginas = doc.getNumberOfPages();
        for (var pagina = 1; pagina <= paginas; pagina++) {
            doc.setPage(pagina);
            var pieY = alto - 24;
            trazo();
            doc.rect(margen, pieY, anchoUtil, 15);
            letra('bold', 8);
            doc.setTextColor(150, 0, 0);
            doc.text('DOCUMENTO INTERNO - SIN VALIDEZ FISCAL', mitad, pieY + 5, { align: 'center' });
            letra('normal', 6.8, 90);
            doc.text('No habilita crédito fiscal ni constituye un comprobante fiscal.', mitad, pieY + 9, { align: 'center' });
            doc.text('Generado: ' + generado, margen + 3, pieY + 13);
            doc.text('Página ' + pagina + ' de ' + paginas, ancho - margen - 3, pieY + 13, { align: 'right' });
        }
        return doc;
    }

    function obtener(id) {
        return fetch(SGTL.api + '/comprobantes/' + encodeURIComponent(id), { headers: SGTL.encabezados() }).then(function (respuesta) {
            return respuesta.json().catch(function () { return {}; }).then(function (datos) {
                if (!respuesta.ok) throw { mensajeUsuario: datos.error || 'No se pudo obtener el comprobante.' };
                return datos;
            });
        }, function () { throw { mensajeUsuario: 'No se pudo conectar con el servidor. Revisá la conexión y probá de nuevo.' }; });
    }

    function preparar(id) {
        if (!window.jspdf) return Promise.reject({ mensajeUsuario: 'No se pudo cargar el generador de PDF. Recargá la pantalla.' });
        return obtener(id).then(function (c) {
            if (!titulo(c)) throw { mensajeUsuario: 'El comprobante seleccionado no se puede imprimir.' };
            return SGTLEmpresa.obtener(c.FechaEmision).then(function (empresa) {
                return { doc: construir(c, empresa), nombre: nombreArchivo(c), titulo: mayusculaInicial(titulo(c)) + ' ' + texto(c.Numero) };
            }, function (error) { throw { mensajeUsuario: error.message }; });
        });
    }

    function textoError(error) {
        return (error && error.mensajeUsuario) || 'No se pudo generar el PDF del comprobante. Probá de nuevo.';
    }

    window.verComprobantePDF = function (id) {
        SGTL.verPdf({
            titulo: 'Ver PDF del comprobante',
            preparar: function () {
                return preparar(id).then(function (r) {
                    return { blob: r.doc.output('blob'), nombre: r.nombre, titulo: 'Ver PDF de ' + r.titulo };
                }, function (error) { throw { mensajeUsuario: textoError(error) }; });
            }
        });
    };
    window.descargarComprobantePDF = function (id) {
        preparar(id).then(function (r) { r.doc.save(r.nombre); }, function (error) { SGTL.toastError(textoError(error)); });
    };
    window.generarComprobantePDFParaEmail = function (id) {
        return preparar(id).then(function (r) { return r.doc.output('datauristring').split(',')[1]; },
            function (error) { throw { mensajeUsuario: textoError(error) }; });
    };
    window.descargarFacturaPDF = window.descargarComprobantePDF;
    window.imprimirFacturaPDF = window.verComprobantePDF;
})();
