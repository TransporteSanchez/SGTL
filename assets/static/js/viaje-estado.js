const FLUJO_CON_PLATAFORMA = ['Registrado', 'Listo_para_facturar', 'Facturado'];
const FLUJO_DIRECTO = ['Registrado', 'En_viaje', 'Entregado', 'Facturado'];
const ESTADOS_VIAJE = {
    Registrado: { texto: 'Vuelve a quedar cargado y se puede editar todo.', aviso: 'registrado' },
    En_viaje: { texto: 'El camión salió con la carga.', aviso: 'en viaje' },
    Entregado: { texto: 'Se entregó. Indicá el resultado y la fecha, y adjuntá el remito firmado.', aviso: 'entregado' },
    Listo_para_facturar: { texto: 'La entrega ya figura en Rukas y el viaje tiene los números y la tarifa para facturar.', aviso: 'listo para facturar' },
    Cancelado: { texto: 'No se hizo: el cliente lo canceló o se suspendió. No se cobra y libera el camión y el chofer.', aviso: 'cancelado' },
    Sin_carga: { texto: 'Llegó al origen y no había carga. Se cobra una parte de la tarifa.', aviso: 'sin carga' }
};

function esDirecto(v) { return (v.Tipo_Cliente || 'Directo') !== 'Con_plataforma'; }
function flujoDeViaje(v) { return esDirecto(v) ? FLUJO_DIRECTO : FLUJO_CON_PLATAFORMA; }
function estadoDeEntrega(v) { return esDirecto(v) ? 'Entregado' : 'Listo_para_facturar'; }
function corrigeEntrega(v) { return v.Estado === estadoDeEntrega(v); }
function antesDeLaEntrega(v, e) { var flujo = flujoDeViaje(v); return !!e && flujo.indexOf(e) < flujo.indexOf(estadoDeEntrega(v)); }

function estadosPosibles(v) {
    if (v.Estado === 'Cancelado') return ['Registrado'];
    if (v.Estado === 'Sin_carga') return [esDirecto(v) ? 'En_viaje' : 'Registrado'];
    var flujo = flujoDeViaje(v), i = flujo.indexOf(v.Estado);
    var posibles = flujo.filter(function (e, j) { return e !== 'Facturado' && e !== v.Estado && (i < 0 || Math.abs(j - i) <= 1); });
    if (esDirecto(v) && v.Estado === 'En_viaje') posibles = posibles.concat('Sin_carga');
    return viajeRegistrado(v.Estado) ? posibles.concat('Cancelado') : posibles;
}

function faltanParaFacturar(v) {
    var faltan = [];
    if (!(v.Num_Transporte || '').trim()) faltan.push('N° transporte SAP');
    if (!(v.Num_Remito || '').trim()) faltan.push('número de remito');
    if (!(v.Num_de_Carga || '').trim()) faltan.push('N° entrega Rukas');
    if (!(v.TarifarioID > 0)) faltan.push('tarifa');
    return faltan;
}

function textoOpcionEstado(v, e) {
    if (v.Estado === 'Sin_carga') return 'Había carga: vuelve a ' + (e === 'En_viaje' ? 'en viaje' : 'registrado') + ' y se cobra la tarifa completa.';
    var texto = ESTADOS_VIAJE[e].texto;
    if (e === 'En_viaje' && v.Estado === 'Entregado') texto = 'Todavía no se entregó.';
    if (e === 'Registrado' && v.Estado === 'Listo_para_facturar') texto = 'Deja de estar listo para facturar y se puede editar todo.';
    if (e === 'Registrado' && v.Estado === 'Cancelado') texto = 'Se reactiva: vuelve a ocupar el camión y el chofer, y se recalcula el orden del día.';
    if (v.ChoferID > 0 && e === 'Cancelado') texto += ' Se le avisa al chofer por WhatsApp.';
    if (v.ChoferID > 0 && e === 'Registrado' && v.Estado === 'Cancelado') texto += ' Se le reenvía la hoja de ruta al chofer por WhatsApp.';
    if (e === 'Listo_para_facturar') texto += ' Si querés, completá los datos de la entrega.';
    if (antesDeLaEntrega(v, e) && (v.Resultado_Entrega || v.Fecha_Entrega)) {
        texto += ' Se borran el resultado y la fecha de la entrega.' + (v.Tiene_Evidencia ? ' La evidencia queda adjunta.' : '');
    }
    return texto;
}

var viajeEstado = null;

