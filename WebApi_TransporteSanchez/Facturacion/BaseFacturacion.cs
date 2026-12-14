using System;
using System.Data.Entity.Core.EntityClient;
using System.Data.SqlClient;
using System.Linq;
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
            return HoraArgentina.Ahora().Date;
        }

        internal static UsuarioAcceso Autorizar(HttpRequestMessage request, SqlConnection conexion, SqlTransaction transaccion,
            string permiso, string accion)
        {
            var usuario = SesionSegura.Usuario(request);
            if (usuario == null) throw new ErrorDeAcceso(HttpStatusCode.Unauthorized, "Tu sesión venció. Volvé a iniciar sesión.");
            if (string.Equals(usuario.Rol.Trim(), "admin", StringComparison.OrdinalIgnoreCase)) return usuario;

            // La factura y su anulación también se hacen desde Gestionar proformas.
            var menus = permiso == "FAC_EMITIR" || permiso == "NC_EMITIR"
                ? new[] { "Cuenta corriente", "Gestión de proformas" }
                : new[] { "Cuenta corriente" };
            var nombres = string.Join(", ", menus.Select((menu, i) => "@menu" + i));
            using (var comando = new SqlCommand(@"
SELECT COUNT(*) FROM dbo.GRUPOS_USUARIOS gu
JOIN dbo.GRUPOS_MENU gm ON gm.GrupoID = gu.GrupoID
JOIN dbo.MENU m ON m.Menu_ID = gm.MenuID
WHERE gu.UsuarioID = @usuario AND LTRIM(RTRIM(m.Menu_Nombre)) COLLATE Latin1_General_CI_AI IN (" + nombres + ");", conexion, transaccion))
            {
                comando.Parameters.Add(P("@usuario", usuario.Usuario_ID));
                for (int i = 0; i < menus.Length; i++) comando.Parameters.Add(P("@menu" + i, menus[i]));
                if ((int)comando.ExecuteScalar() == 0)
                    throw new ErrorDeAcceso(HttpStatusCode.Forbidden, "No tenés permiso para " + accion + ".");
            }
            return usuario;
        }
    }
}
