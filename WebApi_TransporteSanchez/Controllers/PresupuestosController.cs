using System;
using System.Data;
using System.Data.Entity;
using System.Data.SqlClient;
using System.Diagnostics;
using System.Globalization;
using System.Linq;
using System.Net;
using Newtonsoft.Json;
using System.Web.Http;
using Newtonsoft.Json.Linq;
using WebApi_TransporteSanchez.Security;
using System.Collections.Generic;
using System.ComponentModel.DataAnnotations;
using System.Security.Cryptography;
using System.Text;
using WebApi_TransporteSanchez.Tarifas;
using WebApi_TransporteSanchez.Viajes;
using WebApi_TransporteSanchez.Services.WhatsApp;

namespace WebApi_TransporteSanchez.Controllers
{
    [FiltroSesionSegura, RoutePrefix("api/Presupuestos")]
    public sealed class PresupuestosController : ApiController
    {
        public sealed class Filtro
        {
            public int? Numero { get; set; }
            public int? ClienteId { get; set; }
            public string Estado { get; set; }
            public DateTime? Desde { get; set; }
            public DateTime? Hasta { get; set; }
            public string Recorrido { get; set; }
            public int Page { get; set; } = 1;
            public int PageSize { get; set; } = 15;
            public string Orden { get; set; }
            public string Direccion { get; set; }
        }

        public sealed class Fila
        {
            public int Id { get; set; }
            public string Datos { get; set; }
            public string Estado { get; set; }
            public int? ViajeID { get; set; }
            public string ViajeEstado { get; set; }
            public DateTime Fecha { get; set; }
        }

        public sealed class ClienteCatalogo
        {
            public int Cliente_ID { get; set; }
            public string Razon_Social { get; set; }
            public string Email { get; set; }
            public bool EstadoCliente { get; set; }
        }

        public sealed class PresupuestoEntrada : IValidatableObject
        {
            [Range(1, int.MaxValue, ErrorMessage = "Seleccioná un cliente.")]
            public int ClienteId { get; set; }

            [Range(1, int.MaxValue, ErrorMessage = "Seleccioná un origen.")]
            public int OrigenId { get; set; }

            [Range(1, int.MaxValue, ErrorMessage = "Seleccioná un destino.")]
            public int DestinoId { get; set; }

            [Range(1, int.MaxValue, ErrorMessage = "Seleccioná un camión.")]
            public int CamionId { get; set; }

            [Range(1, int.MaxValue, ErrorMessage = "Seleccioná un chofer válido.")]
            public int? ChoferId { get; set; }

            [Required(ErrorMessage = "Completá la fecha y hora de inicio.")]
            public DateTime? FechaInicio { get; set; }

            [Required(ErrorMessage = "Completá la fecha y hora de fin.")]
            public DateTime? FechaFin { get; set; }

            [Required(ErrorMessage = "Calculá la distancia con el mapa.")]
            public decimal? Distancia { get; set; }

            [Required(ErrorMessage = "Seleccioná un tipo de tarifa.")]
            [RegularExpression(
                "^(fija|km)$",
                ErrorMessage = "Seleccioná un tipo de tarifa válido."
            )]
            public string TipoTarifa { get; set; }

            [EmailAddress(ErrorMessage = "Ingresá un e-mail válido.")]
            [StringLength(
                254,
                ErrorMessage = "El e-mail no puede superar los 254 caracteres."
            )]
            public string Email { get; set; }

            public string Validez { get; set; }
            public string Pago { get; set; }
            public string Condiciones { get; set; }
            public string Version { get; set; }

            public IEnumerable<ValidationResult> Validate(ValidationContext contexto)
            {
                if (FechaInicio.HasValue
                    && FechaFin.HasValue
                    && FechaFin.Value < FechaInicio.Value)
                {
                    yield return new ValidationResult(
                        "El fin debe ser igual o posterior al inicio.",
                        new[] { nameof(FechaFin) }
                    );
                }

                if (Distancia.HasValue && Distancia.Value <= 0)
                {
                    yield return new ValidationResult(
                        "La distancia debe ser mayor que cero.",
                        new[] { nameof(Distancia) }
                    );
                }
            }
        }

        public sealed class FilaDetalle
        {
            public int Id { get; set; }
            public string Datos { get; set; }
            public string Estado { get; set; }
            public int? ViajeID { get; set; }
            public string ViajeEstado { get; set; }
            public DateTime FechaAlta { get; set; }
            public DateTime FechaModificacion { get; set; }
        }

        [HttpGet, Route("{id:int}")]
        public IHttpActionResult ObtenerDetalle(int id)
        {
            return Ejecutar(db =>
            {
                if (id <= 0)
                {
                    return BadRequest("Indicá un presupuesto válido.");
                }

                var fila = db.Database.SqlQuery<FilaDetalle>(
                    @"SELECT p.Presupuesto_ID AS Id,
                    p.Datos,
                    p.Estado,
                    p.ViajeID,
                    v.Estado AS ViajeEstado,
                    p.FechaAlta,
                    p.FechaModificacion
                    FROM dbo.PRESUPUESTOS p
                    LEFT JOIN dbo.VIAJES v ON v.Viaje_ID = p.ViajeID
                    WHERE p.Presupuesto_ID = @id",
                    new SqlParameter("@id", SqlDbType.Int)
                    {
                        Value = id
                    }
                ).SingleOrDefault();

                if (fila == null)
                {
                    return NotFound();
                }

                var datos = JObject.Parse(fila.Datos);
                datos["id"] = fila.Id;
                datos["estado"] = fila.Estado;
                datos["viajeId"] = fila.ViajeID;
                datos["viajeEstado"] = fila.ViajeEstado;

                if (string.IsNullOrWhiteSpace((string)datos["fecha"]))
                {
                    datos["fecha"] = fila.FechaAlta.ToString(
                        "yyyy-MM-dd",
                        CultureInfo.InvariantCulture
                    );
                }

                return Ok(new
                {
                    Presupuesto = datos,
                    Version = VersionDatos(fila.Datos),
                    FechaAlta = fila.FechaAlta,
                    FechaModificacion = fila.FechaModificacion
                });
            });
        }

        public sealed class FilaEdicion
        {
            public int Id { get; set; }
            public string Datos { get; set; }
            public string Estado { get; set; }
            public int? ViajeID { get; set; }
            public DateTime FechaAlta { get; set; }
        }

        [HttpGet, Route("{id:int}/Edicion")]
        public IHttpActionResult ObtenerParaEditar(int id)
        {
            return Ejecutar(db =>
            {
                if (id <= 0)
                {
                    return BadRequest("Indicá un presupuesto válido.");
                }

                var fila = db.Database.SqlQuery<FilaEdicion>(
                    @"SELECT
                    Presupuesto_ID AS Id,
                    Datos,
                    Estado,
                    ViajeID,
                    FechaAlta
                    FROM dbo.PRESUPUESTOS
                    WHERE Presupuesto_ID = @id",
                    new SqlParameter("@id", SqlDbType.Int)
                    {
                        Value = id
                    }
                ).SingleOrDefault();

                if (fila == null)
                {
                    return NotFound();
                }

                if (fila.Estado != "Pendiente" || fila.ViajeID.HasValue)
                {
                    return Content(
                        HttpStatusCode.Conflict,
                        new
                        {
                            Message = "Solo se pueden editar presupuestos pendientes sin viaje generado."
                        }
                    );
                }

                var datos = JObject.Parse(fila.Datos);

                datos["id"] = fila.Id;
                datos["estado"] = fila.Estado;
                datos["viajeId"] = fila.ViajeID;

                if (string.IsNullOrWhiteSpace((string)datos["fecha"]))
                {
                    datos["fecha"] = fila.FechaAlta.ToString(
                        "yyyy-MM-dd",
                        CultureInfo.InvariantCulture
                    );
                }

                return Ok(new
                {
                    Presupuesto = datos,
                    Version = VersionDatos(fila.Datos)
                });
            });
        }

        private static string VersionDatos(string datos)
        {
            using (var sha = SHA256.Create())
            {
                return Convert.ToBase64String(
                    sha.ComputeHash(Encoding.UTF8.GetBytes(datos))
                );
            }
        }

        private const string Consulta = @"
           FROM dbo.PRESUPUESTOS p
           LEFT JOIN dbo.VIAJES v ON v.Viaje_ID = p.ViajeID
           CROSS APPLY (SELECT CASE WHEN ISJSON(p.Datos) = 1
             AND LEFT(LTRIM(p.Datos), 1) = '{'
           THEN p.Datos
           ELSE N'{}'
           END AS Json) j
           CROSS APPLY (SELECT COALESCE(
           TRY_CONVERT(date, JSON_VALUE(j.Json, '$.fecha'), 23),
            CONVERT(date, p.FechaAlta)) AS Fecha,
           TRY_CONVERT(int, JSON_VALUE(j.Json, '$.clienteId')) AS ClienteId,
           JSON_VALUE(j.Json, '$.origen') AS Origen,
           JSON_VALUE(j.Json, '$.destino') AS Destino) d
           WHERE (@numero IS NULL OR p.Presupuesto_ID = @numero)
           AND (@cliente IS NULL OR d.ClienteId = @cliente)
           AND (@estado IS NULL OR p.Estado = @estado)
           AND (@desde IS NULL OR d.Fecha >= @desde)
           AND (@hasta IS NULL OR d.Fecha <= @hasta)
           AND (@recorrido IS NULL OR CHARINDEX(@recorrido,
           CONCAT(d.Origen, N' ', d.Destino)
           COLLATE Latin1_General_CI_AI) > 0)";

