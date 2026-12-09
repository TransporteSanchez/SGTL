var origenesData = {}, destinosData = {}, choferesData = {}, camionesData = {};
var conservarKmGuardado = false, viajeBloqueado = false, presupuestoDelViaje = null, viajeTarifaEditable = false;
function rutaFija() { return (viajeBloqueado && !viajeTarifaEditable) || !!presupuestoDelViaje; }
var distanciaManual = false, errorGoogleRuta = '', kmGuardadoViaje = '';
var viajeEditado = null;
var baseTarifa = null, tarifarioSeq = 0, tarifariosPorFecha = {}, inicioVisto = '';
var formularioViaje = null;
var cambiosViaje = null;
const ETIQUETA_RUKAS = '<span class="badge rounded-pill bg-white text-dark border">Rukas</span>';
const ENLACE_TARIFAS = '<a href="gestion-tarifas.html" class="alert-link" target="_blank" rel="noopener">Gestionar tarifas</a>';

function usuarioActual() { return localStorage.getItem('username') || 'sistema'; }

function parsearError(xhr) {
    if (xhr && xhr.status === 401) return SGTL.mensajeError(xhr);
    try {
        var r = xhr.responseJSON;
        if (!r && xhr.responseText) { r = JSON.parse(xhr.responseText); }
        if (xhr.status === 400 || xhr.status === 409) {
            if (Array.isArray(r)) { return r.map(function (e) { return e.ErrorMessage || e; }).join(' '); }
            if (r && r.error) { return r.error; }
            if (r && r.Message) { return r.Message; }
        }
    } catch (e) { }
    return 'Ocurrió un error. Revisá los datos y probá de nuevo.';
}
function mostrarAlertaModal(msg) {
    SGTL.avisoFormulario('#alertaCompletaCampos', msg);
    $('#ModalAltaViaje').scrollTop(0);
}

function kmNumero(valor) {
    var t = String(valor == null ? '' : valor).trim();
    if (t.indexOf(',') >= 0) t = t.replace(/\./g, '').replace(',', '.');
    var n = Number(t);
    return t && isFinite(n) ? n : NaN;
}
var segundosRuta = null;
function mostrarKm(valor) {
    var n = kmNumero(valor);
    $('#rutaKm').text(isNaN(n) ? '' : SGTL.km(n) + ' km' + (segundosRuta && window.SGTLGoogleMaps ? ' · ' + SGTLGoogleMaps.textoDuracion(segundosRuta) : ''));
}

function setTarifaInfo(html, tipo) {
    $('#tarifaInfo').removeClass('sgtl-totales alert alert-warning py-2 mb-0 small text-muted')
        .addClass(tipo === 'ok' ? 'sgtl-totales' : (tipo === 'falta' ? 'alert alert-warning py-2 mb-0 small' : 'small text-muted'))
        .html(html || '');
    limpiarErrorTarifa();
}
function limpiarErrorTarifa() {
    $('input[name="tipoTarifa"]').removeClass('is-invalid');
    $('#tarifaError').removeClass('d-block').text('');
}
function conEnlaces(texto) {
    return SGTL.escapar(texto).replace('Gestionar tarifas', ENLACE_TARIFAS)
        .replace('Gestionar camiones', '<a href="gestion-camiones.html" target="_blank" rel="noopener">Gestionar camiones</a>');
}
function redondear(v) { return Math.round(Number(v) * 100) / 100; }
function porcentaje(v) { return Number(v).toLocaleString('es-AR', { maximumFractionDigits: 2 }) + ' %'; }
const ADICIONALES = [
    { codigo: 'espera_1_6', nombre: 'Espera entre 1 y 6 hs', modulos: 1 },
    { codigo: 'espera_6_12', nombre: 'Espera entre 6 y 12 hs', modulos: 2 },
    { codigo: 'espera_12_18', nombre: 'Espera entre 12 y 18 hs', modulos: 3 },
    { codigo: 'espera_18_24', nombre: 'Espera entre 18 y 24 hs', modulos: 4 },
    { codigo: 'espera_24_36', nombre: 'Espera entre 24 y 36 hs', modulos: 6 },
    { codigo: 'espera_36_48', nombre: 'Espera entre 36 y 48 hs', modulos: 8 },
    { codigo: 'espera_48_72', nombre: 'Espera entre 48 y 72 hs', modulos: 12 },
    { codigo: 'espera_72_96', nombre: 'Espera entre 72 y 96 hs', modulos: 16 },
    { codigo: 'descarga', nombre: 'Adicional por descarga', modulos: 1 },
    { codigo: 'descarga_espera', nombre: 'Descarga + espera', modulos: 2 },
    { codigo: 'repaletizado', nombre: 'Repaletizado', modulos: 2 },
    { codigo: 'repaletizado_estadia', nombre: 'Repaletizado + estadía', modulos: 3 },
    { codigo: 'estadia', nombre: 'Estadía (módulos de 6 hs)', modulos: 1 }
];
const VUELTA_VACIA = 'vuelta_vacia';
const PORCENTAJES_VUELTA_VACIA = [10, 20, 23, 30, 40, 45, 50, 60, 70];
var estadiaPlataforma = 0;

