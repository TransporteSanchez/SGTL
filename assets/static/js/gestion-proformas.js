const API_FAC = SGTL.api;
const ESTADOS = ['Borrador', 'Generada', 'Aceptada', 'Facturada', 'Anulada'];
const IVA_OPCIONES = [0, 10.5, 21];
var estadoActual = 'Borrador';
var profState = { page: 1, pageSize: 15, totalPages: 1, total: 0 };
var ordenProformas;
var ultimaBusquedaProformas = 0;
var clientesMap = {};

function usuario() { try { return localStorage.getItem('username') || 'sistema'; } catch (e) { return 'sistema'; } }
function esc(s) { if (s == null) return ''; return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function money(n) { n = Number(n) || 0; return '$ ' + n.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
function fdate(iso) { if (!iso) return ''; var d = new Date(iso); if (isNaN(d)) return ''; return ('0' + d.getDate()).slice(-2) + '/' + ('0' + (d.getMonth() + 1)).slice(-2) + '/' + d.getFullYear(); }
function toIso(v) { v = (v || '').trim(); return v ? v : null; }
function badgeEstado(e) {
    return SGTL.estado(e || '');
}
function ponerBadgeEstado(id, estado) {
    var nodo = document.getElementById(id);
    if (!nodo) return;
    nodo.outerHTML = badgeEstado(estado).replace('<span class="', '<span id="' + id + '" class="ms-2 ');
}
function val(id) { var el = document.getElementById(id); return el ? el.value : ''; }
function setVal(id, v) {
    var el = document.getElementById(id);
    if (!el) return;
    v = (v == null ? '' : v);
    if (el._flatpickr) { if (v) el._flatpickr.setDate(v, false); else el._flatpickr.clear(false); return; }
    el.value = v;
}
function mostrarMensajeProforma(mensaje, tipo) {
    if (tipo !== 'danger') { SGTL.toastExito(mensaje); return; }
    if ($('#modalProforma').hasClass('show')) {
        $('#alertaCompletaCampos').text(mensaje).show();
        $('#modalProforma .modal-body').scrollTop(0);
        return;
    }
    SGTL.toastError(mensaje);
}
function pedidoProforma(metodo, url, cuerpo, porDefecto) {
    return fetch(url, { method: metodo, headers: SGTL.encabezados({ 'Content-Type': 'application/json' }), body: cuerpo ? JSON.stringify(cuerpo) : undefined })
        .then(function (r) {
            return r.json().catch(function () { return {}; }).then(function (j) {
                if (r.ok) return j;
                var error = new Error('Error ' + r.status);
                error.mensajeUsuario = j.error || j.Message || porDefecto;
                throw error;
            });
        }, function () {
            var error = new Error('Sin respuesta');
            error.mensajeUsuario = porDefecto;
            throw error;
        });
}
function cerrarProformaYMostrarMensaje(mensaje, tipo) {
    proformaConCambios = false;
    $('#modalProforma').one('hidden.bs.modal', function () { mostrarMensajeProforma(mensaje, tipo); }).modal('hide');
}

function cargarClientes() {
    $.ajax({ url: API_FAC + '/Clientes', type: 'GET' }).done(function (data) {
        var arr = data || [];
        var opts = '<option value="">Seleccioná un cliente</option>';
        var optsFiltro = '<option value="">Todos</option>';
        arr.forEach(function (c) {
            var id = c.Cliente_ID || c.ClienteID || c.Id;
            var nom = c.Razon_Social || c.RazonSocial || ('Cliente ' + id);
            var cuit = SGTLEmpresa.cuitConGuiones(c.CUIT_Cliente || c.CUIT);
            var etiqueta = nom + (cuit ? ' · ' + cuit : '');
            clientesMap[id] = c;
            var marca = c.Tipo_Cliente === 'Con_plataforma' ? ' data-etiqueta="Rukas"' : '';
            opts += '<option value="' + id + '"' + marca + '>' + esc(etiqueta) + '</option>';
            optsFiltro += '<option value="' + id + '"' + marca + '>' + esc(etiqueta) + '</option>';
        });
        document.getElementById('p_cliente').innerHTML = opts;
        document.getElementById('fCliente').innerHTML = optsFiltro;
        SelectClientePredictivo.inicializar('p_cliente', { placeholder: 'Seleccioná un cliente' });
        SelectClientePredictivo.inicializar('fCliente', { placeholder: 'Todos los clientes' });
    });
}
function autocompletarCliente() {
    var id = val('p_cliente');
    var c = clientesMap[id];
    if (!c) { pintarDatosCliente(); return; }
    completarDatosCliente(c);
    if (window.ProformaPlataforma) ProformaPlataforma.alCambiarCliente(id, c);
}

var datosExtraCliente = { email: '', ciudad: '', provincia: '', cp: '' };
var proformaSoloLectura = false;

function completarDatosCliente(c) {
    setVal('p_cli_razon', (c.Razon_Social || c.RazonSocial || '').trim());
    setVal('p_cli_nombre', (c.Nombre_Comercial || c.NombreComercial || '').trim());
    setVal('p_cli_cuit', (c.CUIT_Cliente || c.CUIT || '').trim());
    setVal('p_cli_condiva', descripcionCondicionIva(c.Cond_Fiscal));
    setVal('p_cli_dir', [(c.Calle || '').trim(), (c.AlturaCalle || '').trim()].join(' ').trim());
    setVal('p_cli_tel', (c.Telefono || '').trim());
    datosExtraCliente = { email: (c.Email || '').trim(), ciudad: '', provincia: '', cp: (c.CodigoPostal || '').trim() };
    pintarDatosCliente();
    var id = String(c.Cliente_ID || '');
    if (!c.ProvID || !c.LocID) return;
    var provincia = API_FAC + '/Provincias/' + c.ProvID;
    Promise.all([SGTL.ajax({ url: provincia + '/Localidades', data: { locId: c.LocID } }), SGTL.ajax({ url: provincia })]).then(function (datos) {
        if (val('p_cliente') !== id) return;
        datosExtraCliente.ciudad = datos[0][0].Nombre_Localidad;
        datosExtraCliente.provincia = datos[1].Nombre_Provincia;
        pintarDatosCliente();
        if (window.ProformaPlataforma) ProformaPlataforma.refrescarCliente();
    }, function () { });
}

function puedeEditarClientes() {
    return typeof window.sgtlPuedeEntrar !== 'function' || window.sgtlPuedeEntrar('gestion-clientes.html');
}

function htmlEditarCliente() {
    var enlace = '<button type="button" class="btn btn-link btn-sm p-0 align-baseline" data-editar-cliente' +
        (puedeEditarClientes() ? '' : ' disabled') + '><i class="bi bi-pencil me-1" aria-hidden="true"></i>Editar cliente</button>';
    if (puedeEditarClientes()) return enlace;
    return '<span class="sgtl-envoltura-deshabilitado" tabindex="0" data-bs-toggle="tooltip" title="No se puede editar el cliente: no tenés permiso"' +
        ' aria-label="No se puede editar el cliente: no tenés permiso">' + enlace + '</span>';
}

function htmlDatosCliente(opciones) {
    opciones = opciones || {};
    var razon = val('p_cli_razon').trim();
    var nombre = val('p_cli_nombre').trim();
    var comercial = nombre && nombre.toLowerCase() !== razon.toLowerCase() ? nombre : '';
    var cuit = SGTLEmpresa.cuitConGuiones(val('p_cli_cuit'));
    var lugar = [datosExtraCliente.ciudad, datosExtraCliente.provincia && datosExtraCliente.provincia.toLowerCase() !== (datosExtraCliente.ciudad || '').toLowerCase() ? datosExtraCliente.provincia : '']
        .filter(Boolean).join(', ');
    var lineaLugar = [lugar, datosExtraCliente.cp ? 'CP ' + datosExtraCliente.cp : ''].filter(Boolean).join(' · ');
    var dato = function (etiqueta, valor, debajo, columna) {
        return '<div class="' + (columna || 'col-12 col-sm-6 col-xl-4') + '"><div class="sgtl-dato mb-0"><span class="sgtl-dato-etiqueta">' + etiqueta + '</span>' +
            '<div class="sgtl-dato-valor">' + esc(valor || '') + (debajo ? '<div class="suave">' + esc(debajo) + '</div>' : '') + '</div></div></div>';
    };
    var datos = opciones.compacto
        ? dato('Cliente', razon, comercial, 'col-12 col-sm-6 col-xl-3') + dato('CUIT', cuit, val('p_cli_condiva'), 'col-12 col-sm-6 col-xl-2') +
          dato('Domicilio', val('p_cli_dir'), lineaLugar, 'col-12 col-sm-6 col-xl-3') +
          dato('Teléfono y e-mail', val('p_cli_tel'), datosExtraCliente.email, 'col-12 col-sm-6 col-xl-4')
        : dato('Razón social', razon, comercial) + dato('CUIT', cuit) + dato('Condición de IVA', val('p_cli_condiva')) +
          dato('Domicilio', val('p_cli_dir'), lineaLugar) + dato('Teléfono', val('p_cli_tel')) + dato('E-mail', datosExtraCliente.email);
    return '<div class="d-flex align-items-start gap-3"><div class="row g-2 flex-grow-1">' + datos + '</div>' +
        (opciones.enlace ? '<div class="flex-shrink-0">' + htmlEditarCliente() + '</div>' : '') + '</div>';
}

function pintarDatosCliente() {
    var caja = document.getElementById('p_cli_resumen');
    if (!caja) return;
    caja.hidden = !val('p_cliente') || !val('p_cli_razon').trim();
    caja.innerHTML = caja.hidden ? '' : htmlDatosCliente({ enlace: !proformaSoloLectura });
}

function editarClienteDesdeProforma() {
    var id = val('p_cliente');
    if (!id || !window.SGTLEditarCliente || !puedeEditarClientes()) return;
    var conCambios = proformaConCambios;
    var modal = document.getElementById('modalProforma');
    var cuerpo = modal.querySelector('.modal-body');
    var desplazamiento = cuerpo ? cuerpo.scrollTop : 0;
    proformaConCambios = false;
    $('#modalProforma').one('hidden.bs.modal', function () {
        SGTLEditarCliente.abrir(id, {
            tipoBloqueado: 'Desde una proforma no se cambia: hacelo en Gestionar clientes.',
            alCerrar: function (resultado) {
                $('#modalProforma').one('shown.bs.modal', function () { proformaConCambios = conCambios; }).modal('show');
                volverAlMismoLugar(modal, cuerpo, desplazamiento);
                if (!resultado) return;
                $.ajax({ url: API_FAC + '/Clientes/' + id, type: 'GET' }).done(function (c) {
                    clientesMap[id] = Object.assign(clientesMap[id] || {}, c);
                    actualizarOpcionCliente(id, clientesMap[id]);
                    completarDatosCliente(clientesMap[id]);
                    if (window.ProformaPlataforma) ProformaPlataforma.refrescarCliente();
                });
            }
        });
    });
    $('#modalProforma').modal('hide');
}

function volverAlMismoLugar(modal, cuerpo, desplazamiento) {
    if (!cuerpo || !desplazamiento) return;
    var intentos = 0;
    (function esperar() {
        if (modal.classList.contains('show')) { cuerpo.scrollTop = desplazamiento; return; }
        if (++intentos < 120) requestAnimationFrame(esperar);
    })();
}

function actualizarOpcionCliente(id, c) {
    var cuit = SGTLEmpresa.cuitConGuiones(c.CUIT_Cliente || c.CUIT);
    var etiqueta = (c.Razon_Social || c.RazonSocial || ('Cliente ' + id)) + (cuit ? ' · ' + cuit : '');
    ['p_cliente', 'fCliente'].forEach(function (selectId) {
        var opcion = document.querySelector('#' + selectId + ' option[value="' + id + '"]');
        if (opcion) opcion.textContent = etiqueta;
        SelectClientePredictivo.sincronizar(selectId);
    });
}

$(document).on('click', '#modalProforma [data-editar-cliente]', editarClienteDesdeProforma);

function descripcionCondicionIva(condicion) {
    var descripciones = {
        '1': 'Responsable inscripto',
        '2': 'Monotributista',
        '3': 'Exento',
        'RI': 'Responsable inscripto',
        'MT': 'Monotributista',
        'EX': 'Exento',
        'RESPONSABLE INSCRIPTO': 'Responsable inscripto',
        'MONOTRIBUTISTA': 'Monotributista',
        'EXENTO': 'Exento'
    };
    var codigo = String(condicion == null ? '' : condicion).trim().toUpperCase();
    return descripciones[codigo] || '';
}

function initEstadosFiltro() {
    var s = document.getElementById('fEstado');
    ESTADOS.forEach(function (e) { s.innerHTML += '<option value="' + e + '">' + e + '</option>'; });
}

function parametrosBusquedaProformas(page, pageSize) {
    var p = new URLSearchParams();
    if (val('fNumero').trim()) p.append('numero', val('fNumero').trim());
    if (val('fCliente')) p.append('clienteId', val('fCliente'));
    if (val('fEstado')) p.append('estado', val('fEstado'));
    if (val('fTipo')) p.append('tipo', val('fTipo'));
    var rango = SGTL.valorRango('#fFecha');
    if (rango) { p.append('desde', rango.desde); p.append('hasta', rango.hasta); }
    if (val('fUsuario').trim()) p.append('usuario', val('fUsuario').trim());
    var orden = ordenProformas ? ordenProformas.parametros() : {};
    if (orden.orden) { p.append('orden', orden.orden); p.append('direccion', orden.direccion); }
    p.append('page', page || 1); p.append('pageSize', pageSize == null ? profState.pageSize : pageSize);
    return p;
}
function buscarProformas(page) {
    var busqueda = ++ultimaBusquedaProformas;
    profState.page = page || 1;
    var p = parametrosBusquedaProformas(profState.page, profState.pageSize);
    var cuerpo = document.getElementById('cuerpoProformas');
    SGTL.tabla.cargando(cuerpo, 7);
    Promise.all([fetch(API_FAC + '/Proformas?' + p.toString(), { headers: SGTL.encabezados() })
        .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); }),
        window.SGTLCambiosTarifa ? SGTLCambiosTarifa.cargar() : []])
        .then(function (r) {
            if (busqueda !== ultimaBusquedaProformas) return;
            var res = r[0];
            cambiosTarifa = r[1] || [];
            cambiosTarifaCargados = true;
            if (!res.ok) { errorGrilla(res.j.error); return; }
            renderGrid(res.j);
        })
        .catch(function () { if (busqueda === ultimaBusquedaProformas) errorGrilla(); });
}
function errorGrilla(mensaje) {
    profState.total = 0;
    SGTL.tabla.vacia('#cuerpoProformas', 7, 'No se pudieron cargar las proformas.');
    SGTL.tabla.paginacion('#paginacion', { total: 0 });
    SGTL.toastError(mensaje || 'No se pudieron cargar las proformas. Revisá la conexión y probá de nuevo.');
}
function textoElegido(id) {
    var select = document.getElementById(id);
    return select.options[select.selectedIndex].text;
}
function filtrosReporteProformas() {
    var filtros = [];
    var rango = SGTL.valorRango('#fFecha');
    if (val('fNumero').trim()) filtros.push('Número: ' + val('fNumero').trim());
    if (val('fCliente')) filtros.push('Cliente: ' + textoElegido('fCliente'));
    if (val('fEstado')) filtros.push('Estado: ' + val('fEstado'));
    if (val('fTipo')) filtros.push('Tipo: ' + textoElegido('fTipo'));
    if (rango) filtros.push('Fecha: ' + SGTL.fecha(rango.desde) + ' a ' + SGTL.fecha(rango.hasta));
    if (val('fUsuario').trim()) filtros.push('Usuario: ' + val('fUsuario').trim());
    return filtros.join(' | ') || 'Sin filtros';
}
function abrirExportacionProformas() {
    document.getElementById('proformasExportarResumen').textContent = 'Proformas: ' + profState.total + '. ' + filtrosReporteProformas();
    SGTL.modal('#modalExportarProformas', 'show');
}
function exportarReporteProformas(formato, boton) {
    var listo = SGTL.procesando(boton, 'Generando…');
    ReportesProformas.descargar(formato, parametrosBusquedaProformas(1, 0).toString(), filtrosReporteProformas()).then(function () {
        listo();
        SGTL.modal('#modalExportarProformas', 'hide');
    }, function (error) {
        listo();
        SGTL.toastError(error.mensajeUsuario);
    });
}

