(function (window, document) {
    'use strict';

    var estados = Object.create(null);
    var recursos = Object.create(null);
    var medidas = { viajes: 'Viajes', importe: 'Importe', km: 'Km', tarifa: '$ por km' };
    var entero = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 0 });
    var decimal = new Intl.NumberFormat('es-AR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    function escapar(valor) { return SGTL.escapar(valor == null ? '' : String(valor)); }
    function nodo(e, sufijo) { return document.getElementById(e.id + '-' + sufijo); }
    function porcentaje(valor, signo) {
        return valor == null ? '—' : (signo && valor > 0 ? '+' : '') + decimal.format(valor) + ' %';
    }
    function valor(numero, medida) {
        if (numero == null) return 'Sin dato';
        if (medida === 'importe' || medida === 'tarifa') return SGTL.monto(numero);
        if (medida === 'km') return SGTL.km(numero);
        return entero.format(numero);
    }
    function diferencia(numero) { return (numero > 0 ? '+' : '') + entero.format(numero); }
    function fecha(valorFecha) {
        var coincidencia = /^\/Date\((\d+)/.exec(String(valorFecha || ''));
        var f = coincidencia ? new Date(Number(coincidencia[1])) : new Date(valorFecha);
        return isNaN(f.getTime()) ? null : f;
    }
    function recurso(nombre) {
        if (!recursos[nombre]) recursos[nombre] = fetch('assets/static/mapas/' + nombre + '.json').then(function (r) {
            if (!r.ok) throw new Error('Mapa no disponible');
            return r.json();
        }).catch(function (error) { delete recursos[nombre]; throw error; });
        return recursos[nombre];
    }
    function territorio(geo) {
        return {
            type: 'FeatureCollection',
            features: geo.features.map(function (f) {
                if (Number(f.properties.prov_id) !== 22 || !f.geometry) return f;
                var partes = f.geometry.type === 'MultiPolygon' ? f.geometry.coordinates : [f.geometry.coordinates];
                var utiles = partes.filter(function (poly) {
                    var sur = 90, este = -180;
                    poly[0].forEach(function (p) {
                        if (p[1] < sur) sur = p[1];
                        if (p[0] > este) este = p[0];
                    });
                    return sur > -56 && este < -63;
                });
                return { type: 'Feature', properties: f.properties, geometry: { type: 'MultiPolygon', coordinates: utiles } };
            })
        };
    }
    function quitarMapa(e) {
        if (e.mapa) { e.mapa.remove(); e.mapa = null; }
    }
    function limpiar(id) {
        var e = estados[id];
        if (!e) return;
        e.token++;
        e.bloqueado = true;
        quitarMapa(e);
    }
    function estado(id, tipo, viajes, anteriores, opciones) {
        var e = estados[id] || (estados[id] = {
            id: id, token: 0, medida: 'viajes', nivel: 'provincia', provinciaId: 0,
            localidad: '', paginaRanking: 1, tamanioRanking: 15, paginaViajes: 1, tamanioViajes: 15
        });
        e.tipo = tipo;
        e.viajes = Array.isArray(viajes) ? viajes : [];
        e.anteriores = Array.isArray(anteriores) ? anteriores : [];
        e.opciones = opciones || {};
        e.paginaRanking = e.paginaViajes = 1;
        e.localidad = '';
        if (e.provinciaId && !e.viajes.some(function (v) { return Number(v.ProvID) === e.provinciaId; })) {
            e.provinciaId = 0;
            e.nivel = 'provincia';
        }
        return e;
    }
    function radios(e, campo, opciones, etiqueta) {
        return '<fieldset class="mb-3"><legend class="fs-6 mb-2">' + etiqueta + '</legend>' +
            '<div class="btn-group flex-wrap" role="group" aria-label="' + etiqueta + '">' +
            Object.keys(opciones).map(function (clave) {
                var id = e.id + '-' + campo + '-' + clave;
                return '<input type="radio" class="btn-check" name="' + e.id + '-' + campo + '" id="' + id +
                    '" data-campo="' + campo + '" value="' + clave + '"' + (e[campo] === clave ? ' checked' : '') + '>' +
                    '<label class="btn btn-outline-primary" for="' + id + '">' + opciones[clave] + '</label>';
            }).join('') + '</div></fieldset>';
    }
    function tabla(e, titulos, caption) {
        return '<div class="table-responsive overflow-auto dash-mapa-ranking"><table class="table table-sm align-middle mb-0">' +
            '<caption class="visually-hidden">' + escapar(caption) + '</caption><thead><tr>' +
            titulos.map(function (t, i) { return '<th scope="col"' + (i ? ' class="text-end"' : '') + '>' + escapar(t) + '</th>'; }).join('') +
            '</tr></thead><tbody id="' + e.id + '-ranking"></tbody></table></div><ul id="' + e.id + '-ranking-paginas"></ul>';
    }
    function paginar(e, filas, tipo, dibujar) {
        var total = filas.length, tamanio = e['tamanio' + tipo] || total || 1;
        var pagina = 'pagina' + tipo;
        e[pagina] = Math.min(e[pagina], Math.max(1, Math.ceil(total / tamanio)));
        var desde = (e[pagina] - 1) * tamanio;
        SGTL.tabla.paginacion(nodo(e, tipo === 'Ranking' ? 'ranking-paginas' : 'viajes-paginas'), {
            total: total, pagina: e[pagina], tamanioPagina: e['tamanio' + tipo],
            alCambiarPagina: function (p) { e[pagina] = p; dibujar(e); },
            alCambiarTamanio: function (n) { e['tamanio' + tipo] = n; e[pagina] = 1; dibujar(e); }
        });
        return filas.slice(desde, desde + tamanio);
    }
    function ranking(e) {
        var filas = paginar(e, e.filas, 'Ranking', ranking);
        SGTL.tabla.llenar(nodo(e, 'ranking'), filas.map(function (f) {
            var celdas;
            if (e.tipo === 'destinos') {
                var boton = SGTL.botonFila('ver', {
                    id: f.clave, texto: 'Acercar a ' + f.nombre, icono: 'bi-zoom-in',
                    deshabilitado: !f.id, motivo: 'No hay una ubicación para este destino.'
                });
                celdas = '<td class="text-end text-nowrap">' + escapar(valor(f.valores[e.medida], e.medida)) + '</td>' +
                    '<td class="text-end text-nowrap">' + escapar(porcentaje(f.porcentajes[e.medida], e.medida === 'tarifa')) + '</td>' +
                    '<td class="text-end">' + boton + '</td>';
            } else if (e.tipo === 'balance') {
                celdas = '<td class="text-end">' + entero.format(f.llegan) + '</td><td class="text-end">' + entero.format(f.salen) +
                    '</td><td class="text-end">' + diferencia(f.diferencia) + '</td>';
            } else {
                celdas = '<td class="text-end">' + entero.format(f.actual) + '</td><td class="text-end">' + entero.format(f.anterior) +
                    '</td><td class="text-end">' + diferencia(f.diferencia) + '</td><td class="text-end text-nowrap">' +
                    escapar(f.anterior ? porcentaje(f.variacion, true) : 'Sin viajes antes') + '</td>';
            }
            return '<tr><th scope="row">' + escapar(f.nombre) +
                (e.tipo === 'destinos' && e.nivel === 'localidad' && !e.provinciaId ? '<small class="d-block text-muted">' + escapar(f.provincia) + '</small>' : '') +
                '</th>' + celdas + '</tr>';
        }).join(''));
    }
    function viajes(e) {
        var lista = e.viajes.filter(function (v) {
            return (!e.provinciaId || Number(v.ProvID) === e.provinciaId) &&
                (!e.localidad || Number(v.ProvID) + ':' + Number(v.LocID || 0) === e.localidad);
        }).sort(function (a, b) { return (fecha(b.Fecha_Fin) - fecha(a.Fecha_Fin)) || b.Viaje_ID - a.Viaje_ID; });
        nodo(e, 'viajes-total').textContent = entero.format(lista.length) + ' viajes en la selección.';
        if (!lista.length) SGTL.tabla.vacia(nodo(e, 'viajes'), 6);
        else SGTL.tabla.llenar(nodo(e, 'viajes'), paginar(e, lista, 'Viajes', viajes).map(function (v) {
            var fin = fecha(v.Fecha_Fin);
            return '<tr><td class="text-center">' + escapar(v.Viaje_ID) + '</td><td class="text-nowrap">' + escapar(fin ? SGTL.fecha(fin) : '—') +
                '</td><td>' + escapar(v.Cliente) + '</td><td>' + escapar(v.Origen || 'Sin origen') + ' → ' + escapar(v.Destino || 'Sin destino') +
                '</td><td>' + SGTL.estadoViaje(v.Estado) + '</td><td class="text-center">' +
                SGTL.botonFila('ver', { id: v.Viaje_ID }) + '</td></tr>';
        }).join(''));
    }
    function seleccionar(e, f) {
        e.paginaViajes = 1;
        if (e.nivel === 'provincia') {
            e.provinciaId = f.id;
            e.nivel = 'localidad';
            e.localidad = '';
            e.paginaRanking = 1;
            renderizar(e);
        } else {
            e.localidad = f.clave;
            viajes(e);
            if (e.mapa && e.coordenadas && e.coordenadas[f.id]) e.mapa.setView(e.coordenadas[f.id], 9);
        }
    }
    function titulo(e) {
        return e.tipo === 'destinos' ? medidas[e.medida] + ' por ' + (e.nivel === 'provincia' ? 'provincia' : 'localidad') + ' de destino' :
            e.tipo === 'balance' ? 'Balance de llegadas y salidas' : 'Viajes contra el período anterior';
    }
    function leyenda(e) {
        if (e.tipo !== 'destinos') return '<div class="d-flex flex-wrap align-items-center gap-2 small mt-2">' +
            '<span class="dash-escala-paso dash-mapa-menos-3" aria-hidden="true"></span><span>' +
            (e.tipo === 'balance' ? 'Más salidas (negativo)' : 'Caída de viajes (negativo)') + '</span>' +
            '<span class="dash-escala-paso dash-calor-cero" aria-hidden="true"></span><span>Sin diferencia</span>' +
            '<span class="dash-escala-paso dash-mapa-mas-3" aria-hidden="true"></span><span>' +
            (e.tipo === 'balance' ? 'Más llegadas (positivo)' : 'Crecimiento de viajes (positivo)') + '</span>' +
            '<span>Escala simétrica: −' + entero.format(e.maximo) + ' a +' + entero.format(e.maximo) + ' viajes.</span></div>';
        return '<div class="d-flex flex-wrap align-items-center gap-1 small text-muted mt-2"><span>Menos</span>' +
            [1, 2, 3, 4, 5, 6, 7, 8].map(function (i) { return '<span class="dash-escala-paso dash-calor-' + i + '" aria-hidden="true"></span>'; }).join('') +
            '<span>Más · Máximo: ' + escapar(valor(e.maximo, e.medida)) + '</span></div>' +
            '<p class="small text-muted mt-2 mb-0">Gris: sin dato. Blanco: cero.' +
            (e.nivel === 'localidad' ? ' El tamaño del círculo indica ' + medidas[e.medida].toLowerCase() + '.' : '') + '</p>';
    }
    function renderizar(e) {
        var raiz = document.getElementById(e.id);
        if (!raiz) return Promise.resolve();
        e.token++;
        e.bloqueado = false;
        quitarMapa(e);
        e.resultado = e.tipo === 'destinos' ? SGTLGeografiaTableros.destinos(e.viajes, { nivel: e.nivel, provinciaId: e.provinciaId }) :
            e.tipo === 'balance' ? SGTLGeografiaTableros.balance(e.viajes) : SGTLGeografiaTableros.comparar(e.viajes, e.anteriores);
        e.filas = e.resultado.filas.slice().sort(function (a, b) {
            var va = e.tipo === 'destinos' ? a.valores[e.medida] : Math.abs(a.diferencia);
            var vb = e.tipo === 'destinos' ? b.valores[e.medida] : Math.abs(b.diferencia);
            return (vb == null ? -1 : vb) - (va == null ? -1 : va) || a.nombre.localeCompare(b.nombre, 'es');
        });
        e.maximo = e.filas.reduce(function (max, f) {
            return Math.max(max, e.tipo === 'destinos' ? f.valores[e.medida] || 0 : Math.abs(f.diferencia));
        }, 0);
        var encabezado = document.getElementById('titulo-provincias');
        if (e.tipo === 'destinos' && encabezado) encabezado.textContent = titulo(e);
        if (!e.filas.length) {
            raiz.innerHTML = '<p class="text-muted mb-0" role="status">No hubo viajes finalizados en el período.</p>';
            e.pendiente = false;
            return Promise.resolve();
        }
        var controles = e.tipo === 'destinos' ? radios(e, 'medida', medidas, 'Elegir qué medir') +
            radios(e, 'nivel', { provincia: 'Provincia', localidad: 'Localidad' }, 'Agrupar por') +
            (e.nivel === 'localidad' ? '<button type="button" class="btn btn-outline-secondary btn-sm mb-3" data-pais>Ver todo el país</button>' : '') : '';
        var titulos = e.tipo === 'destinos' ? [e.nivel === 'provincia' ? 'Provincia' : 'Localidad', medidas[e.medida],
        e.medida === 'tarifa' ? 'Vs. promedio general' : '% del total visible', 'Acciones'] :
            e.tipo === 'balance' ? ['Provincia', 'Llegan', 'Salen', 'Diferencia'] : ['Provincia', 'Actual', 'Anterior', 'Diferencia', 'Variación'];
        var ayuda = '';
        if (e.tipo === 'destinos') {
            ayuda = 'Total de la selección: ' + valor(e.resultado.total.valores[e.medida], e.medida) + '.';
            if (e.medida === 'tarifa') ayuda += ' El promedio general del período es ' + valor(e.resultado.promedioPeriodo, 'tarifa') +
                '. Se divide la suma de importes por la suma de km de los mismos viajes con importe válido y km mayor que cero.';
            var sinDato = e.resultado.total[e.medida === 'tarifa' ? 'sinTarifa' : e.medida === 'km' ? 'sinKm' : 'sinImporte'];
            if (e.medida !== 'viajes' && sinDato) ayuda += ' No se incluyeron ' + entero.format(sinDato) + ' viajes sin datos suficientes para esta medida.';
            if (e.provinciaId) ayuda += ' Provincia seleccionada: ' + e.filas[0].provincia + '.';
        } else if (e.tipo === 'balance') ayuda = 'Diferencia = llegan − salen. Se cuentan los orígenes y destinos de viajes finalizados en el período, según su fecha de fin. No representa camiones disponibles en tiempo real.';
        else ayuda = 'Actual: ' + SGTL.fecha(e.opciones.desde) + ' al ' + SGTL.fecha(e.opciones.hasta) +
            '. Anterior: ' + SGTL.fecha(e.opciones.antDesde) + ' al ' + SGTL.fecha(e.opciones.antHasta) + '. Diferencia = actual − anterior.';
        raiz.innerHTML = controles + '<p class="small text-muted" id="' + e.id + '-ayuda">' + escapar(ayuda) + '</p>' +
            '<div class="row g-3 dash-mapas-panel"><div class="col-12 col-xl-6"><div id="' + e.id + '-mapa" class="dash-mapa" role="region" aria-label="' + escapar(titulo(e)) +
            '" aria-describedby="' + e.id + '-ayuda"></div>' + leyenda(e) + '<p class="small text-muted mt-2 mb-0" id="' + e.id + '-ubicacion"></p>' +
            '<p class="small text-muted mt-2 mb-0">Límites del Instituto Geográfico Nacional. Coordenadas de Georef.</p></div>' +
            '<div class="col-12 col-xl-6"><h3 class="h6">' + (e.tipo === 'destinos' ? 'Ranking de destinos' : 'Detalle por provincia') + '</h3>' + tabla(e, titulos, titulo(e)) + '</div></div>' +
            (e.tipo === 'destinos' ? '<p class="small mt-3 mb-2" id="' + e.id + '-viajes-total" role="status"></p><div class="table-responsive"><table class="table table-sm align-middle mb-0">' +
                '<caption class="visually-hidden">Viajes de la selección</caption><thead><tr><th>Número</th><th>Fin</th><th>Cliente</th><th>Origen y destino</th><th>Estado</th><th>Acciones</th></tr></thead><tbody id="' +
                e.id + '-viajes"></tbody></table></div><ul id="' + e.id + '-viajes-paginas"></ul>' : '');
        ranking(e);
        if (e.tipo === 'destinos') {
            viajes(e);
            raiz.onchange = function (evento) {
                var radio = evento.target;
                if (!radio.matches('input[data-campo]') || !radio.checked) return;
                e[radio.dataset.campo] = radio.value;
                if (radio.dataset.campo === 'nivel') { e.provinciaId = 0; e.localidad = ''; }
                e.paginaRanking = e.paginaViajes = 1;
                renderizar(e);
            };
            raiz.onclick = function (evento) {
                if (evento.target.closest('[data-pais]')) {
                    e.nivel = 'provincia'; e.provinciaId = 0; e.localidad = ''; e.paginaRanking = e.paginaViajes = 1;
                    renderizar(e);
                    return;
                }
                var boton = evento.target.closest('#' + e.id + '-ranking [data-accion="ver"]');
                if (!boton) return;
                var f = e.filas.find(function (item) { return item.clave === boton.dataset.id; });
                if (f) seleccionar(e, f);
            };
        }
        e.pendiente = true;
        return dibujarMapa(e);
    }
    function clase(e, f) {
        var n = f && (e.tipo === 'destinos' ? f.valores[e.medida] : f.diferencia);
        if (n == null) return 'dash-calor-vacio';
        if (!n) return 'dash-calor-cero';
        if (e.tipo === 'destinos') return 'dash-calor-' + Math.max(1, Math.ceil(n / e.maximo * 8));
        return 'dash-mapa-' + (n > 0 ? 'mas-' : 'menos-') + Math.max(1, Math.ceil(Math.abs(n) / e.maximo * 3));
    }
    function tooltip(e, f, nombre) {
        if (!f) return escapar(nombre) + ': sin viajes';
        if (e.tipo === 'destinos') return escapar(f.nombre + ': ' + valor(f.valores[e.medida], e.medida));
        if (e.tipo === 'balance') return escapar(f.nombre + ': llegan ' + f.llegan + ', salen ' + f.salen + ', diferencia ' + diferencia(f.diferencia));
        return escapar(f.nombre + ': actual ' + f.actual + ', anterior ' + f.anterior + ', diferencia ' + diferencia(f.diferencia));
    }
    function dibujarMapa(e) {
        var contenedor = nodo(e, 'mapa');
        if (!e.pendiente || e.bloqueado || !contenedor || !contenedor.offsetWidth) return Promise.resolve();
        e.pendiente = false;
        var token = e.token;
        var localidades = e.tipo === 'destinos' && e.nivel === 'localidad';
        return Promise.all([recurso('provincias'), localidades ? recurso('localidades') : Promise.resolve(null)]).then(function (recibidos) {
            if (token !== e.token || !contenedor.isConnected || e.bloqueado) return;
            if (!contenedor.offsetWidth) { e.pendiente = true; return; }
            if (!window.L) throw new Error('Mapa no disponible');
            var geo = territorio(recibidos[0]), coordenadas = recibidos[1];
            e.coordenadas = coordenadas;
            // El mapa puede destruirse al cambiar de medida antes de terminar una transición.
            e.mapa = L.map(contenedor, { attributionControl: false, scrollWheelZoom: false, zoomAnimation: false, fadeAnimation: false, zoomSnap: 0.25 });
            e.mapa.setView([-38.4, -63.6], 4);
            var porId = Object.create(null), provincia;
            if (!localidades) e.filas.forEach(function (f) { porId[f.id] = f; });
            var capaMapa = L.geoJSON(geo, {
                style: function (f) {
                    var fila = porId[f.properties.prov_id];
                    return { className: clase(e, fila) + (e.tipo === 'destinos' && !localidades && fila ? ' dash-mapa-activa' : '') };
                },
                onEachFeature: function (f, capa) {
                    if (Number(f.properties.prov_id) === e.provinciaId) provincia = capa;
                    if (localidades) return;
                    var fila = porId[f.properties.prov_id];
                    capa.bindTooltip(tooltip(e, fila, f.properties.nombre));
                    if (e.tipo === 'destinos' && fila) capa.on('click', function () { seleccionar(e, fila); });
                }
            }).addTo(e.mapa);
            var puntos = [], sinUbicacion = 0;
            if (localidades) e.filas.slice().reverse().forEach(function (f) {
                var posicion = coordenadas[f.id];
                if (!posicion || !f.id) { sinUbicacion += f.valores.viajes; return; }
                puntos.push(posicion);
                var n = f.valores[e.medida];
                L.circleMarker(posicion, {
                    radius: 4 + (e.maximo > 0 && n > 0 ? 12 * Math.sqrt(n / e.maximo) : 0),
                    className: clase(e, f) + ' dash-mapa-activa'
                }).bindTooltip(tooltip(e, f)).on('click', function () {
                    seleccionar(e, f);
                }).addTo(e.mapa);
            });
            else {
                var ids = new Set(geo.features.map(function (f) { return Number(f.properties.prov_id); }));
                e.filas.forEach(function (f) {
                    if (!ids.has(f.id)) sinUbicacion += e.tipo === 'destinos' ? f.valores.viajes : e.tipo === 'balance' ? f.llegan + f.salen : f.actual + f.anterior;
                });
            }
            nodo(e, 'ubicacion').textContent = sinUbicacion ? entero.format(sinUbicacion) +
                (e.tipo === 'balance' ? ' extremos de viaje' : ' viajes') + ' sin ubicación en el mapa. Siguen incluidos en la tabla.' : '';
            var marco = capaMapa.getBounds();
            var limites = provincia ? provincia.getBounds() : puntos.length ? L.latLngBounds(puntos) : (marco.isValid() ? marco : L.latLngBounds([[-55.2, -73.6], [-21.7, -53.5]]));
            var encuadrar = function () { e.mapa.fitBounds(limites, { padding: [20, 20], maxZoom: 9, animate: false }); };
            encuadrar();
            e.mapa.on('resize', encuadrar);
        }).catch(function () {
            if (token !== e.token || !contenedor.isConnected || e.bloqueado) return;
            quitarMapa(e);
            contenedor.innerHTML = '<p class="text-muted text-center py-4 mb-0" role="status">No se pudo cargar el mapa. Podés consultar la tabla.</p>';
        });
    }
    window.SGTLMapasTableros = {
        destinos: function (id, datos) { return renderizar(estado(id, 'destinos', datos)); },
        balance: function (id, datos) { return renderizar(estado(id, 'balance', datos)); },
        comparar: function (id, actuales, anteriores, opciones) { return renderizar(estado(id, 'comparar', actuales, anteriores, opciones)); },
        limpiar: limpiar,
        alMostrar: function () {
            Object.keys(estados).forEach(function (id) {
                var e = estados[id];
                if (e.bloqueado) return;
                if (e.mapa && nodo(e, 'mapa') && nodo(e, 'mapa').offsetWidth) e.mapa.invalidateSize();
                else if (e.pendiente) dibujarMapa(e);
            });
        }
    };
})(window, document);
