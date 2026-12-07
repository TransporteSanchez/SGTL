(function () {
    'use strict';
    var CLASE_VACIO = 'dash-calor-vacio';
    var CLASE_CERO = 'dash-calor-cero';
    var CLASE_TOTAL = 'dash-calor-total';
    var CLASE_POCO = 'dash-calor-poco';
    var MAPAS_VIAJES = ['calor-recorridos', 'calor-rechazos', 'calor-camiones', 'calor-ingresos', 'calor-choferes',
        'calor-estadocliente', 'calor-salidashora', 'calor-ingresokm', 'calor-chofercliente', 'calor-diascamion'];
    var MAPAS = MAPAS_VIAJES.concat('calor-facturacion');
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
    var geoProvincias = null;
    var mapaDestinos = null;
    var tokenMapa = 0;
    var granoMapa = 'provincia';
    var viajesDestino = [];
    var provinciaElegida = 0;
    var paginaDestinos = 1;
    var tamanioDestinos = 15;
    var coordLocalidades = null;
    function pedirLocalidades() {
        if (coordLocalidades) return Promise.resolve(coordLocalidades);
        return fetch('assets/static/mapas/localidades.json').then(function (respuesta) {
            if (!respuesta.ok) throw new Error('No se pudo cargar el mapa.');
            return respuesta.json();
        }).then(function (datos) { coordLocalidades = datos; return datos; });
    }
    function calorProvincias(viajes) {
        if (!visible('calor-provincias')) return;
        if (!viajes.length) { aviso('calor-provincias', 'No hubo viajes finalizados en el período.'); return; }
        viajesDestino = viajes;
        paginaDestinos = 1;
        if (granoMapa === 'localidad' && !coordLocalidades) {
            pedirLocalidades().then(function () { calorProvincias(viajes); }).catch(function () {
                aviso('calor-provincias', 'No se pudo cargar el mapa.');
            });
            return;
        }
        function idDe(viaje) { return (granoMapa === 'localidad' ? viaje.LocID : viaje.ProvID) || 0; }
        var cuenta = {};
        viajes.forEach(function (viaje) {
            var id = idDe(viaje);
            var nombre = granoMapa === 'localidad' ? (texto(viaje.Localidad) || 'Sin localidad') : (texto(viaje.Provincia) || 'Sin provincia');
            var item = cuenta[id] || (cuenta[id] = { nombre: nombre, n: 0 });
            item.n++;
        });
        var maximo = 0;
        var sinUbicacion = 0;
        Object.keys(cuenta).forEach(function (clave) {
            var id = +clave;
            if (granoMapa === 'provincia' && !(id > 0)) return;
            if (granoMapa === 'localidad' && !coordLocalidades[id]) { sinUbicacion += cuenta[id].n; return; }
            if (cuenta[id].n > maximo) maximo = cuenta[id].n;
        });
        var notas = [];
        if (granoMapa === 'provincia') {
            Object.keys(cuenta).forEach(function (clave) {
                var id = +clave;
                if (id > 0) return;
                notas.push(cuenta[clave].nombre + ': ' + cantidadViajes(cuenta[clave].n));
            });
        }
        if (sinUbicacion) notas.push('Sin ubicación en el mapa: ' + cantidadViajes(sinUbicacion));
        var ordenados = viajes.slice().sort(function (a, b) {
            var fa = leerFechaApi(a.Fecha_Fin), fb = leerFechaApi(b.Fecha_Fin);
            return (fb - fa) || (b.Viaje_ID - a.Viaje_ID);
        });
        var escala;
        if (granoMapa === 'localidad') {
            escala = '<p class="small text-muted mb-0 mt-2">El tamaño del círculo indica la cantidad de viajes (hasta ' + SGTL.escapar(formatoEntero.format(maximo)) + ').</p>';
        } else {
            escala = '<div class="d-flex flex-wrap align-items-center gap-1 small text-muted mt-2" aria-hidden="true"><span class="dash-escala-paso ' + CLASE_VACIO + '"></span><span>Sin viajes</span><span class="ms-2">Menos</span>';
            for (var paso = 1; paso <= 8; paso++) escala += '<span class="dash-escala-paso dash-calor-' + paso + '"></span>';
            escala += '<span>Más (hasta ' + SGTL.escapar(cantidadViajes(maximo)) + ')</span></div>';
        }
        if (mapaDestinos) {
            var mapa = mapaDestinos;
            mapaDestinos = null;
            try { mapa.remove(); } catch (error) { }
        }
        nodo('calor-provincias').innerHTML = '<div class="btn-group mb-3" role="group" aria-label="Ver por">' +
            '<input type="radio" class="btn-check" name="granoMapa" id="granoProvincia" value="provincia"' + (granoMapa === 'provincia' ? ' checked' : '') + '>' +
            '<label class="btn btn-outline-primary" for="granoProvincia">Provincia</label>' +
            '<input type="radio" class="btn-check" name="granoMapa" id="granoLocalidad" value="localidad"' + (granoMapa === 'localidad' ? ' checked' : '') + '>' +
            '<label class="btn btn-outline-primary" for="granoLocalidad">Localidad</label></div>' +
            '<div id="destinos-mapa" class="dash-mapa" role="img" aria-label="Viajes por destino"></div>' +
            escala +
            (notas.length ? '<p class="small text-muted mb-0 mt-2">' + SGTL.escapar(notas.join(' · ')) + '</p>' : '') +
            '<p class="small text-muted mb-0 mt-2">Límites del Instituto Geográfico Nacional. Coordenadas de Georef.</p>' +
            '<p class="small mb-2 mt-3" id="destinos-total"></p>' +
            '<div class="table-responsive"><table class="table table-sm mb-0"><thead><tr>' +
            '<th class="text-center">Número</th><th class="text-center">Fin</th><th>Cliente</th><th>Origen y destino</th><th class="text-center">Estado</th><th class="text-center">Acciones</th>' +
            '</tr></thead><tbody id="destinos-lista"></tbody></table></div><ul id="destinos-paginas"></ul>';
        nodo('calor-provincias').querySelectorAll('input[name="granoMapa"]').forEach(function (radio) {
            radio.addEventListener('change', function () {
                if (!radio.checked || radio.value === granoMapa) return;
                granoMapa = radio.value;
                provinciaElegida = 0;
                calorProvincias(viajesDestino);
            });
        });
        function mostrarLista(id) {
            var lista = ordenados;
            var titulo = cantidadViajes(ordenados.length) + ' en el período.';
            if (id) {
                lista = ordenados.filter(function (viaje) { return idDe(viaje) === id; });
                titulo = (cuenta[id] ? cuenta[id].nombre : 'Destino') + ': ' + cantidadViajes(lista.length) + '. En el período: ' + cantidadViajes(ordenados.length) + '.';
            }
            var tamanio = tamanioDestinos || lista.length || 1;
            var paginas = Math.max(1, Math.ceil(lista.length / tamanio));
            if (paginaDestinos > paginas) paginaDestinos = paginas;
            var desde = (paginaDestinos - 1) * tamanio;
            nodo('destinos-total').textContent = titulo;
            nodo('destinos-lista').innerHTML = lista.slice(desde, desde + tamanio).map(function (viaje) {
                var fin = leerFechaApi(viaje.Fecha_Fin);
                return '<tr><td class="text-center text-nowrap">' + viaje.Viaje_ID + '</td><td class="text-center text-nowrap">' +
                    SGTL.escapar(fin ? SGTL.fecha(fin) : '—') + '</td><td>' + SGTL.escapar(texto(viaje.Cliente)) + '</td><td>' +
                    SGTL.escapar(texto(viaje.Origen) || 'Sin origen') + ' → ' + SGTL.escapar(texto(viaje.Destino) || 'Sin destino') +
                    '</td><td class="text-center">' + SGTL.estadoViaje(viaje.Estado) + '</td><td class="text-center">' +
                    SGTL.botonFila('ver', { id: viaje.Viaje_ID }) + '</td></tr>';
            }).join('');
            SGTL.tabla.paginacion('#destinos-paginas', {
                total: lista.length,
                pagina: paginaDestinos,
                tamanioPagina: tamanioDestinos,
                alCambiarPagina: function (pagina) { paginaDestinos = pagina; mostrarLista(id); },
                alCambiarTamanio: function (valor) { tamanioDestinos = valor; paginaDestinos = 1; mostrarLista(id); }
            });
        }
        if (provinciaElegida && !cuenta[provinciaElegida]) provinciaElegida = 0;
        mostrarLista(provinciaElegida);
        if (!window.L) {
            nodo('destinos-mapa').innerHTML = '<p class="text-muted text-center py-4 mb-0">No se pudo cargar el mapa.</p>';
            return;
        }
        var este = ++tokenMapa;
        var pedidoFormas = geoProvincias ? Promise.resolve(geoProvincias) : fetch('assets/static/mapas/provincias.json').then(function (respuesta) {
            if (!respuesta.ok) throw new Error('No se pudo cargar el mapa.');
            return respuesta.json();
        }).then(function (datos) { geoProvincias = datos; return datos; });
        pedidoFormas.then(function (geo) {
            if (este !== tokenMapa || !nodo('destinos-mapa')) return;
            var contenedor = nodo('destinos-mapa');
            if (!contenedor) return;
            if (contenedor._leaflet_id) delete contenedor._leaflet_id;
            mapaDestinos = L.map(contenedor, { attributionControl: false, scrollWheelZoom: false });
            mapaDestinos.setView([-38.4, -63.6], 4);
            var provincias = L.geoJSON(geo, {
                style: function (feature) {
                    var id = feature.properties.prov_id;
                    var n = granoMapa === 'provincia' && cuenta[id] ? cuenta[id].n : 0;
                    return { className: claseValor(n, maximo, n > 0, false) + (granoMapa === 'provincia' && n ? ' dash-mapa-activa' : '') };
                },
                onEachFeature: function (feature, capa) {
                    if (granoMapa !== 'provincia') return;
                    var id = feature.properties.prov_id;
                    var n = cuenta[id] ? cuenta[id].n : 0;
                    capa.bindTooltip(feature.properties.nombre + ': ' + (n ? cantidadViajes(n) : 'sin viajes'));
                    if (!n) return;
                    capa.on('click', function () {
                        provinciaElegida = provinciaElegida === id ? 0 : id;
                        paginaDestinos = 1;
                        mostrarLista(provinciaElegida);
                    });
                }
            }).addTo(mapaDestinos);
            var puntos = [];
            if (granoMapa === 'localidad') {
                Object.keys(cuenta).map(function (clave) { return +clave; })
                    .filter(function (id) { return coordLocalidades[id]; })
                    .sort(function (a, b) { return cuenta[b].n - cuenta[a].n; })
                    .forEach(function (id) {
                        var n = cuenta[id].n;
                        var lugar = L.latLng(coordLocalidades[id][0], coordLocalidades[id][1]);
                        puntos.push(lugar);
                        L.circleMarker(lugar, {
                            radius: 6 + 10 * n / maximo,
                            className: 'dash-calor-6 dash-mapa-activa'
                        }).bindTooltip(cuenta[id].nombre + ': ' + cantidadViajes(n)).on('click', function () {
                            provinciaElegida = provinciaElegida === id ? 0 : id;
                            paginaDestinos = 1;
                            mostrarLista(provinciaElegida);
                        }).addTo(mapaDestinos);
                    });
            }
            var limites = puntos.length ? L.latLngBounds(puntos) : null;
            if (limites && limites.isValid()) mapaDestinos.fitBounds(limites, { padding: [30, 30] });
            else mapaDestinos.fitBounds([[-55.2, -73.6], [-21.7, -53.5]]);
        }).catch(function () {
            if (este !== tokenMapa || !nodo('destinos-mapa')) return;
            nodo('destinos-mapa').innerHTML = '<p class="text-muted text-center py-4 mb-0">No se pudo cargar el mapa.</p>';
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
    function mostrarTopClientes(filasApi) {
        var cont = nodo('top-clientes-list');
        if (!cont) return;
        var porCliente = {};
        (filasApi || []).forEach(function (fila) {
            var id = fila.ClienteID;
            var cliente = porCliente[id] || (porCliente[id] = { nombre: texto(fila.Cliente) || 'Sin nombre', total: 0 });
            cliente.total += Number(fila.Total) || 0;
        });
        var filas = Object.keys(porCliente).map(function (clave) { return porCliente[clave]; })
            .filter(function (fila) { return fila.total !== 0; })
            .sort(function (a, b) { return b.total - a.total || a.nombre.localeCompare(b.nombre, 'es'); })
            .slice(0, 5);
        if (!filas.length) {
            aviso('top-clientes-list', 'No hay comprobantes emitidos en el período.');
            return;
        }
        cont.innerHTML = filas.map(function (fila) {
            return '<div class="list-group-item d-flex justify-content-between align-items-center gap-3"><span class="text-truncate">' +
                SGTL.escapar(fila.nombre) + '</span><strong class="text-nowrap">' + SGTL.escapar(SGTL.monto(fila.total)) + '</strong></div>';
        }).join('');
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
        var cambio = Math.round((actual - anterior) / anterior * 100);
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
        if (mapaDestinos && nodo('destinos-mapa') && nodo('destinos-mapa').offsetWidth) calorProvincias(viajesDestino);
    }
    function altoLibre(cont) {
        var tarjeta = cont.closest('.grid-stack-item .card');
        if (!tarjeta) return 280;
        var cuerpo = getComputedStyle(cont.closest('.card-body'));
        return tarjeta.clientHeight - tarjeta.querySelector('.card-header').offsetHeight -
            parseFloat(cuerpo.paddingTop) - parseFloat(cuerpo.paddingBottom);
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
            motivos.push({ fecha: inicio, estado: 'Sin salir',
                detalle: 'Salida prevista ' + SGTL.fecha(inicio, { hora: true }) + ' y sigue registrado' });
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
            caja.innerHTML = encabezado + '<div class="table-responsive"><table class="table table-bordered table-sm mb-0 text-center"><thead><tr>' +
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
        if (MAPAS_VIAJES.some(visible) || hayNumeros) {
            Promise.all([pedir('/tableros/viajes', fechas), pedir('/tableros/viajes', fechasAnteriores)]).then(function (respuestas) {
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
                MAPAS_VIAJES.forEach(function (id) { if (visible(id)) aviso(id, error.message); });
                ['kpi-viajes', 'kpi-entregados', 'kpi-pendientes', 'kpi-rechazo', 'kpi-km', 'costo-promedio-texto'].forEach(function (id) {
                    ponerNumero(id, '—');
                });
                ['kpi-viajes-detalle', 'kpi-entregados-detalle', 'kpi-pendientes-detalle', 'kpi-rechazo-detalle', 'kpi-km-detalle', 'costo-detalle'].forEach(function (id) {
                    ponerDetalle(id, texto);
                });
                var ultimos = nodo('ultimos-viajes');
                if (ultimos) ultimos.innerHTML = '<tr><td colspan="5" class="text-center text-muted py-4">' + texto + '</td></tr>';
                var comparativa = nodo('comparativa-meses');
                if (comparativa) comparativa.innerHTML = '<tr><td colspan="8" class="text-center text-muted py-4">' + texto + '</td></tr>';
                aviso('clientes-mes', error.message);
            });
        }
        var destinos = ['calor-provincias', 'calor-provinciames'].filter(visible);
        if (destinos.length) {
            if (mapaDestinos) {
                var mapa = mapaDestinos;
                mapaDestinos = null;
                try { mapa.remove(); } catch (error) { }
            }
            destinos.forEach(function (id) { aviso(id, 'Cargando…'); });
            pedir('/tableros/destinos', fechas).then(function (datos) {
                if (numero !== pedido) return;
                var lista = Array.isArray(datos) ? datos : [];
                calorProvincias(lista);
                calorProvinciaMes(lista, columnas);
            }).catch(function (error) {
                if (numero !== pedido) return;
                destinos.forEach(function (id) { aviso(id, error.message); });
            });
        }
        if (visible('calor-facturacion') || visible('top-clientes-list')) {
            pedir('/tableros/facturacion', fechas).then(function (datos) {
                if (numero !== pedido) return;
                var filas = Array.isArray(datos) ? datos : [];
                calorFacturacion(filas, columnas);
                mostrarTopClientes(filas);
            }).catch(function (error) {
                if (numero !== pedido) return;
                if (visible('calor-facturacion')) aviso('calor-facturacion', error.message);
                aviso('top-clientes-list', error.message);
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
    function medidaInicio(tablero) {
        if (tablero.tipo === 'kpi') return { w: 4, h: 3, min: 3 };
        if (tablero.tipo === 'grafico') return { w: 6, h: 7, min: 7 };
        if (tablero.tipo === 'lista') return { w: 6, h: 5, min: 3 };
        if (tablero.id === 'provincias') return { w: 12, h: 10, min: 6 };
        return { w: 12, h: 6, min: 4 };
    }
    function tarjetaInicio(tablero, lugar) {
        var titulo = tablero.tituloId
            ? '<h2 class="card-title h5 mb-0" id="' + tablero.tituloId + '">' + SGTL.escapar(tablero.titulo) + '</h2>'
            : '<h2 class="card-title h5 mb-0">' + SGTL.escapar(tablero.titulo) + '</h2>';
        return '<div class="grid-stack-item" gs-id="' + tablero.id + '" data-tema="' + tablero.tema + '" gs-x="' + lugar.x +
            '" gs-y="' + lugar.y + '" gs-w="' + lugar.w + '" gs-h="' + lugar.h + '" gs-min-h="' + lugar.min + '">' +
            '<div class="grid-stack-item-content"><div class="card rounded h-100">' +
            '<div class="card-header d-flex justify-content-between align-items-center gap-2">' + titulo +
            '<button type="button" class="btn btn-sm btn-outline-secondary py-0" data-sacar' +
            ' aria-label="' + SGTL.escapar('Sacar ' + tablero.titulo + ' del inicio') + '">' +
            '<i class="bi bi-star-fill text-warning" aria-hidden="true"></i></button></div>' +
            '<div class="card-body">' + tablero.cuerpo + '</div></div></div></div>';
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
        grillaInicio.on('resizestop', function (evento, item) {
            alMostrar();
            Object.keys(graficos).forEach(function (id) {
                var cont = nodo(id);
                if (cont && item.contains(cont)) graficos[id].updateOptions({ chart: { height: altoLibre(cont) } });
            });
        });
        caja.addEventListener('click', function (evento) {
            var sacar = evento.target.closest('[data-sacar]');
            if (sacar) grillaInicio.removeWidget(sacar.closest('.grid-stack-item'));
        });
    }
    function editarInicio(editando) {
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
        var items = grillaInicio.engine.nodes.map(function (nodoGrilla) {
            var id = nodoGrilla.id || (nodoGrilla.el && nodoGrilla.el.getAttribute('gs-id'));
            return { Tablero: id, X: nodoGrilla.x, Y: nodoGrilla.y, Ancho: nodoGrilla.w, Alto: nodoGrilla.h };
        }).filter(function (item) { return item.Tablero; }).sort(function (a, b) { return a.Y - b.Y || a.X - b.X; });
        var listo = SGTL.procesando(nodo('btnGuardarLayout'), 'Guardando…');
        fetch(SGTL.api + '/tableros/favoritos', {
            method: 'PUT',
            headers: SGTL.encabezados({ 'Content-Type': 'application/json' }),
            body: JSON.stringify({ Favoritos: items })
        }).then(function (respuesta) {
            return respuesta.json().catch(function () { return null; }).then(function (cuerpo) {
                if (!respuesta.ok) throw { mensajeUsuario: (respuesta.status === 403 && cuerpo && cuerpo.mensaje) ||
                    SGTL.mensajeError({ status: respuesta.status, responseJSON: cuerpo || {} }, 'No se pudo guardar el inicio.') };
                listo();
                SGTL.toastExito('Inicio guardado.');
                editarInicio(false);
            });
        }).catch(function (error) {
            listo();
            SGTL.toastError(error.mensajeUsuario || 'No se pudo guardar el inicio.');
        });
    }
    function abrirViaje(id) {
        pedir('/Viajes/Buscar', { idViaje: id, page: 1, pageSize: 1 }).then(function (datos) {
            SGTLDetalleViaje.abrir(filasDe(datos)[0]);
        }).catch(function () {
            SGTL.toastError('No se pudo abrir el detalle.');
        });
    }
    function iniciar() {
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
            var ver = origen.closest('#ultimos-viajes [data-id], #destinos-lista [data-id]');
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
        pedir('/tableros/favoritos').then(function (datos) {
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
            aviso('calor-provincias', error.message);
        });
    }
    window.SGTLDashboard = { iniciar: iniciar, alMostrar: alMostrar };
})();