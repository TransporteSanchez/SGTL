(function () {
    'use strict';

    var actual = null;
    var emision, vencimiento, validador;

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
            '<div class="modal fade" id="modalFacturarProforma" tabindex="-1" aria-labelledby="facTitulo" aria-hidden="true" data-bs-backdrop="static">' +
            '<div class="modal-dialog modal-xl modal-dialog-scrollable sgtl-modal-formulario"><div class="modal-content">' +
            '<div class="modal-header"><div><h2 id="facTitulo" class="modal-title h5 mb-0">Emitir comprobante</h2>' +
            '<small id="facProformaNumero" class="text-muted"></small></div>' +
            '<button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Cerrar"></button></div>' +
            '<div class="modal-body"><div id="facMensaje" class="alert mb-3" role="alert"></div>' +
            '<form id="facFormulario" novalidate><fieldset id="facCampos"><div class="row g-3">' +
            campo('facTipoComprobante', 'Tipo de comprobante', '<select id="facTipoComprobante" class="form-select"></select>', 3) +
            campo('facLetra', 'Letra', '<select id="facLetra" class="form-select"></select>', 3) +
            campo('facSucursal', 'Sucursal', '<select id="facSucursal" class="form-select"></select>', 3) +
            campo('facNumeroComprobante', 'N° comprobante', '<input id="facNumeroComprobante" class="form-control" inputmode="numeric" maxlength="8" readonly>', 3) +
            dato('facTotal', 'Total del comprobante', 4, ' text-end fw-bold') +
            campo('facFechaEmision', 'Fecha de emisión', '<input id="facFechaEmision" class="form-control" placeholder="DD/MM/AAAA">', 4) +
            campo('facFechaVencimiento', 'Fecha de vencimiento', '<input id="facFechaVencimiento" class="form-control" placeholder="DD/MM/AAAA">', 4) +
            '<div class="col-12"><label class="form-label" for="facObservaciones">Observaciones del comprobante</label>' +
            '<textarea id="facObservaciones" class="form-control" rows="3" maxlength="2000"></textarea></div>' +
            '</div></fieldset></form><div id="facResultado" class="alert alert-success mt-3 d-none"></div></div>' +
            '<div class="modal-footer"><button type="button" id="btnCerrarFacturarProforma" class="btn btn-light-secondary" data-bs-dismiss="modal">Cancelar</button>' +
            '<button type="submit" form="facFormulario" id="btnConfirmarFactura" class="btn btn-primary" disabled>' +
            '<i class="bi bi-receipt me-1" aria-hidden="true"></i>Emitir comprobante</button></div></div></div></div>');
        var opciones = { dateFormat: 'Y-m-d', altInput: true, altFormat: 'd/m/Y' };
        emision = SGTL.selectorFecha('#facFechaEmision', Object.assign({ onChange: proponerVencimiento }, opciones));
        vencimiento = SGTL.selectorFecha('#facFechaVencimiento', Object.assign({ onChange: function () { actual.vencimientoEditado = true; } }, opciones));
        validador = SGTL.validador([
            ConfiguracionFacturacion.reglaNumero('facNumeroComprobante'),
            { id: 'facTipoComprobante', requerido: 'Seleccioná un tipo de comprobante.' },
            { id: 'facLetra', requerido: 'Seleccioná una letra.' },
            { id: 'facSucursal', requerido: 'Seleccioná una sucursal.' },
            { id: 'facFechaEmision', requerido: 'Completá la fecha de emisión.' },
            { id: 'facFechaVencimiento', requerido: 'Completá la fecha de vencimiento.' }
        ]);
        porId('facTipoComprobante').addEventListener('change', elegirTipo);
        porId('facFormulario').addEventListener('submit', emitir);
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
        porId('facMensaje').className = 'alert mb-3 alert-' + tipo;
        SGTL.avisoFormulario('#facMensaje', texto);
    }

    function fallo(operacion) {
        return function (error) {
            if (actual === operacion) aviso(error.mensajeUsuario || 'Ocurrió un error. Probá de nuevo.', 'danger');
        };
    }

    function proponerVencimiento(fechas) {
        if (actual.vencimientoEditado || !fechas[0]) return;
        vencimiento.setDate(new Date(fechas[0].getFullYear(), fechas[0].getMonth(), fechas[0].getDate() + 10), false);
    }

    function preparar(id) {
        porId('facProformaNumero').textContent = 'Proforma #' + id;
        SGTL.reiniciarFormulario('#facFormulario', '#facMensaje');
        validador.reiniciar();
        porId('facTipoComprobante').innerHTML = '<option value="">Seleccioná un tipo</option>';
        porId('facLetra').innerHTML = porId('facSucursal').innerHTML = '';
        porId('facCampos').disabled = false;
        porId('facFormulario').classList.remove('d-none');
        porId('facResultado').classList.add('d-none');
        porId('btnConfirmarFactura').classList.remove('d-none');
        porId('btnConfirmarFactura').disabled = true;
        porId('btnCerrarFacturarProforma').textContent = 'Cancelar';
        emision.set('maxDate', 'today');
        emision.setDate('today', true);
        aviso('Validando la proforma…', 'info');
    }

    function tipoPropuesto(tipos) {
        if (tipos.some(function (tipo) { return tipo.Tipo === 'FC'; })) return 'FC';
        return tipos.length === 1 ? tipos[0].Tipo : '';
    }

    function habilitar(operacion) {
        var listo = operacion.proformaLista && operacion.configuracionLista;
        porId('btnConfirmarFactura').disabled = !listo;
        if (listo) aviso('La proforma está lista. Revisá el tipo y las fechas antes de emitir el comprobante.', 'success');
        else if (operacion.proformaLista && operacion.tiposListos && !porId('facTipoComprobante').value)
            aviso('La proforma está lista. Seleccioná el tipo de comprobante para emitir.', 'info');
    }

    function elegirTipo() {
        var operacion = actual;
        var tipo = porId('facTipoComprobante').value;
        var carga = ++operacion.cargas;
        operacion.configuracionLista = false;
        porId('btnConfirmarFactura').disabled = true;
        porId('facLetra').innerHTML = porId('facSucursal').innerHTML = '';
        porId('facNumeroComprobante').value = '';
        if (!tipo) return habilitar(operacion);
        if (operacion.proformaLista) aviso('Cargando la configuración del comprobante…', 'info');
        function vigente() {
            return actual === operacion && operacion.cargas === carga;
        }
        ConfiguracionFacturacion.cargar(tipo, { letra: 'facLetra', sucursal: 'facSucursal', numero: 'facNumeroComprobante' }, vigente).then(function () {
            if (!vigente()) return;
            operacion.configuracionLista = true;
            habilitar(operacion);
        }).catch(function (error) {
            if (vigente()) aviso(error.mensajeUsuario || 'No se pudo cargar la configuración del comprobante. Revisá la conexión y probá de nuevo.', 'danger');
        });
    }

    function cargarTipos(operacion) {
        pedir('/facturacion-config/tipos-emision-directa', 'No se pudieron cargar los tipos de comprobante.').then(function (tipos) {
            if (actual !== operacion) return;
            if (!tipos.length) return aviso('No hay tipos de comprobante de deuda activos para emitir. Revisá la configuración de facturación.', 'danger');
            porId('facTipoComprobante').innerHTML += tipos.map(function (tipo) {
                return '<option value="' + SGTL.escapar(tipo.Tipo) + '">' + SGTL.escapar(tipo.Tipo + ' · ' + tipo.Descripcion) + '</option>';
            }).join('');
            operacion.tiposListos = true;
            porId('facTipoComprobante').value = tipoPropuesto(tipos);
            elegirTipo();
        }).catch(fallo(operacion));
    }

    function cargarProforma(operacion) {
        pedir('/proformas/' + operacion.proformaId + '/facturacion', 'No se pudo validar la proforma.').then(function (datos) {
            if (actual !== operacion) return;
            porId('facProformaNumero').textContent = 'Proforma ' + (datos.Numero || '#' + datos.ProformaID);
            porId('facTotal').value = SGTL.monto(datos.TotalCalculado);
            operacion.version = datos.VersionProforma;
            if (!datos.Facturable) {
                var vigente = datos.FacturaVigente && datos.FacturaVigente.Numero;
                return aviso((datos.MotivoBloqueo || 'No se puede emitir un comprobante desde esta proforma.') +
                    (vigente ? ' Comprobante vigente: ' + vigente + '.' : ''), 'warning');
            }
            operacion.proformaLista = true;
            habilitar(operacion);
        }).catch(fallo(operacion));
    }

    function abrir(id, alCompletar) {
        if (!porId('modalFacturarProforma')) crear();
        actual = { proformaId: Number(id), clave: crypto.randomUUID(), alCompletar: alCompletar, cargas: 0 };
        preparar(id);
        SGTL.modal('#modalFacturarProforma');
        cargarTipos(actual);
        cargarProforma(actual);
    }

    function mostrarResultado(factura) {
        SGTL.toastExito('Comprobante emitido: ' + factura.Numero + '.');
        SGTL.avisoFormulario('#facMensaje', '');
        porId('facFormulario').classList.add('d-none');
        porId('btnConfirmarFactura').classList.add('d-none');
        porId('btnCerrarFacturarProforma').textContent = 'Cerrar';
        porId('facResultado').classList.remove('d-none');
        porId('facResultado').innerHTML = '<strong>' + SGTL.escapar(factura.Numero) + '</strong> · ' + SGTL.monto(factura.Total) +
            '<br><a class="alert-link" href="cuenta-corriente-clientes.html?clienteId=' + encodeURIComponent(factura.ClienteID) + '">' +
            'Ver la cuenta corriente del cliente</a><div class="mt-3 d-flex flex-wrap gap-2">' +
            '<button type="button" id="facImprimirFactura" class="btn btn-sm btn-outline-secondary">' +
            '<i class="bi bi-printer me-1" aria-hidden="true"></i>Imprimir</button>' +
            '<button type="button" id="facDescargarFactura" class="btn btn-sm btn-primary">' +
            '<i class="bi bi-file-earmark-pdf me-1" aria-hidden="true"></i>Descargar PDF</button></div>';
        porId('facImprimirFactura').addEventListener('click', function () { imprimirFacturaPDF(factura.ComprobanteID); });
        porId('facDescargarFactura').addEventListener('click', function () { descargarFacturaPDF(factura.ComprobanteID); });
    }

    function emitir(evento) {
        evento.preventDefault();
        var operacion = actual;
        if (!operacion.proformaLista || !operacion.configuracionLista) return;
        var completo = validador.validarTodo();
        var fechaEmision = porId('facFechaEmision').value;
        var fechaVencimiento = porId('facFechaVencimiento').value;
        var vencimientoAnterior = fechaVencimiento && fechaVencimiento < fechaEmision;
        if (vencimientoAnterior) SGTL.marcarError('#facFechaVencimiento', 'El vencimiento no puede ser anterior a la emisión.');
        if (!completo || vencimientoAnterior) {
            porId('facMensaje').className = 'alert mb-3 alert-danger';
            SGTL.revisarFormulario('#facFormulario', '#facMensaje');
            return;
        }
        var listo = SGTL.procesando('#btnConfirmarFactura', 'Emitiendo…');
        porId('facCampos').disabled = true;
        pedir('/facturas/desde-proforma/' + operacion.proformaId, 'No se pudo emitir el comprobante.', {
            Tipo: porId('facTipoComprobante').value, ClaveOperacion: operacion.clave, VersionProforma: operacion.version,
            FechaEmision: fechaEmision, FechaVencimiento: fechaVencimiento, Letra: porId('facLetra').value || null,
            Sucursal: porId('facSucursal').value || null, Observaciones: porId('facObservaciones').value.trim() || null,
            NumeroManual: ConfiguracionFacturacion.numeroManual('facNumeroComprobante')
        }).then(function (factura) {
            listo();
            mostrarResultado(factura);
            if (operacion.alCompletar) operacion.alCompletar(factura);
        }).catch(function (error) {
            listo();
            porId('facCampos').disabled = false;
            aviso(error.status ? error.mensajeUsuario : 'No se pudo emitir por un problema de conexión. Podés reintentar: el comprobante no se duplica.',
                error.status === 409 ? 'warning' : 'danger');
        });
    }

    window.FacturacionProforma = { abrir: abrir };
})();