var cambiosTarifa = [];
var cambiosTarifaCargados = false;
function cambiosDeProforma(id) { return window.SGTLCambiosTarifa ? SGTLCambiosTarifa.de(cambiosTarifa, 'Proforma_ID', id) : []; }
function iconoCambioTarifa(x) {
    var filas = cambiosDeProforma(x.Proforma_ID);
    return filas.length ? SGTL.botonInfo('urgente', SGTLCambiosTarifa.globo(filas), 'Ver qué cambió en ' + nombreProforma(x)) : '';
}
function renderGrid(data) {
    var cuerpo = document.getElementById('cuerpoProformas');
    var items = (data && data.items) || [];
    profState.totalPages = (data && data.totalPages) || 1;
    profState.total = Number((data && data.total) || 0);
    proformasPagina = {};
    if (!items.length) { SGTL.tabla.vacia(cuerpo, 7); renderPag(); return; }
    SGTL.tabla.llenar(cuerpo, items.map(function (x) {
        proformasPagina[x.Proforma_ID] = x;
        return '<tr>' +
            '<td>' + esc(x.Numero || (x.Tipo_Proforma === 'Plataforma' ? '' : '—')) + (window.ProformaPlataforma ? ProformaPlataforma.etiquetaListado(x) : '') + '</td>' +
            '<td>' + esc(x.Cliente || '—') + '</td>' +
            '<td class="text-end">' + money(x.Total) + '</td>' +
            '<td class="text-center text-nowrap">' + esc(fdate(x.Fecha)) + '</td>' +
            '<td>' + esc(x.UsuarioCreador || '—') + '</td>' +
            '<td class="text-center">' + SGTL.conInfo(badgeEstado(x.Estado), iconoCambioTarifa(x) || (window.ProformaPlataforma ? ProformaPlataforma.avisosListado(x) : '')) + '</td>' +
            '<td class="text-center">' + accionesProforma(x) + '</td></tr>';
    }).join(''));
    renderPag();
}
var proformasPagina = {};
function nombreProforma(x) { return x.Numero ? 'la proforma ' + x.Numero : 'el borrador #' + x.Proforma_ID; }
function accionesProforma(x) {
    var estado = x.Estado || '';
    var id = x.Proforma_ID;
    var botones = [
        SGTL.botonFila('ver', { id: id }),
        SGTL.botonFila('editar', { id: id, deshabilitado: estado !== 'Borrador',
            motivo: 'No se puede editar la proforma: ' + (estado === 'Anulada' ? 'está anulada' : 'ya se generó') }),
        SGTL.botonFila('pdf', { id: id, texto: 'Ver PDF' }),
        SGTL.botonFila('enviar', { id: id, deshabilitado: estado === 'Borrador' || estado === 'Anulada',
            motivo: 'No se puede enviar la proforma: ' + (estado === 'Borrador' ? 'todavía es un borrador' : 'está anulada') })
    ];
    if (x.FacturaID) botones.push(SGTL.botonFila('siguiente', { icono: 'bi-check-circle', deshabilitado: true, motivo: 'No se puede emitir el comprobante: ya se emitió ' + (x.Factura || '') }));
    else if (estado === 'Generada') botones.push(SGTL.botonFila('siguiente', { id: id, texto: 'Marcar aceptada', icono: 'bi-check2-circle', datos: { paso: 'aceptar' } }));
    else if (estado === 'Aceptada') botones.push(SGTL.botonFila('siguiente', { id: id, texto: 'Emitir comprobante', icono: 'bi-receipt', datos: { paso: 'facturar' } }));
    else botones.push(SGTL.botonFila('siguiente', { icono: 'bi-check2-circle', deshabilitado: true,
        motivo: 'No se puede marcar como aceptada: la proforma ' + (estado === 'Borrador' ? 'todavía es un borrador' : 'está ' + estado.toLowerCase()) }));
    if (x.FacturaID) botones.push(SGTL.botonFila('anular', { id: id, texto: 'Anular comprobante', icono: 'bi-file-earmark-minus', datos: { tipo: 'factura' } }));
    else if (estado === 'Generada' || estado === 'Aceptada') botones.push(SGTL.botonFila('anular', { id: id, texto: 'Anular proforma', datos: { tipo: 'proforma' } }));
    else if (estado === 'Borrador') botones.push(SGTL.botonFila('eliminar', { id: id, texto: 'Eliminar borrador' }));
    else botones.push(SGTL.botonFila('anular', { deshabilitado: true, motivo: 'No se puede anular la proforma: ya está ' + estado.toLowerCase() }));
    return SGTL.accionesFila(botones);
}
function renderPag() {
    SGTL.tabla.paginacion('#paginacion', {
        total: profState.total, tamanioPagina: profState.pageSize, pagina: profState.page,
        alCambiarPagina: function (pagina) { buscarProformas(pagina); },
        alCambiarTamanio: function (tamanio) { profState.pageSize = tamanio; buscarProformas(1); }
    });
}