        private static string OrdenSql(Filtro f)
        {
            string direccion = f.Direccion == "asc" ? "ASC" : "DESC";
            string columna;

            switch (f.Orden)
            {
                case "numero":
                    columna = "p.Presupuesto_ID";
                    break;

                case "fecha":
                    columna = "d.Fecha";
                    break;

                case "cliente":
                    columna = "JSON_VALUE(j.Json, '$.cliente') COLLATE Latin1_General_CI_AI";
                    break;

                case "recorrido":
                    return "d.Origen COLLATE Latin1_General_CI_AI " + direccion +
                        ", d.Destino COLLATE Latin1_General_CI_AI " + direccion +
                        ", p.Presupuesto_ID ASC";

                case "distancia":
                    columna = "TRY_CONVERT(decimal(28,6), JSON_VALUE(j.Json, '$.distancia'))";
                    break;

                case "importe":
                    columna = "TRY_CONVERT(decimal(28,2), JSON_VALUE(j.Json, '$.importe'))";
                    break;

                default:
                    return null;
            }

            return columna + " " + direccion +
                (f.Orden == "numero" ? "" : ", p.Presupuesto_ID ASC");
        }

        [HttpGet, Route("Buscar")]
        public IHttpActionResult Buscar([FromUri] Filtro filtro)
        {
            return Ejecutar(db =>
            {
                var f = filtro ?? new Filtro();

                f.Estado = Texto(f.Estado);
                f.Recorrido = Texto(f.Recorrido);
                f.Orden = (Texto(f.Orden) ?? "numero").ToLowerInvariant();
                f.Direccion = (Texto(f.Direccion) ?? "desc").ToLowerInvariant();

                if (f.Direccion != "asc" && f.Direccion != "desc")
                {
                    return BadRequest("Seleccioná un sentido de orden válido.");
                }

                string ordenSql = OrdenSql(f);

                if (ordenSql == null)
                {
                    return BadRequest("Seleccioná una columna de orden válida.");
                }

                if ((f.Numero.HasValue && f.Numero.Value <= 0)
                    || (f.ClienteId.HasValue && f.ClienteId.Value <= 0)
                    || f.Page < 1
                    || !new[] { 0, 5, 10, 15 }.Contains(f.PageSize))
                {
                    return BadRequest(
                        "Revisá el número, el cliente y la paginación."
                    );
                }

                if (f.Estado != null
                    && !new[]
                    {
                        "Pendiente",
                        "Aceptado",
                        "Rechazado"
                    }.Contains(f.Estado))
                {
                    return BadRequest("Seleccioná un estado válido.");
                }

                if (f.Desde.HasValue
                    && f.Hasta.HasValue
                    && f.Desde.Value.Date > f.Hasta.Value.Date)
                {
                    return BadRequest(
                        "El inicio del período no puede ser posterior al fin."
                    );
                }

                if (f.Recorrido != null && f.Recorrido.Length > 200)
                {
                    return BadRequest(
                        "El recorrido no puede superar los 200 caracteres."
                    );
                }

                int total = db.Database.SqlQuery<int>(
                    "SELECT COUNT(*) " + Consulta,
                    Parametros(f)
                ).Single();

                int paginas = f.PageSize == 0
                    ? 1
                    : Math.Max(1, (total - 1) / f.PageSize + 1);

                int pagina = Math.Min(f.Page, paginas);

                int cantidad = f.PageSize == 0
                    ? Math.Max(total, 1)
                    : f.PageSize;

                var parametros = Parametros(f).ToList();

                parametros.Add(
                    new SqlParameter("@salto", (pagina - 1) * cantidad)
                );

                parametros.Add(
                    new SqlParameter("@cantidad", cantidad)
                );

                var filas = db.Database.SqlQuery<Fila>(
                    @"SELECT
                    p.Presupuesto_ID AS Id,
                    j.Json AS Datos,
                    p.Estado,
                    p.ViajeID,
                    v.Estado AS ViajeEstado,
                    d.Fecha " + Consulta + @"
                    ORDER BY " + ordenSql + @"
                    OFFSET @salto ROWS
                    FETCH NEXT @cantidad ROWS ONLY",
                    parametros.ToArray()
                ).ToList();

                var presupuestos = filas.Select(fila =>
                {
                    var datos = JObject.Parse(fila.Datos);

                    datos["id"] = fila.Id;
                    datos["estado"] = fila.Estado;
                    datos["viajeId"] = fila.ViajeID;
                    datos["viajeEstado"] = fila.ViajeEstado;
                    datos["fecha"] = fila.Fecha.ToString(
                        "yyyy-MM-dd",
                        CultureInfo.InvariantCulture
                    );

                    return datos;
                }).ToList();

                return Ok(new
                {
                    Total = total,
                    Pagina = pagina,
                    Presupuestos = presupuestos
                });
            });
        }

        [HttpGet, Route("Catalogos")]
        public IHttpActionResult Catalogos()
        {
            return Ejecutar(db => Ok(new
            {
                clientes = db.Database.SqlQuery<ClienteCatalogo>(
                    @"SELECT
                    Cliente_ID,
                    Razon_Social,
                    Email,
                    ISNULL(EstadoCliente, CONVERT(bit, 0)) AS EstadoCliente
                    FROM dbo.CLIENTES
                    ORDER BY Razon_Social, Cliente_ID"
                ).ToList(),

                origenes = db.Set<ORIGEN>()
                    .AsNoTracking()
                    .OrderBy(o => o.Descripcion)
                    .ThenBy(o => o.Origen_ID)
                    .Select(o => new
                    {
                        o.Origen_ID,
                        o.ClienteID,
                        o.Descripcion,
                        o.Calle,
                        o.AlturaCalle,
                        NombreLocalidad = o.LOCALIDADES.Nombre_Localidad,
                        NombreProvincia = o.PROVINCIAS.Nombre_Provincia
                    })
                    .ToList(),

                destinos = db.Set<DESTINO>()
                    .AsNoTracking()
                    .OrderBy(d => d.Descripcion)
                    .ThenBy(d => d.Destino_ID)
                    .Select(d => new
                    {
                        d.Destino_ID,
                        d.ClienteID,
                        d.Descripcion,
                        d.Calle,
                        d.AlturaCalle,
                        NombreLocalidad = d.LOCALIDADES.Nombre_Localidad,
                        NombreProvincia = d.PROVINCIAS.Nombre_Provincia
                    })
                    .ToList(),

                camiones = db.Set<CAMIONES>()
                    .AsNoTracking()
                    .Where(c => c.EstadoCamion == "Activo")
                    .OrderBy(c => c.Dominio)
                    .ThenBy(c => c.Camion_ID)
                    .Select(c => new
                    {
                        c.Camion_ID,
                        c.Dominio,
                        c.EstadoCamion
                    })
                    .ToList(),

                choferes = db.Set<CHOFERES>()
                    .AsNoTracking()
                    .Where(c => c.EstadoChofer == "Activo")
                    .OrderBy(c => c.Apellido)
                    .ThenBy(c => c.Nombre)
                    .ThenBy(c => c.Chofer_ID)
                    .Select(c => new
                    {
                        c.Chofer_ID,
                        c.Nombre,
                        c.Apellido,
                        c.EstadoChofer
                    })
                    .ToList()
            }));
        }

        private IHttpActionResult Ejecutar(Func<SGTLAuditContext, IHttpActionResult> accion)
        {
            var usuario = SesionSegura.Usuario(Request);

            if (usuario == null)
            {
                return Content(HttpStatusCode.Unauthorized, new
                {
                    Message = "Tu sesión venció. Volvé a iniciar sesión."
                });
            }

            if (!ModelState.IsValid)
            {
                return BadRequest("Revisá los datos enviados.");
            }

            try
            {
                using (var db = new SGTLAuditContext(
                    ConnectionStringHelper.GetConnectionString("SGTLEntities")))
                {
                    var menus = PermisosAdministracion.Menus(db, usuario);

                    if (!PermisosAdministracion.Tiene(
                        usuario,
                        menus,
                        "Presupuestos",
                        "Gestión de presupuestos",
                        "Gestionar presupuestos"))
                    {
                        return Content(HttpStatusCode.Forbidden, new
                        {
                            Message = "No tenés permiso para acceder a presupuestos."
                        });
                    }

                    db.UsuarioAuditoria = usuario.Nombre_Usuario;

                    return accion(db);
                }
            }
            catch (SqlException ex)
            {
                Trace.TraceError("Presupuestos: {0}", ex);

                if (ex.Number == 1205)
                {
                    return Content(HttpStatusCode.Conflict, new
                    {
                        Message = "Hubo otro cambio al mismo tiempo. Volvé a abrir el presupuesto y probá de nuevo."
                    });
                }

                return Content(HttpStatusCode.InternalServerError, new
                {
                    Message = "No se pudo completar la operación de presupuestos. Probá de nuevo."
                });
            }
            catch (Exception ex)
            {
                Trace.TraceError("Presupuestos: {0}", ex);

                return Content(HttpStatusCode.InternalServerError, new
                {
                    Message = "No se pudo completar la operación de presupuestos. Probá de nuevo."
                });
            }
        }

