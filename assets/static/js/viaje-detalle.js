(function () {
    'use strict';

    var SIN_ENTREGA = {
        Registrado: 'Todavía no se registró la entrega.',
        En_viaje: 'Todavía no se registró la entrega.',
        Cancelado: 'No se hizo: el viaje está cancelado.'
    };

    var apertura = 0;

    document.body.insertAdjacentHTML('beforeend',
        '<div class="modal fade" id="detalleViaje" tabindex="-1" aria-labelledby="detalleViajeTitulo" aria-hidden="true">' +
        '<div class="modal-dialog modal-dialog-centered modal-dialog-scrollable modal-lg modal-fullscreen-sm-down">' +
        '<div class="modal-content">' +
        '<div class="modal-header">' +
        '<h2 id="detalleViajeTitulo" class="modal-title h5 d-flex align-items-center flex-wrap gap-2"></h2>' +
        '<button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Cerrar"></button>' +
        '</div>' +
        '<div class="modal-body">' +
        '<div id="detalleViajePrecio"></div>' +
        '<div id="detalleViajeBloques" class="sgtl-detalle-grilla"></div>' +
        '<div id="detalleViajeRegistro" class="sgtl-detalle-pie mt-3"></div>' +
        '</div>' +
        '<div class="modal-footer"><button type="button" class="btn btn-light-secondary" data-bs-dismiss="modal">Cerrar</button></div>' +
        '</div></div></div>');

    function porId(id) {
        return document.getElementById(id);
    }

    function fechaHora(valor) {
        return SGTL.fecha(valor, { hora: true });
    }

    function etiqueta(texto) {
        return '<span class="badge rounded-pill bg-white text-dark border">' + SGTL.escapar(texto) + '</span>';
    }

    function aclaracion(texto) {
        return texto ? '<div class="suave">' + SGTL.escapar(texto) + '</div>' : '';
    }

    function dato(nombre, valor, ancho) {
        return '<div class="' + (ancho ? 'col-12' : 'col-6') + ' sgtl-dato"><span class="sgtl-dato-etiqueta">' + nombre + '</span>' +
            '<div class="sgtl-dato-valor">' + valor + '</div></div>';
    }

    function bloque(titulo, datos, ancho) {
        return '<section class="sgtl-bloque' + (ancho ? ' sgtl-detalle-ancho' : '') + '"><div class="sgtl-bloque-titulo">' + titulo + '</div>' +
            '<div class="row">' + datos.join('') + '</div></section>';
    }

    function conPlataforma(viaje) {
        return viaje.Tipo_Cliente === 'Con_plataforma';
    }

    function titulo(viaje) {
        var presupuesto = viaje.Presupuesto_ID || viaje.Cancelado_Presupuesto_ID;
        var partes = ['<span>Ver detalle del viaje #' + viaje.Viaje_ID + '</span>', SGTL.estadoViaje(viaje.Estado)];
        if (viaje.EnProforma_ID) partes.push(etiqueta('En ' + (viaje.EnProforma_Numero || 'borrador de proforma #' + viaje.EnProforma_ID)));
        if (presupuesto) partes.push(etiqueta('Del presupuesto #' + presupuesto));
        return partes.join('');
    }

    function cancelacion(viaje) {
        return [
            dato('Motivo', SGTL.escapar(viaje.Cancelado_Motivo), true),
            dato('Fecha', fechaHora(viaje.Cancelado_Fecha)),
            dato('Usuario', SGTL.escapar(viaje.Cancelado_Usuario))
        ];
    }

    function textoCancelado(viaje) {
        var motivo = String(viaje.Cancelado_Motivo || '').trim();
        var segunda = motivo.charAt(1);
        if (segunda !== segunda.toUpperCase()) motivo = motivo.charAt(0).toLowerCase() + motivo.slice(1);
        if (motivo && !/[.!?]$/.test(motivo)) motivo += '.';
        var usuario = String(viaje.Cancelado_Usuario || '').trim();
        return 'Cancelado' + (viaje.Cancelado_Fecha ? ' el ' + SGTL.fecha(viaje.Cancelado_Fecha) : '') + (usuario ? ' por ' + usuario : '') +
            (motivo ? ': ' + motivo : '.');
    }

    function recorrido(viaje) {
        var km = SGTL.km(String(viaje.Distancia_KM || '').replace(',', '.'));
        return [
            dato('Cliente', SGTL.escapar(viaje.Cliente) + (conPlataforma(viaje) ? ' ' + etiqueta('Rukas') : '')),
            dato('Distancia', km && km + ' km'),
            dato('Origen', SGTL.escapar(viaje.Origen) + aclaracion(viaje.Origen_Direccion)),
            dato('Destino', SGTL.escapar(viaje.Destino) + aclaracion(viaje.Destino_Direccion))
        ];
    }

    function galpon(texto, momento) {
        return momento ? texto + ': ' + fechaHora(momento) : '';
    }

    function salidaReal(viaje) {
        if (!viaje.Salida_Real) return '';
        var lugar = viaje.Salida_Latitud == null ? 'sin ubicación'
            : '<a href="https://www.google.com/maps/search/?api=1&query=' + Number(viaje.Salida_Latitud) + ',' + Number(viaje.Salida_Longitud) +
                '" target="_blank" rel="noopener">ver en el mapa</a>';
        return '<div class="suave">Salida real: ' + fechaHora(viaje.Salida_Real) + ' · ' + lugar + '</div>';
    }

    function asignacion(viaje) {
        return [
            dato('Inicio', fechaHora(viaje.Fecha_Inicio) + aclaracion(galpon('Salida del galpón', viaje.Salida_Galpon)) + salidaReal(viaje)),
            dato('Fin', fechaHora(viaje.Fecha_Fin) +
                aclaracion(viaje.Estado !== 'Sin_carga' && galpon('Vuelta al galpón', viaje.Vuelta_Galpon))),
            dato('Camión', SGTL.escapar(viaje.Camion)),
            dato('Chofer', SGTL.escapar(viaje.Chofer) || 'Sin asignar')
        ];
    }

    function textoAdicional(adicional) {
        var texto = adicional.Nombre;
        if (adicional.Porcentaje) texto += ' (' + adicional.Porcentaje + ' % del flete)';
        else if (adicional.Cantidad > 1) texto += ' × ' + adicional.Cantidad;
        return '<div>' + SGTL.escapar(texto) + aclaracion(adicional.Comentario) + '</div>';
    }

    function tarifa(viaje) {
        var adicionales = [];
        try {
            var leidos = JSON.parse(viaje.Adicionales || '[]');
            if (Array.isArray(leidos)) adicionales = leidos;
        } catch (error) {
            adicionales = [];
        }
        var importe = viaje.Importe == null
            ? 'Sin tarifa asignada.'
            : '<strong>' + SGTL.monto(viaje.Importe) + '</strong> sin IVA' + aclaracion(viaje.Detalle_Importe);
        return [
            dato('Importe', importe + '<div id="detalleViajeOrden"></div>', true),
            adicionales.length ? dato('Adicionales', adicionales.map(textoAdicional).join(''), true) : ''
        ];
    }

    function entrega(viaje) {
        if (viaje.Estado === 'Sin_carga' || (viaje.Estado === 'Facturado' && viaje.Falso_Flete)) {
            return [
                dato('Resultado', SGTL.estadoViaje('Sin_carga') + aclaracion('Llegó al origen y no había carga.')),
                dato('Fecha', SGTL.fecha(viaje.Fecha_Entrega)),
                dato('Observación', SGTL.escapar(viaje.Sin_Carga_Observacion), true)
            ];
        }
        var entregado = viaje.Resultado_Entrega || viaje.Fecha_Entrega;
        var sinEvidencia = conPlataforma(viaje) ? 'Sin adjuntar (la constancia está en Rukas)' : 'Sin adjuntar';
        var datos = entregado
            ? [dato('Resultado', viaje.Resultado_Entrega ? SGTL.estado(viaje.Resultado_Entrega) : ''), dato('Fecha', SGTL.fecha(viaje.Fecha_Entrega))]
            : [dato('Resultado', SIN_ENTREGA[viaje.Estado] || 'Sin datos de la entrega.', true)];
        if (entregado || viaje.Tiene_Evidencia) datos.push(dato('Evidencia', viaje.Tiene_Evidencia ? 'Adjunta' : sinEvidencia, true));
        return datos;
    }

    function numeros(viaje) {
        var remito = dato('Número de remito', SGTL.escapar(viaje.Num_Remito));
        if (!conPlataforma(viaje)) return [remito];
        return [
            remito,
            dato('N° transporte SAP', SGTL.escapar(viaje.Num_Transporte)),
            dato('N° entrega Rukas', SGTL.escapar(viaje.Num_de_Carga))
        ];
    }

    function recargar(viaje) {
        document.dispatchEvent(new CustomEvent('sgtl:viaje-cambiado'));
        SGTL.ajax({ url: SGTL.api + '/Viajes/Buscar', type: 'GET', data: { idViaje: viaje.Viaje_ID, page: 1, pageSize: 1 } })
            .then(function (datos) { abrir(datos.Results[0] || viaje); }, function () { abrir(viaje); });
    }

    function mostrarPrecio(viaje, numero) {
        SGTLCambiosTarifa.cargar({ viajeId: viaje.Viaje_ID }).then(function (filas) {
            if (numero !== apertura) return;
            SGTLCambiosTarifa.avisoPrecio('#detalleViajePrecio', filas, {
                estado: viaje.Estado,
                dePresupuesto: !!viaje.Presupuesto_ID,
                alResolver: function () { recargar(viaje); }
            });
        });
    }

    function mostrarOrden(viaje, numero) {
        if (viaje.Vuelta == null) return;
        SGTL.ajax({ url: SGTL.api + '/Viajes/' + viaje.Viaje_ID + '/Orden', type: 'GET' }).then(function (orden) {
            if (numero !== apertura) return;
            var otros = SGTLOrdenDelDia.bloque(orden.Grupo, { fecha: viaje.Fecha_Inicio, modo: 'detalle' });
            porId('detalleViajeOrden').innerHTML = aclaracion(orden.Linea) + (otros ? '<div class="mt-2">' + otros + '</div>' : '');
        }, function () { });
    }

    function abrir(viaje) {
        var numero = ++apertura;
        porId('detalleViajeTitulo').innerHTML = titulo(viaje);
        porId('detalleViajePrecio').innerHTML = '';
        porId('detalleViajeBloques').innerHTML = (viaje.Estado === 'Cancelado' ? bloque('Cancelación', cancelacion(viaje), true) : '') +
            bloque('Recorrido', recorrido(viaje), true) +
            bloque('Fechas, camión y chofer', asignacion(viaje)) +
            bloque('Tarifa', tarifa(viaje)) +
            bloque('Entrega', entrega(viaje)) +
            bloque('Números de referencia', numeros(viaje));
        porId('detalleViajeRegistro').textContent = SGTL.textoRegistro(
            viaje.Usu_Alta, fechaHora(viaje.Fecha_Alta), viaje.Usu_Modi, fechaHora(viaje.Fecha_Modi));
        SGTL.modal('#detalleViaje', 'show');
        if (viaje.Estado === 'Cancelado') return;
        mostrarPrecio(viaje, numero);
        mostrarOrden(viaje, numero);
    }

    window.SGTLDetalleViaje = { abrir: abrir, textoCancelado: textoCancelado };
})();