function filaConcepto(l) {
    l = l || {};
    var ivaSel = IVA_OPCIONES.map(function (v) { return '<option value="' + v + '"' + (Number(l.IvaPct == null ? 21 : l.IvaPct) === v ? ' selected' : '') + '>' + v + '%</option>'; }).join('');
    var tr = document.createElement('tr');
    tr.innerHTML =
        '<td><input class="form-control form-control-sm c-codigo" value="' + esc(l.Codigo || '') + '"></td>' +
        '<td><input class="form-control form-control-sm c-concepto" value="' + esc(l.Concepto || '') + '" required aria-label="Concepto requerido"></td>' +
        '<td><input class="form-control form-control-sm c-desc" value="' + esc(l.Descripcion || '') + '">' +
        (l.Resultado_Entrega === 'Parcial' || l.Resultado_Entrega === 'Rechazo'
            ? '<div class="mt-1">' + SGTL.estado(l.Resultado_Entrega, l.Resultado_Entrega === 'Rechazo' ? 'Con rechazo' : 'Parcial') + '</div>' : '') +
        '</td>' +
        '<td><input type="number" step="0.01" class="form-control form-control-sm c-cant text-end" value="' + (l.Cantidad != null ? l.Cantidad : 1) + '"></td>' +
        '<td><input class="form-control form-control-sm c-unidad" value="' + esc(l.Unidad || '') + '"></td>' +
        '<td><input type="number" step="0.01" class="form-control form-control-sm c-precio text-end" value="' + (l.PrecioUnitario != null ? l.PrecioUnitario : 0) + '"></td>' +
        '<td><input type="number" step="0.01" class="form-control form-control-sm c-desc-pct text-end" value="' + (l.DescuentoPct != null ? l.DescuentoPct : 0) + '"></td>' +
        '<td><select class="form-select form-select-sm c-iva">' + ivaSel + '</select></td>' +
        '<td class="text-end c-subtotal">$ 0,00</td>' +
        '<td style="white-space:nowrap;"><button type="button" class="btn btn-sm btn-outline-secondary" data-bs-toggle="tooltip" title="Duplicar línea" aria-label="Duplicar línea" onclick="dupLinea(this)"><i class="bi bi-files" aria-hidden="true"></i></button> <button type="button" class="btn btn-sm btn-outline-danger" data-bs-toggle="tooltip" title="Quitar línea" aria-label="Quitar línea" onclick="delLinea(this)"><i class="bi bi-trash"></i></button></td>';
    tr.querySelectorAll('input,select').forEach(function (inp) { inp.addEventListener('input', recalcularTotales); inp.addEventListener('change', recalcularTotales); });
    return tr;
}
function agregarLinea(l) { document.getElementById('cuerpoConceptos').appendChild(filaConcepto(l)); recalcularTotales(); proformaConCambios = true; }
function delLinea(btn) { btn.closest('tr').remove(); recalcularTotales(); proformaConCambios = true; }
function dupLinea(btn) { var t = btn.closest('tr'); var l = leerFila(t); var nueva = filaConcepto(l); t.after(nueva); recalcularTotales(); }
function leerFila(tr) {
    function g(cls) { var e = tr.querySelector(cls); return e ? e.value : ''; }
    return { Codigo: g('.c-codigo'), Concepto: g('.c-concepto'), Descripcion: g('.c-desc'), Cantidad: parseFloat(g('.c-cant')) || 0, Unidad: g('.c-unidad'), PrecioUnitario: parseFloat(g('.c-precio')) || 0, DescuentoPct: parseFloat(g('.c-desc-pct')) || 0, IvaPct: parseFloat(g('.c-iva')) || 0 };
}
function recalcularTotales() {
    var subtotal = 0, desc = 0, iva = 0;
    document.querySelectorAll('#cuerpoConceptos tr').forEach(function (tr) {
        var l = leerFila(tr);
        var base = l.Cantidad * l.PrecioUnitario;
        var dl = base * (l.DescuentoPct / 100);
        var neto = base - dl;
        var il = neto * (l.IvaPct / 100);
        subtotal += base; desc += dl; iva += il;
        tr.querySelector('.c-subtotal').textContent = money(neto);
    });
    var otros = parseFloat(val('p_otros')) || 0;
    document.getElementById('t_subtotal').textContent = money(subtotal);
    document.getElementById('t_desc').textContent = money(desc);
    document.getElementById('t_neto').textContent = money(subtotal - desc);
    document.getElementById('t_iva').textContent = money(iva);
    document.getElementById('t_total').textContent = money(subtotal - desc + iva + otros);
}

