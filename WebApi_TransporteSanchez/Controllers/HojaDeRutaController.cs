using System;
using System.Collections.Generic;
using System.Data.SqlClient;
using System.Linq;
using System.Net;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Http;
using Newtonsoft.Json.Linq;
using WebApi_TransporteSanchez.Security;
using WebApi_TransporteSanchez.Services.WhatsApp;

namespace WebApi_TransporteSanchez.Controllers
{
    [FiltroSesionSegura, RoutePrefix("api/HojaDeRuta")]
    public class HojaDeRutaController : ApiController
    {
        private const int AnterioresPorPagina = 30;
        private const int AnterioresMaximo = 600;
        private static readonly string[] ResultadosEntrega = { "Completa", "Parcial", "Rechazo" };

        private class ChoferInactivoException : UnauthorizedAccessException
        {
            public ChoferInactivoException()
                : base("Se cerrará tu sesión porque tu usuario ya no tiene un chofer activo. Es necesario que te comuniques con el administrador.") { }
        }

        private class AccesoDenegadoException : Exception
        {
            public AccesoDenegadoException(string mensaje) : base(mensaje) { }
        }

        private class SesionRow
        {
            public int Usuario_ID { get; set; }
            public string Nombre_Usuario { get; set; }
            public bool EsAdmin { get; set; }
            public bool PermisoHojaDeRuta { get; set; }
            public bool EsChofer { get; set; }
            public int? Chofer_ID { get; set; }
            public string Chofer { get; set; }
            public bool ChoferActivo { get; set; }
            public bool PuedeVerTodas { get { return EsAdmin || (PermisoHojaDeRuta && !EsChofer); } }
        }

        private class ChoferParaVerRow
        {
            public int Chofer_ID { get; set; }
            public string Nombre { get; set; }
            public string Apellido { get; set; }
            public string DNI { get; set; }
            public string EstadoChofer { get; set; }
        }

        private class ViajeDelChoferRow
        {
            public int Viaje_ID { get; set; }
            public string Estado { get; set; }
            public string Tipo_Cliente { get; set; }
            public DateTime Fecha_Inicio { get; set; }
            public DateTime Fecha_Fin { get; set; }
            public DateTime? Fecha_Entrega { get; set; }
            public bool Tiene_Evidencia { get; set; }
            public string EnProforma_Numero { get; set; }
            public string EnProforma_Estado { get; set; }
        }

        private class CantidadesRow
        {
            public int Proximos { get; set; }
            public int Anteriores { get; set; }
        }

        private class ViajeRow
        {
            public int Viaje_ID { get; set; }
            public DateTime Fecha_Inicio { get; set; }
            public DateTime Fecha_Fin { get; set; }
            public string Estado { get; set; }
            public string Tipo_Cliente { get; set; }
            public string Resultado_Entrega { get; set; }
            public DateTime? Fecha_Entrega { get; set; }
            public bool Tiene_Evidencia { get; set; }
            public string Cliente { get; set; }
            public string Origen { get; set; }
            public string Origen_Calle { get; set; }
            public string Origen_Altura { get; set; }
            public string Origen_Localidad { get; set; }
            public string Origen_Provincia { get; set; }
            public string Destino { get; set; }
            public string Destino_Calle { get; set; }
            public string Destino_Altura { get; set; }
            public string Destino_Localidad { get; set; }
            public string Destino_Provincia { get; set; }
            public string Camion { get; set; }
            public string Camion_Detalle { get; set; }
            public string Distancia_KM { get; set; }
            public decimal? Km_Ida { get; set; }
            public decimal? Km_Vuelta { get; set; }
            public DateTime? Salida_Real { get; set; }
            public string Num_Remito { get; set; }
            public string Num_de_Carga { get; set; }
            public string Num_Transporte { get; set; }
            public string EnProforma_Numero { get; set; }
            public string EnProforma_Estado { get; set; }
        }

        public class EntregaChoferDto
        {
            public string Resultado_Entrega { get; set; }
            public DateTime? Fecha_Entrega { get; set; }
        }

        public class SinCargaChoferDto
        {
            public string Observacion { get; set; }
        }

        public class UbicacionDto
        {
            public decimal? Latitud { get; set; }
            public decimal? Longitud { get; set; }
        }

        public class EvidenciaChoferDto
        {
            public string Nombre_Archivo { get; set; }
            public string Content_Type { get; set; }
            public string ContenidoBase64 { get; set; }
        }

        private static string Cn() { return ConnectionStringHelper.GetConnectionString("SGTLEntities"); }
        private static SqlParameter P(string n, object v) { return new SqlParameter(n, v ?? DBNull.Value); }