function adicionalFijo(codigo) { return ADICIONALES.filter(function (a) { return a.codigo === codigo; })[0] || null; }
function textoModulos(n) { return n + (n === 1 ? ' módulo' : ' módulos'); }

function agregarFilaAdicional(a) {
    a = a || {};
    var fila = $('<div class="row g-2 align-items-start sgtl-adicional"></div>');
    var codigo = $('<select class="form-select adic-codigo" aria-label="Adicional"></select>')
        .append($('<option></option>').val('').text('Elegí un adicional'));
    ADICIONALES.forEach(function (x) { codigo.append($('<option></option>').val(x.codigo).text(x.nombre + ' · ' + textoModulos(x.modulos))); });
    codigo.append($('<option></option>').val(VUELTA_VACIA).text('Vuelta vacía · un porcentaje del flete'));
    codigo.val(a.Codigo || '');
    var cantidad = $('<input type="text" inputmode="numeric" maxlength="2" class="form-control adic-cantidad" aria-label="Cantidad" autocomplete="off">')
        .val(a.Cantidad > 0 ? a.Cantidad : 1);
    var porcentajeVv = $('<select class="form-select adic-porcentaje" aria-label="Porcentaje de la vuelta vacía"></select>');
    PORCENTAJES_VUELTA_VACIA.forEach(function (p) { porcentajeVv.append($('<option></option>').val(p).text(p + ' %')); });
    if (a.Porcentaje) porcentajeVv.val(String(Number(a.Porcentaje)));
    var comentario = $('<input type="text" maxlength="200" class="form-control adic-comentario" aria-label="Comentario del adicional" autocomplete="off">')
        .attr('placeholder', 'Comentario').val(a.Comentario || '');
    var quitar = $('<button type="button" class="btn btn-outline-danger adic-quitar" data-bs-toggle="tooltip" title="Quitar adicional" aria-label="Quitar adicional">'
        + '<i class="bi bi-trash" aria-hidden="true"></i></button>');
    fila.append($('<div class="col-12 col-md-6"></div>').append(codigo))
        .append($('<div class="col-4 col-md-2"></div>').append(cantidad, porcentajeVv))
        .append($('<div class="col"></div>').append(comentario))
        .append($('<div class="col-auto"></div>').append(quitar));
    $('#listaAdicionales').append(fila);
    ajustarFilaAdicional(fila);
    return fila;
}
function ajustarFilaAdicional(fila) {
    var vv = fila.find('.adic-codigo').val() === VUELTA_VACIA;
    fila.find('.adic-cantidad').toggleClass('d-none', vv);
    fila.find('.adic-porcentaje').toggleClass('d-none', !vv);
}
function leerAdicionales() {
    return $('#listaAdicionales .sgtl-adicional').toArray().map(function (el) {
        var f = $(el), codigo = f.find('.adic-codigo').val();
        if (!codigo) return null;
        var vv = codigo === VUELTA_VACIA;
        return {
            Codigo: codigo,
            Cantidad: vv ? 1 : (parseInt(f.find('.adic-cantidad').val(), 10) || 0),
            Porcentaje: vv ? Number(f.find('.adic-porcentaje').val()) : null,
            Comentario: (f.find('.adic-comentario').val() || '').trim()
        };
    }).filter(Boolean);
}
function estadiaModulos() {
    if (clienteConPlataforma()) return estadiaPlataforma;
    return leerAdicionales().reduce(function (total, a) {
        var fijo = adicionalFijo(a.Codigo);
        return total + (fijo ? fijo.modulos * Math.max(a.Cantidad, 0) : 0);
    }, 0);
}
function vueltaVaciaPorcentaje() {
    if (clienteConPlataforma()) return 0;
    var vv = leerAdicionales().filter(function (a) { return a.Codigo === VUELTA_VACIA; })[0];
    return vv ? vv.Porcentaje : 0;
}
function validarAdicionales() {
    var bien = true, vueltas = 0;
    $('#listaAdicionales .sgtl-adicional').each(function () {
        var f = $(this), codigo = f.find('.adic-codigo'), cantidad = f.find('.adic-cantidad');
        SGTL.limpiarError(codigo[0]);
        SGTL.limpiarError(cantidad[0]);
        if (!codigo.val()) { SGTL.marcarError(codigo[0], 'Adicional sin elegir: elegí uno o quitá la fila.'); bien = false; return; }
        if (codigo.val() === VUELTA_VACIA) {
            if (sinCargaGuardado) { SGTL.marcarError(codigo[0], 'Vuelta vacía de más: el viaje está sin carga.'); bien = false; }
            else if (++vueltas > 1) { SGTL.marcarError(codigo[0], 'Vuelta vacía repetida: va una sola por viaje.'); bien = false; }
            return;
        }
        var n = parseInt(cantidad.val(), 10);
        if (!(n >= 1 && n <= 99) || !/^\d+$/.test((cantidad.val() || '').trim())) {
            SGTL.marcarError(cantidad[0], 'Cantidad de 1 a 99.'); bien = false;
        }
    });
    if (bien && estadiaModulos() > 99) {
        SGTL.marcarError($('#listaAdicionales .adic-codigo').last()[0], 'Adicionales de más: suman ' + estadiaModulos() + ' módulos y el máximo es 99.');
        bien = false;
    }
    return bien;
}
function cargarAdicionales(v) {
    $('#listaAdicionales').empty();
    estadiaPlataforma = v && v.Estadia_Modulos > 0 ? v.Estadia_Modulos : 0;
    var lista = [];
    try { lista = v && v.Adicionales ? JSON.parse(v.Adicionales) : []; } catch (e) { lista = []; }
    if (!lista.length && estadiaPlataforma > 0) lista = [{ Codigo: 'estadia', Cantidad: estadiaPlataforma }];
    lista.forEach(agregarFilaAdicional);
}

