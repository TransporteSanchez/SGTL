(function () {
    'use strict';

    var gestion = document.body.dataset.choferes === 'gestion';
    var COLUMNAS = 6;
    var pagina = 1;
    var tamanio = 15;
    var aplicados = {};
    var visibles = [];
    var pedido = 0;
    var detalle = 0;    
    var abrirEditar = function () {};
    var orden;

    function el(id) {
        return document.getElementById(id);
    }

    function texto(valor) {
        return String(valor == null ? '' : valor).trim();
    }

    function pedir(ruta, metodo, datos, mensaje) {
        var opciones = {
            url: SGTL.api + '/Choferes' + ruta,
            type: metodo,
            cache: false
        };
        if (datos !== undefined) {
            opciones.contentType = 'application/json';
            opciones.data = JSON.stringify(datos);
        }
        return SGTL.ajax(opciones, mensaje);
    }

    // Las fechas de auditoría se guardan en UTC y pueden llegar sin zona.
    function instante(valor) {
        var iso = texto(valor);
        if (!iso) return null;
        if (!/(Z|[+-]\d{2}:\d{2})$/i.test(iso)) iso += 'Z';
        var fecha = new Date(iso);
        return isNaN(fecha.getTime()) ? null : fecha;
    }

    function fechaRegistro(valor) {
        return SGTL.fecha(instante(valor), { hora: true });
    }

    function dato(id, valor) {
        el(id).textContent = texto(valor) || '—';
    }

    function nombreDe(chofer) {
        return [texto(chofer.Nombre), texto(chofer.Apellido)].filter(Boolean).join(' ') || 'este chofer';
    }

    function leerFiltros() {
        var datos = {};
        var nombre = el('fNombre');
        var apellido = el('fApellido');
        var dni = el('fDni').value.trim();
        var estado = el('fEstado').value;
        var rango = SGTL.valorRango('#fFecha');

        if (nombre && nombre.value.trim()) datos.nombre = nombre.value.trim();
        if (apellido && apellido.value.trim()) datos.apellido = apellido.value.trim();
        if (dni) datos.dni = dni;
        if (estado) datos.estadoChofer = estado;
        if (rango) {
            datos.fechaDesde = rango.desde + ' 00:00:00.000';
            datos.fechaHasta = rango.hasta + ' 23:59:59.999';
        }
        return datos;
    }

    function consultar(numero, cantidad, mensaje) {
        return SGTL.ajax({
            url: SGTL.api + '/Choferes/Buscar',
            type: 'GET',
            cache: false,
            data: Object.assign({ page: numero, pageSize: cantidad }, aplicados, orden.parametros())
        }, mensaje);
    }

    // pageSize 0 en Buscar no trae filas: para «Todos» y Exportar se pide el total.
    function traer(numero, cantidad, mensaje) {
        if (cantidad) return consultar(numero, cantidad, mensaje);
        return consultar(1, 1, mensaje).then(function (primero) {
            if (!primero.TotalRecords || primero.TotalRecords === 1) return primero;
            return consultar(1, primero.TotalRecords, mensaje);
        });
    }

    function acciones(chofer) {
        var botones = [SGTL.botonFila('ver', { id: chofer.Chofer_ID })];
        if (!gestion) return SGTL.accionesFila(botones);

        botones.push(SGTL.botonFila('editar', { id: chofer.Chofer_ID }));
        botones.push(SGTL.botonFila(texto(chofer.EstadoChofer) === 'Activo' ? 'inactivar' : 'activar', {
            id: chofer.Chofer_ID
        }));
        botones.push(SGTL.botonFila('eliminar', {
            id: chofer.Chofer_ID,
            deshabilitado: texto(chofer.EstadoChofer) !== 'Inactivo',
            motivo: 'Para eliminar el chofer, primero tenés que inactivarlo.'
        }));
        return SGTL.accionesFila(botones);
    }

    function fila(chofer) {
        return '<tr>' +
            '<td>' + SGTL.escapar(texto(chofer.DNI) || '—') + '</td>' +
            '<td>' + SGTL.escapar(texto(chofer.Nombre) || '—') + '</td>' +
            '<td>' + SGTL.escapar(texto(chofer.Apellido) || '—') + '</td>' +
            '<td class="text-center text-nowrap">' + SGTL.escapar(fechaRegistro(chofer.Fecha_Alta) || '—') + '</td>' +
            '<td class="text-center">' + SGTL.estado(chofer.EstadoChofer) + '</td>' +
            '<td class="text-center text-nowrap">' + acciones(chofer) + '</td></tr>';
    }

    function dibujar(datos) {
        var filas = datos.Results || [];
        var total = datos.TotalRecords || 0;
        visibles = filas;
        el('btnExportar').disabled = !total;

        if (filas.length) SGTL.tabla.llenar('#filasChoferes', filas.map(fila).join(''));
        else SGTL.tabla.vacia('#filasChoferes', COLUMNAS);

        SGTL.tabla.paginacion('#paginacionChoferes', {
            total: total,
            tamanioPagina: tamanio,
            pagina: pagina,
            alCambiarPagina: function (numero) {
                pagina = numero;
                cargar();
            },
            alCambiarTamanio: function (nuevo) {
                tamanio = nuevo;
                pagina = 1;
                cargar();
            }
        });
    }

    function cargar() {
        var turno = ++pedido;
        el('btnExportar').disabled = true;
        SGTL.tabla.cargando('#filasChoferes', COLUMNAS);
        SGTL.tabla.paginacion('#paginacionChoferes', { total: 0 });

        return traer(pagina, tamanio, 'No se pudieron cargar los choferes. Probá de nuevo.').then(function (datos) {
            if (turno !== pedido) return;
            dibujar(datos);
        }, function (error) {
            if (turno !== pedido) return;
            visibles = [];
            el('btnExportar').disabled = true;
            SGTL.tabla.vacia('#filasChoferes', COLUMNAS, 'No se pudieron cargar los choferes.');
            SGTL.toastError(error.mensajeUsuario || 'No se pudieron cargar los choferes. Probá de nuevo.');
        });
    }

    function buscar() {
        aplicados = leerFiltros();
        pagina = 1;
        return cargar();
    }

    function csvSeguro(valor) {
        return typeof valor === 'string' && /^[\s]*[=+\-@]/.test(valor) ? "'" + valor : valor;
    }

    function exportar() {
        var boton = el('btnExportar');
        if (boton.disabled) return;
        var listo = SGTL.procesando(boton);

        traer(1, 0, 'No se pudo exportar. Probá de nuevo.').then(function (datos) {
            listo();
            var filas = datos.Results || [];
            if (!filas.length) {
                SGTL.toastError('No hay choferes para exportar con los filtros elegidos.');
                return;
            }
            SGTL.descargarCSV('Listado_Choferes.csv', [
                'DNI', 'CUIL', 'Nombre', 'Apellido',
                'Teléfono particular', 'Teléfono celular', 'E-mail',
                'Provincia', 'Localidad', 'Calle', 'Altura', 'Estado',
                'Fecha de alta', 'Usuario de alta', 'Fecha de modificación', 'Usuario de modificación'
            ], filas.map(function (chofer) {
                return [
                    texto(chofer.DNI), texto(chofer.CUIL),
                    texto(chofer.Nombre), texto(chofer.Apellido),
                    texto(chofer.TelefonoFijo), texto(chofer.TelefonoCelular), texto(chofer.Email),
                    texto(chofer.Nombre_Provincia), texto(chofer.Nombre_Localidad),
                    texto(chofer.Calle), texto(chofer.AlturaCalle), texto(chofer.EstadoChofer),
                    fechaRegistro(chofer.Fecha_Alta), texto(chofer.Usu_Alta),
                    fechaRegistro(chofer.Fecha_Modi), texto(chofer.Usu_Modi)
                ].map(csvSeguro);
            }));
        }, function (error) {
            listo();
            SGTL.toastError(error.mensajeUsuario || 'No se pudo exportar. Probá de nuevo.');
        });
    }

    function cambiarEstado(chofer, boton) {
        var activar = texto(chofer.EstadoChofer) !== 'Activo';
        var listo = SGTL.procesando(boton);
        var previo = activar
            ? Promise.resolve(null)
            : pedir('/' + chofer.Chofer_ID, 'GET', undefined, 'No se pudo revisar el usuario del chofer.');

        previo.then(function (completo) {
            listo();
            listo = function () { };
            return SGTL.confirmar({
                titulo: (activar ? '¿Activar a ' : '¿Inactivar a ') + nombreDe(chofer) + '?',
                mensaje: !activar && completo && completo.Usuario_Nombre
                    ? 'Mientras esté inactivo, no va a poder entrar a su hoja de ruta.'
                    : '',
                verbo: activar ? 'Activar' : 'Inactivar',
                accion: function () {
                    return pedir('/EstadoChofer/' + chofer.Chofer_ID, 'PUT', {
                        EstadoChofer: activar ? 'Activo' : 'Inactivo'
                    }, 'No se pudo cambiar el estado. Probá de nuevo.');
                }
            });
        }).then(function (hecho) {
            if (!hecho) return;
            SGTL.toastExito(activar ? 'Chofer activado.' : 'Chofer inactivado.');
            return cargar();
        }).catch(function (error) {
            listo();
            SGTL.toastError(error.mensajeUsuario || 'No se pudo cambiar el estado.');
        });
    }

    function eliminar(chofer) {
        SGTL.confirmar({
            titulo: '¿Eliminar a ' + nombreDe(chofer) + '?',
            verbo: 'Eliminar',
            peligro: true,
            accion: function () {
                return pedir('/' + chofer.Chofer_ID, 'GET', undefined, 'No se pudo revisar el estado del chofer.').then(function (vigente) {
                    if (texto(vigente.EstadoChofer) !== 'Inactivo') {
                        var error = new Error('Estado');
                        error.mensajeUsuario = 'El chofer tiene que estar inactivo. Volvé a buscar para revisar su estado.';
                        throw error;
                    }
                    return pedir('/Eliminar/' + chofer.Chofer_ID, 'PUT', undefined, 'No se pudo eliminar el chofer. Probá de nuevo.');
                });
            }
        }).then(function (hecho) {
            if (!hecho) return;
            SGTL.toastExito('Chofer eliminado.');
            return cargar();
        });
    }

    function digitoCuil(valor) {
        var pesos = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
        var suma = 0;
        for (var i = 0; i < 10; i++) suma += (valor.charCodeAt(i) - 48) * pesos[i];
        var esperado = 11 - (suma % 11);
        if (esperado === 11) esperado = 0;
        if (esperado === 10) esperado = 9;
        return (valor.charCodeAt(10) - 48) === esperado ? '' : 'El dígito verificador del CUIL es inválido.';
    }

    function prepararFormularios() {
        var LETRAS = /^[A-Za-záéíóúÁÉÍÓÚüÜñÑ\s´]+$/;
        var MENSAJE_CLAVE = 'Tiene que tener de 8 a 20 caracteres, con al menos una letra y un número.';
        var CAMPOS_ERROR = { DNI: 'Dni', CUIL: 'Cuil', Email: 'Email', Nombre_Usuario: 'Usuario', 'Contraseña': 'Clave' };
        var editandoId = 0;
        var cuilCargado = '';
        var tieneUsuario = false;
        var provinciasPromesa = null;
        var validadorAlta;
        var validadorEditar;
        var cambiosAlta;
        var cambiosEditar;

        function pideAcceso() {
            return !tieneUsuario && (texto(el('editarUsuario').value).length > 0 || el('editarClave').value.length > 0);
        }

        function reglasDe(prefijo, alta) {
            return [
                { id: prefijo + 'Nombre', requerido: 'Completá el nombre.', max: 50, soloLetras: true, regex: LETRAS, mensaje: 'Usá solo letras y espacios.' },
                { id: prefijo + 'Apellido', requerido: 'Completá el apellido.', max: 50, soloLetras: true, regex: LETRAS, mensaje: 'Usá solo letras y espacios.' },
                { id: prefijo + 'Dni', requerido: 'Completá el DNI.', max: 8, soloNumeros: true, regex: /^[0-9]{7,8}$/, mensaje: 'Ingresá un DNI de 7 u 8 números.' },
                {
                    id: prefijo + 'Cuil', requerido: 'Completá el CUIL.', max: 11, soloNumeros: true,
                    regex: /^[0-9]{11}$/, mensaje: 'Ingresá un CUIL de 11 dígitos.',
                    validar: function (valor) {
                        // Un CUIL ya guardado con el dígito mal se puede dejar igual.
                        if (!alta && valor === cuilCargado) return '';
                        return digitoCuil(valor);
                    }
                },
                { id: prefijo + 'Celular', requerido: 'Completá el teléfono celular.', max: 10, soloNumeros: true, regex: /^[0-9]{10}$/, mensaje: 'Ingresá 10 números, con código de área y sin el 15.' },
                { id: prefijo + 'Particular', max: 10, soloNumeros: true, regex: /^[0-9]{10}$/, mensaje: 'Ingresá 10 números, con código de área y sin el 15.' },
                {
                    id: prefijo + 'Email', max: 50,
                    get requerido() { return alta || pideAcceso() ? 'Completá el e-mail.' : ''; },
                    regex: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
                    mensaje: 'Revisá el e-mail: tiene que tener @ y un dominio.'
                },
                { id: prefijo + 'Provincia', requerido: 'Seleccioná una provincia.' },
                { id: prefijo + 'Localidad', requerido: 'Seleccioná una localidad.' },
                { id: prefijo + 'Calle', requerido: 'Completá la calle.', max: 50 },
                { id: prefijo + 'Altura', max: 10 },
                {
                    id: prefijo + 'Usuario', max: 50,
                    get requerido() { return alta || pideAcceso() ? 'Completá el nombre de usuario.' : ''; },
                    regex: /^[A-Za-z0-9_]{1,50}$/,
                    mensaje: 'Usá solo letras, números y guion bajo.'
                },
                {
                    id: prefijo + 'Clave',
                    get requerido() { return alta || pideAcceso() ? 'Completá la contraseña.' : ''; },
                    validar: function (valor, campo) {
                        var clave = campo.value;
                        if (!clave) return '';
                        if (clave.length < 8 || clave.length > 20 || !/[A-Za-z]/.test(clave) || !/[0-9]/.test(clave)) return MENSAJE_CLAVE;
                        return '';
                    }
                }
            ];
        }

        function opciones(select, primera, lista, campoValor, campoTexto) {
            select.replaceChildren(new Option(primera, ''));
            (lista || []).forEach(function (item) {
                select.append(new Option(item[campoTexto], item[campoValor]));
            });
        }

        function cargarProvincias() {
            if (!provinciasPromesa) {
                provinciasPromesa = SGTL.ajax({ url: SGTL.api + '/Provincias', type: 'GET' },
                    'No se pudieron cargar las provincias. Probá de nuevo.').then(function (lista) {
                    lista = (lista || []).slice().sort(function (a, b) {
                        return a.Nombre_Provincia.localeCompare(b.Nombre_Provincia, 'es');
                    });
                    opciones(el('altaProvincia'), 'Seleccioná una provincia', lista, 'Prov_ID', 'Nombre_Provincia');
                    opciones(el('editarProvincia'), 'Seleccioná una provincia', lista, 'Prov_ID', 'Nombre_Provincia');
                    return lista;
                }, function (error) {
                    provinciasPromesa = null;
                    throw error;
                });
            }
            return provinciasPromesa;
        }

        function cargarLocalidades(prefijo, provinciaId, localidadId) {
            var select = el(prefijo + 'Localidad');
            var aviso = prefijo === 'alta' ? '#altaAviso' : '#editarAviso';
            opciones(select, 'Seleccioná una localidad', []);
            select.disabled = true;
            if (!provinciaId) return Promise.resolve();
            return SGTL.ajax({
                url: SGTL.api + '/Provincias/' + provinciaId + '/Localidades',
                type: 'GET'
            }, 'No se pudieron cargar las localidades. Probá de nuevo.').then(function (lista) {
                opciones(select, 'Seleccioná una localidad', lista, 'Loc_ID', 'Nombre_Localidad');
                select.value = localidadId || '';
                select.disabled = false;
            }, function (error) {
                SGTL.avisoFormulario(aviso, error.mensajeUsuario);
            });
        }

        function validadorDe(alta) {
            return alta ? validadorAlta : validadorEditar;
        }

        function aplicarError(error, prefijo) {
            var datos = (error.xhr && error.xhr.responseJSON) || {};
            var sufijo = CAMPOS_ERROR[datos.PropertyName];
            var campo = sufijo && el(prefijo + sufijo);
            var form = prefijo === 'alta' ? '#altaForm' : '#editarForm';
            var aviso = prefijo === 'alta' ? '#altaAviso' : '#editarAviso';
            var mensaje = datos.Message || datos.ErrorMessage || error.mensajeUsuario || 'No se pudo guardar el chofer. Probá de nuevo.';
            if (!campo) return SGTL.avisoFormulario(aviso, mensaje);
            campo.dataset.errorRemoto = mensaje;
            validadorDe(prefijo === 'alta').validar(campo.id);
            SGTL.revisarFormulario(form, aviso);
        }

        function datosDe(prefijo) {
            var datos = {
                Nombre: el(prefijo + 'Nombre').value.trim(),
                Apellido: el(prefijo + 'Apellido').value.trim(),
                DNI: el(prefijo + 'Dni').value.trim(),
                CUIL: el(prefijo + 'Cuil').value.trim(),
                TelefonoCelular: el(prefijo + 'Celular').value.trim(),
                TelefonoFijo: el(prefijo + 'Particular').value.trim(),
                Email: el(prefijo + 'Email').value.trim(),
                ProvID: Number(el(prefijo + 'Provincia').value),
                LocID: Number(el(prefijo + 'Localidad').value),
                Calle: el(prefijo + 'Calle').value.trim(),
                AlturaCalle: el(prefijo + 'Altura').value.trim()
            };
            if (prefijo === 'alta' || pideAcceso()) {
                datos.Acceso = {
                    Nombre_Usuario: el(prefijo + 'Usuario').value.trim(),
                    Contraseña: el(prefijo + 'Clave').value
                };
            }
            if (prefijo === 'alta') datos.EstadoChofer = 'Activo';
            return datos;
        }

        function guardar(evento, alta) {
            evento.preventDefault();
            var prefijo = alta ? 'alta' : 'editar';
            var form = alta ? '#altaForm' : '#editarForm';
            var aviso = alta ? '#altaAviso' : '#editarAviso';
            var validador = validadorDe(alta);
            validador.validarTodo();
            if (!SGTL.revisarFormulario(form, aviso)) return;
            var listo = SGTL.procesando(alta ? '#altaGuardar' : '#editarGuardar');
            pedir(alta ? '' : '/' + editandoId, alta ? 'POST' : 'PUT', datosDe(prefijo),
                'No se pudo guardar el chofer. Probá de nuevo.').then(function () {
                listo();
                (alta ? cambiosAlta : cambiosEditar).limpiar();
                SGTL.modal(alta ? '#altaChofer' : '#editarChofer', 'hide');
                SGTL.toastExito(alta ? 'Chofer registrado.' : 'Chofer actualizado.');
                return cargar();
            }, function (error) {
                listo();
                aplicarError(error, prefijo);
            });
        }

        function marcarRemoto(campo, alta, mensaje) {
            campo.dataset.errorRemoto = mensaje;
            validadorDe(alta).validar(campo.id);
        }

        function engancharRemotos(prefijo, alta) {
            el(prefijo + 'Dni').addEventListener('blur', function () {
                var campo = el(prefijo + 'Dni');
                var dni = campo.value.trim();
                if (!/^[0-9]{7,8}$/.test(dni)) return;
                var ruta = '/ValidarDNI/' + encodeURIComponent(dni);
                if (!alta && editandoId) ruta += '/' + editandoId;
                pedir(ruta, 'GET', undefined, 'No se pudo verificar el DNI.').then(function (respuesta) {
                    if (campo.value.trim() !== dni || respuesta.codigo !== 'DNI_registrado') return;
                    marcarRemoto(campo, alta, respuesta.mensaje);
                });
            });
            el(prefijo + 'Usuario').addEventListener('blur', function () {
                var campo = el(prefijo + 'Usuario');
                var nombre = campo.value.trim();
                if (!/^[A-Za-z0-9_]{1,50}$/.test(nombre)) return;
                SGTL.ajax({
                    url: SGTL.api + '/Choferes/UsuarioLibre',
                    type: 'GET',
                    cache: false,
                    data: { nombre: nombre }
                }, 'No se pudo verificar el usuario.').then(function (respuesta) {
                    if (campo.value.trim() !== nombre || respuesta.Libre) return;
                    marcarRemoto(campo, alta, 'Ya existe un usuario con ese nombre de usuario.');
                });
            });
        }

        function abrirAlta() {
            editandoId = 0;
            cuilCargado = '';
            tieneUsuario = false;
            SGTL.reiniciarFormulario('#altaForm', '#altaAviso');
            validadorAlta.reiniciar();
            cargarLocalidades('alta', '', '');
            SGTL.modal('#altaChofer', 'show');
        }

        abrirEditar = function (id, boton) {
            var listo = SGTL.procesando(boton);
            Promise.all([
                cargarProvincias(),
                pedir('/' + id, 'GET', undefined, 'No se pudo abrir el chofer. Probá de nuevo.')
            ]).then(function (resultado) {
                var chofer = resultado[1];
                listo();
                editandoId = id;
                cuilCargado = texto(chofer.CUIL);
                tieneUsuario = !!chofer.Usuario_Nombre;
                SGTL.reiniciarFormulario('#editarForm', '#editarAviso');
                validadorEditar.reiniciar();
                el('editarEstado').innerHTML = SGTL.estado(chofer.EstadoChofer);
                el('editarFechaAlta').textContent = fechaRegistro(chofer.Fecha_Alta) || '—';
                el('editarNombre').value = texto(chofer.Nombre);
                el('editarApellido').value = texto(chofer.Apellido);
                el('editarDni').value = texto(chofer.DNI);
                el('editarCuil').value = cuilCargado;
                el('editarCelular').value = texto(chofer.TelefonoCelular);
                el('editarParticular').value = texto(chofer.TelefonoFijo);
                el('editarEmail').value = texto(chofer.Email);
                el('editarCalle').value = texto(chofer.Calle);
                el('editarAltura').value = texto(chofer.AlturaCalle);
                el('editarProvincia').value = chofer.ProvID || '';
                el('editarAccesoActual').classList.toggle('d-none', !tieneUsuario);
                el('editarAccesoNuevo').classList.toggle('d-none', tieneUsuario);
                el('editarUsuarioActual').innerHTML = tieneUsuario
                    ? SGTL.escapar(texto(chofer.Usuario_Nombre)) + ' ' + SGTL.estado(chofer.Usuario_Estado)
                    : '';
                SGTL.modal('#editarChofer', 'show');
                return cargarLocalidades('editar', chofer.ProvID, chofer.LocID);
            }).catch(function (error) {
                listo();
                SGTL.toastError(error.mensajeUsuario || 'No se pudo abrir el chofer. Probá de nuevo.');
            });
        };

        validadorAlta = SGTL.validador(reglasDe('alta', true));
        validadorEditar = SGTL.validador(reglasDe('editar', false));
        cambiosAlta = SGTL.cambiosSinGuardar('#altaChofer');
        cambiosEditar = SGTL.cambiosSinGuardar('#editarChofer');
        el('altaForm').addEventListener('submit', function (evento) { guardar(evento, true); });
        el('editarForm').addEventListener('submit', function (evento) { guardar(evento, false); });
        el('btnRegistrar').addEventListener('click', abrirAlta);
        el('altaProvincia').addEventListener('change', function () {
            cargarLocalidades('alta', el('altaProvincia').value, '');
        });
        el('editarProvincia').addEventListener('change', function () {
            cargarLocalidades('editar', el('editarProvincia').value, '');
        });
        engancharRemotos('alta', true);
        engancharRemotos('editar', false);
        cargarProvincias().catch(function (error) {
            SGTL.toastError(error.mensajeUsuario || 'No se pudieron cargar las provincias. Probá de nuevo.');
        });
    }

    function ver(id, boton) {
        var turno = ++detalle;
        var listo = SGTL.procesando(boton);

        SGTL.ajax({
            url: SGTL.api + '/Choferes/' + id,
            type: 'GET',
            cache: false
        }, 'No se pudo abrir el detalle. Probá de nuevo.').then(function (chofer) {
            if (turno !== detalle) return;
            el('detalleChoferTitulo').textContent = 'Detalle del chofer';
            el('detalleEstado').innerHTML = SGTL.estado(chofer.EstadoChofer);
            dato('dNombre', chofer.Nombre);
            dato('dApellido', chofer.Apellido);
            dato('dDni', chofer.DNI);
            dato('dCuil', chofer.CUIL);
            dato('dEmail', chofer.Email);
            dato('dCelular', chofer.TelefonoCelular);
            dato('dParticular', chofer.TelefonoFijo);
            dato('dProvincia', chofer.Nombre_Provincia);
            dato('dLocalidad', chofer.Nombre_Localidad);
            dato('dCalle', chofer.Calle);
            dato('dAltura', chofer.AlturaCalle);
            el('detalleUsuario').innerHTML = chofer.Usuario_Nombre
                ? SGTL.escapar(texto(chofer.Usuario_Nombre)) + ' ' + SGTL.estado(chofer.Usuario_Estado)
                : '<span class="text-muted">Sin usuario</span>';
            el('detalleRegistro').textContent = SGTL.textoRegistro(
                texto(chofer.Usu_Alta), fechaRegistro(chofer.Fecha_Alta),
                texto(chofer.Usu_Modi), fechaRegistro(chofer.Fecha_Modi)
            );
            SGTL.tabla.cargando('#detalleCamiones', 2);
            SGTL.modal('#detalleChofer', 'show');

            return SGTL.ajax({
                url: SGTL.api + '/Choferes/' + id + '/Chofer_Camion',
                type: 'GET',
                cache: false
            }, 'No se pudieron cargar los camiones asignados.').then(function (camiones) {
                if (turno !== detalle) return;
                if (!camiones || !camiones.length) {
                    SGTL.tabla.vacia('#detalleCamiones', 2, 'No hay un camión asignado.');
                    return;
                }
                SGTL.tabla.llenar('#detalleCamiones', camiones.map(function (camion) {
                    return '<tr><td>' + SGTL.escapar(texto(camion.Dominio) || '—') + '</td><td>' +
                        SGTL.escapar(texto(camion.Cedula) || '—') + '</td></tr>';
                }).join(''));
            }, function () {
                if (turno !== detalle) return;
                SGTL.tabla.vacia('#detalleCamiones', 2, 'No se pudieron cargar los camiones asignados.');
            });
        }, function (error) {
            if (turno === detalle) SGTL.toastError(error.mensajeUsuario || 'No se pudo abrir el detalle. Probá de nuevo.');
        }).then(listo, listo);
    }

    function apariencia() {
        window.loadHeader().catch(function () {
            SGTL.toastError('No se pudo cargar el encabezado. Recargá la página para volver a intentar.');
        });
        window.loadFooter();
        fetch(SGTL.api + '/GestionContenido/1').then(function (respuesta) {
            if (!respuesta.ok) throw new Error();
            return respuesta.json();
        }).then(function (contenido) {
            window.applyStyles(contenido.Logo, contenido.ColorFondo, contenido.ColorBotonesMenu, contenido.ContenidoPiePagina);
        }).catch(function () {
            if (window.applyStyles) window.applyStyles();
            SGTL.toastError('No se pudo cargar la apariencia. Se muestra la configuración predeterminada.');
        });
    }

    function iniciar() {
        if (gestion) prepararFormularios();
        apariencia();
        SGTL.rangoFechas('#fFecha', {
            onClose: function (fechas) {
                if (fechas.length !== 1) buscar();
            }
        });

        var camposFiltro = ['#fDni', '#fFecha', '#fEstado'];
        if (!gestion) camposFiltro.unshift('#fNombre', '#fApellido');
        var filtros = SGTL.filtros(camposFiltro, buscar);

        function letras(evento) {
            evento.target.value = evento.target.value.replace(/[^A-Za-zÁÉÍÓÚáéíóúÑñüÜ\s']/g, '');
            filtros.actualizar();
        }

        if (el('fNombre')) el('fNombre').addEventListener('input', letras);
        if (el('fApellido')) el('fApellido').addEventListener('input', letras);
        el('fDni').addEventListener('input', function (evento) {
            evento.target.value = evento.target.value.replace(/\D/g, '').slice(0, 8);
            filtros.actualizar();
        });
        el('fEstado').addEventListener('change', buscar);
        el('formBuscar').addEventListener('submit', function (evento) {
            evento.preventDefault();
            buscar();
        });
        el('btnExportar').addEventListener('click', exportar);
        el('filasChoferes').addEventListener('click', function (evento) {
            var boton = evento.target.closest('button[data-accion]');
            if (!boton || boton.disabled || !boton.dataset.accion) return;
            if (boton.dataset.accion === 'ver') return ver(boton.dataset.id, boton);
            if (boton.dataset.accion === 'editar') return abrirEditar(boton.dataset.id, boton);
            if (!gestion) return;
            var chofer = visibles.filter(function (item) {
                return String(item.Chofer_ID) === boton.dataset.id;
            })[0];
            if (!chofer) return;
            if (boton.dataset.accion === 'activar' || boton.dataset.accion === 'inactivar') cambiarEstado(chofer, boton);
            else if (boton.dataset.accion === 'eliminar' && texto(chofer.EstadoChofer) === 'Inactivo') eliminar(chofer);
        });
        el('detalleChofer').addEventListener('hidden.bs.modal', function () {
            detalle++;
        });
        orden = SGTL.tabla.habilitarOrden('#tablaChoferes', function () {
            pagina = 1;
            cargar();
        }, { orden: 'Fecha_Alta', direccion: 'desc' });
        buscar();
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar, { once: true });
    else iniciar();
})();