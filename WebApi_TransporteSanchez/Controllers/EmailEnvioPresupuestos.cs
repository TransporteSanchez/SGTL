using System;
using System.Data;
using System.Diagnostics;
using System.Globalization;
using System.Threading;
using System.Threading.Tasks;
using System.Web;
using MimeKit;

namespace WebApi_TransporteSanchez.Controllers
{
    public sealed partial class GestionPerfilesEmail
    {
        public async Task<bool> EnviarPresupuestoAsync(
            int id, string cliente, string destino, byte[] pdf, string usuario, CancellationToken ct)
        {
            if (id <= 0 || pdf == null || pdf.Length < 5)
                throw new ValidacionEmailException("El presupuesto o su PDF no son válidos.");

            PerfilParaPrueba perfil;
            using (var db = new SGTLAuditContext(conexion))
            {
                perfil = await db.Database.SqlQuery<PerfilParaPrueba>(@"
                    SELECT e.SmtpHost, e.SmtpPort, e.CredentialFromMailAddres,e.CredentialFromMailPassProtegida,
                    COALESCE(NULLIF(LTRIM(RTRIM(e.NombreRemitente)), N''), e.[Name]) AS NombreRemitente,e.Asunto,e.CuerpoHtml, " + ModoSql + @"
                    FROM dbo.CONFIGURACION_EMAIL_MODULO m
                    INNER JOIN dbo.EmailServidor e ON e.[Service] = m.[Service]
                    WHERE m.Modulo = @modulo;",
                    P("@modulo", SqlDbType.VarChar, "PRESUPUESTOS", 30))
                    .SingleOrDefaultAsync(ct);
            }

            if (perfil == null)
                throw new ValidacionEmailException(
                    "Asigná un perfil SMTP a Presupuestos en Configuración → Gestionar e-mail.");

            ValidarServidor(perfil.SmtpHost, perfil.SmtpPort);
            var modo = ResolverModo(perfil.ModoSeguridad);
            var remitente = ValidarCorreo(perfil.CredentialFromMailAddres,
                "El perfil de Presupuestos no tiene un remitente válido.");
            var destinatario = ValidarCorreo(destino, "Ingresá un correo de destino válido.");
            var clave = AbrirSecreto(perfil.CredentialFromMailPassProtegida);
            var mensaje = CrearMensajePresupuesto(id, cliente, destinatario, pdf,
                remitente, perfil.NombreRemitente, perfil.Asunto, perfil.CuerpoHtml);

            await EnviarSmtpAsync(perfil.SmtpHost, perfil.SmtpPort.Value, modo,
                remitente, clave, mensaje, ct);

            return ConfirmarAuditoria(() =>
            {
                using (var db = new SGTLAuditContext(conexion))
                    return db.Database.ExecuteSqlCommand(@"
                       INSERT INTO dbo.AUDITORIA
                       (Fecha, Usuario, Accion, Entidad, Clave, Valores_Anteriores, Valores_Nuevos, Origen)
                       VALUES
                       (GETDATE(), @usuario, N'EMAIL_SEND', N'PRESUPUESTOS', @clave, NULL, @detalle, N'Presupuestos');",
                        P("@usuario", SqlDbType.NVarChar, usuario, 100),
                        P("@clave", SqlDbType.NVarChar,
                            "Presupuesto_ID=" + id.ToString(CultureInfo.InvariantCulture), 200),
                        P("@detalle", SqlDbType.NVarChar,
                            "Enviado a " + destinatario + " con el PDF adjunto.", -1));
            }, id);
        }

        private static bool ConfirmarAuditoria(Func<int> guardar, int id)
        {
            try
            {
                return guardar() > 0;
            }
            catch (Exception ex)
            {
                // El servidor SMTP ya aceptó el correo: un error de auditoría no debe provocar un reenvío.
                Trace.TraceError("Auditoría posterior al envío del presupuesto {0}: {1}", id, ex.GetType().FullName);
                return false;
            }
        }

        private static MimeMessage CrearMensajePresupuesto(
            int id, string cliente, string destino, byte[] pdf, string remitente,
            string nombreRemitente, string asunto, string cuerpoHtml)
        {
            var numero = id.ToString(CultureInfo.InvariantCulture);
            var nombre = cliente ?? "";
            var plantillaAsunto = string.IsNullOrWhiteSpace(asunto)
                ? "Presupuesto #{{NUMERO_PRESUPUESTO}}"
                : asunto;
            var plantillaCuerpo = string.IsNullOrWhiteSpace(cuerpoHtml)
                ? "<p>Hola {{CLIENTE}},</p><p>Adjuntamos el presupuesto #{{NUMERO_PRESUPUESTO}}.</p>"
                : cuerpoHtml;

            var mensaje = new MimeMessage();
            mensaje.From.Add(new MailboxAddress(nombreRemitente ?? "", remitente));
            mensaje.To.Add(new MailboxAddress("", destino));
            mensaje.Subject = plantillaAsunto
                .Replace("{{CLIENTE}}", nombre)
                .Replace("{{NUMERO_PRESUPUESTO}}", numero)
                .Replace('\r', ' ').Replace('\n', ' ').Trim();

            var cuerpo = new BodyBuilder
            {
                HtmlBody = plantillaCuerpo
                    .Replace("{{CLIENTE}}", HttpUtility.HtmlEncode(nombre))
                    .Replace("{{NUMERO_PRESUPUESTO}}", numero)
            };
            cuerpo.Attachments.Add("Presupuesto_" + numero + ".pdf", pdf,
                new ContentType("application", "pdf"));
            mensaje.Body = cuerpo.ToMessageBody();
            return mensaje;
        }
    }
}
