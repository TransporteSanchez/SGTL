using System;
using System.Data;
using System.Data.Entity;
using System.Data.SqlClient;
using System.Globalization;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Http;
using WebApi_TransporteSanchez.Security;

namespace WebApi_TransporteSanchez.Controllers
{
    [FiltroSesionSegura, RoutePrefix("api/Documentacion")]
    public class DocumentacionController : ApiController
    {
        private const string OrdenVersiones =
            " ORDER BY FechaVersion DESC, Version_ID DESC";

        private sealed class ManualDatos
        {
            public DateTime FechaPublicacion { get; set; }
        }

        private sealed class VersionDatos
        {
            public int Version_ID { get; set; }
            public string NumeroVersion { get; set; }
            public DateTime FechaVersion { get; set; }
        }

        private sealed class PdfDatos
        {
            public byte[] Pdf { get; set; }
        }

        private static SGTLAuditContext AbrirContexto()
        {
            return new SGTLAuditContext(
                ConnectionStringHelper.GetConnectionString("SGTLEntities"));
        }

        [HttpGet, Route("manual")]
        public async Task<IHttpActionResult> Manual(CancellationToken ct)
        {
            try
            {
                using (var db = AbrirContexto())
                {
                    var manual = await db.Database.SqlQuery<ManualDatos>(
                        @"SELECT FechaPublicacion
                          FROM dbo.MANUAL_USUARIO
                          WHERE ManualUsuario_ID = 1")
                        .SingleOrDefaultAsync(ct);

                    if (manual == null)
                    {
                        return Content(HttpStatusCode.NotFound,
                            new { message = "Todavía no se publicó un manual." });
                    }

                    return Ok(new
                    {
                        fechaPublicacion = manual.FechaPublicacion
                    });
                }
            }
            catch (OperationCanceledException)
            {
                throw;
            }
            catch (Exception)
            {
                return Error("No se pudo cargar el manual. Probá de nuevo.");
            }
        }

        [HttpGet, Route("manual/pdf")]
        public async Task<IHttpActionResult> PdfManual(CancellationToken ct)
        {
            try
            {
                using (var db = AbrirContexto())
                {
                    var documento = await db.Database.SqlQuery<PdfDatos>(
                        @"SELECT Pdf
                          FROM dbo.MANUAL_USUARIO
                          WHERE ManualUsuario_ID = 1")
                        .SingleOrDefaultAsync(ct);

                    return ResponderPdf(documento,
                        "El manual todavía no tiene el PDF cargado.");
                }
            }
            catch (OperationCanceledException)
            {
                throw;
            }
            catch (Exception)
            {
                return Error("No se pudo cargar el PDF del manual. Probá de nuevo.");
            }
        }

        [HttpGet, Route("versiones")]
        public async Task<IHttpActionResult> Versiones(CancellationToken ct)
        {
            try
            {
                using (var db = AbrirContexto())
                {
                    var versiones = await db.Database.SqlQuery<VersionDatos>(
                        @"SELECT Version_ID, NumeroVersion, FechaVersion
                          FROM dbo.VERSIONES" + OrdenVersiones)
                        .ToListAsync(ct);

                    return Ok(versiones.Select(version => new
                    {
                        id = version.Version_ID,
                        version = version.NumeroVersion,
                        fecha = version.FechaVersion.ToString(
                            "yyyy-MM-dd", CultureInfo.InvariantCulture)
                    }).ToList());
                }
            }
            catch (OperationCanceledException)
            {
                throw;
            }
            catch (Exception)
            {
                return Error(
                    "No se pudieron cargar los informes de versión. Probá de nuevo.");
            }
        }

        [HttpGet, Route("versiones/{id:int}/pdf")]
        public async Task<IHttpActionResult> PdfVersion(
            int id, CancellationToken ct)
        {
            try
            {
                using (var db = AbrirContexto())
                {
                    var documento = await db.Database.SqlQuery<PdfDatos>(
                        @"SELECT Pdf
                          FROM dbo.VERSIONES
                          WHERE Version_ID = @id",
                        new SqlParameter("@id", SqlDbType.Int) { Value = id })
                        .SingleOrDefaultAsync(ct);

                    return ResponderPdf(documento,
                        "Esta versión no tiene el informe cargado.");
                }
            }
            catch (OperationCanceledException)
            {
                throw;
            }
            catch (Exception)
            {
                return Error(
                    "No se pudo cargar el informe de versión. Probá de nuevo.");
            }
        }

        [AllowAnonymous, HttpGet, Route("version-actual")]
        public async Task<IHttpActionResult> VersionActual(CancellationToken ct)
        {
            try
            {
                using (var db = AbrirContexto())
                {
                    var numero = await db.Database.SqlQuery<string>(
                        @"SELECT TOP (1) NumeroVersion
                          FROM dbo.VERSIONES" + OrdenVersiones)
                        .FirstOrDefaultAsync(ct);

                    if (numero == null)
                    {
                        return Content(HttpStatusCode.NotFound,
                            new
                            {
                                message = "Todavía no hay informes de versión publicados."
                            });
                    }

                    var respuesta = Request.CreateResponse(
                        HttpStatusCode.OK, new { version = numero });

                    respuesta.Headers.CacheControl = new CacheControlHeaderValue
                    {
                        NoCache = true,
                        NoStore = true,
                        MustRevalidate = true
                    };

                    return ResponseMessage(respuesta);
                }
            }
            catch (OperationCanceledException)
            {
                throw;
            }
            catch (Exception)
            {
                return Error(
                    "No se pudo consultar la versión del sistema. Probá de nuevo.");
            }
        }

        private IHttpActionResult ResponderPdf(
            PdfDatos documento, string mensajeFaltante)
        {
            if (documento == null ||
                documento.Pdf == null ||
                documento.Pdf.Length == 0)
            {
                return Content(HttpStatusCode.NotFound,
                    new { message = mensajeFaltante });
            }

            var respuesta = Request.CreateResponse(HttpStatusCode.OK);
            respuesta.Content = new ByteArrayContent(documento.Pdf);
            respuesta.Content.Headers.ContentType =
                new MediaTypeHeaderValue("application/pdf");
            respuesta.Headers.CacheControl =
                new CacheControlHeaderValue { NoStore = true };
            respuesta.Headers.Add("X-Content-Type-Options", "nosniff");

            return ResponseMessage(respuesta);
        }

        private IHttpActionResult Error(string mensaje)
        {
            return Content(HttpStatusCode.InternalServerError,
                new { message = mensaje });
        }
    }
}