function abrirModalEstadoViaje(id) {
    var v = SGTLBusquedaViajes.viaje(id);
    if (!v) return;
    viajeEstado = v;
    $('#estadoViajeId').val(id);
    $('#ModalEstadoViajeLabel').text('Cambiar estado del viaje #' + v.Viaje_ID);
    $('#estadoViajeResumen').text((v.Cliente || '') + ' · ' + (v.Origen || '') + ' → ' + (v.Destino || '') +
        (esDirecto(v) ? '' : ' · Transporte ' + (limpio(v.Num_Transporte) || '—')) + ' · Remito ' + (limpio(v.Num_Remito) || '—'));
    $('#estadoViajeActual').html(SGTL.estadoViaje(v.Estado));

    $('#estadoViajeDeposito').append($('#estadoViajeEntrega')).append($('#estadoViajeSinCarga')).append($('#estadoViajeCancelar'));
    SGTL.reiniciarFormulario('#formEstadoViaje', '#alertaEstadoViaje');
    formularioEntrega.reiniciar();
    formularioCancelar.reiniciar();
    formularioSinCarga.reiniciar();
    var faltan = faltanParaFacturar(v);
    var enBorrador = v.EnProforma_ID ? 'No se puede cancelar el viaje: está en el borrador de proforma #' + v.EnProforma_ID + '.' : '';
    var posibles = estadosPosibles(v);
    var futuro = viajeRegistrado(v.Estado) && String(v.Fecha_Inicio || '').substring(0, 10) > SGTL.fechaISO(new Date())
        ? SGTL.fecha(v.Fecha_Inicio) : '';
    SGTL.opcionesEstado('#estadoViajeOpciones', 'estadoViajeNuevo', posibles.map(function (e) {
        var bloqueada = e === 'Listo_para_facturar' && faltan.length > 0;
        if (e === 'Cancelado' && enBorrador) return { valor: e, etiqueta: SGTL.estadoViaje(e), texto: textoOpcionEstado(v, e), deshabilitado: true, motivo: enBorrador };
        if (futuro && (e === 'En_viaje' || e === 'Listo_para_facturar' || e === 'Sin_carga')) {
            return { valor: e, etiqueta: SGTL.estadoViaje(e), texto: textoOpcionEstado(v, e), deshabilitado: true,
                motivo: (e === 'En_viaje' ? 'No se puede iniciar el viaje: es del ' : e === 'Sin_carga' ? 'No se puede marcar sin carga: el viaje es del '
                    : 'No se puede marcar: el viaje es del ') + futuro + '.' };
        }
        return {
            valor: e, etiqueta: SGTL.estadoViaje(e), texto: textoOpcionEstado(v, e), deshabilitado: bloqueada,
            motivo: bloqueada ? 'No se puede marcar: falta cargar ' + faltan.slice(0, -1).join(', ') + (faltan.length > 1 ? ' y ' : '') + faltan[faltan.length - 1] + '.' : ''
        };
    }), { opcional: corrigeEntrega(v) });
    if (posibles.indexOf('Cancelado') >= 0 && !enBorrador) prepararCancelar(v);
    if (posibles.indexOf('Sin_carga') >= 0) prepararSinCarga(v);

    var opcional = corrigeEntrega(v);
    $('#estadoViajeEntregaActual').toggleClass('d-none', !opcional);
    $('#estadoViajePasaAMarca').toggleClass('d-none', opcional);
    $('#estadoViajePasaAAyuda').text(opcional ? 'Dejalo sin elegir para guardar solo los datos de la entrega.' : '');
    if (opcional) $('#estadoViajeEntregaActualLugar').append($('#estadoViajeEntrega'));
    else $('#estadoViajeOpciones .sgtl-opcion-estado[data-valor="' + estadoDeEntrega(v) + '"]').append($('#estadoViajeEntrega'));
    pedirEntrega(esDirecto(v));

    $('#resultadoEntrega').val(v.Resultado_Entrega || '');
    var fe = v.Fecha_Entrega ? String(v.Fecha_Entrega).substring(0, 10) : '';
    if (window.fpEntrega) { fpEntrega.setDate(fe || null, false); fpEntrega.redraw(); } else $('#fechaEntrega').val(fe);
    $('#evidenciaArchivo').val('');
    $('#evidenciaActual').toggle(!!v.Tiene_Evidencia);
    $('#evidenciaVer').attr('href', SGTL.api + '/Viajes/' + id + '/Evidencia');
    bloquearEntrega(false);
    SGTL.modal('#ModalEstadoViaje', 'show');
}