function tarifarioVigente(fecha) {
    var cliente = $('#clienteSelect').val() || 0, clave = fecha + '|' + cliente;
    if (!fecha) return Promise.resolve(null);
    if (!tarifariosPorFecha[clave]) {
        tarifariosPorFecha[clave] = SGTL.ajax({ url: SGTL.api + '/Tarifario/Vigente', type: 'GET', data: { fecha: fecha, clienteId: cliente } })
            .catch(function () { return null; });
    }
    return tarifariosPorFecha[clave];
}
function actualizarAyudaAdicionales() {
    tarifarioVigente(fechaInicioViaje()).then(function (t) {
        $('#estadiaAyuda').text(t ? 'Módulo de ' + t.Estadia_Horas_Modulo + ' hs: ' + SGTL.monto(t.Estadia_Modulo) + '. La espera corre después de '
            + t.Estadia_Desde_Horas + ' hs desde la citación (' + t.Estadia_Desde_Horas_Larga + ' hs si son más de ' + t.Km_Banda3
            + ' km). La vuelta vacía es un porcentaje del flete.' : 'La vuelta vacía es un porcentaje del flete.');
    });
}

var sinCargaGuardado = false;
function mostrarImporte() {
    if (!baseTarifa) return;
    var base = baseTarifa, falso = sinCargaGuardado, modulos = estadiaModulos(), vacia = vueltaVaciaPorcentaje();
    var pintar = function (t) {
        var total = Number(base.importe), partes = [];
        if (falso) {
            var conFalso = redondear(base.importe * t.Falso_Flete_Porcentaje / 100);
            partes.push('sin carga (' + porcentaje(t.Falso_Flete_Porcentaje) + '): ' + SGTL.monto(conFalso));
            total = conFalso;
        }
        if (modulos > 0) {
            var estadia = redondear(t.Estadia_Modulo * modulos);
            partes.push('adicionales (' + textoModulos(modulos) + '): ' + SGTL.monto(estadia));
            total = redondear(total + estadia);
        }
        if (vacia > 0 && !falso) {
            var vuelta = redondear(base.importe * vacia / 100);
            partes.push('vuelta vacía (' + porcentaje(vacia) + '): ' + SGTL.monto(vuelta));
            total = redondear(total + vuelta);
        }
        var html = '<strong>' + SGTL.monto(total) + '</strong> <span>sin IVA · ' + SGTL.escapar(base.detalle)
            + (partes.length ? ': ' + SGTL.monto(base.importe) + ' · ' + SGTL.escapar(partes.join(' · ')) : '') + '</span>';
        if (rutaFija()) $('#fijoTarifa').html(html); else setTarifaInfo(html, 'ok');
    };
    if (!falso && !modulos) { pintar(null); return; }
    var fecha = fechaInicioViaje();
    tarifarioVigente(fecha).then(function (t) {
        if (base !== baseTarifa) return;
        if (t) { pintar(t); return; }
        var aviso = 'No hay una tabla de tarifas vigente el ' + SGTL.fecha(fecha) + ' para calcular el viaje sin carga y los adicionales. Cargala en ' + ENLACE_TARIFAS + '.';
        if (rutaFija()) $('#fijoTarifa').html(aviso); else setTarifaInfo(aviso, 'falta');
    });
}
function ponerBase(importe, detalle) {
    baseTarifa = { importe: Number(importe), detalle: detalle };
    mostrarImporte();
}