        private static string Texto(string valor)
        {
            return string.IsNullOrWhiteSpace(valor)
                ? null
                : valor.Trim();
        }

        private static SqlParameter[] Parametros(Filtro f)
        {
            return new[]
            {
                new SqlParameter("@numero", SqlDbType.Int)
                {
                    Value = (object)f.Numero ?? DBNull.Value
                },
                new SqlParameter("@cliente", SqlDbType.Int)
                {
                    Value = (object)f.ClienteId ?? DBNull.Value
                },
                new SqlParameter("@estado", SqlDbType.VarChar, 15)
                {
                    Value = (object)f.Estado ?? DBNull.Value
                },
                new SqlParameter("@desde", SqlDbType.Date)
                {
                    Value = (object)(
                        f.Desde.HasValue
                            ? f.Desde.Value.Date
                            : (DateTime?)null
                    ) ?? DBNull.Value
                },
                new SqlParameter("@hasta", SqlDbType.Date)
                {
                    Value = (object)(
                        f.Hasta.HasValue
                            ? f.Hasta.Value.Date
                            : (DateTime?)null
                    ) ?? DBNull.Value
                },
                new SqlParameter("@recorrido", SqlDbType.NVarChar, 200)
                {
                    Value = (object)f.Recorrido ?? DBNull.Value
                }
            };
        }

        private static string PrepararDatos(SGTLAuditContext db,PresupuestoEntrada e,out JObject datos)
        {
            datos = null;

            var cliente = db.Database.SqlQuery<ClienteCatalogo>(
                @"SELECT
                Cliente_ID,
                Razon_Social,
                Email,
                ISNULL(EstadoCliente, CONVERT(bit, 0)) AS EstadoCliente
                FROM dbo.CLIENTES
                WHERE Cliente_ID = @id",
                new SqlParameter("@id", e.ClienteId)
            ).SingleOrDefault();

            if (cliente == null || !cliente.EstadoCliente)
            {
                return "Seleccioná un cliente activo.";
            }

            string origen = db.Set<ORIGEN>()
                .AsNoTracking()
                .Where(o =>
                    o.Origen_ID == e.OrigenId
                    && o.ClienteID == e.ClienteId)
                .Select(o => o.Descripcion)
                .SingleOrDefault();

            if (origen == null)
            {
                return "Seleccioná un origen que pertenezca al cliente.";
            }

            string destino = db.Set<DESTINO>()
                .AsNoTracking()
                .Where(d =>
                    d.Destino_ID == e.DestinoId
                    && d.ClienteID == e.ClienteId)
                .Select(d => d.Descripcion)
                .SingleOrDefault();

            if (destino == null)
            {
                return "Seleccioná un destino que pertenezca al cliente.";
            }

            string camion = db.Set<CAMIONES>()
                .AsNoTracking()
                .Where(c =>
                    c.Camion_ID == e.CamionId
                    && c.EstadoCamion == "Activo")
                .Select(c => c.Dominio)
                .SingleOrDefault();

            if (camion == null)
            {
                return "Seleccioná un camión activo.";
            }

            string chofer = null;

            if (e.ChoferId.HasValue)
            {
                int choferId = e.ChoferId.Value;

                chofer = db.Set<CHOFERES>()
                    .AsNoTracking()
                    .Where(c =>
                        c.Chofer_ID == choferId
                        && c.EstadoChofer == "Activo")
                    .Select(c => c.Apellido + ", " + c.Nombre)
                    .SingleOrDefault();

                if (chofer == null)
                {
                    return "Seleccioná un chofer activo o dejalo sin asignar.";
                }
            }

            long minutos = (long)(
                e.FechaFin.Value - e.FechaInicio.Value
            ).TotalMinutes;

            long horas = minutos / 60;
            long resto = minutos % 60;

            datos = new JObject
            {
                ["clienteId"] = e.ClienteId,
                ["cliente"] = cliente.Razon_Social,
                ["origenId"] = e.OrigenId,
                ["origen"] = origen,
                ["destinoId"] = e.DestinoId,
                ["destino"] = destino,
                ["camionId"] = e.CamionId,
                ["camion"] = camion,
                ["choferId"] = e.ChoferId,
                ["chofer"] = chofer,
                ["fechaInicio"] = e.FechaInicio.Value.ToString("yyyy-MM-ddTHH:mm",CultureInfo.InvariantCulture),
                ["fechaFin"] = e.FechaFin.Value.ToString("yyyy-MM-ddTHH:mm",CultureInfo.InvariantCulture),
                ["distancia"] = e.Distancia.Value,
                ["tipoTarifa"] = e.TipoTarifa,
                ["email"] = Texto(e.Email),
                ["validez"] = Texto(e.Validez),
                ["pago"] = Texto(e.Pago),
                ["condiciones"] = Texto(e.Condiciones),
                ["tiempo"] = horas > 0
                    ? horas + " h" +
                        (resto > 0 ? " " + resto + " min" : "")
                    : resto + " min"
            };

            return null;
        }

        public sealed class GenerarViajeEntrada
        {
            public int ChoferId { get; set; }
            public string Version { get; set; }
            public int? ViajeActualId { get; set; }
        }

