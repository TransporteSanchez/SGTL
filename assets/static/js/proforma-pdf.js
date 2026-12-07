(function () {
    function money(n) { n = Number(n) || 0; return '$ ' + n.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
    function fdate(iso) { if (!iso) return ''; var d = new Date(iso); if (isNaN(d)) return ''; return ('0' + d.getDate()).slice(-2) + '/' + ('0' + (d.getMonth() + 1)).slice(-2) + '/' + d.getFullYear(); }
    function txt(v) { return (v == null || v === '') ? '-' : String(v); }

    function getJsPDF() { return (window.jspdf && window.jspdf.jsPDF) ? window.jspdf.jsPDF : (window.jsPDF || null); }

    function construir(p, empresa) {
        var JsPDF = getJsPDF();
        var doc = new JsPDF({ unit: 'mm', format: 'a4' });
        var W = doc.internal.pageSize.getWidth();
        var H = doc.internal.pageSize.getHeight();
        var M = 20;
        var y = M;
        var esPlataforma = p.Tipo_Proforma === 'Plataforma', plataforma = p.Plataforma || 'la plataforma';

        var nombreX = M, anchoNombre = W - 2 * M - 66;
        if (empresa.logo) {
            var medida = SGTLEmpresa.medidaLogo(empresa.logo, 45, 18);
            try { doc.addImage(empresa.logo.datos, 'PNG', M, y, medida.ancho, medida.alto); nombreX += medida.ancho + 5; anchoNombre -= medida.ancho + 5; } catch (e) { }
        }
        var tamanio = 16, emp = empresa.lineas.slice();
        doc.setFont('helvetica', 'bold'); doc.setFontSize(tamanio); doc.setTextColor(20);
        while (tamanio > 10 && doc.getTextWidth(empresa.nombre) > anchoNombre) doc.setFontSize(tamanio -= 0.5);
        doc.text(doc.splitTextToSize(empresa.nombre, anchoNombre)[0], nombreX, y + 8);
        if (empresa.nombre !== empresa.razonSocial) {
            doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(90);
            doc.text(doc.splitTextToSize(emp.shift(), anchoNombre), nombreX, y + 13.5);
        }
        var bx = W - M - 60, by = y, bw = 60, bh = 26;
        doc.setDrawColor(180); doc.setLineWidth(0.3); doc.roundedRect(bx, by, bw, bh, 2, 2);
        doc.setFont('helvetica', 'bold'); doc.setFontSize(14); doc.setTextColor(20);
        doc.text('PROFORMA', bx + bw / 2, by + 8, { align: 'center' });
        doc.setFont('helvetica', 'normal'); doc.setFontSize(9);
        doc.text('N°: ' + txt(p.Numero || (esPlataforma ? 'Borrador' : '')), bx + 3, by + 15);
        doc.text('Fecha: ' + txt(fdate(p.FechaEmision)), bx + 3, by + 20);
        doc.text('Estado: ' + txt(p.Estado), bx + 3, by + 25);

        y += 30;
        doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(80);
        emp.forEach(function (linea) { doc.text(linea, M, y); y += 4; });
        y += 2;

        doc.setDrawColor(200); doc.setFillColor(247, 248, 250);
        var chY = y, chH = 30;
        doc.roundedRect(M, chY, W - 2 * M, chH, 2, 2, 'FD');
        doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(40);
        doc.text('CLIENTE', M + 3, chY + 5);
        doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(60);
        var colA = M + 3, colB = W / 2 + 5, ry = chY + 11;
        doc.text('Razón social: ' + txt(p.Cli_RazonSocial), colA, ry);
        doc.text('CUIT: ' + txt(SGTLEmpresa.cuitConGuiones(p.Cli_CUIT)), colB, ry);
        doc.text('Cond. IVA: ' + txt(p.Cli_CondIVA), colA, ry + 5);
        doc.text('Dirección: ' + txt(p.Cli_Direccion), colB, ry + 5);
        var provincia = String(p.Cli_Provincia || '').toLowerCase() !== String(p.Cli_Ciudad || '').toLowerCase() ? p.Cli_Provincia : '';
        doc.text('Ciudad: ' + txt([p.Cli_Ciudad, provincia].filter(Boolean).join(', ') + (p.Cli_CP ? ' (CP ' + p.Cli_CP + ')' : '')), colA, ry + 10);
        doc.text('Tel: ' + txt(p.Cli_Telefono), colB, ry + 10);
        doc.text('E-mail: ' + txt(p.Cli_Email), colA, ry + 15);
        y = chY + chH + 5;

        doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(40);
        doc.text(esPlataforma ? 'PROFORMA DE ' + plataforma.toUpperCase() : 'DATOS DEL SERVICIO', M, y); y += 5;
        doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(60);
        if (esPlataforma) {
            doc.text('N° de proforma en ' + plataforma + ': ' + txt(p.Plataforma_Numero), colA, y);
            doc.text('Período: ' + txt(fdate(p.FechaDesde)) + ' al ' + txt(fdate(p.FechaHasta)), colB, y); y += 6;
        } else {
            doc.text('Origen: ' + txt(p.Origen), colA, y); doc.text('Destino: ' + txt(p.Destino), colB, y); y += 5;
            doc.text('Tipo de carga: ' + txt(p.TipoCarga), colA, y); doc.text('Peso / Volumen: ' + txt([p.Peso, p.Volumen].filter(Boolean).join(' / ')), colB, y); y += 5;
            doc.text('Fecha de carga: ' + txt(fdate(p.FechaCarga)), colA, y); doc.text('Entrega estimada: ' + txt(fdate(p.FechaEntrega)), colB, y); y += 6;
        }

        var filas = (p.Detalle || []).map(function (l) {
            return [ (l.Cantidad != null ? l.Cantidad : ''), txt(l.Codigo), txt(l.Concepto) + (l.Descripcion ? ('\n' + l.Descripcion) : ''),
                money(l.PrecioUnitario), (Number(l.DescuentoPct) || 0) + '%', (Number(l.IvaPct) || 0) + '%', money(l.Subtotal) ];
        });
        doc.autoTable({
            head: [['Cant.', 'Código', 'Descripción', 'P. Unit.', 'Desc.', 'IVA', 'Subtotal']],
            body: filas.length ? filas : [['', '', 'Sin conceptos', '', '', '', '']],
            startY: y,
            margin: { left: M, right: M, bottom: 28 },
            styles: { fontSize: 8, cellPadding: 1.6, overflow: 'linebreak' },
            headStyles: { fillColor: [33, 37, 41], textColor: 255, halign: 'center' },
            columnStyles: {
                0: { halign: 'right', cellWidth: 14 }, 1: { cellWidth: 20 }, 2: { cellWidth: 'auto' },
                3: { halign: 'right', cellWidth: 24 }, 4: { halign: 'right', cellWidth: 16 },
                5: { halign: 'right', cellWidth: 14 }, 6: { halign: 'right', cellWidth: 26 }
            }
        });

        y = doc.lastAutoTable.finalY + 6;
        function saltoSiHaceFalta(alto) { if (y + alto > H - 28) { doc.addPage(); y = M; } }

        saltoSiHaceFalta(46);
        var tx = W - M - 70, tw = 70;
        function fila(l, v, bold) {
            doc.setFont('helvetica', bold ? 'bold' : 'normal'); doc.setFontSize(bold ? 11 : 9); doc.setTextColor(bold ? 20 : 60);
            doc.text(l, tx, y); doc.text(v, tx + tw, y, { align: 'right' }); y += bold ? 7 : 5;
        }
        fila('Subtotal', money(p.Subtotal));
        fila('Descuentos', money(p.Descuentos));
        fila('Subtotal neto', money(p.SubtotalNeto));
        fila('IVA', money(p.IVA));
        fila('Otros impuestos', money(p.OtrosImpuestos));
        doc.setDrawColor(180); doc.line(tx, y - 2, tx + tw, y - 2); y += 2;
        fila('TOTAL GENERAL', money(p.TotalGeneral), true);
        y += 4;

        var cond = [];
        if (p.FormaPago) cond.push('Forma de pago: ' + p.FormaPago);
        if (p.PlazoPago) cond.push('Plazo de pago: ' + p.PlazoPago);
        if (p.Validez) cond.push('Validez: ' + p.Validez);
        if (cond.length) {
            saltoSiHaceFalta(8 + cond.length * 4);
            doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(40);
            doc.text('CONDICIONES COMERCIALES', M, y); y += 5;
            doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(60);
            cond.forEach(function (c) { var ls = doc.splitTextToSize(c, W - 2 * M); saltoSiHaceFalta(ls.length * 4); doc.text(ls, M, y); y += ls.length * 4 + 1; });
            y += 2;
        }
        var observaciones = p.Observaciones || [p.ObsComerciales, p.CondParticulares].filter(Boolean).join('\n');
        if (observaciones) {
            var obs = doc.splitTextToSize(observaciones, W - 2 * M);
            saltoSiHaceFalta(8 + obs.length * 4);
            doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(40);
            doc.text('OBSERVACIONES', M, y); y += 5;
            doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(60);
            doc.text(obs, M, y); y += obs.length * 4;
        }

        var usuario = null; try { usuario = localStorage.getItem('username'); } catch (e) { }
        var ahora = new Date();
        var emitido = ('0' + ahora.getDate()).slice(-2) + '/' + ('0' + (ahora.getMonth() + 1)).slice(-2) + '/' + ahora.getFullYear() +
            ' ' + ('0' + ahora.getHours()).slice(-2) + ':' + ('0' + ahora.getMinutes()).slice(-2);
        var total = doc.getNumberOfPages();
        for (var i = 1; i <= total; i++) {
            doc.setPage(i);
            var fy = H - 20;
            doc.setDrawColor(200); doc.line(M, fy, W - M, fy);
            doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(150, 0, 0);
            doc.text('DOCUMENTO SIN VALIDEZ FISCAL', W / 2, fy + 5, { align: 'center' });
            doc.setFont('helvetica', 'normal'); doc.setFontSize(6.8); doc.setTextColor(110);
            doc.text('Esta proforma constituye únicamente un documento comercial y no reemplaza una factura emitida conforme a la normativa vigente de ARCA.',
                W / 2, fy + 9, { align: 'center', maxWidth: W - 2 * M });
            doc.text('Emitido: ' + emitido + '   ·   Usuario: ' + txt(usuario), M, fy + 15);
            doc.text('Página ' + i + ' de ' + total, W - M, fy + 15, { align: 'right' });
        }
        return doc;
    }

    function lineaDetalle(codigo, concepto, descripcion, precio) {
        return { Cantidad: 1, Codigo: codigo, Concepto: concepto, Descripcion: descripcion, PrecioUnitario: precio, DescuentoPct: 0, IvaPct: 21, Subtotal: precio };
    }

    function obtener(ruta, porDefecto) {
        return fetch(SGTL.api + ruta, { headers: SGTL.encabezados() }).then(function (respuesta) {
            return respuesta.json().catch(function () { return {}; }).then(function (datos) {
                if (!respuesta.ok) throw { mensajeUsuario: SGTL.mensajeError({ status: respuesta.status, responseJSON: datos }, porDefecto) };
                return datos;
            });
        }, function () { throw { mensajeUsuario: 'No se pudo conectar con el servidor. Revisá la conexión y probá de nuevo.' }; });
    }

    function lineasDelExcel(p) {
        if (p.Tipo_Proforma !== 'Plataforma' || (p.Detalle && p.Detalle.length)) return p;
        return obtener('/ProformasPlataforma/' + p.Proforma_ID).then(function (control) {
            p.Detalle = [];
            control.Lineas.sort(function (a, b) { return a.Orden - b.Orden; }).forEach(function (l) {
                var descripcion = (l.Fecha ? fdate(l.Fecha) + ' - ' : '') + p.Plataforma + ' ' + p.Plataforma_Numero;
                p.Detalle.push(lineaDetalle(l.ViajeID ? 'V' + l.ViajeID : '', 'Transporte ' + l.Referencia + (l.Ruta ? ' · ' + l.Ruta : ''), descripcion, l.ImporteViaje));
                if (l.Adicionales > 0) p.Detalle.push(lineaDetalle('', 'Adicional transporte ' + l.Referencia, descripcion, l.Adicionales));
            });
            return p;
        }, function () { return p; });
    }

    function preparar(id) {
        if (!getJsPDF()) return Promise.reject({ mensajeUsuario: 'No se pudo cargar el generador de PDF. Recargá la pantalla.' });
        return obtener('/Proformas/' + id, 'No se pudo obtener la proforma. Probá de nuevo.').then(lineasDelExcel).then(function (p) {
            var numero = p.Numero || (p.Plataforma_Numero ? p.Plataforma + ' ' + p.Plataforma_Numero : '#' + p.Proforma_ID);
            return SGTLEmpresa.obtener(p.Numero ? p.FechaEmision : null).then(function (empresa) {
                return { doc: construir(p, empresa), numero: numero, nombre: 'Proforma_' + numero.replace('#', 'ID').replace(/ /g, '_') + '.pdf' };
            }, function (error) { throw { mensajeUsuario: error.message }; });
        });
    }

    function textoError(error) {
        return (error && error.mensajeUsuario) || 'No se pudo generar el PDF. Probá de nuevo.';
    }

    window.verProformaPDF = function (id) {
        SGTL.verPdf({
            titulo: 'Ver PDF de la proforma',
            preparar: function () {
                return preparar(id).then(function (r) {
                    return { blob: r.doc.output('blob'), nombre: r.nombre, titulo: 'Ver PDF de la proforma ' + r.numero };
                }, function (error) { throw { mensajeUsuario: textoError(error) }; });
            }
        });
    };

    window.descargarProformaPDF = function (id) {
        preparar(id).then(function (r) { r.doc.save(r.nombre); }, function (error) { SGTL.toastError(textoError(error)); });
    };

    window.generarProformaPDFParaEmail = function (id) {
        return preparar(id).then(function (r) { return r.doc.output('datauristring').split(',')[1]; },
            function (error) { throw { mensajeUsuario: textoError(error) }; });
    };
})();