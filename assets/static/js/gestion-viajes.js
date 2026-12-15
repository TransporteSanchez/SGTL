(function () {
    'use strict';

    function numeroProforma(viaje) {
        return viaje.EnProforma_Numero || '#' + viaje.EnProforma_ID;
    }

    function textoProforma(viaje) {
        if (viaje.EnProforma_Estado === 'Borrador') return 'En el <strong>borrador de proforma #' + viaje.EnProforma_ID + '</strong>.';
        return 'En la proforma <strong>' + SGTL.escapar(numeroProforma(viaje)) + '</strong>' +
            (viaje.EnProforma_Estado ? ', ' + SGTL.escapar(viaje.EnProforma_Estado.toLowerCase()) : '') + '.';
    }

    function info(viaje, cambios) {
        var cambio = SGTLCambiosTarifa.de(cambios, 'Viaje_ID', viaje.Viaje_ID);
        var partes = cambio.length ? [SGTLCambiosTarifa.globo(cambio)] : [];
        var presupuesto = viaje.Presupuesto_ID || viaje.Cancelado_Presupuesto_ID;
        if (viaje.EnProforma_ID) partes.push('<div>' + textoProforma(viaje) + '</div>');
        if (viaje.Estado === 'Cancelado') partes.push('<div>' + SGTL.escapar(SGTLDetalleViaje.textoCancelado(viaje)) + '</div>');
        if (viaje.Estado === 'Sin_carga') {
            partes.push('<div>Sin carga: se cobra <strong>' + SGTL.monto(viaje.Importe) + '</strong>.</div>' +
                (viaje.Sin_Carga_Observacion ? '<div class="text-muted">' + SGTL.escapar(viaje.Sin_Carga_Observacion) + '</div>' : ''));
        }
        if (presupuesto) partes.push('<div>Generado desde el <strong>presupuesto #' + presupuesto + '</strong>.</div>');
        if (!partes.length) return '';
        return SGTL.botonInfo(cambio.length ? 'urgente' : 'info', partes.join('<div class="mt-1"></div>'), 'Ver más información del viaje #' + viaje.Viaje_ID);
    }

    function registrado(viaje) {
        return !viaje.Estado || viaje.Estado === 'Registrado';
    }

    function estaComo(viaje) {
        return 'está ' + SGTL.textoEstadoViaje(viaje.Estado).toLowerCase();
    }

    function motivoBloqueo(viaje) {
        if (viaje.Estado === 'Facturado' || viaje.Facturada) return 'está facturado';
        if (viaje.EnProforma_Estado === 'Generada' || viaje.EnProforma_Estado === 'Aceptada') return 'está en la proforma ' + numeroProforma(viaje);
        return '';
    }

    function motivoEliminar(viaje, bloqueo) {
        if (viaje.Estado === 'Cancelado') return 'está cancelado';
        if (bloqueo) return bloqueo;
        if (viaje.EnProforma_ID) return 'está en el borrador de proforma #' + viaje.EnProforma_ID;
        if (viaje.Presupuesto_ID) return 'viene del presupuesto #' + viaje.Presupuesto_ID;
        return registrado(viaje) ? '' : estaComo(viaje);
    }

    function motivoWhatsApp(viaje) {
        if (!registrado(viaje) && viaje.Estado !== 'En_viaje') return 'el viaje ' + estaComo(viaje);
        return viaje.ChoferID ? '' : 'el viaje no tiene chofer asignado';
    }

    function acciones(viaje) {
        var id = viaje.Viaje_ID;
        var bloqueo = motivoBloqueo(viaje);
        var noEditar = viaje.Estado === 'Cancelado' ? 'está cancelado' : bloqueo;
        var noWhatsApp = motivoWhatsApp(viaje);
        var noEliminar = motivoEliminar(viaje, bloqueo);
        return SGTL.accionesFila([
            SGTL.botonFila('ver', { id: id }),
            SGTL.botonFila('editar', { id: id, texto: registrado(viaje) ? 'Editar' : 'Completar el viaje', deshabilitado: !!noEditar,
                motivo: 'No se puede editar el viaje: ' + noEditar + '.' }),
            SGTL.botonFila('whatsapp', { id: id, deshabilitado: !!noWhatsApp, motivo: 'No se puede reenviar el WhatsApp: ' + noWhatsApp + '.' }),
            SGTL.botonFila('estado', { id: id, deshabilitado: !!bloqueo, motivo: 'No se puede cambiar el estado: el viaje ' + bloqueo + '.' }),
            SGTL.botonFila('eliminar', { id: id, deshabilitado: !!noEliminar, motivo: 'No se puede eliminar el viaje: ' + noEliminar + '.' })
        ]);
    }

    function fila(viaje, cambios) {
        return '<tr>' + SGTLBusquedaViajes.primerasCeldas(viaje) +
            '<td>' + (SGTL.escapar(viaje.Num_Remito) || '—') + '</td>' +
            SGTLBusquedaViajes.celdaKm(viaje) +
            '<td class="text-center text-nowrap">' + SGTL.conInfo(SGTL.estadoViaje(viaje.Estado), info(viaje, cambios)) + '</td>' +
            '<td>' + acciones(viaje) + '</td></tr>';
    }

    function alCambiarFecha() {
        var cambioInicio = campoViaje('fechaInicio').value !== inicioVisto;
        fechasVistas = fechasDelViaje();
        inicioVisto = campoViaje('fechaInicio').value;
        if (cambioInicio && tarifaEditable()) resolverTarifa();
        actualizarAyudaAdicionales();
        if (campoViaje('fechaFin').value) formularioViaje.validar('fechaFin');
        actualizarAvisoWhatsApp();
        revisarOcupado();
    }

    function prepararFechas() {
        var opciones = {
            enableTime: true,
            time_24hr: true,
            dateFormat: 'Y-m-d H:i',
            altInput: true,
            altFormat: 'd/m/Y H:i',
            onChange: alCambiarFecha,
            onClose: function () { if (fechasDelViaje() !== fechasVistas) alCambiarFecha(); }
        };
        window.fpInicio = SGTL.selectorFecha('#fechaInicio', opciones);
        window.fpFin = SGTL.selectorFecha('#fechaFin', opciones);
    }

    function alCambiarRecorrido() {
        conservarKmGuardado = false;
        if (campoViaje('origenSelect').value && campoViaje('destinoSelect').value) {
            calcularRutaViaje();
        } else {
            campoViaje('distanciaKm').value = '';
            limpiarRutaViaje();
        }
        if (!campoViaje('distanciaKm').value) resolverTarifa();
        actualizarAvisoWhatsApp();
        revisarOcupado();
    }

    function alCambiarCamion() {
        if (tarifaEditable()) resolverTarifa();
        revisarOcupado();
        actualizarMotivoAsignacion();
    }

    function alCambiarChofer() {
        if (campoViaje('choferBuscar').classList.contains('is-invalid')) formularioViaje.validar('choferBuscar');
        actualizarAvisoWhatsApp();
        actualizarMotivoAsignacion();
        revisarOcupado();
    }

    function agregarUbicacion(tipo) {
        var cliente = campoViaje('clienteSelect');
        AltaRapidaUbicacion.abrir({
            tipo: tipo,
            clienteId: cliente.value,
            clienteNombre: cliente.selectedOptions[0].text,
            modalPadre: 'ModalAltaViaje',
            alCrear: function (registro) {
                var origen = tipo === 'Origen' ? registro.Origen_ID : campoViaje('origenSelect').value;
                var destino = tipo === 'Destino' ? registro.Destino_ID : campoViaje('destinoSelect').value;
                if (tipo === 'Origen') origenesData[registro.Origen_ID] = registro;
                else destinosData[registro.Destino_ID] = registro;
                filtrarOrigenDestino(cliente.value, origen, destino);
                campoViaje(tipo.toLowerCase() + 'Select').dispatchEvent(new Event('change'));
            }
        });
    }

    function alCambiarAdicional(evento) {
        if (!evento.target.matches('.adic-codigo, .adic-cantidad, .adic-porcentaje')) return;
        ajustarFilaAdicional($(evento.target.closest('.sgtl-adicional')));
        SGTL.limpiarError(evento.target);
        mostrarImporte();
    }

    function quitarAdicional(evento) {
        var boton = evento.target.closest('.adic-quitar');
        if (!boton) return;
        SGTL.ocultarTooltips();
        boton.closest('.sgtl-adicional').remove();
        mostrarImporte();
    }

    function alCambiarEstadoNuevo() {
        SGTL.avisoFormulario('#alertaEstadoViaje', '');
        if (corrigeEntrega(viajeEstado)) bloquearEntrega(antesDeLaEntrega(viajeEstado, SGTL.estadoElegido('#estadoViajeOpciones')));
    }

    function eliminarViaje(id) {
        var conChofer = SGTLBusquedaViajes.viaje(id).ChoferID > 0;
        SGTL.ajax({ url: SGTL.api + '/Viajes/' + id + '/AlEliminar', type: 'GET' }).catch(function () { return null; }).then(function (quePasa) {
            SGTL.confirmar({
                titulo: '¿Eliminar el viaje #' + id + '?',
                mensaje: ['No se puede deshacer.', conChofer ? 'Se le avisa al chofer por WhatsApp que el viaje no se hace.' : '', quePasa && quePasa.Mensaje]
                    .filter(Boolean).join(' '),
                verbo: 'Eliminar',
                peligro: true,
                accion: function () {
                    return Promise.resolve($.ajax({ url: SGTL.api + '/Viajes/' + id, type: 'DELETE' })).then(function (respuesta) {
                        SGTL.toastExito(SGTLOrdenDelDia.textoGuardado('Viaje #' + id + ' eliminado.', respuesta.Orden));
                        SGTL.avisarWhatsApp(respuesta.WhatsApp, {
                            exito: 'Se le avisó al chofer por WhatsApp que el viaje no se hace.',
                            error: 'El viaje se eliminó, pero no se pudo avisar al chofer por WhatsApp. Avisale por otro medio.'
                        });
                        document.dispatchEvent(new CustomEvent('sgtl:viaje-cambiado'));
                    }, function (xhr) {
                        throw { mensajeUsuario: parsearError(xhr) };
                    });
                }
            });
        });
    }

    function reenviarWhatsApp(id) {
        SGTL.confirmar({
            titulo: '¿Reenviar la hoja de ruta por WhatsApp?',
            mensaje: 'Se le envía a ' + SGTLBusquedaViajes.viaje(id).Chofer + ' la hoja de ruta del viaje #' + id + '.',
            verbo: 'Reenviar',
            accion: function () {
                return SGTL.ajax({ url: SGTL.api + '/Viajes/' + id + '/WhatsApp', type: 'POST' }, 'No se pudo reenviar el WhatsApp. Probá de nuevo.')
                    .then(function (respuesta) { SGTL.avisarWhatsApp(respuesta.WhatsApp); });
            }
        });
    }

    function iniciarVentana() {
        var accionesDeFila = { editar: abrirModalEditarViaje, whatsapp: reenviarWhatsApp, estado: abrirModalEstadoViaje, eliminar: eliminarViaje };
        prepararFechas();
        SelectClientePredictivo.inicializar('clienteSelect', { placeholder: 'Seleccioná un cliente', idCampo: 'clienteBuscar', textoVacio: 'No hay clientes activos que coincidan.' });
        SelectClientePredictivo.inicializar('choferSelect', { placeholder: 'Seleccioná un chofer', idCampo: 'choferBuscar', textoVacio: 'No hay choferes activos que coincidan.' });
        crearFormularioViaje();
        SGTLGoogleMaps.alFallarAutenticacion(function () { rutaViajeNoDisponible('Google Maps rechazó la clave para este sitio.'); });
        campoViaje('registrarViaje').addEventListener('click', abrirModalAltaViaje);
        campoViaje('filasViajes').addEventListener('click', function (evento) {
            var boton = evento.target.closest('[data-accion]');
            if (boton && accionesDeFila[boton.dataset.accion]) accionesDeFila[boton.dataset.accion](boton.dataset.id);
        });
        campoViaje('ModalAltaViaje').addEventListener('shown.bs.modal', alAbrirMapaViaje);
        campoViaje('FormAltaViaje').addEventListener('submit', function (evento) {
            evento.preventDefault();
            guardarViaje();
        });
        campoViaje('clienteSelect').addEventListener('change', alCambiarCliente);
        campoViaje('origenSelect').addEventListener('change', alCambiarRecorrido);
        campoViaje('destinoSelect').addEventListener('change', alCambiarRecorrido);
        campoViaje('camionSelect').addEventListener('change', alCambiarCamion);
        campoViaje('choferSelect').addEventListener('change', alCambiarChofer);
        campoViaje('agregarOrigenViaje').addEventListener('click', function () { agregarUbicacion('Origen'); });
        campoViaje('agregarDestinoViaje').addEventListener('click', function () { agregarUbicacion('Destino'); });
        campoViaje('btnRecalcularRuta').addEventListener('click', recalcularRutaViaje);
        campoViaje('kmManual').addEventListener('change', alCambiarKmManual);
        document.querySelectorAll('input[name="tipoTarifa"]').forEach(function (radio) {
            radio.addEventListener('change', function () {
                limpiarErrorTarifa();
                resolverTarifa();
            });
        });
        campoViaje('btnAgregarAdicional').addEventListener('click', function () {
            agregarFilaAdicional().find('.adic-codigo').trigger('focus');
        });
        campoViaje('listaAdicionales').addEventListener('change', alCambiarAdicional);
        campoViaje('listaAdicionales').addEventListener('input', alCambiarAdicional);
        campoViaje('listaAdicionales').addEventListener('click', quitarAdicional);
    }

    function iniciarVentanaEstado() {
        var opciones = { dateFormat: 'Y-m-d', altInput: true, altFormat: 'd/m/Y', onDayCreate: diaEntrega };
        window.fpEntrega = SGTL.selectorFecha('#fechaEntrega', opciones);
        window.fpSinCarga = SGTL.selectorFecha('#fechaSinCarga', opciones);
        campoViaje('formEstadoViaje').addEventListener('submit', confirmarEstadoViaje);
        campoViaje('estadoViajeOpciones').addEventListener('change', alCambiarEstadoNuevo);
        campoViaje('evidenciaQuitarBtn').addEventListener('click', quitarEvidenciaViaje);
    }

    SGTLBusquedaViajes.iniciar({ columnas: 8, fila: fila, cargarJunto: SGTLCambiosTarifa.cargar });

    iniciarVentana();
    iniciarVentanaEstado();

    var viajeDelEnlace = Number(new URLSearchParams(window.location.search).get('viaje'));
    if (viajeDelEnlace > 0) abrirModalEditarViaje(viajeDelEnlace);

    window.loadHeader().catch(function (error) { console.warn('No se pudo cargar el encabezado.', error); });
    window.loadFooter();
    fetch(SGTL.api + '/GestionContenido/1').then(function (respuesta) {
        if (!respuesta.ok) throw new Error('HTTP ' + respuesta.status);
        return respuesta.json();
    }).then(function (contenido) {
        window.applyStyles(contenido.Logo, contenido.ColorFondo, contenido.ColorBotonesMenu, contenido.ContenidoPiePagina);
    }).catch(function (error) { console.warn('No se pudo cargar la apariencia de SGTL.', error); });
})();