function tipoTarifa() { return $('input[name="tipoTarifa"]:checked').val() || ''; }
function tarifaEditable() { return !rutaFija(); }
function resolverTarifa() {
    if (!tarifaEditable()) return;
    if (!tipoTarifa()) $('#tarifaTipoFija').prop('checked', true);
    resolverTarifario();
}
function resolverTarifaSegunKm() { resolverTarifa(); }
function fechaInicioViaje() { return String($('#fechaInicio').val() || '').substring(0, 10); }
var fechasVistas = '';
function fechasDelViaje() { return ($('#fechaInicio').val() || '') + '|' + ($('#fechaFin').val() || ''); }
function resolverTarifario() {
    var seq = ++tarifarioSeq, km = kmNumero($('#distanciaKm').val()), camion = $('#camionSelect').val();
    var modo = tipoTarifa() === 'km' ? 'km' : 'fija';
    $('#tarifarioId').val('');
    baseTarifa = null;
    if (!$('#fechaInicio').val()) { mostrarOrden(null); setTarifaInfo('Completá el inicio para calcular la tarifa.'); return; }
    if (!camion) { mostrarOrden(null); setTarifaInfo('Elegí el camión para calcular la tarifa.'); return; }
    if (!(km > 0)) {
        mostrarOrden(null);
        setTarifaInfo(distanciaManual ? 'Cargá la distancia para calcular la tarifa.' : 'Elegí origen y destino para calcular la distancia y la tarifa.');
        return;
    }
    setTarifaInfo('Calculando la tarifa…');
    SGTL.ajax({
        url: SGTL.api + '/Tarifario/Calcular', type: 'GET',
        data: {
            tarifa: modo, fechaInicio: $('#fechaInicio').val(), camionId: camion, km: km, viajeId: $('#viajeIdEdicion').val() || 0,
            clienteId: $('#clienteSelect').val() || 0, origenId: $('#origenSelect').val() || 0, destinoId: $('#destinoSelect').val() || 0
        }
    }).then(function (r) {
        if (seq !== tarifarioSeq) return;
        mostrarOrden(r.Orden);
        $('#tarifarioId').val(r.TarifarioID);
        ponerBase(r.ImporteBase, r.TarifaDetalle);
    }).catch(function (e) {
        if (seq !== tarifarioSeq) return;
        mostrarOrden(null);
        var r = e.xhr && e.xhr.responseJSON;
        setTarifaInfo(r && r.Mensaje ? conEnlaces(r.Mensaje) : SGTL.escapar(e.mensajeUsuario), 'falta');
    });
}
function mostrarOrden(orden) {
    var linea = orden && orden.Linea ? orden.Linea : '';
    $('#vueltaLinea').text(linea).toggleClass('d-none', !linea);
    if (window.SGTLOrdenDelDia) SGTLOrdenDelDia.dibujar('#ordenDelDia', orden, { fecha: fechaInicioViaje(), modo: 'formulario' });
}
function cargarOrdenGuardado(id) {
    SGTL.ajax({ url: SGTL.api + '/Viajes/' + id + '/Orden', type: 'GET' }).then(function (r) {
        if (String($('#viajeIdEdicion').val()) !== String(id) || !r) return;
        mostrarOrden({ Linea: r.Linea, Grupo: r.Grupo, Avisos: [] });
    }, function () { });
}

function importeGuardado(v) {
    return Promise.resolve(v.Importe_Base != null ? { importe: v.Importe_Base, detalle: v.Tarifa_Detalle || 'tarifa guardada' } : null);
}

function cambioHojaDeRuta() {
    var o = viajeEditado;
    return (o.ChoferID > 0 ? String(o.ChoferID) : '') !== String($('#choferSelect').val() || '')
        || String(o.OrigenID) !== String($('#origenSelect').val()) || String(o.DestinoID) !== String($('#destinoSelect').val())
        || o.inicio !== $('#fechaInicio').val();
}
function cambioAsignacionEnViaje() {
    var o = viajeEditado;
    return !!(viajeBloqueado && o && !$('#camionSelect').prop('disabled')
        && (String(o.CamionID || '') !== String($('#camionSelect').val() || '') || String(o.ChoferID > 0 ? o.ChoferID : '') !== String($('#choferSelect').val() || '')));
}
function actualizarMotivoAsignacion() {
    var pide = cambioAsignacionEnViaje();
    $('#grupoMotivoAsignacion').toggleClass('d-none', !pide);
    if (!pide) SGTL.limpiarError('#motivoAsignacion');
}
function actualizarAvisoWhatsApp() {
    var ch = choferesData[$('#choferSelect').val()];
    var texto = '';
    if (ch && cambioAsignacionEnViaje() && String(viajeEditado.ChoferID) !== String($('#choferSelect').val())) {
        texto = 'Al guardar, <strong>' + SGTL.escapar(nombreChofer(ch)) + '</strong> recibe la hoja de ruta por WhatsApp.';
    } else if (ch && !viajeBloqueado) {
        texto = !viajeEditado || cambioHojaDeRuta()
            ? 'Al guardar, <strong>' + SGTL.escapar(nombreChofer(ch)) + '</strong> recibe la hoja de ruta por WhatsApp.'
            : 'Si cambiás ' + (presupuestoDelViaje ? 'el chofer o el inicio' : 'el chofer, el recorrido o el inicio') + ', se le reenvía la hoja de ruta por WhatsApp.';
    }
    var anterior = viajeEditado && viajeEditado.ChoferID > 0 && String(viajeEditado.ChoferID) !== String($('#choferSelect').val() || '')
        && (cambioAsignacionEnViaje() || !viajeBloqueado) ? choferesData[viajeEditado.ChoferID] : null;
    if (anterior) {
        var quien = 'a <strong>' + SGTL.escapar(nombreChofer(anterior)) + '</strong> se le avisa';
        texto = texto ? texto.slice(0, -1) + ' y ' + quien + ' que ya no tiene el viaje.'
            : 'Al guardar, ' + quien + ' por WhatsApp que ya no tiene el viaje.';
    }
    $('#avisoWhatsApp').toggleClass('d-none', !texto).html(texto);
}

