using System;
using System.Data.Entity.Core.EntityClient;
using System.Data.SqlClient;
using System.Net;
using System.Net.Http;
using WebApi_TransporteSanchez.Security;

namespace WebApi_TransporteSanchez.Facturacion
{
    internal class ErrorDeAcceso : Exception
    {
        public HttpStatusCode Estado { get; }

        public ErrorDeAcceso(HttpStatusCode estado, string mensaje) : base(mensaje)
        {
            Estado = estado;
        }
    }

    internal static class BaseFacturacion
    {
        internal static string Conexion()
        {
            return new EntityConnectionStringBuilder(ConnectionStringHelper.GetConnectionString("SGTLEntities")).ProviderConnectionString;
        }

        internal static SqlParameter P(string nombre, object valor)
        {
            return new SqlParameter(nombre, valor ?? DBNull.Value);
        }

        internal static decimal Redondear(decimal valor)
        {
            return decimal.Round(valor, 2, MidpointRounding.AwayFromZero);
        }

        internal static DateTime FechaArgentina()
        {
            return TimeZoneInfo.ConvertTimeBySystemTimeZoneId(DateTime.UtcNow, "Argentina Standard Time").Date;
        }

        internal static UsuarioAcceso Autorizar(HttpRequestMessage request, SqlConnection conexion, SqlTransaction transaccion,
            string permiso, string accion)
        {
            var usuario = SesionSegura.Usuario(request);
            if (usuario == null) throw new ErrorDeAcceso(HttpStatusCode.Unauthorized, "Tu sesión venció. Volvé a iniciar sesión.");
            if (string.Equals(usuario.Rol.Trim(), "admin", StringComparison.OrdinalIgnoreCase)) return usuario;

            using (var comando = new SqlCommand(@"
SELECT COUNT(*) FROM dbo.GRUPOS_USUARIOS gu
JOIN dbo.GRUPOS_PERMISOS gp ON gp.GrupoID = gu.GrupoID
JOIN dbo.PERMISOS p ON p.Permiso_ID = gp.PermisoID
WHERE gu.UsuarioID = @usuario AND p.Codigo = @permiso;", conexion, transaccion))
            {
                comando.Parameters.Add(P("@usuario", usuario.Usuario_ID));
                comando.Parameters.Add(P("@permiso", permiso));
                if ((int)comando.ExecuteScalar() == 0)
                    throw new ErrorDeAcceso(HttpStatusCode.Forbidden, "No tenés permiso para " + accion + ".");
            }
            return usuario;
        }
    }
}
