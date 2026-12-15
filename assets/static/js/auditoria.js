'use strict';

const API_AUDITORIA = SGTL.api + '/Auditoria';

const MODULOS_AUDITORIA = {
    presupuestos: ['Presupuestos', 'Presupuesto'],
    viajes: ['Viajes', 'Viaje'],
    clientes: ['Clientes', 'Cliente'],
    usuarios: ['Usuarios', 'Usuario'],
    grupos: ['Grupos y permisos', 'Grupo'],
    gruposusuarios: ['Usuarios por grupo', 'Asignación'],
    gruposmenu: ['Permisos por grupo', 'Permiso'],
    camiones: ['Camiones', 'Camión'],
    choferes: ['Choferes', 'Chofer'],
    chofercamion: ['Asignación de camiones', 'Asignación'],
    origen: ['Orígenes', 'Origen'],
    destino: ['Destinos', 'Destino'],
    proformas: ['Proformas', 'Proforma'],
    facturas: ['Facturas', 'Factura'],
    comprobantes: ['Comprobantes', 'Comprobante'],
    recibos: ['Recibos', 'Recibo'],
    empresa: ['Empresa', 'Empresa'],
    galpon: ['Galpón', 'Galpón'],
    tarifas: ['Tarifas', 'Tarifa'],
    tarifarios: ['Tarifarios', 'Tarifario'],
    tarifariorevisar: ['Revisión de tarifas', 'Revisión'],
    tarifasfijas: ['Tarifas fijas', 'Tarifa'],
    tarifaskm: ['Tarifas por kilómetro', 'Tarifa'],
    tipocomprobante: ['Tipos de comprobante', 'Tipo de comprobante'],
    tiposcomprobante: ['Tipos de comprobante', 'Tipo de comprobante'],
    emailperfiles: ['Perfiles de e-mail', 'Perfil'],
    emailsmodulos: ['E-mail por módulo', 'Asignación'],
    smtpperfiles: ['Perfiles de e-mail', 'Perfil'],
    emailservidor: ['Perfiles de e-mail', 'Perfil'],
    provincias: ['Provincias', 'Provincia'],
    localidades: ['Localidades', 'Localidad'],
    menu: ['Permisos', 'Permiso'],
    documentacion: ['Documentación', 'Documento'],
    gestioncontenido: ['Contenido', 'Configuración'],
    whatsappconfig: ['WhatsApp', 'Configuración']
};

const REFERENCIAS_AUDITORIA = [
    {
        clave: 'cliente',
        etiqueta: 'Cliente',
        ids: ['clienteid'],
        nombres: ['cliente', 'clientenombre']
    },
    {
        clave: 'origen',
        etiqueta: 'Origen',
        ids: ['origenid'],
        nombres: ['origen', 'origennombre']
    },
    {
        clave: 'destino',
        etiqueta: 'Destino',
        ids: ['destinoid'],
        nombres: ['destino', 'destinonombre']
    },
    {
        clave: 'camion',
        etiqueta: 'Camión',
        ids: ['camionid'],
        nombres: ['camion', 'camiondominio']
    },
    {
        clave: 'chofer',
        etiqueta: 'Chofer',
        ids: ['choferid'],
        nombres: ['chofer', 'chofernombre']
    },
    {
        clave: 'grupo',
        etiqueta: 'Grupo',
        ids: ['grupoid'],
        nombres: ['gruponombre']
    },
    {
        clave: 'usuario',
        etiqueta: 'Usuario',
        ids: ['usuarioid'],
        nombres: ['nombreusuario']
    },
    {
        clave: 'provincia',
        etiqueta: 'Provincia',
        ids: ['provid', 'provinciaid'],
        nombres: ['provincia']
    },
    {
        clave: 'localidad',
        etiqueta: 'Localidad',
        ids: ['locid', 'localidadid'],
        nombres: ['localidad']
    },
    {
        clave: 'menu',
        etiqueta: 'Permiso',
        ids: ['menuid'],
        nombres: ['menunombre']
    },
    {
        clave: 'viaje',
        etiqueta: 'Viaje',
        ids: ['viajeid'],
        nombres: []
    },
    {
        clave: 'presupuesto',
        etiqueta: 'Presupuesto',
        ids: ['presupuestoid'],
        nombres: []
    },
    {
        clave: 'proforma',
        etiqueta: 'Proforma',
        ids: ['proformaid'],
        nombres: []
    },
    {
        clave: 'tarifafija',
        etiqueta: 'Tarifa fija',
        ids: ['tarifafijaid'],
        nombres: []
    },
    {
        clave: 'tarifakm',
        etiqueta: 'Tarifa por kilómetro',
        ids: ['tarifakmid'],
        nombres: []
    }
];

const CAMPOS_AUDITORIA = definirCamposAuditoria();

const OMITIDOS_AUDITORIA =
    /^(usualta|fechaalta|usumodi|fechamodi|versionsesion|contrasena|clave|password)$|id$/;

let estadoAuditoria = { pagina: 1, tamanio: 15 };
let cacheAuditoria = {};
let ultimaBusquedaAuditoria = 0;
let filtrosAplicadosAuditoria = null;
let totalAuditoria = 0;
let exportandoAuditoria = false;
let buscandoAuditoria = false;
let puedeDescargarLogAuditoria = false;