function pedirEntrega(obligatoria) {
    var v = viajeEstado || {};
    reglasEntrega.resultado.requerido = obligatoria ? 'Seleccioná el resultado de la entrega.' : '';
    reglasEntrega.fecha.requerido = obligatoria ? 'Elegí la fecha de entrega.' : '';
    reglasEntrega.evidencia.requerido = obligatoria && !v.Tiene_Evidencia ? 'Adjuntá el remito firmado (o con la nota de rechazo).' : '';
    $('#resultadoEntregaMarca, #fechaEntregaMarca, #evidenciaMarca').toggleClass('text-danger', obligatoria).toggleClass('text-muted', !obligatoria)
        .text(obligatoria ? '*' : '(opcional)');
    $('#evidenciaAyuda').text((obligatoria ? 'Foto o PDF del remito firmado, o con la nota de rechazo.'
        : 'La constancia ya está en Rukas; adjuntala si querés tener el viaje completo en SGTL.') +
        (v.Tiene_Evidencia ? ' Para cambiarla, elegí otro archivo.' : '') + ' JPG, PNG, WEBP o PDF hasta 5 MB.');
    $('#evidenciaQuitarBtn').toggle(!(obligatoria && v.Estado === 'Entregado'));
}

function bloquearEntrega(bloquear) {
    $('#resultadoEntrega, #fechaEntrega, #evidenciaArchivo, #evidenciaQuitarBtn').prop('disabled', bloquear);
    $('#estadoViajeEntregaActualLugar').toggleClass('deshabilitada', bloquear);
    if (bloquear) ['#resultadoEntrega', '#fechaEntrega', '#evidenciaArchivo'].forEach(function (c) { SGTL.limpiarError(c); });
    sincronizarFechasBloqueadas();
}

function leerArchivoBase64(file) {
    return new Promise(function (resolve, reject) {
        var reader = new FileReader();
        reader.onload = function () { resolve(String(reader.result).split(',')[1] || ''); };
        reader.onerror = function () { reject(reader.error); };
        reader.readAsDataURL(file);
    });
}

function subirEvidenciaViaje(id, file) {
    return leerArchivoBase64(file).then(function (b64) {
        return $.ajax({
            url: SGTL.api + '/Viajes/' + id + '/Evidencia',
            type: 'POST',
            contentType: 'application/json',
            data: JSON.stringify({ Nombre_Archivo: file.name, Content_Type: file.type, ContenidoBase64: b64, Usuario: usuarioActual() })
        });
    });
}

function quitarEvidenciaViaje() {
    var id = $('#estadoViajeId').val();
    if (!id) return;
    SGTL.confirmar({
        titulo: '¿Quitar la evidencia adjunta de este viaje?',
        mensaje: 'No se puede deshacer.',
        verbo: 'Quitar',
        peligro: true,
        accion: function () {
            return SGTL.ajax({ url: SGTL.api + '/Viajes/' + id + '/Evidencia?usuario=' + encodeURIComponent(usuarioActual()), type: 'DELETE' },
                'No se pudo quitar la evidencia. Probá de nuevo.')
                .then(function () {
                    $('#evidenciaActual').hide();
                    viajeEstado.Tiene_Evidencia = false;
                    pedirEntrega(esDirecto(viajeEstado));
                    document.dispatchEvent(new CustomEvent('sgtl:viaje-cambiado'));
                    SGTL.toastExito('Evidencia quitada.');
                });
        }
    });
}

function inicioViajeEstado() { return viajeEstado && viajeEstado.Fecha_Inicio ? String(viajeEstado.Fecha_Inicio).substring(0, 10) : ''; }

function diaEntrega(fechas, texto, fp, dia) {
    var inicio = inicioViajeEstado(), fecha = fp.formatDate(dia.dateObj, 'Y-m-d');
    if ((inicio && fecha < inicio) || fecha > SGTL.fechaISO(new Date())) dia.classList.add('flatpickr-disabled');
}

