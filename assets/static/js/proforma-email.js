(function () {
    'use strict';

    var envio = null;

    document.body.insertAdjacentHTML('beforeend',
        '<div class="modal fade" id="modalEnviarProforma" tabindex="-1" data-bs-backdrop="static" aria-labelledby="envioProformaTitulo" aria-hidden="true">' +
        '<div class="modal-dialog modal-dialog-centered"><div class="modal-content">' +
        '<div class="modal-header"><h2 id="envioProformaTitulo" class="modal-title h5">Enviar por e-mail</h2>' +
        '<button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Cerrar"></button></div>' +
        '<div class="modal-body"><div id="envioProformaAviso" class="alert alert-danger d-none" role="alert"></div>' +
        '<div class="sgtl-dato mb-3"><span class="sgtl-dato-etiqueta">Proforma</span><span id="envioProformaNumero" class="sgtl-dato-valor"></span></div>' +
        '<label class="form-label" for="envioProformaDestino">Destinatario <span class="text-danger">*</span></label>' +
        '<input id="envioProformaDestino" type="email" maxlength="320" class="form-control" autocomplete="email">' +
        '<div class="invalid-feedback"></div><div class="form-text">Se adjuntará el PDF de la proforma. Podés modificar el e-mail sugerido del cliente.</div></div>' +
        '<div class="modal-footer"><button type="button" class="btn btn-light-secondary" data-bs-dismiss="modal">Cancelar</button>' +
        '<button type="button" id="envioProformaEnviar" class="btn btn-primary">Enviar</button></div>' +
        '</div></div></div>');

    var validador = SGTL.validador([{
        id: 'envioProformaDestino', requerido: 'Completá el destinatario.',
        validar: function (valor, campo) { return campo.checkValidity() ? '' : 'Indicá una dirección de destino válida.'; }
    }]);

    function porId(id) {
        return document.getElementById(id);
    }

    function solicitar(id, datos, porDefecto) {
        return SGTL.ajax({
            url: SGTL.api + '/Proformas/' + id + '/email', type: datos ? 'POST' : 'GET',
            contentType: 'application/json', data: datos ? JSON.stringify(datos) : undefined
        }, porDefecto).catch(function (error) {
            var respuesta = error.xhr.responseJSON || {};
            if (respuesta.error) error.mensajeUsuario = respuesta.error;
            throw error;
        });
    }

    function abrir(id) {
        var pedido = envio = { id: id };
        SGTL.reiniciarFormulario('#modalEnviarProforma', '#envioProformaAviso');
        porId('envioProformaDestino').value = '';
        porId('envioProformaNumero').textContent = 'Cargando…';
        porId('envioProformaEnviar').disabled = true;
        SGTL.modal('#modalEnviarProforma', 'show');
        solicitar(id, null, 'No se pudo preparar el envío de la proforma. Probá de nuevo.').then(function (datos) {
            if (envio !== pedido) return;
            porId('envioProformaNumero').textContent = datos.Numero;
            porId('envioProformaDestino').value = datos.DestinatarioSugerido || '';
            porId('envioProformaEnviar').disabled = !datos.Configurado;
            if (!datos.Configurado) SGTL.avisoFormulario('#envioProformaAviso', 'Un administrador tiene que elegir el perfil de facturación en Configuración > Gestionar e-mail.');
        }, function (error) {
            if (envio !== pedido) return;
            porId('envioProformaNumero').textContent = '';
            SGTL.avisoFormulario('#envioProformaAviso', error.mensajeUsuario);
        });
    }

    function enviar() {
        if (!validador.validarTodo()) {
            SGTL.revisarFormulario('#modalEnviarProforma', '#envioProformaAviso');
            return;
        }
        var id = envio.id;
        var destino = porId('envioProformaDestino').value.trim();
        var mensaje = '';
        SGTL.confirmar({
            titulo: '¿Enviar la proforma por e-mail?',
            mensaje: 'Se enviará a ' + destino + ' con la proforma adjunta.',
            verbo: 'Enviar',
            accion: function () {
                return window.generarProformaPDFParaEmail(id).then(function (pdf) {
                    return solicitar(id, { Destinatario: destino, PdfBase64: pdf }, 'No se pudo enviar la proforma. Probá de nuevo.');
                }).then(function (resultado) { mensaje = resultado.mensaje; });
            }
        }).then(function (hecho) {
            if (!hecho) return;
            SGTL.modal('#modalEnviarProforma', 'hide');
            SGTL.toastExito(mensaje);
        });
    }

    porId('envioProformaEnviar').addEventListener('click', enviar);

    window.enviarProformaPorEmail = abrir;
})();
