using System;
using System.Collections.Generic;
using System.Data.SqlClient;
using System.Linq;
using System.Net;
using System.Security.Cryptography;
using System.Threading;
using System.Threading.Tasks;
using System.Web;
using System.Web.Http;
using WebApi_TransporteSanchez.Facturacion;
using WebApi_TransporteSanchez.Security;
using static WebApi_TransporteSanchez.Facturacion.BaseFacturacion;

namespace WebApi_TransporteSanchez.Controllers
{
    [FiltroSesionSegura, RoutePrefix("api")]
    public class EnviosFacturacionController : ApiController
    {
        private const int MaximoPdf = 10 * 1024 * 1024;
        private const string SinPerfil = "Facturación no tiene un perfil de e-mail asignado. Asignalo en Configuración > Gestionar e-mail.";
        private readonly IGestionPerfilesEmail correo;

        public EnviosFacturacionController(IGestionPerfilesEmail correo)
        {
            this.correo = correo;
        }

        public class EnvioRequest
        {
            public string Destinatario { get; set; }
            public string PdfBase64 { get; set; }
            public bool IncluirProforma { get; set; }
            public int? ProformaID { get; set; }
            public string ProformaPdfBase64 { get; set; }
        }

        private class Documento
        {
            public string Numero { get; set; }
            public string Estado { get; set; }
            public DateTime? FechaEmision { get; set; }
            public string Cliente { get; set; }
            public string Email { get; set; }
            public int? ProformaID { get; set; }
            public string ProformaNumero { get; set; }
        }

        [HttpGet, Route("comprobantes/{id:int}/email")]
        public async Task<IHttpActionResult> PrepararComprobante(int id, CancellationToken ct)
        {
            try
            {
                var comprobante = LeerComprobante(id, out _);
                if (comprobante == null) return NotFound();
                if (comprobante.Estado != "EMITIDO") return BadRequest("Solo se pueden enviar comprobantes emitidos.");

                var perfil = await correo.ObtenerAsignacionAsync("FACTURACION", ct);
                return Ok(new
                {
                    DestinatarioSugerido = comprobante.Email,
                    comprobante.Numero,
                    comprobante.ProformaID,
                    comprobante.ProformaNumero,
                    Configurado = perfil != null
                });
            }
            catch (ErrorDeAcceso ex) { return Content(ex.Estado, new { error = ex.Message }); }
            catch (Exception) { return Content(HttpStatusCode.InternalServerError, new { error = "No se pudo preparar el envío del comprobante." }); }
        }

