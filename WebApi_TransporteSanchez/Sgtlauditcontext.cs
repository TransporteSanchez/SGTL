using System;
using System.Collections.Generic;
using System.Data.Entity;
using System.Data.Entity.Core.Objects;
using System.Data.Entity.Infrastructure;
using System.Data.SqlClient;
using System.Globalization;
using System.Linq;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Web;

namespace WebApi_TransporteSanchez
{
    public class SGTLAuditContext : DbContext
    {
        public SGTLAuditContext(string nameOrConnectionString) : base(nameOrConnectionString) { }

        public string UsuarioAuditoria { get; set; }

        private static readonly HashSet<string> EntidadesExcluidas =
            new HashSet<string>(StringComparer.OrdinalIgnoreCase) { "AUDITORIA", "PROFORMA_DETALLE" };

        private static readonly HashSet<string> CamposSensibles =
            new HashSet<string>(StringComparer.OrdinalIgnoreCase)
            { "Contraseña", "Contrasena", "Password", "Pass", "Clave_Acceso" };


        public override int SaveChanges()
        {
            var pendientes = CapturarCambios();
            if (pendientes.Count == 0) return base.SaveChanges();

            using (var tx = Database.CurrentTransaction == null
                ? Database.BeginTransaction()
                : null)
            {
                int resultado = base.SaveChanges();
                PersistirAuditoria(pendientes);
                if (tx != null) tx.Commit();
                return resultado;
            }
        }

        public override async Task<int> SaveChangesAsync(CancellationToken cancellationToken)
        {
            var pendientes = CapturarCambios();
            if (pendientes.Count == 0)
                return await base.SaveChangesAsync(cancellationToken).ConfigureAwait(false);

            using (var tx = Database.CurrentTransaction == null
                ? Database.BeginTransaction()
                : null)
            {
                int resultado = await base.SaveChangesAsync(cancellationToken).ConfigureAwait(false);
                PersistirAuditoria(pendientes);
                if (tx != null) tx.Commit();
                return resultado;
            }
        }

        public static void RegistrarEvento(
            string connectionString,
            string usuario,
            string accion,
            string entidad = null,
            string clave = null,
            string detalle = null,
            string origen = null,
            string valoresAnteriores = null)
        {
            try
            {
                using (var db = new DbContext(connectionString))
                {
                    db.Database.ExecuteSqlCommand(
                        @"INSERT INTO AUDITORIA
                    (Fecha, Usuario, Accion, Entidad, Clave,
                     Valores_Anteriores, Valores_Nuevos, Origen)
                  VALUES
                    (" + HoraArgentina.Sql + @", @usuario, @accion, @entidad, @clave,
                     @anteriores, @detalle, @origen)",
                        P("@usuario", usuario),
                        P("@accion", accion),
                        P("@entidad", entidad),
                        P("@clave", clave),
                        P("@anteriores", valoresAnteriores),
                        P("@detalle", detalle),
                        P("@origen", origen ?? OrigenHttp()));
                }
            }
            catch (Exception ex)
            {
                RegistrarErrorAuditoria(ex, accion, entidad, clave);
            }
        }

        private static void RegistrarErrorAuditoria(Exception ex, string accion, string entidad, string clave)
        {
            var sql = ex as SqlException;

            System.Diagnostics.Trace.TraceError(
                "No se pudo registrar la auditoría. Acción={0}; Entidad={1}; Clave={2}; Tipo={3}; Código SQL={4}.",
                accion,
                entidad,
                clave,
                ex.GetType().Name,
                sql == null
                    ? string.Empty
                    : sql.Number.ToString(CultureInfo.InvariantCulture)
            );
        }

        private class CambioAudit
        {
            public DbEntityEntry Entry;
            public string Entidad;
            public string Accion;
            public string Usuario;
            public List<string> KeyNames;
            public string Clave;
            public string ValoresAnteriores;
            public string ValoresNuevos;
        }

