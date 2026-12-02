(function () {
    'use strict';

    var actual = null;

    document.body.insertAdjacentHTML('beforeend',
        '<div class="modal fade" id="altaUbicacion" tabindex="-1" data-bs-backdrop="static" aria-labelledby="altaUbicacionTitulo" aria-hidden="true">' +
        '<div class="modal-dialog modal-dialog-centered modal-lg modal-fullscreen-sm-down">' +
        '<form id="altaUbicacionForm" class="modal-content" autocomplete="off" novalidate>' +
        '<div class="modal-header">' +
        '<h2 id="altaUbicacionTitulo" class="modal-title h5"></h2>' +
        '<button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Cerrar"></button>' +
        '</div>' +
        '<div class="modal-body">' +
        '<div id="altaUbicacionAviso" class="alert alert-danger d-none" role="alert"></div>' +
        '<div class="sgtl-bloque-titulo">Datos</div>' +
        '<div class="row g-3 mb-4">' +
        '<div class="col-12 col-md-6"><label for="altaUbicacionCliente" class="form-label">Cliente</label>' +
        '<input id="altaUbicacionCliente" class="form-control" readonly></div>' +
        '<div class="col-12 col-md-6"><label for="altaUbicacionDescripcion" class="form-label">Descripción <span class="text-danger">*</span></label>' +
        '<input id="altaUbicacionDescripcion" class="form-control" maxlength="50"></div>' +
        '</div>' +
        '<div class="sgtl-bloque-titulo">Domicilio</div>' +
        '<div class="row g-3">' +
        '<div class="col-12 col-md-6"><label for="altaUbicacionProvincia" class="form-label">Provincia <span class="text-danger">*</span></label>' +
        '<select id="altaUbicacionProvincia" class="form-select"></select></div>' +
        '<div class="col-12 col-md-6"><label for="altaUbicacionLocalidad" class="form-label">Localidad <span class="text-danger">*</span></label>' +
        '<select id="altaUbicacionLocalidad" class="form-select" disabled></select></div>' +
        '<div class="col-12 col-md-8"><label for="altaUbicacionCalle" class="form-label">Calle</label>' +
        '<input id="altaUbicacionCalle" class="form-control" maxlength="50"></div>' +
        '<div class="col-12 col-md-4"><label for="altaUbicacionAltura" class="form-label">Altura</label>' +
        '<input id="altaUbicacionAltura" class="form-control" maxlength="10"></div>' +
        '</div>' +
        '</div>' +
        '<div class="modal-footer">' +
        '<button type="button" class="btn btn-light-secondary" data-bs-dismiss="modal">Cancelar</button>' +
        '<button type="submit" id="altaUbicacionGuardar" class="btn btn-primary">Guardar</button>' +
        '</div>' +
        '</form></div></div>');

    var validar = SGTL.validador([
        { id: 'altaUbicacionDescripcion', requerido: 'Completá la descripción.' },
        { id: 'altaUbicacionProvincia', requerido: 'Seleccioná una provincia.' },
        { id: 'altaUbicacionLocalidad', requerido: 'Seleccioná una localidad.' }
    ]);

    function porId(id) {
        return document.getElementById(id);
    }

    function llenar(select, primera, lista, campoValor, campoTexto) {
        select.replaceChildren(new Option(primera, ''));
        lista.forEach(function (item) { select.append(new Option(item[campoTexto], item[campoValor])); });
    }

    function textoElegido(id) {
        var select = porId(id);
        return select.options[select.selectedIndex].text;
    }

    function cargarLocalidades(provinciaId) {
        var select = porId('altaUbicacionLocalidad');
        llenar(select, 'Seleccioná una localidad', [], '', '');
        select.disabled = true;
        if (!provinciaId) return;
        SGTL.ajax({ url: SGTL.api + '/Provincias/' + provinciaId + '/Localidades', type: 'GET' },
            'No se pudieron cargar las localidades. Revisá la conexión y probá de nuevo.').then(function (localidades) {
            llenar(select, 'Seleccioná una localidad', localidades, 'Loc_ID', 'Nombre_Localidad');
            select.disabled = false;
        }, function (error) {
            SGTL.avisoFormulario('#altaUbicacionAviso', error.mensajeUsuario);
        });
    }

    function abrir(opciones) {
        if (!opciones.clienteId) return;
        actual = opciones;
        SGTL.reiniciarFormulario('#altaUbicacionForm', '#altaUbicacionAviso');
        validar.reiniciar();
        porId('altaUbicacionTitulo').textContent = 'Registrar ' + opciones.tipo.toLowerCase();
        porId('altaUbicacionCliente').value = opciones.clienteNombre;
        porId('altaUbicacionGuardar').disabled = true;
        cargarLocalidades('');
        SGTL.modal('#altaUbicacion', 'show');
        SGTL.ajax({ url: SGTL.api + '/Provincias', type: 'GET' },
            'No se pudieron cargar las provincias. Revisá la conexión y probá de nuevo.').then(function (provincias) {
            llenar(porId('altaUbicacionProvincia'), 'Seleccioná una provincia', provincias, 'Prov_ID', 'Nombre_Provincia');
            porId('altaUbicacionGuardar').disabled = false;
        }, function (error) {
            SGTL.avisoFormulario('#altaUbicacionAviso', error.mensajeUsuario);
        });
    }

    function guardar(evento) {
        evento.preventDefault();
        validar.validarTodo();
        if (!SGTL.revisarFormulario('#altaUbicacionForm', '#altaUbicacionAviso')) return;
        var pedido = actual;
        var registro = {
            ClienteID: Number(pedido.clienteId),
            Descripcion: porId('altaUbicacionDescripcion').value.trim(),
            ProvID: Number(porId('altaUbicacionProvincia').value),
            LocID: Number(porId('altaUbicacionLocalidad').value),
            Calle: porId('altaUbicacionCalle').value.trim(),
            AlturaCalle: porId('altaUbicacionAltura').value.trim(),
            Usu_Alta: localStorage.getItem('username')
        };
        var listo = SGTL.procesando('#altaUbicacionGuardar');
        SGTL.ajax({
            url: SGTL.api + '/' + pedido.tipo,
            type: 'POST',
            contentType: 'application/json',
            data: JSON.stringify(registro)
        }, 'No se pudo guardar. Revisá la conexión y probá de nuevo.').then(function (respuesta) {
            listo();
            registro[pedido.tipo + '_ID'] = respuesta.ID;
            registro.NombreProvincia = textoElegido('altaUbicacionProvincia');
            registro.NombreLocalidad = textoElegido('altaUbicacionLocalidad');
            SGTL.modal('#altaUbicacion', 'hide');
            SGTL.toastExito(pedido.tipo + ' registrado.');
            pedido.alCrear(registro);
        }, function (error) {
            listo();
            var errores = error.xhr && error.xhr.status === 400 && error.xhr.responseJSON;
            if (Array.isArray(errores)) {
                SGTL.avisoFormulario('#altaUbicacionAviso', 'No se pudo guardar.', errores.map(function (item) { return item.ErrorMessage; }));
            } else {
                SGTL.avisoFormulario('#altaUbicacionAviso', error.mensajeUsuario);
            }
        });
    }

    porId('altaUbicacionProvincia').addEventListener('change', function (evento) { cargarLocalidades(evento.target.value); });
    porId('altaUbicacionForm').addEventListener('submit', guardar);

    window.AltaRapidaUbicacion = { abrir: abrir };
})();