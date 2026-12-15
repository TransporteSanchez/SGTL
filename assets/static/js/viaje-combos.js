var clientesData = {};
var ocupado = { CamionID: '', ChoferID: '' };
var revisionOcupado = 0;

function campoViaje(id) {
    return document.getElementById(id);
}

function limpio(valor) {
    return String(valor || '').trim();
}

function activo(estado) {
    return (estado || 'Activo') === 'Activo';
}

function indexar(lista, campoId) {
    var datos = {};
    lista.forEach(function (item) { datos[item[campoId]] = item; });
    return datos;
}

function pedirLista(ruta, mensaje) {
    return SGTL.ajax({ url: SGTL.api + ruta, type: 'GET' }, mensaje).catch(function (error) {
        if (error.xhr && error.xhr.status !== 404) SGTL.toastError(error.mensajeUsuario);
        return [];
    });
}

function llenarLista(id, vacio, opciones) {
    var lista = campoViaje(id);
    lista.replaceChildren(new Option(vacio, ''));
    opciones.forEach(function (opcion) { lista.append(opcion); });
}

function cargarClientesViaje() {
    return pedirLista('/Clientes', 'No se pudieron cargar los clientes. Revisá la conexión y probá de nuevo.').then(function (clientes) {
        clientesData = indexar(clientes, 'Cliente_ID');
        clientes.sort(function (a, b) { return a.Razon_Social.localeCompare(b.Razon_Social, 'es'); });
        llenarLista('clienteSelect', 'Seleccioná un cliente', clientes
            .filter(function (cliente) { return cliente.EstadoCliente; })
            .map(function (cliente) {
                var opcion = new Option(cliente.Razon_Social, cliente.Cliente_ID);
                if (cliente.Tipo_Cliente === 'Con_plataforma') opcion.dataset.etiqueta = 'Rukas';
                return opcion;
            }));
        SelectClientePredictivo.sincronizar('clienteSelect');
    });
}

function clienteConPlataforma() {
    var cliente = clientesData[campoViaje('clienteSelect').value];
    return !!cliente && cliente.Tipo_Cliente === 'Con_plataforma';
}

function aplicarReglasTipoCliente() {
    var plataforma = clienteConPlataforma();
    var marca = campoViaje('choferRequerido');
    campoViaje('grupoNumTransporte').classList.toggle('d-none', !plataforma);
    campoViaje('grupoNumeroCarga').classList.toggle('d-none', !plataforma);
    campoViaje('remitoOpcional').classList.toggle('d-none', plataforma);
    campoViaje('grupoEstadia').classList.toggle('d-none', plataforma);
    campoViaje('ayudaNumerosViaje').textContent = plataforma && !viajeBloqueado
        ? 'Se pueden cargar después. Hacen falta para marcarlo listo para facturar.' : '';
    marca.textContent = plataforma ? '(opcional)' : '*';
    marca.className = plataforma ? 'text-muted fw-normal' : 'text-danger';
    reglasViaje.chofer.requerido = plataforma ? '' : 'Seleccioná un chofer.';
    if (formularioViaje && campoViaje('choferBuscar').classList.contains('is-invalid')) formularioViaje.validar('choferBuscar');
    actualizarAvisoWhatsApp();
}

function cargarCamionesViaje() {
    return pedirLista('/Camiones', 'No se pudieron cargar los camiones. Revisá la conexión y probá de nuevo.').then(function (camiones) {
        camionesData = indexar(camiones, 'Camion_ID');
        llenarLista('camionSelect', 'Seleccioná un camión', camiones
            .filter(function (camion) { return activo(camion.EstadoCamion); })
            .map(function (camion) { return new Option(limpio(camion.Dominio), camion.Camion_ID); }));
    });
}

function textoChofer(chofer) {
    return limpio(chofer.Apellido) + ', ' + limpio(chofer.Nombre) + ' (DNI ' + limpio(chofer.DNI) + ')';
}

function nombreChofer(chofer) {
    return (limpio(chofer.Nombre) + ' ' + limpio(chofer.Apellido)).trim();
}

