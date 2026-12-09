(function () {
    'use strict';

    const porId = id => document.getElementById(id);
    const pantalla = document.body.dataset.documentacion;
    const mensaje = porId('mensaje');
    const vista = porId('vistaDocumento');
    const visor = porId('pdfVista');
    const descargar = porId('descargarPdf');

    let solicitudPdf = null;
    let urlPdf = null;

    function limpiarPdf() {
        if (solicitudPdf) {
            solicitudPdf.abort();
            solicitudPdf = null;
        }

        visor.removeAttribute('src');
        descargar.removeAttribute('href');
        vista.classList.add('d-none');

        if (urlPdf) {
            URL.revokeObjectURL(urlPdf);
            urlPdf = null;
        }
    }

    async function mostrarPdf(ruta, opciones) {
        limpiarPdf();

        const solicitud = new AbortController();
        solicitudPdf = solicitud;
        mensaje.textContent = 'Cargando…';

        const porDefecto = 'No se pudo cargar el PDF. Probá de nuevo.';

        try {
            const respuesta = await fetch(SGTL.api + '/Documentacion' + ruta, {
                headers: SGTL.encabezados(),
                cache: 'no-store',
                signal: solicitud.signal
            });

            if (solicitud.signal.aborted) return;

            if (respuesta.status === 404) {
                mensaje.textContent = opciones.faltante;
                return;
            }

            if (!respuesta.ok) {
                const error = new Error();
                error.mensajeUsuario = SGTL.mensajeError(respuesta, porDefecto);
                throw error;
            }

            const pdf = await respuesta.blob();
            if (solicitud.signal.aborted) return;

            urlPdf = URL.createObjectURL(pdf);
            visor.src = urlPdf;
            descargar.href = urlPdf;
            descargar.download = opciones.nombre;
            vista.classList.remove('d-none');
            mensaje.textContent = '';
        } catch (error) {
            if (solicitud.signal.aborted) return;

            mensaje.textContent = 'No se pudo cargar el PDF.';
            SGTL.toastError(error.mensajeUsuario || porDefecto);
        } finally {
            if (solicitudPdf === solicitud) solicitudPdf = null;
        }
    }

    async function cargarManual() {
        const publicacion = porId('manualActual');
        const porDefecto = 'No se pudo cargar el manual. Probá de nuevo.';

        limpiarPdf();
        publicacion.textContent = 'Cargando…';
        mensaje.textContent = '';

        try {
            const manual = await SGTL.ajax({
                url: SGTL.api + '/Documentacion/manual',
                type: 'GET',
                dataType: 'json',
                cache: false
            }, porDefecto);

            const fecha = SGTL.fecha(manual && manual.fechaPublicacion);
            if (!fecha) throw new Error();

            publicacion.textContent = 'Publicado el ' + fecha + '.';

            await mostrarPdf('/manual/pdf', {
                faltante: 'El manual todavía no tiene el PDF cargado.',
                nombre: 'manual-usuario.pdf'
            });
        } catch (error) {
            if (error.xhr && error.xhr.status === 404) {
                publicacion.textContent = 'Todavía no se publicó un manual.';
                return;
            }

            publicacion.textContent = 'No se pudo cargar el manual.';
            SGTL.toastError(error.mensajeUsuario || porDefecto);
        }
    }
    window.addEventListener('pagehide', evento => {
        if (!evento.persisted) limpiarPdf();
    });

    window.loadHeader().catch(() => {
        SGTL.toastError('No se pudo cargar el encabezado. Probá de nuevo.');
    });
    window.loadFooter();

    const errorApariencia = 'No se pudo cargar la apariencia de SGTL. Probá de nuevo.';

    SGTL.ajax({
        url: SGTL.api + '/GestionContenido/1',
        type: 'GET',
        dataType: 'json'
    }, errorApariencia).then(contenido => {
        window.applyStyles(
            contenido.Logo,
            contenido.ColorFondo,
            contenido.ColorBotonesMenu,
            contenido.ContenidoPiePagina
        );
    }).catch(error => {
        SGTL.toastError(error.mensajeUsuario || errorApariencia);
    });

    if (pantalla === 'manual') cargarManual();
})();