        [HttpPost, Route("{id:int}/Viaje")]
        public IHttpActionResult GenerarViaje(
            int id,
            [FromBody] GenerarViajeEntrada entrada)
        {
            return Ejecutar(db =>
            {
                if (id <= 0)
                {
                    return BadRequest("Indicá un presupuesto válido.");
                }

                if (entrada == null || entrada.ChoferId <= 0)
                {
                    return BadRequest(
                        "Seleccioná un chofer para generar el viaje."
                    );
                }

                if (string.IsNullOrWhiteSpace(entrada.Version)
                    || (entrada.ViajeActualId.HasValue
                        && entrada.ViajeActualId.Value <= 0))
                {
                    return BadRequest(
                        "Volvé a abrir el presupuesto antes de generar el viaje."
                    );
                }

                VIAJES viaje;
                object orden;
                string mensajeOrden;

                using (var tx = db.Database.BeginTransaction(
                    IsolationLevel.Serializable))
                {
                    var fila = db.Database.SqlQuery<FilaDetalle>(
                        @"SELECT
                p.Presupuesto_ID AS Id,
                p.Datos,
                p.Estado,
                p.ViajeID,
                v.Estado AS ViajeEstado,
                p.FechaAlta,
                p.FechaModificacion
                FROM dbo.PRESUPUESTOS p WITH (UPDLOCK, HOLDLOCK)
                LEFT JOIN dbo.VIAJES v WITH (UPDLOCK, HOLDLOCK)
                    ON v.Viaje_ID = p.ViajeID
                WHERE p.Presupuesto_ID = @id",
                        new SqlParameter("@id", id)
                    ).SingleOrDefault();

                    if (fila == null)
                    {
                        return NotFound();
                    }

                    if (fila.Estado != "Aceptado")
                    {
                        return Content(HttpStatusCode.Conflict, new
                        {
                            Message = "El presupuesto debe estar aceptado para generar un viaje."
                        });
                    }

                    if (fila.ViajeID.HasValue
                        && fila.ViajeEstado != "Cancelado")
                    {
                        return Content(HttpStatusCode.Conflict, new
                        {
                            Message = "Este presupuesto ya tiene un viaje vigente."
                        });
                    }

                    if (fila.ViajeID != entrada.ViajeActualId
                        || !string.Equals(
                            entrada.Version,
                            VersionDatos(fila.Datos),
                            StringComparison.Ordinal))
                    {
                        return Content(HttpStatusCode.Conflict, new
                        {
                            Message = "El presupuesto cambió. Actualizá el listado y volvé a abrir Generar viaje."
                        });
                    }

                    bool precioParaRevisar = db.Database.SqlQuery<int>(
                        @"SELECT COUNT(*)
                FROM dbo.TARIFARIO_REVISAR r
                INNER JOIN dbo.TARIFARIO_CAMBIOS c
                    ON c.Cambio_ID = r.Cambio_ID
                WHERE c.Tipo = N'Orden del día'
                  AND r.Tipo = N'Presupuesto'
                  AND r.Presupuesto_ID = @id
                  AND r.Resuelto_Fecha IS NULL
                  AND r.Vuelta_Nueva IS NOT NULL",
                        new SqlParameter("@id", id)
                    ).Single() > 0;

                    if (precioParaRevisar)
                    {
                        return Content(HttpStatusCode.Conflict, new
                        {
                            Message = "El precio del presupuesto está para revisar. Volvé a pendiente y revisalo antes de generar el viaje."
                        });
                    }

                    JObject datos;
                    PresupuestoEntrada pedido;

                    try
                    {
                        datos = JObject.Parse(fila.Datos);
                        pedido = datos.ToObject<PresupuestoEntrada>();
                    }
                    catch (JsonException)
                    {
                        return Content(HttpStatusCode.Conflict, new
                        {
                            Message = "Volvé a pendiente y revisá los datos del presupuesto antes de generar el viaje."
                        });
                    }

                    if (pedido == null)
                    {
                        return Content(HttpStatusCode.Conflict, new
                        {
                            Message = "El presupuesto no tiene los datos necesarios para generar el viaje."
                        });
                    }

                    pedido.ChoferId = entrada.ChoferId;

                    var errores = new List<ValidationResult>();

                    if (!Validator.TryValidateObject(
                            pedido,
                            new ValidationContext(pedido),
                            errores,
                            true)
                        || pedido.FechaInicio.Value.Year < 1753
                        || pedido.FechaFin.Value.Year < 1753)
                    {
                        return Content(HttpStatusCode.Conflict, new
                        {
                            Message = "Volvé a pendiente y completá los datos del presupuesto antes de generar el viaje."
                        });
                    }

                    decimal importe;
                    int tarifarioId;

                    if (!decimal.TryParse(
                            (string)datos["importe"],
                            NumberStyles.Number,
                            CultureInfo.InvariantCulture,
                            out importe)
                        || importe < 0
                        || !int.TryParse(
                            (string)datos["tarifarioId"],
                            out tarifarioId)
                        || tarifarioId <= 0
                        || string.IsNullOrWhiteSpace(
                            (string)datos["tarifaDetalle"]))
                    {
                        return Content(HttpStatusCode.Conflict, new
                        {
                            Message = "Revisá la tarifa del presupuesto antes de generar el viaje."
                        });
                    }

                    int? vuelta = null;
                    string textoVuelta = (string)datos["vuelta"];

                    if (!string.IsNullOrWhiteSpace(textoVuelta))
                    {
                        int numeroVuelta;

                        if (!int.TryParse(textoVuelta, out numeroVuelta)
                            || (numeroVuelta != 1 && numeroVuelta != 2)
                            || pedido.TipoTarifa != "fija")
                        {
                            return Content(HttpStatusCode.Conflict, new
                            {
                                Message = "Revisá la vuelta y la tarifa del presupuesto antes de generar el viaje."
                            });
                        }

                        vuelta = numeroVuelta;
                    }

                    bool existeTarifario = db.Database.SqlQuery<int>(
                        @"SELECT COUNT(*)
                FROM dbo.TARIFARIOS
                WHERE Tarifario_ID = @id",
                        new SqlParameter("@id", tarifarioId)
                    ).Single() > 0;

                    if (!existeTarifario)
                    {
                        return Content(HttpStatusCode.Conflict, new
                        {
                            Message = "La tarifa del presupuesto ya no está disponible. Volvé a pendiente y revisala."
                        });
                    }

                    JObject comprobacion;

                    string error = PrepararDatos(
                        db,
                        pedido,
                        out comprobacion
                    );

                    if (error != null)
                    {
                        return BadRequest(error);
                    }

                    var ocupados = Ocupacion.Errores(
                        db,
                        pedido.CamionId,
                        entrada.ChoferId,
                        pedido.FechaInicio.Value,
                        pedido.FechaFin.Value,
                        0,
                        id
                    );

                    if (ocupados.Any())
                    {
                        return Content(HttpStatusCode.Conflict, new
                        {
                            Message = "No se puede generar el viaje. "
                                + string.Join(
                                    " ",
                                    ocupados.Select(e => e.ErrorMessage)
                                )
                        });
                    }

                    var antes = OrdenDelDia.SujetoDePresupuesto(db, id);

                    var ahora = TimeZoneInfo.ConvertTimeBySystemTimeZoneId(
                        DateTime.UtcNow,
                        "Argentina Standard Time"
                    );

                    viaje = new VIAJES
                    {
                        ClienteID = pedido.ClienteId,
                        OrigenID = pedido.OrigenId,
                        DestinoID = pedido.DestinoId,
                        CamionID = pedido.CamionId,
                        ChoferID = entrada.ChoferId,
                        Fecha_Inicio = pedido.FechaInicio.Value,
                        Fecha_Fin = pedido.FechaFin.Value,
                        Distancia_KM = pedido.Distancia.Value.ToString(
                            CultureInfo.InvariantCulture
                        ),
                        Num_Remito = "",
                        Num_de_Carga = "",
                        Fecha_Alta = ahora,
                        Fecha_Modi = ahora,
                        Usu_Alta = db.UsuarioAuditoria,
                        Usu_Modi = db.UsuarioAuditoria
                    };

                    db.Set<VIAJES>().Add(viaje);
                    db.SaveChanges();

                    db.Database.ExecuteSqlCommand(
                        @"UPDATE dbo.VIAJES
                SET Estado = 'Registrado',
                    TarifarioID = @tarifario,
                    Tarifa_Modo = @modo,
                    Vuelta = @vuelta,
                    Estadia_Modulos = 0,
                    Falso_Flete = 0,
                    Adicionales = NULL,
                    Vuelta_Vacia_Porcentaje = NULL,
                    Importe_Base = @importe,
                    Importe = @importe,
                    Tarifa_Detalle = @detalle,
                    Importe_Detalle = @detalleImporte
                WHERE Viaje_ID = @id",
                        new SqlParameter("@tarifario", tarifarioId),
                        new SqlParameter(
                            "@modo",
                            pedido.TipoTarifa == "km" ? "Km" : "Fija"
                        ),
                        new SqlParameter("@vuelta", SqlDbType.Int)
                        {
                            Value = (object)vuelta ?? DBNull.Value
                        },
                        new SqlParameter("@importe", importe),
                        new SqlParameter("@detalle", "Presupuesto #" + id),
                        new SqlParameter(
                            "@detalleImporte",
                            "Presupuesto #" + id
                                + " · " + TarifarioCalculo.Pesos(importe)
                        ),
                        new SqlParameter("@id", viaje.Viaje_ID)
                    );

                    int vinculados = db.Database.ExecuteSqlCommand(
                        @"UPDATE dbo.PRESUPUESTOS
                SET ViajeID = @viaje,
                    FechaModificacion = GETDATE()
                WHERE Presupuesto_ID = @id
                  AND Estado = 'Aceptado'
                  AND (
                    ViajeID = @anterior
                    OR (ViajeID IS NULL AND @anterior IS NULL)
                  )",
                        new SqlParameter("@viaje", viaje.Viaje_ID),
                        new SqlParameter("@id", id),
                        new SqlParameter("@anterior", SqlDbType.Int)
                        {
                            Value = (object)fila.ViajeID ?? DBNull.Value
                        }
                    );

                    if (vinculados != 1)
                    {
                        return Content(HttpStatusCode.Conflict, new
                        {
                            Message = "El presupuesto cambió. Volvé a abrir Generar viaje."
                        });
                    }

                    var despues = OrdenDelDia.SujetoDeViaje(
                        db,
                        viaje.Viaje_ID
                    );

                    if (despues == null)
                    {
                        throw new InvalidOperationException(
                            "No se pudo recuperar el viaje generado."
                        );
                    }

                    var plan = OrdenDelDia.Planificar(
                        db,
                        despues,
                        antes,
                        "se generó el viaje del presupuesto #" + id
                    );

                    OrdenDelDia.Aplicar(
                        db,
                        plan,
                        db.UsuarioAuditoria,
                        ConnectionStringHelper.GetConnectionString(
                            "SGTLEntities"
                        )
                    );

                    orden = TarifarioController.OrdenParaPantalla(
                        plan,
                        false
                    );

                    mensajeOrden = OrdenDelDia.QuePasa(plan);

                    db.Database.ExecuteSqlCommand(
                        @"INSERT INTO dbo.AUDITORIA
                (Fecha, Usuario, Accion, Entidad, Clave,
                 Valores_Anteriores, Valores_Nuevos, Origen)
                VALUES
                (GETDATE(), @usuario, N'UPDATE', N'PRESUPUESTOS',
                 @clave, @antes, @despues, N'Presupuestos')",
                        new SqlParameter("@usuario", db.UsuarioAuditoria),
                        new SqlParameter(
                            "@clave",
                            "Presupuesto_ID="
                                + id.ToString(CultureInfo.InvariantCulture)
                        ),
                        new SqlParameter("@antes", SqlDbType.NVarChar, -1)
                        {
                            Value = JsonConvert.SerializeObject(new
                            {
                                Estado = fila.Estado,
                                ViajeID = fila.ViajeID
                            })
                        },
                        new SqlParameter("@despues", SqlDbType.NVarChar, -1)
                        {
                            Value = JsonConvert.SerializeObject(new
                            {
                                Estado = fila.Estado,
                                ViajeID = viaje.Viaje_ID
                            })
                        }
                    );

                    tx.Commit();
                }

                WhatsAppNotifyResult whatsApp;

                try
                {
                    whatsApp = new ViajeWhatsAppDispatcher()
                        .TryNotifyViajeAsignado(db, viaje);
                }
                catch (Exception ex)
                {
                    Trace.TraceError(
                        "Presupuestos, WhatsApp del viaje {0}: {1}",
                        viaje.Viaje_ID,
                        ex
                    );

                    whatsApp = WhatsAppNotifyResult.Fallo(
                        "exception",
                        "El viaje se generó, pero no se pudo enviar el WhatsApp.",
                        null
                    );
                }

                return Ok(new
                {
                    ViajeID = viaje.Viaje_ID,
                    Orden = orden,
                    WhatsApp = whatsApp,
                    Message = "Viaje #" + viaje.Viaje_ID + " generado."
                        + (string.IsNullOrWhiteSpace(mensajeOrden)
                            ? ""
                            : " " + mensajeOrden)
                });
            });
        }

