var cargaMapa = null;
var servicioRutas = null;
var dibujoRuta = null;
var revisionRuta = 0;
var motivosRuta = {
    NOT_FOUND: 'Google no encontró el origen o el destino.',
    ZERO_RESULTS: 'Google no encontró el origen o el destino.',
    OVER_QUERY_LIMIT: 'Se alcanzó el límite diario de consultas a Google Maps.',
    OVER_DAILY_LIMIT: 'Se alcanzó el límite diario de consultas a Google Maps.',
    REQUEST_DENIED: 'Google Maps rechazó la consulta.'
};
var tiposExactos = ['street_address', 'premise', 'subpremise', 'route', 'intersection', 'establishment', 'point_of_interest'];

function cargarMapaViaje() {
    if (!cargaMapa) {
        cargaMapa = SGTLGoogleMaps.cargar().then(function (maps) {
            return Promise.all([maps.importLibrary('maps'), maps.importLibrary('routes')]);
        }).then(function (librerias) {
            var mapa = new librerias[0].Map(campoViaje('mapaViaje'), {
                center: { lat: -34.6, lng: -58.4 },
                zoom: 5,
                mapTypeControl: false,
                streetViewControl: false
            });
            servicioRutas = new librerias[1].DirectionsService();
            dibujoRuta = new librerias[1].DirectionsRenderer({ map: mapa });
        }).catch(function (error) {
            cargaMapa = null;
            throw error;
        });
    }
    return cargaMapa;
}

function mensajeMapa(texto, esError) {
    campoViaje('mapaViajeMsg').textContent = texto;
    campoViaje('mapaViajeMsg').classList.toggle('text-danger', !!esError);
}

function avisoRuta(texto) {
    campoViaje('rutaAviso').textContent = texto;
    campoViaje('rutaAviso').classList.toggle('d-none', !texto);
}

function usarDistanciaManual(manual, motivo) {
    manual = manual && !rutaFija();
    distanciaManual = manual;
    errorGoogleRuta = manual ? motivo : '';
    campoViaje('grupoMotivoKmManual').classList.toggle('d-none', !manual);
    campoViaje('kmManual').disabled = !manual;
    campoViaje('motivoKmManual').disabled = !manual;
    if (manual) {
        campoViaje('kmManualMotivoGoogle').textContent = motivo + ' Cargá la distancia a mano.';
        campoViaje('kmManual').value = campoViaje('distanciaKm').value.replace('.', ',');
    } else {
        campoViaje('motivoKmManual').value = '';
        SGTL.limpiarError('#kmManual');
        SGTL.limpiarError('#motivoKmManual');
    }
}

function alCambiarKmManual() {
    var km = kmNumero(campoViaje('kmManual').value);
    campoViaje('distanciaKm').value = km > 0 ? String(km) : '';
    mostrarKm(campoViaje('distanciaKm').value);
    resolverTarifaSegunKm();
}

function limpiarRutaViaje() {
    revisionRuta++;
    segundosRuta = null;
    conservarKmGuardado = false;
    if (dibujoRuta) dibujoRuta.set('directions', null);
    usarDistanciaManual(false);
    mostrarKm('');
    avisoRuta('');
    mensajeMapa('Elegí origen y destino para ver la ruta y la distancia.');
}

function direccionUbicacion(ubicacion) {
    var calle = (limpio(ubicacion.Calle) + ' ' + limpio(ubicacion.AlturaCalle)).trim();
    return [calle, limpio(ubicacion.NombreLocalidad), limpio(ubicacion.NombreProvincia), 'Argentina'].filter(Boolean).join(', ');
}

function direccionCorta(direccion) {
    return direccion.split(',')
        .map(function (parte) { return parte.trim().replace(/^[A-Z]?\d{4}[A-Z]{0,3}\s+/, ''); })
        .filter(function (parte) { return parte && parte !== 'Argentina'; })
        .slice(0, 2)
        .join(', ');
}

function precisionUbicacion(punto) {
    var tipos = (punto && punto.types) || [];
    if (tipos.includes('country') || tipos.includes('administrative_area_level_1')) return 'imprecisa';
    return tipos.some(function (tipo) { return tiposExactos.includes(tipo); }) && !punto.partial_match ? 'exacta' : 'aproximada';
}