        [HttpPost, Route("comprobantes/{id:int}/email")]
        public async Task<IHttpActionResult> EnviarComprobante(int id, [FromBody] EnvioRequest request, CancellationToken ct)
        {
            if (request == null) return BadRequest("Faltan los datos del envío.");
            try
            {
                string destinatario = GestionPerfilesEmail.ValidarCorreo(request.Destinatario, "Ingresá un correo de destino válido.");
                UsuarioAcceso usuario;
                var comprobante = LeerComprobante(id, out usuario);
                if (comprobante == null) return NotFound();
                if (comprobante.Estado != "EMITIDO") return BadRequest("Solo se pueden enviar comprobantes emitidos.");
                if (request.IncluirProforma && (comprobante.ProformaID == null || comprobante.ProformaID != request.ProformaID))
                    return BadRequest("La proforma ya no está vinculada al comprobante. Volvé a abrir el envío.");

                var adjuntos = new List<AdjuntoEmail> { Adjunto("Comprobante_" + comprobante.Numero, request.PdfBase64) };
                if (request.IncluirProforma) adjuntos.Add(Adjunto("Proforma_" + comprobante.ProformaNumero, request.ProformaPdfBase64));
                if (adjuntos.Sum(a => a.Contenido.Length) > MaximoPdf) return BadRequest("Los PDF superan los 10 MB.");

                var perfil = await correo.ObtenerAsignacionAsync("FACTURACION", ct);
                if (perfil == null) return BadRequest(SinPerfil);

                string asunto = Completar(string.IsNullOrWhiteSpace(perfil.Asunto) ? "Comprobante {{NUMERO_COMPROBANTE}}" : perfil.Asunto,
                    comprobante, false);
                string cuerpo = Completar(string.IsNullOrWhiteSpace(perfil.CuerpoHtml)
                    ? "<p>Hola {{CLIENTE}},</p><p>Adjuntamos el comprobante {{NUMERO_COMPROBANTE}}.</p>" : perfil.CuerpoHtml, comprobante, true);
                long historial = RegistrarIntento(id, perfil, destinatario, asunto, adjuntos[0], usuario.Usuario_ID);

                string mensajeId;
                try
                {
                    mensajeId = await correo.EnviarConAdjuntosAsync(perfil.EmailServidorID, destinatario, asunto, cuerpo, adjuntos, ct);
                }
                catch (Exception ex)
                {
                    CerrarIntento(historial, "ERROR", null, ex.GetBaseException().Message);
                    Auditar(usuario, "EMAIL_ERROR", "COMPROBANTES", "Comprobante_ID=" + id,
                        "No se pudo enviar el comprobante " + comprobante.Numero + " a " + destinatario);
                    if (ex is ValidacionEmailException) return BadRequest(ex.Message);
                    return Content(HttpStatusCode.BadGateway, new { error = "No se pudo enviar el comprobante. Revisá el perfil de e-mail de Facturación." });
                }

                CerrarIntento(historial, "ENVIADO", mensajeId, null);
                Auditar(usuario, "EMAIL_SEND", "COMPROBANTES", "Comprobante_ID=" + id, "Comprobante " + comprobante.Numero + " enviado a " +
                    destinatario + (request.IncluirProforma ? " con la proforma " + comprobante.ProformaNumero : ""));
                return Ok(new { mensaje = "Comprobante enviado a " + destinatario + "." });
            }
            catch (ValidacionEmailException ex) { return BadRequest(ex.Message); }
            catch (ErrorDeAcceso ex) { return Content(ex.Estado, new { error = ex.Message }); }
            catch (Exception) { return Content(HttpStatusCode.InternalServerError, new { error = "No se pudo enviar el comprobante." }); }
        }

        [HttpGet, Route("Proformas/{id:int}/email")]
        public async Task<IHttpActionResult> PrepararProforma(int id, CancellationToken ct)
        {
            try
            {
                AutorizarProformas();
                var proforma = LeerProforma(id);
                if (proforma == null) return NotFound();
                string error = ErrorProforma(proforma);
                if (error != null) return BadRequest(error);

                var perfil = await correo.ObtenerAsignacionAsync("FACTURACION", ct);
                return Ok(new { DestinatarioSugerido = proforma.Email, proforma.Numero, Configurado = perfil != null });
            }
            catch (ErrorDeAcceso ex) { return Content(ex.Estado, new { error = ex.Message }); }
            catch (Exception) { return Content(HttpStatusCode.InternalServerError, new { error = "No se pudo preparar el envío de la proforma." }); }
        }

        [HttpPost, Route("Proformas/{id:int}/email")]
        public async Task<IHttpActionResult> EnviarProforma(int id, [FromBody] EnvioRequest request, CancellationToken ct)
        {
            if (request == null) return BadRequest("Faltan los datos del envío.");
            try
            {
                string destinatario = GestionPerfilesEmail.ValidarCorreo(request.Destinatario, "Ingresá un correo de destino válido.");
                var usuario = AutorizarProformas();
                var proforma = LeerProforma(id);
                if (proforma == null) return NotFound();
                string error = ErrorProforma(proforma);
                if (error != null) return BadRequest(error);

                var adjunto = Adjunto("Proforma_" + proforma.Numero, request.PdfBase64);
                var perfil = await correo.ObtenerAsignacionAsync("FACTURACION", ct);
                if (perfil == null) return BadRequest(SinPerfil);

                try
                {
                    await correo.EnviarConAdjuntosAsync(perfil.EmailServidorID, destinatario, "Proforma " + proforma.Numero,
                        Completar("<p>Hola {{CLIENTE}},</p><p>Adjuntamos la proforma {{NUMERO_COMPROBANTE}}.</p>", proforma, true),
                        new[] { adjunto }, ct);
                }
                catch (EnvioSmtpException)
                {
                    return Content(HttpStatusCode.BadGateway, new { error = "No se pudo enviar la proforma. Revisá el perfil de e-mail de Facturación." });
                }

                Auditar(usuario, "EMAIL_SEND", "PROFORMAS", "Proforma_ID=" + id, "Proforma " + proforma.Numero + " enviada a " + destinatario);
                return Ok(new { mensaje = "Proforma enviada a " + destinatario + "." });
            }
            catch (ValidacionEmailException ex) { return BadRequest(ex.Message); }
            catch (ErrorDeAcceso ex) { return Content(ex.Estado, new { error = ex.Message }); }
            catch (Exception) { return Content(HttpStatusCode.InternalServerError, new { error = "No se pudo enviar la proforma." }); }
        }

