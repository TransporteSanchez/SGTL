(function () {
    'use strict';

    const texto = valor => String(valor ?? '').trim();
    const condiciones = { 1: 'Responsable inscripto', 2: 'Monotributista', 3: 'Exento' };
    const tipos = { Directo: 'Directo', Con_plataforma: 'Con plataforma' };

    document.body.insertAdjacentHTML('beforeend',
        '<div class="modal fade" id="detalleClienteModal" tabindex="-1" aria-labelledby="detalleClienteTitulo" aria-hidden="true">' +
        '<div class="modal-dialog modal-dialog-centered modal-dialog-scrollable modal-lg">' +
        '<div class="modal-content">' +
        '<div class="modal-header">' +
        '<h2 id="detalleClienteTitulo" class="modal-title h5">Ver detalle del cliente</h2>' +
        '<button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Cerrar"></button></div>' +
        '<div class="modal-body"><div id="detalleClienteEstado" class="mb-3"></div>' +
        '<dl id="detalleClienteDatos" class="row g-3 mb-0"></dl></div>' +
        '<div class="modal-footer"><button type="button" class="btn btn-light-secondary" data-bs-dismiss="modal">Cerrar</button></div>' +
        '</div></div></div>');

    function mostrar(cliente, ubicacion, estadoFila) {
        const estado = typeof cliente.EstadoCliente === 'boolean'
            ? (cliente.EstadoCliente ? 'Activo' : 'Inactivo')
            : estadoFila;

        const cuit = texto(cliente.CUIT_Cliente).replace(/\D/g, '')
            .replace(/^(\d{2})(\d{8})(\d)$/, '$1-$2-$3');

        const campos = [
            ['Razón social', cliente.Razon_Social],
            ['CUIT', cuit],
            ['Condición fiscal', condiciones[cliente.Cond_Fiscal]],
            ['Tipo de cliente', tipos[cliente.Tipo_Cliente]],
            ['Teléfono', cliente.Telefono],
            ['E-mail', cliente.Email],
            ['Provincia', ubicacion.provincia],
            ['Localidad', ubicacion.localidad],
            ['Calle', cliente.Calle],
            ['Altura', cliente.AlturaCalle],
            ['Código postal', cliente.CodigoPostal],
            ['Fecha de alta', SGTL.fecha(cliente.Fecha_Alta, { hora: true })],
            ['Usuario de alta', cliente.Usu_Alta],
            ['Última modificación', SGTL.fecha(cliente.Fecha_Modi, { hora: true })],
            ['Usuario de modificación', cliente.Usu_Modi]
        ];

        document.getElementById('detalleClienteEstado').innerHTML =
            estado ? SGTL.estado(estado) : '—';

        document.getElementById('detalleClienteDatos').innerHTML = campos.map(([etiqueta, valor]) =>
            '<div class="col-12 col-md-6"><dt>' + SGTL.escapar(etiqueta) + '</dt>' +
            '<dd class="mb-0 text-break">' + SGTL.escapar(texto(valor) || '—') + '</dd></div>'
        ).join('');

        SGTL.modal('#detalleClienteModal', 'show');
    }

    window.SGTLDetalleCliente = { mostrar };
})();