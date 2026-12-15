(function () {
    'use strict';

    const ESTADOS = {
        Pendiente: {
            color: 'gris',
            texto: 'Espera la respuesta del cliente y permite editar los datos.'
        },
        Aceptado: {
            color: 'amarillo',
            texto: 'El cliente lo aceptó. Queda listo para generar el viaje.'
        },
        Rechazado: {
            color: 'rojo',
            texto: 'El cliente no lo aceptó. Queda guardado como rechazado.'
        }
    };

    const VUELTAS = {
        1: 'Primer viaje del día',
        2: 'Segundo viaje del día'
    };

    const catalogos = {
        clientes: [],
        origenes: [],
        destinos: [],
        camiones: [],
        choferes: []
    };

    let registros = [];
    let totalRegistros = 0;
    let pedidoListado = 0;
    let pagina = 1;
    let tamanio = 15;
    let filtros = {};
    let validador;
    let filtrosUI;
    let cambios;
    let calendarioInicio;
    let calendarioFin;
    let versionPresupuesto = null;
    let distanciaRuta = null;
    let guardandoPresupuesto = false;
    let abriendoEdicion = false;
    let abriendoDetalle = false;
    let eliminandoPresupuesto = false;
    let calculandoRuta = false;
    let minutosRuta = null;
    let distanciaManual = false;
    let errorGoogle = '';
    let distanciaGuardada = null;
    let pedidoImporte = 0;
    let pedidoOcupado = 0;
    let ocupado = {};
    let cambiosTarifa = [];
    let ordenListado;
    let presupuestoCambioEstado = null;
    let guardandoCambioEstado = false;
    let presupuestoParaViaje = null;
    let generandoViajePresupuesto = false;
    let validadorGenerarViaje;

    const el = id => document.getElementById(id);
    const tipoTarifa = () => el('formPresupuesto').elements.tipoTarifaPresupuesto.value;
    const mapa = SGTLMapaRuta.crear('mapaPresupuesto');

    const normalizar = valor => String(valor || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLocaleLowerCase('es-AR')
        .trim();

    function fechaHora(valor) {
        const partes = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(valor || '');

        if (!partes || Number(partes[4]) > 23 || Number(partes[5]) > 59) {
            return null;
        }

        const fecha = SGTL.leerFecha(
            partes[3] + '/' + partes[2] + '/' + partes[1]
        );

        if (fecha) {
            fecha.setHours(Number(partes[4]), Number(partes[5]), 0, 0);
        }

        return fecha;
    }

    function duracionEstimada(inicio, fin) {
        const desde = fechaHora(inicio);
        const hasta = fechaHora(fin);

        if (!desde || !hasta || hasta < desde) return '';

        const minutos = Math.round((hasta - desde) / 60000);
        const horas = Math.floor(minutos / 60);
        const resto = minutos % 60;

        return horas
            ? horas + ' h' + (resto ? ' ' + resto + ' min' : '')
            : resto + ' min';
    }

    function ocupadosDe(error) {
        const datos = error.xhr && error.xhr.responseJSON;

        return datos && Array.isArray(datos.Ocupados)
            ? datos.Ocupados
            : [];
    }

    function soloRechazar(p) {
        return p.estado === 'Aceptado' && p.viajeEstado === 'Cancelado';
    }

    function completarSelect(id, filas, clave, nombre, textoVacio) {
        const select = el(id);
        const anterior = select.value;

        select.replaceChildren(new Option(textoVacio, ''));

        filas.forEach(fila => {
            select.add(new Option(nombre(fila), String(fila[clave])));
        });

        select.value = filas.some(fila => String(fila[clave]) === anterior)
            ? anterior
            : '';

        select.disabled = !filas.length;
    }

    function actualizarBotonGuardar() {
        const editando = Boolean(el('presupuestoId').value);
        const bloquearAlta = guardandoPresupuesto ||
            !el('clientePresupuesto').value;

        el('btnAltaOrigenPresupuesto').disabled = bloquearAlta;
        el('btnAltaDestinoPresupuesto').disabled = bloquearAlta;

        el('btnRecalcularRuta').disabled =
            guardandoPresupuesto ||
            calculandoRuta ||
            !el('modalPresupuesto').classList.contains('show') ||
            !el('clientePresupuesto').value ||
            !el('origenPresupuesto').value ||
            !el('destinoPresupuesto').value;

        el('btnGuardarPresupuesto').disabled =
            guardandoPresupuesto ||
            calculandoRuta ||
            (editando && !versionPresupuesto);
    }

    function actualizarRecorrido() {
        const cliente = el('clientePresupuesto').value;

        completarSelect(
            'origenPresupuesto',
            catalogos.origenes.filter(o => String(o.ClienteID) === cliente),
            'Origen_ID',
            o => o.Descripcion,
            'Seleccioná un origen'
        );

        completarSelect(
            'destinoPresupuesto',
            catalogos.destinos.filter(d => String(d.ClienteID) === cliente),
            'Destino_ID',
            d => d.Descripcion,
            'Seleccioná un destino'
        );
        actualizarBotonGuardar();
    }

    function abrirAltaUbicacion(tipo) {
        if (guardandoPresupuesto) return;

        const clienteId = el('clientePresupuesto').value;
        const cliente = catalogos.clientes.find(
            c => String(c.Cliente_ID) === clienteId
        );

        if (!cliente) {
            SGTL.avisoFormulario(
                '#avisoFormPresupuesto',
                'Seleccioná un cliente antes de registrar la ubicación.'
            );
            return;
        }

        const esOrigen = tipo === 'Origen';
        const lista = esOrigen ? 'origenes' : 'destinos';
        const campo = esOrigen
            ? 'origenPresupuesto'
            : 'destinoPresupuesto';
        const clave = tipo + '_ID';

        AltaRapidaUbicacion.abrir({
            tipo: tipo,
            clienteId: Number(clienteId),
            clienteNombre: cliente.Razon_Social,
            alCrear: registro => {
                catalogos[lista] = catalogos[lista]
                    .filter(item =>
                        String(item[clave]) !== String(registro[clave])
                    )
                    .concat(registro);

                if (el('clientePresupuesto').value !== clienteId) return;

                actualizarRecorrido();
                el(campo).value = String(registro[clave]);
                el(campo).dispatchEvent(
                    new Event('change', { bubbles: true })
                );
                validador.validar(campo);
            }
        });
    }

    function mostrarMensajeMapa(texto) {
        el('mensajeMapaPresupuesto').textContent = texto;
    }

    function avisoRuta(texto) {
        el('avisoRutaPresupuesto').textContent = texto;
        el('avisoRutaPresupuesto').classList.toggle('d-none', !texto);
    }

    function mostrarRecorridoCompleto(completo) {
        el('rutaCompletaPresupuesto').classList.toggle('d-none', !completo);
        if (!completo) return;

        const duracion = completo.segundos
            ? ' · ' + SGTLGoogleMaps.textoDuracion(completo.segundos)
            : '';

        el('rutaCompletaKmPresupuesto').textContent = 'Con ida y vuelta al galpón: ' +
            SGTL.km(completo.km) + ' km' + duracion + '.';
    }

    function leerKm(valor) {
        const texto = String(valor).trim();

        return Number(texto.includes(',')
            ? texto.replace(/\./g, '').replace(',', '.')
            : texto);
    }

    function usarDistanciaManual(manual, motivo) {
        distanciaManual = manual;
        errorGoogle = manual ? motivo : '';

        el('grupoKmManualPresupuesto').classList.toggle('d-none', !manual);
        el('kmManualPresupuesto').disabled = !manual;
        el('motivoKmManualPresupuesto').disabled = !manual;

        if (manual) {
            el('motivoGooglePresupuesto').textContent =
                motivo + ' Cargá la distancia a mano.';
            el('kmManualPresupuesto').value =
                distanciaRuta > 0 ? SGTL.km(distanciaRuta) : '';
        } else {
            el('motivoKmManualPresupuesto').value = '';
            SGTL.limpiarError('#kmManualPresupuesto');
            SGTL.limpiarError('#motivoKmManualPresupuesto');
        }
    }

    function alCambiarKmManual() {
        const km = leerKm(el('kmManualPresupuesto').value);

        distanciaRuta = km > 0 ? km : null;
        el('distanciaPresupuesto').value = km > 0 ? SGTL.km(km) : '';
        if (km > 0) SGTL.limpiarError('#distanciaPresupuesto');
        invalidarImporte();
    }

    function kmCargadosAMano() {
        return distanciaManual &&
            distanciaRuta > 0 &&
            distanciaRuta !== distanciaGuardada;
    }

    function limpiarRuta() {
        mapa.limpiar();
        calculandoRuta = false;
        minutosRuta = null;
        distanciaRuta = null;
        distanciaGuardada = null;

        el('distanciaPresupuesto').value = '';
        avisoRuta('');
        mostrarRecorridoCompleto(null);
        usarDistanciaManual(false);

        mostrarMensajeMapa(
            'Seleccioná origen y destino para calcular la distancia.'
        );

        actualizarBotonGuardar();
    }

    function validarFinRuta(valor) {
        const inicio = fechaHora(el('inicioPresupuesto').value);
        const fin = fechaHora(valor);

        if (!fin) return 'Ingresá una fecha y hora válidas.';

        if (inicio && fin < inicio) {
            return 'El fin debe ser igual o posterior al inicio.';
        }

        return SGTLGoogleMaps.errorFin(
            el('inicioPresupuesto').value,
            valor,
            minutosRuta * 60
        );
    }

    function calcularRuta(conservarDistancia) {
        if (guardandoPresupuesto ||
            !el('modalPresupuesto').classList.contains('show')) {
            return;
        }

        const clienteId = el('clientePresupuesto').value;
        const origenId = el('origenPresupuesto').value;
        const destinoId = el('destinoPresupuesto').value;

        if (!clienteId || !origenId || !destinoId) {
            limpiarRuta();
            invalidarImporte();
            return;
        }

        const origen = catalogos.origenes.find(o =>
            String(o.Origen_ID) === origenId &&
            String(o.ClienteID) === clienteId
        );

        const destino = catalogos.destinos.find(d =>
            String(d.Destino_ID) === destinoId &&
            String(d.ClienteID) === clienteId
        );

        if (!origen || !destino) {
            limpiarRuta();
            invalidarImporte();

            mostrarMensajeMapa(
                'Volvé a seleccionar el origen y el destino del cliente.'
            );
            return;
        }

        const conservar = conservarDistancia && distanciaRuta > 0;

        calculandoRuta = true;
        mostrarMensajeMapa('Calculando la ruta…');
        actualizarBotonGuardar();

        mapa.calcular(origen, destino).then(ruta => {
            if (!ruta) return;
            if (ruta.motivo) return rutaNoDisponible(ruta.motivo);

            calculandoRuta = false;
            mostrarRuta(ruta, conservar);
            actualizarBotonGuardar();
        });
    }

    function mostrarRuta(ruta, conservar) {
        minutosRuta = ruta.segundos ? Math.ceil(ruta.segundos / 60) : null;
        usarDistanciaManual(false);
        avisoRuta(ruta.aviso);
        mostrarRecorridoCompleto(ruta.completo);

        if (!conservar && ruta.km > 0) {
            distanciaRuta = ruta.km;
            el('distanciaPresupuesto').value = SGTL.km(ruta.km);

            invalidarImporte();
            validador.validar('distanciaPresupuesto');

            el('distanciaPresupuesto').dispatchEvent(
                new Event('change', { bubbles: true })
            );
        }

        const distancia = conservar
            ? 'Ruta actual: ' + SGTL.km(ruta.km) +
            ' km. Se conservan los ' +
            SGTL.km(distanciaRuta) +
            ' km guardados. Para actualizarlos, elegí Recalcular ruta.'
            : 'Distancia: ' + SGTL.km(ruta.km) + ' km.';

        mostrarMensajeMapa(
            distancia +
            (minutosRuta
                ? ' Tiempo estimado: ' +
                SGTLGoogleMaps.textoDuracion(minutosRuta * 60) + '.'
                : '')
        );

        if (el('finPresupuesto').value) {
            validador.validar('finPresupuesto');
        }
    }

    function rutaNoDisponible(motivo) {
        mapa.limpiar();
        calculandoRuta = false;
        avisoRuta('');
        mostrarRecorridoCompleto(null);
        mostrarMensajeMapa('');
        usarDistanciaManual(true, motivo);
        actualizarBotonGuardar();
    }

    function invalidarImporte() {
        el('importePresupuesto').value = '';
        el('vueltaPresupuestoLinea').textContent = '';
        el('vueltaPresupuestoLinea').classList.add('d-none');

        el('tarifaDetallePresupuesto').textContent =
            'La tarifa se determina según el cliente, la fecha, el camión y la distancia.';

        el('avisoCalculoPresupuesto').textContent =
            'Completá cliente, recorrido, camión, tarifa e inicio para ver el importe.';

        actualizarBotonGuardar();
        calcularImporte();
    }

    async function calcularImporte() {
        const pedido = ++pedidoImporte;
        const datos = {
            tarifa: tipoTarifa(),
            fechaInicio: el('inicioPresupuesto').value,
            camionId: el('camionPresupuesto').value,
            km: distanciaRuta,
            clienteId: el('clientePresupuesto').value,
            origenId: el('origenPresupuesto').value,
            destinoId: el('destinoPresupuesto').value,
            presupuesto: true,
            presupuestoId: el('presupuestoId').value || 0
        };

        if (!datos.tarifa || !datos.fechaInicio || !datos.camionId ||
            !datos.clienteId || !(distanciaRuta > 0)) {
            return;
        }

        el('avisoCalculoPresupuesto').textContent = 'Calculando el importe…';

        try {
            const r = await SGTL.ajax({
                url: SGTL.api + '/Tarifario/Calcular',
                type: 'GET',
                data: datos
            }, 'No se pudo calcular el importe. Probá de nuevo.');

            if (pedido !== pedidoImporte) return;

            const linea = r.Orden && r.Orden.Linea || '';

            el('importePresupuesto').value = SGTL.monto(r.Importe);
            el('tarifaDetallePresupuesto').textContent = r.TarifaDetalle + '.';
            el('vueltaPresupuestoLinea').textContent = linea;
            el('vueltaPresupuestoLinea').classList.toggle('d-none', !linea);
            el('avisoCalculoPresupuesto').textContent = 'El importe se confirma al guardar.';
        } catch (error) {
            if (pedido !== pedidoImporte) return;

            const respuesta = error.xhr && error.xhr.responseJSON;

            el('avisoCalculoPresupuesto').textContent =
                respuesta && respuesta.Mensaje || error.mensajeUsuario;
        }
    }

    async function revisarOcupado() {
        const pedido = ++pedidoOcupado;
        const datos = {
            inicio: el('inicioPresupuesto').value,
            fin: el('finPresupuesto').value,
            camionId: el('camionPresupuesto').value || 0,
            choferId: el('choferPresupuesto').value || 0,
            presupuestoId: el('presupuestoId').value || 0,
            origenId: el('origenPresupuesto').value || 0,
            destinoId: el('destinoPresupuesto').value || 0
        };
        let errores = [];

        if (datos.inicio && datos.fin && (datos.camionId || datos.choferId)) {
            try {
                errores = await SGTL.ajax({
                    url: SGTL.api + '/Viajes/Ocupado',
                    type: 'GET',
                    data: datos
                });
            } catch {
                return;
            }
        }

        if (pedido !== pedidoOcupado) return;

        ocupado = {};
        errores.forEach(error => {
            ocupado[error.PropertyName] = error.ErrorMessage;
        });

        ['camionPresupuesto', 'choferPresupuesto'].forEach(id => {
            if (el(id).value || el(id).classList.contains('is-invalid')) {
                validador.validar(id);
            }
        });
    }

    function actualizarFechas() {
        el('tiempoPresupuesto').value = duracionEstimada(
            el('inicioPresupuesto').value,
            el('finPresupuesto').value
        );

        if (validador && el('finPresupuesto').value) {
            validador.validar('finPresupuesto');
        }

        invalidarImporte();
        revisarOcupado();
    }

    function prepararCalendario(id) {
        const calendario = SGTL.selectorFecha('#' + id, {
            enableTime: true,
            time_24hr: true,
            dateFormat: 'Y-m-d\\TH:i',
            altInput: true,
            altFormat: 'd/m/Y H:i',
            onChange: actualizarFechas,
            onClose: actualizarFechas
        });

        const etiqueta = document.querySelector('label[for="' + id + '"]');

        if (calendario && calendario.altInput && etiqueta) {
            calendario.altInput.id = id + 'Visible';
            etiqueta.htmlFor = calendario.altInput.id;
        }

        return calendario;
    }

    function etiquetaEstado(p) {
        const estado = p.estado || 'Pendiente';

        const color = estado === 'Aceptado' &&
            p.viajeId && p.viajeEstado !== 'Cancelado'
            ? 'verde'
            : (ESTADOS[estado] || {}).color || 'gris';

        return SGTL.estado(estado, estado, color);
    }

    function celda(valor, clase) {
        return '<td class="' + (clase || '') + '">' +
            SGTL.escapar(valor == null || valor === '' ? '—' : valor) +
            '</td>';
    }

    function dibujar() {
        SGTL.tabla.paginacion('#paginacionPresupuestos', {
            pagina: pagina,
            tamanioPagina: tamanio,
            total: totalRegistros,
            alCambiarPagina: valor => {
                pagina = valor;
                cargarListado();
            },
            alCambiarTamanio: valor => {
                tamanio = valor;
                pagina = 1;
                cargarListado();
            }
        });

        if (!registros.length) {
            SGTL.tabla.vacia(
                '#filasPresupuestos',
                8,
                'No hay presupuestos para los filtros elegidos.'
            );
            return;
        }

        SGTL.tabla.llenar('#filasPresupuestos', registros.map(p => {
            const conViaje = Boolean(p.viajeId);
            const puedeGenerar = p.estado === 'Aceptado' &&
                (!conViaje || p.viajeEstado === 'Cancelado');
            const cambiosPrecio = SGTLCambiosTarifa.de(cambiosTarifa, 'Presupuesto_ID', p.id);
            const precioParaRevisar = cambiosPrecio.some(c => c.Vuelta_Nueva);

            const acciones = SGTL.accionesFila([
                SGTL.botonFila('ver', {
                    id: p.id
                }),
                SGTL.botonFila('editar', {
                    id: p.id,
                    deshabilitado: p.estado !== 'Pendiente' || conViaje,
                    motivo: 'Solo se pueden editar presupuestos pendientes sin viaje generado.'
                }),
                SGTL.botonFila('pdf', {
                    id: p.id
                }),
                SGTL.botonFila('estado', {
                    id: p.id,
                    deshabilitado: conViaje && !soloRechazar(p),
                    motivo: p.estado === 'Rechazado'
                        ? 'Con el viaje cancelado, solo se puede rechazar, y ya está rechazado.'
                        : 'El presupuesto ya tiene un viaje generado.'
                }),
                SGTL.botonFila('siguiente', {
                    id: p.id,
                    texto: 'Generar viaje',
                    icono: 'bi-truck',
                    deshabilitado: !puedeGenerar || precioParaRevisar,
                    motivo: precioParaRevisar
                        ? 'El precio está para revisar: volvé el presupuesto a Pendiente desde Cambiar estado.'
                        : 'Se necesita un presupuesto aceptado sin un viaje vigente.'
                }),
                SGTL.botonFila('enviar', {
                    id: p.id,
                    deshabilitado: p.estado === 'Rechazado',
                    motivo: 'No se puede enviar un presupuesto rechazado.'
                }),
                SGTL.botonFila('eliminar', {
                    id: p.id,
                    deshabilitado: conViaje,
                    motivo: 'No se puede eliminar un presupuesto que ya generó un viaje, aunque esté cancelado.'
                })
            ]);

            return '<tr>' +
                celda(p.id) +
                celda(SGTL.fecha(p.fecha), 'text-center text-nowrap') +
                celda(p.cliente) +
                celda((p.origen || '—') + ' → ' + (p.destino || '—')) +
                celda(SGTL.km(p.distancia), 'text-end text-nowrap') +
                celda(SGTL.monto(p.importe), 'text-end text-nowrap') +
                '<td class="text-center text-nowrap">' +
                SGTL.conInfo(etiquetaEstado(p), cambiosPrecio.length
                    ? SGTL.botonInfo('urgente', SGTLCambiosTarifa.globo(cambiosPrecio), 'Ver qué cambió en el presupuesto #' + p.id)
                    : '') +
                '</td>' +
                '<td class="text-nowrap">' +
                acciones +
                '</td></tr>';
        }).join(''));
    }

    function buscar() {
        filtros = {
            numero: el('fNumero').value.trim(),
            cliente: el('fCliente').value,
            estado: el('fEstado').value,
            rango: SGTL.valorRango('#fFecha'),
            recorrido: normalizar(el('fRecorrido').value)
        };

        pagina = 1;
        cargarListado();
    }

    function prepararFormulario(p, version) {
        versionPresupuesto = p ? version : null;

        SGTL.reiniciarFormulario(
            '#formPresupuesto',
            '#avisoFormPresupuesto'
        );

        validador.reiniciar();
        ocupado = {};
        calendarioInicio.clear(false);
        calendarioFin.clear(false);

        el('tituloModalPresupuesto').textContent = p
            ? 'Editar presupuesto #' + p.id
            : 'Registrar presupuesto';

        el('presupuestoId').value = p ? String(p.id) : '';
        el('clientePresupuesto').value = p
            ? String(p.clienteId)
            : '';

        SelectClientePredictivo.sincronizar('clientePresupuesto');
        actualizarRecorrido();

        if (p) {
            const campos = {
                origenPresupuesto: p.origenId,
                destinoPresupuesto: p.destinoId,
                camionPresupuesto: p.camionId,
                choferPresupuesto: p.choferId,
                emailPresupuesto: p.email,
                condicionesPresupuesto: p.condiciones
            };

            Object.keys(campos).forEach(id => {
                el(id).value = campos[id] == null
                    ? ''
                    : String(campos[id]);
            });

            SGTL.elegirOpcion('#validezPresupuesto', p.validez);
            SGTL.elegirOpcion('#formaPagoPresupuesto', p.formaPago || p.pago);
            SGTL.elegirOpcion('#plazoPagoPresupuesto', p.plazoPago);

            el('formPresupuesto').elements.tipoTarifaPresupuesto.value =
                p.tipoTarifa;

            calendarioInicio.setDate(p.fechaInicio || '', false);
            calendarioFin.setDate(p.fechaFin || '', false);
        }

        limpiarRuta();
        actualizarFechas();

        if (p &&
            Number.isFinite(Number(p.distancia)) &&
            Number(p.distancia) > 0) {

            distanciaRuta = Number(p.distancia);
            distanciaGuardada = distanciaRuta;
            minutosRuta = p.minutosRuta || null;

            el('distanciaPresupuesto').value =
                SGTL.km(distanciaRuta);

            el('importePresupuesto').value =
                SGTL.monto(p.importe);

            el('tarifaDetallePresupuesto').textContent = p.tarifaDetalle
                ? p.tarifaDetalle + '.'
                : 'Tarifa del presupuesto guardado.';

            if (VUELTAS[p.vuelta]) {
                el('vueltaPresupuestoLinea').textContent =
                    'Se cobra como ' + VUELTAS[p.vuelta].toLowerCase() + '.';
                el('vueltaPresupuestoLinea').classList.remove('d-none');
            }

            el('avisoCalculoPresupuesto').textContent =
                'Importe guardado. Se recalcula al guardar los cambios.';

            el('mensajeMapaPresupuesto').textContent =
                'Se conserva la distancia guardada mientras no cambies el origen o el destino.';
        }

        actualizarBotonGuardar();
        cambios.limpiar();

        if (el('clientePresupuesto').disabled) {
            SGTL.avisoFormulario(
                '#avisoFormPresupuesto',
                'Todavía no están disponibles los clientes para preparar el presupuesto.'
            );
        }
    }

    async function abrirEdicion(p, boton) {
        if (abriendoEdicion || abriendoDetalle ||
            guardandoPresupuesto ||
            document.querySelector('.modal.show')) return;

        const nuevo = el('btnNuevoPresupuesto');

        if (nuevo.disabled) {
            SGTL.toastError(
                'Esperá a que se carguen los datos del formulario. Si no se cargan, recargá la página.'
            );
            return;
        }

        abriendoEdicion = true;
        nuevo.disabled = true;

        const listo = SGTL.procesando(boton);

        try {
            const datos = await SGTL.ajax({
                url: SGTL.api + '/Presupuestos/' +
                    encodeURIComponent(p.id) + '/Edicion',
                type: 'GET',
                cache: false
            }, 'No se pudo abrir el presupuesto para editar. Probá de nuevo.');

            if (document.querySelector('.modal.show')) return;

            if (!datos.Presupuesto ||
                !datos.Version ||
                String(datos.Presupuesto.id) !== String(p.id)) {
                throw new Error('Respuesta de edición incompleta.');
            }

            prepararFormulario(
                datos.Presupuesto,
                datos.Version
            );

            SGTL.modal('#modalPresupuesto', 'show');
        } catch (error) {
            SGTL.toastError(
                error.mensajeUsuario ||
                'No se pudo abrir el presupuesto para editar. Probá de nuevo.'
            );

            if (error.xhr &&
                [404, 409].includes(error.xhr.status)) {
                await cargarListado();
            }
        } finally {
            listo();
            nuevo.disabled = false;
            abriendoEdicion = false;
        }
    }

    async function guardarPresupuesto(evento) {
        if (evento) evento.preventDefault();

        if (guardandoPresupuesto ||
            calculandoRuta ||
            !el('modalPresupuesto').classList.contains('show')) {
            return;
        }

        validador.validarTodo();

        if (!SGTL.revisarFormulario(
            '#formPresupuesto',
            '#avisoFormPresupuesto'
        )) return;

        const id = el('presupuestoId').value.trim();

        if (id && !versionPresupuesto) {
            SGTL.avisoFormulario(
                '#avisoFormPresupuesto',
                'Volvé a abrir el presupuesto antes de guardar.'
            );
            return;
        }

        const manual = kmCargadosAMano();

        const datos = {
            ClienteId: Number(el('clientePresupuesto').value),
            OrigenId: Number(el('origenPresupuesto').value),
            DestinoId: Number(el('destinoPresupuesto').value),
            CamionId: Number(el('camionPresupuesto').value),
            ChoferId: el('choferPresupuesto').value
                ? Number(el('choferPresupuesto').value)
                : null,
            FechaInicio: el('inicioPresupuesto').value,
            FechaFin: el('finPresupuesto').value,
            Distancia: distanciaRuta,
            MinutosRuta: minutosRuta,
            MotivoKmManual: manual
                ? el('motivoKmManualPresupuesto').value.trim()
                : null,
            ErrorGoogle: manual ? errorGoogle : null,
            TipoTarifa: tipoTarifa(),
            Email: el('emailPresupuesto').value.trim() || null,
            Validez: el('validezPresupuesto').value,
            FormaPago: el('formaPagoPresupuesto').value,
            PlazoPago: el('plazoPagoPresupuesto').value,
            Condiciones: el('condicionesPresupuesto').value.trim(),
            Version: id ? versionPresupuesto : null
        };

        const controles = Array.from(
            el('formPresupuesto').querySelectorAll(
                'input, select, textarea'
            )
        ).map(campo => ({
            campo: campo,
            deshabilitado: campo.disabled
        }));

        guardandoPresupuesto = true;
        actualizarBotonGuardar();

        const listo = SGTL.procesando('#btnGuardarPresupuesto');

        controles.forEach(c => {
            c.campo.disabled = true;
        });

        SGTL.avisoFormulario('#avisoFormPresupuesto', '');

        let guardado = null;

        try {
            guardado = await SGTL.ajax({
                url: SGTL.api + '/Presupuestos' +
                    (id ? '/' + encodeURIComponent(id) : ''),
                type: id ? 'PUT' : 'POST',
                contentType: 'application/json; charset=utf-8',
                processData: false,
                data: JSON.stringify(datos)
            }, 'No se pudo guardar el presupuesto. Revisá los datos y probá de nuevo.');
        } catch (error) {
            const mensaje = error.xhr && error.xhr.status === 503
                ? 'El servicio no está disponible. Probá de nuevo más tarde.'
                : error.mensajeUsuario ||
                'No se pudo guardar el presupuesto. Probá de nuevo.';

            SGTL.avisoFormulario(
                '#avisoFormPresupuesto',
                mensaje
            );
        } finally {
            controles.forEach(c => {
                c.campo.disabled = c.deshabilitado;
            });

            listo();
            guardandoPresupuesto = false;
            actualizarBotonGuardar();
        }

        if (guardado) {
            cambios.limpiar();

            SGTL.modal('#modalPresupuesto', 'hide');

            SGTL.toastExito(
                id
                    ? 'Presupuesto actualizado.'
                    : 'Presupuesto #' + guardado.id + ' registrado.'
            );

            await cargarListado();
        }
    }

    function datoDetalle(nombre, valor, ancho) {
        const texto = SGTL.escapar(valor == null ? '' : valor)
            .replace(/\r\n?|\n/g, '<br>');

        return '<div class="' + (ancho ? 'col-12' : 'col-6') + ' sgtl-dato">' +
            '<span class="sgtl-dato-etiqueta">' + SGTL.escapar(nombre) + '</span>' +
            '<div class="sgtl-dato-valor">' + texto + '</div></div>';
    }

    function bloqueDetalle(titulo, datos, ancho) {
        return '<section class="sgtl-bloque' +
            (ancho ? ' sgtl-detalle-ancho' : '') + '">' +
            '<h3 class="sgtl-bloque-titulo">' + SGTL.escapar(titulo) + '</h3>' +
            '<div class="row">' + datos.join('') + '</div></section>';
    }

    function mostrarDetalle(datos, cambiosPrecio) {
        const p = datos.Presupuesto;
        const distancia = SGTL.km(p.distancia);
        const tiposTarifa = {
            fija: 'Fija',
            km: 'Por kilómetro'
        };

        const viaje = p.viajeId
            ? '#' + p.viajeId + (p.viajeEstado
                ? ' · ' + SGTL.textoEstadoViaje(p.viajeEstado)
                : '')
            : 'Sin generar';

        el('tituloDetallePresupuesto').innerHTML =
            '<span>Ver detalle del presupuesto #' + SGTL.escapar(p.id) + '</span>' +
            etiquetaEstado(p);

        el('bloquesDetallePresupuesto').innerHTML =
            bloqueDetalle('Cliente y recorrido', [
                datoDetalle('Cliente', p.cliente, true),
                datoDetalle('Origen', p.origen),
                datoDetalle('Destino', p.destino),
                datoDetalle('Distancia', distancia ? distancia + ' km' : ''),
                datoDetalle('E-mail', p.email)
            ], true) +
            bloqueDetalle('Fechas y asignación', [
                datoDetalle('Fecha del presupuesto', SGTL.fecha(p.fecha), true),
                datoDetalle('Inicio', SGTL.fecha(p.fechaInicio, { hora: true })),
                datoDetalle('Fin', SGTL.fecha(p.fechaFin, { hora: true })),
                datoDetalle('Duración prevista', p.tiempo, true),
                datoDetalle('Camión', p.camion),
                datoDetalle('Chofer', p.chofer || 'Sin asignar'),
                datoDetalle('Viaje generado', viaje, true)
            ]) +
            bloqueDetalle('Importe y tarifa', [
                datoDetalle('Importe', SGTL.monto(p.importe), true),
                datoDetalle('Tipo de tarifa', tiposTarifa[p.tipoTarifa] || p.tipoTarifa),
                datoDetalle('Vuelta', VUELTAS[p.vuelta]),
                datoDetalle('Detalle de la tarifa', p.tarifaDetalle && p.tarifaDetalle + '.', true)
            ]) +
            bloqueDetalle('Condiciones comerciales', [
                datoDetalle('Validez', p.validez),
                datoDetalle('Forma de pago', p.formaPago || p.pago),
                datoDetalle('Plazo de pago', p.plazoPago),
                datoDetalle('Condiciones y observaciones', p.condiciones, true)
            ], true);

        el('registroDetallePresupuesto').textContent = SGTL.textoRegistro(
            null, SGTL.fecha(datos.FechaAlta, { hora: true }),
            null, SGTL.fecha(datos.FechaModificacion, { hora: true })
        );

        SGTLCambiosTarifa.avisoPrecio('#precioRevisarPresupuesto', cambiosPrecio);
        SGTL.modal('#modalDetallePresupuesto', 'show');
    }

    async function abrirDetalle(p, boton) {
        if (abriendoDetalle || abriendoEdicion || guardandoPresupuesto ||
            document.querySelector('.modal.show')) return;

        abriendoDetalle = true;
        const listo = SGTL.procesando(boton);

        try {
            const [datos, cambiosPrecio] = await Promise.all([
                SGTL.ajax({
                    url: SGTL.api + '/Presupuestos/' + encodeURIComponent(p.id),
                    type: 'GET',
                    cache: false
                }, 'No se pudo abrir el detalle del presupuesto. Probá de nuevo.'),
                SGTLCambiosTarifa.cargar({ presupuestoId: p.id })
            ]);

            if (document.querySelector('.modal.show')) return;

            if (!datos || !datos.Presupuesto ||
                String(datos.Presupuesto.id) !== String(p.id)) {
                throw new Error('Respuesta de detalle incompleta.');
            }

            mostrarDetalle(datos, cambiosPrecio);
        } catch (error) {
            const noExiste = error.xhr && error.xhr.status === 404;

            SGTL.toastError(noExiste
                ? 'El presupuesto ya no está disponible.'
                : error.mensajeUsuario ||
                'No se pudo abrir el detalle del presupuesto. Probá de nuevo.');

            if (noExiste) await cargarListado();
        } finally {
            listo();
            abriendoDetalle = false;
        }
    }

    function resumen(p) {
        return '#' + p.id + ' · ' + (p.cliente || '') + ' · ' +
            (p.origen || '') + ' → ' + (p.destino || '');
    }

    async function abrirEstado(p, boton) {
        if (abriendoDetalle ||
            abriendoEdicion ||
            guardandoPresupuesto ||
            guardandoCambioEstado ||
            document.querySelector('.modal.show')) return;

        abriendoDetalle = true;
        presupuestoCambioEstado = null;
        el('btnGuardarEstadoPresupuesto').disabled = true;

        const listo = SGTL.procesando(boton);

        try {
            const detalle = await SGTL.ajax({
                url: SGTL.api + '/Presupuestos/' +
                    encodeURIComponent(p.id),
                type: 'GET',
                cache: false
            }, 'No se pudo abrir el presupuesto para cambiar el estado. Probá de nuevo.');

            if (document.querySelector('.modal.show')) return;

            const actual = detalle && detalle.Presupuesto;

            if (!actual ||
                String(actual.id) !== String(p.id) ||
                typeof detalle.Version !== 'string' ||
                !detalle.Version.trim() ||
                !Object.keys(ESTADOS).includes(actual.estado)) {

                throw new Error('Respuesta de detalle incompleta.');
            }

            if (actual.viajeId && !soloRechazar(actual)) {
                SGTL.toastError(
                    'El presupuesto ya tiene un viaje generado y no permite cambiar el estado.'
                );

                await cargarListado();
                return;
            }

            SGTL.reiniciarFormulario(
                '#formEstadoPresupuesto',
                '#avisoEstadoPresupuesto'
            );

            SGTL.avisoFormulario('#impactoEstadoPresupuesto', '');
            el('btnGuardarEstadoPresupuesto').textContent = 'Confirmar cambio';

            el('resumenEstadoPresupuesto').textContent = resumen(actual);

            el('estadoActualPresupuesto').innerHTML =
                etiquetaEstado(actual);

            SGTL.opcionesEstado(
                '#opcionesEstadoPresupuesto',
                'estadoPresupuestoNuevo',
                Object.keys(ESTADOS)
                    .filter(estado => estado !== actual.estado)
                    .map(estado => ({
                        valor: estado,
                        etiqueta: SGTL.estado(
                            estado,
                            estado,
                            ESTADOS[estado].color
                        ),
                        texto: ESTADOS[estado].texto,
                        deshabilitado: soloRechazar(actual) &&
                            estado !== 'Rechazado',
                        motivo: 'Con el viaje cancelado, solo se puede rechazar.'
                    }))
            );

            presupuestoCambioEstado = {
                id: actual.id,
                estado: actual.estado,
                version: detalle.Version,
                revision: 0,
                consultando: false,
                impacto: null
            };

            el('btnGuardarEstadoPresupuesto').disabled = true;

            SGTL.modal('#modalEstadoPresupuesto', 'show');
        } catch (error) {
            const noExiste = error.xhr &&
                error.xhr.status === 404;

            SGTL.toastError(noExiste
                ? 'El presupuesto ya no está disponible.'
                : error.mensajeUsuario ||
                'No se pudo abrir el presupuesto para cambiar el estado. Probá de nuevo.');

            if (noExiste) await cargarListado();
        } finally {
            listo();
            abriendoDetalle = false;
        }
    }

    async function revisarImpactoEstadoPresupuesto() {
        const presupuesto = presupuestoCambioEstado;

        if (!presupuesto || guardandoCambioEstado) return;

        const nuevoEstado = SGTL.estadoElegido(
            '#opcionesEstadoPresupuesto'
        );

        const revision = ++presupuesto.revision;
        const boton = el('btnGuardarEstadoPresupuesto');
        const aviso = el('impactoEstadoPresupuesto');

        presupuesto.impacto = null;
        presupuesto.consultando = false;

        boton.disabled = true;
        boton.textContent = 'Confirmar cambio';

        SGTL.avisoFormulario('#avisoEstadoPresupuesto', '');
        SGTL.avisoFormulario(aviso, '');

        if (!Object.keys(ESTADOS).includes(nuevoEstado) ||
            nuevoEstado === presupuesto.estado) return;

        presupuesto.consultando = true;

        aviso.classList.remove('alert-light-warning');
        aviso.classList.add('alert-light-info');

        SGTL.avisoFormulario(
            aviso,
            'Revisando el impacto sobre los precios del día…'
        );

        const vigente = () =>
            presupuestoCambioEstado === presupuesto &&
            presupuesto.revision === revision &&
            el('modalEstadoPresupuesto').classList.contains('show') &&
            SGTL.estadoElegido('#opcionesEstadoPresupuesto') === nuevoEstado;

        try {
            const datos = await SGTL.ajax({
                url: SGTL.api + '/Presupuestos/' +
                    encodeURIComponent(presupuesto.id) + '/Estado/Previa',
                type: 'POST',
                contentType: 'application/json; charset=utf-8',
                processData: false,
                data: JSON.stringify({
                    Estado: nuevoEstado,
                    EstadoActual: presupuesto.estado,
                    Version: presupuesto.version
                })
            }, 'No se pudo revisar el impacto del cambio. Probá de nuevo.');

            if (!vigente()) return;

            if (!datos ||
                String(datos.Id) !== String(presupuesto.id) ||
                datos.Estado !== nuevoEstado ||
                datos.EstadoActual !== presupuesto.estado ||
                datos.Version !== presupuesto.version ||
                typeof datos.VersionImpacto !== 'string' ||
                !datos.VersionImpacto.trim() ||
                typeof datos.Mensaje !== 'string' ||
                !datos.Mensaje.trim() ||
                typeof datos.RequiereRevision !== 'boolean') {

                throw new Error('Respuesta de impacto incompleta.');
            }

            presupuesto.impacto = {
                estado: nuevoEstado,
                version: datos.VersionImpacto
            };

            aviso.classList.toggle(
                'alert-light-warning',
                datos.RequiereRevision
            );

            aviso.classList.toggle(
                'alert-light-info',
                !datos.RequiereRevision
            );

            SGTL.avisoFormulario(aviso, datos.Mensaje);
            boton.disabled = false;
        } catch (error) {
            if (!vigente()) return;

            const estadoHttp = error.xhr && error.xhr.status;
            const ocupado = ocupadosDe(error).length > 0;

            const requiereReabrir =
                [401, 403, 404, 409].includes(estadoHttp) && !ocupado;

            if (requiereReabrir) {
                presupuestoCambioEstado = null;
            }

            SGTL.avisoFormulario(aviso, '');

            SGTL.avisoFormulario(
                '#avisoEstadoPresupuesto',
                (estadoHttp === 404
                    ? 'El presupuesto ya no está disponible.'
                    : error.mensajeUsuario ||
                    'No se pudo revisar el impacto del cambio. Probá de nuevo.') +
                (requiereReabrir
                    ? ' Cerrá esta ventana y volvé a abrir Cambiar estado.'
                    : '')
            );

            boton.disabled = requiereReabrir || ocupado;
            if (!boton.disabled) boton.textContent = 'Revisar cambio';
        } finally {
            if (presupuesto.revision === revision) {
                presupuesto.consultando = false;
            }
        }
    }

    async function guardarEstadoPresupuesto(evento) {
        evento.preventDefault();

        if (guardandoCambioEstado) return;

        if (!presupuestoCambioEstado) {
            SGTL.avisoFormulario(
                '#avisoEstadoPresupuesto',
                'Cerrá esta ventana y volvé a abrir Cambiar estado.'
            );
            return;
        }

        const nuevoEstado = SGTL.estadoElegido(
            '#opcionesEstadoPresupuesto'
        );

        if (!Object.keys(ESTADOS).includes(nuevoEstado) ||
            nuevoEstado === presupuestoCambioEstado.estado) {

            SGTL.avisoFormulario(
                '#avisoEstadoPresupuesto',
                'Seleccioná un estado nuevo.'
            );

            const primeraOpcion = el('opcionesEstadoPresupuesto')
                .querySelector('input[type="radio"]:not(:disabled)');

            if (primeraOpcion) primeraOpcion.focus();

            return;
        }

        const presupuesto = presupuestoCambioEstado;

        if (presupuesto.consultando) return;

        if (!presupuesto.impacto ||
            presupuesto.impacto.estado !== nuevoEstado) {

            await revisarImpactoEstadoPresupuesto();
            return;
        }

        const versionImpacto = presupuesto.impacto.version;

        const opciones = Array.from(
            el('opcionesEstadoPresupuesto')
                .querySelectorAll('input[type="radio"]:not(:disabled)')
        );

        guardandoCambioEstado = true;

        const listo = SGTL.procesando(
            '#btnGuardarEstadoPresupuesto'
        );

        opciones.forEach(opcion => {
            opcion.disabled = true;
        });

        SGTL.avisoFormulario('#avisoEstadoPresupuesto', '');

        let respuesta;
        let guardado = false;
        let recargarListado = false;

        try {
            respuesta = await SGTL.ajax({
                url: SGTL.api + '/Presupuestos/' +
                    encodeURIComponent(presupuesto.id) +
                    '/Estado',
                type: 'PUT',
                contentType: 'application/json; charset=utf-8',
                processData: false,
                data: JSON.stringify({
                    Estado: nuevoEstado,
                    EstadoActual: presupuesto.estado,
                    Version: presupuesto.version,
                    VersionImpacto: versionImpacto
                })
            }, 'No se pudo cambiar el estado del presupuesto. Probá de nuevo.');

            guardado = true;
            recargarListado = true;
        } catch (error) {
            const estadoHttp = error.xhr && error.xhr.status;

            const requiereReabrir =
                [401, 403, 404, 409].includes(estadoHttp) &&
                !ocupadosDe(error).length;

            if (requiereReabrir) {
                presupuestoCambioEstado = null;

                SGTL.avisoFormulario('#impactoEstadoPresupuesto', '');

                recargarListado =
                    estadoHttp === 404 || estadoHttp === 409;
            }

            const mensaje = estadoHttp === 404
                ? 'El presupuesto ya no está disponible.'
                : error.mensajeUsuario ||
                'No se pudo cambiar el estado del presupuesto. Probá de nuevo.';

            SGTL.avisoFormulario(
                '#avisoEstadoPresupuesto',
                mensaje + (requiereReabrir
                    ? ' Cerrá esta ventana y volvé a abrir Cambiar estado.'
                    : '')
            );
        } finally {
            listo();
            guardandoCambioEstado = false;

            opciones.forEach(opcion => {
                opcion.disabled = false;
            });

            el('btnGuardarEstadoPresupuesto').disabled =
                !presupuestoCambioEstado;
        }

        if (guardado) {
            SGTL.modal('#modalEstadoPresupuesto', 'hide');

            SGTL.toastExito(
                respuesta && respuesta.Message ||
                'Estado del presupuesto actualizado.'
            );
        }

        if (recargarListado) {
            await cargarListado();
        }
    }

    async function abrirViaje(p, boton) {
        if (abriendoDetalle ||
            abriendoEdicion ||
            guardandoPresupuesto ||
            guardandoCambioEstado ||
            generandoViajePresupuesto ||
            document.querySelector('.modal.show')) return;

        abriendoDetalle = true;
        presupuestoParaViaje = null;
        el('btnGenerarViaje').disabled = true;

        const listo = SGTL.procesando(boton);

        try {
            const [detalle, datosCatalogos] = await Promise.all([
                SGTL.ajax({
                    url: SGTL.api + '/Presupuestos/' +
                        encodeURIComponent(p.id),
                    type: 'GET',
                    cache: false
                }, 'No se pudo abrir el presupuesto para generar el viaje. Probá de nuevo.'),

                SGTL.ajax({
                    url: SGTL.api + '/Presupuestos/Catalogos',
                    type: 'GET',
                    cache: false
                }, 'No se pudieron cargar los choferes. Probá de nuevo.')
            ]);

            if (document.querySelector('.modal.show')) return;

            const actual = detalle && detalle.Presupuesto;

            if (!actual ||
                String(actual.id) !== String(p.id) ||
                typeof detalle.Version !== 'string' ||
                !detalle.Version.trim() ||
                !datosCatalogos ||
                !Array.isArray(datosCatalogos.choferes)) {

                throw new Error('Respuesta de generación incompleta.');
            }

            if (actual.estado !== 'Aceptado') {
                SGTL.toastError(
                    'El presupuesto debe estar aceptado para generar un viaje.'
                );

                await cargarListado();
                return;
            }

            if (actual.viajeId &&
                actual.viajeEstado !== 'Cancelado') {

                SGTL.toastError(
                    'El presupuesto ya tiene un viaje vigente.'
                );

                await cargarListado();
                return;
            }

            SGTL.reiniciarFormulario(
                '#formGenerarViaje',
                '#avisoGenerarViaje'
            );

            validadorGenerarViaje.reiniciar();

            el('resumenGenerarViaje').textContent = resumen(actual);

            const choferes = datosCatalogos.choferes.filter(
                chofer => chofer.EstadoChofer === 'Activo'
            );

            completarSelect(
                'choferGenerarViaje',
                choferes,
                'Chofer_ID',
                chofer => chofer.Apellido + ', ' + chofer.Nombre,
                'Seleccioná un chofer'
            );

            el('choferGenerarViaje').value = actual.choferId
                ? String(actual.choferId)
                : '';
            actualizarAvisoWhatsApp();

            presupuestoParaViaje = {
                id: actual.id,
                version: detalle.Version,
                viajeActualId: actual.viajeId || null
            };

            el('btnGenerarViaje').disabled = !choferes.length;

            if (!choferes.length) {
                SGTL.avisoFormulario(
                    '#avisoGenerarViaje',
                    'No hay choferes activos para generar el viaje.'
                );
            }

            SGTL.modal('#modalGenerarViaje', 'show');
        } catch (error) {
            SGTL.toastError(
                error.mensajeUsuario ||
                'No se pudo preparar la generación del viaje. Probá de nuevo.'
            );
        } finally {
            listo();
            abriendoDetalle = false;
        }
    }

    function actualizarAvisoWhatsApp() {
        const campo = el('choferGenerarViaje');
        const chofer = campo.value ? campo.selectedOptions[0].textContent : '';
        const aviso = el('avisoWhatsAppGenerarViaje');

        aviso.innerHTML = chofer
            ? 'Al generar, <strong>' + SGTL.escapar(chofer) + '</strong> recibe la hoja de ruta por WhatsApp.'
            : '';
        aviso.classList.toggle('d-none', !chofer);
    }

    async function generarViajePresupuesto(evento) {
        evento.preventDefault();

        if (generandoViajePresupuesto) return;

        if (!presupuestoParaViaje) {
            SGTL.avisoFormulario(
                '#avisoGenerarViaje',
                'Cerrá esta ventana y volvé a abrir Generar viaje.'
            );
            return;
        }

        const campoChofer = el('choferGenerarViaje');

        if (campoChofer.disabled) {
            SGTL.avisoFormulario(
                '#avisoGenerarViaje',
                'No hay choferes activos disponibles.'
            );
            return;
        }

        validadorGenerarViaje.validarTodo();

        if (!SGTL.revisarFormulario(
            '#formGenerarViaje',
            '#avisoGenerarViaje'
        )) return;

        const presupuesto = presupuestoParaViaje;
        const choferId = Number(campoChofer.value);
        const estabaDeshabilitado = campoChofer.disabled;

        generandoViajePresupuesto = true;

        const listo = SGTL.procesando('#btnGenerarViaje');

        campoChofer.disabled = true;

        SGTL.avisoFormulario('#avisoGenerarViaje', '');

        let respuesta;
        let generado = false;
        let recargarListado = false;

        try {
            respuesta = await SGTL.ajax({
                url: SGTL.api + '/Presupuestos/' +
                    encodeURIComponent(presupuesto.id) +
                    '/Viaje',
                type: 'POST',
                contentType: 'application/json; charset=utf-8',
                processData: false,
                data: JSON.stringify({
                    ChoferId: choferId,
                    Version: presupuesto.version,
                    ViajeActualId: presupuesto.viajeActualId
                })
            }, 'No se pudo generar el viaje. Revisá los datos y probá de nuevo.');

            generado = true;
            recargarListado = true;
        } catch (error) {
            const estadoHttp = error.xhr && error.xhr.status;
            const ocupados = ocupadosDe(error);

            const requiereReabrir =
                (estadoHttp === 404 || estadoHttp === 409) &&
                !ocupados.length;

            if (requiereReabrir) {
                presupuestoParaViaje = null;
                recargarListado = true;
            }

            const choferOcupado = ocupados.find(
                ocupado => ocupado.PropertyName === 'ChoferID'
            );

            if (choferOcupado) {
                SGTL.marcarError(campoChofer, choferOcupado.ErrorMessage);
            }

            const mensaje = estadoHttp === 404
                ? 'El presupuesto ya no está disponible.'
                : error.mensajeUsuario ||
                'No se pudo generar el viaje. Probá de nuevo.';

            SGTL.avisoFormulario(
                '#avisoGenerarViaje',
                mensaje + (requiereReabrir
                    ? ' Cerrá esta ventana y volvé a abrir Generar viaje cuando hayas revisado el presupuesto.'
                    : '')
            );
        } finally {
            listo();
            generandoViajePresupuesto = false;
            campoChofer.disabled = estabaDeshabilitado;

            el('btnGenerarViaje').disabled =
                !presupuestoParaViaje || campoChofer.disabled;
        }

        if (generado) {
            SGTL.modal('#modalGenerarViaje', 'hide');

            SGTL.toastExito(
                respuesta && respuesta.Message ||
                'Viaje generado.'
            );

            SGTL.avisarWhatsApp(respuesta && respuesta.WhatsApp);
        }

        if (recargarListado) {
            await cargarListado();
        }
    }

    async function eliminarPresupuesto(p, boton) {
        if (eliminandoPresupuesto || p.viajeId ||
            document.querySelector('.modal.show')) return;

        eliminandoPresupuesto = true;
        let recargar = false;
        const listo = SGTL.procesando(boton);

        try {
            const previa = await SGTL.ajax({
                url: SGTL.api + '/Presupuestos/' +
                    encodeURIComponent(p.id) + '/AlEliminar',
                type: 'GET',
                cache: false
            }, 'No se pudo revisar el presupuesto antes de eliminar. Probá de nuevo.');

            if (!previa || String(previa.Id) !== String(p.id) ||
                typeof previa.Version !== 'string' || !previa.Version.trim()) {
                throw new Error('Respuesta de eliminación incompleta.');
            }

            if (document.querySelector('.modal.show')) return;

            let confirmacionVigente = true;

            await SGTL.confirmar({
                titulo: '¿Eliminar el presupuesto #' + p.id + '?',
                mensaje: ['No se puede deshacer.', previa.Mensaje]
                    .filter(Boolean).join(' '),
                verbo: 'Eliminar',
                peligro: true,
                accion: async () => {
                    if (!confirmacionVigente) {
                        throw {
                            mensajeUsuario: 'Cerrá esta ventana y volvé a elegir Eliminar para revisar los datos actuales.'
                        };
                    }

                    try {
                        const respuesta = await SGTL.ajax({
                            url: SGTL.api + '/Presupuestos/' +
                                encodeURIComponent(p.id),
                            type: 'DELETE',
                            contentType: 'application/json; charset=utf-8',
                            processData: false,
                            data: JSON.stringify({ Version: previa.Version })
                        }, 'No se pudo eliminar el presupuesto. Probá de nuevo.');

                        confirmacionVigente = false;
                        recargar = true;
                        SGTL.toastExito(respuesta && respuesta.Message ||
                            'Presupuesto #' + p.id + ' eliminado.');
                    } catch (error) {
                        const estadoHttp = error.xhr && error.xhr.status;

                        if ([401, 403, 404, 409].includes(estadoHttp)) {
                            confirmacionVigente = false;
                            recargar = true;
                            error.mensajeUsuario = (estadoHttp === 404
                                ? 'El presupuesto ya no está disponible.'
                                : error.mensajeUsuario ||
                                'No se puede eliminar el presupuesto.') +
                                ' Cerrá esta ventana y volvé a elegir Eliminar.';
                        }

                        throw error;
                    }
                }
            });
        } catch (error) {
            const estadoHttp = error.xhr && error.xhr.status;
            recargar = estadoHttp === 404 || estadoHttp === 409;

            SGTL.toastError(estadoHttp === 404
                ? 'El presupuesto ya no está disponible.'
                : error.mensajeUsuario ||
                'No se pudo preparar la eliminación. Probá de nuevo.');
        } finally {
            listo();
            eliminandoPresupuesto = false;
        }

        if (recargar) await cargarListado();
    }

    function verPdf(p) {
        SGTL.verPdf({
            titulo: 'Ver PDF del presupuesto #' + p.id,
            preparar: async () => {
                const datos = await SGTL.ajax({
                    url: SGTL.api + '/Presupuestos/' + encodeURIComponent(p.id),
                    type: 'GET',
                    cache: false
                }, 'No se pudo abrir el presupuesto. Cerrá esta ventana y probá de nuevo.');
                const cliente = await SGTL.ajax({
                    url: SGTL.api + '/Clientes/' + encodeURIComponent(datos.Presupuesto.clienteId),
                    type: 'GET',
                    cache: false
                }, 'No se pudieron leer los datos del cliente para el PDF. Probá de nuevo.').catch(error => {
                    if (error.xhr && error.xhr.status === 404) return null;
                    throw error;
                });
                const doc = await PresupuestoPDF.preparar(datos.Presupuesto, cliente);
                return { blob: doc.output('blob'), nombre: 'Presupuesto_' + p.id + '.pdf' };
            }
        });
    }
    function abrirEnvio(p) {
        if (!window.PresupuestoEmail ||
            typeof window.PresupuestoEmail.abrir !== 'function') {
            SGTL.toastError(
                'No se pudo cargar el envío por e-mail. Recargá la pantalla y probá de nuevo.'
            );
            return;
        }

        PresupuestoEmail.abrir(p.id);
    }

    function cargarDatos(datos) {
        if (document.querySelector('.modal.show')) {
            SGTL.toastError(
                'Cerrá las ventanas abiertas antes de actualizar los datos.'
            );
            return false;
        }

        datos = datos || {};

        Object.keys(catalogos).forEach(clave => {
            catalogos[clave] = Array.isArray(datos[clave])
                ? datos[clave].slice()
                : [];
        });

        const clientes = catalogos.clientes.filter(
            c => c.EstadoCliente !== false && c.EstadoCliente !== 0
        );

        const camiones = catalogos.camiones.filter(
            c => c.EstadoCamion === 'Activo'
        );

        const choferes = catalogos.choferes.filter(
            c => c.EstadoChofer === 'Activo'
        );

        completarSelect(
            'clientePresupuesto',
            clientes,
            'Cliente_ID',
            c => c.Razon_Social,
            'Seleccioná un cliente'
        );

        completarSelect(
            'fCliente',
            catalogos.clientes,
            'Cliente_ID',
            c => c.Razon_Social,
            'Todos'
        );

        completarSelect(
            'camionPresupuesto',
            camiones,
            'Camion_ID',
            c => c.Dominio,
            'Seleccioná un camión'
        );

        ['choferPresupuesto', 'choferGenerarViaje'].forEach(id => {
            completarSelect(
                id,
                choferes,
                'Chofer_ID',
                c => c.Apellido + ', ' + c.Nombre,
                id === 'choferPresupuesto' ? 'Sin asignar' : 'Seleccioná un chofer'
            );
        });

        SelectClientePredictivo.establecerDeshabilitado(
            'clientePresupuesto',
            !clientes.length
        );

        SelectClientePredictivo.sincronizar('clientePresupuesto');
        actualizarRecorrido();
        filtrosUI.actualizar();

        return true;
    }

    async function cargarListado() {
        const pedido = ++pedidoListado;
        const rango = filtros.rango;

        registros = [];

        SGTL.avisoFormulario('#avisoListadoPresupuestos', '');
        SGTL.tabla.cargando('#filasPresupuestos', 8);
        SGTL.tabla.paginacion('#paginacionPresupuestos', {
            total: 0
        });

        try {
            const [datos, cambiosNuevos] = await Promise.all([
                SGTL.ajax({
                    url: SGTL.api + '/Presupuestos/Buscar',
                    type: 'GET',
                    data: {
                        ...ordenListado.parametros(),
                        numero: filtros.numero || '',
                        clienteId: filtros.cliente || '',
                        estado: filtros.estado || '',
                        desde: rango ? rango.desde : '',
                        hasta: rango ? rango.hasta : '',
                        recorrido: filtros.recorrido || '',
                        page: pagina,
                        pageSize: tamanio
                    }
                }, 'No se pudieron cargar los presupuestos. Probá de nuevo.'),
                SGTLCambiosTarifa.cargar()
            ]);

            if (pedido !== pedidoListado) return;

            registros = datos.Presupuestos;
            cambiosTarifa = cambiosNuevos;
            totalRegistros = datos.Total;
            pagina = datos.Pagina;

            dibujar();
        } catch (error) {
            if (pedido !== pedidoListado) return;

            registros = [];
            totalRegistros = 0;

            SGTL.tabla.vacia(
                '#filasPresupuestos',
                8,
                'No se pudieron cargar los presupuestos.'
            );

            SGTL.tabla.paginacion('#paginacionPresupuestos', {
                total: 0
            });

            SGTL.avisoFormulario(
                '#avisoListadoPresupuestos',
                error.mensajeUsuario ||
                'No se pudieron cargar los presupuestos. Probá de nuevo.'
            );
        }
    }

    async function cargarCatalogos() {
        el('btnNuevoPresupuesto').disabled = true;

        try {
            const datos = await SGTL.ajax({
                url: SGTL.api + '/Presupuestos/Catalogos',
                type: 'GET'
            }, 'No se pudieron cargar los datos para preparar presupuestos. Recargá la página para volver a intentar.');

            if (cargarDatos(datos)) {
                el('btnNuevoPresupuesto').disabled = false;
            }
        } catch (error) {
            SGTL.toastError(
                error.mensajeUsuario ||
                'No se pudieron cargar los datos para preparar presupuestos. Recargá la página para volver a intentar.'
            );
        }
    }

    async function inicializarApariencia() {
        const indicador = el('cargandoApariencia');

        try {
            const encabezado = window.loadHeader();
            window.loadFooter();

            const [contenido] = await Promise.all([
                SGTL.ajax({
                    url: SGTL.api + '/GestionContenido/1',
                    type: 'GET'
                }, 'No se pudo cargar la apariencia de SGTL.'),
                encabezado,
                window.loadSidebar()
            ]);

            const datos = contenido || {};
            const textoPie = datos.ContenidoPiePagina || window.SGTL_CONTENIDO_DEFAULT.pie;
            const contenedorPie = el('footer-container');

            window.applyStyles(
                datos.Logo,
                datos.ColorFondo,
                datos.ColorBotonesMenu,
                textoPie
            );

            if (!contenedorPie.querySelector('.footer p')) {
                const esperarPie = new MutationObserver(() => {
                    const parrafo = contenedorPie.querySelector('.footer p');
                    if (!parrafo) return;

                    esperarPie.disconnect();
                    parrafo.innerHTML = textoPie;
                });

                esperarPie.observe(contenedorPie, {
                    childList: true,
                    subtree: true
                });
            }

            indicador.classList.add('d-none');
            el('app').classList.remove('d-none');
        } catch {
            indicador.textContent =
                'No se pudo cargar la pantalla. Recargá la página para volver a intentar.';
        }
    }
    async function abrirPresupuestoDesdeEnlace() {
        const valor = new URLSearchParams(window.location.search).get('abrir');
        if (valor === null) return;

        const id = Number(valor);
        if (!/^[1-9]\d{0,9}$/.test(valor) ||
            !Number.isSafeInteger(id) ||
            id > 2147483647) {
            SGTL.toastError('El enlace del presupuesto no es válido.');
            return;
        }

        await abrirDetalle({ id: id });
    }
    function iniciar() {
        inicializarApariencia();
        ordenListado = SGTL.tabla.habilitarOrden(
            '#tablaPresupuestos',
            () => {
                pagina = 1;
                cargarListado();
            },
            { orden: 'numero', direccion: 'desc' }
        );

        SelectClientePredictivo.inicializar('clientePresupuesto', {
            idCampo: 'buscarClientePresupuesto',
            placeholder: 'Buscá un cliente'
        });

        calendarioInicio = prepararCalendario('inicioPresupuesto');
        calendarioFin = prepararCalendario('finPresupuesto');

        validador = SGTL.validador([
            {
                id: 'buscarClientePresupuesto',
                requerido: 'Seleccioná un cliente.',
                validar: () => el('clientePresupuesto').value
                    ? ''
                    : 'Seleccioná un cliente de la lista.'
            },
            {
                id: 'origenPresupuesto',
                requerido: 'Seleccioná un origen.'
            },
            {
                id: 'destinoPresupuesto',
                requerido: 'Seleccioná un destino.'
            },
            {
                id: 'inicioPresupuesto',
                requerido: 'Completá la fecha y hora de inicio.',
                validar: valor => {
                    if (!fechaHora(valor)) return 'Ingresá una fecha y hora válidas.';

                    return valor.substring(0, 10) < SGTL.fechaISO(new Date())
                        ? 'El inicio no puede ser anterior a hoy.'
                        : '';
                }
            },
            {
                id: 'finPresupuesto',
                requerido: 'Completá la fecha y hora de fin.',
                validar: validarFinRuta
            },
            {
                id: 'camionPresupuesto',
                requerido: 'Seleccioná un camión.',
                validar: () => ocupado.CamionID
            },
            {
                id: 'choferPresupuesto',
                validar: () => ocupado.ChoferID
            },
            {
                id: 'distanciaPresupuesto',
                get requerido() {
                    return distanciaManual ? '' : 'Calculá la distancia con el mapa.';
                },
                validar: () =>
                    Number.isFinite(distanciaRuta) && distanciaRuta > 0
                        ? ''
                        : 'La distancia debe ser mayor que cero.'
            },
            {
                id: 'emailPresupuesto',
                validar: (valor, campo) => campo.validity.typeMismatch
                    ? 'Ingresá un e-mail válido.'
                    : ''
            },
            {
                id: 'kmManualPresupuesto',
                requerido: 'Escribí los km con números, por ejemplo 146,8.',
                validar: valor => leerKm(valor) > 0
                    ? ''
                    : 'Escribí los km con números, por ejemplo 146,8.'
            },
            {
                id: 'motivoKmManualPresupuesto',
                get requerido() {
                    return kmCargadosAMano() ? 'Completá el motivo.' : '';
                }
            }
        ]);

        cambios = SGTL.cambiosSinGuardar('#modalPresupuesto');

        SGTL.rangoFechas('#fFecha', {
            onClose: fechas => {
                if (fechas.length !== 1) buscar();
            }
        });

        filtrosUI = SGTL.filtros([
            '#fNumero',
            '#fCliente',
            '#fFecha',
            '#fEstado',
            '#fRecorrido'
        ], buscar);

        el('btnBuscarPresupuestos').disabled = false;

        el('formBuscarPresupuestos').addEventListener('submit', evento => {
            evento.preventDefault();
            buscar();
        });

        ['fCliente', 'fEstado'].forEach(id => {
            el(id).addEventListener('change', buscar);
        });

        el('fNumero').addEventListener('input', () => {
            el('fNumero').value = el('fNumero').value.replace(/[^0-9]/g, '');
            filtrosUI.actualizar();
        });

        el('clientePresupuesto').addEventListener('change', () => {
            const cliente = catalogos.clientes.find(
                c => String(c.Cliente_ID) === el('clientePresupuesto').value
            );

            el('emailPresupuesto').value = cliente && cliente.Email || '';
            el('origenPresupuesto').value = '';
            el('destinoPresupuesto').value = '';

            actualizarRecorrido();
            limpiarRuta();
            invalidarImporte();
            validador.validar('buscarClientePresupuesto');
        });

        ['origenPresupuesto', 'destinoPresupuesto'].forEach(id => {
            el(id).addEventListener('change', () => {
                distanciaRuta = null;
                minutosRuta = null;
                el('distanciaPresupuesto').value = '';
                invalidarImporte();
                calcularRuta(false);
                revisarOcupado();
            });
        });

        el('modalPresupuesto').addEventListener(
            'shown.bs.modal',
            evento => {
                if (evento.target !== el('modalPresupuesto')) return;

                if (el('origenPresupuesto').value &&
                    el('destinoPresupuesto').value) {
                    calcularRuta(distanciaRuta > 0);
                } else {
                    mapa.cargar().catch(() => {
                        mostrarMensajeMapa('');
                        usarDistanciaManual(true, 'No se pudo cargar Google Maps.');
                    });
                }
            }
        );

        el('btnAltaOrigenPresupuesto').addEventListener(
            'click',
            () => abrirAltaUbicacion('Origen')
        );

        el('btnAltaDestinoPresupuesto').addEventListener(
            'click',
            () => abrirAltaUbicacion('Destino')
        );

        el('modalPresupuesto').addEventListener(
            'hidden.bs.modal',
            evento => {
                if (evento.target === el('modalPresupuesto')) {
                    limpiarRuta();
                }
            }
        );

        el('btnRecalcularRuta').addEventListener(
            'click',
            () => calcularRuta(false)
        );

        el('kmManualPresupuesto').addEventListener(
            'change',
            alCambiarKmManual
        );

        SGTLGoogleMaps.alFallarAutenticacion(() =>
            rutaNoDisponible('Google Maps rechazó la clave para este sitio.')
        );

        el('camionPresupuesto').addEventListener('change', () => {
            invalidarImporte();
            revisarOcupado();
        });
        el('choferPresupuesto').addEventListener('change', revisarOcupado);
        el('tarifaPresupuesto').addEventListener('change', invalidarImporte);

        el('modalPresupuesto').addEventListener('show.bs.modal', evento => {
            if (evento.target === el('modalPresupuesto') &&
                evento.relatedTarget === el('btnNuevoPresupuesto') &&
                (abriendoEdicion || abriendoDetalle || guardandoPresupuesto)) {

                evento.preventDefault();
                return;
            }

            if (evento.target === el('modalPresupuesto') &&
                evento.relatedTarget === el('btnNuevoPresupuesto')) {
                prepararFormulario(null);
            }
        });

        el('formPresupuesto').addEventListener(
            'submit',
            guardarPresupuesto
        );

        document.addEventListener('sgtl:presupuesto-enviado', cargarListado);

        el('formEstadoPresupuesto').addEventListener(
            'submit',
            guardarEstadoPresupuesto
        );

        el('opcionesEstadoPresupuesto').addEventListener(
            'change',
            revisarImpactoEstadoPresupuesto
        );

        el('modalEstadoPresupuesto').addEventListener(
            'hidden.bs.modal',
            evento => {
                if (evento.target !== el('modalEstadoPresupuesto')) return;

                presupuestoCambioEstado = null;
                el('btnGuardarEstadoPresupuesto').disabled = true;
            }
        );

        validadorGenerarViaje = SGTL.validador([
            {
                id: 'choferGenerarViaje',
                requerido: 'Seleccioná un chofer.',
                validar: valor => {
                    const id = Number(valor);

                    return Number.isInteger(id) && id > 0
                        ? ''
                        : 'Seleccioná un chofer válido.';
                }
            }
        ]);

        el('choferGenerarViaje').addEventListener('change', () => {
            SGTL.avisoFormulario('#avisoGenerarViaje', '');
            actualizarAvisoWhatsApp();
        });

        el('formGenerarViaje').addEventListener(
            'submit',
            generarViajePresupuesto
        );

        el('modalGenerarViaje').addEventListener(
            'hidden.bs.modal',
            evento => {
                if (evento.target !== el('modalGenerarViaje')) return;

                presupuestoParaViaje = null;
                el('btnGenerarViaje').disabled = true;
            }
        );

        [
            'btnGuardarEstadoPresupuesto',
            'btnGenerarViaje',
            'btnEnviarPresupuesto',
        ].forEach(id => {
            el(id).disabled = true;
        });

        el('filasPresupuestos').addEventListener('click', evento => {
            const boton = evento.target.closest('button[data-accion]');

            if (!boton ||
                boton.disabled ||
                eliminandoPresupuesto ||
                abriendoEdicion ||
                abriendoDetalle ||
                guardandoPresupuesto ||
                document.querySelector('.modal.show')) return;

            const p = registros.find(
                registro => String(registro.id) === boton.dataset.id
            );

            if (!p) return;

            if (boton.dataset.accion === 'ver') {
                abrirDetalle(p, boton);
            } else if (boton.dataset.accion === 'editar' &&
                p.estado === 'Pendiente' && !p.viajeId) {
                abrirEdicion(p, boton);
            } else if (boton.dataset.accion === 'pdf') {
                verPdf(p);
            } else if (boton.dataset.accion === 'estado' &&
                (!p.viajeId || soloRechazar(p))) {
                abrirEstado(p, boton);
            } else if (boton.dataset.accion === 'siguiente' &&
                p.estado === 'Aceptado' &&
                (!p.viajeId || p.viajeEstado === 'Cancelado')) {
                abrirViaje(p, boton);
            } else if (boton.dataset.accion === 'enviar') {
                abrirEnvio(p);
            } else if (boton.dataset.accion === 'eliminar' && !p.viajeId) {
                eliminarPresupuesto(p, boton);
            }
        });

        limpiarRuta();
        invalidarImporte();
        window.permisoDePagina.then(() => {
            cargarCatalogos();
            buscar();
            abrirPresupuestoDesdeEnlace();
        });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', iniciar, { once: true });
    } else {
        iniciar();
    }
})();