function calcularRutaViaje() {
    var origen = origenesData[campoViaje('origenSelect').value];
    var destino = destinosData[campoViaje('destinoSelect').value];
    if (!origen || !destino) return mensajeMapa('Elegí origen y destino para ver la ruta y la distancia.');
    var numero = ++revisionRuta;
    var pedido = { origin: direccionUbicacion(origen), destination: direccionUbicacion(destino), travelMode: 'DRIVING', region: 'ar' };
    mensajeMapa('Calculando la ruta…');
    cargarMapaViaje().then(function () {
        servicioRutas.route(pedido, function (respuesta, estado) {
            if (numero === revisionRuta) revisarRuta(respuesta, estado);
        });
    }).catch(function () {
        if (numero === revisionRuta) rutaViajeNoDisponible('No se pudo cargar Google Maps.');
    });
}

function recalcularRutaViaje() {
    conservarKmGuardado = false;
    calcularRutaViaje();
}

function revisarRuta(respuesta, estado) {
    if (estado !== 'OK') return rutaViajeNoDisponible(motivosRuta[estado] || 'No se pudo calcular la ruta con Google Maps.');
    var lugares = ['el origen', 'el destino'];
    var precisiones = lugares.map(function (lugar, i) { return precisionUbicacion((respuesta.geocoded_waypoints || [])[i]); });
    var imprecisa = precisiones.indexOf('imprecisa');
    if (imprecisa >= 0) return rutaViajeNoDisponible('Google no pudo ubicar ' + lugares[imprecisa] + ' con la dirección cargada.');
    var aproximadas = lugares.filter(function (lugar, i) { return precisiones[i] === 'aproximada'; });
    dibujoRuta.setDirections(respuesta);
    mostrarRuta(respuesta.routes[0], aproximadas.length
        ? 'Ubicación aproximada para ' + aproximadas.join(' y ') + ': revisá la calle y la altura en Gestionar orígenes y destinos.' : '');
}

function mostrarRuta(ruta, aviso) {
    var tramo = ruta.legs[0];
    var km = (tramo.distance.value / 1000).toFixed(1);
    var guardados = campoViaje('distanciaKm').value;
    var conservar = (conservarKmGuardado || rutaFija()) && guardados;
    segundosRuta = SGTLGoogleMaps.segundosDeRuta(ruta);
    conservarKmGuardado = false;
    usarDistanciaManual(false);
    avisoRuta(aviso);
    if (campoViaje('fechaFin').value) formularioViaje.validar('fechaFin');
    if (conservar) {
        mostrarKm(guardados);
        return mensajeMapa((presupuestoDelViaje ? 'Distancia del presupuesto' : 'Distancia guardada') +
            (Math.abs(kmNumero(guardados) - Number(km)) >= 0.1 ? ' (Google hoy marca ' + SGTL.km(Number(km)) + ' km).' : '.'));
    }
    campoViaje('distanciaKm').value = km;
    mostrarKm(km);
    mensajeMapa(direccionCorta(tramo.start_address) + ' → ' + direccionCorta(tramo.end_address));
    resolverTarifaSegunKm();
}

function rutaViajeNoDisponible(motivo) {
    var borrarKm = !conservarKmGuardado && !rutaFija();
    if (dibujoRuta) dibujoRuta.set('directions', null);
    if (borrarKm) campoViaje('distanciaKm').value = '';
    segundosRuta = null;
    conservarKmGuardado = false;
    mostrarKm(campoViaje('distanciaKm').value);
    avisoRuta('');
    usarDistanciaManual(true, motivo);
    mensajeMapa(rutaFija() ? motivo : '', true);
    if (campoViaje('fechaFin').value) formularioViaje.validar('fechaFin');
    if (borrarKm) resolverTarifaSegunKm();
}

function alAbrirMapaViaje() {
    if (campoViaje('origenSelect').value && campoViaje('destinoSelect').value) return calcularRutaViaje();
    cargarMapaViaje().catch(function () {
        mensajeMapa('');
        usarDistanciaManual(true, 'No se pudo cargar Google Maps.');
    });
}