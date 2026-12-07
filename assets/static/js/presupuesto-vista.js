(function () {
    'use strict';

    let secuencia = 0;
    let preparando = false;
    let cerrando = false;
    let urlDocumento = null;
    let nombreDocumento = '';
    let temporizadorVista;
    let documentoEnvio = null;

    const el = id => document.getElementById(id);

    function limpiar() {
        clearTimeout(temporizadorVista);
        const marco = el('documentoPresupuesto');
        marco.onload = null;
        marco.onerror = null;
        marco.removeAttribute('src');
        el('contenedorPdfPresupuesto').classList.add('d-none');
        el('btnDescargarPresupuesto').disabled = true;
        el('btnImprimirPresupuesto').disabled = true;
        el('btnEnviarDesdeVista').disabled = true;
        documentoEnvio = null;
        el('mensajeVistaPresupuesto').textContent = '';
        el('mensajeVistaPresupuesto').classList.add('d-none');
        SGTL.avisoFormulario('#avisoVistaPresupuesto', '');
        if (urlDocumento) URL.revokeObjectURL(urlDocumento);
        urlDocumento = null;
        nombreDocumento = '';
    }

    function mensaje(texto) {
        el('mensajeVistaPresupuesto').textContent = texto;
        el('mensajeVistaPresupuesto').classList.remove('d-none');
    }

    async function abrir(id, boton) {
        if (preparando || cerrando || document.querySelector('.modal.show')) return;
        if (!Number.isInteger(Number(id)) || Number(id) <= 0) return;

        preparando = true;
        const version = ++secuencia;
        const listo = SGTL.procesando(boton);
        limpiar();
        el('tituloVistaPresupuesto').textContent = 'Ver presupuesto #' + id;
        mensaje('Preparando el PDF…');
        SGTL.modal('#modalVistaPresupuesto', 'show');

        try {
            const datos = await SGTL.ajax({
                url: SGTL.api + '/Presupuestos/' + encodeURIComponent(id),
                type: 'GET',
                cache: false
            }, 'No se pudo abrir el presupuesto. Cerrá esta ventana y probá de nuevo.');
            if (version !== secuencia) return;

            const p = datos && datos.Presupuesto;
            if (!p || String(p.id) !== String(id) ||
                !Number.isInteger(Number(p.clienteId)) || Number(p.clienteId) <= 0) {
                throw new Error('Respuesta de presupuesto incompleta.');
            }

            let cliente;
            try {
                cliente = await SGTL.ajax({
                    url: SGTL.api + '/Clientes/' + encodeURIComponent(p.clienteId),
                    type: 'GET',
                    cache: false
                }, 'No se pudieron leer los datos del cliente para el PDF. Probá de nuevo.');
            } catch (error) {
                if (!error.xhr || error.xhr.status !== 404) throw error;
                cliente = null;
            }
            if (version !== secuencia) return;
            if (cliente && String(cliente.Cliente_ID) !== String(p.clienteId)) {
                throw new Error('Respuesta de cliente incompleta.');
            }

            const doc = await PresupuestoPDF.preparar(p, cliente);
            if (version !== secuencia) return;

            const blob = doc.output('blob');
            urlDocumento = URL.createObjectURL(blob);
            documentoEnvio = { id: p.id, Version: datos.Version, Blob: blob };
            el('btnEnviarDesdeVista').disabled = !window.PresupuestoEmail || typeof datos.Version !== 'string' || !datos.Version.trim();
            nombreDocumento = 'Presupuesto_' + p.id + '.pdf';
            const marco = el('documentoPresupuesto');

            marco.onload = () => {
                if (version !== secuencia) return;
                clearTimeout(temporizadorVista);
                el('mensajeVistaPresupuesto').classList.add('d-none');
                el('btnImprimirPresupuesto').disabled = false;
            };
            marco.onerror = () => {
                if (version !== secuencia) return;
                clearTimeout(temporizadorVista);
                mensaje('No se pudo mostrar la vista previa. Podés descargar el PDF y abrirlo en tu equipo.');
            };
            mensaje('Cargando la vista previa… Ya podés descargar el PDF.');
            el('btnDescargarPresupuesto').disabled = false;
            el('contenedorPdfPresupuesto').classList.remove('d-none');
            temporizadorVista = setTimeout(() => {
                if (version === secuencia) {
                    mensaje('Si no ves la vista previa, descargá el PDF para abrirlo en tu equipo.');
                }
            }, 15000);
            marco.src = urlDocumento;
        } catch (error) {
            if (version !== secuencia) return;
            limpiar();
            const noExiste = error.xhr && error.xhr.status === 404;
            SGTL.avisoFormulario('#avisoVistaPresupuesto', noExiste
                ? 'El presupuesto ya no está disponible. Cerrá esta ventana y actualizá el listado.'
                : error.mensajeUsuario || 'No se pudo generar el PDF. Cerrá esta ventana y probá de nuevo.');
        } finally {
            listo();
            if (version === secuencia) preparando = false;
        }
    }

    function descargar() {
        if (!urlDocumento) return;
        const enlace = document.createElement('a');
        enlace.href = urlDocumento;
        enlace.download = nombreDocumento;
        document.body.appendChild(enlace);
        enlace.click();
        enlace.remove();
    }

    function imprimir() {
        if (!urlDocumento || el('btnImprimirPresupuesto').disabled) return;
        try {
            const vista = el('documentoPresupuesto').contentWindow;
            vista.focus();
            vista.print();
        } catch {
            SGTL.avisoFormulario('#avisoVistaPresupuesto',
                'No se pudo abrir la impresión. Descargá el PDF para imprimirlo desde tu equipo.');
        }
    }

    function iniciar() {
        el('filasPresupuestos').addEventListener('click', evento => {
            const boton = evento.target.closest('button[data-accion="pdf"]');
            if (boton && !boton.disabled) abrir(boton.dataset.id, boton);
        });
        el('btnEnviarDesdeVista').addEventListener('click', () => {
            if (!documentoEnvio || !window.PresupuestoEmail) return;
            const documento = documentoEnvio;
            el('btnEnviarDesdeVista').disabled = true;
            el('modalVistaPresupuesto').addEventListener('hidden.bs.modal', function abrirEnvio(evento) {
                if (evento.target !== el('modalVistaPresupuesto')) return;
                el('modalVistaPresupuesto').removeEventListener('hidden.bs.modal', abrirEnvio);
                PresupuestoEmail.abrir(documento.id, documento);
            });
            SGTL.modal('#modalVistaPresupuesto', 'hide');
        });
        el('btnDescargarPresupuesto').addEventListener('click', descargar);
        el('btnImprimirPresupuesto').addEventListener('click', imprimir);
        el('modalVistaPresupuesto').addEventListener('hide.bs.modal', evento => {
            if (evento.target !== el('modalVistaPresupuesto')) return;
            secuencia++;
            cerrando = true;
        });
        el('modalVistaPresupuesto').addEventListener('hidden.bs.modal', evento => {
            if (evento.target !== el('modalVistaPresupuesto')) return;
            limpiar();
            preparando = false;
            cerrando = false;
        });
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar, { once: true });
    else iniciar();
})();