        private Documento LeerComprobante(int id, out UsuarioAcceso usuario)
        {
            usuario = null;
            using (var connection = new SqlConnection(Conexion()))
            {
                connection.Open();
                Documento comprobante;
                string tipo, impacto;
                using (var command = new SqlCommand(@"
SELECT c.Tipo,c.Impacto,c.Estado,c.FechaEmision,c.RazonSocial,cl.Email,
       c.Tipo+'-'+c.Letra+'-'+c.Sucursal+'-'+RIGHT('00000000'+CONVERT(varchar(8),c.NumeroCorrelativo),8) AS Numero,
       pf.Proforma_ID,pf.Numero AS ProformaNumero
FROM dbo.COMPROBANTES c
LEFT JOIN dbo.CLIENTES cl ON cl.Cliente_ID=c.ClienteID
OUTER APPLY (SELECT TOP (1) p.Proforma_ID,p.Numero FROM dbo.COMPROBANTES_PROFORMAS cp
             JOIN dbo.PROFORMAS p ON p.Proforma_ID=cp.ProformaID
             WHERE cp.ComprobanteID=c.Comprobante_ID AND p.Estado<>'Anulada'
             ORDER BY cp.ComprobanteProforma_ID DESC) pf
WHERE c.Comprobante_ID=@id;", connection))
                {
                    command.Parameters.Add(P("@id", id));
                    using (var reader = command.ExecuteReader())
                    {
                        if (!reader.Read()) return null;
                        tipo = (string)reader["Tipo"];
                        impacto = (string)reader["Impacto"];
                        comprobante = new Documento
                        {
                            Numero = (string)reader["Numero"],
                            Estado = (string)reader["Estado"],
                            FechaEmision = (DateTime)reader["FechaEmision"],
                            Cliente = reader["RazonSocial"] as string,
                            Email = reader["Email"] as string,
                            ProformaID = reader["Proforma_ID"] as int?,
                            ProformaNumero = reader["ProformaNumero"] as string
                        };
                    }
                }
                string permiso = tipo == "REC" ? "REC_EMITIR" : impacto == "C" ? "NC_EMITIR" : tipo == "ND" ? "ND_EMITIR" : "FAC_EMITIR";
                usuario = Autorizar(Request, connection, null, permiso, "enviar este comprobante");
                return comprobante;
            }
        }

        private static Documento LeerProforma(int id)
        {
            using (var connection = new SqlConnection(Conexion()))
            using (var command = new SqlCommand(@"
SELECT p.Numero,p.Estado,p.FechaEmision,p.Cli_RazonSocial,cl.Email
FROM dbo.PROFORMAS p
LEFT JOIN dbo.CLIENTES cl ON cl.Cliente_ID=p.ClienteID
WHERE p.Proforma_ID=@id;", connection))
            {
                command.Parameters.Add(P("@id", id));
                connection.Open();
                using (var reader = command.ExecuteReader())
                {
                    if (!reader.Read()) return null;
                    return new Documento
                    {
                        Numero = reader["Numero"] as string,
                        Estado = reader["Estado"] as string,
                        FechaEmision = reader["FechaEmision"] as DateTime?,
                        Cliente = reader["Cli_RazonSocial"] as string,
                        Email = reader["Email"] as string
                    };
                }
            }
        }

        private static string ErrorProforma(Documento proforma)
        {
            if (proforma.Estado == "Anulada") return "No se puede enviar la proforma: está anulada.";
            if (string.IsNullOrWhiteSpace(proforma.Numero) || !new[] { "Generada", "Aceptada", "Facturada" }.Contains(proforma.Estado))
                return "No se puede enviar la proforma: todavía no se generó.";
            return null;
        }

        private UsuarioAcceso AutorizarProformas()
        {
            var usuario = SesionSegura.Usuario(Request);
            using (var db = new SGTLAuditContext(ConnectionStringHelper.GetConnectionString("SGTLEntities")))
            {
                if (!PermisosAdministracion.Tiene(usuario, PermisosAdministracion.Menus(db, usuario), "Gestión de proformas", "Listado de proformas"))
                    throw new ErrorDeAcceso(HttpStatusCode.Forbidden, "No tenés permiso para enviar proformas.");
            }
            return usuario;
        }

        private static AdjuntoEmail Adjunto(string nombre, string base64)
        {
            byte[] pdf = null;
            try { pdf = Convert.FromBase64String(base64 ?? ""); }
            catch (FormatException) { }
            if (pdf == null || pdf.Length < 5 || pdf.Length > MaximoPdf || !pdf.Take(5).SequenceEqual(new byte[] { 0x25, 0x50, 0x44, 0x46, 0x2D }))
                throw new ValidacionEmailException("El adjunto tiene que ser un PDF de hasta 10 MB. Volvé a generarlo.");
            return new AdjuntoEmail { Nombre = nombre + ".pdf", Contenido = pdf };
        }

        private static string Completar(string plantilla, Documento documento, bool html)
        {
            Func<string, string> valor = texto => html ? HttpUtility.HtmlEncode(texto) : texto;
            return plantilla
                .Replace("{{NUMERO_COMPROBANTE}}", valor(documento.Numero))
                .Replace("{{CLIENTE}}", valor(documento.Cliente))
                .Replace("{{FECHA_EMISION}}", valor(documento.FechaEmision?.ToString("dd/MM/yyyy")));
        }

        private static long RegistrarIntento(int comprobanteId, AsignacionEmailSalida perfil, string destinatario, string asunto,
            AdjuntoEmail adjunto, int usuarioId)
        {
            string hash;
            using (var sha = SHA256.Create()) hash = BitConverter.ToString(sha.ComputeHash(adjunto.Contenido)).Replace("-", "");

            using (var connection = new SqlConnection(Conexion()))
            using (var command = new SqlCommand(@"
INSERT dbo.HISTORIAL_ENVIOS_COMPROBANTES
    (ComprobanteID,EmailServidorID,Service,Remitente,Destinatario,Asunto,Intento,NombreAdjunto,AdjuntoSHA256,UsuarioID)
OUTPUT INSERTED.HistorialEnvio_ID
SELECT @comprobante,@servidor,@service,@remitente,@destinatario,@asunto,ISNULL(MAX(Intento),0)+1,@adjunto,@hash,@usuario
FROM dbo.HISTORIAL_ENVIOS_COMPROBANTES WITH (UPDLOCK,HOLDLOCK)
WHERE ComprobanteID=@comprobante;", connection))
            {
                command.Parameters.AddRange(new[]
                {
                    P("@comprobante", comprobanteId), P("@servidor", perfil.EmailServidorID), P("@service", perfil.Service),
                    P("@remitente", perfil.Remitente), P("@destinatario", destinatario), P("@asunto", asunto),
                    P("@adjunto", adjunto.Nombre), P("@hash", hash), P("@usuario", usuarioId)
                });
                connection.Open();
                return (long)command.ExecuteScalar();
            }
        }

        private static void CerrarIntento(long historial, string estado, string mensajeId, string error)
        {
            using (var connection = new SqlConnection(Conexion()))
            using (var command = new SqlCommand(@"
UPDATE dbo.HISTORIAL_ENVIOS_COMPROBANTES SET Estado=@estado,MessageIdProveedor=@mensaje,DetalleError=@error
WHERE HistorialEnvio_ID=@historial;", connection))
            {
                command.Parameters.AddRange(new[]
                {
                    P("@estado", estado), P("@mensaje", mensajeId), P("@historial", historial),
                    P("@error", error != null && error.Length > 2000 ? error.Substring(0, 2000) : error)
                });
                connection.Open();
                command.ExecuteNonQuery();
            }
        }

        private static void Auditar(UsuarioAcceso usuario, string accion, string entidad, string clave, string detalle)
        {
            SGTLAuditContext.RegistrarEvento(ConnectionStringHelper.GetConnectionString("SGTLEntities"),
                usuario.Nombre_Usuario, accion, entidad, clave, detalle, "Facturación");
        }
    }
}