function limpiarMensajeViajes() {
    document.getElementById('viajesMensaje').classList.add('d-none');
}
function mostrarMensajeViajes(mensaje) {
    var contenedor = document.getElementById('viajesMensaje');
    contenedor.textContent = mensaje;
    contenedor.classList.remove('d-none');
}
function traerViajes() {
    var cli = val('p_cliente'), d = val('p_fdesde').trim(), h = val('p_fhasta').trim();
    if (!cli) { mostrarMensajeViajes('Elegí un cliente antes de traer viajes.'); return; }
    if (!d || !h) { mostrarMensajeViajes('Seleccioná la fecha de inicio y fin del período antes de traer viajes.'); return; }
    if (h < d) { mostrarMensajeViajes('La fecha fin no puede ser anterior a la fecha de inicio.'); return; }
    limpiarMensajeViajes();
    var proformaId = parseInt(val('p_id')) || 0;
    fetch(API_FAC + '/Proformas/PrellenarViajes?clienteId=' + encodeURIComponent(cli) + '&desde=' + d + '&hasta=' + h + '&proformaId=' + encodeURIComponent(proformaId), { headers: SGTL.encabezados() })
        .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || 'No se pudieron consultar los viajes.'); return j; }); })
        .then(function (res) {
            var lineas = Array.isArray(res) ? res : (res.lineas || []);
            var advertencias = Array.isArray(res) ? [] : (res.advertencias || []);
            var yaCargados = {};
            document.querySelectorAll('#cuerpoConceptos .c-codigo').forEach(function (i) { yaCargados[(i.value || '').trim()] = true; });
            var nuevas = lineas.filter(function (l) { return !yaCargados[l.Codigo]; });
            var repetidos = lineas.length - nuevas.length;
            if (repetidos) advertencias.push(repetidos === 1 ? '1 viaje ya estaba en la proforma y no se duplicó.' : repetidos + ' viajes ya estaban en la proforma y no se duplicaron.');
            nuevas.forEach(function (l) { agregarLinea(l); });
            var msg = nuevas.length === 1 ? 'Se agregó 1 viaje.' : nuevas.length ? ('Se agregaron ' + nuevas.length + ' viajes.') : 'No hay viajes disponibles para ese cliente en el período.';
            if (advertencias.length) msg += ' Atención: ' + advertencias.join(' ');
            mostrarMensajeViajes(msg);
        })
        .catch(function (error) { mostrarMensajeViajes(error.message || 'No se pudieron traer los viajes. Probá de nuevo.'); });
}

