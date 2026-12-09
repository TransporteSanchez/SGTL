(function () {
    'use strict';

    if (document.body.dataset.choferes !== 'listado') return;

    var COLUMNAS = 7;
    var pagina = 1;
    var tamanio = 15;
    var aplicados = {};
    var pedido = 0;
    var detalle = 0;

    function el(id) {
        return document.getElementById(id);
    }

    function texto(valor) {
        return String(valor == null ? '' : valor).trim();
    }

    // Las fechas de auditoría se guardan en UTC y pueden llegar sin zona.
    function instante(valor) {
        var iso = texto(valor);
        if (!iso) return null;
        if (!/(Z|[+-]\d{2}:\d{2})$/i.test(iso)) iso += 'Z';
        var fecha = new Date(iso);
        return isNaN(fecha.getTime()) ? null : fecha;
    }

    function fechaRegistro(valor) {
        return SGTL.fecha(instante(valor), { hora: true });
    }

    function dato(id, valor) {
        el(id).textContent = texto(valor) || '—';
    }

    function leerFiltros() {
        var datos = {};
        var nombre = el('fNombre').value.trim();
        var apellido = el('fApellido').value.trim();
        var dni = el('fDni').value.trim();
        var estado = el('fEstado').value;
        var rango = SGTL.valorRango('#fFecha');

        if (nombre) datos.nombre = nombre;
        if (apellido) datos.apellido = apellido;
        if (dni) datos.dni = dni;
        if (estado) datos.estadoChofer = estado;
        if (rango) {
            datos.fechaDesde = rango.desde + ' 00:00:00.000';
            datos.fechaHasta = rango.hasta + ' 23:59:59.999';
        }
        return datos;
    }

    function consultar(numero, cantidad, mensaje) {
        return SGTL.ajax({
            url: SGTL.api + '/Choferes/Buscar',
            type: 'GET',
            cache: false,
            data: Object.assign({ page: numero, pageSize: cantidad }, aplicados)
        }, mensaje);
    }

    // pageSize 0 en Buscar no trae filas: para «Todos» y Exportar se pide el total.
    function traer(numero, cantidad, mensaje) {
        if (cantidad) return consultar(numero, cantidad, mensaje);
        return consultar(1, 1, mensaje).then(function (primero) {
            if (!primero.TotalRecords || primero.TotalRecords === 1) return primero;
            return consultar(1, primero.TotalRecords, mensaje);
        });
    }

    function fila(chofer) {
        return '<tr>' +
            '<td class="text-center">' + SGTL.escapar(chofer.Chofer_ID) + '</td>' +
            '<td class="text-center text-nowrap">' + SGTL.escapar(fechaRegistro(chofer.Fecha_Alta) || '—') + '</td>' +
            '<td>' + SGTL.escapar(texto(chofer.Nombre) || '—') + '</td>' +
            '<td>' + SGTL.escapar(texto(chofer.Apellido) || '—') + '</td>' +
            '<td>' + SGTL.escapar(texto(chofer.DNI) || '—') + '</td>' +
            '<td class="text-center">' + SGTL.estado(chofer.EstadoChofer) + '</td>' +
            '<td class="text-center text-nowrap">' + SGTL.accionesFila([
                SGTL.botonFila('ver', { id: chofer.Chofer_ID })
            ]) + '</td></tr>';
    }

    function dibujar(datos) {
        var filas = datos.Results || [];
        var total = datos.TotalRecords || 0;
        el('btnExportar').disabled = !total;

        if (filas.length) SGTL.tabla.llenar('#filasChoferes', filas.map(fila).join(''));
        else SGTL.tabla.vacia('#filasChoferes', COLUMNAS);

        SGTL.tabla.paginacion('#paginacionChoferes', {
            total: total,
            tamanioPagina: tamanio,
            pagina: pagina,
            alCambiarPagina: function (numero) {
                pagina = numero;
                cargar();
            },
            alCambiarTamanio: function (nuevo) {
                tamanio = nuevo;
                pagina = 1;
                cargar();
            }
        });
    }

    function cargar() {
        var turno = ++pedido;
        el('btnExportar').disabled = true;
        SGTL.tabla.cargando('#filasChoferes', COLUMNAS);
        SGTL.tabla.paginacion('#paginacionChoferes', { total: 0 });

        return traer(pagina, tamanio, 'No se pudieron cargar los choferes. Probá de nuevo.').then(function (datos) {
            if (turno !== pedido) return;
            dibujar(datos);
        }, function (error) {
            if (turno !== pedido) return;
            el('btnExportar').disabled = true;
            SGTL.tabla.vacia('#filasChoferes', COLUMNAS, 'No se pudieron cargar los choferes.');
            SGTL.toastError(error.mensajeUsuario || 'No se pudieron cargar los choferes. Probá de nuevo.');
        });
    }

    function buscar() {
        aplicados = leerFiltros();
        pagina = 1;
        return cargar();
    }

    function csvSeguro(valor) {
        return typeof valor === 'string' && /^[\s]*[=+\-@]/.test(valor) ? "'" + valor : valor;
    }

    function exportar() {
        var boton = el('btnExportar');
        if (boton.disabled) return;
        var listo = SGTL.procesando(boton);

        traer(1, 0, 'No se pudo exportar. Probá de nuevo.').then(function (datos) {
            listo();
            var filas = datos.Results || [];
            if (!filas.length) {
                SGTL.toastError('No hay choferes para exportar con los filtros elegidos.');
                return;
            }
            SGTL.descargarCSV('Listado_Choferes.csv', [
                'ID', 'DNI', 'CUIL', 'Nombre', 'Apellido',
                'Teléfono particular', 'Teléfono celular', 'E-mail',
                'Provincia', 'Localidad', 'Calle', 'Altura', 'Estado',
                'Fecha de alta', 'Usuario de alta', 'Fecha de modificación', 'Usuario de modificación'
            ], filas.map(function (chofer) {
                return [
                    chofer.Chofer_ID, texto(chofer.DNI), texto(chofer.CUIL),
                    texto(chofer.Nombre), texto(chofer.Apellido),
                    texto(chofer.TelefonoFijo), texto(chofer.TelefonoCelular), texto(chofer.Email),
                    texto(chofer.Nombre_Provincia), texto(chofer.Nombre_Localidad),
                    texto(chofer.Calle), texto(chofer.AlturaCalle), texto(chofer.EstadoChofer),
                    fechaRegistro(chofer.Fecha_Alta), texto(chofer.Usu_Alta),
                    fechaRegistro(chofer.Fecha_Modi), texto(chofer.Usu_Modi)
                ].map(csvSeguro);
            }));
        }, function (error) {
            listo();
            SGTL.toastError(error.mensajeUsuario || 'No se pudo exportar. Probá de nuevo.');
        });
    }

    function ver(id, boton) {
        var turno = ++detalle;
        var listo = SGTL.procesando(boton);

        SGTL.ajax({
            url: SGTL.api + '/Choferes/' + id,
            type: 'GET',
            cache: false
        }, 'No se pudo abrir el detalle. Probá de nuevo.').then(function (chofer) {
            if (turno !== detalle) return;
            el('detalleChoferTitulo').textContent = 'Detalle del chofer';
            el('detalleEstado').innerHTML = SGTL.estado(chofer.EstadoChofer);
            dato('dNombre', chofer.Nombre);
            dato('dApellido', chofer.Apellido);
            dato('dDni', chofer.DNI);
            dato('dCuil', chofer.CUIL);
            dato('dEmail', chofer.Email);
            dato('dCelular', chofer.TelefonoCelular);
            dato('dParticular', chofer.TelefonoFijo);
            dato('dProvincia', chofer.Nombre_Provincia);
            dato('dLocalidad', chofer.Nombre_Localidad);
            dato('dCalle', chofer.Calle);
            dato('dAltura', chofer.AlturaCalle);
            el('detalleUsuario').innerHTML = chofer.Usuario_Nombre
                ? SGTL.escapar(texto(chofer.Usuario_Nombre)) + ' ' + SGTL.estado(chofer.Usuario_Estado)
                : '<span class="text-muted">Sin usuario</span>';
            el('detalleRegistro').textContent = SGTL.textoRegistro(
                texto(chofer.Usu_Alta), fechaRegistro(chofer.Fecha_Alta),
                texto(chofer.Usu_Modi), fechaRegistro(chofer.Fecha_Modi)
            );
            SGTL.tabla.cargando('#detalleCamiones', 2);
            SGTL.modal('#detalleChofer', 'show');

            return SGTL.ajax({
                url: SGTL.api + '/Choferes/' + id + '/Chofer_Camion',
                type: 'GET',
                cache: false
            }, 'No se pudieron cargar los camiones asignados.').then(function (camiones) {
                if (turno !== detalle) return;
                if (!camiones || !camiones.length) {
                    SGTL.tabla.vacia('#detalleCamiones', 2, 'No hay un camión asignado.');
                    return;
                }
                SGTL.tabla.llenar('#detalleCamiones', camiones.map(function (camion) {
                    return '<tr><td>' + SGTL.escapar(texto(camion.Dominio) || '—') + '</td><td>' +
                        SGTL.escapar(texto(camion.Cedula) || '—') + '</td></tr>';
                }).join(''));
            }, function () {
                if (turno !== detalle) return;
                SGTL.tabla.vacia('#detalleCamiones', 2, 'No se pudieron cargar los camiones asignados.');
            });
        }, function (error) {
            if (turno === detalle) SGTL.toastError(error.mensajeUsuario || 'No se pudo abrir el detalle. Probá de nuevo.');
        }).then(listo, listo);
    }

    function apariencia() {
        window.loadHeader().catch(function () {
            SGTL.toastError('No se pudo cargar el encabezado. Recargá la página para volver a intentar.');
        });
        window.loadFooter();
        fetch(SGTL.api + '/GestionContenido/1').then(function (respuesta) {
            if (!respuesta.ok) throw new Error();
            return respuesta.json();
        }).then(function (contenido) {
            window.applyStyles(contenido.Logo, contenido.ColorFondo, contenido.ColorBotonesMenu, contenido.ContenidoPiePagina);
        }).catch(function () {
            if (window.applyStyles) window.applyStyles();
            SGTL.toastError('No se pudo cargar la apariencia. Se muestra la configuración predeterminada.');
        });
    }

    function iniciar() {
        apariencia();
        SGTL.rangoFechas('#fFecha', {
            onClose: function (fechas) {
                if (fechas.length !== 1) buscar();
            }
        });

        var filtros = SGTL.filtros(['#fNombre', '#fApellido', '#fDni', '#fFecha', '#fEstado'], buscar);

        function letras(evento) {
            evento.target.value = evento.target.value.replace(/[^A-Za-zÁÉÍÓÚáéíóúÑñüÜ\s']/g, '');
            filtros.actualizar();
        }

        el('fNombre').addEventListener('input', letras);
        el('fApellido').addEventListener('input', letras);
        el('fDni').addEventListener('input', function (evento) {
            evento.target.value = evento.target.value.replace(/\D/g, '').slice(0, 8);
            filtros.actualizar();
        });
        el('fEstado').addEventListener('change', buscar);
        el('formBuscar').addEventListener('submit', function (evento) {
            evento.preventDefault();
            buscar();
        });
        el('btnExportar').addEventListener('click', exportar);
        el('filasChoferes').addEventListener('click', function (evento) {
            var boton = evento.target.closest('button[data-accion]');
            if (!boton || boton.disabled || boton.dataset.accion !== 'ver') return;
            ver(boton.dataset.id, boton);
        });
        el('detalleChofer').addEventListener('hidden.bs.modal', function () {
            detalle++;
        });
        buscar();
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar, { once: true });
    else iniciar();
})();