function normalizarAuditoria(valor) {
    return String(valor == null ? '' : valor)
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '');
}

function definirCamposAuditoria() {
    const campos = Object.create(null);

    function agregar(claves, etiqueta, tipo) {
        claves.split('|').forEach(clave => {
            campos[clave] = {
                etiqueta,
                tipo: tipo || 'texto'
            };
        });
    }

    agregar(
        'estado|estadousuario|estadocamion|estadochofer|estadoviaje|estadocliente',
        'Estado',
        'estado'
    );

    agregar('nombre', 'Nombre');
    agregar('apellido', 'Apellido');
    agregar('nombreusuario', 'Nombre de usuario');
    agregar('gruponombre', 'Nombre del grupo');
    agregar('razonsocial', 'Razón social');
    agregar('cliente', 'Cliente');
    agregar('cuitcliente|cuit', 'CUIT');
    agregar('cuil|cuilchofer', 'CUIL');
    agregar('dni', 'DNI');
    agregar('rol', 'Rol', 'rol');
    agregar('email|correo|emailcliente', 'E-mail');
    agregar('telefono|celular|telefonocliente', 'Teléfono');
    agregar('calle|direccion', 'Dirección');
    agregar('alturacalle', 'Altura');
    agregar('codigopostal|cp', 'Código postal');
    agregar('tipocliente', 'Tipo de cliente', 'tipoCliente');
    agregar('provincia', 'Provincia');
    agregar('localidad', 'Localidad');
    agregar('dominio|patente|camion', 'Camión');
    agregar('marca', 'Marca');
    agregar('modelo', 'Modelo');
    agregar('anomodelo', 'Año del modelo');
    agregar('nummotor', 'Número de motor');
    agregar('numchasis', 'Número de chasis');
    agregar('tipo', 'Tipo');
    agregar('equipofrio', 'Equipo de frío');
    agregar('origen', 'Origen');
    agregar('destino', 'Destino');
    agregar('chofer', 'Chofer');

    agregar('fechainicio|fechasalida', 'Fecha de salida', 'fecha');
    agregar('fechafin|fechallegada', 'Fecha de llegada', 'fecha');
    agregar('fechacompra', 'Fecha de compra', 'fecha');
    agregar('fechaitv', 'Vencimiento de ITV', 'fecha');
    agregar('fecha|fechaemision', 'Fecha', 'fecha');
    agregar('fechavencimiento|vencimiento', 'Vencimiento', 'fecha');
    agregar('desde|fechadesde', 'Desde', 'fecha');
    agregar('hasta|fechahasta', 'Hasta', 'fecha');

    agregar('distancia|distanciakm|kilometros|km', 'Distancia', 'km');
    agregar(
        'importeviaje|importe|total|montototal|importetotal',
        'Importe',
        'monto'
    );
    agregar('subtotal', 'Subtotal', 'monto');
    agregar('saldo', 'Saldo', 'monto');
    agregar('precio|preciofinal|tarifa|valor', 'Valor', 'monto');
    agregar('tipotarifa', 'Tipo de tarifa', 'estado');
    agregar('validez', 'Validez', 'dias');
    agregar(
        'minutosruta|duracionminutos',
        'Duración del recorrido',
        'minutos'
    );

    agregar('numremito|remito', 'Número de remito');
    agregar('numdecarga|numerocarga', 'Número de carga');
    agregar('observaciones|observacion|notas', 'Observaciones');
    agregar('motivo', 'Motivo');
    agregar('descripcion', 'Descripción');
    agregar('numero|numerocomprobante', 'Número');
    agregar('puntoventa', 'Punto de venta');
    agregar('letra', 'Letra');
    agregar('resultadoentrega', 'Resultado de la entrega', 'estado');
    agregar('fechaentrega', 'Fecha de entrega', 'fecha');
    agregar('importeaplicado', 'Importe aplicado', 'monto');
    agregar('condfiscal', 'Condición fiscal');
    agregar('formapago', 'Forma de pago');
    agregar('plazopago', 'Plazo de pago');
    agregar('tarifadetalle', 'Detalle de la tarifa');
    agregar('tiempo', 'Tiempo estimado');
    agregar('texto', 'Detalle');

    agregar('activo|habilitado', 'Activo', 'booleano');
    agregar(
        'contrasenacambiada|contrasenamodificada|cambioclave',
        'Contraseña actualizada',
        'booleano'
    );

    agregar('grupos|grupoids', 'Grupos', 'lista');
    agregar('permisos|menus|menuids', 'Permisos', 'lista');
    agregar('usuarios|usuarioids', 'Usuarios', 'lista');
    agregar('menunombre', 'Permiso');
    agregar('modulo', 'Módulo');
    agregar('perfil|nombreperfil|perfilnombre', 'Perfil de e-mail');
    agregar('asunto', 'Asunto');
    agregar('destinatario|destinatarios', 'Destinatario');
    agregar('enviado|exito', 'Envío realizado', 'booleano');

    return campos;
}

