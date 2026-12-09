(function (window) {
    'use strict';

    const MAXIMO_PDF = 10 * 1024 * 1024;
    let secuencia = 0;
    let preparando = false;
    let enviando = false;
    let cerrando = false;
    let mostrando = false;
    let preparado = null;
    let validador;
    const el = id => document.getElementById(id);

    function aviso(mensaje) {
        SGTL.avisoFormulario('#avisoEnviarPresupuesto', mensaje);
    }

    function adjuntoBase64(blob) {
        return new Promise((resolver, rechazar) => {
            const lector = new FileReader();
            lector.onload = () => resolver(String(lector.result).split(',')[1]);
            lector.onerror = () => rechazar(new Error('No se pudo leer el PDF.'));
            lector.readAsDataURL(blob);
        });
    }

    async function abrir(id) {
        if (preparando || enviando || cerrando || document.querySelector('.modal.show')) return;
        if (!Number.isInteger(Number(id)) || Number(id) <= 0) return;

        const version = ++secuencia;
        preparado = null;
        preparando = true;
        SGTL.reiniciarFormulario('#formEnviarPresupuesto', '#avisoEnviarPresupuesto');
        validador.reiniciar();
        el('destinatarioPresupuesto').disabled = true;
        el('btnEnviarPresupuesto').disabled = true;
        el('resumenEnviarPresupuesto').textContent = 'Preparando el presupuesto #' + id + '…';
        el('formEnviarPresupuesto').querySelector('.form-text').textContent = 'Preparando el PDF adjunto…';
        mostrando = true;
        SGTL.modal('#modalEnviarPresupuesto', 'show');

        try {
            const datos = await SGTL.ajax({
                url: SGTL.api + '/Presupuestos/' + encodeURIComponent(id) + '/Email',
                type: 'GET',
                cache: false
            }, 'No se pudo preparar el envío. Cerrá esta ventana y probá de nuevo.');
            if (version !== secuencia) return;

            const p = datos && datos.Presupuesto;
            if (!p || String(p.id) !== String(id) || typeof datos.Version !== 'string' || !datos.Version.trim() ||
                !Number.isInteger(Number(p.clienteId)) || Number(p.clienteId) <= 0) {
                throw new Error('Respuesta de envío incompleta.');
            }
            el('resumenEnviarPresupuesto').textContent = '#' + p.id + ' · ' + (p.cliente || '') +
                ' · ' + (p.origen || '') + ' → ' + (p.destino || '');

            if (!datos.Configurado) {
                aviso('Asigná un perfil SMTP a Presupuestos en Configuración → Gestionar e-mail.');
                return;
            }

            let cliente;
            try {
                cliente = await SGTL.ajax({
                    url: SGTL.api + '/Clientes/' + encodeURIComponent(p.clienteId),
                    type: 'GET',
                    cache: false
                }, 'No se pudieron leer los datos del cliente. Cerrá esta ventana y probá de nuevo.');
            } catch (error) {
                if (!error.xhr || error.xhr.status !== 404) throw error;
                cliente = null;
            }
            if (version !== secuencia) return;
            if (cliente && String(cliente.Cliente_ID) !== String(p.clienteId)) throw new Error('Cliente incorrecto.');

            const blob = (await PresupuestoPDF.preparar(p, cliente)).output('blob');
            if (version !== secuencia) return;
            if (!(blob instanceof Blob) || blob.size < 5 || blob.size > MAXIMO_PDF) {
                aviso('El PDF adjunto debe ser válido y no superar los 10 MB.');
                return;
            }
            const base64 = await adjuntoBase64(blob);
            if (version !== secuencia) return;

            preparado = { id: p.id, Version: datos.Version, PdfBase64: base64 };
            el('destinatarioPresupuesto').value = p.email || (cliente && cliente.Email) || '';
            el('destinatarioPresupuesto').disabled = false;
            el('btnEnviarPresupuesto').disabled = mostrando;
            el('formEnviarPresupuesto').querySelector('.form-text').textContent =
                'Se adjunta Presupuesto_' + p.id + '.pdf. Enviar desde ' + (datos.Remitente || datos.Perfil || 'el perfil de Presupuestos') + '.';
        } catch (error) {
            if (version !== secuencia) return;
            preparado = null;
            const estado = error.xhr && error.xhr.status;
            aviso(estado === 404
                ? 'El presupuesto ya no está disponible. Cerrá esta ventana y actualizá el listado.'
                : estado === 403
                    ? 'No tenés permiso para enviar presupuestos.'
                    : error.mensajeUsuario || 'No se pudo preparar el PDF adjunto. Cerrá esta ventana y probá de nuevo.');
        } finally {
            if (version === secuencia) {
                preparando = false;
                if (!preparado) el('formEnviarPresupuesto').querySelector('.form-text').textContent = '';
            }
        }
    }

    async function enviar(evento) {
        evento.preventDefault();
        if (enviando || preparando || cerrando || mostrando) return;
        if (!preparado) {
            aviso('Cerrá esta ventana y volvé a abrir el envío para preparar el PDF.');
            return;
        }
        validador.validarTodo();
        if (!SGTL.revisarFormulario('#formEnviarPresupuesto', '#avisoEnviarPresupuesto')) return;

        const datos = preparado;
        const destinatario = el('destinatarioPresupuesto').value.trim();
        enviando = true;
        const listo = SGTL.procesando('#btnEnviarPresupuesto');
        el('destinatarioPresupuesto').disabled = true;
        aviso('');
        let enviado = false;
        let respuesta;

        try {
            respuesta = await SGTL.ajax({
                url: SGTL.api + '/Presupuestos/' + encodeURIComponent(datos.id) + '/Email',
                type: 'POST',
                contentType: 'application/json; charset=utf-8',
                processData: false,
                data: JSON.stringify({
                    Destinatario: destinatario,
                    Version: datos.Version,
                    PdfBase64: datos.PdfBase64
                })
            }, 'No se pudo confirmar el envío. Revisá la conexión y el perfil SMTP de Presupuestos antes de volver a intentar.');
            enviado = true;
            preparado = null;
            SGTL.ajax({
                url: SGTL.api + '/Tarifario/Revisar/Presupuesto/' + encodeURIComponent(datos.id) + '/Enviado',
                type: 'POST'
            }).catch(() => { }).then(() => {
                document.dispatchEvent(new CustomEvent('sgtl:presupuesto-enviado'));
            });
        } catch (error) {
            const estado = error.xhr && error.xhr.status;
            if ([401, 403, 404, 409].includes(estado)) preparado = null;
            aviso(estado === 404
                ? 'El presupuesto ya no está disponible. Cerrá esta ventana y actualizá el listado.'
                : estado === 403
                    ? 'No tenés permiso para enviar presupuestos.'
                    : error.mensajeUsuario || 'No se pudo confirmar el envío. Revisá la conexión y el perfil SMTP de Presupuestos antes de volver a intentar.');
        } finally {
            listo();
            enviando = false;
            el('destinatarioPresupuesto').disabled = !preparado;
            el('btnEnviarPresupuesto').disabled = !preparado;
        }

        if (enviado) {
            SGTL.modal('#modalEnviarPresupuesto', 'hide');
            SGTL.toastExito(respuesta && respuesta.Message || 'Presupuesto enviado a ' + destinatario + '.');
        }
    }

    function iniciar() {
        validador = SGTL.validador([{
            id: 'destinatarioPresupuesto',
            requerido: 'Ingresá el e-mail del destinatario.',
            validar: valor => valor.length <= 254 && el('destinatarioPresupuesto').checkValidity()
                ? '' : 'Ingresá un e-mail válido.'
        }]);
        el('formEnviarPresupuesto').addEventListener('submit', enviar);
        el('modalEnviarPresupuesto').addEventListener('shown.bs.modal', evento => {
            if (evento.target !== el('modalEnviarPresupuesto')) return;
            mostrando = false;
            el('btnEnviarPresupuesto').disabled = !preparado || enviando;
        });
        el('modalEnviarPresupuesto').addEventListener('hide.bs.modal', evento => {
            if (evento.target !== el('modalEnviarPresupuesto') || evento.defaultPrevented || enviando) return;
            secuencia++;
            cerrando = true;
        });
        el('modalEnviarPresupuesto').addEventListener('hidden.bs.modal', evento => {
            if (evento.target !== el('modalEnviarPresupuesto')) return;
            preparado = null;
            preparando = false;
            cerrando = false;
            mostrando = false;
            el('destinatarioPresupuesto').disabled = false;
            el('btnEnviarPresupuesto').disabled = true;
        });
    }

    window.PresupuestoEmail = { abrir: abrir };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar, { once: true });
    else iniciar();
})(window);
