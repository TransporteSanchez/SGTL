(function () {
    'use strict';

    var actual = null;
    var emision, validador;

    function porId(id) {
        return document.getElementById(id);
    }

    function campo(id, texto, control, ancho) {
        return '<div class="col-md-' + ancho + '"><label class="form-label" for="' + id + '">' + texto +
            ' <span class="text-danger">*</span></label>' + control + '<div class="invalid-feedback"></div></div>';
    }

    function dato(id, texto, ancho, clases) {
        return '<div class="col-md-' + ancho + '"><span class="form-label d-block">' + texto + '</span>' +
            '<output id="' + id + '" class="sgtl-dato-fijo d-block' + (clases || '') + '"></output></div>';
    }

    function crear() {
        document.body.insertAdjacentHTML('beforeend',
            '<div class="modal fade" id="modalAnularFactura" tabindex="-1" aria-labelledby="ncTitulo" aria-hidden="true" data-bs-backdrop="static">' +
            '<div class="modal-dialog modal-lg"><div class="modal-content">' +
            '<div class="modal-header"><div><h2 id="ncTitulo" class="modal-title h5 mb-0">Anular comprobante</h2>' +
            '<small id="ncProformaNumero" class="text-muted"></small></div>' +
            '<button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Cerrar"></button></div>' +
            '<div class="modal-body"><div id="ncMensaje" class="alert mb-3" role="alert"></div>' +
            '<form id="ncFormulario" novalidate><fieldset id="ncCampos"><div class="row g-3">' +
            dato('ncCliente', 'Cliente', 8) + dato('ncCuit', 'CUIT', 4) +
            dato('ncFactura', 'Comprobante a anular', 6) + dato('ncFechaFactura', 'Fecha del comprobante', 3) +
            dato('ncImporte', 'Importe', 3, ' text-end fw-bold') +
            campo('ncTipoComprobante', 'Tipo de crédito', '<select id="ncTipoComprobante" class="form-select"></select>', 3) +
            campo('ncLetra', 'Letra', '<select id="ncLetra" class="form-select"></select>', 3) +
            campo('ncSucursal', 'Sucursal', '<select id="ncSucursal" class="form-select"></select>', 3) +
            campo('ncNumeroComprobante', 'N° comprobante', '<input id="ncNumeroComprobante" class="form-control" inputmode="numeric" maxlength="8" readonly>', 3) +
            campo('ncFechaEmision', 'Fecha de emisión', '<input id="ncFechaEmision" class="form-control" placeholder="DD/MM/AAAA">', 4) +
            '<div class="col-md-8"><label class="form-label" for="ncObservaciones">Observaciones</label>' +
            '<input id="ncObservaciones" class="form-control" maxlength="2000" placeholder="Opcional"></div>' +
            '</div></fieldset></form><div id="ncResultado" class="alert alert-success mt-3 d-none"></div></div>' +
            '<div class="modal-footer"><button type="button" id="btnCerrarNC" class="btn btn-light-secondary" data-bs-dismiss="modal">Cancelar</button>' +
            '<button type="submit" form="ncFormulario" id="btnConfirmarNC" class="btn btn-danger" disabled>' +
            '<i class="bi bi-file-earmark-minus me-1" aria-hidden="true"></i>Anular comprobante</button></div></div></div></div>');
        emision = SGTL.selectorFecha('#ncFechaEmision', { dateFormat: 'Y-m-d', altInput: true, altFormat: 'd/m/Y' });
        validador = SGTL.validador([
            ConfiguracionFacturacion.reglaNumero('ncNumeroComprobante'),
            { id: 'ncTipoComprobante', requerido: 'Seleccioná un tipo de crédito.' },
            { id: 'ncLetra', requerido: 'Seleccioná una letra.' },
            { id: 'ncSucursal', requerido: 'Seleccioná una sucursal.' },
            { id: 'ncFechaEmision', requerido: 'Completá la fecha de emisión.' }
        ]);
        porId('ncTipoComprobante').addEventListener('change', elegirTipo);
        porId('ncFormulario').addEventListener('submit', anular);
    }

    function pedir(ruta, porDefecto, cuerpo) {
        var opciones = { headers: SGTL.encabezados({ 'Content-Type': 'application/json' }) };
        if (cuerpo) {
            opciones.method = 'POST';
            opciones.body = JSON.stringify(cuerpo);
        }
        return fetch(SGTL.api + ruta, opciones).then(function (respuesta) {
            return respuesta.json().catch(function () { return {}; }).then(function (datos) {
                if (respuesta.ok) return datos;
                var error = new Error(porDefecto);
                var texto = SGTL.mensajeError({ status: respuesta.status, responseJSON: datos }, porDefecto);
                error.status = respuesta.status;
                error.mensajeUsuario = datos.error || texto;
                throw error;
            });
        }, function () {
            var error = new Error(porDefecto);
            error.mensajeUsuario = porDefecto + ' Revisá la conexión y probá de nuevo.';
            throw error;
        });
    }

    function aviso(texto, tipo) {
        porId('ncMensaje').className = 'alert mb-3 alert-' + tipo;
        SGTL.avisoFormulario('#ncMensaje', texto);
    }

    function preparar(id) {
        porId('ncProformaNumero').textContent = 'Proforma #' + id;
        SGTL.reiniciarFormulario('#ncFormulario', '#ncMensaje');
        validador.reiniciar();
        porId('ncTipoComprobante').innerHTML = porId('ncLetra').innerHTML = porId('ncSucursal').innerHTML = '';
        porId('ncCampos').disabled = false;
        porId('ncFormulario').classList.remove('d-none');
        porId('ncResultado').classList.add('d-none');
        porId('btnConfirmarNC').classList.remove('d-none');
        porId('btnConfirmarNC').disabled = true;
        porId('btnCerrarNC').textContent = 'Cancelar';
        emision.set('minDate', null);
        emision.set('maxDate', 'today');
        emision.setDate('today', false);
        aviso('Validando el comprobante vinculado…', 'info');
    }

    function elegirTipo() {
        var operacion = actual;
        var tipo = porId('ncTipoComprobante').value;
        var carga = ++operacion.cargas;
        operacion.configuracionLista = false;
        porId('btnConfirmarNC').disabled = true;
        porId('ncLetra').innerHTML = porId('ncSucursal').innerHTML = '';
        porId('ncNumeroComprobante').value = '';
        if (!tipo) return aviso('Seleccioná un tipo de crédito para anular el comprobante por el total.', 'info');
        aviso('Cargando la configuración del crédito…', 'info');
        function vigente() {
            return actual === operacion && operacion.cargas === carga;
        }
        ConfiguracionFacturacion.cargar(tipo, { letra: 'ncLetra', sucursal: 'ncSucursal', numero: 'ncNumeroComprobante' }, vigente).then(function () {
            if (!vigente()) return;
            operacion.configuracionLista = true;
            porId('btnConfirmarNC').disabled = false;
            aviso('Se emite un crédito cancelatorio por el total del comprobante. El importe no se puede modificar.', 'warning');
        }).catch(function (error) {
            if (vigente()) aviso(error.mensajeUsuario || 'No se pudo cargar la configuración del crédito. Revisá la conexión y probá de nuevo.', 'danger');
        });
    }

    function cargarTipos(operacion) {
        return pedir('/facturacion-config/tipos-emision-credito', 'No se pudieron cargar los tipos de crédito.').then(function (tipos) {
            if (actual !== operacion) return;
            if (!tipos.length) return aviso('No hay tipos de crédito activos para cancelar el comprobante. Revisá la configuración de facturación.', 'danger');
            operacion.tipos = tipos;
            porId('ncTipoComprobante').innerHTML = '<option value="">Seleccioná un tipo de crédito</option>' + tipos.map(function (tipo) {
                return '<option value="' + SGTL.escapar(tipo.Tipo) + '">' + SGTL.escapar(tipo.Tipo + ' · ' + tipo.Descripcion) + '</option>';
            }).join('');
            porId('ncTipoComprobante').value = tipos.length === 1 ? tipos[0].Tipo : '';
            elegirTipo();
        });
    }

    function mostrarFactura(datos) {
        var fechaFactura = SGTL.fechaISO(datos.FechaFactura);
        porId('ncProformaNumero').textContent = 'Proforma ' + (datos.ProformaNumero || '#' + datos.ProformaID);
        porId('ncCliente').value = datos.Cliente || '';
        porId('ncCuit').value = SGTLEmpresa.cuitConGuiones(datos.CUIT);
        porId('ncFactura').value = datos.FacturaNumero || '';
        porId('ncFechaFactura').value = SGTL.fecha(datos.FechaFactura);
        porId('ncImporte').value = SGTL.monto(datos.Total);
        emision.set('minDate', fechaFactura);
        if (porId('ncFechaEmision').value < fechaFactura) emision.setDate(fechaFactura, false);
    }

    function abrir(id, alCompletar) {
        if (!porId('modalAnularFactura')) crear();
        var operacion = { proformaId: Number(id), clave: crypto.randomUUID(), alCompletar: alCompletar, cargas: 0, tipos: [] };
        actual = operacion;
        preparar(id);
        SGTL.modal('#modalAnularFactura');
        pedir('/proformas/' + operacion.proformaId + '/factura-cancelatoria', 'No se pudo validar el comprobante vinculado.').then(function (datos) {
            if (actual !== operacion) return;
            operacion.factura = datos;
            mostrarFactura(datos);
            if (!datos.Cancelable) return aviso(datos.MotivoBloqueo || 'El comprobante no se puede anular por el total.', 'warning');
            return cargarTipos(operacion);
        }).catch(function (error) {
            if (actual === operacion) aviso(error.mensajeUsuario || 'Ocurrió un error. Probá de nuevo.', 'danger');
        });
    }

    function anular(evento) {
        evento.preventDefault();
        var operacion = actual;
        if (!operacion.configuracionLista) return;
        var completo = validador.validarTodo();
        var fechaEmision = porId('ncFechaEmision').value;
        var factura = operacion.factura;
        var anterior = fechaEmision && fechaEmision < SGTL.fechaISO(factura.FechaFactura);
        if (anterior) SGTL.marcarError('#ncFechaEmision', 'La fecha de emisión no puede ser anterior a la del comprobante.');
        if (!completo || anterior) {
            porId('ncMensaje').className = 'alert mb-3 alert-danger';
            SGTL.revisarFormulario('#ncFormulario', '#ncMensaje');
            return;
        }
        var tipo = porId('ncTipoComprobante').value;
        var descripcion = operacion.tipos.filter(function (item) { return item.Tipo === tipo; })[0].Descripcion.trim();
        var listo = SGTL.procesando('#btnConfirmarNC', 'Anulando…');
        porId('ncCampos').disabled = true;
        pedir('/comprobantes', 'No se pudo anular el comprobante.', {
            NumeroManual: ConfiguracionFacturacion.numeroManual('ncNumeroComprobante'),
            ClaveOperacion: operacion.clave, ProformaID: operacion.proformaId, ClienteID: factura.ClienteID, Tipo: tipo,
            Letra: porId('ncLetra').value || null, Sucursal: porId('ncSucursal').value || null, FechaEmision: fechaEmision,
            ComprobanteReferenciaID: factura.FacturaID,
            Concepto: descripcion + (/^nota\b/i.test(descripcion) ? ' cancelatoria de ' : ' cancelatorio de ') + factura.FacturaNumero,
            Neto: factura.Neto, IvaPct: factura.IvaPct, IVA: factura.IVA, OtrosImpuestos: factura.OtrosImpuestos,
            Observaciones: porId('ncObservaciones').value.trim() || null
        }).then(function (nota) {
            listo();
            SGTL.toastExito('Comprobante anulado con un crédito cancelatorio por el total.');
            SGTL.avisoFormulario('#ncMensaje', '');
            porId('ncFormulario').classList.add('d-none');
            porId('btnConfirmarNC').classList.add('d-none');
            porId('btnCerrarNC').textContent = 'Cerrar';
            porId('ncResultado').classList.remove('d-none');
            porId('ncResultado').textContent = descripcion + ' ' + nota.Numero + ' por ' + SGTL.monto(nota.Total) + '.';
            if (operacion.alCompletar) operacion.alCompletar(nota);
        }).catch(function (error) {
            listo();
            porId('ncCampos').disabled = false;
            aviso(error.status ? error.mensajeUsuario : 'No se pudo anular por un problema de conexión. Podés reintentar: el crédito cancelatorio no se duplica.',
                error.status === 409 ? 'warning' : 'danger');
        });
    }

    window.FacturacionProformaAnulacion = { abrir: abrir };
})();