function viajeRegistrado(estado) { return !estado || estado === 'Registrado'; }
function tituloEdicionViaje(estado, id) {
    return (viajeRegistrado(estado) ? 'Editar viaje #' : 'Completar el viaje #') + id;
}

function etiquetaInformativa(texto) { return '<span class="badge rounded-pill bg-white text-dark border">' + SGTL.escapar(texto) + '</span>'; }
function etiquetasDelViaje(v) {
    var html = SGTL.estadoViaje(v.Estado || 'Registrado');
    if (v.EnProforma_ID) html += ' ' + etiquetaInformativa('En ' + (v.EnProforma_Numero || ('borrador de proforma #' + v.EnProforma_ID)));
    if (v.Presupuesto_ID) html += ' ' + etiquetaInformativa('Del presupuesto #' + v.Presupuesto_ID);
    return html;
}
function textoRecorridoFijo() {
    var o = origenesData[$('#origenSelect').val()], d = destinosData[$('#destinoSelect').val()];
    return '<div><strong>' + SGTL.escapar($('#clienteSelect option:selected').text()) + '</strong>' + (clienteConPlataforma() ? ' ' + ETIQUETA_RUKAS : '') + '</div>' +
        '<div>' + SGTL.escapar(o ? o.Descripcion : '—') + ' → ' + SGTL.escapar(d ? d.Descripcion : '—') + '</div>';
}
function textoAsignacionFija(v, soloFechas) {
    var ch = choferesData[v.ChoferID], cm = camionesData[v.CamionID];
    var fechas = '<div>' + SGTL.fecha(v.Fecha_Inicio, { hora: true }) + ' a ' + SGTL.fecha(v.Fecha_Fin, { hora: true }) + '</div>';
    if (soloFechas) return fechas;
    return fechas +
        '<div><span class="suave">Camión</span> ' + SGTL.escapar(cm ? (cm.Dominio || '').trim() : '—') +
        ' · <span class="suave">Chofer</span> ' + SGTL.escapar(ch ? nombreChofer(ch) : 'sin asignar') + '</div>';
}

function bloquearDatosDelViaje(v) {
    v = v || {};
    var estado = v.Estado;
    viajeBloqueado = !viajeRegistrado(estado);
    presupuestoDelViaje = v.Presupuesto_ID || null;
    viajeTarifaEditable = estado === 'Listo_para_facturar' && clienteConPlataforma() && !presupuestoDelViaje
        && v.EnProforma_Estado !== 'Generada' && v.EnProforma_Estado !== 'Aceptada';
    var recorridoFijo = viajeBloqueado || !!presupuestoDelViaje;
    var cambiaAsignacion = estado === 'En_viaje';
    var asignacionFija = viajeBloqueado && !cambiaAsignacion;
    var tarifaFija = rutaFija();

    SelectClientePredictivo.establecerDeshabilitado('clienteSelect', recorridoFijo);
    if (recorridoFijo) $('#origenSelect, #destinoSelect').prop('disabled', true);
    $('#agregarOrigenViaje, #agregarDestinoViaje').prop('disabled', recorridoFijo || !$('#clienteSelect').val());
    $('#camposRecorrido').toggleClass('d-none', recorridoFijo);
    $('#fijoRecorrido').toggleClass('d-none', !recorridoFijo).html(recorridoFijo ? textoRecorridoFijo() : '');

    $('#fechaInicio, #fechaFin').prop('disabled', viajeBloqueado);
    $('#camionSelect').prop('disabled', asignacionFija);
    SelectClientePredictivo.establecerDeshabilitado('choferSelect', asignacionFija);
    sincronizarFechasBloqueadas();
    $('#camposAsignacion').toggleClass('d-none', asignacionFija);
    $('#camposAsignacion .asignacion-fecha').toggleClass('d-none', cambiaAsignacion);
    $('#fijoAsignacion').toggleClass('d-none', !viajeBloqueado).html(viajeBloqueado ? textoAsignacionFija(v, cambiaAsignacion) : '');
    $('#motivoAsignacion').val('');
    actualizarMotivoAsignacion();

    $('input[name="tipoTarifa"]').prop('disabled', tarifaFija);
    $('#camposTarifa').toggleClass('d-none', tarifaFija);
    $('#tarifaMarca').toggleClass('d-none', tarifaFija);
    $('#fijoTarifa').toggleClass('d-none', !tarifaFija).html('');
    $('#btnRecalcularRuta').toggleClass('d-none', rutaFija());
    if (rutaFija()) usarDistanciaManual(false);

    var aviso = '', tipo = 'warning';
    if (viajeBloqueado) {
        var plataforma = clienteConPlataforma();
        if (viajeTarifaEditable) aviso = 'Listo para facturar: completás los números y podés corregir la tarifa y los km.';
        else aviso = (estado === 'En_viaje' ? 'Ya salió' : (estado === 'Entregado' ? 'Ya se entregó'
                : (estado === 'Sin_carga' ? 'Quedó sin carga' : 'Listo para facturar')))
            + ': se completan ' + (plataforma ? 'los números de referencia' : 'el remito y los adicionales')
            + (estado === 'En_viaje' ? ', y se puede cambiar el camión o el chofer. Si cambia el recorrido, registrá otro viaje.' : '.');
    } else if (presupuestoDelViaje) {
        tipo = 'info';
        aviso = 'El cliente, el recorrido, los km y la tarifa son los del presupuesto #' + presupuestoDelViaje + '.';
    }
    $('#avisoViajeBloqueado').removeClass('alert-warning alert-info').addClass('alert-' + tipo).toggleClass('d-none', !aviso).text(aviso);
    aplicarReglasTipoCliente();
}

