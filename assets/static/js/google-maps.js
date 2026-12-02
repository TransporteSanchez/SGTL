(function () {
    'use strict';

    var carga = null;
    var alFallarClave = [];

    window.gm_authFailure = function () {
        alFallarClave.forEach(function (accion) { accion(); });
    };

    function pedirClave() {
        return fetch(SGTL.api + '/Mapas/Clave', { headers: SGTL.encabezados() }).then(function (respuesta) {
            if (!respuesta.ok) throw new Error('No se pudo obtener la clave de Google Maps.');
            return respuesta.json();
        }).then(function (datos) { return datos.Clave; });
    }

    function agregarScript(clave) {
        return new Promise(function (resolver, rechazar) {
            window.sgtlMapasListo = function () {
                delete window.sgtlMapasListo;
                resolver(window.google.maps);
            };
            var script = document.createElement('script');
            script.src = 'https://maps.googleapis.com/maps/api/js?key=' + encodeURIComponent(clave) +
                '&language=es&region=AR&loading=async&callback=sgtlMapasListo';
            script.async = true;
            script.onerror = function () { rechazar(new Error('No se pudo descargar Google Maps.')); };
            document.head.appendChild(script);
        });
    }

    function cargar() {
        if (window.google && window.google.maps && window.google.maps.importLibrary) return Promise.resolve(window.google.maps);
        if (!carga) {
            carga = pedirClave().then(agregarScript).catch(function (error) {
                carga = null;
                throw error;
            });
        }
        return carga;
    }

    function segundosDeRuta(ruta) {
        if (!ruta || !ruta.legs || !ruta.legs.length) return null;
        var segundos = ruta.legs.reduce(function (total, tramo) { return total + (tramo.duration ? tramo.duration.value : 0); }, 0);
        return segundos > 0 ? segundos : null;
    }

    function textoDuracion(segundos) {
        var minutos = Math.round(segundos / 60);
        var horas = Math.floor(minutos / 60);
        var resto = minutos % 60;
        if (!horas) return resto + ' min';
        return horas + ' h' + (resto ? ' ' + resto + ' min' : '');
    }

    function errorFin(inicio, fin, segundos) {
        if (!inicio || !fin || !segundos) return '';
        var desde = new Date(String(inicio).replace(' ', 'T'));
        var hasta = new Date(String(fin).replace(' ', 'T'));
        if (isNaN(desde) || isNaN(hasta)) return '';
        var llegada = new Date(desde.getTime() + Math.ceil(segundos / 60) * 60000);
        if (hasta >= llegada) return '';
        var hora = 'a las ' + llegada.toTimeString().slice(0, 5) + ' hs';
        var cuando = llegada.toDateString() === desde.toDateString() ? hora : 'el ' + SGTL.fecha(llegada) + ' ' + hora;
        return 'Fin no permitido: tiene que ser ' + cuando + ' o después (Google estima ' + textoDuracion(segundos) + ' de viaje).';
    }

    window.SGTLGoogleMaps = {
        cargar: cargar,
        alFallarAutenticacion: function (accion) { alFallarClave.push(accion); },
        segundosDeRuta: segundosDeRuta,
        textoDuracion: textoDuracion,
        errorFin: errorFin
    };
})();