function etiquetaAuditoria(clave) {
    const texto = String(clave || '')
        .replace(/([a-z])([A-Z])/g, '$1 $2')
        .replace(/_/g, ' ')
        .trim()
        .toLocaleLowerCase('es-AR');

    return texto.charAt(0).toUpperCase() + texto.slice(1);
}

function moduloAuditoria(entidad) {
    return MODULOS_AUDITORIA[normalizarAuditoria(entidad)] ||
        [etiquetaAuditoria(entidad) || 'Otros movimientos', 'Registro'];
}

function registroAuditoria(it) {
    const partes = /^\s*([a-zA-Z_]+)\s*=\s*(\d+)\s*$/.exec(
        it.Clave || ''
    );

    return partes
        ? moduloAuditoria(it.Entidad)[1] + ' #' + partes[2]
        : 'Registro asociado al movimiento';
}

function estableAuditoria(valor) {
    if (Array.isArray(valor)) {
        return '[' + valor.map(estableAuditoria).join(',') + ']';
    }

    if (valor && typeof valor === 'object') {
        return '{' + Object.keys(valor)
            .sort()
            .map(clave =>
                JSON.stringify(clave) + ':' + estableAuditoria(valor[clave])
            )
            .join(',') + '}';
    }

    return JSON.stringify(valor);
}

function textoListaAuditoria(valor) {
    if (!Array.isArray(valor)) return null;
    if (!valor.length) return 'Sin asignaciones';

    const textos = valor.map(item => {
        if (typeof item === 'number') return 'Referencia #' + item;
        if (typeof item === 'string') return item;
        if (!item || typeof item !== 'object') return null;

        const pares = Object.keys(item).map(clave => [
            normalizarAuditoria(clave),
            item[clave]
        ]);

        const nombre = pares.find(par =>
            /^(gruponombre|menunombre|nombreusuario|nombre|descripcion)$/
                .test(par[0])
        );

        const id = pares.find(par =>
            /^(grupoid|menuid|usuarioid|id)$/.test(par[0])
        );

        return nombre && nombre[1] != null
            ? String(nombre[1])
            : id
                ? 'Referencia #' + id[1]
                : null;
    });

    return textos.some(texto => texto == null)
        ? null
        : textos.join('; ');
}