function resetFormViaje() {
    viajeEditado = null;
    SGTL.reiniciarFormulario('#FormAltaViaje', '#alertaCompletaCampos');
    if (formularioViaje) formularioViaje.reiniciar();
    if (window.fpInicio) fpInicio.clear();
    if (window.fpFin) fpFin.clear();
    $('#viajeIdEdicion, #tarifarioId, #distanciaKm').val('');
    $('#tarifaTipoFija').prop('checked', true);
    inicioVisto = '';
    segundosRuta = null;
    mostrarOrden(null);
    ocupado = { CamionID: '', ChoferID: '' };
    $('#precioRevisarViaje').empty();
    baseTarifa = null;
    sinCargaGuardado = false;
    cargarAdicionales(null);
    bloquearDatosDelViaje(null);
    $('#origenSelect').prop('disabled', true).html('<option value="">Elegí el cliente</option>');
    $('#destinoSelect').prop('disabled', true).html('<option value="">Elegí el cliente</option>');
    $('#agregarOrigenViaje, #agregarDestinoViaje').prop('disabled', true);
    SelectClientePredictivo.sincronizar('clienteSelect');
    SelectClientePredictivo.sincronizar('choferSelect');
    $('#etiquetasViaje').empty();
    kmGuardadoViaje = '';
    setTarifaInfo('Elegí origen y destino para calcular la distancia y la tarifa.');
    limpiarRutaViaje();
    aplicarReglasTipoCliente();
    actualizarAyudaAdicionales();
}

function abrirModalAltaViaje() {
    resetFormViaje();
    $('#tituloViaje').text('Registrar viaje');
    cargarClientesViaje();
    cargarCamionesViaje();
    cargarChoferesViaje();
    cargarOrigenesDestinos();
    cambiosViaje.limpiar();
    SGTL.modal('#ModalAltaViaje', 'show');
}

function abrirModalEditarViaje(id) {
    resetFormViaje();
    $('#viajeIdEdicion').val(id);
    var deLaTabla = SGTLBusquedaViajes.viaje(id);
    $('#tituloViaje').text(tituloEdicionViaje(deLaTabla && deLaTabla.Estado, id));
    $.when(cargarClientesViaje(), cargarCamionesViaje(), cargarChoferesViaje(), cargarOrigenesDestinos()).always(function () {
        $.ajax({ url: SGTL.api + '/Viajes/' + id, type: 'GET' })
            .done(function (v) {
                if (v.Facturada === true || v.Estado === 'Facturado') {
                    SGTL.toastError('El viaje #' + id + ' está facturado: no se puede modificar.');
                    return;
                }
                if (v.Estado === 'Cancelado') {
                    SGTL.toastError('No se puede editar el viaje #' + id + ': está cancelado.');
                    return;
                }
                $('#tituloViaje').text(tituloEdicionViaje(v.Estado, id));
                $('#etiquetasViaje').html(etiquetasDelViaje(v));
                $('#clienteSelect').val(v.ClienteID);
                SelectClientePredictivo.sincronizar('clienteSelect');
                aplicarReglasTipoCliente();
                $('#agregarOrigenViaje, #agregarDestinoViaje').prop('disabled', !v.ClienteID);
                filtrarOrigenDestino(v.ClienteID, v.OrigenID, v.DestinoID);
                var cm = camionesData[v.CamionID];
                asegurarOpcion('#camionSelect', v.CamionID, cm ? (cm.Dominio || '').trim() + ' (inactivo)' : 'Camión #' + v.CamionID);
                $('#camionSelect').val(v.CamionID);
                var ch = choferesData[v.ChoferID];
                asegurarOpcion('#choferSelect', v.ChoferID, ch ? textoChofer(ch) + ' (inactivo)' : 'Chofer #' + v.ChoferID);
                $('#choferSelect').val(v.ChoferID > 0 ? v.ChoferID : '');
                SelectClientePredictivo.sincronizar('choferSelect');
                $('#distanciaKm').val((v.Distancia_KM || '').toString().trim());
                kmGuardadoViaje = $('#distanciaKm').val();
                conservarKmGuardado = !!kmGuardadoViaje;
                mostrarKm(kmGuardadoViaje);
                $('#numeroTransporte').val((v.Num_Transporte || '').trim());
                $('#numeroRemito').val((v.Num_Remito || '').trim());
                $('#numeroCarga').val((v.Num_de_Carga || '').trim());
                if (window.fpInicio) fpInicio.setDate(v.Fecha_Inicio, false); else $('#fechaInicio').val(String(v.Fecha_Inicio || '').substring(0, 16));
                if (window.fpFin) fpFin.setDate(v.Fecha_Fin, false); else $('#fechaFin').val(String(v.Fecha_Fin || '').substring(0, 16));
                fechasVistas = fechasDelViaje();
                inicioVisto = $('#fechaInicio').val();
                if (v.TarifarioID > 0) {
                    $(v.Tarifa_Modo === 'Km' ? '#tarifaTipoKm' : '#tarifaTipoFija').prop('checked', true);
                    $('#tarifarioId').val(v.TarifarioID);
                    if (v.Vuelta) cargarOrdenGuardado(id);
                }
                if (window.SGTLCambiosTarifa && SGTLCambiosTarifa.avisoPrecio) {
                    SGTLCambiosTarifa.cargar({ viajeId: id }).then(function (filas) {
                        if (String($('#viajeIdEdicion').val()) !== String(id)) return;
                        SGTLCambiosTarifa.avisoPrecio('#precioRevisarViaje', filas, {
                            estado: v.Estado, dePresupuesto: !!(deLaTabla && deLaTabla.Presupuesto_ID),
                            alResolver: function () { abrirModalEditarViaje(id); document.dispatchEvent(new CustomEvent('sgtl:viaje-cambiado')); }
                        });
                    });
                }
                sinCargaGuardado = !!v.Falso_Flete;
                cargarAdicionales(v);
                viajeEditado = { ChoferID: v.ChoferID, CamionID: v.CamionID, OrigenID: v.OrigenID, DestinoID: v.DestinoID, inicio: $('#fechaInicio').val() };
                bloquearDatosDelViaje(v);
                setTarifaInfo('Buscando la tarifa…');
                actualizarAyudaAdicionales();
                importeGuardado(v).then(function (r) {
                    if (!r) { if (rutaFija()) $('#fijoTarifa').text('El viaje no tiene tarifa asignada.'); else setTarifaInfo('El viaje no tiene tarifa asignada.'); return; }
                    ponerBase(r.importe, r.detalle);
                }).catch(function () {
                    if (rutaFija()) $('#fijoTarifa').text('No se pudo leer el importe de la tarifa.');
                    else setTarifaInfo('No se pudo leer el importe de la tarifa guardada.');
                });
                actualizarAvisoWhatsApp();
                cambiosViaje.limpiar();
                SGTL.modal('#ModalAltaViaje', 'show');
            })
            .fail(function () { SGTL.toastError('No se pudo cargar el viaje. Probá de nuevo.'); });
    });
}

