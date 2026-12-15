using System;
using System.Collections.Generic;
using System.Data.SqlClient;
using System.Diagnostics;
using System.Linq;
using System.Net;
using System.Text;
using System.Web.Http;
using WebApi_TransporteSanchez.Security;

namespace WebApi_TransporteSanchez.Controllers
{
    [FiltroSesionSegura, RoutePrefix("api/Auditoria")]
    public class AuditoriaController : ApiController
    {
        public class Movimiento
        {
            public int Auditoria_ID { get; set; }
            public DateTime Fecha { get; set; }
            public string Usuario { get; set; }
            public string Accion { get; set; }
            public string Entidad { get; set; }
            public string Clave { get; set; }
            public string Valores_Anteriores { get; set; }
            public string Valores_Nuevos { get; set; }
            public string Origen { get; set; }
        }

        [HttpGet, Route("")]
        public IHttpActionResult Get(string usuario = null, string entidad = null, string accion = null,
            DateTime? desde = null, DateTime? hasta = null, string texto = null, int page = 1, int pageSize = 20)
        {
            var acceso = ValidarAcceso();
            if (acceso != null) return acceso;

            return ConsultarMovimientos(usuario, entidad, accion, desde, hasta, texto, page, pageSize);
        }

        [HttpGet, Route("ExportarLog")]
        public IHttpActionResult ExportarLog(string usuario = null, string entidad = null, string accion = null,
            DateTime? desde = null, DateTime? hasta = null, string texto = null)
        {
            var acceso = ValidarAcceso(true);
            if (acceso != null) return acceso;

            return ConsultarMovimientos(usuario, entidad, accion, desde, hasta, texto, 1, 0);
        }

        [HttpGet, Route("Entidades")]
        public IHttpActionResult GetEntidades()
        {
            var acceso = ValidarAcceso();
            if (acceso != null) return acceso;

            return Consultar("No se pudieron cargar las entidades.", db => Distintos(db, "Entidad"));
        }

        [HttpGet, Route("Usuarios")]
        public IHttpActionResult GetUsuarios()
        {
            var acceso = ValidarAcceso();
            if (acceso != null) return acceso;

            return Consultar("No se pudieron cargar los usuarios.", db => Distintos(db, "Usuario"));
        }

        private bool EsAdministrador()
        {
            var usuario = SesionSegura.Usuario(Request);
            return usuario != null && string.Equals(usuario.Rol?.Trim(), "admin", StringComparison.OrdinalIgnoreCase);
        }

        private IHttpActionResult ValidarAcceso(bool soloAdmin = false)
        {
            var usuario = SesionSegura.Usuario(Request);
            if (usuario == null) return Unauthorized();
            if (string.Equals(usuario.Rol?.Trim(), "admin", StringComparison.OrdinalIgnoreCase)) return null;

            if (soloAdmin)
                return Content(HttpStatusCode.Forbidden,
                    new { message = "Solo los administradores pueden descargar el log." });

            try
            {
                var permitido = ConsultarDatos(db =>
                {
                    var menus = PermisosAdministracion.Menus(db, usuario);
                    return PermisosAdministracion.Tiene(usuario, menus, "Auditoría");
                });

                return permitido ? null : Content(HttpStatusCode.Forbidden,
                    new { message = "No tenés permiso para consultar Auditoría." });
            }
            catch (Exception ex)
            {
                Trace.TraceError("Auditoría: no se pudo verificar el acceso. Tipo={0}.", ex.GetType().Name);
                return Content(HttpStatusCode.ServiceUnavailable,
                    new { message = "No se pudo verificar tu acceso a Auditoría. Probá de nuevo." });
            }
        }

