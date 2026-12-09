var mapaViaje = SGTLMapaRuta.crear('mapaViaje');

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

function mostrarRecorridoCompleto(completo) {
    campoViaje('rutaCompleta').classList.toggle('d-none', !completo);
    campoViaje('rutaCompletaKm').textContent = completo
        ? 'Con ida y vuelta al galpón: ' + SGTL.km(completo.km) + ' km' +
            (completo.segundos ? ' · ' + SGTLGoogleMaps.textoDuracion(completo.segundos) : '') + '.'
        : '';
}

function limpiarRutaViaje() {
    mapaViaje.limpiar();
    segundosRuta = null;
    conservarKmGuardado = false;
    campoViaje('btnRecalcularRuta').disabled = true;
    usarDistanciaManual(false);
    mostrarKm('');
    avisoRuta('');
    mostrarRecorridoCompleto(null);
    mensajeMapa('Elegí origen y destino para ver la ruta y la distancia.');
}

function calcularRutaViaje() {
    var origen = origenesData[campoViaje('origenSelect').value];
    var destino = destinosData[campoViaje('destinoSelect').value];
    campoViaje('btnRecalcularRuta').disabled = !origen || !destino;
    if (!origen || !destino) return mensajeMapa('Elegí origen y destino para ver la ruta y la distancia.');
    mensajeMapa('Calculando la ruta…');
    mapaViaje.calcular(origen, destino).then(function (ruta) {
        if (!ruta) return;
        if (ruta.motivo) rutaViajeNoDisponible(ruta.motivo);
        else mostrarRuta(ruta);
    });
}

function recalcularRutaViaje() {
    conservarKmGuardado = false;
    calcularRutaViaje();
}

function mostrarRuta(ruta) {
    var km = ruta.km.toFixed(1);
    var guardados = campoViaje('distanciaKm').value;
    var conservar = (conservarKmGuardado || rutaFija()) && guardados;
    segundosRuta = ruta.segundos;
    conservarKmGuardado = false;
    usarDistanciaManual(false);
    avisoRuta(ruta.aviso);
    mostrarRecorridoCompleto(ruta.completo);
    if (campoViaje('fechaFin').value) formularioViaje.validar('fechaFin');
    if (conservar) {
        mostrarKm(guardados);
        return mensajeMapa((presupuestoDelViaje ? 'Distancia del presupuesto' : 'Distancia guardada') +
            (Math.abs(kmNumero(guardados) - ruta.km) >= 0.1 ? ' (Google hoy marca ' + SGTL.km(ruta.km) + ' km).' : '.'));
    }
    campoViaje('distanciaKm').value = km;
    mostrarKm(km);
    mensajeMapa(ruta.recorrido);
    resolverTarifaSegunKm();
}

function rutaViajeNoDisponible(motivo) {
    var borrarKm = !conservarKmGuardado && !rutaFija() && !distanciaManual;
    mapaViaje.limpiar();
    if (borrarKm) campoViaje('distanciaKm').value = '';
    segundosRuta = null;
    conservarKmGuardado = false;
    mostrarKm(campoViaje('distanciaKm').value);
    avisoRuta('');
    mostrarRecorridoCompleto(null);
    usarDistanciaManual(true, motivo);
    mensajeMapa(rutaFija() ? motivo : '', true);
    if (campoViaje('fechaFin').value) formularioViaje.validar('fechaFin');
    if (borrarKm) resolverTarifaSegunKm();
}

function alAbrirMapaViaje() {
    if (campoViaje('origenSelect').value && campoViaje('destinoSelect').value) return calcularRutaViaje();
    mapaViaje.cargar().catch(function () {
        mensajeMapa('');
        usarDistanciaManual(true, 'No se pudo cargar Google Maps.');
    });
}
