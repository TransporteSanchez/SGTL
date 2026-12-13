(function () {
    'use strict';

    const TIPOS_VEHICULO = ['Furgón', 'Balancín (3 ejes)', 'Chasis (2 ejes)', 'Liviano'];
    const CAMPOS_FIJA = [
        { clave: 'Valor_Banda1_Vuelta1', id: 'v1' }, { clave: 'Valor_Banda1_Vuelta2', id: 'v2' },
        { clave: 'Valor_Banda2', id: 'b2' }, { clave: 'Valor_Banda3', id: 'b3' }
    ];
    const CAMPO_KM = { clave: 'Valor_Km', id: 'km' };
    const ANIO_CORTE = 2019;
    let anioCorte = ANIO_CORTE;
    const CAMPOS_VALOR = CAMPOS_FIJA.concat([CAMPO_KM]);
    let tarifarios = [];
    let tarifarioEnEdicion = null;
    let eraGeneral = false;
    let unicaGeneral = false;
    let formularioTarifario = null;
    let cambiosTarifario = null;
    let clientesTabla = [];

    function usuarioActual() { return localStorage.getItem('username') || 'sistema'; }

    function mensajeTarifa(error, porDefecto) {
        const datos = error && error.xhr && error.xhr.responseJSON;
        if (Array.isArray(datos) && datos.length) {
            return datos.map(function (e) { return e.ErrorMessage || ''; }).filter(Boolean).join(' ') || porDefecto;
        }
        return (error && error.mensajeUsuario) || porDefecto;
    }

    function limpiarErrorDeGuardado() {
        SGTL.limpiarError('#trDesde');
        limpiarErrorClientes();
        if (/^No se puede guardar la tabla de tarifas|^Revisá los campos marcados/.test($('#avisoTarifario').text())) SGTL.avisoFormulario('#avisoTarifario', '');
    }

    function mostrarErrorTarifa(error, porDefecto) {
        const datos = error && error.xhr && error.xhr.responseJSON;
        if (!Array.isArray(datos) || !datos.length) { SGTL.avisoFormulario('#avisoTarifario', mensajeTarifa(error, porDefecto)); return; }
        let arriba = '', enCampo = false;
        const detalle = [];
        datos.forEach(function (e) {
            if (e.Detalle && e.Detalle.length) { arriba = e.ErrorMessage; detalle.push.apply(detalle, e.Detalle); }
            else if (e.PropertyName === 'Vigente_Desde') { SGTL.marcarError('#trDesde', e.ErrorMessage); enCampo = true; }
            else if (e.PropertyName === 'Clientes' && !paraTodos()) { errorClientes(e.ErrorMessage); enCampo = true; }
            else if (e.ErrorMessage) arriba = (arriba ? arriba + ' ' : '') + e.ErrorMessage;
        });
        SGTL.avisoFormulario('#avisoTarifario', arriba || (enCampo ? 'Revisá los campos marcados.' : porDefecto), detalle);
    }

    function dia(valor) { return valor ? String(valor).substring(0, 10) : ''; }
    function hoyISO() { return SGTL.fechaISO(new Date()); }
    function fechaValida(valor) { return SGTL.leerFecha(valor) ? '' : 'Escribí la fecha como DD/MM/AAAA.'; }
    function montoValido(valor) { return SGTL.montoCentavos(valor) == null ? 'Escribí el importe como 1.234,56.' : ''; }
    function montoMayorQueCero(valor) { return montoValido(valor) || (SGTL.montoCentavos(valor) === 0 ? 'Tiene que ser mayor que cero.' : ''); }
    function ponerFecha(id, valor) {
        const fp = document.getElementById(id)._flatpickr;
        const fecha = valor ? new Date(String(valor).substring(0, 10) + 'T00:00:00') : null;
        if (!fp) return;
        if (fecha && !isNaN(fecha.getTime())) fp.setDate(fecha, false);
        else fp.clear();
    }
    function fechaISO(id) { return SGTL.fechaISO(SGTL.leerFecha(document.getElementById(id).value)); }
    function centavosCampo(id) { return SGTL.montoCentavos($('#' + id).val()); }
    function ponerMonto(id, valor) {
        const centavos = SGTL.montoCentavos(Number(valor));
        $('#' + id).val(centavos == null ? '' : SGTL.formatearMontoCentavos(centavos));
    }
    function idValor(nuevo, i, campo) { return 'tv' + (nuevo ? 1 : 0) + '_' + i + '_' + campo; }
    function entero(id) { const n = parseInt($('#' + id).val(), 10); return isNaN(n) ? null : n; }
    function decimal(id) { const t = String($('#' + id).val() || '').trim().replace(',', '.'); return t === '' || isNaN(Number(t)) ? null : Number(t); }
    function celda(id, columnas) {
        return `<td${columnas ? ' colspan="' + columnas + '"' : ''}><input type="text" inputmode="decimal" class="form-control text-end"
            id="${id}" autocomplete="off"><div class="invalid-feedback"></div></td>`;
    }

    function armarGrillasTarifario() {
        const tipos = TIPOS_VEHICULO.map(function (tipo) { return SGTL.escapar(tipo); });
        let html = '<div id="avisoValoresTarifario"></div>';
        [false, true].forEach(function (nuevo) {
            const banda = function (campo) {
                return TIPOS_VEHICULO.map(function (_, i) { return celda(idValor(nuevo, i, campo), 2); }).join('');
            };
            html += `<div class="sgtl-bloque-titulo" id="tituloGrilla${nuevo ? 1 : 0}"></div>
                <div class="table-responsive mb-4"><table class="table table-bordered align-middle mb-0 sgtl-grilla" style="--sgtl-grilla-columnas: 8">
                <colgroup><col class="sgtl-grilla-fila">${'<col>'.repeat(8)}</colgroup>
                <thead><tr><th scope="col" rowspan="2">Distancia</th>${tipos.map(function (t) { return '<th scope="col" colspan="2">' + t + '</th>'; }).join('')}</tr>
                <tr>${tipos.map(function () { return '<th scope="col" class="text-end">1ª vuelta</th><th scope="col" class="text-end">2ª vuelta</th>'; }).join('')}</tr></thead>
                <tbody><tr><th scope="row" class="fw-normal text-nowrap" data-encabezado="b1"></th>${TIPOS_VEHICULO.map(function (_, i) {
                    return celda(idValor(nuevo, i, 'v1')) + celda(idValor(nuevo, i, 'v2'));
                }).join('')}</tr>
                <tr><th scope="row" class="fw-normal text-nowrap" data-encabezado="b2"></th>${banda('b2')}</tr>
                <tr><th scope="row" class="fw-normal text-nowrap" data-encabezado="b3"></th>${banda('b3')}</tr></tbody></table></div>`;
        });
        html += `<div class="sgtl-bloque-titulo">Tarifas por km</div>
            <p class="form-text mt-0 mb-1">El precio por km se usa en dos casos:</p>
            <ul class="form-text mt-0 mb-3 ps-3">
                <li>Viaje con tarifa por km: se cobran todos los km del viaje a este precio.</li>
                <li id="trAyudaExcedente"></li>
            </ul>
            <div class="table-responsive mb-4"><table class="table table-bordered align-middle mb-0 sgtl-grilla" style="--sgtl-grilla-columnas: 4">
            <colgroup><col class="sgtl-grilla-fila">${'<col>'.repeat(4)}</colgroup>
            <thead><tr><th scope="col">Modelo</th>${tipos.map(function (t) { return '<th scope="col" class="text-end">' + t + '</th>'; }).join('')}</tr></thead><tbody>`;
        [false, true].forEach(function (nuevo) {
            html += `<tr><th scope="row" class="fw-normal text-nowrap" data-encabezado="km${nuevo ? 1 : 0}"></th>`
                + TIPOS_VEHICULO.map(function (_, i) { return celda(idValor(nuevo, i, 'km')); }).join('') + '</tr>';
        });
        html += '</tbody></table></div>';
        $('#grillasTarifario').html(html);
        $('#grillasTarifario input').each(function () { SGTL.enlazarMascaraMonto(this); });
    }

    function actualizarEncabezados() {
        const corte = anioCorte, b1 = entero('trBanda1'), b2 = entero('trBanda2'), b3 = entero('trBanda3');
        const anterior = corte ? 'modelo ' + (corte - 1) + ' o anterior' : 'modelos anteriores al año de corte';
        const nuevo = corte ? 'modelo ' + corte + ' en adelante' : 'modelos desde el año de corte';
        const km = function (b) { return (b || '…') + ' km'; };
        $('#trModelos').html('<div>' + (corte - 1) + ' o anterior</div><div>' + corte + ' en adelante</div>');
        $('#tituloGrilla0').text('Tarifas fijas · ' + anterior);
        $('#tituloGrilla1').text('Tarifas fijas · ' + nuevo);
        const filas = {
            b1: 'Hasta ' + km(b1),
            b2: 'Hasta ' + km(b2),
            b3: 'Hasta ' + km(b3),
            km0: corte ? (corte - 1) + ' o anterior' : 'Anteriores al año de corte',
            km1: corte ? corte + ' en adelante' : 'Desde el año de corte'
        };
        $('#grillasTarifario [data-encabezado]').each(function () { $(this).text(filas[$(this).data('encabezado')]); });
        $('#trAyudaExcedente').text('Viaje con tarifa fija de más de ' + km(b3) + ': se cobra la tarifa fija hasta ' + km(b3)
            + ' y, además, los km que pasan de ' + (b3 || '…') + ' a este precio.');
        const campos = {
            v1: 'hasta ' + km(b1) + ', 1ª vuelta',
            v2: 'hasta ' + km(b1) + ', 2ª vuelta',
            b2: 'hasta ' + km(b2),
            b3: 'hasta ' + km(b3),
            km: 'precio por km'
        };
        $('#grillasTarifario input').each(function () {
            const partes = /^tv([01])_(\d+)_(\w+)$/.exec(this.id);
            if (!partes) return;
            $(this).attr('aria-label', TIPOS_VEHICULO[Number(partes[2])] + ', ' + (partes[1] === '1' ? nuevo : anterior) + ', ' + campos[partes[3]]);
        });
        $('#trEstadiaDesdeAyuda').text('Desde la citación, hasta ' + km(b3));
    }

    function estadoTarifario(t) {
        const desde = dia(t.Vigente_Desde), hoy = hoyISO();
        if (desde > hoy) return SGTL.estado('Próxima', 'Próxima', 'gris');
        if (!t.Vigente_Hasta || dia(t.Vigente_Hasta) >= hoy) return SGTL.estado('Vigente', 'Vigente', 'verde');
        return SGTL.estado('Anterior', 'Anterior', 'gris');
    }

    function textoClientes(t) {
        if (t.Para_Todos) return 'Todos los clientes';
        const nombres = (t.Clientes || []).map(function (c) { return c.Razon_Social; });
        if (nombres.length <= 1) return SGTL.escapar(nombres[0] || '—');
        return '<span class="d-inline-flex align-items-center gap-1 text-nowrap">' + nombres.length + ' clientes'
            + SGTL.botonInfo('info', nombres.map(function (n) { return '<div>' + SGTL.escapar(n) + '</div>'; }).join(''),
                'Ver los clientes de ' + t.Nombre) + '</span>';
    }

    function filaTarifario(t) {
        const vigencia = t.Vigente_Hasta ? 'Del ' + SGTL.fecha(t.Vigente_Desde) + ' al ' + SGTL.fecha(t.Vigente_Hasta) : 'Desde el ' + SGTL.fecha(t.Vigente_Desde);
        const viajes = Number(t.Viajes) || 0;
        return `<tr>
            <td>${SGTL.escapar(t.Nombre)}</td>
            <td>${textoClientes(t)}</td>
            <td class="text-center text-nowrap">${vigencia}</td>
            <td class="text-center">${estadoTarifario(t)}</td>
            <td class="text-end">${viajes}</td>
            <td class="text-center">${SGTL.accionesFila([
                SGTL.botonFila('ver', { id: t.Tarifario_ID }),
                SGTL.botonFila('editar', { id: t.Tarifario_ID }),
                SGTL.botonFila('eliminar', motivoNoEliminar(t)
                    ? { id: t.Tarifario_ID, deshabilitado: true, motivo: motivoNoEliminar(t) }
                    : { id: t.Tarifario_ID })
            ])}</td>
        </tr>`;
    }

    function motivoNoEliminar(t) {
        const viajes = Number(t.Viajes) || 0, presupuestos = Number(t.Presupuestos) || 0;
        if (viajes > 0) return 'No se puede eliminar la tabla de tarifas: la ' + (viajes === 1 ? 'usa 1 viaje' : 'usan ' + viajes + ' viajes');
        if (presupuestos > 0) return 'No se puede eliminar la tabla de tarifas: la ' + (presupuestos === 1 ? 'usa 1 presupuesto' : 'usan ' + presupuestos + ' presupuestos');
        if (t.Unica_General) return 'No se puede eliminar la tabla de tarifas: es la única para todos los clientes';
        return '';
    }

    function listarTarifario() {
        SGTL.tabla.cargando('#tablaTarifario tbody', 6);
        return SGTL.ajax({ url: SGTL.api + '/Tarifario', type: 'GET' }, 'No se pudieron cargar las tarifas. Revisá la conexión y probá de nuevo.')
            .then(function (data) {
                tarifarios = Array.isArray(data) ? data : [];
                if (tarifarios.length) SGTL.tabla.llenar('#tablaTarifario tbody', tarifarios.map(filaTarifario).join(''));
                else SGTL.tabla.vacia('#tablaTarifario tbody', 6, 'Todavía no hay una tabla de tarifas cargada.');
            }, function (error) {
                tarifarios = [];
                SGTL.tabla.vacia('#tablaTarifario tbody', 6, 'No se pudieron cargar las tarifas.');
                SGTL.toastError(error.mensajeUsuario);
            });
    }

    function paraTodos() { return !$('#trParaAlgunos').is(':checked'); }
    function clientesElegidos() {
        return $('#trClientesLista input:checked').map(function () { return Number(this.value); }).get();
    }
    function dibujarClientes(elegidos) {
        const lista = document.getElementById('trClientesLista');
        lista.innerHTML = clientesTabla.map(function (c) {
            const id = 'trCliente' + c.Cliente_ID;
            return `<div class="form-check" data-nombre="${SGTL.escapar(String(c.Razon_Social || '').toLowerCase())}">
                <input class="form-check-input" type="checkbox" id="${id}" value="${c.Cliente_ID}"${elegidos.indexOf(c.Cliente_ID) >= 0 ? ' checked' : ''}>
                <label class="form-check-label" for="${id}">${SGTL.escapar(c.Razon_Social || 'Cliente #' + c.Cliente_ID)}${c.Tipo_Cliente === 'Con_plataforma' ? ' <span class="badge rounded-pill bg-white text-dark border">Rukas</span>' : ''}</label>
            </div>`;
        }).join('') || '<div class="small text-muted">No hay clientes cargados.</div>';
        filtrarClientes();
        contarClientes();
    }
    function filtrarClientes() {
        const texto = String($('#trClientesBuscar').val() || '').trim().toLowerCase();
        $('#trClientesLista .form-check').each(function () { $(this).toggleClass('d-none', texto !== '' && String($(this).attr('data-nombre')).indexOf(texto) === -1); });
    }
    function contarClientes() {
        const elegidos = clientesElegidos();
        const nombres = clientesTabla.filter(function (c) { return elegidos.indexOf(c.Cliente_ID) !== -1; })
            .map(function (c) { return c.Razon_Social || 'Cliente #' + c.Cliente_ID; });
        $('#trClientesCuenta').text(elegidos.length === 0 ? ''
            : ((elegidos.length === 1 ? '1 cliente elegido: ' : elegidos.length + ' clientes elegidos: ') + listaNombres(nombres) + '.').replace(/\.\.$/, '.'));
        if (elegidos.length > 0) limpiarErrorClientes();
    }
    function limpiarErrorClientes() {
        $('#trClientesLista').removeClass('is-invalid border-danger');
        $('#trClientesError').removeClass('d-block').text('');
    }
    function errorClientes(texto) {
        $('#trClientesLista').addClass('is-invalid border-danger');
        $('#trClientesError').addClass('d-block').text(texto);
    }
    function mostrarAlcance() {
        const todos = paraTodos();
        $('#trAlcanceFijo').toggleClass('d-none', !unicaGeneral);
        $('#trAlcanceOpciones').toggleClass('d-none', unicaGeneral);
        $('#trClientesCaja').toggleClass('d-none', todos);
        $('#trAlcanceAyuda').text(unicaGeneral ? 'Es la única tabla para todos los clientes. Para que algunos clientes tengan otros valores, registrá una tabla solo para ellos.'
            : todos ? 'Se aplica a todos los clientes, también a los que se carguen después, salvo los que tienen una tabla propia.'
            : eraGeneral ? 'Se aplica solo a los clientes que elijas.' + queTablaQuedaAlResto()
            : 'Se aplica solo a los clientes que elijas, en lugar de la tabla para todos los clientes.');
        if (todos) limpiarErrorClientes();
    }
    function queTablaQuedaAlResto() {
        const desde = fechaISO('trDesde');
        if (!eraGeneral || !desde) return '';
        const generales = tarifarios.filter(function (t) { return t.Tarifario_ID !== tarifarioEnEdicion && t.Para_Todos !== false; });
        const anterior = generales.filter(function (t) { return dia(t.Vigente_Desde) < desde; })
            .sort(function (a, b) { return dia(a.Vigente_Desde) < dia(b.Vigente_Desde) ? 1 : -1; })[0];
        if (anterior) return ' Los demás clientes pasan a "' + anterior.Nombre + '", la anterior: sus viajes desde el ' + SGTL.fecha(desde)
            + ' se calculan con esos valores.';
        const siguiente = generales.filter(function (t) { return dia(t.Vigente_Desde) > desde; })
            .sort(function (a, b) { return dia(a.Vigente_Desde) < dia(b.Vigente_Desde) ? -1 : 1; })[0];
        if (!siguiente) return ' Los demás clientes quedan sin tabla desde el ' + SGTL.fecha(desde) + ': sus viajes desde esa fecha no se pueden calcular.';
        const partes = dia(siguiente.Vigente_Desde).split('-').map(Number);
        return ' Los demás clientes quedan sin tabla del ' + SGTL.fecha(desde) + ' al ' + SGTL.fecha(new Date(partes[0], partes[1] - 1, partes[2] - 1))
            + ': sus viajes de esas fechas no se pueden calcular.';
    }
    function validarClientes() {
        if (paraTodos() || clientesElegidos().length) { limpiarErrorClientes(); return; }
        errorClientes('Elegí al menos un cliente.');
    }
    function cargarClientesTabla() {
        if (clientesTabla.length) return Promise.resolve();
        return SGTL.ajax({ url: SGTL.api + '/Clientes', type: 'GET' }).then(function (data) {
            clientesTabla = (data || []).slice().sort(function (a, b) { return String(a.Razon_Social || '').localeCompare(String(b.Razon_Social || ''), 'es'); });
        }, function () { clientesTabla = []; });
    }

    function revisarValores() {
        const b1 = entero('trBanda1') || '…', b2 = entero('trBanda2') || '…', b3 = entero('trBanda3') || '…';
        const reglas = [
            ['v2', 'v1', 'más cara', function (a, b) { return 'la 2ª vuelta hasta ' + b1 + ' km (' + a + ') es más cara que la 1ª (' + b + ')'; }],
            ['b2', 'v1', 'más barata', function (a, b) { return 'hasta ' + b2 + ' km (' + a + ') es más barata que hasta ' + b1 + ' km, 1ª vuelta (' + b + ')'; }],
            ['b3', 'b2', 'más barata', function (a, b) { return 'hasta ' + b3 + ' km (' + a + ') es más barata que hasta ' + b2 + ' km (' + b + ')'; }]
        ];
        const avisos = [];
        $('#formTarifario .sgtl-grilla input.border-warning').removeClass('border-warning');
        [false, true].forEach(function (nuevo) {
            TIPOS_VEHICULO.forEach(function (tipo, i) {
                reglas.forEach(function (r) {
                    const a = centavosCampo(idValor(nuevo, i, r[0])), b = centavosCampo(idValor(nuevo, i, r[1]));
                    if (a == null || b == null || !a || !b) return;
                    if (r[2] === 'más cara' ? a > b : a < b) {
                        avisos.push(tipo + ', ' + (nuevo ? anioCorte + ' en adelante' : (anioCorte - 1) + ' o anterior') + ': ' +
                            r[3](SGTL.monto(a / 100), SGTL.monto(b / 100)) + '.');
                        $('#' + idValor(nuevo, i, r[0]) + ', #' + idValor(nuevo, i, r[1])).addClass('border-warning');
                    }
                });
            });
        });
        $('#avisoValoresTarifario').html(avisos.length
            ? '<div class="alert alert-warning mb-4" role="status"><div class="fw-bold mb-1">Revisá estos valores</div><ul class="mb-1 ps-3">' +
              avisos.map(function (t) { return '<li>' + SGTL.escapar(t) + '</li>'; }).join('') + '</ul><div>Si están bien, se puede guardar igual.</div></div>'
            : '');
    }

    function actualizarHasta() {
        const desde = fechaISO('trDesde');
        const todos = paraTodos();
        const elegidos = todos ? [] : clientesElegidos();
        const siguiente = !desde ? null : tarifarios.filter(function (t) {
            if (t.Tarifario_ID === tarifarioEnEdicion || dia(t.Vigente_Desde) <= desde) return false;
            return todos ? t.Para_Todos !== false
                : t.Para_Todos === false && (t.Clientes || []).some(function (c) { return elegidos.indexOf(c.Cliente_ID) !== -1; });
        }).sort(function (a, b) { return dia(a.Vigente_Desde) < dia(b.Vigente_Desde) ? -1 : 1; })[0];
        let html;
        if (siguiente) {
            const partes = dia(siguiente.Vigente_Desde).split('-').map(Number);
            const hasta = new Date(partes[0], partes[1] - 1, partes[2] - 1);
            html = '<div>' + SGTL.fecha(hasta) + '</div><div class="suave">Después: ' + SGTL.escapar(siguiente.Nombre) + '</div>';
        } else {
            html = '<div>Sin fecha de fin</div><div class="suave">Hasta que se cargue la próxima</div>';
        }
        document.getElementById('trHasta').innerHTML = html;
    }

    function ponerTarifario(t, conDatos) {
        $('#trNombre').val(conDatos ? t.Nombre : '');
        ponerFecha('trDesde', conDatos ? t.Vigente_Desde : null);
        const propios = conDatos && t.Para_Todos === false;
        eraGeneral = conDatos && !propios;
        $(propios ? '#trParaAlgunos' : '#trParaTodos').prop('checked', true);
        dibujarClientes(propios ? (t.Clientes || []).map(function (c) { return c.Cliente_ID; }) : []);
        mostrarAlcance();
        anioCorte = t.Anio_Corte || ANIO_CORTE;
        $('#trBanda1').val(t.Km_Banda1);
        $('#trBanda2').val(t.Km_Banda2);
        $('#trBanda3').val(t.Km_Banda3);
        $('#trFalsoFlete').val(String(t.Falso_Flete_Porcentaje).replace('.', ','));
        ponerMonto('trEstadia', t.Estadia_Modulo);
        $('#trEstadiaHoras').val(t.Estadia_Horas_Modulo);
        $('#trEstadiaDesde').val(t.Estadia_Desde_Horas);
        $('#trEstadiaDesdeLarga').val(t.Estadia_Desde_Horas_Larga);
        (t.Valores || []).forEach(function (v) {
            const i = TIPOS_VEHICULO.indexOf(v.Tipo_Vehiculo);
            if (i < 0) return;
            CAMPOS_VALOR.forEach(function (c) { ponerMonto(idValor(v.Modelo_Nuevo, i, c.id), v[c.clave]); });
        });
        actualizarEncabezados();
        actualizarHasta();
        revisarValores();
        cambiosTarifario.limpiar();
    }

    function abrirTarifario(id) {
        tarifarioEnEdicion = id || null;
        const fila = id ? tarifarios.find(function (t) { return t.Tarifario_ID === id; }) : null;
        eraGeneral = false;
        unicaGeneral = !!(fila && fila.Unica_General);
        SGTL.reiniciarFormulario('#formTarifario', '#avisoTarifario');
        formularioTarifario.reiniciar();
        ponerFecha('trDesde', null);
        $('#tituloTarifario').text(id ? 'Editar tabla de tarifas' : 'Registrar tabla de tarifas');
        $('#infoTarifario').addClass('d-none').text('');
        $('#trParaTodos').prop('checked', true);
        anioCorte = ANIO_CORTE;
        $('#trClientesBuscar').val('');
        dibujarClientes([]);
        mostrarAlcance();
        actualizarEncabezados();
        actualizarHasta();
        revisarValores();
        cambiosTarifario.limpiar();
        const guardar = document.getElementById('btnGuardarTarifario');
        const ultimaGeneral = tarifarios.filter(function (t) { return t.Para_Todos !== false; })[0];
        const base = id || (ultimaGeneral && ultimaGeneral.Tarifario_ID);
        guardar.disabled = !!base;
        SGTL.modal('#modalTarifario', 'show');
        if (!base) return;

        Promise.all([SGTL.ajax({ url: `${SGTL.api}/Tarifario/${base}`, type: 'GET' }), cargarClientesTabla()]).then(function (r) {
            const t = r[0];
            ponerTarifario(t, !!id);
            const viajes = Number(t.Viajes) || 0;
            const info = id
                ? (viajes > 0 ? 'La ' + (viajes === 1 ? 'usa 1 viaje' : 'usan ' + viajes + ' viajes') + '. Antes de guardar vas a ver qué pasa con cada uno. Si es un aumento, registrá una tabla nueva.' : '')
                : 'Precargada con los valores de "' + t.Nombre + '", la última para todos los clientes: cambiá los que se actualizaron y elegí a qué clientes se aplica.';
            $('#infoTarifario').toggleClass('d-none', !info).text(info);
            guardar.disabled = false;
        }, function () {
            SGTL.modal('#modalTarifario', 'hide');
            SGTL.toastError('No se pudo cargar la tabla de tarifas. Probá de nuevo.');
        });
    }

    async function guardarTarifario() {
        formularioTarifario.validarTodo();
        validarClientes();
        if (!SGTL.revisarFormulario('#formTarifario', '#avisoTarifario')) return;

        const valores = [];
        [false, true].forEach(function (nuevo) {
            TIPOS_VEHICULO.forEach(function (tipo, i) {
                const fila = { Modelo_Nuevo: nuevo, Tipo_Vehiculo: tipo };
                CAMPOS_VALOR.forEach(function (c) { fila[c.clave] = centavosCampo(idValor(nuevo, i, c.id)) / 100; });
                valores.push(fila);
            });
        });
        const dto = {
            Nombre: $('#trNombre').val().trim(),
            Vigente_Desde: fechaISO('trDesde'),
            Para_Todos: paraTodos(),
            Clientes: paraTodos() ? [] : clientesElegidos(),
            Anio_Corte: anioCorte,
            Km_Banda1: entero('trBanda1'),
            Km_Banda2: entero('trBanda2'),
            Km_Banda3: entero('trBanda3'),
            Falso_Flete_Porcentaje: decimal('trFalsoFlete'),
            Estadia_Modulo: centavosCampo('trEstadia') / 100,
            Estadia_Horas_Modulo: entero('trEstadiaHoras'),
            Estadia_Desde_Horas: entero('trEstadiaDesde'),
            Estadia_Desde_Horas_Larga: entero('trEstadiaDesdeLarga'),
            Valores: valores,
            Usuario: usuarioActual()
        };

        const enEdicion = tarifarioEnEdicion;
        const textoError = 'No se pudo guardar la tabla de tarifas. Revisá la conexión y probá de nuevo.';
        const guardar = function (motivo) {
            dto.Motivo = motivo || '';
            return SGTL.ajax({
                url: SGTL.api + '/Tarifario' + (enEdicion ? '/' + enEdicion : ''),
                type: enEdicion ? 'PUT' : 'POST',
                contentType: 'application/json',
                data: JSON.stringify(dto)
            }, textoError);
        };

        const listo = SGTL.procesando('#btnGuardarTarifario', 'Guardando…');
        let impacto = null;
        let respuesta = null;
        try {
            impacto = await SGTL.ajax({
                url: SGTL.api + '/Tarifario/Impacto?id=' + (enEdicion || 0),
                type: 'POST',
                contentType: 'application/json',
                data: JSON.stringify(dto)
            }, textoError);
            if (!impacto.HayCambios) respuesta = await guardar('');
        } catch (error) {
            mostrarErrorTarifa(error, 'No se pudo guardar la tabla de tarifas. Probá de nuevo.');
            return;
        } finally {
            listo();
        }

        if (!respuesta) {
            const confirmado = await SGTL.confirmar({
                titulo: enEdicion ? '¿Guardar los cambios de "' + dto.Nombre + '"?' : '¿Registrar "' + dto.Nombre + '"?',
                mensaje: enEdicion ? 'Al guardar, pasa esto con los viajes y presupuestos de esta tabla.'
                    : 'Al guardar, pasa esto con los viajes y presupuestos que toman la tabla nueva.',
                detalle: htmlImpacto(impacto.Items || []),
                ancho: 'lg',
                verbo: 'Guardar',
                motivo: { etiqueta: 'Motivo del cambio', obligatorio: true },
                accion: function (motivo) {
                    return guardar(motivo).then(function (r) { respuesta = r; }, function (error) {
                        error.mensajeUsuario = mensajeTarifa(error, 'No se pudo guardar la tabla de tarifas. Probá de nuevo.');
                        throw error;
                    });
                }
            });
            if (!confirmado) return;
        }

        SGTL.toastExito((respuesta && respuesta.Message) || (enEdicion ? 'Tabla de tarifas guardada.' : 'Tabla de tarifas registrada.'));
        listarTarifario();
        cambiosTarifario.limpiar();
        setTimeout(function () { SGTL.modal('#modalTarifario', 'hide'); }, 0);
    }

    const GRUPOS_IMPACTO = [
        { clave: 'recalcula', titulo: 'Se recalculan', color: 'azul' },
        { clave: 'revisar', titulo: 'No cambian: quedan para revisar', color: 'amarillo' },
        { clave: 'tabla', titulo: 'Cambian de tabla, mismo importe', color: 'gris' },
        { clave: 'error', titulo: 'No se pueden recalcular', color: 'rojo' },
        { clave: 'conserva', titulo: 'No cambian', color: 'gris' }
    ];

    function htmlImpacto(items) {
        let html = '<div class="sgtl-tabla-tarjeta sgtl-confirmar-lista"><table class="table table-sm sgtl-tabla-compacta align-middle mb-0">'
            + '<thead><tr><th>Viaje o presupuesto</th><th class="text-end">Importe</th><th>Qué hacer</th></tr></thead>';
        GRUPOS_IMPACTO.forEach(function (g) {
            const filas = items.filter(function (i) { return i.Grupo === g.clave; });
            if (!filas.length) return;
            html += '<tbody><tr class="sgtl-grupo"><th colspan="3">' + SGTL.estado(g.clave, g.titulo + ' · ' + filas.length, g.color) + '</th></tr>';
            filas.forEach(function (i) {
                const cambia = i.Importe_Nuevo != null && i.Importe_Anterior !== i.Importe_Nuevo;
                const importe = cambia
                    ? SGTL.escapar(SGTL.monto(i.Importe_Nuevo)) + '<div class="small text-muted">antes ' + SGTL.escapar(SGTL.monto(i.Importe_Anterior || 0)) + '</div>'
                    : SGTL.escapar(i.Importe_Anterior != null ? SGTL.monto(i.Importe_Anterior) : '—');
                html += '<tr><td><div class="text-nowrap">' + SGTL.escapar(i.Clase + ' #' + i.Id) + '</div>'
                    + '<div class="small text-muted">' + SGTL.escapar(i.Cliente || '—') + '</div></td>'
                    + '<td class="text-end text-nowrap">' + importe + '</td>'
                    + '<td>' + SGTL.escapar(i.Que_Pasa || '—').replace(/\b([A-Z]{2,3}-\d{8})\b/g, '<span class="text-nowrap">$1</span>') + '</td></tr>';
            });
            html += '</tbody>';
        });
        return html + '</table></div>';
    }

    function queQuedaAlEliminar(t) {
        if (!t) return '';
        const mismoAlcance = function (x) {
            if (t.Para_Todos !== false) return x.Para_Todos !== false;
            const propios = (t.Clientes || []).map(function (c) { return c.Cliente_ID; });
            return x.Para_Todos === false && (x.Clientes || []).some(function (c) { return propios.indexOf(c.Cliente_ID) !== -1; });
        };
        const anterior = tarifarios.filter(function (x) {
            return x.Tarifario_ID !== t.Tarifario_ID && mismoAlcance(x) && dia(x.Vigente_Desde) < dia(t.Vigente_Desde);
        }).sort(function (a, b) { return dia(a.Vigente_Desde) < dia(b.Vigente_Desde) ? 1 : -1; })[0];
        if (anterior) return ' "' + anterior.Nombre + '"' + (t.Vigente_Hasta ? ' se extiende hasta el ' + SGTL.fecha(t.Vigente_Hasta) + '.'
            : ' queda como la tabla vigente hasta que se cargue la próxima.');
        if (t.Para_Todos !== false) return '';
        const generales = tarifarios.filter(function (x) { return x.Para_Todos !== false; });
        const general = generales.filter(function (x) { return dia(x.Vigente_Desde) <= dia(t.Vigente_Desde); })[0] || generales[generales.length - 1];
        const clientes = (t.Clientes || []).map(function (c) { return c.Razon_Social; });
        if (!clientes.length || !general) return ' Sus clientes vuelven a la tabla para todos los clientes.';
        return ' ' + listaNombres(clientes) + (clientes.length === 1 ? ' vuelve' : ' vuelven') + ' a "' + general.Nombre + '".';
    }

    function listaNombres(nombres) {
        if (nombres.length > 4) return nombres.slice(0, 3).join(', ') + ' y ' + (nombres.length - 3) + ' más';
        return nombres.length > 1 ? nombres.slice(0, -1).join(', ') + ' y ' + nombres[nombres.length - 1] : (nombres[0] || '');
    }

    function valorTarifa(valores, nuevo, tipo) {
        return (valores || []).filter(function (v) {
            return !!v.Modelo_Nuevo === nuevo && v.Tipo_Vehiculo === tipo;
        })[0];
    }

    function montoTarifa(valor) {
        return valor == null ? '—' : SGTL.monto(valor);
    }

    function grillaDetalle(t) {
        const tipos = TIPOS_VEHICULO.map(function (tipo) { return '<th scope="col" colspan="2">' + SGTL.escapar(tipo) + '</th>'; }).join('');
        const vueltas = TIPOS_VEHICULO.map(function () { return '<th scope="col" class="text-end">1ª vuelta</th><th scope="col" class="text-end">2ª vuelta</th>'; }).join('');
        const celda = function (nuevo, claves, ancho) {
            return TIPOS_VEHICULO.map(function (tipo) {
                const v = valorTarifa(t.Valores, nuevo, tipo);
                return [].concat(claves).map(function (clave) {
                    return '<td class="text-end"' + (ancho ? ' colspan="2"' : '') + '>' + SGTL.escapar(montoTarifa(v && v[clave])) + '</td>';
                }).join('');
            }).join('');
        };
        const fija = function (nuevo) {
            const titulo = nuevo
                ? 'Tarifas fijas · modelo ' + t.Anio_Corte + ' en adelante'
                : 'Tarifas fijas · modelo ' + (t.Anio_Corte - 1) + ' o anterior';
            return '<div class="sgtl-bloque-titulo">' + titulo + '</div>'
                + '<div class="table-responsive mb-4"><table class="table table-bordered align-middle mb-0"><thead><tr><th scope="col" rowspan="2">Distancia</th>'
                + tipos + '</tr><tr>' + vueltas + '</tr></thead><tbody>'
                + '<tr><th scope="row" class="fw-normal text-nowrap">Hasta ' + t.Km_Banda1 + ' km</th>' + celda(nuevo, ['Valor_Banda1_Vuelta1', 'Valor_Banda1_Vuelta2']) + '</tr>'
                + '<tr><th scope="row" class="fw-normal text-nowrap">Hasta ' + t.Km_Banda2 + ' km</th>' + celda(nuevo, 'Valor_Banda2', true) + '</tr>'
                + '<tr><th scope="row" class="fw-normal text-nowrap">Hasta ' + t.Km_Banda3 + ' km</th>' + celda(nuevo, 'Valor_Banda3', true) + '</tr>'
                + '</tbody></table></div>';
        };
        const km = '<div class="sgtl-bloque-titulo">Tarifas por km</div>'
            + '<div class="table-responsive mb-4"><table class="table table-bordered align-middle mb-0"><thead><tr><th scope="col">Modelo</th>'
            + TIPOS_VEHICULO.map(function (tipo) { return '<th scope="col" class="text-end">' + SGTL.escapar(tipo) + '</th>'; }).join('')
            + '</tr></thead><tbody>'
            + [false, true].map(function (nuevo) {
                const modelo = nuevo ? t.Anio_Corte + ' en adelante' : (t.Anio_Corte - 1) + ' o anterior';
                return '<tr><th scope="row" class="fw-normal text-nowrap">' + modelo + '</th>' + celda(nuevo, 'Valor_Km') + '</tr>';
            }).join('')
            + '</tbody></table></div>';
        return fija(false) + fija(true) + km;
    }

    function ponerDetalle(id, valor) {
        document.getElementById(id).textContent = valor || '—';
    }

    function verTarifario(id, boton) {
        const listo = SGTL.procesando(boton);
        SGTL.ajax({ url: SGTL.api + '/Tarifario/' + id, type: 'GET' },
            'No se pudo abrir la tabla de tarifas. Probá de nuevo.').then(function (t) {
            const clientes = t.Para_Todos ? 'Todos los clientes' : (t.Clientes || []).map(function (c) { return c.Razon_Social; }).join(', ');
            const vigencia = t.Vigente_Hasta
                ? 'Del ' + SGTL.fecha(t.Vigente_Desde) + ' al ' + SGTL.fecha(t.Vigente_Hasta)
                : 'Desde el ' + SGTL.fecha(t.Vigente_Desde);
            document.getElementById('detalleTituloTarifario').textContent = 'Detalle de ' + (t.Nombre || 'la tabla de tarifas');
            document.getElementById('detalleEstadoTarifario').innerHTML = estadoTarifario(t);
            ponerDetalle('detalleNombreTarifario', t.Nombre);
            ponerDetalle('detalleVigenciaTarifario', vigencia);
            ponerDetalle('detalleClientesTarifario', clientes);
            ponerDetalle('detalleViajesTarifario', String(t.Viajes || 0));
            ponerDetalle('detalleBandasTarifario', t.Km_Banda1 + ', ' + t.Km_Banda2 + ' y ' + t.Km_Banda3 + ' km');
            ponerDetalle('detalleCorteTarifario', String(t.Anio_Corte || ''));
            ponerDetalle('detalleFalsoTarifario', String(t.Falso_Flete_Porcentaje).replace('.', ',') + ' %');
            ponerDetalle('detalleEstadiaTarifario', SGTL.monto(t.Estadia_Modulo) + ' cada ' + t.Estadia_Horas_Modulo
                + ' hs. En corta distancia, después de ' + t.Estadia_Desde_Horas
                + ' hs. En larga, después de ' + t.Estadia_Desde_Horas_Larga + ' hs.');
            document.getElementById('detalleGrillasTarifario').innerHTML = grillaDetalle(t);
            document.getElementById('detalleRegistroTarifario').textContent = SGTL.textoRegistro(
                '', '', t.Usu_Modi, SGTL.fecha(t.Fecha_Modi, { hora: true }));
            SGTL.modal('#detalleTarifario', 'show');
        }).catch(function (error) {
            SGTL.toastError(error.mensajeUsuario || 'No se pudo abrir la tabla de tarifas. Probá de nuevo.');
        }).then(listo, listo);
    }

    function eliminarTarifario(id) {
        const t = tarifarios.filter(function (x) { return x.Tarifario_ID === id; })[0];
        SGTL.confirmar({
            titulo: '¿Eliminar la tabla de tarifas "' + (t ? t.Nombre : '#' + id) + '"?',
            mensaje: 'No se puede deshacer.' + queQuedaAlEliminar(t),
            verbo: 'Eliminar',
            peligro: true,
            accion: function () {
                return SGTL.ajax({ url: SGTL.api + '/Tarifario/' + id + '?usuario=' + encodeURIComponent(usuarioActual()), type: 'DELETE' },
                    'No se pudo eliminar la tabla de tarifas. Probá de nuevo.').catch(function (error) {
                        error.mensajeUsuario = mensajeTarifa(error, 'No se pudo eliminar la tabla de tarifas. Probá de nuevo.');
                        throw error;
                    });
            }
        }).then(function (eliminado) {
            if (!eliminado) return;
            SGTL.toastExito('Tabla de tarifas eliminada.');
            listarTarifario();
        });
    }

    $(function () {
        armarGrillasTarifario();
        SGTL.selectorFecha('#trDesde');
        SGTL.enlazarMascaraMonto('#trEstadia');
        const enteroEntre = function (min, max, mensaje) {
            return function (valor) { const n = Number(valor); return /^\d+$/.test(String(valor).trim()) && n >= min && n <= max ? '' : mensaje; };
        };
        const reglas = [
            { id: 'trNombre', requerido: 'Completá el nombre.', max: 100 },
            { id: 'trDesde', requerido: 'Completá desde cuándo está vigente.', validar: fechaValida },
            { id: 'trBanda1', requerido: 'Completá los km.', soloNumeros: true, max: 4, validar: enteroEntre(1, 9999, 'Tiene que ser mayor que cero.') },
            { id: 'trBanda2', requerido: 'Completá los km.', soloNumeros: true, max: 4,
                validar: function (valor) { const b1 = entero('trBanda1'); return b1 != null && Number(valor) <= b1 ? 'Tiene que ser mayor que ' + b1 + ' km.' : ''; } },
            { id: 'trBanda3', requerido: 'Completá los km.', soloNumeros: true, max: 4,
                validar: function (valor) { const b2 = entero('trBanda2'); return b2 != null && Number(valor) <= b2 ? 'Tiene que ser mayor que ' + b2 + ' km.' : ''; } },
            { id: 'trFalsoFlete', requerido: 'Completá el porcentaje.',
                validar: function () { const n = decimal('trFalsoFlete'); return n != null && n > 0 && n <= 100 ? '' : 'Tiene que ser más de 0 y hasta 100.'; } },
            { id: 'trEstadia', requerido: 'Completá el valor del módulo.', validar: montoValido },
            { id: 'trEstadiaHoras', requerido: 'Completá las horas.', soloNumeros: true, max: 2, validar: enteroEntre(1, 99, 'Tiene que ser mayor que cero.') },
            { id: 'trEstadiaDesde', requerido: 'Completá las horas.', soloNumeros: true, max: 2 },
            { id: 'trEstadiaDesdeLarga', requerido: 'Completá las horas.', soloNumeros: true, max: 2 }
        ];
        $('#grillasTarifario input').each(function () {
            reglas.push({ id: this.id, requerido: 'Completá el valor.', validar: montoMayorQueCero });
        });
        formularioTarifario = SGTL.validador(reglas);
        cambiosTarifario = SGTL.cambiosSinGuardar('#modalTarifario');
        $('#trBanda1, #trBanda2, #trBanda3').on('input', function () { actualizarEncabezados(); revisarValores(); });
        $('#grillasTarifario').on('input change', 'input', revisarValores);
        [['trBanda1', 'trBanda2'], ['trBanda2', 'trBanda3']].forEach(function (par) {
            $('#' + par[0]).on('change', function () { if ($('#' + par[1]).val().trim()) formularioTarifario.validar(par[1]); });
        });
        $('input[name="trAlcance"]').on('change', function () { limpiarErrorDeGuardado(); mostrarAlcance(); actualizarHasta(); if (!paraTodos()) cargarClientesTabla().then(function () { if (!$('#trClientesLista input').length) dibujarClientes([]); }); });
        $('#trDesde').on('change', function () { actualizarHasta(); limpiarErrorDeGuardado(); if (!paraTodos()) mostrarAlcance(); });
        $('#trClientesBuscar').on('input', filtrarClientes);
        $('#trClientesLista').on('change', 'input', function () { contarClientes(); limpiarErrorDeGuardado(); actualizarHasta(); });
        $('#btnRegistrarTarifario').on('click', function () { abrirTarifario(null); });
        $('#btnGuardarTarifario').on('click', guardarTarifario);
        $('#tablaTarifario')
            .on('click', '[data-accion="ver"]', function () { verTarifario($(this).data('id'), this); })
            .on('click', '[data-accion="editar"]', function () { abrirTarifario($(this).data('id')); })
            .on('click', '[data-accion="eliminar"]', function () { eliminarTarifario($(this).data('id')); });
        listarTarifario();
        window.loadHeader().catch(function (error) { console.warn('No se pudo cargar el encabezado.', error); });
        window.loadFooter();
        fetch(SGTL.api + '/GestionContenido/1').then(function (respuesta) {
            if (!respuesta.ok) throw new Error('HTTP ' + respuesta.status);
            return respuesta.json();
        }).then(function (contenido) {
            window.applyStyles(contenido.Logo, contenido.ColorFondo, contenido.ColorBotonesMenu, contenido.ContenidoPiePagina);
        }).catch(function (error) { console.warn('No se pudo cargar la apariencia de SGTL.', error); });
    });
})();