        private List<CambioAudit> CapturarCambios()
        {
            var lista = new List<CambioAudit>();
            IObjectContextAdapter oca = this;
            var osm = oca.ObjectContext.ObjectStateManager;

            var entries = this.ChangeTracker.Entries()
                .Where(e => e.State == EntityState.Added
                         || e.State == EntityState.Modified
                         || e.State == EntityState.Deleted)
                .ToList();

            foreach (var entry in entries)
            {
                var entidad = ObjectContext.GetObjectType(entry.Entity.GetType()).Name;
                if (EntidadesExcluidas.Contains(entidad)) continue;

                var cambio = new CambioAudit { Entry = entry, Entidad = entidad };

                try
                {
                    var se = osm.GetObjectStateEntry(entry.Entity);
                    cambio.KeyNames = se.EntitySet.ElementType.KeyMembers.Select(k => k.Name).ToList();
                }
                catch { cambio.KeyNames = new List<string>(); }

                if (entry.State == EntityState.Added)
                {
                    cambio.Accion = "INSERT";
                    cambio.ValoresNuevos = SerializarValores(entry.CurrentValues);
                }
                else if (entry.State == EntityState.Deleted)
                {
                    cambio.Accion = "DELETE";
                    cambio.ValoresAnteriores = SerializarValores(entry.OriginalValues);
                    cambio.Clave = ResolverClave(entry.OriginalValues, cambio.KeyNames);
                }
                else
                {
                    cambio.Accion = "UPDATE";
                    string ant, nue;
                    SerializarCambios(entry, out ant, out nue);
                    cambio.ValoresAnteriores = ant;
                    cambio.ValoresNuevos = nue;
                }

                cambio.Usuario = ResolverUsuario(entry, cambio.Accion);
                lista.Add(cambio);
            }
            return lista;
        }

        private void PersistirAuditoria(List<CambioAudit> pendientes)
        {
            if (pendientes == null || pendientes.Count == 0) return;
            string origen = OrigenHttp();

            foreach (var c in pendientes)
            {
                if (c.Accion != "DELETE")
                    c.Clave = ResolverClave(c.Entry.CurrentValues, c.KeyNames);

                if (c.Accion == "UPDATE" && (c.ValoresNuevos == "{}" || string.IsNullOrEmpty(c.ValoresNuevos)))
                    continue;

                try
                {
                    this.Database.ExecuteSqlCommand(
                        "INSERT INTO AUDITORIA (Fecha, Usuario, Accion, Entidad, Clave, Valores_Anteriores, Valores_Nuevos, Origen) " +
                        "VALUES (" + HoraArgentina.Sql + ", @usuario, @accion, @entidad, @clave, @ant, @nue, @origen)",
                        P("@usuario", c.Usuario),
                        P("@accion", c.Accion),
                        P("@entidad", c.Entidad),
                        P("@clave", c.Clave),
                        P("@ant", c.ValoresAnteriores),
                        P("@nue", c.ValoresNuevos),
                        P("@origen", origen));
                }
                catch (Exception ex)
                {
                    RegistrarErrorAuditoria(ex, c.Accion, c.Entidad, c.Clave);
                    throw;
                }
            }
        }

        private string ResolverUsuario(DbEntityEntry entry, string accion)
        {
            if (!string.IsNullOrWhiteSpace(UsuarioAuditoria)) return UsuarioAuditoria;

            var values = accion == "DELETE" ? entry.OriginalValues : entry.CurrentValues;
            var preferidos = accion == "INSERT"
                ? new[] { "Usu_Alta", "Usu_Modi" }
                : new[] { "Usu_Modi", "Usu_Alta" };
            foreach (var campo in preferidos)
            {
                try
                {
                    if (values.PropertyNames.Contains(campo))
                    {
                        var v = values[campo] as string;
                        if (!string.IsNullOrWhiteSpace(v)) return v;
                    }
                }
                catch { }
            }

            try
            {
                var u = HttpContext.Current?.Items["UsuarioAuditoria"] as string;
                if (!string.IsNullOrWhiteSpace(u)) return u;
            }
            catch { }

            return "sistema";
        }

        private static string ResolverClave(DbPropertyValues values, List<string> keyNames)
        {
            if (keyNames == null || keyNames.Count == 0) return null;
            var partes = new List<string>();
            foreach (var k in keyNames)
            {
                try { partes.Add(k + "=" + Convert.ToString(values[k], CultureInfo.InvariantCulture)); }
                catch { }
            }
            return partes.Count > 0 ? string.Join(", ", partes) : null;
        }

