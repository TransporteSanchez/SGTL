(function () {
    'use strict';

    var NOTA_POR_ESTADO = {
        En_viaje: ' · en viaje',
        Entregado: ' · ya se entregó',
        Listo_para_facturar: ' · listo para facturar',
        Facturado: ' · facturado'
    };

    function dia(fecha) {
        var texto = String(fecha || '').substring(0, 10);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(texto)) return '';
        var d = new Date(texto + 'T00:00');
        return 'el ' + d.toLocaleDateString('es-AR', { weekday: 'long' }) + ' ' + SGTL.fecha(d);
    }

    function quien(item, opciones) {
        if (item.Este) return (opciones.esteTexto || 'Este viaje') + (opciones.modo === 'detalle' && item.Id ? ' (#' + item.Id + ')' : '');
        return (item.Clase === 'Presupuesto' ? 'Presupuesto #' : 'Viaje #') + item.Id;
    }

    function etiqueta(item, opciones) {
        if (item.Via === 'solo') return SGTL.estado('Se actualiza', 'Se actualiza', 'azul');
        if (item.Via) return SGTL.estado('Para revisar', 'Para revisar', 'amarillo');
        if (item.Clase === 'Presupuesto') return SGTL.estado('Aceptado', 'Aceptado', 'amarillo');
        return opciones.modo === 'detalle' && item.Estado ? SGTL.estadoViaje(item.Estado) : '';
    }

    function nota(item, opciones) {
        if (item.Este || opciones.modo === 'detalle' || item.Clase === 'Presupuesto') return '';
        if (item.DePresupuesto) return ' · de un presupuesto aceptado';
        return NOTA_POR_ESTADO[item.Estado] || '';
    }

    function monto(valor) {
        return SGTL.escapar(SGTL.monto(valor) || '—');
    }

    function precio(item) {
        if (!item.Via || item.ImporteNuevo == null) return monto(item.Importe);
        return item.Via === 'solo'
            ? monto(item.ImporteNuevo) + '<small>antes ' + monto(item.Importe) + '</small>'
            : monto(item.Importe) + '<small>le corresponde ' + monto(item.ImporteNuevo) + '</small>';
    }

    function fila(item, opciones) {
        var primero = item.Orden === 1;
        return '<div class="sgtl-dia-fila' + (item.Este ? ' este' : '') + '">' +
            '<span class="sgtl-dia-orden" aria-label="' + (primero ? 'Primer' : 'Segundo') + ' viaje del día">' + (primero ? '1º' : '2º') + '</span>' +
            '<div class="sgtl-dia-quien">' + SGTL.escapar(quien(item, opciones)) + etiqueta(item, opciones) +
            '<small>' + SGTL.escapar(item.Hora) + nota(item, opciones) + '</small></div>' +
            '<div class="sgtl-dia-precio">' + precio(item) + '</div></div>';
    }

    function bloque(grupo, opciones) {
        opciones = opciones || {};
        if (!grupo || grupo.length < 2) return '';
        return '<div class="sgtl-dia-titulo">Viajes de este cliente y recorrido ' + SGTL.escapar(dia(opciones.fecha)) + '</div>' +
            '<div class="sgtl-dia mb-2">' + grupo.map(function (item) { return fila(item, opciones); }).join('') + '</div>';
    }

    function avisos(lista) {
        return (lista || []).map(function (aviso) {
            return '<div class="alert ' + (aviso.Tipo === 'warning' ? 'alert-warning' : 'alert-info') +
                ' py-2 mb-2 sgtl-dia-aviso" role="status">' + SGTL.escapar(aviso.Texto) + '</div>';
        }).join('');
    }

    function dibujar(selector, orden, opciones) {
        var contenedor = document.querySelector(selector);
        if (!contenedor) return;
        var html = orden ? bloque(orden.Grupo, opciones) + avisos(orden.Avisos) : '';
        contenedor.innerHTML = html;
        contenedor.classList.toggle('d-none', !html);
    }

    function textoGuardado(base, orden) {
        if (!orden) return base;
        var partes = [base];
        (orden.Actualizados || []).forEach(function (viaje) {
            partes.push('El precio del viaje #' + viaje.Id + ' se actualizó a ' + SGTL.monto(viaje.Importe) + '.');
        });
        (orden.ParaRevisar || []).forEach(function (pendiente) {
            partes.push('Es necesario que revises el precio del ' + (pendiente.Clase === 'Presupuesto' ? 'presupuesto #' : 'viaje #') + pendiente.Id + '.');
        });
        return partes.join(' ');
    }

    window.SGTLOrdenDelDia = { bloque: bloque, avisos: avisos, dibujar: dibujar, textoGuardado: textoGuardado };
})();