        private IHttpActionResult ConsultarMovimientos(string usuario, string entidad, string accion,
            DateTime? desde, DateTime? hasta, string texto, int page, int pageSize)
        {
            if (!ModelState.IsValid)
                return BadRequest("Revisá los filtros de la búsqueda.");

            if (desde.HasValue && hasta.HasValue && desde.Value.Date > hasta.Value.Date)
                return BadRequest("La fecha desde no puede ser posterior a la fecha hasta.");

            if (page < 1) page = 1;
            if (pageSize < 0 || pageSize > 200) pageSize = 20;

            var filtro = new StringBuilder(" WHERE 1 = 1");
            var valores = new Dictionary<string, object>();

            void Agregar(string condicion, string parametro, object valor)
            {
                filtro.Append(" AND ").Append(condicion);
                valores[parametro] = valor;
            }

            if (!string.IsNullOrWhiteSpace(usuario)) Agregar("Usuario LIKE @usuario", "@usuario", "%" + usuario.Trim() + "%");
            if (!string.IsNullOrWhiteSpace(entidad)) Agregar("Entidad = @entidad", "@entidad", entidad.Trim());
            if (!string.IsNullOrWhiteSpace(accion)) Agregar("Accion = @accion", "@accion", accion.Trim().ToUpperInvariant());
            if (desde.HasValue) Agregar("Fecha >= @desde", "@desde", desde.Value.Date);
            if (hasta.HasValue && hasta.Value.Date < DateTime.MaxValue.Date)
                Agregar("Fecha < @hasta", "@hasta", hasta.Value.Date.AddDays(1));
            if (!string.IsNullOrWhiteSpace(texto))
                Agregar("(Clave LIKE @texto OR Valores_Anteriores LIKE @texto OR Valores_Nuevos LIKE @texto)", "@texto", "%" + texto.Trim() + "%");

            return Consultar("No se pudo consultar la auditoría.", db =>
            {
                const string columnas = "SELECT Auditoria_ID, Fecha, Usuario, Accion, Entidad, Clave, Valores_Anteriores, Valores_Nuevos, Origen FROM AUDITORIA";
                string consulta = columnas + filtro + " ORDER BY Fecha DESC, Auditoria_ID DESC";
                List<Movimiento> items;
                int total;
                int pagina;
                int tamanio;

                if (pageSize == 0)
                {
                    items = db.Database.SqlQuery<Movimiento>(consulta, Parametros(valores)).ToList();
                    total = items.Count;
                    pagina = 1;
                    tamanio = Math.Max(total, 1);
                }
                else
                {
                    total = db.Database.SqlQuery<int>("SELECT COUNT(*) FROM AUDITORIA" + filtro, Parametros(valores)).Single();
                    pagina = page;
                    tamanio = pageSize;
                    valores["@desplazamiento"] = ((long)pagina - 1) * tamanio;
                    valores["@cantidad"] = tamanio;
                    items = db.Database.SqlQuery<Movimiento>(
                        consulta + " OFFSET @desplazamiento ROWS FETCH NEXT @cantidad ROWS ONLY",
                        Parametros(valores)).ToList();
                }

                return new
                {
                    items,
                    total,
                    page = pagina,
                    pageSize = tamanio,
                    totalPages = (int)Math.Ceiling(total / (double)tamanio),
                    puedeDescargarLog = EsAdministrador()
                };
            });
        }

        private T ConsultarDatos<T>(Func<SGTLAuditContext, T> consulta)
        {
            var estrategia = new System.Data.Entity.SqlServer.SqlAzureExecutionStrategy(
                3, TimeSpan.FromSeconds(5));

            return estrategia.Execute(() =>
            {
                using (var db = new SGTLAuditContext(
                    ConnectionStringHelper.GetConnectionString("SGTLEntities")))
                {
                    return consulta(db);
                }
            });
        }

        private IHttpActionResult Consultar(string mensaje, Func<SGTLAuditContext, object> consulta)
        {
            try
            {
                return Ok(ConsultarDatos(consulta));
            }
            catch (Exception ex)
            {
                Trace.TraceError("Auditoría: {0}", ex.Message);
                return Content(HttpStatusCode.InternalServerError, new { error = mensaje });
            }
        }

        private static List<string> Distintos(SGTLAuditContext db, string columna)
        {
            return db.Database.SqlQuery<string>("SELECT DISTINCT " + columna + " FROM AUDITORIA WHERE LTRIM(RTRIM(" + columna + ")) <> '' ORDER BY " + columna).ToList();
        }

        private static SqlParameter[] Parametros(Dictionary<string, object> valores)
        {
            return valores.Select(v => new SqlParameter(v.Key, v.Value)).ToArray();
        }
    }
}
