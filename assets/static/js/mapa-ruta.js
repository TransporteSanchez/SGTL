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
    var galpon = null;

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

    function km(metros) {
        return Number((metros / 1000).toFixed(1));
    }

    function minutos(tramo) {
        return Math.ceil((tramo.duration ? tramo.duration.value : 0) / 60);
    }

    function revisar(respuesta, estado, conGalpon, galponSinUbicar) {
        if (estado !== 'OK') return { motivo: motivos[estado] || 'No se pudo calcular la ruta con Google Maps.' };
        var puntos = respuesta.geocoded_waypoints || [];
        var primero = conGalpon ? 1 : 0;
        var lugares = ['el origen', 'el destino'];
        var precisiones = lugares.map(function (lugar, i) { return precision(puntos[primero + i]); });
        var imprecisa = precisiones.indexOf('imprecisa');
        if (imprecisa >= 0) return { motivo: 'Google no pudo ubicar ' + lugares[imprecisa] + ' con la dirección cargada.' };
        var aproximadas = lugares.filter(function (lugar, i) { return precisiones[i] === 'aproximada'; });
        var tramos = respuesta.routes[0].legs;
        var tramo = tramos[primero];
        var galponUbicado = conGalpon && precision(puntos[0]) !== 'imprecisa';
        var avisos = [];
        if (aproximadas.length) avisos.push('Ubicación aproximada para ' + aproximadas.join(' y ') + ': revisá la calle y la altura en Gestionar orígenes y destinos.');
        if (galponSinUbicar || (conGalpon && !galponUbicado)) avisos.push('Google no pudo ubicar el galpón: revisalo en Gestionar empresa.');
        return {
            respuesta: respuesta,
            km: km(tramo.distance.value),
            segundos: tramo.duration ? tramo.duration.value : null,
            recorrido: direccionCorta(tramo.start_address) + ' → ' + direccionCorta(tramo.end_address),
            completo: galponUbicado ? {
                km: km(tramos.reduce(function (total, parte) { return total + parte.distance.value; }, 0)),
                segundos: SGTLGoogleMaps.segundosDeRuta(respuesta.routes[0])
            } : null,
            aviso: avisos.join(' ')
        };
    }

    function leerGalpon() {
        if (!galpon) {
            galpon = fetch(SGTL.api + '/empresa/galpon', { headers: SGTL.encabezados(), cache: 'no-store' })
                .then(function (respuesta) { return respuesta.ok ? respuesta.json() : null; })
                .catch(function () { return null; });
        }
        return galpon;
    }

    function guardarTramos(origen, destino, respuesta) {
        var tramos = respuesta.routes[0].legs;
        fetch(SGTL.api + '/empresa/galpon/tramos', {
            method: 'PUT',
            headers: SGTL.encabezados({ 'Content-Type': 'application/json' }),
            body: JSON.stringify({
                OrigenID: origen.Origen_ID, KmIda: km(tramos[0].distance.value), MinutosIda: minutos(tramos[0]),
                DestinoID: destino.Destino_ID, KmVuelta: km(tramos[2].distance.value), MinutosVuelta: minutos(tramos[2])
            })
        }).catch(function () { });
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

        function pedirRuta(pedido) {
            return conPlazo(new Promise(function (resolver) {
                servicio.route(pedido, function (respuesta, estado) { resolver({ respuesta: respuesta, estado: estado }); });
            }));
        }

        function calcular(origen, destino) {
            var numero = ++revision;
            var directo = { origin: direccion(origen), destination: direccion(destino), travelMode: 'DRIVING', region: 'ar' };
            return cargar().catch(function () {
                throw errorRuta('No se pudo cargar Google Maps.');
            }).then(leerGalpon).then(function (datosGalpon) {
                if (!datosGalpon) return pedirRuta(directo).then(function (r) { return revisar(r.respuesta, r.estado, false); });
                var dirGalpon = direccion(datosGalpon);
                var completo = Object.assign({}, directo, {
                    origin: dirGalpon,
                    destination: dirGalpon,
                    waypoints: [{ location: directo.origin, stopover: true }, { location: directo.destination, stopover: true }]
                });
                return pedirRuta(completo).then(function (r) {
                    if (r.estado !== 'NOT_FOUND' && r.estado !== 'ZERO_RESULTS') return revisar(r.respuesta, r.estado, true);
                    return pedirRuta(directo).then(function (sin) { return revisar(sin.respuesta, sin.estado, false, true); });
                });
            }).catch(function (error) {
                return { motivo: error.mensajeUsuario || 'No se pudo calcular la ruta con Google Maps.' };
            }).then(function (ruta) {
                if (ruta.completo) guardarTramos(origen, destino, ruta.respuesta);
                if (numero !== revision) return null;
                if (ruta.respuesta) dibujo.setDirections(ruta.respuesta);
                return ruta;
            });
        }

        return { cargar: cargar, calcular: calcular, limpiar: limpiar };
    }

    window.SGTLMapaRuta = { crear: crear };
})();
