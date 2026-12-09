using System;
using System.Data;
using System.Data.Entity;
using System.Data.SqlClient;
using System.Globalization;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Http;
using System.Collections.Generic;
using System.Net;
using System.Text.RegularExpressions;
using Newtonsoft.Json;
namespace WebApi_TransporteSanchez.Controllers
{
    [RoutePrefix("api/empresa")]
    public sealed class EmpresaController : ApiController
    {
        private readonly string conexion = ConnectionStringHelper.GetConnectionString("SGTLEntities");
        private const string SqlVersion = @"
SELECT TOP (1) e.Empresa_ID, e.Vigente_Desde, e.Razon_Social, e.Nombre_Comercial, e.CUIT,
       CAST(e.Cond_Fiscal AS int) AS Cond_Fiscal,
       CASE e.Cond_Fiscal
            WHEN 1 THEN N'Responsable inscripto'
            WHEN 2 THEN N'Monotributista'
            WHEN 3 THEN N'Exento'
       END AS Condicion_IVA,
       e.ProvID, pr.Nombre_Provincia AS Provincia, e.LocID, l.Nombre_Localidad AS Localidad,
       e.Calle, e.AlturaCalle, e.CodigoPostal, e.Telefono, e.Email, e.Logo, e.Fecha_Modi, e.Usu_Modi
FROM dbo.EMPRESA e
LEFT JOIN dbo.PROVINCIAS pr ON pr.Prov_ID = e.ProvID
LEFT JOIN dbo.LOCALIDADES l ON l.Loc_ID = e.LocID
WHERE @fecha IS NULL
   OR e.Vigente_Desde <= @fecha
   OR e.Vigente_Desde = (SELECT MIN(Vigente_Desde) FROM dbo.EMPRESA)
ORDER BY CASE WHEN @fecha IS NULL OR e.Vigente_Desde <= @fecha THEN 0 ELSE 1 END,
         e.Vigente_Desde DESC, e.Empresa_ID DESC;";
        [HttpGet, Route("")]
        public async Task<IHttpActionResult> Get(CancellationToken ct, string fecha = null)
        {
            DateTime? dia = null;
            if (!string.IsNullOrWhiteSpace(fecha))
            {
                string soloFecha = fecha.Trim().Length >= 10 ? fecha.Trim().Substring(0, 10) : fecha.Trim();
                DateTime leida;
                if (!DateTime.TryParseExact(soloFecha, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out leida))
                    return BadRequest("La fecha tiene que tener el formato AAAA-MM-DD.");
                dia = leida.Date;
            }
            using (var db = new SGTLAuditContext(conexion))
            {
                var filas = await db.Database.SqlQuery<EmpresaDto>(SqlVersion,
                    new SqlParameter("@fecha", SqlDbType.Date)
                    {
                        Value = dia.HasValue ? (object)dia.Value : DBNull.Value
                    }).ToListAsync(ct);
                if (filas.Count == 0) return NotFound();
                return Ok(filas[0]);
            }
        }
        private const string SqlInsertar = @"
INSERT INTO dbo.EMPRESA
    (Vigente_Desde, Razon_Social, Nombre_Comercial, CUIT, Cond_Fiscal, ProvID, LocID,
     Calle, AlturaCalle, CodigoPostal, Telefono, Email, Logo, Fecha_Modi, Usu_Modi)
OUTPUT INSERTED.Empresa_ID
VALUES
    (@desde, @razon, @nombre, @cuit, @cond, @prov, @loc, @calle, @altura, @cp,
     @tel, @email, @logo,
     CAST(SYSDATETIMEOFFSET() AT TIME ZONE 'Argentina Standard Time' AS datetime), @usu);";
        private const string SqlLocalidad = @"
SELECT COUNT(*) FROM dbo.LOCALIDADES WHERE Loc_ID = @loc AND ProvID = @prov;";
        private const string SqlAuditoria = @"
INSERT INTO dbo.AUDITORIA
    (Fecha, Usuario, Accion, Entidad, Clave, Valores_Anteriores, Valores_Nuevos, Origen)
VALUES
    (GETDATE(), @usu, 'INSERT', 'EMPRESA', @clave, @ant, @nue, @origen);";
        private const int LargoMaximoLogo = 1500000;
        private static readonly Regex FormatoLogo = new Regex(
            @"^data:image/(png|jpeg|jpg|svg\+xml|webp|x-icon|vnd\.microsoft\.icon);base64,[A-Za-z0-9+/=\r\n]+$",
            RegexOptions.IgnoreCase);
        [HttpPut, Route("")]
        public async Task<IHttpActionResult> Put([FromBody] EmpresaEntrada datos, CancellationToken ct)
        {
            var usuario = await new AccesoEmail().AutenticarAsync(Request.Headers.Authorization, ct);
            if (usuario == null || string.IsNullOrWhiteSpace(usuario.Nombre)) return Unauthorized();
            if (!usuario.EsAdministrador)
                return Content(HttpStatusCode.Forbidden, new { mensaje = "Solo un administrador puede modificar los datos de la empresa." });
            string error = Validar(datos);
            if (error != null) return BadRequest(error);
            try
            {
                using (var db = new SGTLAuditContext(conexion))
                using (var tx = db.Database.BeginTransaction(IsolationLevel.Serializable))
                {
                    bool localidadOk = await db.Database.SqlQuery<int>(SqlLocalidad,
                        new SqlParameter("@loc", datos.LocID),
                        new SqlParameter("@prov", datos.ProvID)).SingleAsync(ct) > 0;
                    if (!localidadOk)
                    {
                        tx.Rollback();
                        return BadRequest("La localidad elegida no es de esa provincia. Seleccioná la localidad de nuevo.");
                    }
                    var actual = await db.Database.SqlQuery<EmpresaDto>(SqlVersion,
                        new SqlParameter("@fecha", SqlDbType.Date) { Value = DBNull.Value }).SingleOrDefaultAsync(ct);
                    var cambios = Cambios(actual, datos);
                    if (actual != null && cambios.Count == 0)
                    {
                        tx.Commit();
                        return Ok(new { SinCambios = true, Empresa_ID = actual.Empresa_ID });
                    }
                    int id = await db.Database.SqlQuery<int>(SqlInsertar, Parametros(datos, usuario.Nombre)).SingleAsync(ct);
                    await db.Database.ExecuteSqlCommandAsync(SqlAuditoria, ct,
                        new SqlParameter("@usu", usuario.Nombre),
                        new SqlParameter("@clave", "Empresa_ID=" + id.ToString(CultureInfo.InvariantCulture)),
                        new SqlParameter("@ant", (object)JsonConvert.SerializeObject(Valores(cambios, 0)) ?? DBNull.Value),
                        new SqlParameter("@nue", (object)JsonConvert.SerializeObject(Valores(cambios, 1)) ?? DBNull.Value),
                        new SqlParameter("@origen", (object)SGTLAuditContext.OrigenHttp() ?? DBNull.Value));
                    tx.Commit();
                    return Ok(new { SinCambios = false, Empresa_ID = id });
                }
            }
            catch (Exception)
            {
                return Content(HttpStatusCode.InternalServerError, new { mensaje = "No se pudieron guardar los datos de la empresa. Probá de nuevo." });
            }
        }
        internal const string SqlGalpon = @"
SELECT TOP (1) g.Galpon_ID, g.ProvID, g.LocID, g.Calle, g.AlturaCalle, g.Fecha_Modi, g.Usu_Modi,
       pr.Nombre_Provincia AS NombreProvincia, l.Nombre_Localidad AS NombreLocalidad
FROM dbo.GALPON g
LEFT JOIN dbo.PROVINCIAS pr ON pr.Prov_ID = g.ProvID
LEFT JOIN dbo.LOCALIDADES l ON l.Loc_ID = g.LocID
ORDER BY g.Galpon_ID;";
        private const string SqlGuardarGalpon = @"
IF @id IS NULL
    INSERT INTO dbo.GALPON (ProvID, LocID, Calle, AlturaCalle, Fecha_Modi, Usu_Modi)
    OUTPUT INSERTED.Galpon_ID
    VALUES (@prov, @loc, @calle, @altura,
            CAST(SYSDATETIMEOFFSET() AT TIME ZONE 'Argentina Standard Time' AS datetime), @usu);
ELSE
    UPDATE dbo.GALPON
    SET ProvID = @prov, LocID = @loc, Calle = @calle, AlturaCalle = @altura,
        Fecha_Modi = CAST(SYSDATETIMEOFFSET() AT TIME ZONE 'Argentina Standard Time' AS datetime), Usu_Modi = @usu
    OUTPUT INSERTED.Galpon_ID
    WHERE Galpon_ID = @id;";
        [HttpGet, Route("galpon")]
        public async Task<IHttpActionResult> GetGalpon(CancellationToken ct)
        {
            var usuario = await new AccesoEmail().AutenticarAsync(Request.Headers.Authorization, ct);
            if (usuario == null) return Unauthorized();
            using (var db = new SGTLAuditContext(conexion))
            {
                var galpon = await db.Database.SqlQuery<GalponDto>(SqlGalpon).FirstOrDefaultAsync(ct);
                if (galpon == null) return NotFound();
                return Ok(galpon);
            }
        }
        [HttpPut, Route("galpon")]
        public async Task<IHttpActionResult> PutGalpon([FromBody] GalponEntrada datos, CancellationToken ct)
        {
            var usuario = await new AccesoEmail().AutenticarAsync(Request.Headers.Authorization, ct);
            if (usuario == null || string.IsNullOrWhiteSpace(usuario.Nombre)) return Unauthorized();
            if (!usuario.EsAdministrador)
                return Content(HttpStatusCode.Forbidden, new { mensaje = "Solo un administrador puede modificar el galpón." });
            if (datos == null) return BadRequest("Completá los datos del galpón.");
            datos.Calle = Limpiar(datos.Calle);
            datos.AlturaCalle = Limpiar(datos.AlturaCalle);
            string error = ValidarDomicilio(datos.ProvID, datos.LocID, datos.Calle, datos.AlturaCalle);
            if (error != null) return BadRequest(error);
            try
            {
                using (var db = new SGTLAuditContext(conexion))
                {
                    bool localidadOk = await db.Database.SqlQuery<int>(SqlLocalidad,
                        new SqlParameter("@loc", datos.LocID),
                        new SqlParameter("@prov", datos.ProvID)).SingleAsync(ct) > 0;
                    if (!localidadOk) return BadRequest("La localidad elegida no es de esa provincia. Seleccioná la localidad de nuevo.");
                    var actual = await db.Database.SqlQuery<GalponDto>(SqlGalpon).FirstOrDefaultAsync(ct);
                    var cambios = Cambios(actual, datos);
                    if (cambios.Count == 0) return Ok(new { SinCambios = true, actual.Galpon_ID });
                    int id = await db.Database.SqlQuery<int>(SqlGuardarGalpon,
                        new SqlParameter("@id", SqlDbType.Int) { Value = actual == null ? (object)DBNull.Value : actual.Galpon_ID },
                        new SqlParameter("@prov", datos.ProvID),
                        new SqlParameter("@loc", datos.LocID),
                        new SqlParameter("@calle", datos.Calle),
                        new SqlParameter("@altura", datos.AlturaCalle),
                        new SqlParameter("@usu", usuario.Nombre)).SingleAsync(ct);
                    SGTLAuditContext.RegistrarEvento(conexion, usuario.Nombre, actual == null ? "INSERT" : "UPDATE", "GALPON",
                        "Galpon_ID=" + id.ToString(CultureInfo.InvariantCulture),
                        JsonConvert.SerializeObject(Valores(cambios, 1)),
                        valoresAnteriores: JsonConvert.SerializeObject(Valores(cambios, 0)));
                    return Ok(new { SinCambios = false, Galpon_ID = id });
                }
            }
            catch (Exception)
            {
                return Content(HttpStatusCode.InternalServerError, new { mensaje = "No se pudo guardar el galpón. Probá de nuevo." });
            }
        }
        private const string SqlGuardarTramo = @"
DECLARE @galpon int = (SELECT TOP (1) Galpon_ID FROM dbo.GALPON ORDER BY Galpon_ID);
IF @galpon IS NOT NULL AND (
    (@tipo = 'Origen' AND EXISTS (SELECT 1 FROM dbo.ORIGEN WHERE Origen_ID = @lugar)) OR
    (@tipo = 'Destino' AND EXISTS (SELECT 1 FROM dbo.DESTINO WHERE Destino_ID = @lugar)))
BEGIN
    UPDATE dbo.GALPON_KM SET Km = @km, Minutos = @minutos
    WHERE Galpon_ID = @galpon AND Tipo = @tipo AND Lugar_ID = @lugar;
    IF @@ROWCOUNT = 0
        INSERT INTO dbo.GALPON_KM (Galpon_ID, Tipo, Lugar_ID, Km, Minutos)
        VALUES (@galpon, @tipo, @lugar, @km, @minutos);
END";
        [HttpPut, Route("galpon/tramos")]
        public async Task<IHttpActionResult> PutTramosGalpon([FromBody] TramosGalponEntrada datos, CancellationToken ct)
        {
            var usuario = await new AccesoEmail().AutenticarAsync(Request.Headers.Authorization, ct);
            if (usuario == null) return Unauthorized();
            if (datos == null || !TramoValido(datos.OrigenID, datos.KmIda, datos.MinutosIda) ||
                !TramoValido(datos.DestinoID, datos.KmVuelta, datos.MinutosVuelta))
                return BadRequest("Los km o los minutos al galpón no son válidos.");
            try
            {
                using (var db = new SGTLAuditContext(conexion))
                {
                    await GuardarTramo(db, "Origen", datos.OrigenID, datos.KmIda.Value, datos.MinutosIda.Value, ct);
                    await GuardarTramo(db, "Destino", datos.DestinoID, datos.KmVuelta.Value, datos.MinutosVuelta.Value, ct);
                    return Ok();
                }
            }
            catch (Exception)
            {
                return Content(HttpStatusCode.InternalServerError, new { mensaje = "No se pudieron guardar los km al galpón." });
            }
        }
        private static bool TramoValido(int lugar, decimal? km, int? minutos)
        {
            return lugar > 0 && km >= 0 && km <= 10000 && minutos >= 0 && minutos <= 10000;
        }
        private static Task<int> GuardarTramo(DbContext db, string tipo, int lugar, decimal km, int minutos, CancellationToken ct)
        {
            return db.Database.ExecuteSqlCommandAsync(SqlGuardarTramo, ct,
                new SqlParameter("@tipo", tipo),
                new SqlParameter("@lugar", lugar),
                new SqlParameter("@km", decimal.Round(km, 1)),
                new SqlParameter("@minutos", minutos));
        }
        private static SqlParameter[] Parametros(EmpresaEntrada datos, string usuario)
        {
            return new[]
            {
        new SqlParameter("@desde", SqlDbType.Date) { Value = HoyArgentina() },
        new SqlParameter("@razon", datos.Razon_Social),
        new SqlParameter("@nombre", (object)datos.Nombre_Comercial ?? DBNull.Value),
        new SqlParameter("@cuit", datos.CUIT),
        new SqlParameter("@cond", SqlDbType.TinyInt) { Value = datos.Cond_Fiscal.Value },
        new SqlParameter("@prov", datos.ProvID),
        new SqlParameter("@loc", datos.LocID),
        new SqlParameter("@calle", datos.Calle),
        new SqlParameter("@altura", datos.AlturaCalle),
        new SqlParameter("@cp", (object)datos.CodigoPostal ?? DBNull.Value),
        new SqlParameter("@tel", (object)datos.Telefono ?? DBNull.Value),
        new SqlParameter("@email", (object)datos.Email ?? DBNull.Value),
        new SqlParameter("@logo", SqlDbType.NVarChar, -1) { Value = (object)datos.Logo ?? DBNull.Value },
        new SqlParameter("@usu", usuario)
    };
        }
        private static DateTime HoyArgentina()
        {
            try
            {
                var zona = TimeZoneInfo.FindSystemTimeZoneById("Argentina Standard Time");
                return TimeZoneInfo.ConvertTimeFromUtc(DateTime.UtcNow, zona).Date;
            }
            catch (TimeZoneNotFoundException)
            {
                return DateTime.UtcNow.AddHours(-3).Date;
            }
        }
        private static string Validar(EmpresaEntrada d)
        {
            if (d == null) return "Completá los datos de la empresa.";
            d.Razon_Social = Limpiar(d.Razon_Social);
            d.Nombre_Comercial = Limpiar(d.Nombre_Comercial);
            d.CUIT = Limpiar(Regex.Replace(d.CUIT ?? "", "[^0-9]", ""));
            d.Calle = Limpiar(d.Calle);
            d.AlturaCalle = Limpiar(d.AlturaCalle);
            d.CodigoPostal = Limpiar(d.CodigoPostal);
            d.Telefono = Limpiar(Regex.Replace(d.Telefono ?? "", "[^0-9]", ""));
            d.Email = Limpiar(d.Email);
            d.Logo = Limpiar(d.Logo);
            if (d.Razon_Social == null) return "Completá la razón social.";
            if (d.Razon_Social.Length > 200) return "La razón social admite hasta 200 caracteres.";
            if (d.Nombre_Comercial != null && d.Nombre_Comercial.Length > 100) return "El nombre comercial admite hasta 100 caracteres.";
            if (d.CUIT == null) return "Completá el CUIT.";
            if (d.CUIT.Length != 11) return "El CUIT tiene que tener 11 números.";
            if (!d.Cond_Fiscal.HasValue || d.Cond_Fiscal < 1 || d.Cond_Fiscal > 3) return "Seleccioná la condición de IVA.";
            string domicilio = ValidarDomicilio(d.ProvID, d.LocID, d.Calle, d.AlturaCalle);
            if (domicilio != null) return domicilio;
            if (d.CodigoPostal != null && d.CodigoPostal.Length > 20) return "El código postal admite hasta 20 caracteres.";
            if (d.Telefono != null && d.Telefono.Length > 10) return "El teléfono admite hasta 10 números.";
            if (d.Email != null && (d.Email.Length > 320 || !Regex.IsMatch(d.Email, @"^[^\s@]+@[^\s@]+\.[^\s@]+$")))
                return "Revisá el e-mail: tiene que tener @ y un dominio, como nombre@correo.com.";
            if (d.Logo != null && d.Logo.Length > LargoMaximoLogo) return "El logo supera 1 MB. Elegí una imagen más liviana.";
            if (d.Logo != null && !FormatoLogo.IsMatch(d.Logo)) return "Ese formato no sirve para el logo. Elegí un .png, .jpg, .svg, .webp o .ico.";
            return null;
        }
        private static string ValidarDomicilio(int? provId, int? locId, string calle, string altura)
        {
            if (!provId.HasValue || provId <= 0) return "Seleccioná una provincia.";
            if (!locId.HasValue || locId <= 0) return "Seleccioná una localidad.";
            if (calle == null) return "Completá la calle.";
            if (calle.Length > 100) return "La calle admite hasta 100 caracteres.";
            if (altura == null) return "Completá la altura.";
            if (altura.Length > 10) return "La altura admite hasta 10 caracteres.";
            return null;
        }
        private static string Limpiar(string valor)
        {
            return string.IsNullOrWhiteSpace(valor) ? null : valor.Trim();
        }
        private static Dictionary<string, string[]> Cambios(EmpresaDto actual, EmpresaEntrada nuevo)
        {
            var cambios = new Dictionary<string, string[]>();
            Comparar(cambios, "Razon_Social", actual == null ? null : actual.Razon_Social, nuevo.Razon_Social);
            Comparar(cambios, "Nombre_Comercial", actual == null ? null : actual.Nombre_Comercial, nuevo.Nombre_Comercial);
            Comparar(cambios, "CUIT", actual == null ? null : actual.CUIT, nuevo.CUIT);
            Comparar(cambios, "Cond_Fiscal", actual == null ? null : actual.Cond_Fiscal, nuevo.Cond_Fiscal);
            Comparar(cambios, "ProvID", actual == null ? null : actual.ProvID, nuevo.ProvID);
            Comparar(cambios, "LocID", actual == null ? null : actual.LocID, nuevo.LocID);
            Comparar(cambios, "Calle", actual == null ? null : actual.Calle, nuevo.Calle);
            Comparar(cambios, "AlturaCalle", actual == null ? null : actual.AlturaCalle, nuevo.AlturaCalle);
            Comparar(cambios, "CodigoPostal", actual == null ? null : actual.CodigoPostal, nuevo.CodigoPostal);
            Comparar(cambios, "Telefono", actual == null ? null : actual.Telefono, nuevo.Telefono);
            Comparar(cambios, "Email", actual == null ? null : actual.Email, nuevo.Email);
            string logoAntes = actual == null ? null : actual.Logo;
            if (!string.Equals(logoAntes ?? "", nuevo.Logo ?? "", StringComparison.Ordinal))
                cambios["Logo"] = new[] { ResumirLogo(logoAntes), ResumirLogo(nuevo.Logo) };
            return cambios;
        }
        private static Dictionary<string, string[]> Cambios(GalponDto actual, GalponEntrada nuevo)
        {
            var cambios = new Dictionary<string, string[]>();
            Comparar(cambios, "ProvID", actual?.ProvID, nuevo.ProvID);
            Comparar(cambios, "LocID", actual?.LocID, nuevo.LocID);
            Comparar(cambios, "Calle", actual?.Calle, nuevo.Calle);
            Comparar(cambios, "AlturaCalle", actual?.AlturaCalle, nuevo.AlturaCalle);
            return cambios;
        }
        private static void Comparar(Dictionary<string, string[]> cambios, string campo, object antes, object despues)
        {
            string a = antes == null ? null : Convert.ToString(antes, CultureInfo.InvariantCulture);
            string b = despues == null ? null : Convert.ToString(despues, CultureInfo.InvariantCulture);
            if (!string.Equals(a ?? "", b ?? "", StringComparison.Ordinal)) cambios[campo] = new[] { a, b };
        }
        private static string ResumirLogo(string logo)
        {
            if (string.IsNullOrEmpty(logo)) return null;
            int coma = logo.IndexOf(',');
            string tipo = coma > 5 ? logo.Substring(5, coma - 5) : "imagen";
            return "[logo " + tipo + ", " + logo.Length.ToString(CultureInfo.InvariantCulture) + " caracteres]";
        }
        private static Dictionary<string, string> Valores(Dictionary<string, string[]> cambios, int posicion)
        {
            var valores = new Dictionary<string, string>();
            foreach (var cambio in cambios) valores[cambio.Key] = cambio.Value[posicion];
            return valores;
        }
    }
    public sealed class EmpresaDto
    {
        public int Empresa_ID { get; set; }
        public DateTime Vigente_Desde { get; set; }
        public string Razon_Social { get; set; }
        public string Nombre_Comercial { get; set; }
        public string CUIT { get; set; }
        public int? Cond_Fiscal { get; set; }
        public string Condicion_IVA { get; set; }
        public int? ProvID { get; set; }
        public string Provincia { get; set; }
        public int? LocID { get; set; }
        public string Localidad { get; set; }
        public string Calle { get; set; }
        public string AlturaCalle { get; set; }
        public string CodigoPostal { get; set; }
        public string Telefono { get; set; }
        public string Email { get; set; }
        public string Logo { get; set; }
        public DateTime? Fecha_Modi { get; set; }
        public string Usu_Modi { get; set; }
    }
    public sealed class EmpresaEntrada
    {
        public string Razon_Social { get; set; }
        public string Nombre_Comercial { get; set; }
        public string CUIT { get; set; }
        public int? Cond_Fiscal { get; set; }
        public int? ProvID { get; set; }
        public int? LocID { get; set; }
        public string Calle { get; set; }
        public string AlturaCalle { get; set; }
        public string CodigoPostal { get; set; }
        public string Telefono { get; set; }
        public string Email { get; set; }
        public string Logo { get; set; }
    }
    public sealed class GalponDto
    {
        public int Galpon_ID { get; set; }
        public int ProvID { get; set; }
        public int LocID { get; set; }
        public string Calle { get; set; }
        public string AlturaCalle { get; set; }
        public DateTime Fecha_Modi { get; set; }
        public string Usu_Modi { get; set; }
        public string NombreProvincia { get; set; }
        public string NombreLocalidad { get; set; }
    }
    public sealed class GalponEntrada
    {
        public int? ProvID { get; set; }
        public int? LocID { get; set; }
        public string Calle { get; set; }
        public string AlturaCalle { get; set; }
    }
    public sealed class TramosGalponEntrada
    {
        public int OrigenID { get; set; }
        public decimal? KmIda { get; set; }
        public int? MinutosIda { get; set; }
        public int DestinoID { get; set; }
        public decimal? KmVuelta { get; set; }
        public int? MinutosVuelta { get; set; }
    }
}