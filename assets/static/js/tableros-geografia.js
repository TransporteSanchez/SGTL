(function (window) {
    'use strict';

    function numero(valor) {
        if (typeof valor === 'number') return isFinite(valor) && valor >= 0 ? valor : null;
        if (typeof valor !== 'string') return null;
        var cadena = valor.trim();
        if (/^\d{1,3}(?:\.\d{3})+,\d+$/.test(cadena)) cadena = cadena.replace(/\./g, '').replace(',', '.');
        else if (/^\d+(?:[.,]\d+)?$/.test(cadena)) cadena = cadena.replace(',', '.');
        else return null;
        var n = Number(cadena);
        return isFinite(n) ? n : null;
    }
    function id(valor) {
        var n = Number(valor);
        return Number.isInteger(n) && n > 0 ? n : 0;
    }
    function nombre(valor, vacio) { return String(valor || '').trim() || vacio; }
    function nuevo() {
        return { n: 0, importe: 0, importes: 0, km: 0, kilometros: 0, importeTarifa: 0, kmTarifa: 0, tarifas: 0 };
    }
    function agregar(total, viaje) {
        var importe = numero(viaje.Importe);
        var km = numero(viaje.Distancia_KM);
        total.n++;
        if (importe != null) { total.importe += importe; total.importes++; }
        if (km != null) { total.km += km; total.kilometros++; }
        if (importe != null && km > 0) {
            total.importeTarifa += importe;
            total.kmTarifa += km;
            total.tarifas++;
        }
    }
    function cerrar(total) {
        return {
            valores: {
                viajes: total.n,
                importe: total.importes ? total.importe : null,
                km: total.kilometros ? total.km : null,
                tarifa: total.kmTarifa > 0 ? total.importeTarifa / total.kmTarifa : null
            },
            sinImporte: total.n - total.importes,
            sinKm: total.n - total.kilometros,
            sinTarifa: total.n - total.tarifas
        };
    }
    function porcentaje(valor, total) { return valor != null && total > 0 ? valor / total * 100 : null; }

    function destinos(viajes, opciones) {
        opciones = opciones || {};
        var localidades = opciones.nivel === 'localidad';
        var provincia = id(opciones.provinciaId);
        var grupos = Object.create(null);
        var general = nuevo();
        var visible = nuevo();
        (Array.isArray(viajes) ? viajes : []).forEach(function (viaje) {
            agregar(general, viaje);
            var prov = id(viaje.ProvID);
            if (provincia && prov !== provincia) return;
            agregar(visible, viaje);
            var identificador = localidades ? id(viaje.LocID) : prov;
            var clave = localidades ? prov + ':' + identificador : String(identificador);
            var grupo = grupos[clave] || (grupos[clave] = {
                clave: clave, id: identificador, provinciaId: prov,
                nombre: localidades
                    ? nombre(viaje.Localidad, identificador ? 'Sin nombre de localidad' : 'Sin localidad')
                    : nombre(viaje.Provincia, identificador ? 'Sin nombre de provincia' : 'Sin provincia'),
                provincia: nombre(viaje.Provincia, 'Sin provincia'),
                acumulado: nuevo()
            });
            agregar(grupo.acumulado, viaje);
        });
        var total = cerrar(visible);
        var promedio = cerrar(general).valores.tarifa;
        var filas = Object.keys(grupos).map(function (clave) {
            var grupo = grupos[clave];
            var datos = cerrar(grupo.acumulado);
            return {
                clave: grupo.clave, id: grupo.id, provinciaId: grupo.provinciaId,
                nombre: grupo.nombre, provincia: grupo.provincia,
                valores: datos.valores,
                sinImporte: datos.sinImporte, sinKm: datos.sinKm, sinTarifa: datos.sinTarifa,
                porcentajes: {
                    viajes: porcentaje(datos.valores.viajes, total.valores.viajes),
                    importe: porcentaje(datos.valores.importe, total.valores.importe),
                    km: porcentaje(datos.valores.km, total.valores.km),
                    tarifa: datos.valores.tarifa != null && promedio > 0
                        ? (datos.valores.tarifa / promedio - 1) * 100 : null
                }
            };
        });
        return { filas: filas, total: total, promedioPeriodo: promedio };
    }

    function balance(viajes) {
        var grupos = Object.create(null);
        var sinOrigen = 0, sinDestino = 0;
        function fila(identificador, etiqueta) {
            var n = id(identificador);
            return grupos[n] || (grupos[n] = {
                id: n, nombre: nombre(etiqueta, n ? 'Sin nombre de provincia' : 'Sin provincia'), llegan: 0, salen: 0
            });
        }
        (Array.isArray(viajes) ? viajes : []).forEach(function (viaje) {
            fila(viaje.ProvID, viaje.Provincia).llegan++;
            fila(viaje.OrigenProvID, viaje.OrigenProvincia).salen++;
            if (!id(viaje.ProvID)) sinDestino++;
            if (!id(viaje.OrigenProvID)) sinOrigen++;
        });
        return {
            filas: Object.keys(grupos).map(function (clave) {
                var grupo = grupos[clave];
                return { id: grupo.id, nombre: grupo.nombre, llegan: grupo.llegan, salen: grupo.salen, diferencia: grupo.llegan - grupo.salen };
            }),
            sinOrigen: sinOrigen, sinDestino: sinDestino
        };
    }

    function comparar(actuales, anteriores) {
        var grupos = Object.create(null);
        function sumar(viajes, campo) {
            (Array.isArray(viajes) ? viajes : []).forEach(function (viaje) {
                var identificador = id(viaje.ProvID);
                var grupo = grupos[identificador] || (grupos[identificador] = {
                    id: identificador,
                    nombre: nombre(viaje.Provincia, identificador ? 'Sin nombre de provincia' : 'Sin provincia'),
                    actual: 0, anterior: 0
                });
                grupo[campo]++;
            });
        }
        sumar(actuales, 'actual');
        sumar(anteriores, 'anterior');
        return {
            filas: Object.keys(grupos).map(function (clave) {
                var grupo = grupos[clave];
                return {
                    id: grupo.id, nombre: grupo.nombre, actual: grupo.actual, anterior: grupo.anterior,
                    diferencia: grupo.actual - grupo.anterior,
                    variacion: grupo.anterior > 0 ? (grupo.actual - grupo.anterior) / grupo.anterior * 100 : null
                };
            })
        };
    }

    window.SGTLGeografiaTableros = { destinos: destinos, balance: balance, comparar: comparar };
})(window);
