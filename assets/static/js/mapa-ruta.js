(function () {
    'use strict';

    var motivos = {
        NOT_FOUND: 'Google no encontró el origen o el destino.',
        ZERO_RESULTS: 'Google no encontró el origen o el destino.',
        OVER_QUERY_LIMIT: 'Se alcanzó el límite diario de consultas a Google Maps.',
        OVER_DAILY_LIMIT: 'Se alcanzó el límite diario de consultas a Google Maps.',
        REQUEST_DENIED: 'Google Maps rechazó la consulta.'
    };
    var vistaInicial = { center: { lat: -34.6, lng: -58.4 }, zoom: 5 };
    var tiposExactos = ['street_address', 'premise', 'subpremise', 'route', 'intersection', 'establishment', 'point_of_interest'];

    function errorRuta(mensaje) {
        var error = new Error(mensaje);
        error.mensajeUsuario = mensaje;
        return error;
    }

    function conPlazo(promesa) {
        var temporizador;
        var limite = new Promise(function (resolver, rechazar) {
            temporizador = setTimeout(function () { rechazar(errorRuta('Google Maps no respondió a tiempo.')); }, 20000);
        });
        return Promise.race([promesa, limite]).finally(function () { clearTimeout(temporizador); });
    }

    function texto(valor) {
        return String(valor || '').trim();
    }

    function direccion(ubicacion) {
        var calle = (texto(ubicacion.Calle) + ' ' + texto(ubicacion.AlturaCalle)).trim();
        return [calle, texto(ubicacion.NombreLocalidad), texto(ubicacion.NombreProvincia), 'Argentina'].filter(Boolean).join(', ');
    }

    function direccionCorta(valor) {
        return valor.split(',')
            .map(function (parte) { return parte.trim().replace(/^[A-Z]?\d{4}[A-Z]{0,3}\s+/, ''); })
            .filter(function (parte) { return parte && parte !== 'Argentina'; })
            .slice(0, 2)
            .join(', ');
    }

    function precision(punto) {
        var tipos = (punto && punto.types) || [];
        if (tipos.includes('country') || tipos.includes('administrative_area_level_1')) return 'imprecisa';
        return tipos.some(function (tipo) { return tiposExactos.includes(tipo); }) && !punto.partial_match ? 'exacta' : 'aproximada';
    }

    function revisar(respuesta, estado) {
        if (estado !== 'OK') return { motivo: motivos[estado] || 'No se pudo calcular la ruta con Google Maps.' };
        var lugares = ['el origen', 'el destino'];
        var precisiones = lugares.map(function (lugar, i) { return precision((respuesta.geocoded_waypoints || [])[i]); });
        var imprecisa = precisiones.indexOf('imprecisa');
        if (imprecisa >= 0) return { motivo: 'Google no pudo ubicar ' + lugares[imprecisa] + ' con la dirección cargada.' };
        var aproximadas = lugares.filter(function (lugar, i) { return precisiones[i] === 'aproximada'; });
        var tramo = respuesta.routes[0].legs[0];
        return {
            respuesta: respuesta,
            km: Number((tramo.distance.value / 1000).toFixed(1)),
            segundos: SGTLGoogleMaps.segundosDeRuta(respuesta.routes[0]),
            recorrido: direccionCorta(tramo.start_address) + ' → ' + direccionCorta(tramo.end_address),
            aviso: aproximadas.length
                ? 'Ubicación aproximada para ' + aproximadas.join(' y ') + ': revisá la calle y la altura en Gestionar orígenes y destinos.'
                : ''
        };
    }

    function crear(idMapa) {
        var carga = null;
        var mapa = null;
        var servicio = null;
        var dibujo = null;
        var revision = 0;

        function cargar() {
            if (!carga) {
                carga = conPlazo(SGTLGoogleMaps.cargar()).then(function (maps) {
                    return Promise.all([maps.importLibrary('maps'), maps.importLibrary('routes')]);
                }).then(function (librerias) {
                    mapa = new librerias[0].Map(document.getElementById(idMapa), {
                        center: vistaInicial.center,
                        zoom: vistaInicial.zoom,
                        mapTypeControl: false,
                        streetViewControl: false
                    });
                    servicio = new librerias[1].DirectionsService();
                    dibujo = new librerias[1].DirectionsRenderer({ map: mapa });
                }).catch(function (error) {
                    carga = null;
                    throw error;
                });
            }
            return carga;
        }

        function limpiar() {
            revision++;
            if (dibujo) dibujo.set('directions', null);
            if (mapa) mapa.setOptions(vistaInicial);
        }

        function calcular(origen, destino) {
            var numero = ++revision;
            var pedido = { origin: direccion(origen), destination: direccion(destino), travelMode: 'DRIVING', region: 'ar' };
            return cargar().catch(function () {
                throw errorRuta('No se pudo cargar Google Maps.');
            }).then(function () {
                return conPlazo(new Promise(function (resolver) {
                    servicio.route(pedido, function (respuesta, estado) { resolver(revisar(respuesta, estado)); });
                }));
            }).catch(function (error) {
                return { motivo: error.mensajeUsuario || 'No se pudo calcular la ruta con Google Maps.' };
            }).then(function (ruta) {
                if (numero !== revision) return null;
                if (ruta.respuesta) dibujo.setDirections(ruta.respuesta);
                return ruta;
            });
        }

        return { cargar: cargar, calcular: calcular, limpiar: limpiar };
    }

    window.SGTLMapaRuta = { crear: crear };
})();