function limpiarForm() {
    if (window.ProformaPlataforma) ProformaPlataforma.reiniciar();
    document.getElementById('cambioTarifaProforma').innerHTML = '';
    ['p_id', 'p_numero', 'p_femision', 'p_fvto', 'p_fdesde', 'p_fhasta', 'p_cli_razon', 'p_cli_nombre', 'p_cli_cuit', 'p_cli_condiva', 'p_cli_dir', 'p_cli_tel', 'p_tiposervicio', 'p_origen', 'p_destino', 'p_tipocarga', 'p_fcarga', 'p_fentrega', 'p_peso', 'p_volumen', 'p_bultos', 'p_vehiculo', 'p_obslog', 'p_formapago', 'p_plazopago', 'p_validez', 'p_observaciones'].forEach(function (i) { setVal(i, ''); });
    setVal('p_cliente', ''); SelectClientePredictivo.sincronizar('p_cliente'); setVal('p_moneda', 'ARS'); setVal('p_otros', '0');
    actualizarVisibilidadNumero(false);
    limpiarMensajeViajes();
    $('#modalProforma .is-invalid').removeClass('is-invalid');
    $('#alertaCompletaCampos').hide();
    document.getElementById('cuerpoConceptos').innerHTML = '';
    datosExtraCliente = { email: '', ciudad: '', provincia: '', cp: '' };
    pintarDatosCliente();
    recalcularTotales();
}
function actualizarVisibilidadNumero(mostrar) {
    document.getElementById('p_numeroGrupo').classList.toggle('d-none', !mostrar);
    var clienteGrupo = document.getElementById('p_clienteGrupo');
    clienteGrupo.classList.toggle('col-md-4', mostrar);
    clienteGrupo.classList.toggle('col-md-6', !mostrar);
}
function nuevaProforma() {
    limpiarForm();
    estadoActual = 'Borrador';
    document.getElementById('tituloModal').textContent = 'Registrar proforma';
    var etiquetaTitulo = document.getElementById('badgeEstadoModal');
    if (etiquetaTitulo) etiquetaTitulo.outerHTML = '<span id="badgeEstadoModal" class="ms-2"></span>';
    setModoLectura(false);
    proformaConCambios = false;
    $('#modalProforma').modal('show');
}
function editarProforma(id) { abrirProforma(id, false); }
function verProforma(id) { abrirProforma(id, true); }
function abrirProforma(id, soloLectura) {
    fetch(API_FAC + '/Proformas/' + id, { headers: SGTL.encabezados() }).then(function (r) { return r.json(); }).then(function (p) {
        limpiarForm();
        estadoActual = p.Estado || 'Borrador';
        setVal('p_id', p.Proforma_ID);
        setVal('p_numero', p.Numero); setVal('p_moneda', p.Moneda || 'ARS');
        actualizarVisibilidadNumero(Boolean(p.Numero));
        setVal('p_femision', p.FechaEmision ? p.FechaEmision.substring(0, 10) : '');
        setVal('p_fvto', p.FechaVencimiento ? p.FechaVencimiento.substring(0, 10) : '');
        setVal('p_fdesde', p.FechaDesde ? p.FechaDesde.substring(0, 10) : '');
        setVal('p_fhasta', p.FechaHasta ? p.FechaHasta.substring(0, 10) : '');
        setVal('p_cliente', p.ClienteID || '');
        SelectClientePredictivo.sincronizar('p_cliente');
        setVal('p_cli_razon', p.Cli_RazonSocial);
        var cliMap = clientesMap[p.ClienteID];
        var nombreActual = cliMap && (cliMap.Nombre_Comercial || cliMap.NombreComercial);
        setVal('p_cli_nombre', p.Cli_NombreComercial || (estadoActual === 'Borrador' && nombreActual) || '');
        setVal('p_cli_cuit', p.Cli_CUIT);
        setVal('p_cli_condiva', descripcionCondicionIva(p.Cli_CondIVA) || p.Cli_CondIVA || ''); setVal('p_cli_dir', p.Cli_Direccion); setVal('p_cli_tel', p.Cli_Telefono);
        datosExtraCliente = { email: p.Cli_Email || '', ciudad: p.Cli_Ciudad || '', provincia: p.Cli_Provincia || '', cp: p.Cli_CP || '' };
        setVal('p_tiposervicio', p.TipoServicio); setVal('p_origen', p.Origen); setVal('p_destino', p.Destino);
        setVal('p_tipocarga', p.TipoCarga); setVal('p_fcarga', p.FechaCarga ? p.FechaCarga.substring(0, 10) : ''); setVal('p_fentrega', p.FechaEntrega ? p.FechaEntrega.substring(0, 10) : '');
        setVal('p_peso', p.Peso); setVal('p_volumen', p.Volumen); setVal('p_bultos', p.Bultos); setVal('p_vehiculo', p.VehiculoRequerido); setVal('p_obslog', p.ObsLogisticas);
        setVal('p_formapago', p.FormaPago); setVal('p_plazopago', p.PlazoPago); setVal('p_validez', p.Validez);
        setVal('p_observaciones', p.Observaciones || [p.ObsComerciales, p.CondParticulares].filter(Boolean).join('\n'));
        setVal('p_otros', p.OtrosImpuestos != null ? p.OtrosImpuestos : 0);
        (p.Detalle || []).forEach(function (l) { agregarLinea(l); });
        recalcularTotales();
        document.getElementById('tituloModal').textContent = (soloLectura ? 'Ver proforma ' : 'Editar proforma ') + (p.Numero || (p.Plataforma ? 'de ' + p.Plataforma + ' ' + p.Plataforma_Numero : '#' + p.Proforma_ID));
        ponerBadgeEstado('badgeEstadoModal', estadoActual);
        var anulable = estadoActual === 'Generada' || estadoActual === 'Aceptada';
        SGTLCambiosTarifa.avisoPrecio('#cambioTarifaProforma', cambiosDeProforma(p.Proforma_ID), {
            enLaProforma: true,
            alAnular: anulable && !p.FacturaID ? function () {
                $('#modalProforma').one('hidden.bs.modal', function () { anular(p.Proforma_ID); }).modal('hide');
            } : null
        });
        setModoLectura(soloLectura || estadoActual !== 'Borrador');
        if (p.Tipo_Proforma === 'Plataforma' && window.ProformaPlataforma) ProformaPlataforma.abrir(p.Proforma_ID, soloLectura);
        proformaConCambios = false;
        $('#modalProforma').modal('show');
    }).catch(function () { SGTL.toastError('No se pudo abrir la proforma. Probá de nuevo.'); });
}
var proformaConCambios = false;
function ocultarAvisoDescartar() { document.getElementById('avisoDescartarProforma').classList.add('d-none'); }
function seguirEditandoProforma() { ocultarAvisoDescartar(); document.getElementById('modalProforma').focus(); }
function descartarCambiosProforma() { proformaConCambios = false; ocultarAvisoDescartar(); $('#modalProforma').modal('hide'); }
function setModoLectura(ro) {
    var cont = document.getElementById('modalProforma');
    cont.querySelectorAll('input,select,textarea').forEach(function (e) { if (e.id === 'p_numero') return; e.disabled = ro; });
    SelectClientePredictivo.establecerDeshabilitado('p_cliente', ro);
    document.getElementById('btnGuardarBorrador').style.display = ro ? 'none' : '';
    document.getElementById('btnGenerar').style.display = ro ? 'none' : '';
    document.getElementById('btnCerrarProforma').textContent = ro ? 'Cerrar' : 'Cancelar';
    cont.querySelectorAll('#tablaConceptos button, .sgtl-bloque-titulo button').forEach(function (b) { b.style.display = ro ? 'none' : ''; });
    proformaSoloLectura = ro;
    pintarDatosCliente();
}
function armarDto() {
    var lineas = [];
    document.querySelectorAll('#cuerpoConceptos tr').forEach(function (tr) { lineas.push(leerFila(tr)); });
    return {
        Proforma_ID: parseInt(val('p_id')) || 0,
        Moneda: val('p_moneda'), FechaEmision: toIso(val('p_femision')), FechaVencimiento: toIso(val('p_fvto')),
        FechaDesde: toIso(val('p_fdesde')), FechaHasta: toIso(val('p_fhasta')),
        ClienteID: parseInt(val('p_cliente')) || null,
        Cli_RazonSocial: val('p_cli_razon'), Cli_NombreComercial: val('p_cli_nombre'), Cli_CUIT: val('p_cli_cuit'),
        Cli_CondIVA: val('p_cli_condiva'), Cli_Direccion: val('p_cli_dir'), Cli_Telefono: val('p_cli_tel'),
        TipoServicio: val('p_tiposervicio'), Origen: val('p_origen'), Destino: val('p_destino'), TipoCarga: val('p_tipocarga'),
        FechaCarga: toIso(val('p_fcarga')), FechaEntrega: toIso(val('p_fentrega')),
        Peso: val('p_peso'), Volumen: val('p_volumen'), Bultos: val('p_bultos'), VehiculoRequerido: val('p_vehiculo'), ObsLogisticas: val('p_obslog'),
        FormaPago: val('p_formapago'), PlazoPago: val('p_plazopago'), Validez: val('p_validez'), Observaciones: val('p_observaciones'),
        OtrosImpuestos: parseFloat(val('p_otros')) || 0,
        Usu_Alta: usuario(), Usu_Modi: usuario(),
        Detalle: lineas
    };
}
var CAMPOS_REQUERIDOS_PROFORMA = ['#p_cliente'];
function validarCamposRequeridos() {
    var faltan = false;
    CAMPOS_REQUERIDOS_PROFORMA.forEach(function (sel) {
        var vacio = !($(sel).val() || '').trim();
        $(sel).toggleClass('is-invalid', vacio);
        if (vacio) faltan = true;
    });
    if (faltan) {
        $('#alertaCompletaCampos').text('Por favor, completá todos los campos requeridos *').show();
        $('#modalProforma .modal-body').scrollTop(0);
    } else {
        $('#alertaCompletaCampos').hide();
    }
    return !faltan;
}
function validarConceptosProforma() {
    var faltan = false;
    document.querySelectorAll('#cuerpoConceptos .c-concepto').forEach(function (campo) {
        var vacio = !(campo.value || '').trim();
        campo.classList.toggle('is-invalid', vacio);
        if (vacio) faltan = true;
    });
    if (faltan) {
        $('#alertaCompletaCampos').text('Completá el concepto de cada línea de la proforma.').show();
        $('#modalProforma .modal-body').scrollTop(0);
    }
    return !faltan;
}
function guardarBorrador(cb) {
    if (!validarCamposRequeridos()) return;
    if (window.ProformaPlataforma && ProformaPlataforma.activo()) { ProformaPlataforma.guardar(armarDto()); return; }
    if (!validarConceptosProforma()) return;
    var dto = armarDto();
    var id = dto.Proforma_ID;
    var url = API_FAC + '/Proformas' + (id ? '/' + id : '');
    var method = id ? 'PUT' : 'POST';
    fetch(url, { method: method, headers: SGTL.encabezados({ 'Content-Type': 'application/json' }), body: JSON.stringify(dto) })
        .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
        .then(function (res) {
            if (!res.ok) { mostrarMensajeProforma('No se pudo guardar: ' + (res.j.error || 'revisá los datos y probá de nuevo.'), 'danger'); return; }
            var nuevoId = res.j.Proforma_ID || id;
            setVal('p_id', nuevoId);
            if (!id) ponerBadgeEstado('badgeEstadoModal', 'Borrador');
            proformaConCambios = false;
            if (cb) { cb(nuevoId); } else { cerrarProformaYMostrarMensaje('Borrador guardado.', 'success'); buscarProformas(profState.page); }
        })
        .catch(function () { mostrarMensajeProforma('No se pudo guardar la proforma. Revisá la conexión y probá de nuevo.', 'danger'); });
}
function generarProforma() {
    if (window.ProformaPlataforma && ProformaPlataforma.activo()) { ProformaPlataforma.generar(); return; }
    SGTL.confirmar({
        titulo: '¿Generar la proforma?',
        mensaje: 'Se le asigna el próximo número de proforma y deja de ser un borrador.',
        verbo: 'Generar'
    }).then(function (hecho) { if (hecho) guardarYGenerarProforma(); });
}
function guardarYGenerarProforma() {
    guardarBorrador(function (id) {
        fetch(API_FAC + '/Proformas/' + id + '/Generar', { method: 'POST', headers: SGTL.encabezados({ 'Content-Type': 'application/json' }), body: JSON.stringify({ Usuario: usuario() }) })
            .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
            .then(function (res) {
                if (!res.ok) {
                    var msg = res.j.errores ? res.j.errores.join(' ') : (res.j.error || 'No se pudo generar.');
                    mostrarMensajeProforma('No se puede generar: ' + msg, 'danger'); return;
                }
                cerrarProformaYMostrarMensaje('Proforma generada: ' + res.j.Numero, 'success');
                buscarProformas(profState.page);
            })
            .catch(function () { mostrarMensajeProforma('No se pudo generar la proforma. Revisá la conexión y probá de nuevo.', 'danger'); });
    });
}