function kmCargadosAMano() {
    var km = ($('#distanciaKm').val() || '').toString().trim();
    return distanciaManual && km !== '' && km !== kmGuardadoViaje;
}
function construirViajeDto() {
    var tipo = tipoTarifa();
    var manual = kmCargadosAMano();
    return {
        Km_Manual_Motivo: manual ? ($('#motivoKmManual').val() || '').trim() : '',
        Km_Manual_Error_Google: manual ? errorGoogleRuta : '',
        Cambio_Motivo: cambioAsignacionEnViaje() ? ($('#motivoAsignacion').val() || '').trim() : '',
        OrigenID: parseInt($('#origenSelect').val()) || 0,
        DestinoID: parseInt($('#destinoSelect').val()) || 0,
        Distancia_KM: ($('#distanciaKm').val() || '').toString().trim(),
        Num_Remito: ($('#numeroRemito').val() || '').trim(),
        Num_de_Carga: ($('#numeroCarga').val() || '').trim(),
        Num_Transporte: ($('#numeroTransporte').val() || '').trim(),
        Fecha_Inicio: $('#fechaInicio').val(),
        Fecha_Fin: $('#fechaFin').val(),
        ChoferID: parseInt($('#choferSelect').val()) || 0,
        CamionID: parseInt($('#camionSelect').val()) || 0,
        TarifarioID: parseInt($('#tarifarioId').val()) || 0,
        Tarifa_Modo: tipo === 'km' ? 'Km' : 'Fija',
        Vuelta: null,
        Falso_Flete: sinCargaGuardado,
        Estadia_Modulos: estadiaModulos(),
        Adicionales: clienteConPlataforma() ? null : JSON.stringify(leerAdicionales()),
        Vuelta_Vacia_Porcentaje: vueltaVaciaPorcentaje() || null,
        ClienteID: parseInt($('#clienteSelect').val()) || 0,
        Usu_Alta: usuarioActual(),
        Usu_Modi: usuarioActual()
    };
}
function avisarWhatsApp(wa, textos) {
    if (!wa) return;
    textos = textos || {};
    var ok = textos.exito || 'Se le envió la hoja de ruta al chofer por WhatsApp.';
    if (wa.Sent) { SGTL.toastExito(ok); return; }
    if (wa.Status === 'not_configured') { SGTL.toastError('No se envió WhatsApp: la integración no está configurada.'); return; }
    if (wa.Status === 'payload_error' || wa.Status === 'invalid_phone') {
        SGTL.toastError('No se envió WhatsApp: revisá el teléfono del chofer.');
        return;
    }
    SGTL.toastError(textos.error || 'No se pudo enviar el WhatsApp al chofer. Avisale por otro medio.');
}

