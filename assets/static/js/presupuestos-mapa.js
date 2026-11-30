(function () {
    'use strict';

    let carga;
    let intento = 0;
    let ClaseMapa;
    let mapa;
    let lineas = [];

    function errorMapa(mensaje) {
        const error = new Error(mensaje);
        error.mensajeUsuario = mensaje;
        return error;
    }

    function conPlazo(promesa) {
        let temporizador;

        const limite = new Promise((resolver, rechazar) => {
            temporizador = setTimeout(() => {
                rechazar(errorMapa(
                    'El mapa tardó demasiado en responder. Probá de nuevo.'
                ));
            }, 20000);
        });

        return Promise.race([promesa, limite])
            .finally(() => clearTimeout(temporizador));
    }

    function cargarGoogle() {
        if (window.google &&
            window.google.maps &&
            window.google.maps.importLibrary) {
            return Promise.resolve(window.google.maps);
        }

        const configuracion = document.querySelector(
            'meta[name="sgtl-maps-key"]'
        );

        const clave = configuracion &&
            configuracion.content.trim();

        if (!clave) {
            return Promise.reject(errorMapa(
                'El mapa no está disponible. Revisá su configuración.'
            ));
        }

        return conPlazo(new Promise((resolver, rechazar) => {
            const callback =
                '__presupuestosGoogleListo' + (++intento);

            const script = document.createElement('script');
            const url = new URL(
                'https://maps.googleapis.com/maps/api/js'
            );

            url.search = new URLSearchParams({
                key: clave,
                callback: callback,
                loading: 'async',
                v: 'weekly',
                language: 'es',
                region: 'AR'
            }).toString();

            window[callback] = () => {
                delete window[callback];
                resolver(window.google.maps);
            };

            script.async = true;
            script.src = url.toString();

            script.onerror = () => {
                delete window[callback];
                script.remove();

                rechazar(errorMapa(
                    'No se pudo cargar el mapa. Probá de nuevo.'
                ));
            };

            document.body.appendChild(script);
        }));
    }

    function cargar() {
        if (!carga) {
            carga = cargarGoogle()
                .then(api => Promise.all([
                    api.importLibrary('maps'),
                    api.importLibrary('routes')
                ]))
                .then(([mapas, rutas]) => {
                    ClaseMapa = mapas.Map;
                    return rutas.Route;
                })
                .catch(error => {
                    carga = null;
                    throw error;
                });
        }

        return carga;
    }

    function direccion(ubicacion) {
        const calle = String(
            ubicacion && ubicacion.Calle || ''
        ).trim();

        const altura = String(
            ubicacion && ubicacion.AlturaCalle || ''
        ).trim();

        const localidad = String(
            ubicacion && ubicacion.NombreLocalidad || ''
        ).trim();

        const provincia = String(
            ubicacion && ubicacion.NombreProvincia || ''
        ).trim();

        if (!calle || !localidad || !provincia) {
            throw errorMapa(
                'Completá calle, localidad y provincia en Orígenes y destinos.'
            );
        }

        return [
            [calle, altura].filter(Boolean).join(' '),
            localidad,
            provincia,
            'Argentina'
        ].join(', ');
    }

    function precisa(ubicacion) {
        const tipos = [
            'street_address',
            'premise',
            'subpremise',
            'route',
            'intersection',
            'establishment',
            'point_of_interest'
        ];

        return ubicacion &&
            !ubicacion.partialMatch &&
            (ubicacion.types || []).some(
                tipo => tipos.includes(tipo)
            );
    }

    async function calcular(origen, destino) {
        try {
            const desde = direccion(origen);
            const hasta = direccion(destino);
            const Ruta = await cargar();

            const respuesta = await conPlazo(
                Ruta.computeRoutes({
                    origin: desde,
                    destination: hasta,
                    travelMode: 'DRIVING',
                    routingPreference: 'TRAFFIC_UNAWARE',
                    language: 'es',
                    region: 'ar',
                    fields: [
                        'path',
                        'distanceMeters',
                        'durationMillis',
                        'viewport',
                        'warnings'
                    ]
                })
            );

            const ubicaciones =
                respuesta.geocodingResults || {};

            if (!precisa(ubicaciones.origin) ||
                !precisa(ubicaciones.destination)) {
                throw errorMapa(
                    'No se pudo ubicar el recorrido con precisión. Revisá las direcciones en Orígenes y destinos.'
                );
            }

            const ruta = respuesta.routes &&
                respuesta.routes[0];

            if (!ruta ||
                !Number.isFinite(ruta.distanceMeters) ||
                ruta.distanceMeters <= 0 ||
                !Number.isFinite(ruta.durationMillis) ||
                ruta.durationMillis <= 0 ||
                !ruta.path ||
                ruta.path.length < 2 ||
                !ruta.viewport) {
                throw errorMapa(
                    'No se encontró una ruta válida. Revisá el origen y el destino.'
                );
            }

            return {
                ruta: ruta,
                km: ruta.distanceMeters / 1000,
                minutos: Math.ceil(
                    ruta.durationMillis / 60000
                ),
                avisos: ruta.warnings || []
            };
        } catch (error) {
            if (error.mensajeUsuario) throw error;

            throw errorMapa(
                'No se pudo calcular la ruta con Google Maps. Probá de nuevo.'
            );
        }
    }

    function limpiar() {
        lineas.forEach(linea => linea.setMap(null));
        lineas = [];
    }

    function dibujar(ruta) {
        if (!mapa) {
            mapa = new ClaseMapa(
                document.getElementById('mapaPresupuesto'),
                {
                    center: ruta.viewport.getCenter(),
                    zoom: 8,
                    mapTypeControl: false,
                    streetViewControl: false,
                    fullscreenControl: false
                }
            );
        }

        limpiar();

        lineas = ruta.createPolylines();
        lineas.forEach(linea => linea.setMap(mapa));

        mapa.fitBounds(ruta.viewport, 24);
    }

    window.SGTLMapaPresupuestos = {
        calcular: calcular,
        dibujar: dibujar,
        limpiar: limpiar
    };
})();