        private static string SerializarValores(DbPropertyValues values)
        {
            var dict = new Dictionary<string, string>();
            foreach (var name in values.PropertyNames)
            {
                object val;
                try { val = values[name]; } catch { continue; }
                if (val is DbPropertyValues) continue;
                dict[name] = Formatear(name, val);
            }
            return ToJson(dict);
        }

        private void SerializarCambios(DbEntityEntry entry, out string antes, out string nuevos)
        {
            var orig = entry.OriginalValues;
            var cur = entry.CurrentValues;
            var antD = new Dictionary<string, string>();
            var nueD = new Dictionary<string, string>();

            var propiedades = ((IObjectContextAdapter)this).ObjectContext
                .ObjectStateManager.GetObjectStateEntry(entry.Entity)
                .EntitySet.ElementType.Members
                .OfType<System.Data.Entity.Core.Metadata.Edm.EdmProperty>();

            var camposFijos = new HashSet<string>(
                propiedades
                    .Where(p => p.TypeUsage.Facets.Any(f =>
                        f.Name == "FixedLength" && object.Equals(f.Value, true)))
                    .Select(p => p.Name),
                StringComparer.Ordinal
            );

            foreach (var name in cur.PropertyNames)
            {
                var o = orig[name];
                var n = cur[name];

                if (o is DbPropertyValues || n is DbPropertyValues)
                    continue;

                if (camposFijos.Contains(name))
                {
                    if (o is string) o = ((string)o).TrimEnd(' ');
                    if (n is string) n = ((string)n).TrimEnd(' ');
                }

                if (!object.Equals(o, n))
                {
                    antD[name] = Formatear(name, o);
                    nueD[name] = Formatear(name, n);
                }
            }

            antes = ToJson(antD);
            nuevos = ToJson(nueD);
        }

        private const int MaxLongitudValor = 1000;

        private static string Formatear(string nombre, object val)
        {
            if (CamposSensibles.Contains(nombre)) return "***";
            if (val == null || val is DBNull) return null;
            if (val is DateTime) return ((DateTime)val).ToString("yyyy-MM-dd HH:mm:ss", CultureInfo.InvariantCulture);
            if (val is bool) return ((bool)val) ? "true" : "false";
            string texto;
            var f = val as IFormattable;
            if (f != null) texto = f.ToString(null, CultureInfo.InvariantCulture);
            else texto = Convert.ToString(val, CultureInfo.InvariantCulture);
            if (texto != null && texto.Length > MaxLongitudValor)
                return "[valor extenso omitido: " + texto.Length + " caracteres]";
            return texto;
        }

        private static string ToJson(Dictionary<string, string> dict)
        {
            var sb = new StringBuilder("{");
            bool primero = true;
            foreach (var kv in dict)
            {
                if (!primero) sb.Append(",");
                primero = false;
                sb.Append('"').Append(Escapar(kv.Key)).Append("\":");
                if (kv.Value == null) sb.Append("null");
                else sb.Append('"').Append(Escapar(kv.Value)).Append('"');
            }
            sb.Append("}");
            return sb.ToString();
        }

        private static string Escapar(string s)
        {
            if (string.IsNullOrEmpty(s)) return s ?? "";
            var sb = new StringBuilder(s.Length + 8);
            foreach (var c in s)
            {
                switch (c)
                {
                    case '"': sb.Append("\\\""); break;
                    case '\\': sb.Append("\\\\"); break;
                    case '\b': sb.Append("\\b"); break;
                    case '\f': sb.Append("\\f"); break;
                    case '\n': sb.Append("\\n"); break;
                    case '\r': sb.Append("\\r"); break;
                    case '\t': sb.Append("\\t"); break;
                    default:
                        if (c < ' ') sb.Append("\\u").Append(((int)c).ToString("x4"));
                        else sb.Append(c);
                        break;
                }
            }
            return sb.ToString();
        }

        internal static string OrigenHttp()
        {
            try { return HttpContext.Current?.Request?.UserHostAddress; }
            catch { return null; }
        }

        private static SqlParameter P(string nombre, string valor)
        {
            return new SqlParameter(nombre, (object)valor ?? DBNull.Value);
        }
    }
}