function avisarWhatsAppsRespuesta(r) {
    if (!r) return;
    if (r.WhatsAppDesasignado) {
        avisarWhatsApp(r.WhatsAppDesasignado, {
            exito: 'Se avisó al chofer anterior por WhatsApp.',
            error: 'No se pudo avisar al chofer anterior por WhatsApp. Avisale por otro medio.'
        });
    }
    avisarWhatsApp(r.WhatsApp);
}

var reglasViaje = {
    cliente: { id: 'clienteBuscar', requerido: 'Seleccioná un cliente.', validar: function () { return $('#clienteSelect').val() ? '' : 'Elegí un cliente de la lista.'; } },
    origen: { id: 'origenSelect', requerido: 'Seleccioná un origen.' },
    destino: { id: 'destinoSelect', requerido: 'Seleccioná un destino.' },
    inicio: { id: 'fechaInicio', requerido: 'Elegí la fecha y hora de inicio.' },
    fin: {
        id: 'fechaFin', requerido: 'Elegí la fecha y hora de fin.',
        validar: function (valor) {
            var fi = $('#fechaInicio').val();
            if (fi && valor < fi) return 'No puede ser anterior al inicio.';
            return window.SGTLGoogleMaps ? SGTLGoogleMaps.errorFin(fi, valor, segundosRuta) : '';
        }
    },
    camion: { id: 'camionSelect', requerido: 'Seleccioná un camión.', validar: function () { return ocupado.CamionID; } },
    chofer: { id: 'choferBuscar', requerido: 'Seleccioná un chofer.', validar: function () { return $('#choferSelect').val() ? ocupado.ChoferID : 'Elegí un chofer de la lista.'; } },
    km: { id: 'kmManual', validar: function (valor) { return kmNumero(valor) > 0 ? '' : 'Escribí los km con números, por ejemplo 146,8.'; } },
    motivo: { id: 'motivoKmManual', requerido: '' },
    motivoAsignacion: { id: 'motivoAsignacion', requerido: '' }
};
function crearFormularioViaje() {
    formularioViaje = SGTL.validador(Object.keys(reglasViaje).map(function (k) { return reglasViaje[k]; }));
    cambiosViaje = SGTL.cambiosSinGuardar('#ModalAltaViaje');
}

function validarTarifa() {
    if (!tarifaEditable() || !$('#origenSelect').val() || !$('#destinoSelect').val()) { limpiarErrorTarifa(); return true; }
    if ($('#tarifarioId').val()) { limpiarErrorTarifa(); return true; }
    $('input[name="tipoTarifa"]').addClass('is-invalid');
    $('#tarifaError').addClass('d-block').text(tipoTarifa() ? 'Falta la tarifa: revisá el aviso de abajo.' : 'Elegí la tarifa: fija o por km.');
    return false;
}

function guardarViaje() {
    reglasViaje.motivo.requerido = kmCargadosAMano() ? 'Completá el motivo.' : '';
    reglasViaje.motivoAsignacion.requerido = cambioAsignacionEnViaje() ? 'Completá el motivo.' : '';
    formularioViaje.validarTodo();
    validarTarifa();
    if (!clienteConPlataforma()) validarAdicionales();
    if (!SGTL.revisarFormulario('#FormAltaViaje', '#alertaCompletaCampos')) {
        var activo = document.activeElement;
        if (activo && activo.closest('.cliente-select-predictivo')) activo.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
        return;
    }

    var dto = construirViajeDto();
    var id = $('#viajeIdEdicion').val();
    var esEdicion = id !== '' && id != null;
    var listo = SGTL.procesando('#confirmarBtn');
    $.ajax({
        url: esEdicion ? (SGTL.api + '/Viajes/' + id) : (SGTL.api + '/Viajes'),
        type: esEdicion ? 'PUT' : 'POST',
        contentType: 'application/json',
        data: JSON.stringify(dto),
        success: function (r) {
            listo();
            cambiosViaje.limpiar();
            SGTL.modal('#ModalAltaViaje', 'hide');
            var texto = esEdicion ? 'Viaje guardado.' : 'Viaje #' + r.Viaje_ID + ' registrado.';
            SGTL.toastExito(window.SGTLOrdenDelDia ? SGTLOrdenDelDia.textoGuardado(texto, r.Orden) : texto);
            avisarWhatsAppsRespuesta(r);
            document.dispatchEvent(new CustomEvent('sgtl:viaje-cambiado'));
        },
        error: function (xhr) {
            listo();
            var r = xhr && xhr.responseJSON;
            var deCampos = xhr && xhr.status === 400 && Array.isArray(r)
                ? r.filter(function (e) { return e && (e.PropertyName === 'CamionID' || e.PropertyName === 'ChoferID'); }) : [];
            if (deCampos.length) {
                ponerOcupado(deCampos);
                SGTL.revisarFormulario('#FormAltaViaje', '#alertaCompletaCampos');
                $('#ModalAltaViaje').scrollTop(0);
                return;
            }
            mostrarAlertaModal(parsearError(xhr));
        }
    });
}