var reglasEntrega = {
    resultado: { id: 'resultadoEntrega' },
    evidencia: {
        id: 'evidenciaArchivo',
        validar: function (valor, campo) {
            var file = (campo.files || [])[0];
            if (!file) return '';
            if (['image/jpeg', 'image/png', 'image/webp', 'application/pdf'].indexOf(file.type) < 0) return 'Tiene que ser una imagen (JPG, PNG o WEBP) o un PDF.';
            return file.size > 5 * 1024 * 1024 ? 'No puede pesar más de 5 MB.' : '';
        }
    },
    fecha: {
        id: 'fechaEntrega',
        validar: function (fecha) {
            var inicio = inicioViajeEstado();
            if (inicio && fecha < inicio) return 'No puede ser anterior al inicio del viaje (' + SGTL.fecha(inicio) + ').';
            return fecha > SGTL.fechaISO(new Date()) ? 'No puede ser posterior a hoy.' : '';
        }
    }
};
var formularioEntrega = SGTL.validador([
    reglasEntrega.resultado,
    reglasEntrega.fecha,
    reglasEntrega.evidencia
]);

var formularioCancelar = SGTL.validador([{ id: 'motivoCancelado', requerido: 'Completá el motivo.' }]);
function prepararCancelar(v) {
    $('#estadoViajeOpciones .sgtl-opcion-estado[data-valor="Cancelado"]').append($('#estadoViajeCancelar'));
    $('#cancelarQuePasa').addClass('d-none').text('');
    SGTL.ajax({ url: SGTL.api + '/Viajes/' + v.Viaje_ID + '/AlEliminar', type: 'GET' }).catch(function () { return null; }).then(function (r) {
        if (!r || !r.Mensaje || !viajeEstado || viajeEstado.Viaje_ID !== v.Viaje_ID) return;
        $('#cancelarQuePasa').text('Al guardar, ' + r.Mensaje.charAt(0).toLowerCase() + r.Mensaje.slice(1)).removeClass('d-none');
    });
}

var formularioSinCarga = SGTL.validador([{
    id: 'fechaSinCarga', requerido: 'Elegí la fecha.',
    validar: function (fecha) {
        var inicio = inicioViajeEstado();
        if (inicio && fecha < inicio) return 'No puede ser anterior al inicio del viaje (' + SGTL.fecha(inicio) + ').';
        return fecha > SGTL.fechaISO(new Date()) ? 'No puede ser posterior a hoy.' : '';
    }
}]);
function prepararSinCarga(v) {
    var tarjeta = $('#estadoViajeOpciones .sgtl-opcion-estado[data-valor="Sin_carga"]');
    tarjeta.append($('#estadoViajeSinCarga'));
    $('#observacionSinCarga').val('');
    var hoy = SGTL.fechaISO(new Date()), inicio = inicioViajeEstado();
    var fecha = inicio && inicio > hoy ? '' : hoy;
    if (window.fpSinCarga) { fpSinCarga.setDate(fecha || null, false); fpSinCarga.redraw(); } else $('#fechaSinCarga').val(fecha);
    if (!(v.Importe_Base > 0)) return;
    SGTL.ajax({ url: SGTL.api + '/Tarifario/Vigente', type: 'GET', data: { fecha: String(v.Fecha_Inicio || '').substring(0, 10), clienteId: v.ClienteID || 0 } })
        .catch(function () { return null; }).then(function (t) {
        if (!t || !viajeEstado || viajeEstado.Viaje_ID !== v.Viaje_ID) return;
        var sinCarga = redondear(v.Importe_Base * t.Falso_Flete_Porcentaje / 100);
        var adicionales = v.Estadia_Modulos > 0 && t.Estadia_Modulo > 0 ? redondear(t.Estadia_Modulo * v.Estadia_Modulos) : 0;
        tarjeta.find('.sgtl-opcion-estado-texto').first().text('Llegó al origen y no había carga. Se cobra el ' + porcentaje(t.Falso_Flete_Porcentaje)
            + ' de la tarifa' + (adicionales > 0
                ? ' (' + SGTL.monto(sinCarga) + ') más los adicionales (' + SGTL.monto(adicionales) + '): '
                    + SGTL.monto(redondear(sinCarga + adicionales)) + '.'
                : ': ' + SGTL.monto(sinCarga) + '.')
            + (v.Vuelta_Vacia_Porcentaje > 0 ? ' Se quita la vuelta vacía: no llegó al destino.' : ''));
    });
}

