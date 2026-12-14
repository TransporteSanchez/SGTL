(function () {
    'use strict';

    var DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
    var POR_PAGINA = 30;
    var LADO_FOTO = 1600;
    var MAX_PDF = 5 * 1024 * 1024;
    var estado = {
        vista: 'proximos', hoy: '', viajes: [], pedido: 0, viajeBuscado: null, choferVisto: null, nombreChofer: '',
        soloLectura: false, anio: null, cantidad: POR_PAGINA, hayMas: false, sigue: null, mapasAbiertos: {}, galpon: ''
    };
    var choferes = null;
    var rutas = {};
    var urlEvidencia = null;
    var acciones = {
        'ver-mapa': verMapa,
        iniciar: iniciarViaje,
        entregar: abrirEntrega,
        'sin-carga': registrarSinCarga,
        evidencia: abrirEvidencia,
        'ver-evidencia': verEvidencia
    };

    function porId(id) {
        return document.getElementById(id);
    }

    function diaDe(valor) {
        return String(valor || '').substring(0, 10);
    }

    function horaDe(valor) {
        return String(valor || '').substring(11, 16);
    }

    function fechaLocal(dia) {
        var partes = dia.split('-');
        return new Date(partes[0], partes[1] - 1, partes[2]);
    }

    function esDirecto(viaje) {
        return viaje.Tipo_Cliente !== 'Con_plataforma';
    }

    function viajePorId(id) {
        return estado.viajes.find(function (viaje) { return String(viaje.Viaje_ID) === String(id); });
    }

    function mensaje(texto) {
        return '<p class="text-muted text-center my-5">' + texto + '</p>';
    }

    function tituloDia(dia) {
        var diferencia = Math.round((fechaLocal(dia) - fechaLocal(estado.hoy)) / 86400000);
        var nombre = DIAS[fechaLocal(dia).getDay()] + ' ' + SGTL.fecha(dia);
        var cercano = { '-1': 'Ayer', 0: 'Hoy', 1: 'Mañana' }[diferencia];
        return cercano ? cercano + ' · ' + nombre : nombre.charAt(0).toUpperCase() + nombre.slice(1);
    }

    function horario(viaje) {
        var fin = horaDe(viaje.Fecha_Fin);
        var otroDia = diaDe(viaje.Fecha_Fin) !== diaDe(viaje.Fecha_Inicio);
        return horaDe(viaje.Fecha_Inicio) + (fin ? ' a ' + fin + (otroDia ? ' del ' + SGTL.fecha(diaDe(viaje.Fecha_Fin)) : '') : '');
    }

    function atraso(viaje) {
        if (!esDirecto(viaje)) return '';
        if (viaje.Estado === 'Registrado' && diaDe(viaje.Fecha_Inicio) < estado.hoy) return 'Quedó sin iniciar';
        if (viaje.Estado === 'En_viaje' && diaDe(viaje.Fecha_Fin || viaje.Fecha_Inicio) < estado.hoy) return 'Entrega sin registrar';
        return '';
    }

    function etiquetas(viaje) {
        var atrasado = atraso(viaje);
        return SGTL.estadoViaje(viaje.Estado) +
            (viaje.Resultado_Entrega ? '<div class="mt-1">' + SGTL.estado(viaje.Resultado_Entrega, viaje.Resultado_Entrega === 'Rechazo' ? 'Con rechazo' : '') + '</div>' : '') +
            (atrasado ? '<div class="mt-1">' + SGTL.estado(atrasado, atrasado, 'amarillo') + '</div>' : '');
    }

    function lugar(etiqueta, nombre, direccion) {
        return '<li><span class="visually-hidden">' + etiqueta + ': </span>' +
            '<div class="fw-semibold">' + SGTL.escapar(nombre || direccion || '—') + '</div>' +
            (nombre && direccion ? '<div class="text-muted small">' + SGTL.escapar(direccion) + '</div>' : '') + '</li>';
    }

    function mapaAbierto(viaje) {
        var elegido = estado.mapasAbiertos[viaje.Viaje_ID];
        return elegido === undefined ? viaje.Viaje_ID === estado.sigue : elegido;
    }

    function letras(viaje) {
        if (!estado.galpon) return '';
        return '<div class="form-text">B: origen · ' +
            (viaje.Estado === 'Sin_carga' ? 'C' : 'C: destino · D') +
            ': galpón, donde empieza y termina el recorrido.</div>';
    }

    function mapa(viaje) {
        if (!viaje.Maps_Url) return '<div class="form-text">No hay dirección cargada para mostrar el recorrido en el mapa.</div>';
        var abierto = mapaAbierto(viaje);
        return '<div class="d-flex flex-wrap gap-3">' +
            '<button type="button" class="btn btn-link px-0" data-accion="ver-mapa" data-id="' + viaje.Viaje_ID + '" aria-expanded="' + abierto + '">' +
            '<i class="bi bi-map me-1" aria-hidden="true"></i>' + (abierto ? 'Ocultar mapa' : 'Ver mapa') + '</button>' +
            '<a class="btn btn-link px-0" href="' + SGTL.escapar(viaje.Maps_Url) + '" target="_blank" rel="noopener">' +
            '<i class="bi bi-box-arrow-up-right me-1" aria-hidden="true"></i>Abrir en Google Maps</a></div>' +
            (abierto ? '<div class="sgtl-mapa-chofer border rounded bg-light d-flex align-items-center justify-content-center" data-mapa="' + viaje.Viaje_ID + '"></div>' +
                letras(viaje) : '');
    }

    function dato(etiqueta, valor) {
        return '<div class="col-6 col-sm-4 sgtl-dato mb-2"><span class="sgtl-dato-etiqueta">' + etiqueta + '</span>' +
            '<div class="sgtl-dato-valor">' + valor + '</div></div>';
    }

    function distancia(viaje) {
        var km = Number(String(viaje.Distancia_KM).replace(',', '.'));
        if (viaje.Estado === 'Sin_carga' && viaje.Km_Ida != null) {
            return dato('Recorrido completo', SGTL.km(viaje.Km_Ida * 2) + ' km<div class="suave">galpón → origen → galpón</div>');
        }
        if (km && viaje.Km_Ida != null && viaje.Km_Vuelta != null) {
            return dato('Recorrido completo', SGTL.km(viaje.Km_Ida + km + viaje.Km_Vuelta) + ' km<div class="suave">' +
                SGTL.km(km) + ' km de origen a destino</div>');
        }
        return dato('Distancia', km ? SGTL.km(km) + ' km<div class="suave">de origen a destino</div>' : '');
    }

    function datos(viaje) {
        var html = dato('Camión', SGTL.escapar(viaje.Camion)) + distancia(viaje);
        if (viaje.Salida_Real) html += dato('Salida real', horaDe(viaje.Salida_Real));
        if (viaje.Num_Remito) html += dato('Número de remito', SGTL.escapar(viaje.Num_Remito));
        if (!esDirecto(viaje) && viaje.Num_Transporte) html += dato('N° transporte SAP', SGTL.escapar(viaje.Num_Transporte));
        if (!esDirecto(viaje) && viaje.Num_de_Carga) html += dato('N° entrega Rukas', SGTL.escapar(viaje.Num_de_Carga));
        if (viaje.Fecha_Entrega) html += dato(viaje.Estado === 'Sin_carga' ? 'Fecha' : 'Fecha de entrega', SGTL.fecha(viaje.Fecha_Entrega));
        if (viaje.Tiene_Evidencia) {
            html += dato('Evidencia', '<button type="button" class="btn btn-link p-0 align-baseline" data-accion="ver-evidencia" data-id="' + viaje.Viaje_ID + '">' +
                '<i class="bi bi-paperclip" aria-hidden="true"></i> Ver evidencia</button>');
        }
        return html;
    }

    function boton(viaje, accion, texto, icono, clase, motivo) {
        var idMotivo = 'motivo-' + accion + '-' + viaje.Viaje_ID;
        return '<button type="button" class="btn ' + clase + ' flex-fill flex-md-grow-0"' +
            (motivo ? ' disabled aria-describedby="' + idMotivo + '"' : ' data-accion="' + accion + '" data-id="' + viaje.Viaje_ID + '"') + '>' +
            '<i class="bi ' + icono + ' me-1" aria-hidden="true"></i>' + texto + '</button>' +
            (motivo ? '<div id="' + idMotivo + '" class="form-text mt-0 w-100">' + SGTL.escapar(motivo) + '.</div>' : '');
    }

    function motivoIniciar(viaje, proforma) {
        var inicio = diaDe(viaje.Fecha_Inicio);
        if (proforma) return 'No se puede iniciar el viaje: está en la proforma ' + proforma;
        if (inicio === estado.hoy) return '';
        return 'No se puede iniciar el viaje: ' + (inicio > estado.hoy ? 'es' : 'era') + ' del ' + SGTL.fecha(inicio) +
            '. Si sale hoy, es necesario que administración corrija la fecha y la hora';
    }

    function pie(viaje) {
        if (estado.soloLectura) return '';
        var proforma = viaje.EnProforma_Estado === 'Generada' || viaje.EnProforma_Estado === 'Aceptada' ? viaje.EnProforma_Numero || 'emitida' : '';
        var contenido = '';
        if (viaje.Estado === 'Cancelado') {
            contenido = '<div class="form-text mt-0">Este viaje se canceló.</div>';
        } else if (!esDirecto(viaje)) {
            contenido = '<div class="form-text mt-0">Este viaje lo sigue la plataforma del cliente: la entrega y el remito se registran ahí.</div>';
        } else if (viaje.Estado === 'Registrado') {
            contenido = boton(viaje, 'iniciar', 'Iniciar viaje', 'bi-play-circle', 'btn-success', motivoIniciar(viaje, proforma));
        } else if (viaje.Estado === 'En_viaje') {
            contenido = boton(viaje, 'entregar', 'Registrar entrega', 'bi-check2-circle', 'btn-success',
                proforma && 'No se puede registrar la entrega: el viaje está en la proforma ' + proforma) +
                boton(viaje, 'sin-carga', 'Registrar sin carga', 'bi-slash-circle', 'btn-outline-secondary',
                    proforma && 'No se puede registrar sin carga: el viaje está en la proforma ' + proforma);
        } else if (viaje.Estado === 'Entregado' && viaje.Tiene_Evidencia) {
            contenido = boton(viaje, 'evidencia', 'Reemplazar evidencia', 'bi-camera', 'btn-outline-primary');
        }
        return contenido && '<div class="card-footer d-flex flex-wrap align-items-center gap-2 p-3 px-md-4">' + contenido + '</div>';
    }

    function tarjeta(viaje) {
        return '<div class="col-12 col-xl-6"><article id="viaje-' + viaje.Viaje_ID + '" class="card sgtl-viaje-chofer mb-0" aria-label="Viaje #' + viaje.Viaje_ID + '">' +
            '<div class="card-body p-3 px-md-4"><div class="d-flex justify-content-between align-items-start gap-2">' +
            '<div><div class="fs-5 fw-bold">' + horario(viaje) + '</div>' +
            '<div class="text-muted">Viaje #' + viaje.Viaje_ID + (viaje.Cliente ? ' · ' + SGTL.escapar(viaje.Cliente) : '') + '</div></div>' +
            '<div class="text-end flex-shrink-0">' + etiquetas(viaje) + '</div></div>' +
            '<ol class="sgtl-recorrido list-unstyled mt-3 mb-1">' + lugar('Origen', viaje.Origen, viaje.Origen_Direccion) +
            lugar('Destino', viaje.Destino, viaje.Destino_Direccion) + '</ol>' +
            '<div data-mapa-de="' + viaje.Viaje_ID + '">' + mapa(viaje) + '</div>' +
            '<div class="row gx-3 mt-2">' + datos(viaje) + '</div></div>' + pie(viaje) + '</article></div>';
    }

    function sinMapa(contenedor) {
        contenedor.innerHTML = '<p class="text-muted small text-center m-0">No se pudo cargar el mapa: abrilo en Google Maps.</p>';
    }

    function pedidoRuta(viaje) {
        var origen = viaje.Origen_Direccion + ', Argentina';
        var destino = viaje.Destino_Direccion + ', Argentina';
        if (!estado.galpon) return { origin: origen, destination: destino, travelMode: 'DRIVING' };
        var galpon = estado.galpon + ', Argentina';
        var paradas = viaje.Estado === 'Sin_carga' ? [origen] : [origen, destino];
        return {
            origin: galpon,
            destination: galpon,
            waypoints: paradas.map(function (lugar) { return { location: lugar, stopover: true }; }),
            travelMode: 'DRIVING'
        };
    }

    function dibujarMapa(contenedor) {
        var viaje = viajePorId(contenedor.dataset.mapa);
        contenedor.innerHTML = '<p class="text-muted small m-0">Cargando el mapa…</p>';
        SGTLGoogleMaps.cargar().then(function (maps) {
            return Promise.all([maps.importLibrary('maps'), maps.importLibrary('routes')]);
        }).then(function (librerias) {
            if (!contenedor.isConnected) return;
            contenedor.innerHTML = '';
            var dibujo = new librerias[1].DirectionsRenderer({
                map: new librerias[0].Map(contenedor, {
                    center: { lat: -34.6, lng: -58.4 },
                    zoom: 5,
                    gestureHandling: 'cooperative',
                    mapTypeControl: false,
                    streetViewControl: false,
                    fullscreenControl: false
                })
            });
            var pedido = pedidoRuta(viaje);
            var clave = JSON.stringify(pedido);
            if (rutas[clave]) return dibujo.setDirections(rutas[clave]);
            return new librerias[1].DirectionsService().route(pedido).then(function (ruta) {
                rutas[clave] = ruta;
                dibujo.setDirections(ruta);
            });
        }).catch(function () {
            sinMapa(contenedor);
        });
    }

    function verMapa(id) {
        var viaje = viajePorId(id);
        var lugarMapa = porId('listaViajes').querySelector('[data-mapa-de="' + id + '"]');
        estado.mapasAbiertos[id] = !mapaAbierto(viaje);
        lugarMapa.innerHTML = mapa(viaje);
        if (estado.mapasAbiertos[id]) dibujarMapa(lugarMapa.querySelector('[data-mapa]'));
    }

    function viajeQueSigue() {
        var siguiente = estado.viajes.find(function (viaje) { return viaje.Estado === 'En_viaje'; }) ||
            estado.viajes.find(function (viaje) { return viaje.Estado === 'Registrado' && diaDe(viaje.Fecha_Inicio) === estado.hoy; });
        return siguiente ? siguiente.Viaje_ID : null;
    }

    function dibujar() {
        var lista = porId('listaViajes');
        if (!estado.viajes.length) {
            var quien = estado.soloLectura ? SGTL.escapar(estado.nombreChofer) + ' no tiene' : 'No tenés';
            lista.innerHTML = mensaje(estado.vista === 'anteriores'
                ? quien + ' viajes anteriores en ' + estado.anio + '.'
                : quien + ' viajes para hoy ni para los próximos días.');
            return;
        }
        estado.sigue = estado.vista === 'proximos' ? viajeQueSigue() : null;
        var grupos = [];
        estado.viajes.forEach(function (viaje) {
            var ultimo = grupos[grupos.length - 1];
            if (ultimo && ultimo.dia === diaDe(viaje.Fecha_Inicio)) ultimo.viajes.push(viaje);
            else grupos.push({ dia: diaDe(viaje.Fecha_Inicio), viajes: [viaje] });
        });
        lista.innerHTML = grupos.map(function (grupo) {
            return '<section class="sgtl-bloque"><h2 class="sgtl-bloque-titulo">' + tituloDia(grupo.dia) + '</h2>' +
                '<div class="row g-3 align-items-start">' + grupo.viajes.map(tarjeta).join('') + '</div></section>';
        }).join('') + (estado.vista === 'anteriores' && estado.hayMas
            ? '<div class="text-center mt-3"><button type="button" class="btn btn-outline-primary" data-accion="ver-mas">Ver más viajes</button></div>'
            : '');
        lista.querySelectorAll('[data-mapa]').forEach(dibujarMapa);
    }

    function mostrarChoferes() {
        var select = porId('choferHojaDeRuta');
        if (!choferes) {
            choferes = SGTL.ajax({ url: SGTL.api + '/HojaDeRuta/ChoferesParaVer', type: 'GET' }, 'No se pudieron cargar los choferes.').then(function (lista) {
                lista.forEach(function (chofer) {
                    select.append(new Option(chofer.Apellido.trim() + ', ' + chofer.Nombre.trim() +
                        (chofer.DNI ? ' (DNI ' + String(chofer.DNI).trim() + ')' : '') +
                        (chofer.EstadoChofer === 'Inactivo' ? ' (inactivo)' : ''), chofer.Chofer_ID));
                });
                SelectClientePredictivo.inicializar('choferHojaDeRuta', { idCampo: 'choferHojaDeRutaBuscar', placeholder: 'Buscá un chofer', textoVacio: 'No hay choferes que coincidan.' });
            }, function (error) {
                choferes = null;
                SGTL.toastError(error.mensajeUsuario);
            });
        }
        choferes.then(function () {
            select.value = estado.choferVisto || '';
            SelectClientePredictivo.sincronizar('choferHojaDeRuta');
        });
    }

    function irAlViajePedido() {
        var id = estado.viajeBuscado;
        if (!id) return;
        var buscada = porId('viaje-' + id);
        if (!buscada && estado.vista === 'proximos') return cargar('anteriores');
        estado.viajeBuscado = null;
        if (!buscada) {
            SGTL.toastError('El viaje #' + id + ' no está en ' + (estado.soloLectura ? 'la hoja de ruta de ' + estado.nombreChofer : 'tu hoja de ruta') + '.');
            return cargar('proximos');
        }
        buscada.classList.add('border', 'border-2', 'border-primary');
        buscada.scrollIntoView({ block: 'start', behavior: 'smooth' });
    }

    function mostrar(respuesta) {
        var elegir = !respuesta.Vinculado && respuesta.Puede_Ver_Todas;
        estado.hoy = diaDe(respuesta.Hoy);
        estado.soloLectura = !!respuesta.Solo_Lectura;
        estado.nombreChofer = respuesta.Chofer;
        estado.choferVisto = respuesta.Chofer_ID || estado.choferVisto;
        estado.galpon = respuesta.Galpon || '';
        porId('subtituloHojaDeRuta').textContent = estado.soloLectura
            ? 'Los viajes de ' + respuesta.Chofer + ', para ver: los cambios se hacen en Gestionar viajes.'
            : elegir ? 'Los viajes de cada chofer: el recorrido, el camión y la entrega.' : 'Tus viajes: el recorrido, el camión y la entrega.';
        porId('bloqueChofer').classList.toggle('d-none', !respuesta.Puede_Ver_Todas);
        porId('sinChofer').classList.toggle('d-none', respuesta.Vinculado || elegir);
        porId('contenidoHojaDeRuta').classList.toggle('d-none', !respuesta.Vinculado);
        porId('listaViajes').classList.toggle('d-none', !respuesta.Vinculado);
        porId('ayudaChofer').classList.toggle('d-none', !elegir);
        if (respuesta.Puede_Ver_Todas) mostrarChoferes();
        if (!respuesta.Vinculado) return;
        estado.anio = respuesta.Anio;
        estado.hayMas = respuesta.Hay_Mas;
        estado.viajes = respuesta.Viajes;
        if (respuesta.Anios) {
            porId('anioHojaDeRuta').innerHTML = respuesta.Anios.map(function (anio) { return '<option>' + anio + '</option>'; }).join('');
            porId('anioHojaDeRuta').value = respuesta.Anio;
        }
        document.querySelector('[data-cantidad-de="proximos"]').textContent = '(' + respuesta.Cantidad_Proximos + ')';
        document.querySelector('[data-cantidad-de="anteriores"]').textContent = '(' + respuesta.Cantidad_Anteriores + ')';
        dibujar();
        irAlViajePedido();
    }

    function cargar(vista) {
        if (vista) {
            estado.vista = vista;
            estado.cantidad = POR_PAGINA;
            porId(vista === 'anteriores' ? 'vistaAnteriores' : 'vistaProximos').checked = true;
            porId('listaViajes').innerHTML = mensaje('Cargando…');
        }
        porId('bloqueAnio').classList.toggle('d-none', estado.vista !== 'anteriores');
        var pedido = ++estado.pedido;
        var datosPedido = { vista: estado.vista, cantidad: estado.cantidad };
        if (estado.anio) datosPedido.anio = estado.anio;
        if (estado.choferVisto) datosPedido.choferId = estado.choferVisto;
        else if (estado.viajeBuscado) datosPedido.viajeId = estado.viajeBuscado;
        SGTL.ajax({ url: SGTL.api + '/HojaDeRuta', type: 'GET', data: datosPedido },
            'No se pudo cargar tu hoja de ruta. Revisá la conexión y probá de nuevo.').then(function (respuesta) {
            if (pedido === estado.pedido) mostrar(respuesta);
        }, function (error) {
            if (pedido !== estado.pedido) return;
            if (error.xhr.status !== 401) porId('listaViajes').innerHTML = mensaje('No se pudo cargar tu hoja de ruta.');
            SGTL.toastError(error.mensajeUsuario);
        });
    }

    function verMas(boton) {
        SGTL.procesando(boton, 'Cargando…');
        estado.cantidad += POR_PAGINA;
        cargar();
    }

    function terminar(texto) {
        SGTL.toastExito(texto);
        cargar();
    }

    function ubicacionActual() {
        return new Promise(function (resolver) {
            if (!navigator.geolocation) return resolver(null);
            setTimeout(function () { resolver(null); }, 10000);
            navigator.geolocation.getCurrentPosition(function (posicion) {
                resolver({ Latitud: posicion.coords.latitude, Longitud: posicion.coords.longitude });
            }, function () { resolver(null); }, { enableHighAccuracy: true, maximumAge: 60000 });
        });
    }

    function iniciarViaje(id) {
        var viaje = viajePorId(id);
        SGTL.confirmar({
            titulo: '¿Iniciar el viaje #' + id + '?',
            mensaje: viaje.Origen + ' → ' + viaje.Destino + '. Se guarda la hora de salida y, si el celular lo permite, dónde estás.',
            verbo: 'Iniciar viaje',
            accion: function () {
                return ubicacionActual().then(function (ubicacion) {
                    return SGTL.ajax({
                        url: SGTL.api + '/HojaDeRuta/Viajes/' + id + '/Iniciar',
                        type: 'POST',
                        contentType: 'application/json',
                        data: JSON.stringify(ubicacion)
                    }, 'No se pudo iniciar el viaje. Probá de nuevo.');
                });
            }
        }).then(function (hecho) {
            if (hecho) terminar('Viaje #' + id + ' en viaje.');
        });
    }

    function registrarSinCarga(id) {
        SGTL.confirmar({
            titulo: '¿Registrar el viaje #' + id + ' sin carga?',
            mensaje: 'Llegaste a ' + viajePorId(id).Origen + ' y no había carga: el viaje se cierra así. Si después hay carga, administración registra otro viaje.',
            verbo: 'Registrar sin carga',
            motivo: { etiqueta: 'Observación', obligatorio: false, ayuda: 'Opcional. Queda en el viaje. Por ejemplo: la planta no tenía la carga lista.' },
            accion: function (observacion) {
                return SGTL.ajax({
                    url: SGTL.api + '/HojaDeRuta/Viajes/' + id + '/SinCarga',
                    type: 'POST',
                    contentType: 'application/json',
                    data: JSON.stringify({ Observacion: observacion || null })
                }, 'No se pudo registrar el viaje sin carga. Probá de nuevo.');
            }
        }).then(function (hecho) {
            if (hecho) terminar('Viaje #' + id + ' sin carga.');
        });
    }

    function esPdf(archivo) {
        return archivo.type === 'application/pdf' || /\.pdf$/i.test(archivo.name);
    }

    function problemaArchivo(archivo) {
        if (esPdf(archivo)) return archivo.size > MAX_PDF ? 'El PDF no puede pesar más de 5 MB.' : '';
        return archivo.type && archivo.type.indexOf('image/') !== 0 ? 'Tiene que ser una foto (JPG, PNG o WEBP) o un PDF.' : '';
    }

    function reglaArchivo(id) {
        return {
            id: id,
            requerido: 'Elegí la foto o el PDF del remito.',
            validar: function (valor, campo) { return problemaArchivo(campo.files[0]); }
        };
    }

    function achicarFoto(archivo) {
        return new Promise(function (resolver, rechazar) {
            var imagen = new Image();
            imagen.onload = function () {
                var escala = Math.min(1, LADO_FOTO / Math.max(imagen.naturalWidth, imagen.naturalHeight));
                var lienzo = document.createElement('canvas');
                lienzo.width = Math.round(imagen.naturalWidth * escala);
                lienzo.height = Math.round(imagen.naturalHeight * escala);
                lienzo.getContext('2d').drawImage(imagen, 0, 0, lienzo.width, lienzo.height);
                URL.revokeObjectURL(imagen.src);
                lienzo.toBlob(resolver, 'image/jpeg', 0.85);
            };
            imagen.onerror = function () {
                URL.revokeObjectURL(imagen.src);
                rechazar({ mensajeUsuario: 'No se pudo leer la foto. Probá con otra o con un PDF.' });
            };
            imagen.src = URL.createObjectURL(archivo);
        });
    }

    function leerBase64(archivo) {
        return new Promise(function (resolver, rechazar) {
            var lector = new FileReader();
            lector.onload = function () { resolver(lector.result.split(',')[1]); };
            lector.onerror = rechazar;
            lector.readAsDataURL(archivo);
        });
    }

    function subirEvidencia(id, archivo) {
        var pdf = esPdf(archivo);
        return (pdf ? Promise.resolve(archivo) : achicarFoto(archivo)).then(leerBase64).then(function (contenido) {
            return SGTL.ajax({
                url: SGTL.api + '/HojaDeRuta/Viajes/' + id + '/Evidencia',
                type: 'POST',
                contentType: 'application/json',
                data: JSON.stringify({
                    Nombre_Archivo: pdf ? archivo.name : archivo.name.replace(/\.\w+$/, '') + '.jpg',
                    Content_Type: pdf ? 'application/pdf' : 'image/jpeg',
                    ContenidoBase64: contenido
                })
            }, 'No se pudo subir la evidencia. Probá de nuevo.');
        });
    }

    function resumen(viaje) {
        return viaje.Destino + (viaje.Cliente ? ' · ' + viaje.Cliente : '');
    }

    function errorFechaEntrega(valor) {
        var fecha = SGTL.leerFecha(valor);
        var inicio = diaDe(viajePorId(porId('entregaViajeId').value).Fecha_Inicio);
        if (!fecha) return 'Escribila como DD/MM/AAAA.';
        if (SGTL.fechaISO(fecha) < inicio) return 'No puede ser anterior al inicio del viaje (' + SGTL.fecha(inicio) + ').';
        return SGTL.fechaISO(fecha) > estado.hoy ? 'No puede ser posterior a hoy.' : '';
    }

    function pedirEvidencia(viaje) {
        var obligatoria = !viaje.Tiene_Evidencia;
        reglaEvidenciaEntrega.requerido = obligatoria ? 'Elegí la foto o el PDF del remito.' : '';
        porId('entregaEvidenciaMarca').classList.toggle('d-none', !obligatoria);
        porId('entregaEvidenciaActual').classList.toggle('d-none', obligatoria);
        porId('entregaEvidenciaAyuda').textContent = (obligatoria
            ? 'Foto o PDF del remito firmado, o con la nota de rechazo.'
            : 'Ya cargaste la evidencia; para cambiarla, elegí otra.') + ' Las fotos se achican solas; el PDF, hasta 5 MB.';
    }

    function abrirEntrega(id) {
        var viaje = viajePorId(id);
        SGTL.reiniciarFormulario('#formEntrega', '#avisoEntrega');
        validadorEntrega.reiniciar();
        porId('entregaViajeId').value = id;
        porId('modalEntregaTitulo').textContent = 'Registrar entrega del viaje #' + id;
        porId('entregaResumen').textContent = resumen(viaje);
        calendarioEntrega.setDate(fechaLocal(estado.hoy));
        pedirEvidencia(viaje);
        SGTL.modal('#modalEntrega', 'show');
    }

    function guardarEntrega(evento) {
        evento.preventDefault();
        var id = porId('entregaViajeId').value;
        var viaje = viajePorId(id);
        var archivo = porId('entregaEvidencia').files[0];
        validadorEntrega.validarTodo();
        if (!SGTL.revisarFormulario('#formEntrega', '#avisoEntrega')) return;
        var entrega = JSON.stringify({
            Resultado_Entrega: porId('entregaResultado').value,
            Fecha_Entrega: SGTL.fechaISO(SGTL.leerFecha(porId('entregaFecha').value))
        });
        var listo = SGTL.procesando('#btnGuardarEntrega');
        (archivo ? subirEvidencia(id, archivo) : Promise.resolve()).then(function () {
            if (archivo) {
                viaje.Tiene_Evidencia = true;
                porId('entregaEvidencia').value = '';
                pedirEvidencia(viaje);
            }
            return SGTL.ajax({
                url: SGTL.api + '/HojaDeRuta/Viajes/' + id + '/Entrega',
                type: 'POST',
                contentType: 'application/json',
                data: entrega
            }, 'No se pudo registrar la entrega. Probá de nuevo.');
        }).then(function () {
            listo();
            SGTL.modal('#modalEntrega', 'hide');
            terminar('Viaje #' + id + ' entregado.');
        }, function (error) {
            listo();
            SGTL.avisoFormulario('#avisoEntrega', error.mensajeUsuario || 'No se pudo registrar la entrega. Probá de nuevo.');
        });
    }

    function abrirEvidencia(id) {
        SGTL.reiniciarFormulario('#formEvidencia', '#avisoEvidencia');
        validadorEvidencia.reiniciar();
        porId('evidenciaViajeId').value = id;
        porId('modalEvidenciaTitulo').textContent = 'Reemplazar evidencia del viaje #' + id;
        porId('evidenciaResumen').textContent = resumen(viajePorId(id));
        SGTL.modal('#modalEvidencia', 'show');
    }

    function guardarEvidencia(evento) {
        evento.preventDefault();
        var id = porId('evidenciaViajeId').value;
        validadorEvidencia.validarTodo();
        if (!SGTL.revisarFormulario('#formEvidencia', '#avisoEvidencia')) return;
        var listo = SGTL.procesando('#btnGuardarEvidencia');
        subirEvidencia(id, porId('evidenciaArchivo').files[0]).then(function () {
            listo();
            SGTL.modal('#modalEvidencia', 'hide');
            terminar('Evidencia del viaje #' + id + ' reemplazada.');
        }, function (error) {
            listo();
            SGTL.avisoFormulario('#avisoEvidencia', error.mensajeUsuario || 'No se pudo subir la evidencia. Probá de nuevo.');
        });
    }

    function verEvidencia(id) {
        var cuerpo = porId('verEvidenciaCuerpo');
        porId('verEvidenciaTitulo').textContent = 'Ver evidencia del viaje #' + id;
        cuerpo.innerHTML = mensaje('Cargando…');
        SGTL.modal('#modalVerEvidencia', 'show');
        fetch(SGTL.api + '/HojaDeRuta/Viajes/' + id + '/Evidencia', { headers: SGTL.encabezados() }).then(function (respuesta) {
            if (!respuesta.ok) throw respuesta;
            return respuesta.blob();
        }).then(function (archivo) {
            URL.revokeObjectURL(urlEvidencia);
            urlEvidencia = URL.createObjectURL(archivo);
            cuerpo.innerHTML = archivo.type.indexOf('image/') === 0
                ? '<img class="img-fluid rounded d-block mx-auto" alt="Evidencia del viaje #' + id + '" src="' + urlEvidencia + '">'
                : '<p class="mb-3">Es un PDF.</p><a class="btn btn-primary" href="' + urlEvidencia + '" target="_blank" rel="noopener">' +
                    '<i class="bi bi-file-earmark-pdf me-1" aria-hidden="true"></i>Abrir PDF</a>';
        }).catch(function (respuesta) {
            cuerpo.innerHTML = mensaje(SGTL.mensajeError(respuesta, 'No se pudo abrir la evidencia. Probá de nuevo.'));
        });
    }

    var viajePedido = /[?&]viaje=(\d+)/.exec(window.location.search);
    estado.viajeBuscado = viajePedido && viajePedido[1];
    var calendarioEntrega = SGTL.selectorFecha('#entregaFecha');
    var reglaEvidenciaEntrega = reglaArchivo('entregaEvidencia');
    var validadorEntrega = SGTL.validador([
        { id: 'entregaResultado', requerido: 'Seleccioná el resultado de la entrega.' },
        { id: 'entregaFecha', requerido: 'Completá la fecha de entrega.', validar: errorFechaEntrega },
        reglaEvidenciaEntrega
    ]);
    var validadorEvidencia = SGTL.validador([reglaArchivo('evidenciaArchivo')]);

    porId('vistaHojaDeRuta').addEventListener('change', function (evento) {
        cargar(evento.target.value);
    });
    porId('anioHojaDeRuta').addEventListener('change', function () {
        estado.anio = Number(this.value);
        cargar('anteriores');
    });
    porId('choferHojaDeRuta').addEventListener('change', function () {
        var id = Number(this.value);
        if (!id || id === estado.choferVisto) return;
        estado.choferVisto = id;
        estado.anio = null;
        estado.viajeBuscado = null;
        cargar('proximos');
    });
    porId('listaViajes').addEventListener('click', function (evento) {
        var elegido = evento.target.closest('[data-accion]');
        if (!elegido) return;
        if (elegido.dataset.accion === 'ver-mas') verMas(elegido);
        else acciones[elegido.dataset.accion](elegido.dataset.id);
    });
    porId('formEntrega').addEventListener('submit', guardarEntrega);
    porId('formEvidencia').addEventListener('submit', guardarEvidencia);
    porId('entregaVerEvidencia').addEventListener('click', function () {
        verEvidencia(porId('entregaViajeId').value);
    });
    porId('evidenciaVerActual').addEventListener('click', function () {
        verEvidencia(porId('evidenciaViajeId').value);
    });
    SGTLGoogleMaps.alFallarAutenticacion(function () {
        porId('listaViajes').querySelectorAll('[data-mapa]').forEach(sinMapa);
    });
    cargar('proximos');

    window.loadHeader().catch(function (error) { console.warn('No se pudo cargar el encabezado.', error); });
    window.loadFooter();
    fetch(SGTL.api + '/GestionContenido/1').then(function (respuesta) {
        if (!respuesta.ok) throw new Error('HTTP ' + respuesta.status);
        return respuesta.json();
    }).then(function (contenido) {
        window.applyStyles(contenido.Logo, contenido.ColorFondo, contenido.ColorBotonesMenu, contenido.ContenidoPiePagina);
    }).catch(function (error) { console.warn('No se pudo cargar la apariencia de SGTL.', error); });
})();