function textoValorAuditoria(valor, tipo) {
    if (valor === null) return 'Sin asignar';

    if (
        typeof valor === 'string' &&
        /^\[valor extenso omitido:/i.test(valor)
    ) {
        return null;
    }

    if (tipo === 'lista') return textoListaAuditoria(valor);

    if (tipo === 'referencia') {
        return valor.nombre || (
            valor.id == null
                ? 'Sin asignar'
                : 'Referencia #' + valor.id
        );
    }

    if (typeof valor === 'object') return null;
    if (valor === '') return 'Sin completar';

    if (tipo === 'booleano' || typeof valor === 'boolean') {
        if (
            valor === true ||
            valor === 'true' ||
            valor === 1 ||
            valor === '1'
        ) {
            return 'Sí';
        }

        if (
            valor === false ||
            valor === 'false' ||
            valor === 0 ||
            valor === '0'
        ) {
            return 'No';
        }

        return null;
    }

    if (tipo === 'fecha') {
        return SGTL.fecha(valor, {
            hora: /[T ]\d{2}:\d{2}/.test(String(valor))
        }) || null;
    }

    if (tipo === 'tipoCliente') {
        return {
            directo: 'Directo',
            con_plataforma: 'Con plataforma'
        }[String(valor).trim().toLowerCase()] || null;
    }

    if (tipo === 'rol') {
        return {
            admin: 'Administrador',
            user: 'Usuario',
            chofer: 'Chofer'
        }[String(valor).toLowerCase()] || null;
    }

    if (['km', 'monto', 'dias', 'minutos'].includes(tipo)) {
        if (!/^-?\d+(?:\.\d+)?$/.test(String(valor))) return String(valor);

        if (tipo === 'monto') return SGTL.monto(valor);
        if (tipo === 'km') return SGTL.km(valor) + ' km';

        return String(valor) + (
            tipo === 'dias'
                ? ' días'
                : ' minutos'
        );
    }

    return tipo === 'estado'
        ? String(valor).replace(/_/g, ' ')
        : String(valor);
}

function esJsonAuditoria(valor) {
    try {
        JSON.parse(valor);
        return true;
    } catch (e) {
        return false;
    }
}

function separarTextoAuditoria(valor) {
    if (
        valor == null ||
        String(valor).trim() === '' ||
        esJsonAuditoria(valor)
    ) {
        return null;
    }

    const antes = {};
    const despues = {};
    const sueltos = [];

    String(valor).split(';').forEach(parte => {
        const par = /^([A-Za-zÁÉÍÓÚáéíóúÑñ_ ]+)=(.*)$/.exec(parte.trim());

        if (!par) {
            if (parte.trim()) sueltos.push(parte.trim());
            return;
        }

        const clave = par[1].trim();
        const cambio = par[2].split(' -> ').map(texto => texto.trim());
        const ultimo = cambio[cambio.length - 1];

        if (cambio.length === 2) antes[clave] = cambio[0];
        if (ultimo) despues[clave] = ultimo;
    });

    if (sueltos.length) {
        despues.Texto = sueltos.join('; ')
            .replace(/\b([A-Z][a-z]+)_ID=(\d+)/g, '$1 #$2')
            .replace(/ por (\d+\.\d{2})$/, (texto, importe) =>
                ' por ' + SGTL.monto(importe)
            );
    }

    return { antes, despues };
}

function leerValoresAuditoria(original, entidad) {
    const campos = new Map();
    let adicional = false;

    if (original == null || original === '') {
        return { campos, adicional };
    }

    function guardar(clave, etiqueta, valor, tipo) {
        const texto = textoValorAuditoria(valor, tipo);

        if (texto == null) {
            adicional = true;
            return;
        }

        if (campos.has(clave)) {
            adicional = true;
            return;
        }

        campos.set(clave, {
            etiqueta,
            valor,
            texto,
            tipo
        });
    }

    function visitar(entrada, prefijo, profundidad) {
        if (profundidad > 8) {
            adicional = true;
            return;
        }

        let objeto = entrada;

        if (typeof objeto === 'string') {
            try {
                objeto = JSON.parse(objeto);
            } catch (e) {
                adicional = true;
                return;
            }

            if (typeof objeto === 'string') {
                return visitar(objeto, prefijo, profundidad + 1);
            }
        }

        if (objeto === null) return;

        if (
            !objeto ||
            typeof objeto !== 'object' ||
            Array.isArray(objeto)
        ) {
            adicional = true;
            return;
        }

        const claves = Object.keys(objeto);
        const porNombre = new Map(
            claves.map(clave => [normalizarAuditoria(clave), clave])
        );
        const consumidas = new Set();
        const singular = normalizarAuditoria(
            moduloAuditoria(entidad)[1]
        );

        REFERENCIAS_AUDITORIA.forEach(ref => {
            if (ref.clave === singular) return;

            const claveId = ref.ids
                .map(clave => porNombre.get(clave))
                .find(Boolean);

            const claveNombre = ref.nombres
                .map(clave => porNombre.get(clave))
                .find(Boolean);

            if (!claveId && !claveNombre) return;

            const id = claveId ? objeto[claveId] : null;
            const nombre = claveNombre ? objeto[claveNombre] : null;

            if (
                (id != null && typeof id === 'object') ||
                (nombre != null && typeof nombre === 'object')
            ) {
                return;
            }

            guardar(
                prefijo + ref.clave,
                ref.etiqueta,
                {
                    id,
                    nombre: nombre == null ? '' : String(nombre)
                },
                'referencia'
            );

            if (claveId) consumidas.add(claveId);
            if (claveNombre) consumidas.add(claveNombre);
        });

        claves.forEach(clave => {
            if (consumidas.has(clave)) return;

            const nombre = normalizarAuditoria(clave);
            const valor = objeto[clave];

            if (OMITIDOS_AUDITORIA.test(nombre)) return;

            if (nombre === 'datos' || nombre === 'detalle') {
                if (valor != null && valor !== '') {
                    visitar(valor, prefijo, profundidad + 1);
                }
                return;
            }

            const campo = CAMPOS_AUDITORIA[nombre] || {
                etiqueta: etiquetaAuditoria(clave),
                tipo: 'texto'
            };

            guardar(prefijo + nombre, campo.etiqueta, valor, campo.tipo);
        });
    }

    visitar(original, '', 0);

    return { campos, adicional };
}

function prepararDetalleAuditoria(it) {
    const textoAnterior = separarTextoAuditoria(it.Valores_Anteriores);
    const textoNuevo = separarTextoAuditoria(it.Valores_Nuevos);

    const antes = leerValoresAuditoria(
        textoAnterior || textoNuevo
            ? Object.assign({}, textoAnterior?.despues, textoNuevo?.antes)
            : it.Valores_Anteriores,
        it.Entidad
    );
    const despues = leerValoresAuditoria(
        textoNuevo ? textoNuevo.despues : it.Valores_Nuevos,
        it.Entidad
    );

    const accion = String(it.Accion || '').toUpperCase();

    const anteriorGuardado =
        it.Valores_Anteriores != null &&
        !['', 'null', '{}'].includes(
            String(it.Valores_Anteriores).trim()
        );

    const nuevaVersion =
        accion === 'INSERT' &&
        normalizarAuditoria(it.Entidad) === 'empresa' &&
        anteriorGuardado;

    const comparar = nuevaVersion || (
        ['UPDATE', 'ESTADO', 'GENERAR', 'ANULAR', 'IMPUTAR'].includes(accion) &&
        antes.campos.size > 0
    );

    let adicional = antes.adicional || despues.adicional;

    const filas = [];
    const contexto = [];

    const resumenes = {
        INSERT: 'Se dio de alta el registro.',
        UPDATE: 'Se modificó el registro.',
        ESTADO: 'Se cambió el estado del registro.',
        GENERAR: normalizarAuditoria(it.Entidad) === 'presupuestos'
            ? 'Se generó el viaje a partir del presupuesto.'
            : 'Se generó la proforma.',
        EMITIR: 'Se emitió el comprobante.',
        ANULAR: 'Se anuló el registro.',
        IMPUTAR: 'Se imputó el comprobante.',
        EDITAR: 'Se editó el registro.',
        RECLAMO: 'Se registró un reclamo.',
        EVIDENCIA: 'Se actualizó la evidencia del viaje.',
        CAMBIO_CONTRASENA: 'El usuario cambió su contraseña.',
        EMAIL_SEND: 'Se registró el envío de un documento por e-mail.',
        EMAIL_ERROR: 'No se pudo enviar el documento por e-mail.',
        DELETE: 'Se eliminó el registro.',
        LOGIN: 'El usuario inició sesión.',
        LOGOUT: 'El usuario cerró sesión.',
        RECUPERO_CONTRASENA:
            'Se registró una solicitud de recuperación de contraseña.',
        SMTP_TEST: 'Se registró una prueba de correo.',
        EMAIL_MODULE:
            'Se registró una asignación de perfil de e-mail.',
        KM_MANUAL:
            'Se registró un ajuste manual de distancia.'
    };

    if (comparar) {
        const claves = new Set([
            ...antes.campos.keys(),
            ...despues.campos.keys()
        ]);

        claves.forEach(clave => {
            const a = antes.campos.get(clave);
            const d = despues.campos.get(clave);

            const fila = {
                etiqueta: (d || a).etiqueta,
                antes: a ? a.texto : '—',
                despues: d ? d.texto : '—'
            };

            const iguales =
                a &&
                d &&
                estableAuditoria(a.valor) === estableAuditoria(d.valor);

            if (
                !iguales &&
                a &&
                d &&
                a.tipo === 'referencia' &&
                fila.antes === fila.despues
            ) {
                fila.antes += a.valor.id == null
                    ? ' (sin referencia)'
                    : ' (referencia #' + a.valor.id + ')';

                fila.despues += d.valor.id == null
                    ? ' (sin referencia)'
                    : ' (referencia #' + d.valor.id + ')';
            }

            if (!iguales && fila.antes === fila.despues) {
                adicional = true;
                return;
            }

            (iguales ? contexto : filas).push(fila);
        });
    } else {
        const origen = accion === 'DELETE' && antes.campos.size
            ? antes
            : despues;

        origen.campos.forEach(campo => {
            filas.push({
                etiqueta: campo.etiqueta,
                despues: campo.texto
            });
        });
    }

    let resumen = resumenes[accion] ||
        'Se registró un movimiento en el sistema.';

    const estado = filas.find(fila => fila.etiqueta === 'Estado');

    if (nuevaVersion) {
        resumen = 'Se guardó una nueva versión de los datos de la empresa.';
    } else if (
        comparar &&
        estado &&
        ['UPDATE', 'ESTADO'].includes(accion)
    ) {
        resumen = 'El estado pasó de «' +
            estado.antes +
            '» a «' +
            estado.despues +
            '».';
    }

    return {
        comparar,
        filas,
        contexto,
        adicional,
        resumen,
        nuevaVersion
    };
}

function filaDetalleAuditoria(fila, comparar) {
    return '<tr>' +
        '<th scope="row" class="text-break">' +
        SGTL.escapar(fila.etiqueta) +
        '</th>' +
        (
            comparar
                ? '<td class="text-break">' +
                SGTL.escapar(fila.antes) +
                '</td>'
                : ''
        ) +
        '<td class="text-break">' +
        SGTL.escapar(fila.despues) +
        '</td>' +
        '</tr>';
}

function crearLogAuditoria(items, filtros, fecha) {
    const lineas = [
        'SGTL - Log de auditoría',
        'Generado: ' + SGTL.fecha(fecha || new Date(), { segundos: true }),
        'Cantidad de movimientos: ' + items.length,
        '',
        'Filtros aplicados (valores enviados a la API):'
    ];

    [
        'usuario',
        'entidad',
        'accion',
        'desde',
        'hasta',
        'texto'
    ].forEach(clave => {
        lineas.push(
            clave + ': ' + JSON.stringify(filtros[clave] || null)
        );
    });

    items.forEach(it => {
        lineas.push(
            '',
            '='.repeat(72),
            'Movimiento #' + it.Auditoria_ID
        );

        [
            'Auditoria_ID',
            'Fecha',
            'Usuario',
            'Accion',
            'Entidad',
            'Clave',
            'Origen'
        ].forEach(clave => {
            lineas.push(
                clave + ': ' +
                JSON.stringify(it[clave] == null ? null : it[clave])
            );
        });

        [
            'Valores_Anteriores',
            'Valores_Nuevos'
        ].forEach(clave => {
            const valor = it[clave];

            lineas.push(
                '',
                clave + (
                    valor == null
                        ? ' [NULL]'
                        : ' [texto original; ' +
                        String(valor).length +
                        ' caracteres]'
                )
            );

            if (valor != null) lineas.push(String(valor));
        });
    });

    return lineas.join('\r\n') + '\r\n';
}

function errorAuditoria(mensaje) {
    const error = new Error(mensaje);
    error.mensajeUsuario = mensaje;
    return error;
}

async function consultarExportacionAuditoria(filtros, solicitar) {
    const parametros = new URLSearchParams(filtros);

    const datos = await (solicitar || pedirAuditoria)(
        '/ExportarLog?' + parametros.toString()
    );

    if (datos?.puedeDescargarLog !== true) {
        const error = errorAuditoria('Solo los administradores pueden descargar el log.');
        error.xhr = { status: 403 };
        throw error;
    }

    if (
        !datos ||
        !Array.isArray(datos.items) ||
        !Number.isInteger(datos.total) ||
        datos.items.length !== datos.total
    ) {
        throw errorAuditoria(
            'No se pudo obtener el log completo. ' +
            'Volvé a buscar y probá de nuevo.'
        );
    }

    return datos.items;
}

async function pedirAuditoria(ruta) {
    let respuesta;

    try {
        respuesta = await fetch(API_AUDITORIA + ruta, {
            headers: SGTL.encabezados({ Accept: 'application/json' })
        });
    } catch (e) {
        throw errorAuditoria(
            'No se pudo conectar con el servidor. ' +
            'Revisá la conexión y probá de nuevo.'
        );
    }

    let datos;
    try {
        datos = await respuesta.json();
    } catch (e) {
        if (respuesta.ok) {
            throw errorAuditoria('No se pudo leer la auditoría. Probá de nuevo.');
        }
    }

    if (!respuesta.ok) {
        const mensaje = respuesta.status === 403
            ? ruta.startsWith('/ExportarLog')
                ? 'Solo los administradores pueden descargar el log.'
                : 'No tenés permiso para consultar Auditoría.'
            : 'No se pudo cargar la auditoría. Probá de nuevo.';

        const error = errorAuditoria(SGTL.mensajeError(
            { status: respuesta.status, responseJSON: datos }, mensaje
        ));
        error.xhr = { status: respuesta.status, responseJSON: datos };
        throw error;
    }

    return datos;
}

function leerFiltrosAuditoria() {
    const filtros = {};

    [
        ['fUsuario', 'usuario'],
        ['fEntidad', 'entidad'],
        ['fAccion', 'accion'],
        ['fTexto', 'texto']
    ].forEach(par => {
        const valor = document.getElementById(par[0]).value.trim();
        if (valor) filtros[par[1]] = valor;
    });

    const fechas = SGTL.valorRango('#fFecha');

    if (fechas) {
        filtros.desde = fechas.desde;
        filtros.hasta = fechas.hasta;
    }

    return filtros;
}

function actualizarExportarAuditoria() {
    const boton = document.getElementById('btnExportarLog');
    boton.classList.toggle('d-none', !puedeDescargarLogAuditoria);
    boton.disabled = !puedeDescargarLogAuditoria ||
        exportandoAuditoria ||
        buscandoAuditoria ||
        !filtrosAplicadosAuditoria ||
        totalAuditoria === 0;

    document.getElementById('ayudaDescargarLog')
        .classList.toggle('d-none', !puedeDescargarLogAuditoria);
}

async function buscarAuditoria(pagina, conservarFiltros) {
    const busqueda = ++ultimaBusquedaAuditoria;

    const filtros =
        conservarFiltros && filtrosAplicadosAuditoria
            ? { ...filtrosAplicadosAuditoria }
            : leerFiltrosAuditoria();

    estadoAuditoria.pagina = pagina || 1;

    const parametros = new URLSearchParams(filtros);
    parametros.set('page', estadoAuditoria.pagina);
    parametros.set('pageSize', estadoAuditoria.tamanio);

    buscandoAuditoria = true;
    actualizarExportarAuditoria();

    SGTL.tabla.cargando('#cuerpoAuditoria', 6);

    try {
        const datos = await pedirAuditoria(
            '?' + parametros.toString()
        );

        if (busqueda !== ultimaBusquedaAuditoria) return;

        if (
            !datos ||
            !Array.isArray(datos.items) ||
            !Number.isInteger(datos.total)
        ) {
            throw errorAuditoria(
                'No se pudo leer la auditoría. Probá de nuevo.'
            );
        }

        puedeDescargarLogAuditoria = datos.puedeDescargarLog === true;
        filtrosAplicadosAuditoria = Object.freeze({ ...filtros });
        totalAuditoria = datos.total;

        renderTablaAuditoria(datos);
    } catch (error) {
        if (busqueda !== ultimaBusquedaAuditoria) return;

        puedeDescargarLogAuditoria = false;
        filtrosAplicadosAuditoria = null;
        totalAuditoria = 0;
        cacheAuditoria = {};

        SGTL.tabla.vacia(
            '#cuerpoAuditoria',
            6,
            'No se pudo cargar la auditoría.'
        );

        SGTL.tabla.paginacion('#paginacion', { total: 0 });

        SGTL.toastError(
            error.mensajeUsuario ||
            'No se pudo cargar la auditoría. Probá de nuevo.'
        );
    } finally {
        if (busqueda === ultimaBusquedaAuditoria) {
            buscandoAuditoria = false;
            actualizarExportarAuditoria();
        }
    }
}

function renderTablaAuditoria(datos) {
    cacheAuditoria = {};

    SGTL.tabla.paginacion('#paginacion', {
        total: datos.total,
        pagina: estadoAuditoria.pagina,
        tamanioPagina: estadoAuditoria.tamanio,

        alCambiarPagina: pagina => buscarAuditoria(pagina, true),

        alCambiarTamanio: tamanio => {
            estadoAuditoria.tamanio = tamanio;
            buscarAuditoria(1, true);
        }
    });

    if (!datos.items.length) {
        SGTL.tabla.vacia('#cuerpoAuditoria', 6);
        return;
    }

    SGTL.tabla.llenar(
        '#cuerpoAuditoria',
        datos.items.map(it => {
            cacheAuditoria[it.Auditoria_ID] = it;

            return '<tr>' +
                '<td class="text-center text-nowrap">' +
                SGTL.escapar(
                    SGTL.fecha(it.Fecha, { segundos: true })
                ) +
                '</td>' +
                '<td class="text-break">' +
                SGTL.escapar(it.Usuario || '—') +
                '</td>' +
                '<td class="text-center">' +
                SGTL.estado(it.Accion) +
                '</td>' +
                '<td>' +
                SGTL.escapar(moduloAuditoria(it.Entidad)[0]) +
                '</td>' +
                '<td class="text-break">' +
                SGTL.escapar(registroAuditoria(it)) +
                '</td>' +
                '<td>' +
                SGTL.accionesFila([
                    SGTL.botonFila('ver', {
                        id: it.Auditoria_ID
                    })
                ]) +
                '</td>' +
                '</tr>';
        }).join('')
    );
}

function mostrarDatoAuditoria(id, valor) {
    document.getElementById(id).textContent =
        String(valor == null ? '' : valor).trim() || '—';
}

function verDetalleAuditoria(id) {
    const it = cacheAuditoria[id];
    if (!it) return;

    const detalle = prepararDetalleAuditoria(it);

    document.getElementById('detalleTitulo').innerHTML =
        'Ver detalle del movimiento #' +
        SGTL.escapar(it.Auditoria_ID) +
        ' ' +
        SGTL.estado(
            it.Accion,
            detalle.nuevaVersion ? 'Nueva versión' : undefined
        );

    mostrarDatoAuditoria(
        'dFecha',
        SGTL.fecha(it.Fecha, { segundos: true })
    );
    mostrarDatoAuditoria('dUsuario', it.Usuario);
    mostrarDatoAuditoria('dEntidad', moduloAuditoria(it.Entidad)[0]);
    mostrarDatoAuditoria('dClave', registroAuditoria(it));
    const ip = /^[\d.:a-f]+$/i.test(it.Origen || '');
    mostrarDatoAuditoria('dEtiquetaOrigen', ip ? 'Dirección IP' : 'Origen');
    mostrarDatoAuditoria(
        'dOrigen',
        it.Origen === 'Facturacion' ? 'Facturación' : it.Origen
    );
    mostrarDatoAuditoria('dResumen', detalle.resumen);

    const accion = String(it.Accion || '').toUpperCase();

    const titulos = {
        INSERT: 'Datos registrados',
        DELETE: 'Datos eliminados',
        UPDATE: 'Cambios realizados'
    };

    mostrarDatoAuditoria(
        'dTituloDatos',
        detalle.comparar
            ? 'Cambios realizados'
            : titulos[accion] || 'Datos del movimiento'
    );

    document.getElementById('dEncabezados').innerHTML =
        '<tr><th scope="col">Dato</th>' +
        (
            detalle.comparar
                ? '<th scope="col">Antes</th>' +
                '<th scope="col">Ahora</th>'
                : '<th scope="col">Valor</th>'
        ) +
        '</tr>';

    SGTL.tabla.llenar(
        '#dFilas',
        detalle.filas
            .map(fila => filaDetalleAuditoria(fila, detalle.comparar))
            .join('')
    );

    document.getElementById('dBloqueDatos')
        .classList.toggle('d-none', !detalle.filas.length);

    document.getElementById('dSinDatos')
        .classList.toggle(
            'd-none',
            !!detalle.filas.length ||
            !!detalle.contexto.length ||
            detalle.adicional
        );

    const contexto = document.getElementById('dContexto');
    contexto.open = false;
    contexto.classList.toggle('d-none', !detalle.contexto.length);

    SGTL.tabla.llenar(
        '#dFilasContexto',
        detalle.contexto
            .map(fila => filaDetalleAuditoria(fila, false))
            .join('')
    );

    const avisoAdicional = document.getElementById('dAdicional');
    avisoAdicional.textContent = puedeDescargarLogAuditoria
        ? 'Hay otros datos guardados. Podés consultarlos con Descargar log en el listado.'
        : 'Hay otros datos guardados que no se muestran en este detalle.';
    avisoAdicional.classList.toggle('d-none', !detalle.adicional);

    SGTL.modal('#modalDetalle', 'show');
}

function descargarLogAuditoria(texto) {
    const ahora = new Date();

    const hora = [
        ahora.getHours(),
        ahora.getMinutes(),
        ahora.getSeconds()
    ].map(numero =>
        String(numero).padStart(2, '0')
    ).join('');

    const url = URL.createObjectURL(
        new Blob(['\ufeff', texto], {
            type: 'text/plain;charset=utf-8'
        })
    );

    const enlace = document.createElement('a');
    enlace.href = url;
    enlace.download =
        'sgtl-auditoria-' +
        SGTL.fechaISO(ahora) +
        '-' +
        hora +
        '.txt';

    document.body.appendChild(enlace);
    enlace.click();
    enlace.remove();

    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function exportarLogAuditoria() {
    if (
        !puedeDescargarLogAuditoria ||
        exportandoAuditoria ||
        buscandoAuditoria ||
        !filtrosAplicadosAuditoria ||
        !totalAuditoria
    ) {
        return;
    }

    const filtros = { ...filtrosAplicadosAuditoria };

    exportandoAuditoria = true;

    const listo = SGTL.procesando(
        '#btnExportarLog',
        'Descargando…'
    );

    try {
        const items = await consultarExportacionAuditoria(filtros);

        if (!items.length) {
            SGTL.toastError(
                'Ya no hay movimientos para esos filtros. ' +
                'Volvé a buscar.'
            );
            return;
        }

        descargarLogAuditoria(
            crearLogAuditoria(items, filtros)
        );

        SGTL.toastExito(
            'Se preparó el log con ' +
            items.length +
            (
                items.length === 1
                    ? ' movimiento.'
                    : ' movimientos.'
            )
        );
    } catch (error) {
        if (error.xhr?.status === 403) puedeDescargarLogAuditoria = false;
        SGTL.toastError(
            error.mensajeUsuario ||
            'No se pudo descargar el log. Probá de nuevo.'
        );
    } finally {
        listo();
        exportandoAuditoria = false;
        actualizarExportarAuditoria();
    }
}

async function cargarOpcionesAuditoria() {
    const resultados = await Promise.allSettled([
        pedirAuditoria('/Entidades'),
        pedirAuditoria('/Usuarios')
    ]);

    const entidades = resultados[0];
    const usuarios = resultados[1];

    if (
        entidades.status === 'fulfilled' &&
        Array.isArray(entidades.value)
    ) {
        entidades.value.forEach(entidad => {
            const opcion = document.createElement('option');
            opcion.value = entidad;
            opcion.textContent = moduloAuditoria(entidad)[0];

            document.getElementById('fEntidad')
                .appendChild(opcion);
        });
    } else {
        SGTL.toastError(
            'No se pudieron cargar los módulos. ' +
            'Podés volver a abrir la pantalla.'
        );
    }

    if (
        usuarios.status === 'fulfilled' &&
        Array.isArray(usuarios.value)
    ) {
        usuarios.value.filter(Boolean).forEach(usuario => {
            const opcion = document.createElement('option');
            opcion.value = usuario;

            document.getElementById('usuariosAuditoria')
                .appendChild(opcion);
        });
    } else {
        SGTL.toastError(
            'No se pudieron cargar las sugerencias de usuarios. ' +
            'Podés escribir el usuario para buscar.'
        );
    }
}

async function cargarAparienciaAuditoria() {
    try {
        const respuesta = await fetch(
            SGTL.api + '/GestionContenido/1',
            {
                headers: SGTL.encabezados({
                    Accept: 'application/json'
                })
            }
        );

        if (!respuesta.ok) throw new Error();

        const contenido = await respuesta.json();

        window.applyStyles(
            contenido.Logo,
            contenido.ColorFondo,
            contenido.ColorBotonesMenu,
            contenido.ContenidoPiePagina
        );
    } catch (error) {
        SGTL.toastError(
            'No se pudo cargar la apariencia de SGTL. ' +
            'Volvé a abrir la pantalla.'
        );
    }
}

document.addEventListener('DOMContentLoaded', function () {
    actualizarExportarAuditoria();
    Promise.resolve(window.loadHeader()).catch(() => {
        SGTL.toastError(
            'No se pudo cargar el encabezado. ' +
            'Volvé a abrir la pantalla.'
        );
    });

    Promise.resolve(window.loadFooter()).catch(() => {
        SGTL.toastError('No se pudo cargar el pie de página.');
    });

    cargarAparienciaAuditoria();

    const filtrar = () => buscarAuditoria(1);

    SGTL.rangoFechas('#fFecha', {
        onClose: fechas => {
            if (fechas.length !== 1) filtrar();
        }
    });

    SGTL.filtros(
        ['#fUsuario', '#fFecha', '#fEntidad', '#fAccion', '#fTexto'],
        filtrar
    );

    ['fUsuario', 'fEntidad', 'fAccion'].forEach(id => {
        document.getElementById(id)
            .addEventListener('change', filtrar);
    });

    document.getElementById('btnBuscar')
        .addEventListener('click', filtrar);

    document.getElementById('btnExportarLog')
        .addEventListener('click', exportarLogAuditoria);

    document.getElementById('cuerpoAuditoria')
        .addEventListener('click', evento => {
            const boton = evento.target.closest('[data-accion="ver"]');

            if (boton) {
                verDetalleAuditoria(Number(boton.dataset.id));
            }
        });

    cargarOpcionesAuditoria();
    buscarAuditoria(1);
});