function cargarChoferesViaje() {
    return pedirLista('/Choferes', 'No se pudieron cargar los choferes. Revisá la conexión y probá de nuevo.').then(function (choferes) {
        choferesData = indexar(choferes, 'Chofer_ID');
        llenarLista('choferSelect', 'Seleccioná un chofer', choferes
            .filter(function (chofer) { return activo(chofer.EstadoChofer); })
            .sort(function (a, b) { return textoChofer(a).localeCompare(textoChofer(b), 'es'); })
            .map(function (chofer) { return new Option(textoChofer(chofer), chofer.Chofer_ID); }));
        SelectClientePredictivo.sincronizar('choferSelect');
    });
}

function asegurarOpcion(selector, id, texto) {
    var lista = document.querySelector(selector);
    if (id > 0 && !lista.querySelector('option[value="' + id + '"]')) lista.append(new Option(texto, id));
}

function cargarOrigenesDestinos() {
    return Promise.all([
        pedirLista('/Origen', 'No se pudieron cargar los orígenes. Revisá la conexión y probá de nuevo.'),
        pedirLista('/Destino', 'No se pudieron cargar los destinos. Revisá la conexión y probá de nuevo.')
    ]).then(function (listas) {
        origenesData = indexar(listas[0], 'Origen_ID');
        destinosData = indexar(listas[1], 'Destino_ID');
    });
}

function llenarUbicaciones(id, datos, campoId, clienteId, vacio, elegido) {
    var lista = campoViaje(id);
    lista.disabled = !clienteId;
    if (!clienteId) return llenarLista(id, 'Elegí el cliente', []);
    llenarLista(id, vacio, Object.values(datos)
        .filter(function (ubicacion) { return ubicacion.ClienteID === Number(clienteId); })
        .map(function (ubicacion) { return new Option(ubicacion.Descripcion, ubicacion[campoId]); }));
    if (elegido) lista.value = elegido;
}

function filtrarOrigenDestino(clienteId, origenId, destinoId) {
    llenarUbicaciones('origenSelect', origenesData, 'Origen_ID', clienteId, 'Seleccioná un origen', origenId);
    llenarUbicaciones('destinoSelect', destinosData, 'Destino_ID', clienteId, 'Seleccioná un destino', destinoId);
}

function alCambiarCliente() {
    var clienteId = Number(campoViaje('clienteSelect').value) || 0;
    if (!clienteConPlataforma()) {
        campoViaje('numeroTransporte').value = '';
        campoViaje('numeroCarga').value = '';
    }
    aplicarReglasTipoCliente();
    campoViaje('agregarOrigenViaje').disabled = !clienteId;
    campoViaje('agregarDestinoViaje').disabled = !clienteId;
    filtrarOrigenDestino(clienteId);
    campoViaje('distanciaKm').value = '';
    limpiarRutaViaje();
    resolverTarifa();
    actualizarAyudaAdicionales();
    if (campoViaje('clienteBuscar').classList.contains('is-invalid')) formularioViaje.validar('clienteBuscar');
}

function revisarOcupado() {
    var numero = ++revisionOcupado;
    var datos = {
        inicio: campoViaje('fechaInicio').value,
        fin: campoViaje('fechaFin').value,
        camionId: campoViaje('camionSelect').value || 0,
        choferId: campoViaje('choferSelect').value || 0,
        viajeId: campoViaje('viajeIdEdicion').value || 0,
        origenId: campoViaje('origenSelect').value || 0,
        destinoId: campoViaje('destinoSelect').value || 0
    };
    if (!datos.inicio || !datos.fin || (!datos.camionId && !datos.choferId) || campoViaje('camionSelect').disabled) return ponerOcupado([]);
    SGTL.ajax({ url: SGTL.api + '/Viajes/Ocupado', type: 'GET', data: datos }).then(function (errores) {
        if (numero === revisionOcupado) ponerOcupado(errores || []);
    }, function () { });
}

function ponerOcupado(errores) {
    ocupado = { CamionID: '', ChoferID: '' };
    errores.forEach(function (error) {
        if (error && error.PropertyName in ocupado) ocupado[error.PropertyName] = error.ErrorMessage;
    });
    if (!formularioViaje) return;
    if (campoViaje('camionSelect').value || campoViaje('camionSelect').classList.contains('is-invalid')) formularioViaje.validar('camionSelect');
    if (campoViaje('choferSelect').value || campoViaje('choferBuscar').classList.contains('is-invalid')) formularioViaje.validar('choferBuscar');
}