function marcarAceptada(id) {
    var x = proformasPagina[id] || { Proforma_ID: id };
    SGTL.confirmar({
        titulo: '¿Marcar ' + nombreProforma(x) + ' como aceptada?',
        mensaje: 'Queda lista para emitir el comprobante. No vuelve a Generada.',
        verbo: 'Marcar aceptada',
        accion: function () {
            return pedidoProforma('POST', API_FAC + '/Proformas/' + id + '/Estado', { Estado: 'Aceptada', Usuario: usuario() },
                'No se pudo marcar la proforma como aceptada. Probá de nuevo.').then(function () {
                    SGTL.toastExito('Proforma aceptada.');
                    buscarProformas(profState.page);
                });
        }
    });
}
function anular(id) {
    var x = proformasPagina[id] || { Proforma_ID: id };
    SGTL.confirmar({
        titulo: '¿Anular ' + nombreProforma(x) + '?',
        mensaje: 'No se elimina: queda como Anulada (conserva su número) y sus viajes quedan disponibles para otra proforma.',
        verbo: 'Anular',
        peligro: true,
        accion: function () {
            return pedidoProforma('POST', API_FAC + '/Proformas/' + id + '/Anular', { Usuario: usuario() },
                'No se pudo anular la proforma. Probá de nuevo.').then(function (j) {
                    SGTL.toastExito((j && j.Message) || 'Proforma anulada.');
                    buscarProformas(profState.page);
                });
        }
    });
}
function borrarProforma(id) {
    var x = proformasPagina[id] || { Proforma_ID: id };
    SGTL.confirmar({
        titulo: '¿Eliminar ' + nombreProforma(x) + '?',
        mensaje: 'No se puede deshacer.',
        verbo: 'Eliminar',
        peligro: true,
        accion: function () {
            return pedidoProforma('DELETE', API_FAC + '/Proformas/' + id, { Usuario: usuario() },
                'No se pudo eliminar el borrador. Probá de nuevo.').then(function () {
                    SGTL.toastExito('Borrador eliminado.');
                    buscarProformas(profState.page);
                });
        }
    });
}

