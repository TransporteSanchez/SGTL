(function () {
    'use strict';
    var CLASE_VACIO = 'dash-calor-vacio';
    var CLASE_CERO = 'dash-calor-cero';
    var CLASE_TOTAL = 'dash-calor-total';
    var CLASE_POCO = 'dash-calor-poco';
    var MAPAS_VIAJES = ['calor-recorridos', 'calor-rechazos', 'calor-camiones', 'calor-ingresos', 'calor-choferes',
        'calor-estadocliente', 'calor-salidashora', 'calor-ingresokm', 'calor-chofercliente', 'calor-diascamion'];
    var MAPAS = MAPAS_VIAJES.concat('calor-facturacion');
    var MAPAS_GEOGRAFICOS = ['calor-provincias', 'calor-provinciames', 'mapa-balance', 'mapa-comparacion'];
    var PERIODOS = { mes: 1, trimestre: 3, semestre: 6, anio: 12 };
    var MINIMO_ENTREGAS = 3;
    var MESES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
    var MESES_LARGOS = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
    var formatoEntero = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 0 });
    var formatoUnDecimal = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 1 });
    var periodo = null;
    var pedido = 0;
    function nodo(id) { return document.getElementById(id); }
    function aviso(id, texto) { var destino = nodo(id); if (destino) destino.innerHTML = '<p class="text-muted text-center py-4 mb-0">' + SGTL.escapar(texto) + '</p>'; }
    function avisoFila(id, columnas, texto) {
        var cuerpo = nodo(id);
        if (cuerpo) cuerpo.innerHTML = '<tr><td colspan="' + columnas + '" class="text-center text-muted py-4">' + SGTL.escapar(texto) + '</td></tr>';
    }
    function titulo(id, texto) { var destino = nodo(id); if (destino) destino.textContent = texto; }
    function visible(id) {
        var destino = nodo(id);
        var tarjeta = destino && destino.closest('[data-tema]');
        return !!(destino && (!tarjeta || !tarjeta.classList.contains('d-none')));
    }
    function inicioDia(fecha) { return new Date(fecha.getFullYear(), fecha.getMonth(), fecha.getDate()); }
    function sumarDias(fecha, dias) { return new Date(fecha.getFullYear(), fecha.getMonth(), fecha.getDate() + dias); }
    function diasEntre(desde, hasta) { return Math.round((inicioDia(hasta) - inicioDia(desde)) / 86400000); }
    function lunes(fecha) { return sumarDias(inicioDia(fecha), -((inicioDia(fecha).getDay() + 6) % 7)); }
    function diaMes(fecha) { return String(fecha.getDate()).padStart(2, '0') + '/' + String(fecha.getMonth() + 1).padStart(2, '0'); }
    function sumarMeses(fecha, meses) {
        var resultado = new Date(fecha.getFullYear(), fecha.getMonth() + meses, 1);
        resultado.setDate(Math.min(fecha.getDate(), new Date(resultado.getFullYear(), resultado.getMonth() + 1, 0).getDate()));
        return resultado;
    }
    function leerFechaApi(valor) {
        var partes = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/.exec(String(valor || ''));
        return partes ? new Date(+partes[1], partes[2] - 1, +partes[3], +(partes[4] || 0), +(partes[5] || 0)) : null;
    }
    function leerKm(valor) {
        var texto = String(valor == null ? '' : valor).trim();
        return /^\d+([.,]\d+)?$/.test(texto) ? parseFloat(texto.replace(',', '.')) : 0;
    }
    function compacto(valor) {
        var absoluto = Math.abs(valor);
        if (absoluto >= 1e6) return formatoUnDecimal.format(absoluto / 1e6) + ' M';
        if (absoluto >= 1000) return formatoUnDecimal.format(absoluto / 1000) + ' mil';
        return formatoEntero.format(absoluto);
    }
    function montoCompacto(valor) { return (valor < 0 ? '−' : '') + '$ ' + compacto(Math.abs(valor)); }
    function cantidadViajes(n) { return formatoEntero.format(n) + (n === 1 ? ' viaje' : ' viajes'); }
    function kmTexto(valor) { return formatoEntero.format(valor); }
    function kmTotal(valor) { return kmTexto(valor) + ' km'; }
    function ceros(largo) { var lista = []; while (lista.length < largo) lista.push(0); return lista; }
    function suma(lista) { return lista.reduce(function (total, valor) { return total + valor; }, 0); }
    function sumarListas(filas, campo, largo) {
        return ceros(largo).map(function (_, indice) {
            return filas.reduce(function (total, fila) { return total + fila[campo][indice]; }, 0);
        });
    }
    function texto(valor) { return String(valor || '').trim(); }
    function calcularPeriodo(tipo, desde, hasta) {
        var hoy = inicioDia(new Date());
        var meses = PERIODOS[tipo];
        var actual = { tipo: tipo, hasta: meses ? hoy : inicioDia(hasta) };
        actual.desde = meses ? (meses === 1 ? sumarDias(sumarMeses(hoy, -1), 1) : new Date(hoy.getFullYear(), hoy.getMonth() - (meses - 1), 1)) : inicioDia(desde);
        actual.porSemana = diasEntre(actual.desde, actual.hasta) < 62;
        var mesesPeriodo = PERIODOS[actual.tipo];
        if (mesesPeriodo) {
            actual.antDesde = sumarMeses(actual.desde, -mesesPeriodo);
            actual.antHasta = mesesPeriodo === 1 ? sumarDias(actual.desde, -1) : sumarMeses(actual.hasta, -mesesPeriodo);
        } else {
            var dias = diasEntre(actual.desde, actual.hasta) + 1;
            actual.antHasta = sumarDias(actual.desde, -1);
            actual.antDesde = sumarDias(actual.desde, -dias);
        }
        return actual;
    }
    function armarColumnas(actual) {
        var siguiente = actual.porSemana ? function (fecha) { return sumarDias(fecha, 7); } : function (fecha) { return new Date(fecha.getFullYear(), fecha.getMonth() + 1, 1); };
        var primero = actual.porSemana ? lunes(actual.desde) : new Date(actual.desde.getFullYear(), actual.desde.getMonth(), 1);
        var lista = [];
        for (var fecha = primero; fecha <= actual.hasta; fecha = siguiente(fecha)) lista.push({ clave: SGTL.fechaISO(fecha), inicio: fecha, fin: sumarDias(siguiente(fecha), -1) });
        var varios = lista.length && lista[0].inicio.getFullYear() !== lista[lista.length - 1].inicio.getFullYear();
        var hoy = inicioDia(new Date());
        lista.forEach(function (grupo, indice) {
            if (actual.porSemana) {
                grupo.corto = diaMes(grupo.inicio);
                grupo.largo = 'Semana del ' + diaMes(grupo.inicio) + ' al ' + diaMes(grupo.fin);
            } else {
                grupo.corto = MESES[grupo.inicio.getMonth()] + (varios && (indice === 0 || grupo.inicio.getMonth() === 0) ? ' ' + String(grupo.inicio.getFullYear()).slice(2) : '');
                grupo.largo = MESES_LARGOS[grupo.inicio.getMonth()] + ' ' + grupo.inicio.getFullYear();
            }
            if (grupo.inicio <= hoy && hoy <= grupo.fin) grupo.largo += ' (en curso)';
        });
        return lista;
    }
    function claveGrupo(fecha) {
        var dia = periodo.porSemana ? lunes(fecha) : new Date(fecha.getFullYear(), fecha.getMonth(), 1);
        return SGTL.fechaISO(dia);
    }
    function mostrarPeriodo() {
        var campo = nodo('periodoRango');
        var leyenda = nodo('periodoTexto');
        if (campo && campo._flatpickr) campo._flatpickr.setDate([periodo.desde, periodo.hasta], false);
        if (leyenda) leyenda.textContent = 'Del ' + SGTL.fecha(periodo.desde) + ' al ' + SGTL.fecha(periodo.hasta);
    }
    function elegirPeriodo(tipo, desde, hasta) {
        periodo = calcularPeriodo(tipo, desde, hasta);
        mostrarPeriodo();
        cargar();
    }
    function prepararPeriodo() {
        document.querySelectorAll('input[name="periodo"]').forEach(function (radio) {
            radio.addEventListener('change', function () { if (radio.checked) elegirPeriodo(radio.value); });
        });
        SGTL.rangoFechas('#periodoRango', {
            static: true,
            onClose: function (fechas) {
                if (fechas.length !== 2) { if (periodo) mostrarPeriodo(); return; }
                if (periodo && diasEntre(periodo.desde, fechas[0]) === 0 && diasEntre(periodo.hasta, fechas[1]) === 0) return;
                document.querySelectorAll('input[name="periodo"]').forEach(function (radio) { radio.checked = false; });
                elegirPeriodo('rango', fechas[0], fechas[1]);
            }
        });
    }
    function pedir(ruta, parametros) {
        var consulta = new URLSearchParams();
        Object.keys(parametros || {}).forEach(function (clave) { if (parametros[clave] != null && parametros[clave] !== '') consulta.set(clave, parametros[clave]); });
        return fetch(SGTL.api + ruta + (consulta.toString() ? '?' + consulta : ''), { headers: SGTL.encabezados(), cache: 'no-store' }).then(function (respuesta) {
            return respuesta.json().catch(function () { return null; }).then(function (cuerpo) {
                if (respuesta.ok) return cuerpo;
                var error = new Error(SGTL.mensajeError({ status: respuesta.status, responseJSON: cuerpo || {} }, 'No se pudo cargar.'));
                if (respuesta.status === 403 && cuerpo && cuerpo.mensaje) error.message = cuerpo.mensaje;
                throw error;
            });
        }, function () { throw new Error('No se pudo cargar.'); });
    }
    function aplicarTemas(temas) {
        document.querySelectorAll('[data-tema]').forEach(function (tarjeta) {
            tarjeta.classList.toggle('d-none', temas.indexOf(tarjeta.getAttribute('data-tema')) === -1);
        });
        var agregar = document.querySelector('#dashVacio a[href="tableros.html"]');
        if (agregar) agregar.classList.toggle('d-none', !temas.length);
    }
    function grupoDe(viaje) {
        var estado = viaje.Estado || 'Registrado';
        if (estado === 'Registrado' || estado === 'En_viaje') return 'pendiente';
        if (estado === 'Sin_carga' || (estado === 'Facturado' && viaje.Falso_Flete)) return 'sinCarga';
        if (viaje.Resultado_Entrega === 'Rechazo') return 'rechazo';
        if (viaje.Resultado_Entrega === 'Parcial') return 'parcial';
        return 'entregado';
    }
    function prepararViaje(viaje) {
        viaje._fecha = leerFechaApi(viaje.Fecha_Inicio);
        viaje._km = leerKm(viaje.Distancia_KM);
        viaje._grupo = grupoDe(viaje);
        viaje._clave = viaje._fecha ? claveGrupo(viaje._fecha) : '';
        return viaje;
    }
    function ranking(viajes, nombreDe) {
        var cuenta = {};
        viajes.forEach(function (viaje) { var nombre = nombreDe(viaje); cuenta[nombre] = (cuenta[nombre] || 0) + 1; });
        var nombres = Object.keys(cuenta).sort(function (a, b) { return cuenta[b] - cuenta[a] || a.localeCompare(b); });
        var posicion = {};
        if (nombres.length > 8) {
            var resto = nombres.splice(7);
            resto.forEach(function (nombre) { posicion[nombre] = 7; });
            nombres.push('Otros (' + resto.length + ')');
        }
        nombres.forEach(function (nombre, indice) { if (posicion[nombre] === undefined) posicion[nombre] = indice; });
        return { nombres: nombres, lugar: function (viaje) { return posicion[nombreDe(viaje)]; } };
    }
    function origenDe(viaje) { return texto(viaje.Origen) || 'Sin origen'; }
    function destinoDe(viaje) { return texto(viaje.Destino) || 'Sin destino'; }
    function clienteDe(viaje) { return texto(viaje.Cliente) || 'Sin cliente'; }
    function dominioDe(viaje) { return texto(viaje.Dominio) || (viaje.CamionID ? 'Camión ' + viaje.CamionID : 'Sin camión'); }
    function choferDe(viaje) { return texto(viaje.Chofer) || (viaje.ChoferID ? 'Chofer ' + viaje.ChoferID : 'Sin chofer'); }
    function claseValor(valor, maximo, conDato, atenuada) {
        if (!conDato) return CLASE_VACIO;
        var extra = atenuada ? ' ' + CLASE_POCO : '';
        if (!(valor > 0)) return CLASE_CERO + extra;
        var paso = maximo > 0 ? Math.min(7, Math.floor(valor / maximo * 8)) : 0;
        return 'dash-calor-' + (paso + 1) + extra;
    }
    function mapaCalor(destino, opciones) {
        var conDato = opciones.conDato || function (fila, indice) { return fila.valores[indice] !== 0; };
        var totalFila = opciones.totalFila || function (fila) { return suma(fila.valores); };
        var totales = opciones.columnas.map(function (_, indice) {
            return opciones.totalColumna ? opciones.totalColumna(indice) : suma(opciones.filas.map(function (fila) { return fila.valores[indice]; }));
        });
        var general = opciones.totalGeneral !== undefined ? opciones.totalGeneral : suma(totales);
        var maximo = 0;
        opciones.filas.forEach(function (fila) { fila.valores.forEach(function (valor, indice) { if (conDato(fila, indice) && valor > maximo) maximo = valor; }); });
        function celda(fila, valor, indice) {
            var clase = claseValor(valor, maximo, conDato(fila, indice), opciones.atenuar && opciones.atenuar(fila, indice));
            return '<td class="' + clase + '" title="' + SGTL.escapar(opciones.globo(fila, indice, valor)) + '">' + SGTL.escapar(conDato(fila, indice) ? opciones.formato(valor) : '—') + '</td>';
        }
        var escala = '<span class="dash-escala-paso ' + CLASE_VACIO + '"></span><span>' + SGTL.escapar(opciones.sinDato) + '</span><span class="ms-2">Menos</span>';
        for (var paso = 1; paso <= 8; paso++) escala += '<span class="dash-escala-paso dash-calor-' + paso + '"></span>';
        destino.innerHTML = '<div class="table-responsive"><table class="dash-calor"><thead><tr><th scope="col" class="dash-calor-esquina">' +
            (opciones.esquina ? SGTL.escapar(opciones.esquina) : '<span class="visually-hidden">' + SGTL.escapar(opciones.encabezado) + '</span>') + '</th>' +
            opciones.columnas.map(function (columna) { return '<th scope="col" title="' + SGTL.escapar(columna.largo) + '">' + SGTL.escapar(columna.corto) + '</th>'; }).join('') +
            '<th scope="col" class="' + CLASE_TOTAL + '">Total</th></tr></thead><tbody>' +
            opciones.filas.map(function (fila) {
                return '<tr><th scope="row">' + SGTL.escapar(fila.nombre) + '</th>' + fila.valores.map(function (valor, indice) { return celda(fila, valor, indice); }).join('') +
                    '<td class="' + CLASE_TOTAL + '">' + SGTL.escapar(opciones.total(totalFila(fila))) + '</td></tr>';
            }).join('') + '</tbody><tfoot><tr><th scope="row">Total</th>' +
            totales.map(function (valor, indice) {
                var hay = opciones.filas.some(function (fila) { return conDato(fila, indice); });
                return '<td class="' + CLASE_TOTAL + '">' + SGTL.escapar(hay ? opciones.formato(valor) : '—') + '</td>';
            }).join('') +
            '<td class="' + CLASE_TOTAL + '">' + SGTL.escapar(opciones.total(general)) + '</td></tr></tfoot></table></div>' +
            '<div class="d-flex flex-wrap align-items-center gap-1 small text-muted mt-2" aria-hidden="true">' + escala +
            '<span>Más (hasta ' + SGTL.escapar(opciones.formato(maximo) + (opciones.unidad || '')) + ')</span></div>' +
            (opciones.nota ? '<p class="small text-muted mb-0 mt-2">' + SGTL.escapar(opciones.nota) + '</p>' : '');
    }
    function calorRecorridos(viajes) {
        if (!visible('calor-recorridos')) return;
        if (!viajes.length) { aviso('calor-recorridos', 'No hay viajes en el período.'); return; }
        var origenes = ranking(viajes, origenDe);
        var destinos = ranking(viajes, destinoDe);
        var filas = origenes.nombres.map(function (nombre) { return { nombre: nombre, valores: ceros(destinos.nombres.length), km: ceros(destinos.nombres.length) }; });
        viajes.forEach(function (viaje) {
            var fila = filas[origenes.lugar(viaje)];
            var indice = destinos.lugar(viaje);
            fila.valores[indice]++;
            fila.km[indice] += viaje._km;
        });
        var columnas = destinos.nombres.map(function (nombre) { return { corto: nombre, largo: nombre }; });
        mapaCalor(nodo('calor-recorridos'), {
            encabezado: 'Origen', esquina: 'Origen ↓ · destino →', columnas: columnas, filas: filas, sinDato: 'Sin viajes', unidad: ' viajes',
            formato: kmTexto, total: cantidadViajes,
            globo: function (fila, indice, valor) {
                return fila.nombre + ' → ' + columnas[indice].largo + ': ' + (valor ? cantidadViajes(valor) + ' · ' + kmTexto(fila.km[indice]) + ' km' : 'sin viajes');
            }
        });
    }
    function calorRechazos(viajes) {
        if (!visible('calor-rechazos')) return;
        var entregados = viajes.filter(function (viaje) { return viaje._grupo !== 'pendiente'; });
        if (!entregados.length) { aviso('calor-rechazos', 'No hay entregas en el período.'); return; }
        if (!entregados.some(function (viaje) { return viaje._grupo === 'rechazo'; })) { aviso('calor-rechazos', 'No hubo entregas con rechazo en el período.'); return; }
        var clientes = ranking(entregados, clienteDe);
        var destinos = ranking(entregados, destinoDe);
        var filas = clientes.nombres.map(function (nombre) { return { nombre: nombre, entregas: ceros(destinos.nombres.length), rechazos: ceros(destinos.nombres.length) }; });
        entregados.forEach(function (viaje) {
            var fila = filas[clientes.lugar(viaje)];
            var indice = destinos.lugar(viaje);
            fila.entregas[indice]++;
            if (viaje._grupo === 'rechazo') fila.rechazos[indice]++;
        });
        function porcentaje(rechazos, entregas) { return entregas ? Math.round(rechazos / entregas * 100) : 0; }
        filas.forEach(function (fila) { fila.valores = fila.entregas.map(function (entregas, indice) { return porcentaje(fila.rechazos[indice], entregas); }); });
        var columnas = destinos.nombres.map(function (nombre) { return { corto: nombre, largo: nombre }; });
        function porcentajeTexto(valor) { return formatoEntero.format(valor) + ' %'; }
        mapaCalor(nodo('calor-rechazos'), {
            encabezado: 'Cliente', esquina: 'Cliente ↓ · destino →', columnas: columnas, filas: filas, sinDato: 'Sin entregas',
            formato: porcentajeTexto, total: porcentajeTexto,
            conDato: function (fila, indice) { return fila.entregas[indice] > 0; },
            atenuar: function (fila, indice) { return fila.entregas[indice] < MINIMO_ENTREGAS; },
            totalFila: function (fila) { return porcentaje(suma(fila.rechazos), suma(fila.entregas)); },
            totalColumna: function (indice) { return porcentaje(suma(filas.map(function (fila) { return fila.rechazos[indice]; })), suma(filas.map(function (fila) { return fila.entregas[indice]; }))); },
            totalGeneral: porcentaje(entregados.filter(function (viaje) { return viaje._grupo === 'rechazo'; }).length, entregados.length),
            globo: function (fila, indice, valor) {
                var entregas = fila.entregas[indice];
                return fila.nombre + ' → ' + columnas[indice].largo + ': ' + (entregas ? fila.rechazos[indice] + ' de ' + entregas + (entregas === 1 ? ' entrega' : ' entregas') + ' con rechazo (' + valor + ' %)' : 'sin entregas');
            },
            nota: 'Sobre los viajes entregados del período. Las celdas más claras tienen menos de ' + MINIMO_ENTREGAS + ' entregas: el porcentaje puede engañar.'
        });
    }
    function filasPor(viajes, columnas, leerValor, leerId, leerNombre, sinAsignar) {
        var indice = {};
        var grupos = {};
        var sinValor = 0;
        columnas.forEach(function (columna, i) { indice[columna.clave] = i; });
        viajes.forEach(function (viaje) {
            var i = indice[viaje._clave];
            if (i === undefined) return;
            var valor = leerValor(viaje);
            if (valor === null) { sinValor++; return; }
            var id = leerId(viaje) || 0;
            var fila = grupos[id] || (grupos[id] = { nombre: id ? leerNombre(viaje) : sinAsignar, valores: ceros(columnas.length), viajes: ceros(columnas.length), km: ceros(columnas.length), total: 0 });
            fila.valores[i] += valor;
            fila.viajes[i]++;
            fila.km[i] += viaje._km;
            fila.total += valor;
        });
        var filas = Object.keys(grupos).map(function (clave) { return grupos[clave]; }).filter(function (fila) { return fila.total > 0; })
            .sort(function (a, b) { return b.total - a.total || a.nombre.localeCompare(b.nombre); });
        if (filas.length > 8) {
            var resto = filas.splice(7);
            filas.push({ nombre: 'Otros (' + resto.length + ')', valores: sumarListas(resto, 'valores', columnas.length), viajes: sumarListas(resto, 'viajes', columnas.length), km: sumarListas(resto, 'km', columnas.length) });
        }
        return { filas: filas, sinValor: sinValor };
    }
    function dibujar(id, tituloId, tituloTexto, armado, opciones) {
        if (!visible(id)) return;
        titulo(tituloId, tituloTexto);
        if (!armado.filas.length) { aviso(id, opciones.vacio); return; }
        mapaCalor(nodo(id), opciones);
    }
    function opcionesKm(encabezado, columnas, filas) {
        return {
            encabezado: encabezado, columnas: columnas, filas: filas, sinDato: 'Sin km', unidad: ' km', formato: kmTexto, total: kmTotal,
            globo: function (fila, indice, valor) {
                return fila.nombre + ' · ' + columnas[indice].largo + ': ' + (valor > 0 ? kmTotal(valor) + ' en ' + cantidadViajes(fila.viajes[indice]) : 'sin km');
            }
        };
    }
    function calorEstadoCliente(viajes) {
        if (!visible('calor-estadocliente')) return;
        if (!viajes.length) { aviso('calor-estadocliente', 'No hay viajes en el período.'); return; }
        var columnas = [
            { clave: 'pendiente', corto: 'Pendiente', largo: 'Pendiente' },
            { clave: 'entregado', corto: 'Entregado', largo: 'Entregado' },
            { clave: 'facturar', corto: 'Por facturar', largo: 'Por facturar' },
            { clave: 'facturado', corto: 'Facturado', largo: 'Facturado' },
            { clave: 'sinCarga', corto: 'Sin carga', largo: 'Sin carga' }
        ];
        var indice = { pendiente: 0, entregado: 1, facturar: 2, facturado: 3, sinCarga: 4 };
        var clientes = ranking(viajes, clienteDe);
        var filas = clientes.nombres.map(function (nombre) { return { nombre: nombre, valores: ceros(columnas.length) }; });
        viajes.forEach(function (viaje) {
            var estado = viaje.Estado || 'Registrado';
            var clave = (estado === 'Registrado' || estado === 'En_viaje') ? 'pendiente'
                : (estado === 'Sin_carga' || (estado === 'Facturado' && viaje.Falso_Flete)) ? 'sinCarga'
                    : estado === 'Listo_para_facturar' ? 'facturar' : estado === 'Facturado' ? 'facturado' : 'entregado';
            filas[clientes.lugar(viaje)].valores[indice[clave]]++;
        });
        mapaCalor(nodo('calor-estadocliente'), {
            encabezado: 'Cliente', esquina: 'Cliente ↓ · estado →', columnas: columnas, filas: filas,
            sinDato: 'Sin viajes', unidad: ' viajes', formato: kmTexto, total: cantidadViajes,
            globo: function (fila, columna, valor) {
                return fila.nombre + ' · ' + columnas[columna].largo + ': ' + (valor ? cantidadViajes(valor) : 'sin viajes');
            }
        });
    }
    function calorSalidasHora(viajes) {
        if (!visible('calor-salidashora')) return;
        if (!viajes.length) { aviso('calor-salidashora', 'No hay viajes en el período.'); return; }
        var dias = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
        var cortos = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
        var columnas = [];
        for (var hora = 0; hora < 24; hora++) {
            var textoHora = (hora < 10 ? '0' : '') + hora;
            columnas.push({ clave: textoHora, corto: textoHora, largo: textoHora + ':00' });
        }
        var filas = cortos.map(function (corto, indice) { return { nombre: corto, largo: dias[indice], valores: ceros(24) }; });
        viajes.forEach(function (viaje) {
            if (!viaje._fecha) return;
            filas[(viaje._fecha.getDay() + 6) % 7].valores[viaje._fecha.getHours()]++;
        });
        mapaCalor(nodo('calor-salidashora'), {
            encabezado: 'Día', esquina: 'Día ↓ · hora →', columnas: columnas, filas: filas,
            sinDato: 'Sin salidas', unidad: ' viajes', formato: kmTexto, total: cantidadViajes,
            globo: function (fila, columna, valor) {
                return fila.largo + ' · ' + columnas[columna].largo + ': ' + (valor ? cantidadViajes(valor) : 'sin salidas');
            }
        });
    }
    function calorIngresoKm(viajes, columnas) {
        if (!visible('calor-ingresokm')) return;
        titulo('titulo-ingresokm', 'Ingreso por km, por cliente y por ' + (periodo.porSemana ? 'semana' : 'mes'));
        if (!viajes.length) { aviso('calor-ingresokm', 'No hay viajes en el período.'); return; }
        var indice = {};
        columnas.forEach(function (columna, posicion) { indice[columna.clave] = posicion; });
        var grupos = {};
        var conTarifa = 0;
        viajes.forEach(function (viaje) {
            var importe = viaje.Importe == null || viaje.Importe === '' ? NaN : Number(viaje.Importe);
            if (!isFinite(importe) || !(viaje._km > 0)) return;
            var posicion = indice[viaje._clave];
            if (posicion === undefined) return;
            conTarifa++;
            var id = viaje.ClienteID || 0;
            var fila = grupos[id] || (grupos[id] = {
                nombre: clienteDe(viaje), importe: ceros(columnas.length), km: ceros(columnas.length),
                totalImporte: 0, totalKm: 0
            });
            fila.importe[posicion] += importe;
            fila.km[posicion] += viaje._km;
            fila.totalImporte += importe;
            fila.totalKm += viaje._km;
        });
        if (!conTarifa) { aviso('calor-ingresokm', 'Los viajes del período no tienen el importe calculado.'); return; }
        var filas = Object.keys(grupos).map(function (clave) { return grupos[clave]; })
            .sort(function (a, b) { return (b.totalImporte / b.totalKm) - (a.totalImporte / a.totalKm) || a.nombre.localeCompare(b.nombre); });
        if (filas.length > 8) {
            var resto = filas.splice(7);
            var otros = { nombre: 'Otros (' + resto.length + ')', importe: ceros(columnas.length), km: ceros(columnas.length), totalImporte: 0, totalKm: 0 };
            resto.forEach(function (fila) {
                fila.importe.forEach(function (valor, i) { otros.importe[i] += valor; otros.km[i] += fila.km[i]; });
                otros.totalImporte += fila.totalImporte;
                otros.totalKm += fila.totalKm;
            });
            filas.push(otros);
        }
        filas.forEach(function (fila) {
            fila.valores = fila.importe.map(function (valor, i) { return fila.km[i] > 0 ? valor / fila.km[i] : 0; });
        });
        function porKm(importe, km) { return km > 0 ? importe / km : 0; }
        mapaCalor(nodo('calor-ingresokm'), {
            encabezado: 'Cliente', esquina: 'Cliente ↓ · período →', columnas: columnas, filas: filas,
            sinDato: 'Sin tarifa', unidad: ' por km', formato: montoCompacto,
            total: function (valor) { return SGTL.monto(valor); },
            conDato: function (fila, i) { return fila.km[i] > 0; },
            totalFila: function (fila) { return porKm(fila.totalImporte, fila.totalKm); },
            totalColumna: function (i) {
                return porKm(suma(filas.map(function (fila) { return fila.importe[i]; })), suma(filas.map(function (fila) { return fila.km[i]; })));
            },
            totalGeneral: porKm(suma(filas.map(function (fila) { return fila.totalImporte; })), suma(filas.map(function (fila) { return fila.totalKm; }))),
            globo: function (fila, i, valor) {
                if (!(fila.km[i] > 0)) return fila.nombre + ' · ' + columnas[i].largo + ': sin viajes con tarifa';
                return fila.nombre + ' · ' + columnas[i].largo + ': ' + SGTL.monto(valor) + ' por km';
            },
            nota: 'Importe del viaje dividido por sus km. No entran los viajes sin tarifa ni los de 0 km.'
        });
    }
    function calorChoferCliente(viajes) {
        if (!visible('calor-chofercliente')) return;
        if (!viajes.length) { aviso('calor-chofercliente', 'No hay viajes en el período.'); return; }
        var clientes = ranking(viajes, clienteDe);
        var choferes = ranking(viajes, choferDe);
        var filas = clientes.nombres.map(function (nombre) { return { nombre: nombre, valores: ceros(choferes.nombres.length) }; });
        viajes.forEach(function (viaje) {
            filas[clientes.lugar(viaje)].valores[choferes.lugar(viaje)]++;
        });
        var columnas = choferes.nombres.map(function (nombre) { return { corto: nombre, largo: nombre }; });
        mapaCalor(nodo('calor-chofercliente'), {
            encabezado: 'Cliente', esquina: 'Cliente ↓ · chofer →', columnas: columnas, filas: filas,
            sinDato: 'Sin viajes', unidad: ' viajes', formato: kmTexto, total: cantidadViajes,
            globo: function (fila, columna, valor) {
                return fila.nombre + ' · ' + columnas[columna].largo + ': ' + (valor ? cantidadViajes(valor) : 'sin viajes');
            }
        });
    }
    function calorProvinciaMes(filasApi, columnas) {
        if (!visible('calor-provinciames')) return;
        titulo('titulo-provinciames', 'Viajes por provincia de destino y por ' + (periodo.porSemana ? 'semana' : 'mes'));
        var indice = {};
        columnas.forEach(function (columna, posicion) { indice[columna.clave] = posicion; });
        var viajes = [];
        (filasApi || []).forEach(function (fila) {
            var fecha = leerFechaApi(fila.Fecha_Fin);
            if (!fecha) return;
            viajes.push({ clave: claveGrupo(fecha), id: fila.ProvID || 0, nombre: texto(fila.Provincia) || 'Sin provincia' });
        });
        if (!viajes.length) { aviso('calor-provinciames', 'No hubo viajes finalizados en el período.'); return; }
        var grupos = {};
        viajes.forEach(function (viaje) {
            var grupo = grupos[viaje.id] || (grupos[viaje.id] = { nombre: viaje.nombre, n: 0 });
            grupo.n++;
        });
        var orden = Object.keys(grupos).map(function (id) { return { id: id, nombre: grupos[id].nombre, n: grupos[id].n }; })
            .sort(function (a, b) { return b.n - a.n || a.nombre.localeCompare(b.nombre); });
        if (orden.length > 8) {
            var resto = orden.splice(7);
            orden.push({ id: 'otros', nombre: 'Otros (' + resto.length + ')', ids: resto.map(function (fila) { return fila.id; }) });
        }
        var lugar = {};
        orden.forEach(function (fila, i) {
            if (fila.ids) fila.ids.forEach(function (id) { lugar[id] = i; });
            else lugar[fila.id] = i;
        });
        var filas = orden.map(function (fila) { return { nombre: fila.nombre, valores: ceros(columnas.length) }; });
        viajes.forEach(function (viaje) {
            var posicion = indice[viaje.clave];
            if (posicion === undefined) return;
            filas[lugar[viaje.id]].valores[posicion]++;
        });
        mapaCalor(nodo('calor-provinciames'), {
            encabezado: 'Provincia', esquina: 'Provincia ↓ · período →', columnas: columnas, filas: filas,
            sinDato: 'Sin viajes', unidad: ' viajes', formato: kmTexto, total: cantidadViajes,
            globo: function (fila, columna, valor) {
                return fila.nombre + ' · ' + columnas[columna].largo + ': ' + (valor ? cantidadViajes(valor) : 'sin viajes');
            }
        });
    }
    function calorDiasCamion(viajes) {
        if (!visible('calor-diascamion')) return;
        if (!viajes.length) { aviso('calor-diascamion', 'No hay viajes en el período.'); return; }
        var hoy = inicioDia(new Date());
        var columnas = [];
        for (var fecha = lunes(periodo.desde); fecha <= periodo.hasta; fecha = sumarDias(fecha, 7)) {
            var fin = sumarDias(fecha, 6);
            var largo = 'Semana del ' + diaMes(fecha) + ' al ' + diaMes(fin);
            if (fecha <= hoy && hoy <= fin) largo += ' (en curso)';
            columnas.push({ clave: SGTL.fechaISO(fecha), inicio: fecha, fin: fin, corto: diaMes(fecha), largo: largo });
        }
        var indice = {};
        columnas.forEach(function (columna, posicion) { indice[columna.clave] = posicion; });
        var desde = inicioDia(periodo.desde);
        var hasta = inicioDia(periodo.hasta);
        var grupos = {};
        viajes.forEach(function (viaje) {
            var inicio = inicioDia(viaje._fecha);
            var finViaje = leerFechaApi(viaje.Fecha_Fin);
            var ultimo = finViaje ? inicioDia(finViaje) : inicio;
            if (ultimo < inicio) ultimo = inicio;
            var dia = inicio < desde ? desde : inicio;
            var tope = ultimo > hasta ? hasta : ultimo;
            if (dia > tope) return;
            var id = viaje.CamionID || 0;
            var fila = grupos[id] || (grupos[id] = { nombre: dominioDe(viaje), marcas: {}, valores: ceros(columnas.length), total: 0 });
            for (; dia <= tope; dia = sumarDias(dia, 1)) {
                var clave = SGTL.fechaISO(dia);
                if (fila.marcas[clave]) continue;
                fila.marcas[clave] = true;
                var posicion = indice[SGTL.fechaISO(lunes(dia))];
                if (posicion === undefined) continue;
                fila.valores[posicion]++;
                fila.total++;
            }
        });
        var filas = Object.keys(grupos).map(function (clave) { return grupos[clave]; })
            .filter(function (fila) { return fila.total > 0; })
            .sort(function (a, b) { return b.total - a.total || a.nombre.localeCompare(b.nombre); });
        if (!filas.length) { aviso('calor-diascamion', 'No hay viajes en el período.'); return; }
        if (filas.length > 8) {
            var resto = filas.splice(7);
            var otros = { nombre: 'Otros (' + resto.length + ')', valores: ceros(columnas.length) };
            resto.forEach(function (fila) {
                fila.valores.forEach(function (valor, i) { otros.valores[i] += valor; });
            });
            filas.push(otros);
        }
        function diasTexto(n) { return kmTexto(n) + (n === 1 ? ' día' : ' días'); }
        mapaCalor(nodo('calor-diascamion'), {
            encabezado: 'Camión', esquina: 'Camión ↓ · semana →', columnas: columnas, filas: filas,
            sinDato: 'Sin días', unidad: ' días', formato: kmTexto, total: diasTexto,
            globo: function (fila, columna, valor) {
                return fila.nombre + ' · ' + columnas[columna].largo + ': ' + (valor ? diasTexto(valor) : 'sin días');
            },
            nota: 'Cada día cuenta una vez por camión, desde el inicio del viaje hasta el fin.'
        });
    }
    function cargarMapasGeograficos(numero, fechas, columnas) {
        var visibles = MAPAS_GEOGRAFICOS.filter(visible);
        if (!visibles.length) return;
        visibles.forEach(function (id) {
            SGTLMapasTableros.limpiar(id);
            aviso(id, 'Cargando…');
        });
        var actuales = pedir('/tableros/destinos', fechas).then(function (datos) {
            return Array.isArray(datos) ? datos : [];
        });
        actuales.then(function (datos) {
            if (numero !== pedido) return;
            calorProvinciaMes(datos, columnas);
            if (visibles.indexOf('calor-provincias') !== -1) SGTLMapasTableros.destinos('calor-provincias', datos);
            if (visibles.indexOf('mapa-balance') !== -1) SGTLMapasTableros.balance('mapa-balance', datos);
        }).catch(function (error) {
            if (numero !== pedido) return;
            visibles.forEach(function (id) { if (id !== 'mapa-comparacion') aviso(id, error.message); });
        });
        if (visibles.indexOf('mapa-comparacion') === -1) return;
        var anterior = {
            fechaDesde: SGTL.fechaISO(periodo.antDesde),
            fechaHasta: SGTL.fechaISO(periodo.antHasta)
        };
        var limites = { desde: fechas.fechaDesde, hasta: fechas.fechaHasta, antDesde: anterior.fechaDesde, antHasta: anterior.fechaHasta };
        Promise.all([actuales, pedir('/tableros/destinos', anterior)]).then(function (respuestas) {
            if (numero !== pedido) return;
            SGTLMapasTableros.comparar('mapa-comparacion', respuestas[0], Array.isArray(respuestas[1]) ? respuestas[1] : [], limites);
        }).catch(function (error) {
            if (numero !== pedido) return;
            aviso('mapa-comparacion', error.message);
        });
    }
    function mapasDeViajes(viajes, columnas) {
        var semana = periodo.porSemana ? 'semana' : 'mes';
        var camiones = filasPor(viajes, columnas, function (viaje) { return viaje._km; }, function (viaje) { return viaje.CamionID; }, dominioDe, 'Sin camión');
        var choferes = filasPor(viajes, columnas, function (viaje) { return viaje._km; }, function (viaje) { return viaje.ChoferID; }, choferDe, 'Sin chofer');
        camiones.filas.concat(choferes.filas).forEach(function (fila) { fila.valores = fila.valores.map(Math.round); });
        var ingresos = filasPor(viajes, columnas, function (viaje) {
            var importe = viaje.Importe == null || viaje.Importe === '' ? NaN : Number(viaje.Importe);
            return isFinite(importe) ? importe : null;
        }, function (viaje) { return viaje.CamionID; }, dominioDe, 'Sin camión');
        calorRecorridos(viajes);
        calorEstadoCliente(viajes);
        calorSalidasHora(viajes);
        calorIngresoKm(viajes, columnas);
        calorChoferCliente(viajes);
        calorRechazos(viajes);
        dibujar('calor-camiones', 'titulo-kmcamionmes', 'Km por camión y por ' + semana, camiones, Object.assign(opcionesKm('Camión', columnas, camiones.filas), { vacio: 'No hay km cargados en el período.' }));
        dibujar('calor-choferes', 'titulo-kmchofermes', 'Km por chofer y por ' + semana, choferes, Object.assign(opcionesKm('Chofer', columnas, choferes.filas), { vacio: 'No hay km cargados en el período.' }));
        dibujar('calor-ingresos', 'titulo-ingresoscamionmes', 'Ingresos por camión y por ' + semana, ingresos, {
            vacio: ingresos.sinValor ? 'Los viajes del período no tienen el importe calculado.' : 'No hay viajes en el período.',
            encabezado: 'Camión', columnas: columnas, filas: ingresos.filas, sinDato: 'Sin viajes', formato: montoCompacto,
            total: function (valor) { return SGTL.monto(valor); },
            globo: function (fila, indice, valor) {
                if (!fila.viajes[indice]) return fila.nombre + ' · ' + columnas[indice].largo + ': sin viajes con importe';
                return fila.nombre + ' · ' + columnas[indice].largo + ': ' + SGTL.monto(valor) + ' en ' + cantidadViajes(fila.viajes[indice]) + (fila.km[indice] > 0 ? ' · ' + SGTL.monto(valor / fila.km[indice]) + ' por km' : '');
            },
            nota: 'El importe que calculó cada viaje con su tarifa, facturado o no.'
        });
        calorDiasCamion(viajes);
    }
    function calorFacturacion(filasApi, columnas) {
        if (!visible('calor-facturacion')) return;
        titulo('titulo-facturacionmes', 'Facturación por cliente y por ' + (periodo.porSemana ? 'semana' : 'mes'));
        var indice = {};
        columnas.forEach(function (columna, posicion) { indice[columna.clave] = posicion; });
        var porCliente = {};
        (filasApi || []).forEach(function (fila) {
            var fecha = leerFechaApi(fila.Fecha);
            var posicion = fecha ? indice[claveGrupo(fecha)] : undefined;
            if (posicion === undefined) return;
            var cliente = porCliente[fila.ClienteID] || (porCliente[fila.ClienteID] = { nombre: texto(fila.Cliente) || 'Sin nombre', valores: ceros(columnas.length), extra: ceros(columnas.length), total: 0 });
            cliente.valores[posicion] += Number(fila.Total) || 0;
            cliente.extra[posicion] += Number(fila.Comprobantes) || 0;
            cliente.total += Number(fila.Total) || 0;
        });
        var filas = Object.keys(porCliente).map(function (clave) { return porCliente[clave]; }).sort(function (a, b) { return b.total - a.total || a.nombre.localeCompare(b.nombre); });
        if (!filas.length) { aviso('calor-facturacion', 'No hay comprobantes emitidos en el período.'); return; }
        if (filas.length > 8) {
            var resto = filas.splice(7);
            filas.push({ nombre: 'Otros (' + resto.length + ')', valores: sumarListas(resto, 'valores', columnas.length), extra: sumarListas(resto, 'extra', columnas.length) });
        }
        mapaCalor(nodo('calor-facturacion'), {
            encabezado: 'Cliente', columnas: columnas, filas: filas, sinDato: 'Sin facturar', formato: montoCompacto,
            total: function (valor) { return SGTL.monto(valor); },
            globo: function (fila, posicion, valor) {
                var comprobantes = fila.extra[posicion];
                return fila.nombre + ' · ' + columnas[posicion].largo + ': ' + (comprobantes ? SGTL.monto(valor) + ' en ' + comprobantes + (comprobantes === 1 ? ' comprobante' : ' comprobantes') : 'sin facturar');
            }
        });
    }

    function totalFacturado(filas) {
        var centavos = filas.reduce(function (total, fila) {
            return total + Math.round((Number(fila.Total) || 0) * 100);
        }, 0);
        return centavos / 100;
    }
    function mostrarTopClientes(filasApi) {
        var cont = nodo('top-clientes-list');
        if (!cont) return;
        var porCliente = Object.create(null);
        (filasApi || []).forEach(function (fila) {
            var id = String(fila.ClienteID);
            var cliente = porCliente[id] || (porCliente[id] = {
                nombre: texto(fila.Cliente) || 'Sin nombre', centavos: 0
            });
            cliente.centavos += Math.round((Number(fila.Total) || 0) * 100);
        });
        var filas = Object.keys(porCliente).map(function (id) { return porCliente[id]; })
            .filter(function (fila) { return fila.centavos !== 0; })
            .sort(function (a, b) {
                return b.centavos - a.centavos || a.nombre.localeCompare(b.nombre, 'es');
            });
        if (!filas.length) {
            aviso('top-clientes-list', (filasApi || []).length
                ? 'No hay facturación neta por cliente en el período.'
                : 'No hay comprobantes emitidos en el período.');
            return;
        }

        var total = filas.reduce(function (suma, fila) { return suma + fila.centavos; }, 0);
        var hayNegativos = filas.some(function (fila) { return fila.centavos < 0; });
        var calcularPorcentajes = total > 0 && !hayNegativos;
        var resumen;
        if (calcularPorcentajes) {
            var acumulado80 = 0;
            var clientes80 = 0;
            var objetivo80 = Math.ceil(total * 0.8);
            while (clientes80 < filas.length && acumulado80 < objetivo80) {
                acumulado80 += filas[clientes80].centavos;
                clientes80++;
            }
            resumen = clientes80 + (clientes80 === 1 ? ' cliente concentra' : ' clientes concentran') +
                ' al menos el 80 % de la facturación neta.';
        } else {
            resumen = total <= 0
                ? 'El total neto es cero o negativo. Se muestran los importes sin porcentajes.'
                : 'Hay clientes con facturación neta negativa. Se muestran los importes sin porcentajes.';
        }

        var visibles = filas.slice(0, 10);
        if (filas.length > 10) {
            var resto = filas.slice(10);
            visibles.push({
                nombre: 'Otros (' + resto.length + ')',
                centavos: resto.reduce(function (suma, fila) { return suma + fila.centavos; }, 0)
            });
        }
        function porcentaje(centavos) {
            return calcularPorcentajes ? formatoUnDecimal.format(centavos / total * 100) + ' %' : '—';
        }

        cont.innerHTML = '<p class="small mb-3">' + SGTL.escapar(resumen) + '</p>' +
            '<div class="table-responsive"><table class="table table-sm align-middle mb-0">' +
            '<thead><tr><th scope="col">Cliente</th><th scope="col" class="text-end">Importe</th>' +
            '<th scope="col" class="text-end text-nowrap">% del total</th>' +
            '<th scope="col" class="text-end text-nowrap">% acumulado</th></tr></thead>' +
            '<tbody></tbody><tfoot><tr class="fw-bold"><th scope="row">Total del período</th>' +
            '<td class="text-end text-nowrap">' + SGTL.escapar(SGTL.monto(total / 100)) + '</td>' +
            '<td class="text-end text-nowrap">' + porcentaje(total) + '</td>' +
            '<td class="text-end text-nowrap">' + porcentaje(total) + '</td>' +
            '</tr></tfoot></table></div>';

        var acumulado = 0;
        SGTL.tabla.llenar(cont.querySelector('tbody'), visibles.map(function (fila) {
            acumulado += fila.centavos;
            return '<tr><td>' + SGTL.escapar(fila.nombre) + '</td>' +
                '<td class="text-end text-nowrap">' + SGTL.escapar(SGTL.monto(fila.centavos / 100)) + '</td>' +
                '<td class="text-end text-nowrap">' + porcentaje(fila.centavos) + '</td>' +
                '<td class="text-end text-nowrap">' + porcentaje(acumulado) + '</td></tr>';
        }).join(''));
    }
    function contar(viajes) {
        var cuenta = { viajes: 0, entregado: 0, parcial: 0, rechazo: 0, pendiente: 0, sinCarga: 0, enViaje: 0, km: 0, importe: 0, conImporte: 0 };
        viajes.forEach(function (viaje) {
            cuenta.viajes++;
            cuenta[viaje._grupo] = (cuenta[viaje._grupo] || 0) + 1;
            if (viaje.Estado === 'En_viaje') cuenta.enViaje++;
            cuenta.km += viaje._km;
            if (viaje.Importe != null && viaje.Importe !== '' && isFinite(Number(viaje.Importe))) {
                cuenta.importe += Number(viaje.Importe);
                cuenta.conImporte++;
            }
        });
        return cuenta;
    }
    function ponerNumero(id, valor) { var destino = nodo(id); if (destino) destino.textContent = valor; }
    function ponerDetalle(id, html) { var destino = nodo(id); if (destino) destino.innerHTML = html; }
    function variacion(actual, anterior, subirEsBueno) {
        if (!anterior) return '<span class="text-muted">' + (actual ? 'Sin datos en el período anterior' : 'Sin datos en los dos períodos') + '</span>';
        var cambio = Math.round((actual - anterior) / Math.abs(anterior) * 100);
        if (cambio === 0) return '<span class="text-muted"><i class="bi bi-dash-lg" aria-hidden="true"></i> Igual que el período anterior</span>';
        var sube = cambio > 0;
        var clase = sube === subirEsBueno ? 'text-success' : 'text-danger';
        return '<span class="' + clase + ' fw-semibold"><i class="bi bi-arrow-' + (sube ? 'up' : 'down') + '-right" aria-hidden="true"></i> ' +
            (sube ? '+' : '−') + Math.abs(cambio).toLocaleString('es-AR') + ' %</span> <span class="text-muted">vs. período anterior</span>';
    }
    function mostrarIndicadores(actual, anterior) {
        var entregados = actual.entregado + actual.parcial + actual.rechazo;
        ponerNumero('kpi-viajes', formatoEntero.format(actual.viajes));
        ponerDetalle('kpi-viajes-detalle', variacion(actual.viajes, anterior.viajes, true));
        ponerNumero('kpi-entregados', formatoEntero.format(entregados));
        ponerDetalle('kpi-entregados-detalle', (actual.viajes ? Math.round(entregados / actual.viajes * 100) : 0) + ' % de los viajes');
        ponerNumero('kpi-pendientes', formatoEntero.format(actual.pendiente));
        ponerDetalle('kpi-pendientes-detalle', actual.pendiente
            ? actual.enViaje + ' en viaje · ' + (actual.pendiente - actual.enViaje) + ' sin salir'
            : actual.viajes ? 'Todos los viajes se entregaron' : 'No hay viajes en el período');
        ponerNumero('kpi-rechazo', formatoEntero.format(actual.rechazo));
        ponerDetalle('kpi-rechazo-detalle', (entregados ? Math.round(actual.rechazo / entregados * 100) : 0) + ' % de los entregados · ' + actual.parcial + (actual.parcial === 1 ? ' parcial' : ' parciales'));
        ponerNumero('kpi-km', formatoEntero.format(Math.round(actual.km)));
        ponerDetalle('kpi-km-detalle', variacion(Math.round(actual.km), Math.round(anterior.km), true));
        var promedio = actual.conImporte ? actual.importe / actual.conImporte : 0;
        var promedioAnterior = anterior.conImporte ? anterior.importe / anterior.conImporte : 0;
        ponerNumero('costo-promedio-texto', promedio ? SGTL.monto(promedio) : '—');
        ponerDetalle('costo-detalle', variacion(Math.round(promedio), Math.round(promedioAnterior), true));
    }
    function mostrarDeuda(filas) {
        filas = filas || [];
        var cuerpo = nodo('deuda-clientes');
        var resumen = nodo('deuda-resumen');
        var conVencida = filas.filter(function (fila) { return Number(fila.Vencida) > 0; });
        var vencida = filas.reduce(function (total, fila) { return total + (Number(fila.Vencida) || 0); }, 0);
        var porVencer = filas.reduce(function (total, fila) { return total + (Number(fila.PorVencer) || 0); }, 0);
        if (resumen) {
            resumen.textContent = (conVencida.length ? 'Hoy · ' + conVencida.length + ' con deuda vencida' : 'Hoy') +
                ' · vencido ' + SGTL.monto(vencida) + ' · por vencer ' + SGTL.monto(porVencer);
            resumen.classList.toggle('d-none', !filas.length);
        }
        if (cuerpo) {
            if (!filas.length) {
                cuerpo.innerHTML = '<tr><td colspan="3" class="text-center text-muted py-4">Ningún cliente tiene deuda pendiente.</td></tr>';
            } else {
                var hoy = inicioDia(new Date());
                cuerpo.innerHTML = filas.map(function (fila) {
                    var desde = leerFechaApi(fila.VencimientoMasViejo);
                    var dias = desde ? diasEntre(desde, hoy) : 0;
                    var detalle = desde ? 'Vencido desde el ' + SGTL.fecha(desde) + ' (hace ' + dias + (dias === 1 ? ' día)' : ' días)') : 'Nada vencido';
                    return '<tr><td>' + SGTL.escapar(fila.Cliente) + '<small class="d-block text-muted">' + SGTL.escapar(detalle) + '</small></td>' +
                        '<td class="text-end text-nowrap">' + (Number(fila.Vencida) > 0 ? SGTL.escapar(SGTL.monto(fila.Vencida)) : '—') + '</td>' +
                        '<td class="text-end text-nowrap">' + (Number(fila.PorVencer) > 0 ? SGTL.escapar(SGTL.monto(fila.PorVencer)) : '—') + '</td></tr>';
                }).join('');
            }
        }
        if (!nodo('calor-deuda')) return;
        if (!filas.length) { aviso('calor-deuda', 'Ningún cliente tiene deuda pendiente.'); return; }
        var tramos = [
            { campo: 'PorVencer', corto: 'Al día', largo: 'al día (todavía no venció)' },
            { campo: 'Vencida1a30', corto: '1 a 30 días', largo: 'vencido hace 1 a 30 días' },
            { campo: 'Vencida31a60', corto: '31 a 60 días', largo: 'vencido hace 31 a 60 días' },
            { campo: 'Vencida61a90', corto: '61 a 90 días', largo: 'vencido hace 61 a 90 días' },
            { campo: 'VencidaMas90', corto: 'Más de 90 días', largo: 'vencido hace más de 90 días' }
        ];
        var mapas = filas.map(function (fila) {
            return { nombre: texto(fila.Cliente) || 'Sin nombre', valores: tramos.map(function (tramo) { return Number(fila[tramo.campo]) || 0; }) };
        });
        if (mapas.length > 8) {
            var resto = mapas.splice(7);
            mapas.push({ nombre: 'Otros (' + resto.length + ')', valores: sumarListas(resto, 'valores', tramos.length) });
        }
        mapaCalor(nodo('calor-deuda'), {
            encabezado: 'Cliente', columnas: tramos, filas: mapas, sinDato: 'Nada', formato: montoCompacto,
            total: function (valor) { return SGTL.monto(valor); },
            globo: function (fila, indice, valor) { return fila.nombre + ' · ' + tramos[indice].largo + ': ' + (valor ? SGTL.monto(valor) : 'nada'); },
            nota: 'Lo que falta cobrar de facturas y notas de débito, según cuánto hace que venció.'
        });
    }
    function mostrarActivos(idTexto, idBarra, lista, estado) {
        var textoDestino = nodo(idTexto);
        var barra = nodo(idBarra);
        if (!textoDestino && !barra) return;
        var total = (lista || []).length;
        var activos = (lista || []).filter(function (item) { return String(item[estado] || '').toLowerCase() === 'activo'; }).length;
        if (textoDestino) textoDestino.textContent = formatoEntero.format(activos);
        var detalle = nodo(idTexto + '-detalle');
        if (detalle) detalle.textContent = total ? activos + ' de ' + total : 'No hay registros';
        if (barra) barra.style.width = (total ? Math.round(activos / total * 100) : 0) + '%';
    }
    function mostrarItv(camiones) {
        var cont = nodo('itv-camiones');
        if (!cont) return;
        var hoy = inicioDia(new Date());
        var avisos = (camiones || []).filter(function (camion) { return String(camion.EstadoCamion || '').toLowerCase() === 'activo'; })
            .map(function (camion) {
                var hecha = leerFechaApi(camion.FechaITV);
                if (!hecha) return null;
                var vence = sumarMeses(hecha, 12);
                return { dominio: texto(camion.Dominio) || 'Sin dominio', vence: vence, dias: diasEntre(hoy, vence) };
            }).filter(Boolean).filter(function (item) { return item.dias <= 30; })
            .sort(function (a, b) { return a.vence - b.vence; });
        if (!avisos.length) {
            cont.innerHTML = '<div class="text-muted text-center py-4">Ninguna ITV vence en los próximos 30 días.</div>';
            return;
        }
        cont.innerHTML = '<div class="small text-muted px-3 py-2">Hoy · ' + avisos.length + (avisos.length === 1 ? ' camión' : ' camiones') + '</div>' +
            avisos.map(function (item) {
                var cuando = item.dias < 0 ? 'Vencida' : (item.dias === 0 ? 'Vence hoy' : 'Vence en ' + item.dias + (item.dias === 1 ? ' día' : ' días'));
                return '<div class="list-group-item d-flex justify-content-between align-items-center gap-2"><span>' + SGTL.escapar(item.dominio) + '</span><span class="' +
                    (item.dias < 0 ? 'text-danger' : 'text-warning') + '">' + cuando + '</span></div>';
            }).join('');
    }
    function cuentaClave(viajes, clave) {
        var cuenta = { viajes: 0, entregado: 0, parcial: 0, rechazo: 0, pendiente: 0, km: 0 };
        viajes.forEach(function (viaje) {
            if (viaje._clave !== clave) return;
            cuenta.viajes++;
            if (viaje._grupo === 'entregado' || viaje._grupo === 'parcial' || viaje._grupo === 'rechazo') cuenta.entregado++;
            if (viaje._grupo === 'parcial') cuenta.parcial++;
            if (viaje._grupo === 'rechazo') cuenta.rechazo++;
            if (viaje._grupo === 'pendiente') cuenta.pendiente++;
            cuenta.km += viaje._km;
        });
        return cuenta;
    }
    function variacionCorta(actual, anterior) {
        if (!anterior) return '—';
        var cambio = Math.round((actual - anterior) / anterior * 100);
        if (cambio === 0) return '0 %';
        return (cambio > 0 ? '+' : '−') + Math.abs(cambio).toLocaleString('es-AR') + ' %';
    }
    function mostrarUltimos(viajes) {
        var cuerpo = nodo('ultimos-viajes');
        if (!cuerpo) return;
        var ahora = new Date();
        var filas = viajes.filter(function (viaje) { return viaje._fecha <= ahora; })
            .sort(function (a, b) { return b._fecha - a._fecha || b.Viaje_ID - a.Viaje_ID; }).slice(0, 8);
        if (!filas.length) {
            cuerpo.innerHTML = '<tr><td colspan="5" class="text-center text-muted py-4">No hay viajes en el período.</td></tr>';
            return;
        }
        cuerpo.innerHTML = filas.map(function (viaje) {
            return '<tr><td class="text-center text-nowrap">' + SGTL.escapar(SGTL.fecha(viaje._fecha)) + '</td><td>' +
                SGTL.escapar(texto(viaje.Origen) || 'Sin origen') + ' → ' + SGTL.escapar(texto(viaje.Destino) || 'Sin destino') +
                '<small class="d-block text-muted">' + SGTL.escapar(texto(viaje.Cliente) || 'Sin cliente') + '</small></td>' +
                '<td class="text-end text-nowrap">' + (viaje._km ? SGTL.escapar(SGTL.km(viaje._km)) : '—') + '</td>' +
                '<td class="text-center">' + SGTL.estadoViaje(viaje.Estado) + '</td>' +
                '<td class="text-center">' + SGTL.botonFila('ver', { id: viaje.Viaje_ID }) + '</td></tr>';
        }).join('');
    }
    function mostrarProximos(viajes) {
        var cont = nodo('proximos-viajes');
        if (!cont) return;
        var hoy = inicioDia(new Date());
        var lista = viajes.filter(function (viaje) { return viaje._fecha >= hoy && viaje._grupo === 'pendiente'; })
            .sort(function (a, b) { return a._fecha - b._fecha || a.Viaje_ID - b.Viaje_ID; }).slice(0, 8);
        if (!lista.length) {
            cont.innerHTML = '<div class="text-muted text-center py-4">No hay viajes programados.</div>';
            return;
        }
        cont.innerHTML = lista.map(function (viaje) {
            var extra = [texto(viaje.Cliente), texto(viaje.Dominio), texto(viaje.Chofer)].filter(Boolean).join(' · ');
            return '<div class="list-group-item"><div class="d-flex justify-content-between gap-2"><strong>' + SGTL.escapar(SGTL.fecha(viaje._fecha, { hora: true })) + '</strong>' +
                SGTL.estadoViaje(viaje.Estado) + '</div><div>' + SGTL.escapar(texto(viaje.Origen) || 'Sin origen') + ' → ' + SGTL.escapar(texto(viaje.Destino) || 'Sin destino') +
                '</div><small class="text-muted">' + SGTL.escapar(extra) + '</small></div>';
        }).join('');
    }
    function mostrarComparativa(viajes, anteriores, columnas) {
        var cuerpo = nodo('comparativa-meses');
        if (!cuerpo || !columnas.length) return;
        titulo('titulo-comparativa', periodo.porSemana ? 'Comparativa por semana' : 'Comparativa por mes');
        var columna = nodo('comparativa-columna');
        if (columna) columna.textContent = periodo.porSemana ? 'Semana' : 'Mes';
        var previa = periodo.porSemana ? sumarDias(columnas[0].inicio, -7) : new Date(columnas[0].inicio.getFullYear(), columnas[0].inicio.getMonth() - 1, 1);
        var cuentas = columnas.map(function (grupo) { return cuentaClave(viajes, grupo.clave); });
        var base = [cuentaClave(anteriores, SGTL.fechaISO(previa))].concat(cuentas);
        if (!cuentas.some(function (cuenta) { return cuenta.viajes; })) {
            cuerpo.innerHTML = '<tr><td colspan="8" class="text-center text-muted py-4">No hay viajes en el período.</td></tr>';
            return;
        }
        var total = { viajes: 0, entregado: 0, parcial: 0, rechazo: 0, pendiente: 0, km: 0 };
        cuentas.forEach(function (cuenta) {
            total.viajes += cuenta.viajes;
            total.entregado += cuenta.entregado;
            total.parcial += cuenta.parcial;
            total.rechazo += cuenta.rechazo;
            total.pendiente += cuenta.pendiente;
            total.km += cuenta.km;
        });
        cuerpo.innerHTML = columnas.map(function (grupo, indice) {
            var cuenta = cuentas[indice];
            var antes = base[indice];
            return '<tr><td class="text-nowrap">' + SGTL.escapar(grupo.largo) + '</td><td class="text-end">' + formatoEntero.format(cuenta.viajes) + '</td><td class="text-end">' +
                variacionCorta(cuenta.viajes, antes.viajes) + '</td><td class="text-end">' + formatoEntero.format(cuenta.entregado) + '</td><td class="text-end">' +
                formatoEntero.format(cuenta.parcial) + '</td><td class="text-end">' + formatoEntero.format(cuenta.rechazo) + '</td><td class="text-end">' +
                formatoEntero.format(cuenta.pendiente) + '</td><td class="text-end text-nowrap">' + SGTL.escapar(SGTL.km(cuenta.km)) + '</td></tr>';
        }).join('') + '<tr class="fw-bold"><td class="text-nowrap">Total del período</td><td class="text-end">' + formatoEntero.format(total.viajes) +
            '</td><td class="text-end"></td><td class="text-end">' + formatoEntero.format(total.entregado) + '</td><td class="text-end">' + formatoEntero.format(total.parcial) +
            '</td><td class="text-end">' + formatoEntero.format(total.rechazo) + '</td><td class="text-end">' + formatoEntero.format(total.pendiente) +
            '</td><td class="text-end text-nowrap">' + SGTL.escapar(SGTL.km(total.km)) + '</td></tr>';
    }
    var graficos = {};
    var graficosPendientes = {};
    function vaciarGrafico(id, mensaje) {
        if (graficos[id]) { graficos[id].destroy(); delete graficos[id]; }
        delete graficosPendientes[id];
        aviso(id, mensaje);
    }
    function pintarGrafico(id, opciones) {
        var cont = nodo(id);
        if (!cont || !window.ApexCharts) return;
        if (!cont.offsetWidth) { graficosPendientes[id] = opciones; return; }
        delete graficosPendientes[id];
        try {
            if (graficos[id]) graficos[id].destroy();
            cont.innerHTML = '';
            Object.assign(opciones.chart, { height: altoLibre(cont), parentHeightOffset: 0 });
            graficos[id] = new ApexCharts(cont, opciones);
            graficos[id].render();
        } catch (error) {
            if (graficos[id]) { try { graficos[id].destroy(); } catch (ignorar) { } delete graficos[id]; }
            aviso(id, 'No se pudo dibujar el gráfico.');
        }
    }
    function alMostrar() {
        Object.keys(graficosPendientes).forEach(function (id) {
            if (id === 'clientes-mes') mostrarClientesMes(graficosPendientes[id].viajes, graficosPendientes[id].columnas);
            else pintarGrafico(id, graficosPendientes[id]);
        });
        SGTLMapasTableros.alMostrar();
    }
    function altoLibre(cont) {
        var tarjeta = cont.closest('.grid-stack-item .card, .dash-tablero-ampliado');
        var alto = 280;

        if (tarjeta) {
            var cuerpo = getComputedStyle(cont.closest('.card-body'));
            var auxiliares = {
                'grafico-recorridos-ingreso': ['recorridos-ingreso-nota'],
                'grafico-pendiente-facturar': ['pendiente-facturar-nota', 'pendiente-facturar-detalle'],
                'grafico-del-viaje-cobro': ['del-viaje-cobro-nota', 'del-viaje-cobro-detalle']
            };

            var espacio = (auxiliares[cont.id] || []).reduce(function (total, id) {
                var elemento = nodo(id);
                return total + (elemento
                    ? elemento.offsetHeight + parseFloat(getComputedStyle(elemento).marginTop)
                    : 0);
            }, 0);

            alto = tarjeta.clientHeight - tarjeta.querySelector('.card-header').offsetHeight -
                parseFloat(cuerpo.paddingTop) - parseFloat(cuerpo.paddingBottom) - espacio;
        }

        return cont.id === 'grafico-pendiente-facturar' || cont.id === 'grafico-del-viaje-cobro'
            ? Math.max(alto, (Number(cont.dataset.filas) || 0) * 30 + 90)
            : Math.max(140, alto);
    }
    function baseGrafico(tipo) {
        return {
            chart: { type: tipo || 'bar', height: 280, toolbar: { show: false }, fontFamily: 'inherit' },
            dataLabels: { enabled: false },
            legend: { show: false },
            grid: { strokeDashArray: 0 }
        };
    }
    var graficosClientes = [];
    function limpiarClientesMes() {
        graficosClientes.forEach(function (grafico) { try { grafico.destroy(); } catch (ignorar) { } });
        graficosClientes = [];
    }
    function mostrarClientesMes(viajes, columnas) {
        var cont = nodo('clientes-mes');
        if (!cont) return;
        titulo('titulo-clientesmes', periodo.porSemana ? 'Viajes por cliente, semana y resultado' : 'Viajes por cliente, mes y resultado');
        if (!cont.offsetWidth) {
            graficosPendientes['clientes-mes'] = { viajes: viajes, columnas: columnas };
            return;
        }
        delete graficosPendientes['clientes-mes'];
        if (!viajes.length) { limpiarClientesMes(); aviso('clientes-mes', 'No hay viajes en el período.'); return; }
        var porCliente = {};
        viajes.forEach(function (viaje) {
            var indice = -1;
            columnas.forEach(function (columna, i) { if (columna.clave === viaje._clave) indice = i; });
            if (indice < 0) return;
            var id = viaje.ClienteID || 0;
            var fila = porCliente[id] || (porCliente[id] = {
                nombre: texto(viaje.Cliente) || 'Sin cliente',
                viajes: 0,
                columnas: columnas.map(function () { return { entregado: 0, parcial: 0, rechazo: 0, pendiente: 0 }; })
            });
            fila.viajes++;
            if (fila.columnas[indice][viaje._grupo] !== undefined) fila.columnas[indice][viaje._grupo]++;
        });
        var clientes = Object.keys(porCliente).map(function (clave) { return porCliente[clave]; })
            .sort(function (a, b) { return b.viajes - a.viajes || a.nombre.localeCompare(b.nombre, 'es'); });
        if (clientes.length > 7) {
            var resto = clientes.splice(6);
            var otros = {
                nombre: 'Otros (' + resto.length + ')',
                viajes: 0,
                columnas: columnas.map(function () { return { entregado: 0, parcial: 0, rechazo: 0, pendiente: 0 }; })
            };
            resto.forEach(function (fila) {
                otros.viajes += fila.viajes;
                fila.columnas.forEach(function (celda, i) {
                    otros.columnas[i].entregado += celda.entregado;
                    otros.columnas[i].parcial += celda.parcial;
                    otros.columnas[i].rechazo += celda.rechazo;
                    otros.columnas[i].pendiente += celda.pendiente;
                });
            });
            clientes.push(otros);
        }
        var maximo = 1;
        clientes.forEach(function (fila) {
            fila.columnas.forEach(function (celda) {
                var sumaCelda = celda.entregado + celda.parcial + celda.rechazo + celda.pendiente;
                if (sumaCelda > maximo) maximo = sumaCelda;
            });
        });
        limpiarClientesMes();
        cont.innerHTML = '';
        var categorias = columnas.map(function (columna) { return columna.corto; });
        clientes.forEach(function (fila, orden) {
            var bloque = document.createElement('div');
            bloque.className = 'mb-3';
            var rotulo = document.createElement('div');
            rotulo.className = 'small fw-semibold mb-1';
            rotulo.textContent = fila.nombre;
            var lienzo = document.createElement('div');
            bloque.appendChild(rotulo);
            bloque.appendChild(lienzo);
            cont.appendChild(bloque);
            var grafico = new ApexCharts(lienzo, Object.assign(baseGrafico('bar'), {
                chart: { type: 'bar', height: 140, stacked: true, toolbar: { show: false }, fontFamily: 'inherit' },
                series: [
                    { name: 'Entregado', data: fila.columnas.map(function (c) { return c.entregado; }) },
                    { name: 'Parcial', data: fila.columnas.map(function (c) { return c.parcial; }) },
                    { name: 'Con rechazo', data: fila.columnas.map(function (c) { return c.rechazo; }) },
                    { name: 'Pendiente', data: fila.columnas.map(function (c) { return c.pendiente; }) }
                ],
                colors: ['#198754', '#e6a700', '#dc3545', '#a3aab1'],
                xaxis: { categories: categorias },
                yaxis: { max: maximo, tickAmount: 2 },
                legend: { show: orden === 0, position: 'top' },
                tooltip: { shared: true, intersect: false, y: { formatter: function (valor) { return cantidadViajes(valor); } } }
            }));
            grafico.render();
            graficosClientes.push(grafico);
        });
    }
    function limpiarPendienteFacturar(mensaje) {
        vaciarGrafico('grafico-pendiente-facturar', mensaje);
        titulo('pendiente-facturar-nota', '');
        var detalle = nodo('pendiente-facturar-detalle');
        if (detalle) detalle.innerHTML = '';
    }

    function mostrarPendienteFacturar(datos) {
        var id = 'grafico-pendiente-facturar';
        if (!visible(id)) return;
        limpiarPendienteFacturar('Cargando…');
        var filas = (Array.isArray(datos) ? datos : []).slice();
        nodo(id).dataset.filas = String(filas.length);

        function totalDe(fila) {
            return (Number(fila.SinProforma) || 0) + (Number(fila.EnProforma) || 0);
        }

        filas.sort(function (a, b) {
            return totalDe(b) - totalDe(a) ||
                texto(a.Cliente).localeCompare(texto(b.Cliente), 'es');
        });

        if (!filas.length) {
            vaciarGrafico(id, 'Ningún cliente tiene viajes pendientes de facturar.');
            return;
        }

        var tramos = [
            {
                nombre: 'Sin proforma',
                importe: 'SinProforma',
                viajes: 'ViajesSinProforma',
                dias: 'DiasSinProforma'
            },
            {
                nombre: 'En proforma sin emitir',
                importe: 'EnProforma',
                viajes: 'ViajesEnProforma',
                dias: 'DiasEnProforma'
            }
        ];

        function antiguedadDe(dias) {
            return dias == null ? 'Sin fecha de finalización'
                : 'Más viejo: hace ' + formatoEntero.format(dias) +
                (dias === 1 ? ' día' : ' días');
        }

        function detalleTramo(fila, tramo) {
            if (!fila[tramo.viajes]) {
                return '<span class="text-muted">Sin viajes</span>';
            }
            var monto = fila[tramo.importe] > 0
                ? SGTL.monto(fila[tramo.importe])
                : 'Sin importe calculado';
            return SGTL.escapar(monto) + '<small class="d-block text-muted">' +
                SGTL.escapar(cantidadViajes(fila[tramo.viajes])) + ' · ' +
                SGTL.escapar(antiguedadDe(fila[tramo.dias])) + '</small>';
        }

        var detalle = nodo('pendiente-facturar-detalle');
        if (detalle) {
            detalle.innerHTML = '<details><summary class="small">Ver cantidades y antigüedad por cliente</summary>' +
                '<div class="table-responsive mt-2"><table class="table table-sm align-middle mb-0">' +
                '<thead><tr><th scope="col">Cliente</th><th scope="col">Sin proforma</th>' +
                '<th scope="col">En proforma sin emitir</th>' +
                '<th scope="col" class="text-end">Viajes sin importe válido</th></tr></thead>' +
                '<tbody></tbody></table></div></details>';

            SGTL.tabla.llenar(detalle.querySelector('tbody'), filas.map(function (fila) {
                return '<tr><td>' + SGTL.escapar(fila.Cliente) + '</td>' +
                    '<td>' + detalleTramo(fila, tramos[0]) + '</td>' +
                    '<td>' + detalleTramo(fila, tramos[1]) + '</td>' +
                    '<td class="text-end">' + formatoEntero.format(fila.ViajesSinImporte) + '</td></tr>';
            }).join(''));
        }

        var importe = suma(filas.map(totalDe));
        var cantidad = suma(filas.map(function (fila) {
            return fila.ViajesSinProforma + fila.ViajesEnProforma;
        }));
        var sinImporte = suma(filas.map(function (fila) {
            return fila.ViajesSinImporte;
        }));

        titulo('pendiente-facturar-nota', 'Hoy · ' + cantidadViajes(cantidad) +
            ' · Importe calculado: ' + SGTL.monto(importe) + '.' +
            (sinImporte ? ' Hay ' + cantidadViajes(sinImporte) + ' sin importe válido.' : ''));

        if (!(importe > 0)) {
            vaciarGrafico(id, 'Hay viajes pendientes, pero todavía no tienen un importe válido para graficar.');
            return;
        }
        if (!window.ApexCharts) {
            vaciarGrafico(id, 'No se pudo cargar el gráfico. Recargá la página.');
            return;
        }

        var opciones = baseGrafico('bar');
        opciones.chart.stacked = true;

        pintarGrafico(id, Object.assign(opciones, {
            series: tramos.map(function (tramo) {
                return {
                    name: tramo.nombre,
                    data: filas.map(function (fila) {
                        return Number(fila[tramo.importe]) || 0;
                    })
                };
            }),
            colors: ['#435ebe', '#ffc107'],
            plotOptions: {
                bar: { horizontal: true, borderRadius: 3 }
            },
            xaxis: {
                categories: filas.map(function (fila) {
                    return texto(fila.Cliente) || 'Sin nombre';
                }),
                labels: { formatter: montoCompacto }
            },
            yaxis: { labels: { maxWidth: 180 } },
            legend: {
                show: true,
                position: 'top',
                horizontalAlign: 'left'
            },
            tooltip: {
                shared: false,
                intersect: true,
                custom: function (opcionesGlobo) {
                    var fila = filas[opcionesGlobo.dataPointIndex];
                    var tramo = tramos[opcionesGlobo.seriesIndex];
                    if (!fila || !tramo) return '';
                    return '<div class="p-2"><strong>' + SGTL.escapar(fila.Cliente) + '</strong>' +
                        '<div>' + SGTL.escapar(tramo.nombre) + '</div>' +
                        '<div>' + SGTL.escapar(SGTL.monto(fila[tramo.importe])) + '</div>' +
                        '<div>' + SGTL.escapar(cantidadViajes(fila[tramo.viajes])) + '</div>' +
                        '<div>' + SGTL.escapar(antiguedadDe(fila[tramo.dias])) + '</div></div>';
                }
            }
        }));
    }
    function limpiarDelViajeCobro(mensaje) {
        vaciarGrafico('grafico-del-viaje-cobro', mensaje);
        titulo('del-viaje-cobro-nota', '');
        var detalle = nodo('del-viaje-cobro-detalle');
        if (detalle) detalle.innerHTML = '';
    }

    function mostrarDelViajeCobro(datos) {
        var id = 'grafico-del-viaje-cobro';
        if (!visible(id)) return;
        limpiarDelViajeCobro('Cargando…');
        var filas = (Array.isArray(datos) ? datos : []).slice();

        function total(fila) {
            return (Number(fila.DiasFacturar) || 0) + (Number(fila.DiasCobrar) || 0);
        }

        function dias(valor) {
            return valor == null ? 'Sin datos' : formatoUnDecimal.format(valor) + ' días';
        }

        filas.sort(function (a, b) {
            return total(b) - total(a) || texto(a.Cliente).localeCompare(texto(b.Cliente), 'es');
        });

        if (!filas.length) {
            vaciarGrafico(id, 'No hay comprobantes emitidos con viajes en el período.');
            return;
        }

        titulo('del-viaje-cobro-nota', 'Comprobantes emitidos en el período. Promedios solo sobre los cancelados con fechas válidas. ' +
            'Cada comprobante pesa igual; si incluye varios viajes, se promedian sus días. ' +
            'La cancelación puede incluir notas de crédito y otros créditos, además de recibos.');

        var detalle = nodo('del-viaje-cobro-detalle');
        if (detalle) {
            detalle.innerHTML = '<details><summary class="small">Ver días y comprobantes por cliente</summary>' +
                '<div class="table-responsive mt-2"><table class="table table-sm align-middle mb-0">' +
                '<thead><tr><th scope="col">Cliente</th><th scope="col">Viaje → factura</th>' +
                '<th scope="col">Factura → cancelación</th><th scope="col">En cálculo</th>' +
                '<th scope="col">Pendientes</th><th scope="col">Sin fechas</th>' +
                '<th scope="col">Sin importe válido</th><th scope="col">Con créditos</th></tr></thead>' +
                '<tbody></tbody></table></div>' +
                '<p class="small text-muted mt-2 mb-0">Sin fechas: cancelados con fechas faltantes o inconsistentes. ' +
                'Con créditos: incluidos en el cálculo que tienen aplicaciones distintas de recibos.</p></details>';

            SGTL.tabla.llenar(detalle.querySelector('tbody'), filas.map(function (fila) {
                return '<tr><td>' + SGTL.escapar(fila.Cliente) + '</td><td class="text-nowrap">' +
                    SGTL.escapar(dias(fila.DiasFacturar)) + '</td><td class="text-nowrap">' +
                    SGTL.escapar(dias(fila.DiasCobrar)) + '</td>' +
                    ['Muestra', 'Pendientes', 'SinFechas', 'SinImporte', 'ConCreditos'].map(function (campo) {
                        return '<td class="text-end">' + formatoEntero.format(fila[campo]) + '</td>';
                    }).join('') + '</tr>';
            }).join(''));
        }

        var medidas = filas.filter(function (fila) {
            return fila.Muestra > 0 && fila.DiasFacturar != null && fila.DiasCobrar != null;
        });

        nodo(id).dataset.filas = String(medidas.length);

        if (!medidas.length) {
            vaciarGrafico(id, 'Todavía no hay comprobantes cancelados con todas las fechas válidas. Consultá el detalle por cliente.');
            return;
        }

        if (!medidas.some(function (fila) { return total(fila) > 0; })) {
            vaciarGrafico(id, 'Los comprobantes medidos tienen demoras de 0 días. Consultá el detalle por cliente.');
            return;
        }

        if (!window.ApexCharts) {
            vaciarGrafico(id, 'No se pudo cargar el gráfico. Recargá la página.');
            return;
        }

        var tramos = [
            { nombre: 'Viaje → factura', campo: 'DiasFacturar' },
            { nombre: 'Factura → cancelación', campo: 'DiasCobrar' }
        ];

        var opciones = baseGrafico('bar');
        opciones.chart.stacked = true;

        pintarGrafico(id, Object.assign(opciones, {
            series: tramos.map(function (tramo) {
                return {
                    name: tramo.nombre,
                    data: medidas.map(function (fila) {
                        return Number(fila[tramo.campo]);
                    })
                };
            }),
            colors: ['#435ebe', '#198754'],
            plotOptions: {
                bar: { horizontal: true, borderRadius: 3 }
            },
            xaxis: {
                categories: medidas.map(function (fila) {
                    return texto(fila.Cliente) || 'Sin nombre';
                }),
                title: { text: 'Días promedio' },
                labels: {
                    formatter: function (valor) {
                        return formatoUnDecimal.format(valor);
                    }
                }
            },
            yaxis: { labels: { maxWidth: 180 } },
            legend: {
                show: true,
                position: 'top',
                horizontalAlign: 'left'
            },
            tooltip: {
                shared: false,
                intersect: true,
                custom: function (opcionesGlobo) {
                    var fila = medidas[opcionesGlobo.dataPointIndex];
                    var tramo = tramos[opcionesGlobo.seriesIndex];
                    if (!fila || !tramo) return '';

                    return '<div class="p-2"><strong>' + SGTL.escapar(fila.Cliente) + '</strong>' +
                        '<div>' + SGTL.escapar(tramo.nombre + ': ' + dias(fila[tramo.campo])) + '</div>' +
                        '<div>' + formatoEntero.format(fila.Muestra) + ' en cálculo de ' + formatoEntero.format(fila.Comprobantes) + ' comprobantes</div>' +
                        '<div>' + formatoEntero.format(fila.Pendientes) + ' pendientes</div>' +
                        '<div>' + formatoEntero.format(fila.SinFechas) + ' cancelados sin fechas válidas</div>' +
                        '<div>' + formatoEntero.format(fila.SinImporte) + ' sin importe válido</div>' +
                        '<div>' + formatoEntero.format(fila.ConCreditos) + ' en cálculo con créditos distintos de recibos</div></div>';
                }
            }
        }));
    }
    function limpiarEmbudoPresupuestos(mensaje) {
        vaciarGrafico('grafico-embudo-presupuestos', mensaje);
        titulo('embudo-presupuestos-nota', '');
        SGTL.tabla.vacia(nodo('embudo-etapas'), 3, mensaje);
        SGTL.tabla.vacia(nodo('embudo-clientes'), 4, mensaje);
        SGTL.tabla.vacia(nodo('embudo-pendientes'), 5, mensaje);
    }

    function mostrarEmbudoPresupuestos(datos) {
        var id = 'grafico-embudo-presupuestos';
        if (!visible(id)) return;
        limpiarEmbudoPresupuestos('Cargando…');

        var filas = Array.isArray(datos) ? datos : [];
        if (!filas.length) {
            limpiarEmbudoPresupuestos('No hay presupuestos creados en el período.');
            return;
        }

        var aceptados = filas.filter(function (fila) {
            return fila.Estado === 'Aceptado';
        });
        var conViaje = aceptados.filter(function (fila) {
            return fila.ConViaje;
        });
        var facturados = conViaje.filter(function (fila) {
            return fila.Facturado;
        });
        var rechazados = filas.filter(function (fila) {
            return fila.Estado === 'Rechazado';
        }).length;

        var etapas = [
            { nombre: 'Creados', cantidad: filas.length },
            { nombre: 'Aceptados', cantidad: aceptados.length },
            { nombre: 'Con viaje', cantidad: conViaje.length },
            { nombre: 'Con viaje facturado', cantidad: facturados.length }
        ];

        function porcentaje(cantidad, base) {
            return base ? formatoUnDecimal.format(cantidad * 100 / base) + ' %' : '—';
        }

        function conversion(indice) {
            return porcentaje(
                etapas[indice].cantidad,
                etapas[indice ? indice - 1 : 0].cantidad
            );
        }

        titulo('embudo-presupuestos-nota',
            'Estado actual de los presupuestos creados en el período. Cada etapa requiere la anterior. ' +
            'Los viajes cancelados cuentan en “Con viaje”, pero no en “Con viaje facturado”. ' +
            formatoEntero.format(rechazados) +
            (rechazados === 1 ? ' rechazado.' : ' rechazados.'));

        SGTL.tabla.llenar(nodo('embudo-etapas'), etapas.map(function (etapa, indice) {
            return '<tr><td>' + SGTL.escapar(etapa.nombre) +
                '</td><td class="text-end">' + formatoEntero.format(etapa.cantidad) +
                '</td><td class="text-end">' + conversion(indice) + '</td></tr>';
        }).join(''));

        var grupos = Object.create(null);
        filas.forEach(function (fila) {
            var nombre = texto(fila.Cliente) || 'Sin cliente';
            var clave = fila.ClienteID > 0 ? 'id:' + fila.ClienteID : 'nombre:' + nombre;
            var cliente = grupos[clave] || (grupos[clave] = {
                nombre: nombre,
                total: 0,
                aceptados: 0
            });
            cliente.total++;
            if (fila.Estado === 'Aceptado') cliente.aceptados++;
        });

        var clientes = Object.keys(grupos).map(function (clave) {
            return grupos[clave];
        });
        clientes.sort(function (a, b) {
            return b.total - a.total || a.nombre.localeCompare(b.nombre, 'es');
        });

        SGTL.tabla.llenar(nodo('embudo-clientes'), clientes.map(function (cliente) {
            return '<tr><td>' + SGTL.escapar(cliente.nombre) +
                '</td><td class="text-end">' + formatoEntero.format(cliente.total) +
                '</td><td class="text-end">' + formatoEntero.format(cliente.aceptados) +
                '</td><td class="text-end">' +
                porcentaje(cliente.aceptados, cliente.total) + '</td></tr>';
        }).join(''));

        var pendientes = filas.filter(function (fila) {
            return fila.Estado === 'Pendiente' && fila.DiasPendiente > 7;
        });
        pendientes.sort(function (a, b) {
            return b.DiasPendiente - a.DiasPendiente ||
                a.PresupuestoID - b.PresupuestoID;
        });

        var cuerpo = nodo('embudo-pendientes');
        if (!pendientes.length) {
            SGTL.tabla.vacia(cuerpo, 5, 'No hay pendientes de más de 7 días en el período.');
        } else {
            SGTL.tabla.llenar(cuerpo, pendientes.map(function (fila) {
                return '<tr><td>' + formatoEntero.format(fila.PresupuestoID) +
                    '</td><td>' + SGTL.escapar(fila.Cliente) +
                    '</td><td class="text-nowrap">' +
                    SGTL.escapar(SGTL.fecha(fila.FechaAlta)) +
                    '</td><td class="text-end">' +
                    formatoEntero.format(fila.DiasPendiente) +
                    '</td><td class="text-center">' +
                    SGTL.botonFila('ver', {
                        texto: 'Abrir presupuesto ' + fila.PresupuestoID,
                        datos: { presupuesto: fila.PresupuestoID }
                    }) + '</td></tr>';
            }).join(''));
        }

        if (cuerpo) cuerpo.onclick = function (evento) {
            var boton = evento.target.closest('[data-presupuesto]');
            if (boton) {
                window.location.href = 'presupuestos.html?abrir=' +
                    encodeURIComponent(boton.dataset.presupuesto);
            }
        };

        if (!window.ApexCharts) {
            vaciarGrafico(id, 'No se pudo cargar el gráfico. Recargá la página.');
            return;
        }

        var opciones = baseGrafico('bar');
        pintarGrafico(id, Object.assign(opciones, {
            series: [{
                name: 'Presupuestos',
                data: etapas.map(function (etapa) {
                    return etapa.cantidad;
                })
            }],
            colors: ['#435ebe', '#0dcaf0', '#ffc107', '#198754'],
            plotOptions: {
                bar: { horizontal: true, distributed: true, borderRadius: 3 }
            },
            dataLabels: {
                enabled: true,
                formatter: function (valor, opcionesEtiqueta) {
                    return conversion(opcionesEtiqueta.dataPointIndex);
                },
                style: { colors: ['#fff'] },
                background: {
                    enabled: true,
                    foreColor: '#212529',
                    borderWidth: 0,
                    opacity: 1
                }
            },
            xaxis: {
                categories: etapas.map(function (etapa) {
                    return etapa.nombre;
                }),
                min: 0,
                tickAmount: 4,
                labels: {
                    formatter: function (valor) {
                        return formatoEntero.format(valor);
                    }
                }
            },
            yaxis: { labels: { maxWidth: 180 } },
            tooltip: {
                custom: function (opcionesGlobo) {
                    var indice = opcionesGlobo.dataPointIndex;
                    var etapa = etapas[indice];
                    if (!etapa) return '';

                    return '<div class="p-2"><strong>' +
                        SGTL.escapar(etapa.nombre) + '</strong><div>' +
                        formatoEntero.format(etapa.cantidad) +
                        ' presupuestos</div><div>' + conversion(indice) +
                        (indice ? ' del paso anterior' : ' del total creado') +
                        '</div><div>' + formatoEntero.format(rechazados) +
                        (rechazados === 1 ? ' rechazado' : ' rechazados') +
                        ' en el período</div></div>';
                }
            }
        }));
    }
    function mostrarDispersionRecorridos(viajes) {
        var id = 'grafico-recorridos-ingreso';
        if (!visible(id)) return;
        titulo('recorridos-ingreso-nota', '');
        if (!viajes.length) {
            vaciarGrafico(id, 'No hay viajes en el período.');
            return;
        }
        var grupos = Object.create(null);
        viajes.forEach(function (viaje) {
            var importe = Number(viaje.Importe);
            var km = Number(viaje._km);
            if (!isFinite(importe) || !isFinite(km) || importe <= 0 || km <= 0) return;
            var origen = texto(viaje.Origen) || 'Sin origen';
            var destino = texto(viaje.Destino) || 'Sin destino';
            var clave = JSON.stringify([origen, destino]);
            var fila = grupos[clave] || (grupos[clave] = {
                nombre: origen + ' → ' + destino, viajes: 0, centavos: 0, km: 0
            });
            fila.viajes++;
            fila.centavos += Math.round(importe * 100);
            fila.km += km;
        });
        var recorridos = Object.keys(grupos).map(function (clave) { return grupos[clave]; })
            .sort(function (a, b) {
                return b.centavos - a.centavos || a.nombre.localeCompare(b.nombre, 'es');
            });
        if (!recorridos.length) {
            vaciarGrafico(id, 'No hay viajes con importe y km mayores que cero en el período.');
            return;
        }
        if (!window.ApexCharts) {
            vaciarGrafico(id, 'No se pudo cargar el gráfico. Recargá la página.');
            return;
        }

        var totalViajes = suma(recorridos.map(function (fila) { return fila.viajes; }));
        var totalImporte = suma(recorridos.map(function (fila) { return fila.centavos; })) / 100;
        var totalKm = suma(recorridos.map(function (fila) { return fila.km; }));
        var promedioViajes = totalViajes / recorridos.length;
        var textoPromedioViajes = formatoUnDecimal.format(promedioViajes);
        var promedioKm = totalImporte / totalKm;
        var visibles = recorridos.slice(0, 15);
        var puntos = visibles.map(function (fila) {
            return { x: fila.viajes, y: fila.centavos / 100 / fila.km, z: fila.centavos / 100 };
        });
        var maxX = Math.max(2, Math.ceil(Math.max(
            promedioViajes,
            Math.max.apply(null, puntos.map(function (p) { return p.x; }))
        ) * 1.15));
        var maxY = Math.max(
            promedioKm,
            Math.max.apply(null, puntos.map(function (p) { return p.y; }))
        ) * 1.15;

        titulo('recorridos-ingreso-nota',
            (recorridos.length > 15
                ? 'Se muestran los 15 recorridos de mayor importe de ' + recorridos.length + '. '
                : '') +
            'Tamaño según el importe total. Las líneas toman todos los recorridos con importe y km mayores que cero.');

        pintarGrafico(id, Object.assign(baseGrafico('bubble'), {
            series: [{ name: 'Recorridos', data: puntos }],
            colors: ['#435ebe'],
            fill: { opacity: 0.65 },
            plotOptions: {
                bubble: { minBubbleRadius: 5, maxBubbleRadius: 32 }
            },
            xaxis: {
                type: 'numeric',
                min: 0,
                max: maxX,
                tickAmount: Math.min(maxX, 6),
                decimalsInFloat: 0,
                title: { text: 'Viajes' },
                labels: { formatter: kmTexto }
            },
            yaxis: {
                min: 0,
                max: maxY,
                title: { text: '$ por km' },
                labels: { formatter: montoCompacto }
            },
            annotations: {
                xaxis: [{
                    x: promedioViajes,
                    borderColor: '#6c757d',
                    label: {
                        text: 'Promedio: ' + textoPromedioViajes +
                            (textoPromedioViajes === '1' ? ' viaje' : ' viajes'),
                        orientation: 'horizontal',
                        position: 'bottom'
                    }
                }],
                yaxis: [{
                    y: promedioKm,
                    borderColor: '#6c757d',
                    label: {
                        text: 'Promedio: ' + SGTL.monto(promedioKm) + ' por km'
                    }
                }]
            },
            tooltip: {
                shared: false,
                intersect: true,
                custom: function (opciones) {
                    var fila = visibles[opciones.dataPointIndex];
                    if (!fila) return '';
                    return '<div class="p-2"><strong>' + SGTL.escapar(fila.nombre) + '</strong>' +
                        '<div>' + SGTL.escapar(cantidadViajes(fila.viajes)) + '</div>' +
                        '<div>' + SGTL.escapar(SGTL.monto(fila.centavos / 100 / fila.km)) + ' por km</div>' +
                        '<div>Importe: ' + SGTL.escapar(SGTL.monto(fila.centavos / 100)) + '</div>' +
                        '<div>Distancia: ' + SGTL.escapar(SGTL.km(fila.km)) + ' km</div></div>';
                }
            }
        }));
    }
    function mostrarGraficos(viajes, columnas) {
        var semana = periodo.porSemana ? 'semana' : 'mes';
        titulo('titulo-grafico-viajes', 'Viajes por ' + semana);
        titulo('titulo-grafico-km', 'Km por ' + semana);
        var grupos = columnas.map(function (columna) {
            var cuenta = { corto: columna.corto, largo: columna.largo, viajes: 0, entregado: 0, parcial: 0, rechazo: 0, pendiente: 0, km: 0 };
            viajes.forEach(function (viaje) {
                if (viaje._clave !== columna.clave) return;
                cuenta.viajes++;
                if (cuenta[viaje._grupo] !== undefined) cuenta[viaje._grupo]++;
                cuenta.km += viaje._km;
            });
            return cuenta;
        });
        if (!nodo('grafico-viajes')) { /* la tarjeta no está en esta pantalla */ }
        else if (!grupos.some(function (grupo) { return grupo.viajes; })) vaciarGrafico('grafico-viajes', 'No hay viajes en el período.');
        else pintarGrafico('grafico-viajes', Object.assign(baseGrafico('bar'), {
            chart: { type: 'bar', height: 280, stacked: true, toolbar: { show: false }, fontFamily: 'inherit' },
            series: [
                { name: 'Entregado', data: grupos.map(function (grupo) { return grupo.entregado; }) },
                { name: 'Parcial', data: grupos.map(function (grupo) { return grupo.parcial; }) },
                { name: 'Con rechazo', data: grupos.map(function (grupo) { return grupo.rechazo; }) },
                { name: 'Pendiente', data: grupos.map(function (grupo) { return grupo.pendiente; }) }
            ],
            colors: ['#198754', '#e6a700', '#dc3545', '#a3aab1'],
            xaxis: { categories: grupos.map(function (grupo) { return grupo.corto; }) },
            legend: { show: true, position: 'top' },
            tooltip: { shared: true, intersect: false, y: { formatter: function (valor) { return cantidadViajes(valor); } } }
        }));
        if (nodo('grafico-km')) {
            if (!grupos.some(function (grupo) { return grupo.km; })) vaciarGrafico('grafico-km', 'No hay km cargados en el período.');
            else pintarGrafico('grafico-km', Object.assign(baseGrafico('bar'), {
                series: [{ name: 'Km', data: grupos.map(function (grupo) { return Math.round(grupo.km); }) }],
                colors: ['#435ebe'],
                xaxis: { categories: grupos.map(function (grupo) { return grupo.corto; }) },
                tooltip: { y: { formatter: function (valor) { return SGTL.km(valor) + ' km'; } } }
            }));
        }
        [['grafico-camiones', 'CamionID', dominioDe, 'Sin camión'], ['grafico-choferes', 'ChoferID', choferDe, 'Sin chofer']].forEach(function (item) {
            if (!nodo(item[0])) return;
            var gruposReparto = {};
            viajes.forEach(function (viaje) {
                var id = viaje[item[1]] || 0;
                var fila = gruposReparto[id] || (gruposReparto[id] = { nombre: id ? item[2](viaje) : item[3], km: 0 });
                fila.km += viaje._km;
            });
            var filas = Object.keys(gruposReparto).map(function (clave) { return gruposReparto[clave]; })
                .filter(function (fila) { return fila.km > 0; })
                .sort(function (a, b) { return b.km - a.km; });
            if (filas.length > 8) {
                var resto = filas.splice(7);
                filas.push({ nombre: 'Otros (' + resto.length + ')', km: resto.reduce(function (total, fila) { return total + fila.km; }, 0) });
            }
            if (!filas.length) { vaciarGrafico(item[0], 'No hay km cargados en el período.'); return; }
            pintarGrafico(item[0], Object.assign(baseGrafico('bar'), {
                chart: { type: 'bar', height: 280, toolbar: { show: false }, fontFamily: 'inherit' },
                plotOptions: { bar: { horizontal: true, borderRadius: 4 } },
                series: [{ name: 'Km', data: filas.map(function (fila) { return Math.round(fila.km); }) }],
                colors: ['#435ebe'],
                xaxis: { categories: filas.map(function (fila) { return fila.nombre; }) },
                tooltip: { y: { formatter: function (valor) { return SGTL.km(valor) + ' km'; } } }
            }));
        });
    }
    function viajesDe(datos) {
        return (Array.isArray(datos) ? datos : []).map(prepararViaje).filter(function (viaje) { return viaje._fecha; });
    }
    var viajesParaRevisar = [];
    var DIAS_SIN_PROFORMA = 7;
    var MOTIVOS_REVISAR = ['Atrasado', 'Sin salir', 'Sin cerrar', 'Sin proforma', 'Sin evidencia'];
    function motivosRevisar(viaje, ahora, hoy) {
        var motivos = [];
        var directo = viaje.Tipo_Cliente !== 'Con_plataforma';
        var inicio = leerFechaApi(viaje.Fecha_Inicio);
        var fin = leerFechaApi(viaje.Fecha_Fin);
        var entrega = leerFechaApi(viaje.Fecha_Entrega) || fin;
        if (viaje.Estado === 'En_viaje' && fin && fin < ahora) {
            motivos.push({ fecha: fin, estado: 'Atrasado', detalle: 'Llegada prevista ' + SGTL.fecha(fin, { hora: true }) + ' y sigue en viaje' });
        }
        if (viaje.Estado === 'Registrado' && directo && inicio && inicio < hoy) {
            motivos.push({
                fecha: inicio, estado: 'Sin salir',
                detalle: 'Salida prevista ' + SGTL.fecha(inicio, { hora: true }) + ' y sigue registrado'
            });
        }
        if (viaje.Estado === 'Registrado' && !directo && fin && fin < hoy) {
            motivos.push({ fecha: fin, estado: 'Sin cerrar', detalle: 'Terminó el ' + SGTL.fecha(fin) + ': falta marcarlo listo para facturar' });
        }
        if ((viaje.Estado === 'Entregado' || viaje.Estado === 'Listo_para_facturar' || viaje.Estado === 'Sin_carga') && !viaje.EnProforma_ID) {
            var dias = entrega ? diasEntre(entrega, hoy) : 0;
            if (dias > DIAS_SIN_PROFORMA) {
                motivos.push({ fecha: entrega, estado: 'Sin proforma', detalle: SGTL.textoEstadoViaje(viaje.Estado) + ' hace ' + dias + ' días' });
            }
        }
        if (viaje.Estado === 'Entregado' && directo && !viaje.Tiene_Evidencia) {
            motivos.push({ fecha: entrega, estado: 'Sin evidencia', detalle: 'Falta el remito firmado, la foto o el conforme' });
        }
        return motivos;
    }
    function resumenMotivos(filas) {
        var cuenta = {};
        filas.forEach(function (fila) { fila.motivos.forEach(function (motivo) { cuenta[motivo.estado] = (cuenta[motivo.estado] || 0) + 1; }); });
        return MOTIVOS_REVISAR.filter(function (estado) { return cuenta[estado]; })
            .map(function (estado) {
                var texto = estado.toLowerCase();
                if (estado === 'Atrasado' && cuenta[estado] > 1) texto = 'atrasados';
                return cuenta[estado] + ' ' + texto;
            }).join(' · ');
    }
    function filasDe(datos) {
        var lista = datos && (datos.Results || datos.results);
        return Array.isArray(lista) ? lista : [];
    }
    function cargarRevisar() {
        if (!visible('revisar-viajes')) return;
        var ahora = new Date();
        var hoy = inicioDia(ahora);
        var ayer = SGTL.fechaISO(sumarDias(hoy, -1));
        Promise.all([
            pedir('/Viajes/Buscar', { estado: 'En_viaje', pageSize: 0 }),
            pedir('/Viajes/Buscar', { estado: 'Registrado', fechaHasta: ayer, pageSize: 0 }),
            pedir('/Viajes/Buscar', { estado: 'Entregado', pageSize: 0 }),
            pedir('/Viajes/Buscar', { estado: 'Listo_para_facturar', pageSize: 0 }),
            pedir('/Viajes/Buscar', { estado: 'Sin_carga', pageSize: 0 })
        ]).then(function (respuestas) {
            viajesParaRevisar = [];
            var filas = [];
            respuestas.forEach(function (datos) {
                filasDe(datos).forEach(function (viaje) {
                    var motivos = motivosRevisar(viaje, ahora, hoy);
                    if (!motivos.length) return;
                    filas.push({ viaje: viaje, motivos: motivos, orden: MOTIVOS_REVISAR.indexOf(motivos[0].estado), fecha: motivos[0].fecha });
                });
            });
            filas.sort(function (a, b) { return a.orden - b.orden || a.fecha - b.fecha || a.viaje.Viaje_ID - b.viaje.Viaje_ID; });
            viajesParaRevisar = filas.map(function (fila) { return fila.viaje; });
            var resumen = nodo('revisar-resumen');
            if (resumen) {
                resumen.textContent = resumenMotivos(filas);
                resumen.classList.toggle('d-none', !filas.length);
            }
            var cuerpo = nodo('revisar-viajes');
            if (!filas.length) {
                cuerpo.innerHTML = '<tr><td colspan="3" class="text-center text-muted py-4">No hay viajes para revisar.</td></tr>';
                return;
            }
            cuerpo.innerHTML = filas.map(function (fila, indice) {
                var viaje = fila.viaje;
                var recorrido = SGTL.escapar(viaje.Origen) + ' → ' + SGTL.escapar(viaje.Destino);
                var referencia = 'N° ' + SGTL.escapar(viaje.Viaje_ID) + ' · ' + SGTL.escapar(viaje.Cliente);
                return '<tr data-revisar="' + indice + '"><td>' + fila.motivos.map(function (motivo) {
                    return '<div>' + SGTL.estado(motivo.estado) + ' <small class="text-muted">' + SGTL.escapar(motivo.detalle) + '</small></div>';
                }).join('') +
                    '<small class="d-block d-md-none mt-1">' + recorrido + ' · ' + referencia + '</small></td>' +
                    '<td class="d-none d-md-table-cell">' + recorrido +
                    '<small class="d-block text-muted">' + referencia + '</small></td>' +
                    '<td class="text-center">' + SGTL.botonFila('ver') + '</td></tr>';
            }).join('');
        }).catch(function () {
            var resumen = nodo('revisar-resumen');
            if (resumen) resumen.classList.add('d-none');
            avisoFila('revisar-viajes', 3, 'No se pudieron cargar los viajes.');
        });
    }
    var mesCalendario = null;
    var viajesCalendario = {};
    function ajustarCalendario(caja) {
        if (tableroAmpliado) return;
        var item = caja.closest('.grid-stack-item');
        if (!grillaInicio || !item) return;
        var filas = Math.ceil((item.offsetHeight - altoLibre(caja) + caja.offsetHeight) / grillaInicio.getCellHeight());
        grillaInicio.update(item, { h: filas, minH: filas, maxH: filas });
    }
    function pintarCalendario() {
        var caja = nodo('calendarioViajes');
        if (!caja || !visible('calendarioViajes')) return;
        if (!mesCalendario) {
            var hoy = inicioDia(new Date());
            mesCalendario = new Date(hoy.getFullYear(), hoy.getMonth(), 1);
        }
        var tituloMes = MESES_LARGOS[mesCalendario.getMonth()] + ' ' + mesCalendario.getFullYear();
        var primero = new Date(mesCalendario.getFullYear(), mesCalendario.getMonth(), 1);
        var ultimo = new Date(mesCalendario.getFullYear(), mesCalendario.getMonth() + 1, 0);
        var pedidoMes = primero.getTime();
        var encabezado = '<div class="d-flex justify-content-between align-items-center mb-2">' +
            '<button type="button" class="btn btn-sm btn-outline-secondary" data-mes="-1" aria-label="Ver el mes anterior">' +
            '<i class="bi bi-chevron-left" aria-hidden="true"></i></button>' +
            '<span class="fw-semibold">' + SGTL.escapar(tituloMes) + '</span>' +
            '<button type="button" class="btn btn-sm btn-outline-secondary" data-mes="1" aria-label="Ver el mes siguiente">' +
            '<i class="bi bi-chevron-right" aria-hidden="true"></i></button></div>';
        caja.innerHTML = encabezado + '<p class="text-muted text-center mb-0">Cargando…</p>';
        pedir('/Viajes/Buscar', { fechaFinDesde: SGTL.fechaISO(primero), fechaHasta: SGTL.fechaISO(ultimo), pageSize: 0 }).then(function (datos) {
            if (!mesCalendario || mesCalendario.getTime() !== pedidoMes) return;
            var lista = filasDe(datos).filter(function (viaje) { return viaje.Estado !== 'Cancelado'; });
            viajesCalendario = {};
            var porDia = {};
            lista.forEach(function (viaje) {
                viajesCalendario[viaje.Viaje_ID] = viaje;
                var inicio = leerFechaApi(viaje.Fecha_Inicio);
                var fin = leerFechaApi(viaje.Fecha_Fin) || inicio;
                if (!inicio) return;
                if (fin < inicio) fin = inicio;
                var dia = inicio < primero ? primero : inicioDia(inicio);
                var tope = fin > ultimo ? ultimo : inicioDia(fin);
                for (; dia <= tope; dia = sumarDias(dia, 1)) {
                    var clave = SGTL.fechaISO(dia);
                    if (!porDia[clave]) porDia[clave] = [];
                    porDia[clave].push(viaje);
                }
            });
            var hoyIso = SGTL.fechaISO(inicioDia(new Date()));
            var cursor = lunes(primero);
            var finGrilla = sumarDias(lunes(ultimo), 6);
            var nombres = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
            var semanas = '';
            while (cursor <= finGrilla) {
                var celdas = '';
                for (var i = 0; i < 7; i++) {
                    var iso = SGTL.fechaISO(cursor);
                    var enMes = cursor.getMonth() === primero.getMonth();
                    var delDia = porDia[iso] || [];
                    var botones = delDia.map(function (viaje) {
                        var texto = 'N° ' + viaje.Viaje_ID + (viaje.Cliente ? ' · ' + viaje.Cliente : '');
                        return '<button type="button" class="btn btn-sm btn-outline-primary w-100 text-truncate mt-1" data-calendario="' +
                            viaje.Viaje_ID + '" title="' + SGTL.escapar(texto) + '">' + SGTL.escapar(texto) + '</button>';
                    }).join('');
                    celdas += '<td class="align-top' + (enMes ? '' : ' text-muted') + (iso === hoyIso ? ' bg-primary-subtle' : '') + '">' +
                        '<div class="small' + (iso === hoyIso ? ' fw-bold' : '') + '">' + cursor.getDate() + '</div>' + botones + '</td>';
                    cursor = sumarDias(cursor, 1);
                }
                semanas += '<tr>' + celdas + '</tr>';
            }
            caja.innerHTML = encabezado + '<div class="table-responsive"><table class="table table-bordered table-sm mb-0 text-center dash-calendario"><thead><tr>' +
                nombres.map(function (nombre) { return '<th class="small text-muted fw-normal">' + nombre + '</th>'; }).join('') +
                '</tr></thead><tbody>' + semanas + '</tbody></table></div>';
            ajustarCalendario(caja);
        }).catch(function () {
            if (!mesCalendario || mesCalendario.getTime() !== pedidoMes) return;
            caja.innerHTML = encabezado + '<p class="text-muted text-center py-4 mb-0">No se pudieron cargar los viajes.</p>';
            ajustarCalendario(caja);
        });
    }
    function cargar() {
        var numero = ++pedido;
        var columnas = armarColumnas(periodo);
        var fechas = { fechaDesde: SGTL.fechaISO(periodo.desde), fechaHasta: SGTL.fechaISO(periodo.hasta) };
        var desdeAnterior = periodo.antDesde;
        var hastaAnterior = periodo.antHasta;
        if (columnas.length) {
            var inicioPrevio = periodo.porSemana ? sumarDias(columnas[0].inicio, -7) : new Date(columnas[0].inicio.getFullYear(), columnas[0].inicio.getMonth() - 1, 1);
            var finPrevio = sumarDias(columnas[0].inicio, -1);
            if (inicioPrevio < desdeAnterior) desdeAnterior = inicioPrevio;
            if (finPrevio > hastaAnterior) hastaAnterior = finPrevio;
        }
        var fechasAnteriores = { fechaDesde: SGTL.fechaISO(desdeAnterior), fechaHasta: SGTL.fechaISO(hastaAnterior) };
        var hayNumeros = nodo('kpi-viajes') || nodo('kpi-km') || nodo('costo-promedio-texto');
        MAPAS.forEach(function (id) { if (visible(id)) aviso(id, 'Cargando…'); });
        var necesitaViajes = MAPAS_VIAJES.some(visible) || hayNumeros;
        var necesitaDispersion = visible('grafico-recorridos-ingreso');
        var viajesActuales = necesitaViajes || necesitaDispersion
            ? pedir('/tableros/viajes', fechas)
            : null;

        if (necesitaDispersion) {
            vaciarGrafico('grafico-recorridos-ingreso', 'Cargando…');
            titulo('recorridos-ingreso-nota', '');
            viajesActuales.then(function (datos) {
                if (numero === pedido) mostrarDispersionRecorridos(viajesDe(datos));
            }).catch(function (error) {
                if (numero !== pedido) return;
                vaciarGrafico('grafico-recorridos-ingreso', error.message);
                titulo('recorridos-ingreso-nota', '');
            });
        }
        if (necesitaViajes) {
            Promise.all([viajesActuales, pedir('/tableros/viajes', fechasAnteriores)]).then(function (respuestas) {
                if (numero !== pedido) return;
                var viajes = viajesDe(respuestas[0]);
                var anteriores = viajesDe(respuestas[1]).filter(function (viaje) {
                    var dia = inicioDia(viaje._fecha);
                    return dia >= inicioDia(periodo.antDesde) && dia <= inicioDia(periodo.antHasta);
                });
                mapasDeViajes(viajes, columnas);
                mostrarIndicadores(contar(viajes), contar(anteriores));
                mostrarUltimos(viajes);
                mostrarComparativa(viajes, viajesDe(respuestas[1]), columnas);
                mostrarGraficos(viajes, columnas);
                mostrarClientesMes(viajes, columnas);
            }).catch(function (error) {
                if (numero !== pedido) return;
                var texto = SGTL.escapar(error.message);
                MAPAS_VIAJES.forEach(function (id) {
                    if (visible(id)) aviso(id, error.message);
                });
                ['kpi-viajes', 'kpi-entregados', 'kpi-pendientes', 'kpi-rechazo', 'kpi-km', 'costo-promedio-texto'].forEach(function (id) {
                    ponerNumero(id, '—');
                });
                ['kpi-viajes-detalle', 'kpi-entregados-detalle', 'kpi-pendientes-detalle', 'kpi-rechazo-detalle', 'kpi-km-detalle', 'costo-detalle'].forEach(function (id) {
                    ponerDetalle(id, texto);
                });
                var ultimos = nodo('ultimos-viajes');
                if (ultimos) {
                    ultimos.innerHTML = '<tr><td colspan="5" class="text-center text-muted py-4">' + texto + '</td></tr>';
                }
                var comparativa = nodo('comparativa-meses');
                if (comparativa) {
                    comparativa.innerHTML = '<tr><td colspan="8" class="text-center text-muted py-4">' + texto + '</td></tr>';
                }
                aviso('clientes-mes', error.message);
            });
        }
        cargarMapasGeograficos(numero, fechas, columnas);
        var compararFacturacion = visible('kpi-facturado');
        if (visible('calor-facturacion') || visible('top-clientes-list') || compararFacturacion) {
            ponerNumero('kpi-facturado', '—');
            ponerDetalle('kpi-facturado-detalle', 'Cargando…');
            aviso('top-clientes-list', 'Cargando…');

            var facturacionActual = pedir('/tableros/facturacion', fechas).then(function (datos) {
                if (numero !== pedido) return null;
                var filas = Array.isArray(datos) ? datos : [];
                calorFacturacion(filas, columnas);
                mostrarTopClientes(filas);
                ponerNumero('kpi-facturado', SGTL.monto(totalFacturado(filas)));
                return filas;
            }).catch(function (error) {
                if (numero !== pedido) return null;
                if (visible('calor-facturacion')) aviso('calor-facturacion', error.message);
                aviso('top-clientes-list', error.message);
                ponerNumero('kpi-facturado', '—');
                ponerDetalle('kpi-facturado-detalle', SGTL.escapar(error.message));
                return null;
            });

            if (compararFacturacion) {
                var facturacionAnterior = pedir('/tableros/facturacion', {
                    fechaDesde: SGTL.fechaISO(periodo.antDesde),
                    fechaHasta: SGTL.fechaISO(periodo.antHasta)
                }).then(function (datos) {
                    return { filas: Array.isArray(datos) ? datos : [] };
                }, function () {
                    return { error: true };
                });

                Promise.all([facturacionActual, facturacionAnterior]).then(function (respuestas) {
                    if (numero !== pedido || respuestas[0] === null) return;
                    var anterior = respuestas[1];
                    ponerDetalle('kpi-facturado-detalle', anterior.error
                        ? '<span class="text-muted">No se pudo comparar con el período anterior.</span>'
                        : variacion(totalFacturado(respuestas[0]), totalFacturado(anterior.filas), true));
                });
            }
        }
        if (visible('grafico-pendiente-facturar')) {
            limpiarPendienteFacturar('Cargando…');
            pedir('/tableros/pendiente-facturar').then(function (datos) {
                if (numero === pedido) mostrarPendienteFacturar(datos);
            }).catch(function (error) {
                if (numero !== pedido) return;
                limpiarPendienteFacturar(error.message);
            });
        }
        if (visible('grafico-del-viaje-cobro')) {
            limpiarDelViajeCobro('Cargando…');
            pedir('/tableros/del-viaje-cobro', fechas).then(function (datos) {
                if (numero === pedido) mostrarDelViajeCobro(datos);
            }).catch(function (error) {
                if (numero !== pedido) return;
                limpiarDelViajeCobro(error.message);
            });
        }
        if (visible('grafico-embudo-presupuestos')) {
            limpiarEmbudoPresupuestos('Cargando…');
            pedir('/tableros/embudo-presupuestos', fechas).then(function (datos) {
                if (numero === pedido) mostrarEmbudoPresupuestos(datos);
            }).catch(function (error) {
                if (numero !== pedido) return;
                limpiarEmbudoPresupuestos(error.message);
            });
        }
        if (visible('deuda-clientes') || visible('calor-deuda')) {
            pedir('/tableros/deuda').then(function (datos) {
                if (numero === pedido) mostrarDeuda(datos);
            }).catch(function (error) {
                if (numero !== pedido) return;
                var cuerpo = nodo('deuda-clientes');
                if (cuerpo) cuerpo.innerHTML = '<tr><td colspan="3" class="text-center text-muted py-4">' + SGTL.escapar(error.message) + '</td></tr>';
                if (visible('calor-deuda')) aviso('calor-deuda', error.message);
            });
        }
        if (visible('itv-camiones') || nodo('camiones-activos-texto')) {
            pedir('/Camiones').then(function (datos) {
                if (numero !== pedido) return;
                var lista = datos || [];
                mostrarActivos('camiones-activos-texto', 'camiones-activos-bar', lista, 'EstadoCamion');
                mostrarItv(lista);
            }).catch(function (error) {
                if (numero === pedido && visible('itv-camiones')) aviso('itv-camiones', error.message);
            });
        }
        if (nodo('choferes-activos-texto')) {
            pedir('/Choferes').then(function (datos) {
                if (numero === pedido) mostrarActivos('choferes-activos-texto', 'choferes-activos-bar', datos || [], 'EstadoChofer');
            }).catch(function (error) {
                if (numero === pedido) ponerNumero('choferes-activos-texto', error.message);
            });
        }
        if (nodo('proximos-viajes')) {
            var hoy = inicioDia(new Date());
            pedir('/tableros/viajes', { fechaDesde: SGTL.fechaISO(hoy), fechaHasta: SGTL.fechaISO(sumarDias(hoy, 400)) }).then(function (datos) {
                if (numero === pedido) mostrarProximos(viajesDe(datos));
            }).catch(function (error) {
                if (numero === pedido) aviso('proximos-viajes', error.message);
            });
        }
    }
    var grillaInicio = null;
    var distribucionInicio = [];

    function recordarDistribucionInicio() {
        if (grillaInicio &&
            (grillaInicio.getColumn() > 1 || !distribucionInicio.length)) {
            distribucionInicio = grillaInicio.save(false);
        }
    }
    function medidaInicio(tablero) {
        if (tablero.tipo === 'kpi') return { w: 4, h: 3, min: 3 };
        if (tablero.tipo === 'grafico') return { w: 6, h: 7, min: 7 };
        if (tablero.tipo === 'lista') return { w: 6, h: 5, min: 3 };
        if (['provincias', 'balancedestinos', 'comparativadestinos'].indexOf(tablero.id) !== -1) return { w: 12, h: 10, min: 6 };
        return { w: 12, h: 6, min: 4 };
    }

    var tableroAmpliado = null;
    var ajusteAmpliado = 0;

    function redimensionarTablero(tarjeta) {
        alMostrar();

        Object.keys(graficos).forEach(function (id) {
            var cont = nodo(id);

            if (cont && tarjeta.contains(cont)) {
                graficos[id].updateOptions({
                    chart: {
                        width: '100%',
                        height: altoLibre(cont)
                    }
                }, false, false);
            }
        });

        if (tarjeta.querySelector('#clientes-mes')) {
            graficosClientes.forEach(function (grafico) {
                grafico.updateOptions({
                    chart: { width: '100%' }
                }, false, false);
            });
        }
    }

    function ajustarAmpliacion() {
        if (!tableroAmpliado || ajusteAmpliado) return;

        ajusteAmpliado = requestAnimationFrame(function () {
            ajusteAmpliado = 0;

            if (tableroAmpliado) {
                redimensionarTablero(tableroAmpliado.tarjeta);
            }
        });
    }

    function accionAmpliar(boton, ampliado) {
        var texto = ampliado ? 'Reducir tablero' : 'Ampliar tablero';

        boton.title = texto;
        boton.setAttribute('aria-label', texto);
        boton.setAttribute('aria-expanded', String(ampliado));
        boton.innerHTML = '<i class="bi ' +
            (ampliado ? 'bi-fullscreen-exit' : 'bi-arrows-fullscreen') +
            '" aria-hidden="true"></i>';
    }

    function cambiarMenuContraido(contraido) {
        var boton = document.querySelector('.burger-btn');

        if (window.innerWidth > 1200 && boton &&
            document.body.classList.contains('js-sidebar-collapsed') !== contraido) {
            boton.click();
        }
    }

    function contraerMenuAmpliado() {
        cambiarMenuContraido(true);

        if (window.innerWidth <= 1200 && window.sidebar &&
            typeof window.sidebar.hide === 'function') {
            window.sidebar.hide();
        }
    }

    function ampliarTablero(boton) {
        if (tableroAmpliado) {
            if (tableroAmpliado.boton === boton) reducirTablero();
            return;
        }

        var tarjeta = boton.closest('.card');
        var item = boton.closest('.grid-stack-item');
        var personalizar = nodo('btnPersonalizar');

        if (!tarjeta || !item || !nodo('dashContenido') || !grillaInicio ||
            nodo('dashTarjetas').classList.contains('editando')) return;

        tableroAmpliado = {
            tarjeta: tarjeta,
            item: item,
            boton: boton,
            scroll: tarjeta.scrollTop,
            scrollCuerpo: tarjeta.querySelector('.card-body').scrollTop,
            scrollX: window.scrollX,
            scrollY: window.scrollY,
            menuContraido: document.body.classList.contains('js-sidebar-collapsed'),
            personalizarDeshabilitado: personalizar ? personalizar.disabled : false
        };

        item.classList.add('dash-item-ampliado');
        tarjeta.classList.add('dash-tablero-ampliado');
        document.body.classList.add('dash-ampliacion-activa');

        if (personalizar) personalizar.disabled = true;

        contraerMenuAmpliado();

        tarjeta.scrollTop = 0;
        tarjeta.querySelector('.card-body').scrollTop = 0;

        accionAmpliar(boton, true);
        ajustarAmpliacion();
        boton.focus({ preventScroll: true });
    }

    function reducirTablero() {
        if (!tableroAmpliado) return;

        var anterior = tableroAmpliado;
        var personalizar = nodo('btnPersonalizar');
        var rango = nodo('periodoRango');

        if (rango && rango._flatpickr) rango._flatpickr.close();

        tableroAmpliado = null;

        anterior.item.classList.remove('dash-item-ampliado');
        anterior.tarjeta.classList.remove('dash-tablero-ampliado');
        document.body.classList.remove('dash-ampliacion-activa');

        cambiarMenuContraido(anterior.menuContraido);

        if (window.innerWidth <= 1200) {
            document.body.classList.toggle(
                'js-sidebar-collapsed',
                anterior.menuContraido
            );
        }

        if (personalizar) {
            personalizar.disabled = anterior.personalizarDeshabilitado;
        }

        accionAmpliar(anterior.boton, false);

        requestAnimationFrame(function () {
            redimensionarTablero(anterior.tarjeta);

            anterior.tarjeta.scrollTop = anterior.scroll;
            anterior.tarjeta.querySelector('.card-body').scrollTop =
                anterior.scrollCuerpo;

            anterior.boton.focus({ preventScroll: true });

            window.scrollTo({
                left: anterior.scrollX,
                top: anterior.scrollY,
                behavior: 'instant'
            });
        });
    }

    function prepararAmpliacionInicio() {
        if (!nodo('dashContenido')) return;

        var focosDetalle = new WeakMap();

        document.addEventListener('show.bs.modal', function (evento) {
            if (tableroAmpliado) {
                focosDetalle.set(evento.target, document.activeElement);
            }
        });

        document.addEventListener('shown.bs.modal', function (evento) {
            if (tableroAmpliado) {
                evento.target.focus({ preventScroll: true });
            }
        });

        document.addEventListener('hidden.bs.modal', function (evento) {
            var foco = focosDetalle.get(evento.target);
            focosDetalle.delete(evento.target);

            if (tableroAmpliado && foco && foco.isConnected &&
                foco.getClientRects().length) {
                foco.focus({ preventScroll: true });
            }
        });

        document.addEventListener('keydown', function (evento) {
            if (evento.key !== 'Escape' || !tableroAmpliado ||
                document.querySelector(
                    '.modal.show, .dropdown-menu.show, .popover.show'
                )) return;

            var rango = nodo('periodoRango');

            if (rango && rango._flatpickr && rango._flatpickr.isOpen) {
                evento.preventDefault();
                evento.stopPropagation();
                rango._flatpickr.close();
                return;
            }

            if (document.querySelector('.flatpickr-calendar.open')) return;

            evento.preventDefault();
            reducirTablero();
        }, true);

        window.addEventListener('resize', function () {
            if (!tableroAmpliado) return;

            contraerMenuAmpliado();
            ajustarAmpliacion();
        });

        if (window.ResizeObserver) {
            var observador = new ResizeObserver(function (entradas) {
                if (tableroAmpliado) {
                    ajustarAmpliacion();
                    return;
                }

                entradas.forEach(function (entrada) {
                    if (entrada.target.classList.contains('card')) {
                        redimensionarTablero(entrada.target);
                    }
                });

                alMostrar();
            });

            var barra = document.querySelector(
                '#dashContenido .dash-barra-periodo'
            );

            if (barra) observador.observe(barra);

            observador.observe(nodo('dashTarjetas'));

            nodo('dashTarjetas').querySelectorAll('.card').forEach(function (tarjeta) {
                observador.observe(tarjeta);
            });
        }
    }

    function tarjetaInicio(tablero, lugar) {
        var titulo = tablero.tituloId
            ? '<h2 class="card-title h5 mb-0" id="' + tablero.tituloId + '">' +
            SGTL.escapar(tablero.titulo) + '</h2>'
            : '<h2 class="card-title h5 mb-0">' +
            SGTL.escapar(tablero.titulo) + '</h2>';

        var ampliar = tablero.tipo === 'kpi' ? '' :
            '<button type="button" class="btn btn-sm btn-outline-secondary py-0" data-ampliar' +
            ' title="Ampliar tablero" aria-label="Ampliar tablero"' +
            ' aria-expanded="false" aria-controls="dashContenido">' +
            '<i class="bi bi-arrows-fullscreen" aria-hidden="true"></i></button>';

        return '<div class="grid-stack-item" gs-id="' + tablero.id +
            '" data-tema="' + tablero.tema + '" gs-x="' + lugar.x +
            '" gs-y="' + lugar.y + '" gs-w="' + lugar.w +
            '" gs-h="' + lugar.h + '" gs-min-h="' + lugar.min + '">' +
            '<div class="grid-stack-item-content"><div class="card rounded h-100">' +
            '<div class="card-header d-flex justify-content-between align-items-center gap-2">' +
            titulo +
            '<div class="d-flex align-items-center gap-2 flex-shrink-0">' +
            ampliar +
            '<button type="button" class="btn btn-sm btn-outline-secondary py-0" data-sacar' +
            ' aria-label="' +
            SGTL.escapar('Sacar ' + tablero.titulo + ' del inicio') + '">' +
            '<i class="bi bi-star-fill text-warning" aria-hidden="true"></i>' +
            '</button></div></div>' +
            '<div class="card-body">' + tablero.cuerpo +
            '</div></div></div></div>';
    }
    function restablecerInicio() {
        SGTL.confirmar({
            titulo: '¿Volver a los tableros de siempre?',
            mensaje: 'Se borran los que elegiste para el inicio.',
            verbo: 'Restablecer',
            accion: function () {
                return fetch(SGTL.api + '/tableros/favoritos', { method: 'DELETE', headers: SGTL.encabezados() }).then(function (respuesta) {
                    if (!respuesta.ok) throw { mensajeUsuario: 'No se pudo restablecer el inicio.' };
                    window.location.reload();
                });
            }
        });
    }
    function armarInicio(datos) {
        var caja = nodo('dashTarjetas');
        var vacio = nodo('dashVacio');
        var personalizar = nodo('btnPersonalizar');
        if (!caja || !datos || !window.SGTLTableros) return;
        var temas = datos.TemasPermitidos || [];
        var origen = datos.Personalizado
            ? (datos.Favoritos || []).map(function (favorito) {
                return { id: favorito.Tablero, x: favorito.X, y: favorito.Y, w: favorito.Ancho, h: favorito.Alto };
            })
            : SGTLTableros.INICIO.map(function (id) { return { id: id }; });
        var armados = [];
        var fondo = 0;
        origen.forEach(function (item) {
            var tablero = SGTLTableros.POR_ID[item.id];
            if (!tablero || temas.indexOf(tablero.tema) === -1) return;
            var base = medidaInicio(tablero);
            var puesto = [item.x, item.y, item.w, item.h].every(function (valor) { return typeof valor === 'number'; });
            if (puesto) {
                var lugar = { x: item.x, y: item.y, w: item.w, h: Math.max(item.h, base.min), min: base.min };
                if (lugar.y + lugar.h > fondo) fondo = lugar.y + lugar.h;
                armados.push({ tablero: tablero, lugar: lugar });
            } else armados.push({ tablero: tablero, base: base });
        });
        armados.forEach(function (item) {
            if (item.lugar) return;
            item.lugar = { x: 0, y: fondo, w: item.base.w, h: item.base.h, min: item.base.min };
            fondo += item.base.h;
        });
        if (!armados.length) {
            caja.classList.add('d-none');
            if (vacio) vacio.classList.remove('d-none');
            if (personalizar) personalizar.classList.add('d-none');
            return;
        }
        if (vacio) vacio.classList.add('d-none');
        caja.classList.remove('d-none');
        if (personalizar) personalizar.classList.remove('d-none');
        caja.innerHTML = armados.map(function (item) { return tarjetaInicio(item.tablero, item.lugar); }).join('');
    }
    function iniciarGrilla() {
        var caja = nodo('dashTarjetas');
        if (!caja || caja.classList.contains('d-none') || typeof GridStack === 'undefined') return;
        grillaInicio = GridStack.init({
            column: 12, cellHeight: 62, margin: 8, float: false, staticGrid: true, handle: '.card-header',
            columnOpts: { breakpointForWindow: true, breakpoints: [{ w: 768, c: 1 }] }
        }, caja);
        recordarDistribucionInicio();
        grillaInicio.on('change', recordarDistribucionInicio);
        grillaInicio.on('resizestop', function (evento, item) {
            alMostrar();
            Object.keys(graficos).forEach(function (id) {
                var cont = nodo(id);
                if (cont && item.contains(cont)) graficos[id].updateOptions({ chart: { height: altoLibre(cont) } });
            });
        });
        prepararAmpliacionInicio();

        caja.addEventListener('click', function (evento) {
            var ampliar = evento.target.closest('[data-ampliar]');

            if (ampliar) {
                ampliarTablero(ampliar);
                return;
            }

            var sacar = evento.target.closest('[data-sacar]');
            if (sacar) grillaInicio.removeWidget(sacar.closest('.grid-stack-item'));
        });
    }
    function editarInicio(editando) {
        if (editando && tableroAmpliado) return;
        var caja = nodo('dashTarjetas');
        if (grillaInicio) grillaInicio.setStatic(!editando);
        if (caja) caja.classList.toggle('editando', editando);
        var personalizar = nodo('btnPersonalizar');
        if (personalizar) personalizar.classList.toggle('d-none', editando || !caja || caja.classList.contains('d-none'));
        ['btnAgregarTableros', 'btnRestablecerLayout', 'btnCancelarLayout', 'btnGuardarLayout', 'ayudaPersonalizar'].forEach(function (id) {
            var elemento = nodo(id);
            if (elemento) elemento.classList.toggle('d-none', !editando);
        });
    }
    function guardarInicio() {
        if (!grillaInicio) return;

        var actuales = grillaInicio.save(false);
        var posiciones = grillaInicio.getColumn() === 1
            ? distribucionInicio
            : actuales;

        var items = posiciones.filter(function (nodoGrilla) {
            return actuales.some(function (actual) {
                return actual.id === nodoGrilla.id;
            });
        }).map(function (nodoGrilla) {
            return {
                Tablero: nodoGrilla.id,
                X: nodoGrilla.x || 0,
                Y: nodoGrilla.y || 0,
                Ancho: nodoGrilla.w || nodoGrilla.minW || 1,
                Alto: nodoGrilla.h || nodoGrilla.minH || 1
            };
        }).filter(function (item) {
            return item.Tablero;
        }).sort(function (a, b) {
            return a.Y - b.Y || a.X - b.X;
        });

        var listo = SGTL.procesando(nodo('btnGuardarLayout'), 'Guardando…');

        fetch(SGTL.api + '/tableros/favoritos', {
            method: 'PUT',
            headers: SGTL.encabezados({
                'Content-Type': 'application/json'
            }),
            body: JSON.stringify({ Favoritos: items })
        }).then(function (respuesta) {
            return respuesta.json().catch(function () {
                return null;
            }).then(function (cuerpo) {
                if (!respuesta.ok) throw {
                    mensajeUsuario:
                        (respuesta.status === 403 && cuerpo && cuerpo.mensaje) ||
                        SGTL.mensajeError({
                            status: respuesta.status,
                            responseJSON: cuerpo || {}
                        }, 'No se pudo guardar el inicio.')
                };

                listo();
                SGTL.toastExito('Inicio guardado.');
                editarInicio(false);

                if (!items.length) {
                    armarInicio({
                        Personalizado: true,
                        Favoritos: []
                    });
                }
            });
        }).catch(function (error) {
            listo();
            SGTL.toastError(
                error.mensajeUsuario || 'No se pudo guardar el inicio.'
            );
        });
    }
    function abrirViaje(id) {
        pedir('/Viajes/Buscar', { idViaje: id, page: 1, pageSize: 1 }).then(function (datos) {
            SGTLDetalleViaje.abrir(filasDe(datos)[0]);
        }).catch(function () {
            SGTL.toastError('No se pudo abrir el detalle.');
        });
    }
    function iniciar(datosIniciales) {
        prepararPeriodo();
        document.addEventListener('click', function (evento) {
            var origen = evento.target.closest ? evento.target : evento.target.parentElement;
            if (!origen || !origen.closest) return;
            var cambio = origen.closest('#calendarioViajes [data-mes]');
            if (cambio && mesCalendario) {
                mesCalendario = new Date(mesCalendario.getFullYear(), mesCalendario.getMonth() + Number(cambio.getAttribute('data-mes')), 1);
                pintarCalendario();
                return;
            }
            var ver = origen.closest('#ultimos-viajes [data-id], #calor-provincias-viajes [data-id]');
            if (ver) {
                abrirViaje(ver.getAttribute('data-id'));
                return;
            }
            var delCalendario = origen.closest('#calendarioViajes [data-calendario]');
            var paraRevisar = origen.closest('#revisar-viajes tr[data-revisar]');
            var viaje = delCalendario ? viajesCalendario[delCalendario.getAttribute('data-calendario')]
                : paraRevisar ? viajesParaRevisar[paraRevisar.getAttribute('data-revisar')] : null;
            if (!viaje || !window.SGTLDetalleViaje) return;
            try {
                SGTLDetalleViaje.abrir(viaje);
            } catch (error) {
                SGTL.toastError('No se pudo abrir el detalle.');
            }
        }, true);
        var restablecer = nodo('dashRestablecer');
        if (restablecer) restablecer.addEventListener('click', restablecerInicio);
        var otroRestablecer = nodo('btnRestablecerLayout');
        if (otroRestablecer) otroRestablecer.addEventListener('click', restablecerInicio);
        var personalizar = nodo('btnPersonalizar');
        if (personalizar) personalizar.addEventListener('click', function () { editarInicio(true); });
        var guardar = nodo('btnGuardarLayout');
        if (guardar) guardar.addEventListener('click', guardarInicio);
        var cancelar = nodo('btnCancelarLayout');
        if (cancelar) cancelar.addEventListener('click', function () { window.location.reload(); });
        var inicio = datosIniciales === undefined
            ? pedir('/tableros/favoritos')
            : Promise.resolve(datosIniciales);

        inicio.then(function (datos) {
            armarInicio(datos);
            aplicarTemas((datos && datos.TemasPermitidos) || []);
            iniciarGrilla();
            var marcado = document.querySelector('input[name="periodo"]:checked');
            elegirPeriodo(marcado ? marcado.value : 'trimestre');
            cargarRevisar();
            pintarCalendario();
        }).catch(function (error) {
            aviso('dashTarjetas', 'No se pudo cargar el inicio.');
            MAPAS.forEach(function (id) { aviso(id, error.message); });
            MAPAS_GEOGRAFICOS.forEach(function (id) { aviso(id, error.message); });
        });
    }
    window.SGTLDashboard = { iniciar: iniciar, alMostrar: alMostrar };
})();