function confirmarEstadoViaje(evento) {
    if (evento) evento.preventDefault();
    var id = $('#estadoViajeId').val();
    var v = SGTLBusquedaViajes.viaje(id);
    if (!v) return;
    var elegido = SGTL.estadoElegido('#estadoViajeOpciones');
    var nuevo = elegido || (corrigeEntrega(v) ? v.Estado : '');
    if (!nuevo) {
        $('#estadoViajeOpciones').addClass('is-invalid');
        SGTL.avisoFormulario('#alertaEstadoViaje', 'Elegí el estado nuevo.');
        return;
    }
    if (nuevo === 'Sin_carga') {
        formularioSinCarga.validarTodo();
        if (!SGTL.revisarFormulario('#formEstadoViaje', '#alertaEstadoViaje')) return;
        guardarEstadoViaje(v, { Estado: nuevo, Fecha_Entrega: $('#fechaSinCarga').val(), Motivo: $('#observacionSinCarga').val().trim(),
            Usuario: usuarioActual() }, null);
        return;
    }
    if (nuevo === 'Cancelado') {
        formularioCancelar.validarTodo();
        if (!SGTL.revisarFormulario('#formEstadoViaje', '#alertaEstadoViaje')) return;
        guardarEstadoViaje(v, { Estado: nuevo, Motivo: $('#motivoCancelado').val().trim(), Usuario: usuarioActual() }, null);
        return;
    }
    var conEntrega = nuevo === estadoDeEntrega(v);
    if (conEntrega) {
        formularioEntrega.validarTodo();
        if (!SGTL.revisarFormulario('#formEstadoViaje', '#alertaEstadoViaje')) return;
    }
    var borra = antesDeLaEntrega(v, nuevo);
    var dto = {
        Estado: nuevo,
        Resultado_Entrega: conEntrega ? ($('#resultadoEntrega').val() || null) : (borra ? null : (v.Resultado_Entrega || null)),
        Fecha_Entrega: conEntrega ? ($('#fechaEntrega').val() || null) : (borra ? null : (v.Fecha_Entrega ? String(v.Fecha_Entrega).substring(0, 10) : null)),
        Usuario: usuarioActual()
    };
    var file = conEntrega ? ($('#evidenciaArchivo')[0].files || [])[0] : null;
    guardarEstadoViaje(v, dto, file);
}

function guardarEstadoViaje(v, dto, file) {
    var id = v.Viaje_ID;
    var listo = SGTL.procesando('#guardarEstadoBtn');
    var subida = file ? subirEvidenciaViaje(id, file) : $.Deferred().resolve().promise();
    $.when(subida)
        .then(function () {
            return $.ajax({
                url: SGTL.api + '/Viajes/' + id + '/Estado',
                type: 'POST',
                contentType: 'application/json',
                data: JSON.stringify(dto)
            });
        })
        .done(function (r) {
            listo();
            SGTL.modal('#ModalEstadoViaje', 'hide');
            document.dispatchEvent(new CustomEvent('sgtl:viaje-cambiado'));
            var flujo = flujoDeViaje(v);
            if (dto.Estado === 'Cancelado' || v.Estado === 'Cancelado' || dto.Estado === 'Sin_carga' || v.Estado === 'Sin_carga') {
                var texto = (r && r.Message) || ('Viaje #' + id + (dto.Estado === 'Cancelado' ? ' cancelado.' : ' reactivado.'));
                SGTL.toastExito(window.SGTLOrdenDelDia ? SGTLOrdenDelDia.textoGuardado(texto, r && r.Orden) : texto);
                if (dto.Estado === 'Cancelado') {
                    SGTL.avisarWhatsApp(r && r.WhatsApp, {
                        exito: 'Se le avisó al chofer por WhatsApp que el viaje se canceló.',
                        error: 'El viaje se canceló, pero no se pudo avisar al chofer por WhatsApp. Avisale por otro medio.'
                    });
                }
                else if (v.Estado === 'Cancelado') SGTL.avisarWhatsApp(r && r.WhatsApp);
            }
            else if (dto.Estado === v.Estado) SGTL.toastExito('Datos de la entrega del viaje #' + id + ' guardados.');
            else SGTL.toastExito('Viaje #' + id + (flujo.indexOf(dto.Estado) < flujo.indexOf(v.Estado) ? ' vuelve a ' : ' ') + ESTADOS_VIAJE[dto.Estado].aviso + '.');
        })
        .fail(function (xhr) {
            listo();
            SGTL.avisoFormulario('#alertaEstadoViaje', xhr && xhr.status !== undefined ? parsearError(xhr) : 'No se pudo leer el archivo seleccionado.');
        });
}

function sincronizarFechasBloqueadas() {
    [window.fpInicio, window.fpFin, window.fpEntrega].forEach(function (fp) {
        if (fp && fp.altInput) fp.altInput.disabled = fp.input.disabled;
    });
}
