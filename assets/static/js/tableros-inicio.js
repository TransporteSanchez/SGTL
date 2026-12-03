(function () {
    'use strict';

    var NUEVOS_MAPAS = ['balancedestinos', 'comparativadestinos'];

    function armar(datos) {
        var contenedor = document.getElementById('tablerosMapasFavoritos');
        if (!contenedor) return;
        var temas = (datos && datos.TemasPermitidos) || [];
        var favoritos = (datos && datos.Favoritos) || [];
        var tarjetas = NUEVOS_MAPAS.map(function (id) { return SGTLTableros.POR_ID[id]; }).filter(function (tablero) {
            return tablero && temas.indexOf(tablero.tema) !== -1 && favoritos.some(function (item) { return item.Tablero === tablero.id; });
        });
        contenedor.innerHTML = tarjetas.map(function (tablero) {
            return '<article class="card rounded" data-tema="' + tablero.tema + '">' +
                '<div class="card-header"><h2 class="card-title h5 mb-0">' + SGTL.escapar(tablero.titulo) + '</h2></div>' +
                '<div class="card-body">' + tablero.cuerpo + '</div></article>';
        }).join('');
    }

    window.SGTLTablerosInicio = { armar: armar };
})();