        public sealed class CalculoPresupuestos : ICalculoPresupuestos
        {
            public ResultadoTarifa Calcular(
                SGTLAuditContext db,
                PresupuestoEntrada entrada,
                int presupuestoId)
            {
                var pedido = new TarifarioCalculo.Pedido
                {
                    ClienteID = entrada.ClienteId,
                    UsaTarifario = true,
                    PorKm = entrada.TipoTarifa == "km",
                    FechaInicio = entrada.FechaInicio.Value,
                    CamionID = entrada.CamionId,
                    Km = entrada.Distancia
                };

                var resultado = TarifarioCalculo.Calcular(db, pedido);

                if (!resultado.Ok)
                {
                    return new ResultadoTarifa
                    {
                        Mensaje = resultado.Mensaje
                    };
                }

                if (resultado.AplicaVuelta)
                {
                    var sujeto = new OrdenDelDia.Sujeto
                    {
                        Clase = OrdenDelDia.Presupuesto,
                        Id = presupuestoId,
                        ClienteID = entrada.ClienteId,
                        OrigenID = entrada.OrigenId,
                        DestinoID = entrada.DestinoId,
                        Inicio = entrada.FechaInicio.Value,
                        Estado = "Pendiente",
                        Aplica = true,
                        Importe = resultado.Importe
                    };

                    var plan = OrdenDelDia.Planificar(
                        db,
                        sujeto,
                        null,
                        ""
                    );

                    if (plan.Vuelta == 2)
                    {
                        pedido.Vuelta = 2;
                        resultado = TarifarioCalculo.Calcular(db, pedido);

                        if (!resultado.Ok)
                        {
                            return new ResultadoTarifa
                            {
                                Mensaje = resultado.Mensaje
                            };
                        }
                    }
                }

                return new ResultadoTarifa
                {
                    TarifarioId = resultado.TarifarioID ?? 0,
                    Importe = resultado.Importe,
                    Detalle = resultado.TarifaDetalle,
                    Vuelta = resultado.Vuelta
                };
            }
        }

        private ICalculoPresupuestos ObtenerCalculador()
        {
            try
            {
                return Configuration.DependencyResolver.GetService(
                    typeof(ICalculoPresupuestos)
                ) as ICalculoPresupuestos;
            }
            catch (Exception ex)
            {
                Trace.TraceError(
                    "Presupuestos, cálculo de tarifas: {0}",
                    ex
                );

                return null;
            }
        }

        private IHttpActionResult Guardar(int id,PresupuestoEntrada entrada)
        {
            return Ejecutar(db =>
            {
                if (entrada == null)
                {
                    return BadRequest("Completá los datos del presupuesto.");
                }

                if (id > 0 && string.IsNullOrWhiteSpace(entrada.Version))
                {
                    return BadRequest(
                        "Volvé a abrir el presupuesto antes de guardar."
                    );
                }

                if (!entrada.FechaInicio.HasValue
                    || !entrada.FechaFin.HasValue
                    || !entrada.Distancia.HasValue)
                {
                    return BadRequest(
                        "Completá las fechas y calculá la distancia."
                    );
                }

                if (entrada.FechaInicio.Value.Year < 1753
                    || entrada.FechaFin.Value.Year < 1753
                    || entrada.FechaFin < entrada.FechaInicio
                    || entrada.Distancia <= 0)
                {
                    return BadRequest(
                        "Revisá las fechas y la distancia del presupuesto."
                    );
                }

                if (entrada.FechaInicio.Value.Ticks
                        % TimeSpan.TicksPerMinute != 0
                    || entrada.FechaFin.Value.Ticks
                        % TimeSpan.TicksPerMinute != 0)
                {
                    return BadRequest(
                        "Ingresá las fechas con hora y minutos."
                    );
                }

                using (var tx = db.Database.BeginTransaction(IsolationLevel.Serializable))
                {
                    FilaEdicion anterior = null;

                    if (id > 0)
                    {
                        anterior = db.Database.SqlQuery<FilaEdicion>(
                            @"SELECT
                            Presupuesto_ID AS Id,
                            Datos,
                            Estado,
                            ViajeID,
                            FechaAlta
                            FROM dbo.PRESUPUESTOS WITH (UPDLOCK, HOLDLOCK)
                            WHERE Presupuesto_ID = @id",
                            new SqlParameter("@id", id)
                        ).SingleOrDefault();

                        if (anterior == null)
                        {
                            return NotFound();
                        }

                        if (anterior.Estado != "Pendiente"
                            || anterior.ViajeID.HasValue)
                        {
                            return Content(HttpStatusCode.Conflict, new
                            {
                                Message = "Solo se pueden editar presupuestos pendientes sin viaje generado."
                            });
                        }

                        if (!string.Equals(
                            entrada.Version,
                            VersionDatos(anterior.Datos),
                            StringComparison.Ordinal))
                        {
                            return Content(HttpStatusCode.Conflict, new
                            {
                                Message = "El presupuesto fue modificado. Volvé a abrirlo para revisar los cambios."
                            });
                        }
                    }

                    JObject datos;

                    string error = PrepararDatos(db, entrada, out datos);

                    if (error != null)
                    {
                        return BadRequest(error);
                    }

                    var calculador = ObtenerCalculador();

                    if (calculador == null)
                    {
                        return Content(
                            HttpStatusCode.ServiceUnavailable,
                            new
                            {
                                Message = "El cálculo de tarifas todavía no está disponible. El presupuesto no se guardó."
                            }
                        );
                    }

                    var tarifa = calculador.Calcular(db, entrada, id);

                    if (tarifa == null)
                    {
                        return Content(HttpStatusCode.Conflict, new
                        {
                            Message = "No hay una tarifa disponible para los datos del presupuesto."
                        });
                    }

                    if (!string.IsNullOrWhiteSpace(tarifa.Mensaje))
                    {
                        return Content(HttpStatusCode.Conflict, new
                        {
                            Message = tarifa.Mensaje
                        });
                    }

                    if (tarifa.TarifarioId <= 0
                        || tarifa.Importe < 0
                        || string.IsNullOrWhiteSpace(tarifa.Detalle)
                        || (tarifa.Vuelta.HasValue
                            && tarifa.Vuelta != 1
                            && tarifa.Vuelta != 2))
                    {
                        return Content(
                            HttpStatusCode.InternalServerError,
                            new
                            {
                                Message = "No se pudo calcular el importe del presupuesto. Probá de nuevo."
                            }
                        );
                    }

                    var fechaAlta = anterior == null
                        ? db.Database.SqlQuery<DateTime>(
                            "SELECT GETDATE()"
                        ).Single()
                        : anterior.FechaAlta;

                    var originales = anterior == null
                        ? null
                        : JObject.Parse(anterior.Datos);

                    datos["fecha"] = (
                        originales == null
                            ? null
                            : (string)originales["fecha"]
                        ) ?? fechaAlta.ToString(
                            "yyyy-MM-dd",
                            CultureInfo.InvariantCulture
                        );

                    datos["importe"] = decimal.Round(
                        tarifa.Importe,
                        2,
                        MidpointRounding.AwayFromZero
                    );

                    datos["tarifarioId"] = tarifa.TarifarioId;
                    datos["tarifaDetalle"] = tarifa.Detalle;
                    datos["vuelta"] = tarifa.Vuelta;

                    string json = datos.ToString(Formatting.None);

                    if (id == 0)
                    {
                        id = db.Database.SqlQuery<int>(
                            @"INSERT INTO dbo.PRESUPUESTOS
                            (Datos, Estado, ViajeID, FechaAlta, FechaModificacion)
                            OUTPUT INSERTED.Presupuesto_ID
                            VALUES
                            (@datos, 'Pendiente', NULL, GETDATE(), GETDATE())",
                            new SqlParameter(
                                "@datos",
                                SqlDbType.NVarChar,
                                -1)
                            {
                                Value = json
                            }
                        ).Single();
                    }
                    else
                    {
                        int filas = db.Database.ExecuteSqlCommand(
                            @"UPDATE dbo.PRESUPUESTOS
                            SET Datos = @datos,
                            FechaModificacion = GETDATE()
                            WHERE Presupuesto_ID = @id
                            AND Estado = 'Pendiente'
                            AND ViajeID IS NULL",
                            new SqlParameter(
                                "@datos",
                                SqlDbType.NVarChar,
                                -1)
                            {
                                Value = json
                            },
                            new SqlParameter("@id", id)
                        );

                        if (filas != 1)
                        {
                            return Content(HttpStatusCode.Conflict, new
                            {
                                Message = "El presupuesto cambió. Volvé a abrirlo antes de guardar."
                            });
                        }
                    }

                    db.Database.ExecuteSqlCommand(
                        @"INSERT INTO dbo.AUDITORIA
                        (Fecha, Usuario, Accion, Entidad, Clave,
                        Valores_Anteriores, Valores_Nuevos, Origen)
                        VALUES
                        (GETDATE(), @usuario, @accion, N'PRESUPUESTOS',
                        @clave, @antes, @despues, N'Presupuestos')",
                        new SqlParameter(
                            "@usuario",
                            db.UsuarioAuditoria
                        ),
                        new SqlParameter(
                            "@accion",
                            anterior == null ? "INSERT" : "UPDATE"
                        ),
                        new SqlParameter(
                            "@clave",
                            "Presupuesto_ID=" +
                                id.ToString(CultureInfo.InvariantCulture)
                        ),
                        new SqlParameter(
                            "@antes",
                            SqlDbType.NVarChar,
                            -1)
                        {
                            Value = anterior == null
                                ? (object)DBNull.Value
                                : anterior.Datos
                        },
                        new SqlParameter(
                            "@despues",
                            SqlDbType.NVarChar,
                            -1)
                        {
                            Value = json
                        }
                    );

                    tx.Commit();

                    return Ok(new
                    {
                        id = id,
                        Version = VersionDatos(json)
                    });
                }
            });
        }

