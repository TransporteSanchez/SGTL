(() => {
    'use strict';

    const condiciones = { 1: 'Responsable inscripto', 2: 'Monotributista', 3: 'Exento' };
    const tipos = { Directo: 'Directo', Con_plataforma: 'Con plataforma' };
    const angostos = ['CUIT', 'Estado', 'Altura', 'CodigoPostal'];
    const campos = [
        ['RazonSocial', 'Razón social'], ['CUIT', 'CUIT'], ['Estado', 'Estado'],
        ['CondFiscal', 'Condición fiscal'], ['TipoCliente', 'Tipo de cliente'],
        ['Telefono', 'Teléfono'], ['Email', 'E-mail'],
        ['Provincia', 'Provincia'], ['Localidad', 'Localidad'],
        ['Calle', 'Calle'], ['Altura', 'Altura'], ['CodigoPostal', 'Código postal'],
        ['FechaAlta', 'Fecha de alta'], ['UsuAlta', 'Usuario de alta'],
        ['FechaModi', 'Última modificación'], ['UsuModi', 'Usuario de modificación']
    ];
    const get = (ruta, mensaje) => SGTL.ajax({ url: SGTL.api + ruta, type: 'GET' }, mensaje);

    function formatearCUIT(valor) {
        const digitos = String(valor || '').replace(/\D/g, '').slice(0, 11);
        if (digitos.length <= 2) return digitos;
        if (digitos.length <= 10) return digitos.slice(0, 2) + '-' + digitos.slice(2);
        return digitos.slice(0, 2) + '-' + digitos.slice(2, 10) + '-' + digitos.slice(10);
    }

    function crear() {
        if (document.getElementById('modalDetalleCliente')) return;

        document.body.insertAdjacentHTML('beforeend',
            '<div class="modal fade" id="modalDetalleCliente" tabindex="-1" aria-labelledby="tituloDetalleCliente" aria-hidden="true">' +
            '<div class="modal-dialog modal-dialog-centered modal-dialog-scrollable modal-lg"><div class="modal-content">' +
            '<div class="modal-header"><h2 class="modal-title h5" id="tituloDetalleCliente">Ver detalle del cliente</h2>' +
            '<button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Cerrar"></button></div>' +
            '<div class="modal-body"><dl class="row g-3 mb-0">' +
            campos.map(([clave, titulo]) =>
                '<div class="' + (angostos.includes(clave) ? 'col-6 col-md-3' : 'col-12 col-md-6') + '">' +
                '<dt>' + titulo + '</dt><dd id="detalle' + clave + '" class="mb-0 text-break"></dd></div>'
            ).join('') +
            '</dl></div><div class="modal-footer">' +
            '<button type="button" class="btn btn-light-secondary" data-bs-dismiss="modal">Cerrar</button>' +
            '</div></div></div></div>'
        );
    }

    async function ubicacion(cliente) {
        if (!cliente.ProvID) return {};

        const ruta = '/Provincias/' + encodeURIComponent(cliente.ProvID);
        const [provincia, localidades] = await Promise.all([get(ruta), get(ruta + '/Localidades')]);
        const localidad = localidades.find(l => l.Loc_ID === cliente.LocID);

        return {
            provincia: provincia && provincia.Nombre_Provincia,
            localidad: localidad && localidad.Nombre_Localidad
        };
    }

    async function abrir(id, boton) {
        crear();
        const listo = SGTL.procesando(boton);

        try {
            const cliente = await get('/Clientes/' + encodeURIComponent(id),
                'No se pudieron cargar los datos del cliente. Probá de nuevo.');
            // Sin provincia o localidad el detalle se muestra igual.
            const lugar = await ubicacion(cliente).catch(() => ({}));
            const valores = {
                RazonSocial: cliente.Razon_Social,
                CUIT: formatearCUIT(cliente.CUIT_Cliente),
                CondFiscal: condiciones[cliente.Cond_Fiscal],
                TipoCliente: tipos[cliente.Tipo_Cliente],
                Telefono: cliente.Telefono,
                Email: cliente.Email,
                Provincia: lugar.provincia,
                Localidad: lugar.localidad,
                Calle: cliente.Calle,
                Altura: cliente.AlturaCalle,
                CodigoPostal: cliente.CodigoPostal,
                FechaAlta: SGTL.fecha(cliente.Fecha_Alta, { hora: true }),
                UsuAlta: cliente.Usu_Alta,
                FechaModi: SGTL.fecha(cliente.Fecha_Modi, { hora: true }),
                UsuModi: cliente.Usu_Modi
            };

            Object.entries(valores).forEach(([clave, valor]) => {
                document.getElementById('detalle' + clave).textContent = String(valor ?? '').trim() || '—';
            });

            const estado = cliente.EstadoCliente === true ? 'Activo'
                : cliente.EstadoCliente === false ? 'Inactivo' : '';
            document.getElementById('detalleEstado').innerHTML = estado ? SGTL.estado(estado) : '—';

            SGTL.modal('#modalDetalleCliente', 'show');
        } catch (error) {
            SGTL.toastError(error.mensajeUsuario || 'No se pudo abrir el detalle del cliente.');
        } finally {
            listo();
        }
    }

    window.SGTLDetalleCliente = { abrir };
})();
