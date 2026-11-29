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

    const el = id => document.getElementById(id);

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
    }

    function limpiarRuta() {
        el('distanciaPresupuesto').value = '';
        el('btnRecalcularRuta').disabled = true;
        el('mapaPresupuestoVacio').classList.remove('d-none');

        el('mensajeMapaPresupuesto').textContent =
            el('origenPresupuesto').value && el('destinoPresupuesto').value
                ? 'El mapa todavía no está disponible.'
                : 'Seleccioná origen y destino para calcular la distancia.';
    }

    function invalidarImporte() {
        el('importePresupuesto').value = '';
        el('vueltaPresupuestoLinea').textContent = '';
        el('vueltaPresupuestoLinea').classList.add('d-none');

        el('tarifaDetallePresupuesto').textContent =
            'La tarifa se determina según el cliente, la fecha, el camión y la distancia.';

        el('avisoCalculoPresupuesto').textContent =
            'El cálculo del importe todavía no está disponible.';

        el('btnGuardarPresupuesto').disabled = true;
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

            const acciones = SGTL.accionesFila([
                SGTL.botonFila('editar', {
                    id: p.id,
                    deshabilitado: p.estado !== 'Pendiente' || conViaje,
                    motivo: 'Solo se pueden editar presupuestos pendientes sin viaje generado.'
                }),
                SGTL.botonFila('pdf', {
                    id: p.id,
                    deshabilitado: true,
                    motivo: 'La vista del PDF todavía no está disponible.'
                }),
                SGTL.botonFila('estado', {
                    id: p.id,
                    deshabilitado: conViaje,
                    motivo: 'El presupuesto ya tiene un viaje generado.'
                }),
                SGTL.botonFila('siguiente', {
                    id: p.id,
                    texto: 'Generar viaje',
                    icono: 'bi-truck',
                    deshabilitado: !puedeGenerar,
                    motivo: 'Se necesita un presupuesto aceptado sin un viaje vigente.'
                }),
                SGTL.botonFila('enviar', {
                    id: p.id
                }),
                SGTL.botonFila('eliminar', {
                    id: p.id,
                    deshabilitado: true,
                    motivo: 'La eliminación todavía no está disponible.'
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
                etiquetaEstado(p) +
                '</td>' +
                '<td class="text-center text-nowrap">' +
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

    function prepararFormulario(p) {
        SGTL.reiniciarFormulario('#formPresupuesto', '#avisoFormPresupuesto');
        validador.reiniciar();
        calendarioInicio.clear(false);
        calendarioFin.clear(false);

        el('tituloModalPresupuesto').textContent = p
            ? 'Editar presupuesto #' + p.id
            : 'Registrar presupuesto';

        el('presupuestoId').value = p ? p.id : '';
        el('clientePresupuesto').value = p ? String(p.clienteId) : '';

        SelectClientePredictivo.sincronizar('clientePresupuesto');
        actualizarRecorrido();

        if (p) {
            const campos = {
                origenPresupuesto: p.origenId,
                destinoPresupuesto: p.destinoId,
                camionPresupuesto: p.camionId,
                choferPresupuesto: p.choferId,
                emailPresupuesto: p.email,
                tipoTarifaPresupuesto: p.tipoTarifa,
                validezPresupuesto: p.validez,
                pagoPresupuesto: p.pago,
                condicionesPresupuesto: p.condiciones
            };

            Object.keys(campos).forEach(id => {
                el(id).value = campos[id] == null ? '' : String(campos[id]);
            });

            calendarioInicio.setDate(p.fechaInicio || '', false);
            calendarioFin.setDate(p.fechaFin || '', false);
        }

        limpiarRuta();
        actualizarFechas();
        cambios.limpiar();

        if (el('clientePresupuesto').disabled) {
            SGTL.avisoFormulario(
                '#avisoFormPresupuesto',
                'Todavía no están disponibles los clientes para preparar el presupuesto.'
            );
        }
    }

    function resumen(p) {
        return '#' + p.id + ' · ' + (p.cliente || '') + ' · ' +
            (p.origen || '') + ' → ' + (p.destino || '');
    }

    function abrirEstado(p) {
        SGTL.reiniciarFormulario(
            '#formEstadoPresupuesto',
            '#avisoEstadoPresupuesto'
        );

        el('resumenEstadoPresupuesto').textContent = resumen(p);
        el('estadoActualPresupuesto').innerHTML = etiquetaEstado(p);

        SGTL.opcionesEstado(
            '#opcionesEstadoPresupuesto',
            'estadoPresupuestoNuevo',
            Object.keys(ESTADOS)
                .filter(estado => estado !== p.estado)
                .map(estado => ({
                    valor: estado,
                    etiqueta: SGTL.estado(estado, estado, ESTADOS[estado].color),
                    texto: ESTADOS[estado].texto
                }))
        );

        SGTL.avisoFormulario(
            '#avisoEstadoPresupuesto',
            'El cambio de estado todavía no está disponible.'
        );

        SGTL.modal('#modalEstadoPresupuesto', 'show');
    }

    function abrirViaje(p) {
        SGTL.reiniciarFormulario('#formGenerarViaje', '#avisoGenerarViaje');

        el('resumenGenerarViaje').textContent = resumen(p);
        el('choferGenerarViaje').value = p.choferId ? String(p.choferId) : '';

        SGTL.avisoFormulario(
            '#avisoGenerarViaje',
            'La generación del viaje todavía no está disponible.'
        );

        SGTL.modal('#modalGenerarViaje', 'show');
    }

    function abrirEnvio(p) {
        SGTL.reiniciarFormulario(
            '#formEnviarPresupuesto',
            '#avisoEnviarPresupuesto'
        );

        el('resumenEnviarPresupuesto').textContent = resumen(p);

        const cliente = catalogos.clientes.find(
            c => String(c.Cliente_ID) === String(p.clienteId)
        );

        el('destinatarioPresupuesto').value =
            p.email || (cliente && cliente.Email) || '';

        SGTL.avisoFormulario(
            '#avisoEnviarPresupuesto',
            'El envío por e-mail todavía no está disponible.'
        );

        SGTL.modal('#modalEnviarPresupuesto', 'show');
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
        SGTL.tabla.paginacion('#paginacionPresupuestos', { total: 0 });

        try {
            const datos = await SGTL.ajax({
                url: SGTL.api + '/Presupuestos/Buscar',
                type: 'GET',
                data: {
                    numero: filtros.numero || '',
                    clienteId: filtros.cliente || '',
                    estado: filtros.estado || '',
                    desde: rango ? rango.desde : '',
                    hasta: rango ? rango.hasta : '',
                    recorrido: filtros.recorrido || '',
                    page: pagina,
                    pageSize: tamanio
                }
            }, 'No se pudieron cargar los presupuestos. Probá de nuevo.');

            if (pedido !== pedidoListado) return;

            registros = datos.Presupuestos;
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

            SGTL.tabla.paginacion(
                '#paginacionPresupuestos',
                { total: 0 }
            );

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
            const datos = await SGTL.ajax({
                url: SGTL.api + '/Presupuestos/Buscar',
                type: 'GET',
                data: {
                    numero: filtros.numero || '',
                    clienteId: filtros.cliente || '',
                    estado: filtros.estado || '',
                    desde: rango ? rango.desde : '',
                    hasta: rango ? rango.hasta : '',
                    recorrido: filtros.recorrido || '',
                    page: pagina,
                    pageSize: tamanio
                }
            }, 'No se pudieron cargar los presupuestos. Probá de nuevo.');

            if (pedido !== pedidoListado) return;

            registros = datos.Presupuestos;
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

    function iniciar() {
        inicializarApariencia();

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
                validar: valor => fechaHora(valor)
                    ? ''
                    : 'Ingresá una fecha y hora válidas.'
            },
            {
                id: 'finPresupuesto',
                requerido: 'Completá la fecha y hora de fin.',
                validar: valor => {
                    const inicio = fechaHora(el('inicioPresupuesto').value);
                    const fin = fechaHora(valor);

                    if (!fin) return 'Ingresá una fecha y hora válidas.';

                    return inicio && fin < inicio
                        ? 'El fin debe ser igual o posterior al inicio.'
                        : '';
                }
            },
            {
                id: 'camionPresupuesto',
                requerido: 'Seleccioná un camión.'
            },
            {
                id: 'tipoTarifaPresupuesto',
                requerido: 'Seleccioná un tipo de tarifa.'
            },
            {
                id: 'distanciaPresupuesto',
                requerido: 'Calculá la distancia con el mapa.',
                validar: valor => SGTL.montoCentavos(valor) > 0
                    ? ''
                    : 'La distancia debe ser mayor que cero.'
            },
            {
                id: 'emailPresupuesto',
                validar: (valor, campo) => campo.validity.typeMismatch
                    ? 'Ingresá un e-mail válido.'
                    : ''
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
                limpiarRuta();
                invalidarImporte();
            });
        });

        ['camionPresupuesto', 'tipoTarifaPresupuesto'].forEach(id => {
            el(id).addEventListener('change', invalidarImporte);
        });

        el('modalPresupuesto').addEventListener('show.bs.modal', evento => {
            if (evento.target === el('modalPresupuesto') &&
                evento.relatedTarget === el('btnNuevoPresupuesto')) {
                prepararFormulario(null);
            }
        });

        el('formPresupuesto').addEventListener('submit', evento => {
            evento.preventDefault();
            validador.validarTodo();

            if (SGTL.revisarFormulario(
                '#formPresupuesto',
                '#avisoFormPresupuesto'
            )) {
                SGTL.avisoFormulario(
                    '#avisoFormPresupuesto',
                    'El guardado todavía no está disponible. Los datos no se guardaron.'
                );
            }
        });

        const pendientes = [
            [
                'formEstadoPresupuesto',
                'avisoEstadoPresupuesto',
                'El cambio de estado todavía no está disponible.'
            ],
            [
                'formGenerarViaje',
                'avisoGenerarViaje',
                'La generación del viaje todavía no está disponible.'
            ],
            [
                'formEnviarPresupuesto',
                'avisoEnviarPresupuesto',
                'El envío por e-mail todavía no está disponible.'
            ]
        ];

        pendientes.forEach(([form, aviso, mensaje]) => {
            el(form).addEventListener('submit', evento => {
                evento.preventDefault();
                SGTL.avisoFormulario('#' + aviso, mensaje);
            });
        });

        [
            'btnGuardarPresupuesto',
            'btnGuardarEstadoPresupuesto',
            'btnGenerarViaje',
            'btnEnviarPresupuesto',
            'btnEnviarDesdeVista',
            'btnImprimirPresupuesto',
            'btnDescargarPresupuesto',
            'btnRecalcularRuta'
        ].forEach(id => {
            el(id).disabled = true;
        });

        el('filasPresupuestos').addEventListener('click', evento => {
            const boton = evento.target.closest('button[data-accion]');

            if (!boton || boton.disabled) return;

            const p = registros.find(
                registro => String(registro.id) === boton.dataset.id
            );

            if (!p) return;

            if (boton.dataset.accion === 'editar' &&
                p.estado === 'Pendiente' && !p.viajeId) {
                prepararFormulario(p);
                SGTL.modal('#modalPresupuesto', 'show');
            } else if (boton.dataset.accion === 'estado' && !p.viajeId) {
                abrirEstado(p);
            } else if (boton.dataset.accion === 'siguiente' &&
                p.estado === 'Aceptado' &&
                (!p.viajeId || p.viajeEstado === 'Cancelado')) {
                abrirViaje(p);
            } else if (boton.dataset.accion === 'enviar') {
                abrirEnvio(p);
            }
        });

        limpiarRuta();
        invalidarImporte();
        cargarCatalogos();
        buscar();

        window.SGTLPresupuestos = {
            cargarDatos: cargarDatos
        };
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', iniciar, { once: true });
    } else {
        iniciar();
    }
})();