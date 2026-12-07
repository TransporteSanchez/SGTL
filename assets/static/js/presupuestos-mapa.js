(function () {
    'use strict';

    let carga;
    let servicio;
    let dibujo;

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

    function cargar() {
        if (!carga) {
            carga = conPlazo(SGTLGoogleMaps.cargar())
                .then(api => Promise.all([
                    api.importLibrary('maps'),
                    api.importLibrary('routes')
                ]))
                .then(([mapas, rutas]) => {
                    const mapa = new mapas.Map(
                        document.getElementById('mapaPresupuesto'),
                        {
                            center: { lat: -34.6, lng: -58.4 },
                            zoom: 5,
                            mapTypeControl: false,
                            streetViewControl: false,
                            fullscreenControl: false
                        }
                    );
                    servicio = new rutas.DirectionsService();
                    dibujo = new rutas.DirectionsRenderer({ map: mapa });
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

    function precisa(punto) {
        const tipos = [
            'street_address',
            'premise',
            'subpremise',
            'route',
            'intersection',
            'establishment',
            'point_of_interest'
        ];

        return punto &&
            !punto.partial_match &&
            (punto.types || []).some(
                tipo => tipos.includes(tipo)
            );
    }

    async function calcular(origen, destino) {
        try {
            const desde = direccion(origen);
            const hasta = direccion(destino);
            await cargar();

            const respuesta = await conPlazo(
                servicio.route({
                    origin: desde,
                    destination: hasta,
                    travelMode: 'DRIVING',
                    region: 'ar'
                })
            );

            const puntos = respuesta.geocoded_waypoints || [];

            if (!precisa(puntos[0]) || !precisa(puntos[1])) {
                throw errorMapa(
                    'No se pudo ubicar el recorrido con precisión. Revisá las direcciones en Orígenes y destinos.'
                );
            }

            const ruta = respuesta.routes && respuesta.routes[0];
            const tramo = ruta && ruta.legs && ruta.legs[0];
            const segundos = SGTLGoogleMaps.segundosDeRuta(ruta);

            if (!tramo || !tramo.distance ||
                tramo.distance.value <= 0 || !segundos) {
                throw errorMapa(
                    'No se encontró una ruta válida. Revisá el origen y el destino.'
                );
            }

            return {
                ruta: respuesta,
                km: tramo.distance.value / 1000,
                minutos: Math.ceil(segundos / 60),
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
        if (dibujo) dibujo.set('directions', null);
    }

    function dibujar(respuesta) {
        dibujo.setDirections(respuesta);
    }

    window.SGTLMapaPresupuestos = {
        calcular: calcular,
        dibujar: dibujar,
        limpiar: limpiar
    };
})();
