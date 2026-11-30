(function () {
    'use strict';

    function numeroProforma(viaje) {
        return viaje.EnProforma_Numero || '#' + viaje.EnProforma_ID;
    }

    function textoProforma(viaje) {
        if (viaje.EnProforma_Estado === 'Borrador') return 'En el <strong>borrador de proforma #' + viaje.EnProforma_ID + '</strong>.';
        return 'En la proforma <strong>' + SGTL.escapar(numeroProforma(viaje)) + '</strong>' +
            (viaje.EnProforma_Estado ? ', ' + SGTL.escapar(viaje.EnProforma_Estado.toLowerCase()) : '') + '.';
    }

    function info(viaje, cambios) {
        var cambio = SGTLCambiosTarifa.de(cambios, 'Viaje_ID', viaje.Viaje_ID);
        var partes = cambio.length ? [SGTLCambiosTarifa.globo(cambio)] : [];
        var presupuesto = viaje.Presupuesto_ID || viaje.Cancelado_Presupuesto_ID;
        if (viaje.EnProforma_ID) partes.push('<div>' + textoProforma(viaje) + '</div>');
        if (viaje.Estado === 'Cancelado') partes.push('<div>' + SGTL.escapar(SGTLDetalleViaje.textoCancelado(viaje)) + '</div>');
        if (viaje.Estado === 'Sin_carga') {
            partes.push('<div>Sin carga: se cobra <strong>' + SGTL.monto(viaje.Importe) + '</strong>.</div>' +
                (viaje.Sin_Carga_Observacion ? '<div class="text-muted">' + SGTL.escapar(viaje.Sin_Carga_Observacion) + '</div>' : ''));
        }
        if (presupuesto) partes.push('<div>Generado desde el <strong>presupuesto #' + presupuesto + '</strong>.</div>');
        if (!partes.length) return '';
        return SGTL.botonInfo(cambio.length ? 'urgente' : 'info', partes.join('<div class="mt-1"></div>'), 'Ver más información del viaje #' + viaje.Viaje_ID);
    }

    function registrado(viaje) {
        return !viaje.Estado || viaje.Estado === 'Registrado';
    }

    function estaComo(viaje) {
        return 'está ' + SGTL.textoEstadoViaje(viaje.Estado).toLowerCase();
    }

    function motivoBloqueo(viaje) {
        if (viaje.Estado === 'Facturado' || viaje.Facturada) return 'está facturado';
        if (viaje.EnProforma_Estado === 'Generada' || viaje.EnProforma_Estado === 'Aceptada') return 'está en la proforma ' + numeroProforma(viaje);
        return '';
    }

    function motivoEliminar(viaje, bloqueo) {
        if (viaje.Estado === 'Cancelado') return 'está cancelado';
        if (bloqueo) return bloqueo;
        if (viaje.EnProforma_ID) return 'está en el borrador de proforma #' + viaje.EnProforma_ID;
        if (viaje.Presupuesto_ID) return 'viene del presupuesto #' + viaje.Presupuesto_ID;
        return registrado(viaje) ? '' : estaComo(viaje);
    }

    function motivoWhatsApp(viaje) {
        if (!registrado(viaje) && viaje.Estado !== 'En_viaje') return 'el viaje ' + estaComo(viaje);
        return viaje.ChoferID ? '' : 'el viaje no tiene chofer asignado';
    }

    function acciones(viaje) {
        var id = viaje.Viaje_ID;
        var bloqueo = motivoBloqueo(viaje);
        var noEditar = viaje.Estado === 'Cancelado' ? 'está cancelado' : bloqueo;
        var noWhatsApp = motivoWhatsApp(viaje);
        var noEliminar = motivoEliminar(viaje, bloqueo);
        return SGTL.accionesFila([
            SGTL.botonFila('ver', { id: id }),
            SGTL.botonFila('editar', { id: id, texto: registrado(viaje) ? 'Editar' : 'Completar el viaje', deshabilitado: !!noEditar,
                motivo: 'No se puede editar el viaje: ' + noEditar }),
            SGTL.botonFila('whatsapp', { id: id, deshabilitado: !!noWhatsApp, motivo: 'No se puede reenviar el WhatsApp: ' + noWhatsApp }),
            SGTL.botonFila('estado', { id: id, deshabilitado: !!bloqueo, motivo: 'No se puede cambiar el estado: el viaje ' + bloqueo }),
            SGTL.botonFila('eliminar', { id: id, deshabilitado: !!noEliminar, motivo: 'No se puede eliminar el viaje: ' + noEliminar })
        ]);
    }

    function fila(viaje, cambios) {
        return '<tr>' + SGTLBusquedaViajes.primerasCeldas(viaje) +
            '<td>' + (SGTL.escapar(viaje.Num_Remito) || '—') + '</td>' +
            SGTLBusquedaViajes.celdaKm(viaje) +
            '<td class="text-center text-nowrap">' + SGTL.conInfo(SGTL.estadoViaje(viaje.Estado), info(viaje, cambios)) + '</td>' +
            '<td class="text-center">' + acciones(viaje) + '</td></tr>';
    }

    SGTLBusquedaViajes.iniciar({ columnas: 8, fila: fila, cargarJunto: SGTLCambiosTarifa.cargar });

    window.loadHeader().catch(function (error) { console.warn('No se pudo cargar el encabezado.', error); });
    window.loadFooter();
    fetch(SGTL.api + '/GestionContenido/1').then(function (respuesta) {
        if (!respuesta.ok) throw new Error('HTTP ' + respuesta.status);
        return respuesta.json();
    }).then(function (contenido) {
        window.applyStyles(contenido.Logo, contenido.ColorFondo, contenido.ColorBotonesMenu, contenido.ContenidoPiePagina);
    }).catch(function (error) { console.warn('No se pudo cargar la apariencia de SGTL.', error); });
})();