        [HttpPost, Route("")]
        public IHttpActionResult Crear([FromBody] PresupuestoEntrada entrada)
        {
            return Guardar(0, entrada);
        }

        [HttpPut, Route("{id:int}")]
        public IHttpActionResult Actualizar(
            int id,
            [FromBody] PresupuestoEntrada entrada)
        {
            if (id <= 0)
            {
                return BadRequest("Indicá un presupuesto válido.");
            }

            return Guardar(id, entrada);
        }

        public sealed class EliminacionEntrada
        {
            public string Version { get; set; }
        }

        [HttpGet, Route("{id:int}/AlEliminar")]
        public IHttpActionResult AlEliminar(int id)
        {
            return ProcesarEliminacion(id, null, false);
        }

        [HttpDelete, Route("{id:int}")]
        public IHttpActionResult Eliminar(
            int id,
            [FromBody] EliminacionEntrada entrada)
        {
            return ProcesarEliminacion(id, entrada, true);
        }

        private IHttpActionResult ProcesarEliminacion(
            int id,
            EliminacionEntrada entrada,
            bool eliminar)
        {
            return Ejecutar(db =>
            {
                if (id <= 0)
                    return BadRequest("Indicá un presupuesto válido.");

                if (eliminar && (entrada == null
                    || string.IsNullOrWhiteSpace(entrada.Version)
                    || entrada.Version.Length > 200))
                    return BadRequest("Volvé a abrir la confirmación antes de eliminar.");

                using (var tx = db.Database.BeginTransaction(
                    IsolationLevel.Serializable))
                {
                    var fila = db.Database.SqlQuery<FilaEdicion>(
                        @"SELECT Presupuesto_ID AS Id, Datos, Estado,
                                 ViajeID, FechaAlta
                          FROM dbo.PRESUPUESTOS WITH (UPDLOCK, HOLDLOCK)
                          WHERE Presupuesto_ID = @id",
                        new SqlParameter("@id", id)
                    ).SingleOrDefault();

                    if (fila == null) return NotFound();

                    bool tieneHistoriaDeViaje = fila.ViajeID.HasValue
                        || db.Database.SqlQuery<int>(
                            @"SELECT COUNT(*) FROM dbo.VIAJES
                              WHERE Cancelado_Presupuesto_ID = @id",
                            new SqlParameter("@id", id)
                        ).Single() > 0;

                    if (tieneHistoriaDeViaje)
                        return Content(HttpStatusCode.Conflict, new
                        {
                            Message = "No se puede eliminar un presupuesto que ya generó un viaje, aunque esté cancelado."
                        });

                    if (!new[] { "Pendiente", "Aceptado", "Rechazado" }
                        .Contains(fila.Estado))
                        return Content(HttpStatusCode.Conflict, new
                        {
                            Message = "El estado del presupuesto no permite eliminarlo. Actualizá el listado."
                        });

                    OrdenDelDia.Plan plan = null;

                    if (fila.Estado == "Aceptado")
                    {
                        var sujeto = OrdenDelDia.SujetoDePresupuesto(db, id);

                        if (sujeto != null && sujeto.Aplica)
                            plan = OrdenDelDia.Planificar(
                                db, null, sujeto,
                                "se eliminó el presupuesto #" + id);
                    }

                    if (plan != null
                        && plan.Cambios.Any(c => !c.ImporteNuevo.HasValue))
                        return Content(HttpStatusCode.Conflict, new
                        {
                            Message = "No se puede eliminar todavía: no se pudieron calcular los precios de los otros viajes del día. Revisá las tarifas y probá de nuevo."
                        });

                    // Incluye el grupo para no confirmar efectos que cambiaron.
                    string version = VersionDatos(JsonConvert.SerializeObject(new
                    {
                        fila.Id,
                        fila.Datos,
                        fila.Estado,
                        fila.ViajeID,
                        Cambios = plan == null ? null : plan.Cambios
                            .OrderBy(c => c.Quien.Clase)
                            .ThenBy(c => c.Quien.Id).ToList(),
                        Evaluados = plan == null ? null : plan.Evaluados
                            .OrderBy(i => i.Clase)
                            .ThenBy(i => i.Id).ToList()
                    }));

                    string mensajeOrden = plan == null
                        ? ""
                        : OrdenDelDia.QuePasa(plan);

                    if (!eliminar)
                    {
                        tx.Commit();
                        return Ok(new
                        {
                            Id = id,
                            Version = version,
                            Mensaje = mensajeOrden
                        });
                    }

                    if (!string.Equals(
                        entrada.Version, version, StringComparison.Ordinal))
                        return Content(HttpStatusCode.Conflict, new
                        {
                            Message = "El presupuesto o los viajes del día cambiaron. Cerrá esta ventana y volvé a elegir Eliminar."
                        });

                    int eliminados;
                    try
                    {
                        eliminados = db.Database.ExecuteSqlCommand(
                            @"DELETE FROM dbo.PRESUPUESTOS
                              WHERE Presupuesto_ID = @id
                                AND ViajeID IS NULL AND Estado = @estado",
                            new SqlParameter("@id", id),
                            new SqlParameter("@estado", fila.Estado));
                    }
                    catch (SqlException ex)
                    {
                        if (ex.Number != 547) throw;

                        return Content(HttpStatusCode.Conflict, new
                        {
                            Message = "El presupuesto tiene registros relacionados que impiden eliminarlo. Conservá el presupuesto y revisá esas relaciones."
                        });
                    }

                    if (eliminados != 1)
                        return Content(HttpStatusCode.Conflict, new
                        {
                            Message = "El presupuesto cambió. Cerrá esta ventana y volvé a elegir Eliminar."
                        });

                    TarifarioRevisar.Resolver(
                        db, db.UsuarioAuditoria,
                        "Se eliminó el presupuesto #" + id + ".",
                        presupuestoId: id);

                    if (plan != null)
                    {
                        var hecho = OrdenDelDia.Aplicar(
                            db, plan, db.UsuarioAuditoria,
                            ConnectionStringHelper.GetConnectionString(
                                "SGTLEntities"),
                            auditoriaEnTransaccion: true);

                        if (hecho.Actualizados.Count + hecho.ParaRevisar.Count
                            != plan.Cambios.Count)
                            throw new InvalidOperationException(
                                "No se completaron los cambios del orden del día.");
                    }

                    string anteriores = JsonConvert.SerializeObject(new
                    {
                        Presupuesto_ID = fila.Id,
                        fila.Estado,
                        fila.Datos,
                        fila.ViajeID,
                        fila.FechaAlta
                    });

                    db.Database.ExecuteSqlCommand(
                        @"INSERT INTO dbo.AUDITORIA
                          (Fecha, Usuario, Accion, Entidad, Clave,
                           Valores_Anteriores, Valores_Nuevos, Origen)
                          VALUES
                          (GETDATE(), @usuario, N'DELETE', N'PRESUPUESTOS',
                           @clave, @antes, NULL, N'Presupuestos')",
                        new SqlParameter("@usuario", db.UsuarioAuditoria),
                        new SqlParameter("@clave", "Presupuesto_ID="
                            + id.ToString(CultureInfo.InvariantCulture)),
                        new SqlParameter("@antes", SqlDbType.NVarChar, -1)
                        {
                            Value = anteriores
                        });

                    tx.Commit();

                    return Ok(new
                    {
                        Message = "Presupuesto #" + id + " eliminado."
                            + (string.IsNullOrEmpty(mensajeOrden)
                                ? "" : " " + mensajeOrden)
                    });
                }
            });
        }

