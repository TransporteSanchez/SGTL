(function () {
    'use strict';

    var marca = window.SGTL_CONTENIDO_DEFAULT;
    var logoGuardado = null;
    var logoNuevo = null;
    var nombreLogo = '';

    function porId(id) { return document.getElementById(id); }

    function esDataUri(valor) {
        return typeof valor === 'string' && valor.indexOf('data:') === 0;
    }

    function color(valor, porDefecto) {
        var texto = String(valor || '').trim();
        if (/^#[0-9a-fA-F]{6}$/.test(texto)) return texto;
        if (/^[0-9a-fA-F]{6}$/.test(texto)) return '#' + texto;
        return porDefecto;
    }

    function logoElegido() {
        if (logoNuevo) return logoNuevo;
        var ruta = porId('logoRuta').value.trim();
        if (ruta) return ruta;
        if (esDataUri(logoGuardado)) return logoGuardado;
        return marca.logo;
    }

    function mostrarLogo() {
        var ruta = porId('logoRuta');
        var pendiente = !!logoNuevo;
        porId('logoPreview').src = logoNuevo || ruta.value.trim() || logoGuardado || marca.logo;
        ruta.disabled = pendiente;
        porId('btnQuitarArchivo').classList.toggle('d-none', !pendiente);
        if (pendiente) {
            porId('logoNombre').textContent = nombreLogo || 'Logo nuevo';
            porId('logoDetalle').textContent = 'Sin guardar · ' + window.tamanioLogo(logoNuevo);
            return;
        }
        if (!logoGuardado || logoGuardado === marca.logo) {
            porId('logoNombre').textContent = 'Logo de SGTL';
            porId('logoDetalle').textContent = 'El de fábrica · se usa en el menú y el login';
            return;
        }
        porId('logoNombre').textContent = 'Logo cargado';
        porId('logoDetalle').textContent = (esDataUri(logoGuardado) ? window.tamanioLogo(logoGuardado) + ' · ' : '') + 'se usa en el menú y el login';
    }

    function registro(datos) {
        if (!datos || !datos.Fecha_Modi) return '';
        var cuando = SGTL.fecha(datos.Fecha_Modi, { hora: true });
        if (!cuando) return '';
        return 'Última modificación: ' + cuando + (datos.Usu_Modi ? ', ' + datos.Usu_Modi : '');
    }

    function aplicar(datos) {
        logoGuardado = datos.Logo || null;
        logoNuevo = null;
        nombreLogo = '';
        porId('logoArchivo').value = '';
        porId('logoRuta').value = logoGuardado && !esDataUri(logoGuardado) && logoGuardado !== marca.logo ? logoGuardado : '';
        mostrarLogo();
        porId('colorFondo').value = color(datos.ColorFondo, marca.fondo);
        porId('colorMenu').value = color(datos.ColorBotonesMenu, marca.menu);
        porId('pieContenido').value = datos.ContenidoPiePagina || marca.pie;
        porId('registroContenido').textContent = registro(datos);
        porId('btnGuardar').disabled = false;
        porId('btnRestablecer').disabled = false;
        window.applyStyles(datos.Logo, datos.ColorFondo, datos.ColorBotonesMenu, datos.ContenidoPiePagina);
    }

    function cargar() {
        return SGTL.ajax({
            url: SGTL.api + '/GestionContenido/1',
            type: 'GET',
            cache: false
        }, 'No se pudo cargar la apariencia. Probá de nuevo.').then(aplicar);
    }

    function apariencia() {
        return {
            logo: logoElegido(),
            fondo: porId('colorFondo').value,
            menu: porId('colorMenu').value,
            pie: porId('pieContenido').value.trim() || marca.pie
        };
    }

    function guardar(valores, textoError) {
        return SGTL.ajax({
            url: SGTL.api + '/GestionContenido/1',
            type: 'PUT',
            contentType: 'application/json',
            data: JSON.stringify({
                Logo: valores.logo,
                ColorFondo: valores.fondo,
                ColorBotonesMenu: valores.menu,
                ContenidoPiePagina: valores.pie,
                Usu_Modi: localStorage.getItem('username')
            })
        }, textoError).then(cargar);
    }

    document.addEventListener('DOMContentLoaded', function () {
        window.loadHeader().catch(function () { });
        window.loadFooter();
        cargar().catch(function (error) {
            SGTL.avisoFormulario('#avisoContenido', error.mensajeUsuario || 'No se pudo cargar la apariencia. Probá de nuevo.');
            porId('btnGuardar').disabled = true;
            porId('btnRestablecer').disabled = true;
        });

        porId('btnElegirLogo').addEventListener('click', function () {
            porId('logoArchivo').click();
        });
        porId('logoArchivo').addEventListener('change', function () {
            window.leerArchivoLogo(this, function (datos, nombre) {
                logoNuevo = datos;
                nombreLogo = nombre;
                porId('logoArchivo').value = '';
                mostrarLogo();
            });
        });
        porId('btnQuitarArchivo').addEventListener('click', function () {
            logoNuevo = null;
            nombreLogo = '';
            porId('logoArchivo').value = '';
            mostrarLogo();
        });
        porId('logoRuta').addEventListener('input', function () {
            if (!logoNuevo) mostrarLogo();
        });
        porId('formContenido').addEventListener('submit', function (evento) {
            evento.preventDefault();
            var listo = SGTL.procesando('#btnGuardar');
            guardar(apariencia(), 'No se pudo guardar la apariencia. Probá de nuevo.').then(function () {
                SGTL.avisoFormulario('#avisoContenido', '');
                SGTL.toastExito('Apariencia guardada.');
            }).catch(function (error) {
                SGTL.avisoFormulario('#avisoContenido', error.mensajeUsuario || 'No se pudo guardar la apariencia. Probá de nuevo.');
            }).then(listo);
        });
        porId('btnRestablecer').addEventListener('click', function () {
            SGTL.confirmar({
                titulo: '¿Restablecer los valores de SGTL?',
                mensaje: 'El logo, los colores y el pie vuelven a los de origen. Los datos de la empresa no cambian.',
                verbo: 'Restablecer',
                accion: function () {
                    return guardar({
                        logo: marca.logo,
                        fondo: marca.fondo,
                        menu: marca.menu,
                        pie: marca.pie
                    }, 'No se pudo restablecer la apariencia. Probá de nuevo.');
                }
            }).then(function (hecho) {
                if (!hecho) return;
                SGTL.avisoFormulario('#avisoContenido', '');
                SGTL.toastExito('Valores de SGTL restablecidos.');
            });
        });
    });
})();