        private const string SQL_HOY = "CAST(SYSDATETIMEOFFSET() AT TIME ZONE 'Argentina Standard Time' AS date)";

        private const string OUTER_APPLY_PROFORMA =
            "OUTER APPLY (SELECT TOP (1) p.Numero, p.Estado, p.Proforma_ID FROM dbo.PROFORMAS p " +
            "WHERE p.Estado <> 'Anulada' AND (" +
            "EXISTS (SELECT 1 FROM dbo.PROFORMAS_VIAJES pv WHERE pv.ProformaID = p.Proforma_ID AND pv.ViajeID = v.Viaje_ID) " +
            "OR EXISTS (SELECT 1 FROM dbo.PROFORMA_DETALLE pd WHERE pd.Proforma_ID = p.Proforma_ID " +
            "AND UPPER(LTRIM(RTRIM(ISNULL(pd.Codigo,'')))) = 'V' + CONVERT(varchar(11), v.Viaje_ID))) " +
            "ORDER BY p.Proforma_ID DESC) pf ";

        private const string SQL_TIENE_EVIDENCIA =
            "CAST(CASE WHEN EXISTS (SELECT 1 FROM dbo.VIAJE_EVIDENCIA e WHERE e.Viaje_ID = v.Viaje_ID) THEN 1 ELSE 0 END AS bit)";

