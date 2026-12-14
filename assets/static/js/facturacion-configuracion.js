(function () {
    'use strict';

    function campo(id) {
        return id ? document.getElementById(id) : null;
    }

    function llenar(select, items, elegido) {
        if (!select) return;

        select.innerHTML = items.map(function (item) {
            return '<option value="' + SGTL.escapar(item.valor) + '">'
                + SGTL.escapar(item.texto) + '</option>';
        }).join('');

        select.value = elegido || '';
    }

    function pedir(tipo) {
        return fetch(
            SGTL.api + '/facturacion-config/emision/' + encodeURIComponent(tipo),
            { headers: SGTL.encabezados() }
        ).then(function (respuesta) {
            return respuesta.json().catch(function () {
                return {};
            }).then(function (datos) {
                if (respuesta.ok && datos.Descripcion) return datos;

                var error = new Error(
                    'No se pudo cargar el tipo de comprobante.');

                error.mensajeUsuario = datos.error || SGTL.mensajeError(
                    {
                        status: respuesta.status,
                        responseJSON: datos
                    },
                    'No se pudo cargar el tipo de comprobante. Probá de nuevo.'
                );

                throw error;
            });
        });
    }

    function cargar(tipo, controles, vigente) {
        controles = controles || {};

        return pedir(tipo).then(function (datos) {
            if (vigente && !vigente()) return datos;

            var tipoControl = campo(controles.tipo);
            var letra = campo(controles.letra);
            var sucursal = campo(controles.sucursal);
            var numero = campo(controles.numero);
            var sucursales = datos.Sucursales || [];
            var configuraciones = datos.Configuraciones || [];

            function mostrar(lista, elegida, proximo, esManual) {
                llenar(sucursal, lista.map(function (s) {
                    return {
                        valor: s.Codigo,
                        texto: s.Codigo + ' · ' + s.Nombre
                    };
                }), elegida);

                if (numero) {
                    numero.dataset.esManual = esManual ? 'true' : 'false';
                    numero.readOnly = !esManual;
                    numero.value = esManual ? '' : proximo || '';
                    SGTL.limpiarError(numero);
                }
            }

            function aplicarLetra() {
                var elegida = configuraciones.filter(function (c) {
                    return c.Letra === letra.value;
                })[0];

                if (!elegida) return mostrar([], '', '');

                mostrar(
                    sucursales.filter(function (s) {
                        return s.Codigo === elegida.SucursalPredeterminada;
                    }),
                    elegida.SucursalPredeterminada,
                    elegida.ProximoNumero,
                    elegida.EsManual
                );
            }

            if (tipoControl && 'value' in tipoControl) {
                tipoControl.value = datos.Descripcion;
            } else if (tipoControl) {
                tipoControl.textContent = datos.Descripcion;
            }

            if (numero) numero.readOnly = true;

            if (letra) {
                llenar(
                    letra,
                    (datos.Letras || []).map(function (l) {
                        return { valor: l, texto: l };
                    }),
                    datos.LetraPredeterminada
                );

                letra.disabled = datos.Tipo === 'REC';
                letra.onchange = configuraciones.length
                    ? aplicarLetra
                    : null;
            }

            if (letra && configuraciones.length) {
                aplicarLetra();
            } else {
                mostrar(
                    sucursales,
                    datos.SucursalPredeterminada,
                    datos.ProximoNumero,
                    datos.EsManual
                );
            }

            return datos;
        });
    }

    function reglaNumero(id) {
        return {
            id: id,
            requerido: 'Ingresá el número del comprobante.',
            soloNumeros: true,
            max: 8,
            regex: /^(?=.*[1-9])[0-9]{1,8}$/,
            mensaje: 'Ingresá un número entre 1 y 99999999.'
        };
    }

    function numeroManual(id) {
        var numero = campo(id);

        return numero && numero.dataset.esManual === 'true'
            ? Number(numero.value)
            : null;
    }

    window.ConfiguracionFacturacion = {
        cargar: cargar,
        reglaNumero: reglaNumero,
        numeroManual: numeroManual
    };
})();