        public sealed class CambioEstadoEntrada
        {
            public string Estado { get; set; }
            public string EstadoActual { get; set; }
            public string Version { get; set; }
            public string VersionImpacto { get; set; }

        }

        [HttpPost, Route("{id:int}/Estado/Previa")]
        public IHttpActionResult PrepararCambioEstado(int id, [FromBody] CambioEstadoEntrada entrada)
        {
            return ProcesarCambioEstado(id, entrada, false);
        }

        [HttpPut, Route("{id:int}/Estado")]
        public IHttpActionResult CambiarEstado(int id,
               [FromBody] CambioEstadoEntrada entrada)
        {
            return ProcesarCambioEstado(id, entrada, true);
        }

        private IHttpActionResult ProcesarCambioEstado(
            int id,
            CambioEstadoEntrada entrada,
            bool confirmar)
        {
            return Ejecutar(db =>
            {
                if (id <= 0)
                {
                    return BadRequest("Indicá un presupuesto válido.");
                }

                var estados = new[]
                {
                  "Pendiente",
                  "Aceptado",
                  "Rechazado"
        };

                if (entrada == null || !estados.Contains(entrada.Estado))
                {
                    return BadRequest("Seleccioná un estado válido.");
                }

                if (!estados.Contains(entrada.EstadoActual)
                    || string.IsNullOrWhiteSpace(entrada.Version))
                {
                    return BadRequest(
                        "Volvé a abrir el presupuesto antes de cambiar el estado."
                    );
                }

                if (confirmar && (string.IsNullOrWhiteSpace(entrada.VersionImpacto) || entrada.VersionImpacto.Length > 200))
                {
                    return BadRequest(
                        "Revisá el impacto antes de confirmar el cambio de estado."
                    );
                }

                using (var tx = db.Database.BeginTransaction(
                    IsolationLevel.Serializable))
                {
                    var fila = db.Database.SqlQuery<FilaEdicion>(
                        @"SELECT Presupuesto_ID AS Id,Datos,Estado,ViajeID,FechaAlta
                        FROM dbo.PRESUPUESTOS WITH (UPDLOCK, HOLDLOCK)
                        WHERE Presupuesto_ID = @id",
                        new SqlParameter("@id", id)
                    ).SingleOrDefault();

                    if (fila == null)
                    {
                        return NotFound();
                    }

                    if (fila.ViajeID.HasValue)
                    {
                        return Content(HttpStatusCode.Conflict, new
                        {
                            Message = "No se puede cambiar el estado de un presupuesto que ya tiene un viaje generado."
                        });
                    }

                    if (fila.Estado != entrada.EstadoActual
                        || !string.Equals(
                            entrada.Version,
                            VersionDatos(fila.Datos),
                            StringComparison.Ordinal))
                    {
                        return Content(HttpStatusCode.Conflict, new
                        {
                            Message = "El presupuesto cambió. Actualizá el listado y volvé a abrirlo."
                        });
                    }

                    if (fila.Estado == entrada.Estado)
                    {
                        return BadRequest(
                            "Seleccioná un estado diferente al actual."
                        );
                    }

                    if (entrada.Estado == "Aceptado")
                    {
                        JObject datos;
                        PresupuestoEntrada pedido;

                        try
                        {
                            datos = JObject.Parse(fila.Datos);
                            pedido = datos.ToObject<PresupuestoEntrada>();
                        }
                        catch (JsonException)
                        {
                            return Content(HttpStatusCode.Conflict, new
                            {
                                Message = "Revisá y guardá los datos del presupuesto antes de aceptarlo."
                            });
                        }

                        var errores = new List<ValidationResult>();

                        if (pedido == null
                            || !Validator.TryValidateObject(
                                pedido,
                                new ValidationContext(pedido),
                                errores,
                                true))
                        {
                            return Content(HttpStatusCode.Conflict, new
                            {
                                Message = "Completá y guardá los datos del presupuesto antes de aceptarlo."
                            });
                        }

                        if (pedido.FechaInicio.Value.Year < 1753
                            || pedido.FechaFin.Value.Year < 1753)
                        {
                            return BadRequest(
                                "Revisá las fechas del presupuesto."
                            );
                        }

                        decimal importe;
                        int tarifarioId;
                        int vuelta;

                        string textoVuelta = (string)datos["vuelta"];

                        if (!decimal.TryParse(
                                (string)datos["importe"],
                                NumberStyles.Number,
                                CultureInfo.InvariantCulture,
                                out importe)
                            || importe < 0
                            || !int.TryParse(
                                (string)datos["tarifarioId"],
                                out tarifarioId)
                            || tarifarioId <= 0
                            || string.IsNullOrWhiteSpace(
                                (string)datos["tarifaDetalle"])
                            || (!string.IsNullOrWhiteSpace(textoVuelta)
                                && (!int.TryParse(textoVuelta, out vuelta)
                                    || (vuelta != 1 && vuelta != 2))))
                        {
                            return Content(HttpStatusCode.Conflict, new
                            {
                                Message = "Revisá y guardá la tarifa del presupuesto antes de aceptarlo."
                            });
                        }

                        bool existeTarifario = db.Database.SqlQuery<int>(
                            @"SELECT COUNT(*)
                            FROM dbo.TARIFARIOS
                            WHERE Tarifario_ID = @id",
                            new SqlParameter("@id", tarifarioId)
                        ).Single() > 0;

                        if (!existeTarifario)
                        {
                            return Content(HttpStatusCode.Conflict, new
                            {
                                Message = "La tarifa del presupuesto ya no está disponible. Volvé a pendiente y guardalo de nuevo."
                            });
                        }

                        JObject comprobacion;

                        string error = PrepararDatos(
                            db,
                            pedido,
                            out comprobacion
                        );

                        if (error != null)
                        {
                            return BadRequest(error);
                        }

                        var ocupados = Ocupacion.Errores(
                            db,
                            pedido.CamionId,
                            pedido.ChoferId ?? 0,
                            pedido.FechaInicio.Value,
                            pedido.FechaFin.Value,
                            0,
                            id
                        );

                        if (ocupados.Any())
                        {
                            return Content(HttpStatusCode.Conflict, new
                            {
                                Message = "No se puede aceptar el presupuesto. "
                                    + string.Join(
                                        " ",
                                        ocupados.Select(e => e.ErrorMessage)
                                    )
                            });
                        }
                    }

                    var sujeto = OrdenDelDia.SujetoDePresupuesto(db, id);
                    OrdenDelDia.Plan plan = null;

                    if (sujeto != null && sujeto.Aplica)
                    {
                        if (entrada.Estado == "Aceptado")
                        {
                            sujeto.Estado = "Aceptado";

                            plan = OrdenDelDia.Planificar(
                                db,
                                sujeto,
                                null,
                                "se aceptó el presupuesto #" + id
                            );
                        }
                        else if (fila.Estado == "Aceptado")
                        {
                            plan = OrdenDelDia.Planificar(
                                db,
                                null,
                                sujeto,
                                "el presupuesto #" + id
                                    + " pasó a " + entrada.Estado
                            );
                        }
                    }

                    if (plan != null)
                    {
                        foreach (var cambio in plan.Cambios.Where(c =>
                            c.Quien.Este
                            && c.Quien.Clase == OrdenDelDia.Presupuesto
                            && c.Quien.Id == id))
                        {
                            var datosPropios = JObject.Parse(fila.Datos);

                            cambio.Quien.CamionID = (int)datosPropios["camionId"];
                            cambio.Quien.Km = (string)datosPropios["distancia"];
                            cambio.Quien.TarifarioID = (int)datosPropios["tarifarioId"];
                            cambio.Quien.Datos = fila.Datos;

                            var precioPropio = OrdenDelDia.ImporteCon(
                                db,
                                cambio.Quien,
                                cambio.VueltaNueva
                            );

                            cambio.ImporteNuevo = precioPropio != null && precioPropio.Ok
                                ? precioPropio.Importe
                                : (decimal?)null;
                        }
                    }

                    if (plan != null
                        && plan.Cambios.Any(c => !c.ImporteNuevo.HasValue))
                    {
                        return Content(HttpStatusCode.Conflict, new
                        {
                            Message = "No se pudieron calcular todos los precios del día. Revisá las tarifas antes de confirmar."
                        });
                    }

                    OrdenDelDia.Pendiente revisionPropia = null;
                    decimal? importePrevisto = null;

                    if (entrada.Estado == "Pendiente" && fila.Estado == "Aceptado")
                    {
                        revisionPropia = db.Database.SqlQuery<OrdenDelDia.Pendiente>(
                            @"SELECT TOP (1) r.Revisar_ID, r.Vuelta_Nueva
                            FROM dbo.TARIFARIO_REVISAR r
                            INNER JOIN dbo.TARIFARIO_CAMBIOS c ON c.Cambio_ID = r.Cambio_ID
                            WHERE c.Tipo = N'Orden del día'
                            AND r.Tipo = N'Presupuesto'
                            AND r.Presupuesto_ID = @id
                            AND r.Resuelto_Fecha IS NULL
                            AND r.Vuelta_Nueva IS NOT NULL
                            ORDER BY r.Revisar_ID DESC",
                            new SqlParameter("@id", id)
                        ).FirstOrDefault();

                        if (revisionPropia != null)
                        {
                            if (sujeto == null)
                            {
                                return Content(HttpStatusCode.Conflict, new
                                {
                                    Message = "Revisá los datos del presupuesto antes de volver a pendiente."
                                });
                            }

                            var datosPrecio = JObject.Parse(fila.Datos);

                            int camionId;
                            int.TryParse((string)datosPrecio["camionId"], out camionId);

                            var calculo = OrdenDelDia.ImporteCon(
                                db,
                                new OrdenDelDia.Integrante
                                {
                                    Clase = OrdenDelDia.Presupuesto,
                                    Id = id,
                                    Inicio = sujeto.Inicio,
                                    ClienteID = sujeto.ClienteID,
                                    CamionID = camionId,
                                    Km = (string)datosPrecio["distancia"]
                                },
                                revisionPropia.Vuelta_Nueva
                            );

                            if (calculo == null || !calculo.Ok)
                            {
                                return Content(HttpStatusCode.Conflict, new
                                {
                                    Message = "No se pudo calcular el precio del presupuesto. Revisá las tarifas antes de confirmar."
                                });
                            }

                            importePrevisto = calculo.ImporteBase;
                        }
                    }

                    string mensajeImpacto = plan != null && plan.Cambios.Any()
                        ? OrdenDelDia.QuePasa(plan)
                        : "Los precios de los demás viajes y presupuestos se mantienen.";

                    if (importePrevisto.HasValue)
                    {
                        mensajeImpacto +=
                            " El presupuesto vuelve a pendiente con el precio actualizado a "
                            + OrdenDelDia.Pesos(importePrevisto)
                            + ". Volvé a enviárselo al cliente.";
                    }

                    bool requiereRevision = importePrevisto.HasValue
                        || (plan != null && plan.Cambios.Any(
                            c => c.Via != OrdenDelDia.SeActualiza));

                    string versionImpacto = VersionDatos(
                        JsonConvert.SerializeObject(new
                        {
                            id,
                            EstadoActual = fila.Estado,
                            EstadoNuevo = entrada.Estado,
                            fila.Datos,
                            Cambios = plan == null
                                ? null
                                : plan.Cambios
                                    .OrderBy(c => c.Quien.Clase)
                                    .ThenBy(c => c.Quien.Id)
                                    .ToList(),
                            Evaluados = plan == null
                                ? null
                                : plan.Evaluados
                                    .OrderBy(i => i.Clase)
                                    .ThenBy(i => i.Id)
                                    .ToList(),
                            RevisionPropia = revisionPropia,
                            ImportePrevisto = importePrevisto
                        })
                    );

                    if (!confirmar)
                    {
                        tx.Commit();

                        return Ok(new
                        {
                            Id = id,
                            Estado = entrada.Estado,
                            EstadoActual = fila.Estado,
                            Version = VersionDatos(fila.Datos),
                            VersionImpacto = versionImpacto,
                            Mensaje = mensajeImpacto,
                            RequiereRevision = requiereRevision
                        });
                    }

                    if (!string.Equals(
                        entrada.VersionImpacto,
                        versionImpacto,
                        StringComparison.Ordinal))
                    {
                        return Content(HttpStatusCode.Conflict, new
                        {
                            Message = "El impacto sobre los precios cambió. Cerrá esta ventana y volvé a revisar antes de confirmar."
                        });
                    }

                    int actualizados = db.Database.ExecuteSqlCommand(
                        @"UPDATE dbo.PRESUPUESTOS
                        SET Estado = @estado,FechaModificacion = GETDATE()
                        WHERE Presupuesto_ID = @id
                        AND Estado = @anterior
                        AND ViajeID IS NULL",
                        new SqlParameter("@estado", entrada.Estado),
                        new SqlParameter("@anterior", fila.Estado),
                        new SqlParameter("@id", id)
                    );

                    if (actualizados != 1)
                    {
                        return Content(HttpStatusCode.Conflict, new
                        {
                            Message = "El presupuesto cambió. Volvé a abrirlo antes de continuar."
                        });
                    }

                    decimal? importeNuevo = null;

                    if (entrada.Estado == "Pendiente"
                        && fila.Estado == "Aceptado")
                    {
                        bool tieneRevision = db.Database.SqlQuery<int>(
                            @"SELECT COUNT(*)
                            FROM dbo.TARIFARIO_REVISAR r
                            INNER JOIN dbo.TARIFARIO_CAMBIOS c ON c.Cambio_ID = r.Cambio_ID
                            WHERE c.Tipo = N'Orden del día'
                            AND r.Tipo = N'Presupuesto'
                            AND r.Presupuesto_ID = @id
                            AND r.Resuelto_Fecha IS NULL
                            AND r.Vuelta_Nueva IS NOT NULL",
                            new SqlParameter("@id", id)
                        ).Single() > 0;

                        importeNuevo = OrdenDelDia.PresupuestoAPendiente(
                            db,
                            id,
                            db.UsuarioAuditoria
                        );

                        if (tieneRevision && !importeNuevo.HasValue)
                        {
                            return Content(HttpStatusCode.Conflict, new
                            {
                                Message = "No se pudo actualizar el precio para volver a pendiente. Revisá la configuración de tarifas y probá de nuevo."
                            });
                        }
                    }

                    if (importeNuevo != importePrevisto)
                    {
                        throw new InvalidOperationException(
                            "El precio aplicado no coincide con el precio revisado."
                        );
                    }

                    if (plan != null)
                    {
                        var hecho = OrdenDelDia.Aplicar(
                            db,
                            plan,
                            db.UsuarioAuditoria,
                            ConnectionStringHelper.GetConnectionString("SGTLEntities"),
                            auditoriaEnTransaccion: true
                        );

                        if (hecho.Actualizados.Count + hecho.ParaRevisar.Count
                            != plan.Cambios.Count)
                        {
                            throw new InvalidOperationException(
                                "No se completaron los cambios del orden del día."
                            );
                        }
                    }

                    string datosActuales = db.Database.SqlQuery<string>(
                        @"SELECT Datos
                        FROM dbo.PRESUPUESTOS
                        WHERE Presupuesto_ID = @id",
                        new SqlParameter("@id", id)
                    ).Single();

                    string antes = JsonConvert.SerializeObject(new
                    {
                        Estado = fila.Estado,
                        Datos = fila.Datos
                    });

                    string despues = JsonConvert.SerializeObject(new
                    {
                        Estado = entrada.Estado,
                        Datos = datosActuales
                    });

                    db.Database.ExecuteSqlCommand(
                        @"INSERT INTO dbo.AUDITORIA (Fecha, Usuario, Accion, Entidad, Clave, Valores_Anteriores, Valores_Nuevos, Origen)
                        VALUES
                        (GETDATE(), @usuario, N'UPDATE', N'PRESUPUESTOS', @clave, @antes, @despues, N'Presupuestos')",
                        new SqlParameter("@usuario", db.UsuarioAuditoria),
                        new SqlParameter(
                            "@clave",
                            "Presupuesto_ID="
                                + id.ToString(CultureInfo.InvariantCulture)
                        ),
                        new SqlParameter(
                            "@antes",
                            SqlDbType.NVarChar,
                            -1)
                        {
                            Value = antes
                        },
                        new SqlParameter(
                            "@despues",
                            SqlDbType.NVarChar,
                            -1)
                        {
                            Value = despues
                        }
                    );

                    var orden = plan == null
                        ? null
                        : TarifarioController.OrdenParaPantalla(plan, false);

                    string version = VersionDatos(datosActuales);

                    tx.Commit();

                    return Ok(new
                    {
                        id = id,
                        Estado = entrada.Estado,
                        Version = version,
                        ImporteActualizado = importeNuevo,
                        Orden = orden,
                        Message = "Estado del presupuesto actualizado. " + mensajeImpacto
                    });
                }
            });
        }

        public interface ICalculoPresupuestos
        {
            ResultadoTarifa Calcular(
                SGTLAuditContext db,
                PresupuestoEntrada entrada,
                int presupuestoId);
        }

        public sealed class ResultadoTarifa
        {
            public string Mensaje { get; set; }
            public int TarifarioId { get; set; }
            public decimal Importe { get; set; }
            public string Detalle { get; set; }
            public int? Vuelta { get; set; }
        }
    }
}