        private SesionRow ValidarSesion(SGTLAuditContext db)
        {
            var usuario = SesionSegura.Usuario(Request);
            if (usuario == null) throw new UnauthorizedAccessException();

            var sesion = db.Database.SqlQuery<SesionRow>(@"
SELECT TOP (1) u.Usuario_ID, u.Nombre_Usuario,
  CAST(CASE WHEN LOWER(LTRIM(RTRIM(ISNULL(u.Rol,'')))) = 'admin' THEN 1 ELSE 0 END AS bit) AS EsAdmin,
  CAST(CASE WHEN LOWER(LTRIM(RTRIM(ISNULL(u.Rol,'')))) = 'chofer' THEN 1 ELSE 0 END AS bit) AS EsChofer,
  CAST(CASE WHEN EXISTS (SELECT 1 FROM dbo.GRUPOS_USUARIOS gu
                         JOIN dbo.GRUPOS_MENU gm ON gm.GrupoID = gu.GrupoID
                         JOIN dbo.MENU m ON m.Menu_ID = gm.MenuID
                         WHERE gu.UsuarioID = u.Usuario_ID AND m.Menu_Nombre = N'Hoja de ruta')
       THEN 1 ELSE 0 END AS bit) AS PermisoHojaDeRuta,
  c.Chofer_ID,
  LTRIM(RTRIM(ISNULL(c.Nombre,'') + ' ' + ISNULL(c.Apellido,''))) AS Chofer,
  CAST(CASE WHEN c.EstadoChofer = 'Activo' THEN 1 ELSE 0 END AS bit) AS ChoferActivo
FROM dbo.USUARIOS u
LEFT JOIN dbo.CHOFERES c ON c.Chofer_ID = u.ChoferID AND c.EstadoChofer <> 'Eliminado'
WHERE u.Usuario_ID = @id AND u.EstadoUsuario = 'Activo';", P("@id", usuario.Usuario_ID)).FirstOrDefault();
            if (sesion == null) throw new UnauthorizedAccessException();
            if (!sesion.EsChofer) sesion.Chofer_ID = null;
            if (sesion.EsChofer && !sesion.ChoferActivo) throw new ChoferInactivoException();
            return sesion;
        }

        private static int ChoferDe(SesionRow sesion)
        {
            if (!sesion.Chofer_ID.HasValue)
                throw new AccesoDenegadoException("Tu usuario no tiene el rol de chofer asignado. Es necesario que te comuniques con el administrador.");
            return sesion.Chofer_ID.Value;
        }

        private IHttpActionResult Error(Exception ex, string porDefecto)
        {
            if (ex is ChoferInactivoException)
                return Content(HttpStatusCode.Unauthorized, new { message = "Tu sesión venció. Volvé a iniciar sesión.", Motivo = ex.Message });
            if (ex is UnauthorizedAccessException)
                return Content(HttpStatusCode.Unauthorized, new { message = "Tu sesión venció. Volvé a iniciar sesión." });
            if (ex is AccesoDenegadoException)
                return Content(HttpStatusCode.Forbidden, new { message = ex.Message });
            return Content(HttpStatusCode.InternalServerError, new { message = porDefecto });
        }

        private IHttpActionResult NoEstaEnTuHojaDeRuta()
        {
            return Content(HttpStatusCode.NotFound, new { message = "Ese viaje no está en tu hoja de ruta." });
        }

        private IHttpActionResult Rechazo(string mensaje)
        {
            return Content(HttpStatusCode.BadRequest, new { message = mensaje });
        }

        private static ViajeDelChoferRow ViajeDelChofer(SGTLAuditContext db, int choferId, int viajeId)
        {
            return db.Database.SqlQuery<ViajeDelChoferRow>(
                "SELECT v.Viaje_ID, v.Estado, ISNULL(c.Tipo_Cliente,'Directo') AS Tipo_Cliente, v.Fecha_Inicio, v.Fecha_Fin, v.Fecha_Entrega, " +
                SQL_TIENE_EVIDENCIA + " AS Tiene_Evidencia, ISNULL(pf.Numero,'') AS EnProforma_Numero, ISNULL(pf.Estado,'') AS EnProforma_Estado " +
                "FROM dbo.VIAJES v LEFT JOIN dbo.CLIENTES c ON c.Cliente_ID = v.ClienteID " + OUTER_APPLY_PROFORMA +
                "WHERE v.Viaje_ID = @id AND v.ChoferID = @chofer",
                P("@id", viajeId), P("@chofer", choferId)).FirstOrDefault();
        }

        private static ViajeDelChoferRow ViajeParaVer(SGTLAuditContext db, SesionRow sesion, int viajeId)
        {
            if (!sesion.PuedeVerTodas) return ViajeDelChofer(db, ChoferDe(sesion), viajeId);
            var chofer = db.Database.SqlQuery<int?>("SELECT ChoferID FROM dbo.VIAJES WHERE Viaje_ID = @id", P("@id", viajeId)).FirstOrDefault();
            return chofer.HasValue ? ViajeDelChofer(db, chofer.Value, viajeId) : null;
        }

        private static bool EsConPlataforma(string tipoCliente)
        {
            return string.Equals(tipoCliente, ClientesController.TipoConPlataforma, StringComparison.OrdinalIgnoreCase);
        }

        private static bool BloqueaPorProforma(ViajeDelChoferRow v)
        {
            return v.EnProforma_Estado == "Generada" || v.EnProforma_Estado == "Aceptada";
        }

        private static string TextoProforma(ViajeDelChoferRow v)
        {
            return string.IsNullOrEmpty(v.EnProforma_Numero) ? "en borrador" : v.EnProforma_Numero;
        }

        private ViajesController ViajesDelSistema()
        {
            return new ViajesController { ControllerContext = ControllerContext };
        }

        private async Task<IHttpActionResult> Ejecutar(IHttpActionResult resultado, string porDefecto, Action alSalirBien = null)
        {
            var respuesta = await resultado.ExecuteAsync(CancellationToken.None);
            if (respuesta.IsSuccessStatusCode)
            {
                alSalirBien?.Invoke();
                return ResponseMessage(respuesta);
            }
            if (respuesta.StatusCode == HttpStatusCode.NotFound) return NoEstaEnTuHojaDeRuta();
            if (respuesta.StatusCode == HttpStatusCode.BadRequest)
            {
                var cuerpo = respuesta.Content == null ? "" : await respuesta.Content.ReadAsStringAsync();
                return Rechazo(MensajeDe(cuerpo) ?? porDefecto);
            }
            return Content(HttpStatusCode.InternalServerError, new { message = porDefecto });
        }

        private static string MensajeDe(string cuerpo)
        {
            try
            {
                var json = JToken.Parse(cuerpo);
                if (json.Type == JTokenType.Array)
                {
                    var mensajes = json.Children().Select(e => e.Type == JTokenType.Object ? (string)e["ErrorMessage"] : (string)e)
                        .Where(m => !string.IsNullOrWhiteSpace(m)).ToList();
                    return mensajes.Any() ? string.Join(" ", mensajes) : null;
                }
                if (json.Type == JTokenType.Object)
                    return (string)(json["message"] ?? json["Message"]);
                return json.Type == JTokenType.String ? (string)json : null;
            }
            catch
            {
                return null;
            }
        }

        [HttpGet, Route("")]
        public IHttpActionResult Get(string vista = null, int? anio = null, int? cantidad = null, int? choferId = null, int? viajeId = null)
        {
            var anteriores = string.Equals((vista ?? "").Trim(), "anteriores", StringComparison.OrdinalIgnoreCase);
            try
            {
                using (var db = new SGTLAuditContext(Cn()))
                {
                    var sesion = ValidarSesion(db);
                    var hoy = db.Database.SqlQuery<DateTime>("SELECT CAST(" + SQL_HOY + " AS datetime)").First();
                    int? choferVisto = sesion.Chofer_ID;
                    if (choferId.HasValue && choferId != sesion.Chofer_ID)
                    {
                        if (!sesion.PuedeVerTodas) throw new AccesoDenegadoException("No tenés permiso para ver la hoja de ruta de otro chofer.");
                        choferVisto = choferId;
                    }
                    else if (!choferId.HasValue && viajeId.HasValue && sesion.PuedeVerTodas)
                    {
                        var delViaje = db.Database.SqlQuery<int?>("SELECT ChoferID FROM dbo.VIAJES WHERE Viaje_ID = @id", P("@id", viajeId.Value)).FirstOrDefault();
                        if (delViaje.HasValue && delViaje.Value > 0 && delViaje != sesion.Chofer_ID) choferVisto = delViaje;
                    }
                    if (!choferVisto.HasValue)
                        return Ok(new { Vinculado = false, Chofer = "", Hoy = hoy, Viajes = new object[0], Puede_Ver_Todas = sesion.PuedeVerTodas });
                    bool soloLectura = choferVisto != sesion.Chofer_ID;
                    var nombreChofer = soloLectura
                        ? db.Database.SqlQuery<string>("SELECT LTRIM(RTRIM(ISNULL(Nombre,'') + ' ' + ISNULL(Apellido,''))) FROM dbo.CHOFERES WHERE Chofer_ID = @id",
                            P("@id", choferVisto.Value)).FirstOrDefault()
                        : sesion.Chofer;
                    if (nombreChofer == null) return Content(HttpStatusCode.NotFound, new { message = "Ese chofer ya no existe." });

                    const string pendiente =
                        "((v.Fecha_Fin >= @hoy OR ISNULL(v.Estado,'Registrado') = 'En_viaje' " +
                        "OR (ISNULL(c.Tipo_Cliente,'Directo') <> 'Con_plataforma' AND ISNULL(v.Estado,'Registrado') = 'Registrado')) " +
                        "AND ISNULL(v.Estado,'Registrado') <> 'Cancelado')";
                    var anioPedido = anio.HasValue && anio.Value >= 2000 && anio.Value <= hoy.Year ? anio.Value : hoy.Year;
                    var desde = new DateTime(anioPedido, 1, 1);
                    const string delAnio = "v.Fecha_Inicio >= @desde AND v.Fecha_Inicio < DATEADD(year, 1, @desde)";
                    var tope = anteriores ? Math.Max(1, Math.Min(cantidad ?? AnterioresPorPagina, AnterioresMaximo)) : 200;
                    var where = anteriores
                        ? " AND NOT " + pendiente + " AND " + delAnio + " ORDER BY v.Fecha_Inicio DESC, v.Viaje_ID DESC"
                        : " AND " + pendiente + " ORDER BY v.Fecha_Inicio, v.Viaje_ID";

                    var filas = db.Database.SqlQuery<ViajeRow>(
                        "SELECT TOP (" + (tope + 1) + ") v.Viaje_ID, v.Fecha_Inicio, v.Fecha_Fin, v.Estado, ISNULL(c.Tipo_Cliente,'Directo') AS Tipo_Cliente, " +
                        "v.Resultado_Entrega, v.Fecha_Entrega, " + SQL_TIENE_EVIDENCIA + " AS Tiene_Evidencia, " +
                        "ISNULL(NULLIF(LTRIM(RTRIM(c.Nombre_Comercial)),''), ISNULL(c.Razon_Social,'')) AS Cliente, " +
                        "ISNULL(o.Descripcion,'') AS Origen, ISNULL(o.Calle,'') AS Origen_Calle, ISNULL(o.AlturaCalle,'') AS Origen_Altura, " +
                        "ISNULL(lo.Nombre_Localidad,'') AS Origen_Localidad, ISNULL(po.Nombre_Provincia,'') AS Origen_Provincia, " +
                        "ISNULL(d.Descripcion,'') AS Destino, ISNULL(d.Calle,'') AS Destino_Calle, ISNULL(d.AlturaCalle,'') AS Destino_Altura, " +
                        "ISNULL(ld.Nombre_Localidad,'') AS Destino_Localidad, ISNULL(pd.Nombre_Provincia,'') AS Destino_Provincia, " +
                        "ISNULL(cam.Dominio,'') AS Camion, LTRIM(RTRIM(ISNULL(cam.Marca,'') + ' ' + ISNULL(cam.Modelo,''))) AS Camion_Detalle, " +
                        "RTRIM(ISNULL(v.Distancia_KM,'')) AS Distancia_KM, ki.Km AS Km_Ida, kv.Km AS Km_Vuelta, v.Salida_Real, " +
                        "RTRIM(ISNULL(v.Num_Remito,'')) AS Num_Remito, " +
                        "RTRIM(ISNULL(v.Num_de_Carga,'')) AS Num_de_Carga, RTRIM(ISNULL(v.Num_Transporte,'')) AS Num_Transporte, " +
                        "ISNULL(pf.Numero,'') AS EnProforma_Numero, ISNULL(pf.Estado,'') AS EnProforma_Estado " +
                        "FROM dbo.VIAJES v " +
                        "LEFT JOIN dbo.CLIENTES c ON c.Cliente_ID = v.ClienteID " +
                        "LEFT JOIN dbo.ORIGEN o ON o.Origen_ID = v.OrigenID " +
                        "LEFT JOIN dbo.LOCALIDADES lo ON lo.Loc_ID = o.LocID " +
                        "LEFT JOIN dbo.PROVINCIAS po ON po.Prov_ID = o.ProvID " +
                        "LEFT JOIN dbo.DESTINO d ON d.Destino_ID = v.DestinoID " +
                        "LEFT JOIN dbo.LOCALIDADES ld ON ld.Loc_ID = d.LocID " +
                        "LEFT JOIN dbo.PROVINCIAS pd ON pd.Prov_ID = d.ProvID " +
                        "LEFT JOIN dbo.CAMIONES cam ON cam.Camion_ID = v.CamionID " +
                        "OUTER APPLY (SELECT TOP (1) Galpon_ID FROM dbo.GALPON ORDER BY Galpon_ID) g " +
                        "LEFT JOIN dbo.GALPON_KM ki ON ki.Galpon_ID = g.Galpon_ID AND ki.Tipo = 'Origen' AND ki.Lugar_ID = v.OrigenID " +
                        "LEFT JOIN dbo.GALPON_KM kv ON kv.Galpon_ID = g.Galpon_ID AND kv.Tipo = 'Destino' AND kv.Lugar_ID = v.DestinoID " +
                        OUTER_APPLY_PROFORMA +
                        "WHERE v.ChoferID = @chofer" + where,
                        P("@chofer", choferVisto.Value), P("@hoy", hoy), P("@desde", desde)).ToList();
                    var hayMas = filas.Count > tope;
                    if (hayMas) filas = filas.Take(tope).ToList();

                    var galpon = EnlacesMapa.DireccionGalpon(db);
                    var viajes = filas.Select(f =>
                    {
                        var dirOrigen = EnlacesMapa.Direccion(f.Origen_Calle, f.Origen_Altura, f.Origen_Localidad, f.Origen_Provincia);
                        var dirDestino = EnlacesMapa.Direccion(f.Destino_Calle, f.Destino_Altura, f.Destino_Localidad, f.Destino_Provincia);
                        var conDirecciones = SinPais(dirOrigen) != "" && SinPais(dirDestino) != "";
                        var estadoViaje = string.IsNullOrEmpty(f.Estado) ? ViajesController.EstadoRegistrado : f.Estado;
                        return new
                        {
                            f.Viaje_ID,
                            f.Fecha_Inicio,
                            f.Fecha_Fin,
                            Estado = estadoViaje,
                            f.Tipo_Cliente,
                            f.Resultado_Entrega,
                            f.Fecha_Entrega,
                            f.Tiene_Evidencia,
                            f.Cliente,
                            Origen = f.Origen.Trim(),
                            Origen_Direccion = SinPais(dirOrigen),
                            Destino = f.Destino.Trim(),
                            Destino_Direccion = SinPais(dirDestino),
                            Maps_Url = conDirecciones ? EnlacesMapa.Recorrido(dirOrigen, dirDestino, galpon, estadoViaje) : "",
                            Camion = f.Camion.Trim(),
                            Camion_Detalle = f.Camion_Detalle,
                            f.Distancia_KM,
                            f.Km_Ida,
                            f.Km_Vuelta,
                            f.Salida_Real,
                            f.Num_Remito,
                            f.Num_de_Carga,
                            f.Num_Transporte,
                            f.EnProforma_Numero,
                            f.EnProforma_Estado
                        };
                    }).ToList();

                    var cantidades = db.Database.SqlQuery<CantidadesRow>(
                        "SELECT ISNULL(SUM(CASE WHEN " + pendiente + " THEN 1 ELSE 0 END), 0) AS Proximos, " +
                        "ISNULL(SUM(CASE WHEN NOT " + pendiente + " AND " + delAnio + " THEN 1 ELSE 0 END), 0) AS Anteriores " +
                        "FROM dbo.VIAJES v LEFT JOIN dbo.CLIENTES c ON c.Cliente_ID = v.ClienteID WHERE v.ChoferID = @chofer",
                        P("@chofer", choferVisto.Value), P("@hoy", hoy), P("@desde", desde)).First();

                    List<int> anios = null;
                    if (anteriores)
                    {
                        anios = db.Database.SqlQuery<int>(
                            "SELECT DISTINCT YEAR(v.Fecha_Inicio) FROM dbo.VIAJES v LEFT JOIN dbo.CLIENTES c ON c.Cliente_ID = v.ClienteID " +
                            "WHERE v.ChoferID = @chofer AND NOT " + pendiente,
                            P("@chofer", choferVisto.Value), P("@hoy", hoy)).ToList();
                        if (!anios.Contains(hoy.Year)) anios.Add(hoy.Year);
                        anios = anios.OrderByDescending(a => a).ToList();
                    }

                    return Ok(new
                    {
                        Vinculado = true, Chofer = nombreChofer, Chofer_ID = choferVisto.Value, Solo_Lectura = soloLectura,
                        Puede_Ver_Todas = sesion.PuedeVerTodas, Hoy = hoy, Galpon = SinPais(galpon),
                        Cantidad_Proximos = cantidades.Proximos, Cantidad_Anteriores = cantidades.Anteriores,
                        Anio = anioPedido, Anios = anios, Hay_Mas = hayMas, Viajes = viajes
                    });
                }
            }
            catch (Exception ex)
            {
                return Error(ex, "No se pudo cargar tu hoja de ruta. Revisá la conexión y probá de nuevo.");
            }
        }

        private static string SinPais(string direccion)
        {
            const string pais = ", Argentina";
            direccion = direccion ?? "";
            if (direccion == "Argentina") return "";
            return direccion.EndsWith(pais, StringComparison.Ordinal) ? direccion.Substring(0, direccion.Length - pais.Length) : direccion;
        }

        public static string MotivoFechaParaIniciar(DateTime inicio, DateTime hoy)
        {
            if (inicio.Date == hoy.Date) return null;
            return "No se puede iniciar el viaje: " + (inicio.Date > hoy.Date ? "es" : "era") + " del " + inicio.ToString("dd/MM/yyyy") +
                ". Si sale hoy, es necesario que administración corrija la fecha y la hora.";
        }

        [HttpPost, Route("Viajes/{id:int}/Iniciar")]
        public async Task<IHttpActionResult> Iniciar(int id, [FromBody] UbicacionDto ubicacion)
        {
            const string porDefecto = "No se pudo iniciar el viaje. Probá de nuevo.";
            try
            {
                SesionRow sesion;
                ViajeDelChoferRow v;
                DateTime hoy;
                using (var db = new SGTLAuditContext(Cn()))
                {
                    sesion = ValidarSesion(db);
                    v = ViajeDelChofer(db, ChoferDe(sesion), id);
                    hoy = db.Database.SqlQuery<DateTime>("SELECT CAST(" + SQL_HOY + " AS datetime)").First();
                }
                if (v == null) return NoEstaEnTuHojaDeRuta();
                if (EsConPlataforma(v.Tipo_Cliente)) return Rechazo("No se puede iniciar el viaje: lo sigue la plataforma del cliente.");
                if (v.Estado == ViajesController.EstadoCancelado) return Rechazo("No se puede iniciar el viaje: está cancelado.");
                if (!string.IsNullOrEmpty(v.Estado) && v.Estado != ViajesController.EstadoRegistrado)
                    return Rechazo("No se puede iniciar el viaje: ya está " + TextoEstado(v.Estado) + ".");
                if (BloqueaPorProforma(v)) return Rechazo("No se puede iniciar el viaje: está en la proforma " + TextoProforma(v) + ".");
                var motivoFecha = MotivoFechaParaIniciar(v.Fecha_Inicio, hoy);
                if (motivoFecha != null) return Rechazo(motivoFecha);

                using (var viajes = ViajesDelSistema())
                {
                    return await Ejecutar(viajes.CambiarEstado(id, new ViajesController.CambioEstadoViajeDto
                    {
                        Estado = ViajesController.EstadoEnViaje,
                        Usuario = sesion.Nombre_Usuario
                    }), porDefecto, () => GuardarSalida(id, ubicacion));
                }
            }
            catch (Exception ex)
            {
                return Error(ex, porDefecto);
            }
        }

        private static void GuardarSalida(int id, UbicacionDto ubicacion)
        {
            bool conLugar = ubicacion != null && ubicacion.Latitud.HasValue && ubicacion.Longitud.HasValue &&
                Math.Abs(ubicacion.Latitud.Value) <= 90 && Math.Abs(ubicacion.Longitud.Value) <= 180;
            using (var db = new SGTLAuditContext(Cn()))
            {
                db.Database.ExecuteSqlCommand(
                    "UPDATE dbo.VIAJES SET Salida_Real = CAST(SYSDATETIMEOFFSET() AT TIME ZONE 'Argentina Standard Time' AS datetime), " +
                    "Salida_Latitud = @latitud, Salida_Longitud = @longitud WHERE Viaje_ID = @id",
                    P("@latitud", conLugar ? ubicacion.Latitud : null),
                    P("@longitud", conLugar ? ubicacion.Longitud : null),
                    P("@id", id));
            }
        }

        [HttpPost, Route("Viajes/{id:int}/Entrega")]
        public async Task<IHttpActionResult> Entrega(int id, [FromBody] EntregaChoferDto body)
        {
            const string porDefecto = "No se pudo registrar la entrega. Probá de nuevo.";
            var resultado = body == null ? null : (body.Resultado_Entrega ?? "").Trim();
            try
            {
                SesionRow sesion;
                ViajeDelChoferRow v;
                DateTime hoy;
                using (var db = new SGTLAuditContext(Cn()))
                {
                    sesion = ValidarSesion(db);
                    v = ViajeDelChofer(db, ChoferDe(sesion), id);
                    hoy = db.Database.SqlQuery<DateTime>("SELECT CAST(" + SQL_HOY + " AS datetime)").First();
                }
                if (v == null) return NoEstaEnTuHojaDeRuta();
                if (string.IsNullOrEmpty(resultado) || Array.IndexOf(ResultadosEntrega, resultado) < 0)
                    return Rechazo("Seleccioná el resultado de la entrega.");
                if (body.Fecha_Entrega == null)
                    return Rechazo("Completá la fecha de entrega.");
                if (EsConPlataforma(v.Tipo_Cliente)) return Rechazo("No se puede registrar la entrega: lo sigue la plataforma del cliente.");
                if (v.Estado == ViajesController.EstadoCancelado) return Rechazo("No se puede registrar la entrega: el viaje está cancelado.");
                if (v.Estado != ViajesController.EstadoEnViaje)
                    return Rechazo(string.IsNullOrEmpty(v.Estado) || v.Estado == ViajesController.EstadoRegistrado
                        ? "No se puede registrar la entrega: el viaje todavía no se inició."
                        : "No se puede registrar la entrega: el viaje ya está " + TextoEstado(v.Estado) + ".");
                if (body.Fecha_Entrega.Value.Date > hoy.Date)
                    return Rechazo("La fecha de entrega no puede ser posterior a hoy.");
                if (BloqueaPorProforma(v)) return Rechazo("No se puede registrar la entrega: el viaje está en la proforma " + TextoProforma(v) + ".");

                using (var viajes = ViajesDelSistema())
                {
                    return await Ejecutar(viajes.CambiarEstado(id, new ViajesController.CambioEstadoViajeDto
                    {
                        Estado = ViajesController.EstadoEntregado,
                        Resultado_Entrega = resultado,
                        Fecha_Entrega = body.Fecha_Entrega.Value.Date,
                        Usuario = sesion.Nombre_Usuario
                    }), porDefecto);
                }
            }
            catch (Exception ex)
            {
                return Error(ex, porDefecto);
            }
        }

        [HttpPost, Route("Viajes/{id:int}/SinCarga")]
        public async Task<IHttpActionResult> SinCarga(int id, [FromBody] SinCargaChoferDto body)
        {
            const string porDefecto = "No se pudo registrar el viaje sin carga. Probá de nuevo.";
            try
            {
                SesionRow sesion;
                ViajeDelChoferRow v;
                DateTime hoy;
                using (var db = new SGTLAuditContext(Cn()))
                {
                    sesion = ValidarSesion(db);
                    v = ViajeDelChofer(db, ChoferDe(sesion), id);
                    hoy = db.Database.SqlQuery<DateTime>("SELECT CAST(" + SQL_HOY + " AS datetime)").First();
                }
                if (v == null) return NoEstaEnTuHojaDeRuta();
                if (EsConPlataforma(v.Tipo_Cliente)) return Rechazo("No se puede registrar sin carga: lo sigue la plataforma del cliente.");
                if (v.Estado != ViajesController.EstadoEnViaje)
                    return Rechazo(string.IsNullOrEmpty(v.Estado) || v.Estado == ViajesController.EstadoRegistrado
                        ? "No se puede registrar sin carga: el viaje todavía no se inició."
                        : "No se puede registrar sin carga: el viaje está " + TextoEstado(v.Estado) + ".");
                if (BloqueaPorProforma(v)) return Rechazo("No se puede registrar sin carga: el viaje está en la proforma " + TextoProforma(v) + ".");

                using (var viajes = ViajesDelSistema())
                {
                    return await Ejecutar(viajes.CambiarEstado(id, new ViajesController.CambioEstadoViajeDto
                    {
                        Estado = ViajesController.EstadoSinCarga,
                        Fecha_Entrega = hoy.Date,
                        Motivo = body == null ? null : body.Observacion,
                        Usuario = sesion.Nombre_Usuario
                    }), porDefecto);
                }
            }
            catch (Exception ex)
            {
                return Error(ex, porDefecto);
            }
        }

        [HttpPost, Route("Viajes/{id:int}/Evidencia")]
        public async Task<IHttpActionResult> SubirEvidencia(int id, [FromBody] EvidenciaChoferDto body)
        {
            const string porDefecto = "No se pudo subir la evidencia. Probá de nuevo.";
            if (body == null || string.IsNullOrWhiteSpace(body.ContenidoBase64))
                return Rechazo("Elegí la foto o el PDF del remito.");
            try
            {
                SesionRow sesion;
                ViajeDelChoferRow v;
                using (var db = new SGTLAuditContext(Cn()))
                {
                    sesion = ValidarSesion(db);
                    v = ViajeDelChofer(db, ChoferDe(sesion), id);
                }
                if (v == null) return NoEstaEnTuHojaDeRuta();
                if (EsConPlataforma(v.Tipo_Cliente))
                    return Rechazo("No se puede subir la evidencia: este viaje lo sigue la plataforma del cliente.");
                if (v.Estado == ViajesController.EstadoFacturado)
                    return Rechazo("No se puede subir la evidencia: el viaje ya está facturado.");
                if (v.Estado == ViajesController.EstadoCancelado)
                    return Rechazo("No se puede subir la evidencia: el viaje está cancelado.");
                if (v.Estado != ViajesController.EstadoEnViaje && v.Estado != ViajesController.EstadoEntregado)
                    return Rechazo("No se puede subir la evidencia: el viaje todavía no se inició.");

                using (var viajes = ViajesDelSistema())
                {
                    return await Ejecutar(viajes.SubirEvidencia(id, new ViajesController.EvidenciaDto
                    {
                        Nombre_Archivo = body.Nombre_Archivo,
                        Content_Type = body.Content_Type,
                        ContenidoBase64 = body.ContenidoBase64,
                        Usuario = sesion.Nombre_Usuario
                    }), porDefecto);
                }
            }
            catch (Exception ex)
            {
                return Error(ex, porDefecto);
            }
        }

        [HttpGet, Route("Viajes/{id:int}/Evidencia")]
        public async Task<IHttpActionResult> VerEvidencia(int id)
        {
            const string porDefecto = "No se pudo abrir la evidencia. Probá de nuevo.";
            try
            {
                ViajeDelChoferRow v;
                using (var db = new SGTLAuditContext(Cn()))
                {
                    var sesion = ValidarSesion(db);
                    v = ViajeParaVer(db, sesion, id);
                }
                if (v == null) return NoEstaEnTuHojaDeRuta();
                if (!v.Tiene_Evidencia) return Content(HttpStatusCode.NotFound, new { message = "El viaje no tiene evidencia cargada." });

                using (var viajes = ViajesDelSistema())
                {
                    var respuesta = viajes.DescargarEvidencia(id);
                    if (respuesta.IsSuccessStatusCode) return ResponseMessage(respuesta);
                    return await Ejecutar(ResponseMessage(respuesta), porDefecto);
                }
            }
            catch (Exception ex)
            {
                return Error(ex, porDefecto);
            }
        }

        private static string TextoEstado(string estado)
        {
            switch (estado)
            {
                case "En_viaje": return "en viaje";
                case "Entregado": return "entregado";
                case "Listo_para_facturar": return "listo para facturar";
                case "Facturado": return "facturado";
                default: return (estado ?? "").Replace('_', ' ').ToLowerInvariant();
            }
        }

        [HttpGet, Route("ChoferesParaVer")]
        public IHttpActionResult ChoferesParaVer()
        {
            try
            {
                using (var db = new SGTLAuditContext(Cn()))
                {
                    var sesion = ValidarSesion(db);
                    if (!sesion.PuedeVerTodas) throw new AccesoDenegadoException("No tenés permiso para ver la hoja de ruta de otro chofer.");
                    return Ok(db.Database.SqlQuery<ChoferParaVerRow>(
                        "SELECT Chofer_ID, ISNULL(Nombre,'') AS Nombre, ISNULL(Apellido,'') AS Apellido, ISNULL(DNI,'') AS DNI, ISNULL(EstadoChofer,'') AS EstadoChofer " +
                        "FROM dbo.CHOFERES WHERE ISNULL(EstadoChofer,'') <> 'Eliminado' ORDER BY Apellido, Nombre").ToList());
                }
            }
            catch (Exception ex)
            {
                return Error(ex, "No se pudieron cargar los choferes. Revisá la conexión y probá de nuevo.");
            }
        }
    }
}
