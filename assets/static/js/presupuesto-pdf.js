(function (window) {
    'use strict';

    function errorPdf(mensaje) {
        const error = new Error(mensaje);
        error.mensajeUsuario = mensaje;
        return error;
    }

    function texto(valor) {
        return String(valor == null ? '' : valor).replace(/\u00a0/g, ' ').trim();
    }

    function construir(p, cliente, empresa) {
        const doc = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4', compress: true });
        const margen = 18;
        const derecha = 192;
        const ancho = derecha - margen;
        const azul = [52, 89, 230];
        let y = 47;

        function escribir(valor, x, altura, tamanio, negrita, opciones) {
            doc.setFont('helvetica', negrita ? 'bold' : 'normal');
            doc.setFontSize(tamanio || 10);
            doc.setTextColor(35, 44, 60);
            doc.text(texto(valor), x, altura, opciones || {});
        }

        function espacio(alto) {
            if (y + alto <= 270) return;
            doc.addPage();
            escribir('Presupuesto #' + p.id, margen, 15, 9, true);
            doc.setDrawColor(210, 216, 225);
            doc.line(margen, 19, derecha, 19);
            y = 28;
        }

        function lineas(valor, anchoTexto) {
            doc.setFont('helvetica', 'normal');
            doc.setFontSize(10);
            return doc.splitTextToSize(texto(valor), anchoTexto);
        }

        function parrafo(valor) {
            lineas(valor, ancho).forEach(linea => {
                espacio(5);
                escribir(linea, margen, y, 10);
                y += 5;
            });
            y += 2;
        }

        function seccion(titulo) {
            espacio(18);
            y += 4;
            escribir(titulo, margen, y, 11, true);
            doc.setDrawColor(210, 216, 225);
            doc.line(margen, y + 3, derecha, y + 3);
            y += 11;
        }

        function dato(etiqueta, valor) {
            if (texto(valor)) parrafo(etiqueta + ': ' + texto(valor));
        }

        doc.setProperties({
            title: 'Presupuesto #' + p.id,
            author: empresa.razonSocial || empresa.nombre,
            subject: 'Presupuesto de transporte',
            creator: 'SGTL'
        });

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(24);
        doc.setTextColor(...azul);
        doc.text('Presupuesto', margen, 25);
        escribir('#' + p.id + '  |  ' + SGTL.fecha(p.fecha), margen, 35, 10);

        let conLogo = false;
        if (empresa.logo) {
            try {
                const medida = SGTLEmpresa.medidaLogo(empresa.logo, 48, 21);
                doc.addImage(empresa.logo.datos, 'PNG', derecha - medida.ancho, 14, medida.ancho, medida.alto);
                conLogo = true;
            } catch { }
        }
        if (!conLogo) {
            const nombre = lineas(empresa.nombre, 76);
            nombre.forEach((linea, i) => escribir(linea, derecha, 20 + i * 5, 10, true, { align: 'right' }));
            y = Math.max(y, 30 + nombre.length * 5);
        }

        escribir('Prestador', margen, y, 11, true);
        escribir('Cliente', 110, y, 11, true);
        y += 8;

        cliente = cliente || {};
        const direccion = [cliente.Calle, cliente.AlturaCalle].filter(Boolean).join(' ');
        const datosEmpresa = [empresa.nombre].concat(empresa.lineas || []).filter(Boolean);
        const datosCliente = [
            p.cliente || cliente.Razon_Social,
            cliente.CUIT_Cliente ? 'CUIT ' + SGTLEmpresa.cuitConGuiones(cliente.CUIT_Cliente) : '',
            direccion + (cliente.CodigoPostal ? ' (CP ' + cliente.CodigoPostal + ')' : ''),
            p.email || cliente.Email,
            cliente.Telefono ? 'Tel. ' + cliente.Telefono : ''
        ].filter(Boolean);
        const izquierda = datosEmpresa.flatMap(valor => lineas(valor, 82));
        const derechaCliente = datosCliente.flatMap(valor => lineas(valor, 82));

        for (let i = 0; i < Math.max(izquierda.length, derechaCliente.length); i++) {
            espacio(5);
            if (izquierda[i]) escribir(izquierda[i], margen, y, 10);
            if (derechaCliente[i]) escribir(derechaCliente[i], 110, y, 10);
            y += 5;
        }
        y += 5;

        seccion('Servicio de transporte');
        dato('Origen', p.origen);
        dato('Destino', p.destino);
        dato('Distancia', SGTL.km(p.distancia) + ' km');
        dato('Inicio', SGTL.fecha(p.fechaInicio, { hora: true }));
        dato('Fin', SGTL.fecha(p.fechaFin, { hora: true }));
        dato('Duración prevista', p.tiempo);
        dato('Camión', p.camion);
        dato('Chofer', p.chofer || 'Sin asignar');
        dato('Tarifa', { fija: 'Fija', km: 'Por km' }[p.tipoTarifa]);
        dato('Vuelta', p.vuelta);
        dato('Detalle de la tarifa', p.tarifaDetalle);

        espacio(24);
        y += 4;
        doc.setFillColor(242, 245, 255);
        doc.roundedRect(margen, y, ancho, 18, 2, 2, 'F');
        escribir('Importe sin IVA (ARS)', margen + 5, y + 11, 12, true);
        const importe = texto(SGTL.monto(p.importe));
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(16);
        const tamanioImporte = Math.min(16, 16 * 90 / doc.getTextWidth(importe));
        escribir(importe, derecha - 5, y + 11, tamanioImporte, true, { align: 'right' });
        y += 26;

        if (texto(p.validez) || texto(p.pago) || texto(p.condiciones)) {
            seccion('Condiciones comerciales');
            dato('Validez', p.validez);
            dato('Forma y plazo de pago', p.pago);
            dato('Condiciones y observaciones', p.condiciones);
        }

        const paginas = doc.getNumberOfPages();
        for (let pagina = 1; pagina <= paginas; pagina++) {
            doc.setPage(pagina);
            doc.setDrawColor(210, 216, 225);
            doc.line(margen, 278, derecha, 278);
            escribir('Presupuesto #' + p.id, margen, 285, 8);
            escribir('Página ' + pagina + ' de ' + paginas, derecha, 285, 8, false, { align: 'right' });
        }
        return doc;
    }

    async function preparar(presupuesto, cliente) {
        const importe = presupuesto && presupuesto.importe;
        if (!presupuesto || !Number.isInteger(Number(presupuesto.id)) || Number(presupuesto.id) <= 0 ||
            !SGTL.fecha(presupuesto.fecha) || importe == null || texto(importe) === '' ||
            !Number.isFinite(Number(importe)) || Number(importe) < 0) {
            throw errorPdf('No se pudo preparar el PDF. Volvé a abrir el presupuesto y probá de nuevo.');
        }
        if (!window.jspdf || typeof window.jspdf.jsPDF !== 'function') {
            throw errorPdf('No se pudo cargar el generador de PDF. Recargá la página y probá de nuevo.');
        }
        let empresa;
        try {
            empresa = await SGTLEmpresa.obtener(presupuesto.fecha);
            if (!empresa || !texto(empresa.nombre)) throw new Error('Sin empresa');
        } catch {
            throw errorPdf('No se pudieron leer los datos de la empresa para el PDF. Revisá Configuración → Gestionar empresa y probá de nuevo.');
        }
        return construir(presupuesto, cliente, empresa);
    }

    window.PresupuestoPDF = { preparar: preparar };
})(window);
