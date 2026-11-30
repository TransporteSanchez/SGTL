(function () {
    'use strict';

    function fila(viaje) {
        return '<tr>' + SGTLBusquedaViajes.primerasCeldas(viaje) +
            SGTLBusquedaViajes.celdaKm(viaje) +
            '<td class="text-center text-nowrap">' + SGTL.estadoViaje(viaje.Estado) + '</td>' +
            '<td class="text-center">' + SGTL.accionesFila([SGTL.botonFila('ver', { id: viaje.Viaje_ID })]) + '</td></tr>';
    }

    SGTLBusquedaViajes.iniciar({ columnas: 7, fila: fila });

    window.loadHeader().catch(function (error) { console.warn('No se pudo cargar el encabezado.', error); });
    window.loadFooter();
    fetch(SGTL.api + '/GestionContenido/1').then(function (respuesta) {
        if (!respuesta.ok) throw new Error('HTTP ' + respuesta.status);
        return respuesta.json();
    }).then(function (contenido) {
        window.applyStyles(contenido.Logo, contenido.ColorFondo, contenido.ColorBotonesMenu, contenido.ContenidoPiePagina);
    }).catch(function (error) { console.warn('No se pudo cargar la apariencia de SGTL.', error); });
})();