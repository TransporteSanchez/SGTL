using System;
using System.Data;
using System.Data.Entity;
using System.Data.SqlClient;
using System.Diagnostics;
using System.Globalization;
using System.Linq;
using System.Net;
using System.Web.Http;
using Newtonsoft.Json.Linq;
using WebApi_TransporteSanchez.Security;
using System.Collections.Generic;
using System.ComponentModel.DataAnnotations;
using System.Security.Cryptography;
using System.Text;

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

            public IEnumerable<ValidationResult> Validate(
                ValidationContext contexto)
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
            return Leer(db =>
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

        [HttpGet, Route("Buscar")]
        public IHttpActionResult Buscar([FromUri] Filtro filtro)
        {
            return Leer(db =>
            {
                var f = filtro ?? new Filtro();

                f.Estado = Texto(f.Estado);
                f.Recorrido = Texto(f.Recorrido);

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
                    ORDER BY p.Presupuesto_ID DESC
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
            return Leer(db => Ok(new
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
                        o.Descripcion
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
                        d.Descripcion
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

        private IHttpActionResult Leer(
            Func<SGTLAuditContext, IHttpActionResult> consulta)
        {
            var usuario = SesionSegura.Usuario(Request);

            if (usuario == null)
            {
                return Content(
                    HttpStatusCode.Unauthorized,
                    new
                    {
                        message = "Tu sesión venció. Volvé a iniciar sesión."
                    }
                );
            }

            if (!ModelState.IsValid)
            {
                return BadRequest("Revisá los filtros enviados.");
            }

            try
            {
                using (var db = new SGTLAuditContext(
                    ConnectionStringHelper.GetConnectionString(
                        "SGTLEntities"
                    )))
                {
                    var menus = PermisosAdministracion.Menus(db, usuario);

                    if (!PermisosAdministracion.Tiene(
                        usuario,
                        menus,
                        "Presupuestos",
                        "Gestión de presupuestos",
                        "Gestionar presupuestos"))
                    {
                        return Content(
                            HttpStatusCode.Forbidden,
                            new
                            {
                                message = "No tenés permiso para consultar presupuestos."
                            }
                        );
                    }

                    return consulta(db);
                }
            }
            catch (Exception ex)
            {
                Trace.TraceError("Presupuestos: {0}", ex);

                return Content(
                    HttpStatusCode.InternalServerError,
                    new
                    {
                        message = "No se pudieron cargar los datos de presupuestos. Probá de nuevo."
                    }
                );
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
    }
}