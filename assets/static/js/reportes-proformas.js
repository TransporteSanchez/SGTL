(function () {
    'use strict';

    var TITULO = 'Listado de proformas';
    var CABECERA_VIAJES = ['Viaje', 'Concepto', 'Detalle', 'Cantidad', 'P. unitario', 'Importe'];
    var SIN_VIAJES = 'No hay viajes asociados a esta proforma.';
    var SIN_PROFORMAS = 'No hay proformas para los filtros seleccionados.';

    function obtener(parametros) {
        return SGTL.ajax({ url: SGTL.api + '/Proformas/Reporte', type: 'GET', data: parametros },
            'No se pudo generar el reporte. Probá de nuevo.');
    }

    function numero(proforma) {
        var texto = proforma.Numero || '#' + proforma.Proforma_ID;
        if (proforma.Tipo_Proforma !== 'Plataforma') return texto;
        return texto + ' (' + [proforma.Plataforma || 'Plataforma', proforma.Plataforma_Numero].filter(Boolean).join(' ') + ')';
    }

    function cantidad(viaje) {
        return Number(viaje.Cantidad).toLocaleString('es-AR', { maximumFractionDigits: 2 }) + (viaje.Unidad ? ' ' + viaje.Unidad : '');
    }

    function generado() {
        return SGTL.fecha(new Date(), { hora: true });
    }

    function archivo(extension) {
        return 'listado-proformas-' + SGTL.fechaISO(new Date()) + '.' + extension;
    }

    function excel(reporte, filtros) {
        var filas = [[TITULO], ['Generado', generado()], ['Filtros', filtros], ['Proformas', reporte.items.length], []];
        var importes = [];
        reporte.items.forEach(function (proforma) {
            filas.push(
                ['Proforma', numero(proforma)],
                ['Cliente', proforma.Cliente, 'CUIT', SGTLEmpresa.cuitConGuiones(proforma.Cuit)],
                ['Emisión', SGTL.fecha(proforma.Fecha), 'Vencimiento', SGTL.fecha(proforma.FechaVencimiento)],
                ['Estado', proforma.Estado, 'Total', proforma.Total, 'Usuario', proforma.UsuarioCreador],
                ['Detalle de viajes'],
                CABECERA_VIAJES);
            importes.push({ r: filas.length - 3, c: 3 });
            var viajes = reporte.viajes[proforma.Proforma_ID] || [];
            if (!viajes.length) filas.push([SIN_VIAJES]);
            viajes.forEach(function (viaje) {
                filas.push([viaje.Codigo, viaje.Concepto, viaje.Descripcion, cantidad(viaje), viaje.PrecioUnitario, viaje.Subtotal]);
                importes.push({ r: filas.length - 1, c: 4 }, { r: filas.length - 1, c: 5 });
            });
            filas.push([]);
        });
        if (!reporte.items.length) filas.push([SIN_PROFORMAS]);

        var hoja = XLSX.utils.aoa_to_sheet(filas);
        hoja['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 5 } }];
        hoja['!cols'] = [18, 35, 42, 18, 16, 16].map(function (ancho) { return { wch: ancho }; });
        importes.forEach(function (celda) { hoja[XLSX.utils.encode_cell(celda)].z = '#,##0.00'; });
        var libro = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(libro, hoja, 'Proformas');
        XLSX.writeFile(libro, archivo('xlsx'));
    }

    function pdf(reporte, filtros) {
        var doc = new window.jspdf.jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
        var ancho = doc.internal.pageSize.getWidth();
        var alto = doc.internal.pageSize.getHeight();
        var margen = 10;
        var lineasFiltros = doc.splitTextToSize('Filtros: ' + filtros, ancho - margen * 2);
        var y = 28 + lineasFiltros.length * 4;

        doc.setFontSize(15);
        doc.text(TITULO, margen, 12);
        doc.setFontSize(9);
        doc.setTextColor(90);
        doc.text('Proformas: ' + reporte.items.length, ancho - margen, 12, { align: 'right' });
        doc.text('Generado: ' + generado(), margen, 18);
        doc.text(lineasFiltros, margen, 24);
        doc.setTextColor(0);
        if (!reporte.items.length) doc.text(SIN_PROFORMAS, margen, y + 6);

        reporte.items.forEach(function (proforma) {
            if (y + 34 > alto - margen) {
                doc.addPage();
                y = margen;
            }
            doc.setFillColor(52, 73, 123);
            doc.rect(margen, y, ancho - margen * 2, 7, 'F');
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(10);
            doc.setTextColor(255);
            doc.text('Proforma ' + numero(proforma), margen + 3, y + 4.8);
            doc.setFont('helvetica', 'normal');
            doc.setFontSize(8);
            doc.setTextColor(0);
            var datos = doc.splitTextToSize([
                'Cliente: ' + (proforma.Cliente || '—'),
                'CUIT: ' + (SGTLEmpresa.cuitConGuiones(proforma.Cuit) || '—'),
                'Emisión: ' + (SGTL.fecha(proforma.Fecha) || '—'),
                'Vencimiento: ' + (SGTL.fecha(proforma.FechaVencimiento) || '—'),
                'Estado: ' + proforma.Estado,
                'Total: ' + SGTL.monto(proforma.Total),
                'Usuario: ' + (proforma.UsuarioCreador || '—')
            ].join('     '), ancho - margen * 2 - 6);
            doc.text(datos, margen + 3, y + 11);

            var viajes = reporte.viajes[proforma.Proforma_ID] || [];
            doc.autoTable({
                head: [CABECERA_VIAJES],
                body: viajes.length ? viajes.map(function (viaje) {
                    return [viaje.Codigo, viaje.Concepto, viaje.Descripcion, cantidad(viaje), SGTL.monto(viaje.PrecioUnitario), SGTL.monto(viaje.Subtotal)];
                }) : [[{ content: SIN_VIAJES, colSpan: 6 }]],
                startY: y + 11 + datos.length * 3.5,
                theme: 'grid',
                headStyles: { fillColor: [91, 112, 160] },
                styles: { fontSize: 8, cellPadding: 2 },
                columnStyles: { 3: { halign: 'right', cellWidth: 22 }, 4: { halign: 'right', cellWidth: 25 }, 5: { halign: 'right', cellWidth: 25 } },
                margin: { left: margen, right: margen }
            });
            y = doc.lastAutoTable.finalY + 8;
        });

        var paginas = doc.getNumberOfPages();
        for (var pagina = 1; pagina <= paginas; pagina++) {
            doc.setPage(pagina);
            doc.setFontSize(7);
            doc.setTextColor(100);
            doc.text(TITULO, margen, alto - 6);
            doc.text('Página ' + pagina + ' de ' + paginas, ancho - margen, alto - 6, { align: 'right' });
        }
        return doc;
    }

    window.ReportesProformas = {
        verPdf: function (parametros, filtros) {
            SGTL.verPdf({
                titulo: TITULO,
                preparar: function () {
                    return obtener(parametros).then(function (reporte) {
                        return { blob: pdf(reporte, filtros).output('blob'), nombre: archivo('pdf') };
                    });
                }
            });
        },
        descargar: function (formato, parametros, filtros) {
            return obtener(parametros).then(function (reporte) {
                if (formato === 'excel') excel(reporte, filtros);
                else pdf(reporte, filtros).save(archivo('pdf'));
            }).catch(function (error) {
                throw { mensajeUsuario: error.mensajeUsuario || 'No se pudo generar el ' + (formato === 'excel' ? 'Excel' : 'PDF') + '. Probá de nuevo.' };
            });
        }
    };
})();
