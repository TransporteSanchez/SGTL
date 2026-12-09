(function () {
    'use strict';

    var ESTADO_VIAJE = { En_viaje: 'en viaje', Entregado: 'entregado', Listo_para_facturar: 'listo para facturar', Facturado: 'facturado' };

    function cargar(filtro) {
        var consulta = new URLSearchParams(filtro || {}).toString();
        return fetch(SGTL.api + '/Tarifario/Revisar' + (consulta ? '?' + consulta : ''), { headers: SGTL.encabezados() })
            .then(function (respuesta) { return respuesta.ok ? respuesta.json() : []; })
            .then(function (filas) { return Array.isArray(filas) ? filas : []; }, function () { return []; });
    }

    function de(lista, campo, id) {
        return (lista || []).filter(function (fila) { return fila[campo] === Number(id); });
    }

    function esOrden(fila) { return fila.Tipo_Cambio === 'Orden del día'; }
    function monto(valor) { return SGTL.monto(valor || 0); }
    function posicion(vuelta) { return vuelta === 1 ? 'primer' : 'segundo'; }
    function lugar(fila) { return fila.Unico ? 'único' : posicion(fila.Vuelta_Nueva); }
    function diferencia(fila) { return (fila.Importe_Nuevo || 0) - (fila.Importe_Anterior || 0); }
    function nota(fila) { return 'una nota de ' + (diferencia(fila) < 0 ? 'crédito' : 'débito'); }
    function facturado(fila) { return 'facturado' + (fila.Documento ? ' en ' + fila.Documento : ''); }

    function porQueNoSolo(fila, opciones) {
        if (fila.Tipo === 'Proforma') return 'Como está en ' + (opciones.enLaProforma ? 'esta proforma' : 'la proforma ' + (fila.Documento || '')) +
            ' no se cambia solo, es necesario que la anules, la generes de nuevo y se la envíes otra vez al cliente.';
        if (fila.Tipo === 'Comprobante') return 'Como está ' + facturado(fila) + ' no se cambia solo, es necesario emitir ' + nota(fila) +
            ' por ' + monto(Math.abs(diferencia(fila))) + ' (más IVA).';
        if (opciones.dePresupuesto) return 'Como es de un presupuesto aceptado no se cambia solo, es necesario que lo revises.';
        var estado = ESTADO_VIAJE[opciones.estado];
        return 'Como ' + (estado ? 'está ' + estado : 'ya salió') + ' no se cambia solo, es necesario que lo revises.';
    }

    function cambio(fila) { return monto(fila.Importe_Anterior) + ' → ' + monto(fila.Importe_Nuevo); }

    function dePresupuesto(fila) {
        if (fila.Vuelta_Nueva) {
            return {
                titulo: 'Precio para revisar',
                que: 'Ahora es el ' + lugar(fila) + ' viaje del día de este cliente y recorrido: le corresponde ' + monto(fila.Importe_Nuevo) +
                    ' en lugar de los ' + monto(fila.Importe_Anterior) + ' que aceptó el cliente.',
                falta: 'Como está aceptado no se cambia solo, es necesario que lo vuelvas a Pendiente desde Cambiar estado y se lo reenvíes al cliente.'
            };
        }
        return {
            titulo: esOrden(fila) ? 'Cambió el precio' : 'Cambió la tarifa',
            que: 'Pasa de ' + monto(fila.Importe_Anterior) + ' a ' + monto(fila.Importe_Nuevo) + '.',
            falta: 'Es necesario que se lo reenvíes al cliente con Enviar por e-mail.'
        };
    }

    function titulo(fila, opciones) {
        if (fila.Tipo === 'Presupuesto') return dePresupuesto(fila).titulo;
        var viaje = opciones.enLaProforma ? fila.Viaje_ID : null;
        if (esOrden(fila)) return 'Precio para revisar' + (viaje ? ': viaje #' + viaje : '');
        return 'Cambió la tarifa' + (viaje ? ' del viaje #' + viaje : '') + ': ' + cambio(fila);
    }

    function texto(fila, opciones) {
        if (fila.Tipo === 'Presupuesto') {
            var partes = dePresupuesto(fila);
            return partes.que + ' ' + partes.falta;
        }
        if (!esOrden(fila)) return porQueNoSolo(fila, opciones);
        return 'Ahora es el ' + lugar(fila) + ' viaje del día de este cliente y recorrido: le corresponde ' + monto(fila.Importe_Nuevo) +
            ' en lugar de ' + monto(fila.Importe_Anterior) + '. ' + porQueNoSolo(fila, opciones);
    }

    function motivoCorto(fila) {
        var motivo = (fila.Motivo || '').trim().replace(/\s*\(\d{2}\/\d{2}\/\d{4}\)\.?$/, '').replace(/\.$/, '');
        return motivo ? ': ' + motivo.charAt(0).toLowerCase() + motivo.slice(1) : '';
    }

    function renglones(partes) {
        return '<div class="fw-bold mb-1">' + SGTL.escapar(partes.titulo) + '</div>' +
            '<div>' + SGTL.escapar(partes.que) + '</div><div class="suave mt-2">' + SGTL.escapar(partes.falta) + '</div>';
    }

    function globo(filas) {
        return (filas || []).map(function (fila) {
            if (fila.Tipo === 'Presupuesto') return renglones(dePresupuesto(fila));
            var que = esOrden(fila)
                ? 'Le corresponde el precio de ' + posicion(fila.Vuelta_Nueva) + ' viaje del día (' + monto(fila.Importe_Nuevo) + ')' + motivoCorto(fila) + '.'
                : 'Pasa de ' + monto(fila.Importe_Anterior) + ' a ' + monto(fila.Importe_Nuevo) + '.';
            var falta = fila.Tipo === 'Proforma'
                ? 'Como está en la proforma ' + (fila.Documento || '') + ' no se cambia solo, es necesario que la anules y la generes de nuevo.'
                : fila.Tipo === 'Comprobante'
                    ? 'Como está ' + facturado(fila) + ' no se cambia solo, es necesario emitir ' + nota(fila) + ' en Cuenta corriente.'
                    : 'Es necesario que lo revises en Ver detalle del viaje.';
            return renglones({ titulo: esOrden(fila) ? 'Precio para revisar' : 'Cambió la tarifa', que: que, falta: falta });
        }).join('<div class="mt-2"></div>');
    }

    function botones(fila, opciones) {
        var datos = function (accion) { return ' data-sgtl-precio="' + accion + '" data-revisar="' + fila.Revisar_ID + '"'; };
        var mantener = { texto: 'Mantener el precio', clase: 'btn-light-secondary', datos: datos('mantener') };
        if (fila.Tipo === 'Viaje') return esOrden(fila) ? [{ texto: 'Actualizar el precio', datos: datos('actualizar') }, mantener] : [mantener];
        if (fila.Tipo === 'Proforma' && opciones.enLaProforma) {
            return opciones.alAnular ? [{ texto: 'Anular proforma', clase: 'btn-outline-danger', datos: datos('anular') }] : [];
        }
        if (fila.Tipo === 'Proforma' && fila.Proforma_ID) return [{ texto: 'Ver la proforma', href: 'gestion-proformas.html?proforma=' + fila.Proforma_ID }];
        if (fila.Tipo === 'Comprobante') return [{ texto: 'Marcar como resuelto', clase: 'btn-light-secondary', datos: datos('resolver') }];
        return [];
    }

    function boton(datos) {
        var clase = 'btn btn-sm ' + (datos.clase || 'btn-outline-primary');
        if (datos.href) return '<a class="' + clase + '" href="' + SGTL.escapar(datos.href) + '">' + SGTL.escapar(datos.texto) + '</a>';
        return '<button type="button" class="' + clase + '"' + (datos.datos || '') + '>' + SGTL.escapar(datos.texto) + '</button>';
    }

    function caja(titulo, cuerpo, lista) {
        return '<div class="alert alert-warning" role="status"><div class="fw-bold">' + SGTL.escapar(titulo) + '</div>' + cuerpo +
            (lista.length ? '<div class="mt-2 d-flex flex-wrap gap-2">' + lista.map(boton).join('') + '</div>' : '') + '</div>';
    }

    function aviso(fila, opciones) {
        return caja(titulo(fila, opciones), '<div class="mt-1">' + SGTL.escapar(texto(fila, opciones)) + '</div>', botones(fila, opciones));
    }

    function avisoDeVarios(filas, opciones) {
        var viajes = filas.map(function (fila) {
            return '<li>' + SGTL.escapar('Viaje #' + fila.Viaje_ID + ': ' + cambio(fila) + (esOrden(fila) ? ' (ahora es el ' + lugar(fila) + ' viaje del día)' : '')) + '</li>';
        }).join('');
        return caja((filas.some(esOrden) ? 'Cambió el precio de ' : 'Cambió la tarifa de ') + filas.length + ' viajes',
            '<ul class="mb-0 ps-3">' + viajes + '</ul><div class="mt-1">' + SGTL.escapar(porQueNoSolo(filas[0], opciones)) + '</div>',
            botones(filas[0], opciones));
    }

    function enviar(ruta, cuerpo, noSePudo) {
        return fetch(SGTL.api + ruta, {
            method: 'POST',
            headers: SGTL.encabezados({ 'Content-Type': 'application/json' }),
            body: JSON.stringify(cuerpo)
        }).then(function (respuesta) {
            return respuesta.json().catch(function () { return {}; }).then(function (datos) {
                if (respuesta.ok) return datos || {};
                var error = new Error('HTTP ' + respuesta.status);
                error.mensajeUsuario = respuesta.status === 404 ? 'Ya estaba resuelto.' : (datos && (datos.error || datos.Mensaje)) || noSePudo;
                throw error;
            });
        });
    }

    function resolver(fila, como) {
        return enviar('/Tarifario/Revisar/' + fila.Revisar_ID + '/Resolver', { Como: como }, 'No se pudo marcar como resuelto. Probá de nuevo.');
    }

    function confirmarYAvisar(confirmacion, textoExito, opciones) {
        return SGTL.confirmar(confirmacion).then(function (hecho) {
            if (!hecho) return;
            SGTL.toastExito(typeof textoExito === 'function' ? textoExito() : textoExito);
            if (opciones.alResolver) opciones.alResolver();
        });
    }

    function actualizarPrecio(fila, opciones) {
        var mensaje = '';
        return confirmarYAvisar({
            titulo: '¿Actualizar el precio del viaje #' + fila.Viaje_ID + '?',
            mensaje: 'Pasa de ' + monto(fila.Importe_Anterior) + ' a ' + monto(fila.Importe_Nuevo) + ', el precio de ' + posicion(fila.Vuelta_Nueva) +
                ' viaje del día. Después es necesario que le avises al cliente del precio nuevo.',
            verbo: 'Actualizar precio',
            accion: function () {
                return enviar('/Viajes/' + fila.Viaje_ID + '/Precio', { Usuario: localStorage.getItem('username') || 'sistema' },
                    'No se pudo actualizar el precio. Probá de nuevo.').then(function (datos) { mensaje = datos.Message; });
            }
        }, function () {
            return mensaje || 'Precio del viaje #' + fila.Viaje_ID + ' actualizado. Es necesario que le avises al cliente.';
        }, opciones);
    }

    function mantenerPrecio(fila, opciones) {
        var antes = monto(fila.Importe_Anterior);
        return confirmarYAvisar({
            titulo: '¿Mantener el precio del viaje #' + fila.Viaje_ID + '?',
            mensaje: 'Queda en ' + antes + (esOrden(fila) ? ' (' + posicion(fila.Vuelta_Nueva === 1 ? 2 : 1) + ' viaje del día)' : '') +
                ' y deja de estar para revisar.',
            verbo: 'Mantener precio',
            motivo: { etiqueta: 'Motivo', obligatorio: false, ayuda: 'Opcional. Por ejemplo: precio acordado con el cliente. Queda en Auditoría.' },
            accion: function (motivo) {
                return resolver(fila, 'Se mantuvo el precio de ' + antes + (motivo ? '. Motivo: ' + motivo.replace(/\.$/, '') : '') + '.');
            }
        }, 'Precio del viaje #' + fila.Viaje_ID + ' mantenido en ' + antes + '.', opciones);
    }

    function marcarResuelto(fila, opciones) {
        return confirmarYAvisar({
            titulo: '¿Marcar como resuelto?',
            mensaje: 'Deja de aparecer en la lista y en el viaje. Contá cómo se resolvió.',
            verbo: 'Marcar como resuelto',
            motivo: { etiqueta: 'Cómo se resolvió', obligatorio: true },
            accion: function (como) { return resolver(fila, como); }
        }, 'Marcado como resuelto.', opciones);
    }

    function anularProforma(fila, opciones) { opciones.alAnular(); }

    var ACCIONES = { actualizar: actualizarPrecio, mantener: mantenerPrecio, resolver: marcarResuelto, anular: anularProforma };

    function avisoPrecio(selector, filas, opciones) {
        var contenedor = document.querySelector(selector);
        if (!contenedor) return;
        opciones = opciones || {};
        filas = filas || [];
        contenedor.innerHTML = opciones.enLaProforma && filas.length > 1
            ? avisoDeVarios(filas, opciones)
            : filas.map(function (fila) { return aviso(fila, opciones); }).join('');
        contenedor.onclick = function (evento) {
            var elegido = evento.target.closest('[data-sgtl-precio]');
            var fila = elegido && filas.find(function (f) { return String(f.Revisar_ID) === elegido.getAttribute('data-revisar'); });
            if (fila) ACCIONES[elegido.getAttribute('data-sgtl-precio')](fila, opciones);
        };
    }

    window.SGTLCambiosTarifa = { cargar: cargar, de: de, globo: globo, avisoPrecio: avisoPrecio };
})();