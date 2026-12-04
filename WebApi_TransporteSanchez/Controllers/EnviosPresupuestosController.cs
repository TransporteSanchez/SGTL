using System;
using System.ComponentModel.DataAnnotations;
using System.Data;
using System.Data.SqlClient;
using System.Diagnostics;
using System.Globalization;
using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Http;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using WebApi_TransporteSanchez.Security;

namespace WebApi_TransporteSanchez.Controllers
{
    [FiltroSesionSegura, RoutePrefix("api/Presupuestos")]
    public sealed class EnviosPresupuestosController : ApiController
    {
        private const int MaximoPdf = 10 * 1024 * 1024;
        private const int MaximoBase64 = 13981016;
        private readonly IGestionPerfilesEmail perfiles;

        public EnviosPresupuestosController(IGestionPerfilesEmail perfiles)
        {
            this.perfiles = perfiles;
        }

        public sealed class EnvioEntrada
        {
            [Required, EmailAddress, StringLength(254)]
            public string Destinatario { get; set; }

            [Required, StringLength(128)]
            public string Version { get; set; }

            [Required, StringLength(MaximoBase64)]
            public string PdfBase64 { get; set; }
        }

        public sealed class FilaEnvio
        {
            public string Datos { get; set; }
            public string Estado { get; set; }
            public int? ViajeID { get; set; }
            public DateTime FechaAlta { get; set; }
        }

        [HttpGet, Route("{id:int}/Email")]
        public Task<IHttpActionResult> Preparar(int id, CancellationToken ct)
        {
            return Ejecutar(async (db, usuario) =>
            {
                if (id <= 0) return BadRequest("Indicá un presupuesto válido.");
                var fila = await Leer(db, id, ct);
                if (fila == null) return NotFound();

                var datos = JObject.Parse(fila.Datos);
                datos["id"] = id;
                datos["estado"] = fila.Estado;
                datos["viajeId"] = fila.ViajeID;
                if (string.IsNullOrWhiteSpace((string)datos["fecha"]))
                    datos["fecha"] = fila.FechaAlta.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);

                var asignacion = await perfiles.ObtenerAsignacionAsync("PRESUPUESTOS", ct);
                return Ok(new
                {
                    Presupuesto = datos,
                    Version = VersionDatos(fila.Datos),
                    Configurado = asignacion != null,
                    Perfil = asignacion == null ? null : asignacion.Perfil,
                    Remitente = asignacion == null ? null : asignacion.Remitente
                });
            }, ct);
        }

        [HttpPost, Route("{id:int}/Email")]
        public Task<IHttpActionResult> Enviar(int id, [FromBody] EnvioEntrada entrada, CancellationToken ct)
        {
            return Ejecutar(async (db, usuario) =>
            {
                if (id <= 0) return BadRequest("Indicá un presupuesto válido.");
                if (entrada == null) return BadRequest("Completá los datos del envío.");
                var pdf = LeerAdjunto(entrada.PdfBase64);
                var fila = await Leer(db, id, ct);
                if (fila == null) return NotFound();

                if (!MismaVersion(fila.Datos, entrada.Version))
                    return Content(HttpStatusCode.Conflict, new
                    {
                        Message = "El presupuesto cambió. Cerrá el envío y volvé a abrirlo para actualizar el PDF."
                    });

                var datos = JObject.Parse(fila.Datos);
                var destinatario = entrada.Destinatario.Trim();
                var auditado = await perfiles.EnviarPresupuestoAsync(id,
                    (string)datos["cliente"] ?? "", destinatario, pdf, usuario, ct);

                return Ok(new
                {
                    Message = "Presupuesto enviado a " + destinatario + "."
                        + (auditado ? "" : " No se pudo registrar el envío en Auditoría."),
                    AuditoriaRegistrada = auditado
                });
            }, ct);
        }

        private static Task<FilaEnvio> Leer(SGTLAuditContext db, int id, CancellationToken ct)
        {
            return db.Database.SqlQuery<FilaEnvio>(@"
             SELECT Datos, Estado, ViajeID, FechaAlta
             FROM dbo.PRESUPUESTOS
             WHERE Presupuesto_ID = @id;",
                new SqlParameter("@id", SqlDbType.Int) { Value = id }).SingleOrDefaultAsync(ct);
        }

        private static byte[] LeerAdjunto(string base64)
        {
            if (string.IsNullOrWhiteSpace(base64) || base64.Length > MaximoBase64)
                throw new ValidacionEmailException("Adjuntá un PDF válido de hasta 10 MB.");
            byte[] pdf;
            try { pdf = Convert.FromBase64String(base64); }
            catch (FormatException) { throw new ValidacionEmailException("Adjuntá un PDF válido de hasta 10 MB."); }

            if (pdf.Length < 5 || pdf.Length > MaximoPdf || Encoding.ASCII.GetString(pdf, 0, 5) != "%PDF-")
                throw new ValidacionEmailException("Adjuntá un PDF válido de hasta 10 MB.");
            return pdf;
        }

        private static string VersionDatos(string datos)
        {
            using (var sha = SHA256.Create())
                return Convert.ToBase64String(sha.ComputeHash(Encoding.UTF8.GetBytes(datos)));
        }

        private static bool MismaVersion(string datos, string version)
        {
            return !string.IsNullOrWhiteSpace(version)
                && string.Equals(VersionDatos(datos), version, StringComparison.Ordinal);
        }

        private async Task<IHttpActionResult> Ejecutar(
            Func<SGTLAuditContext, string, Task<IHttpActionResult>> accion, CancellationToken ct)
        {
            var usuario = SesionSegura.Usuario(Request);
            if (usuario == null) return Unauthorized();
            if (!ModelState.IsValid) return BadRequest("Revisá los datos del envío y volvé a intentar.");
            try
            {
                using (var db = new SGTLAuditContext(ConnectionStringHelper.GetConnectionString("SGTLEntities")))
                {
                    var menus = PermisosAdministracion.Menus(db, usuario);
                    if (!PermisosAdministracion.Tiene(usuario, menus,
                        "Presupuestos", "Gestión de presupuestos", "Gestionar presupuestos"))
                        return Content(HttpStatusCode.Forbidden, new { Message = "No tenés permiso para acceder a presupuestos." });
                    return await accion(db, usuario.Nombre_Usuario);
                }
            }
            catch (ValidacionEmailException ex) { return BadRequest(ex.Message); }
            catch (EnvioSmtpException)
            {
                return Content(HttpStatusCode.BadGateway, new
                {
                    Message = "No se pudo confirmar el envío. Revisá la conexión y el perfil SMTP de Presupuestos antes de volver a intentar."
                });
            }
            catch (JsonException)
            {
                return Content(HttpStatusCode.Conflict, new { Message = "Revisá y guardá los datos del presupuesto antes de enviarlo." });
            }
            catch (OperationCanceledException) when (ct.IsCancellationRequested) { throw; }
            catch (Exception ex)
            {
                Trace.TraceError("Envío de presupuesto: {0}", ex.GetType().FullName);
                return Content(HttpStatusCode.InternalServerError, new
                {
                    Message = "No se pudo completar el envío del presupuesto. Probá de nuevo."
                });
            }
        }
    }
}