function facturarProforma(id) {
    if (!window.FacturacionProforma) { SGTL.toastError('No se pudo cargar la facturación. Recargá la pantalla.'); return; }
    window.FacturacionProforma.abrir(id, function () { buscarProformas(profState.page); });
}

function pdfDesdeForm() { var id = parseInt(val('p_id')); if (!id) { mostrarMensajeProforma('Guardá la proforma primero para generar el PDF.', 'danger'); return; } verProformaPDF(id); }

function anularFactura(id) {
    if (!window.FacturacionProformaAnulacion) { SGTL.toastError('No se pudo cargar la anulación. Recargá la pantalla.'); return; }
    window.FacturacionProformaAnulacion.abrir(id, function () { buscarProformas(profState.page); });
}

document.addEventListener('DOMContentLoaded', function () {
    var modalProforma = document.getElementById('modalProforma');
    modalProforma.addEventListener('input', function (e) { if (!e.target.disabled && e.target.id !== 'p_id' && !e.target.closest('[data-sin-cambios]')) proformaConCambios = true; });
    modalProforma.addEventListener('change', function (e) { if (!e.target.disabled && e.target.id !== 'p_id' && !e.target.closest('[data-sin-cambios]')) proformaConCambios = true; });
    modalProforma.addEventListener('hide.bs.modal', function (e) {
        if (!proformaConCambios || document.getElementById('btnGuardarBorrador').style.display === 'none') return;
        e.preventDefault();
        document.getElementById('avisoDescartarProforma').classList.remove('d-none');
        $('#modalProforma .modal-body').scrollTop(0);
    });
    modalProforma.addEventListener('hidden.bs.modal', function () { proformaConCambios = false; ocultarAvisoDescartar(); });
    initEstadosFiltro();
    var estadoUrl = new URLSearchParams(window.location.search).get('estado');
    if (estadoUrl && ESTADOS.indexOf(estadoUrl) >= 0) setVal('fEstado', estadoUrl);
    cargarClientes();
    ordenProformas = SGTL.tabla.habilitarOrden('#tablaProformas', function () { buscarProformas(1); });
    buscarProformas(1);
    var proformaUrl = parseInt(new URLSearchParams(window.location.search).get('proforma'), 10);
    if (proformaUrl > 0) {
        window.history.replaceState(null, '', window.location.pathname);
        var esperar = setInterval(function () {
            if (!window.SGTLCambiosTarifa || cambiosTarifaCargados) { clearInterval(esperar); verProforma(proformaUrl); }
        }, 150);
    }
    ['p_fdesde', 'p_fhasta', 'p_fcarga', 'p_fentrega'].forEach(function (id) {
        SGTL.selectorFecha('#' + id, { dateFormat: 'Y-m-d', altInput: true, altFormat: 'd/m/Y' });
    });
    SGTL.rangoFechas('#fFecha', { onClose: function (fechas) { if (fechas.length !== 1) buscarProformas(1); } });
    SGTL.filtros(['#fNumero', '#fCliente', '#fFecha', '#fEstado', '#fTipo', '#fUsuario'], function () {
        SelectClientePredictivo.sincronizar('fCliente');
        buscarProformas(1);
    });
    $('#fEstado, #fTipo, #fCliente').on('change', function () { buscarProformas(1); });
    $('#busquedaProformaForm').on('submit', function (evento) { evento.preventDefault(); buscarProformas(1); });
    $('#btnExportarListadoProformas').on('click', abrirExportacionProformas);
    $('#btnVistaPreviaListadoProformas').on('click', function () {
        ReportesProformas.verPdf(parametrosBusquedaProformas(1, 0).toString(), filtrosReporteProformas());
    });
    $('#btnDescargarListadoProformasExcel').on('click', function () { exportarReporteProformas('excel', this); });
    $('#btnDescargarListadoProformasPdf').on('click', function () { exportarReporteProformas('pdf', this); });
    $('#cuerpoProformas')
        .on('click', '[data-accion="ver"]', function () { verProforma($(this).data('id')); })
        .on('click', '[data-accion="editar"]', function () { editarProforma($(this).data('id')); })
        .on('click', '[data-accion="pdf"]', function () { verProformaPDF($(this).data('id')); })
        .on('click', '[data-accion="enviar"]', function () { enviarProformaPorEmail($(this).data('id')); })
        .on('click', '[data-accion="siguiente"]', function () {
            if ($(this).data('paso') === 'aceptar') marcarAceptada($(this).data('id'));
            else facturarProforma($(this).data('id'));
        })
        .on('click', '[data-accion="anular"]', function () {
            if ($(this).data('tipo') === 'factura') anularFactura($(this).data('id'));
            else anular($(this).data('id'));
        })
        .on('click', '[data-accion="eliminar"]', function () { borrarProforma($(this).data('id')); });
    $(CAMPOS_REQUERIDOS_PROFORMA.join(',')).on('input change', function () {
        if (!($(this).val() || '').trim()) return;
        $(this).removeClass('is-invalid');
        if (!$('#modalProforma .is-invalid').length) $('#alertaCompletaCampos').hide();
    });
});

window.loadHeader().catch(function (error) { console.warn('No se pudo cargar el encabezado.', error); });
window.loadFooter();
fetch(SGTL.api + '/GestionContenido/1').then(function (respuesta) {
    if (!respuesta.ok) throw new Error('HTTP ' + respuesta.status);
    return respuesta.json();
}).then(function (contenido) {
    window.applyStyles(contenido.Logo, contenido.ColorFondo, contenido.ColorBotonesMenu, contenido.ContenidoPiePagina);
}).catch(function (error) { console.warn('No se pudo cargar la apariencia de SGTL.', error); });
