using System;
using System.Collections.Generic;
using System.Data.Entity;
using System.Data.SqlClient;
using System.Diagnostics;
using System.Globalization;
using System.Linq;
using System.Net;
using System.Text.RegularExpressions;
using System.Web.Http;
using WebApi_TransporteSanchez.Proformas;
using WebApi_TransporteSanchez.Tarifas;

namespace WebApi_TransporteSanchez.Controllers
{
    [RoutePrefix("api/Proformas")]
    public class ProformasController : ApiController
    {
        public class DetalleLineaDto
        {
            public int? Detalle_ID { get; set; }
            public int? Orden { get; set; }
            public string Codigo { get; set; }
            public string Concepto { get; set; }
            public string Descripcion { get; set; }
            public decimal Cantidad { get; set; }
            public string Unidad { get; set; }
            public decimal PrecioUnitario { get; set; }
            public decimal DescuentoPct { get; set; }
            public decimal IvaPct { get; set; }
            public decimal Subtotal { get; set; }
            public string Resultado_Entrega { get; set; }
        }

        public class ProformaDto
        {
            public int Proforma_ID { get; set; }
            public string Numero { get; set; }
            public string Estado { get; set; }
            public string Moneda { get; set; }
            public string Sucursal { get; set; }
            public DateTime? FechaEmision { get; set; }
            public DateTime? FechaVencimiento { get; set; }
            public DateTime? FechaDesde { get; set; }
            public DateTime? FechaHasta { get; set; }
            public int? ClienteID { get; set; }
            public string Cli_RazonSocial { get; set; }
            public string Cli_NombreComercial { get; set; }
            public string Cli_CUIT { get; set; }
            public string Cli_CondIVA { get; set; }
            public string Cli_Direccion { get; set; }
            public string Cli_Ciudad { get; set; }
            public string Cli_Provincia { get; set; }
            public string Cli_CP { get; set; }
            public string Cli_Telefono { get; set; }
            public string Cli_Email { get; set; }
            public string Cli_Contacto { get; set; }
            public string TipoServicio { get; set; }
            public string Origen { get; set; }
            public string Destino { get; set; }
            public DateTime? FechaCarga { get; set; }
            public DateTime? FechaEntrega { get; set; }
            public string TipoCarga { get; set; }
            public string Peso { get; set; }
            public string Volumen { get; set; }
            public string Bultos { get; set; }
            public string VehiculoRequerido { get; set; }
            public string ObsLogisticas { get; set; }
            public string FormaPago { get; set; }
            public string PlazoPago { get; set; }
            public string Validez { get; set; }
            public string TiempoServicio { get; set; }
            public string ObsComerciales { get; set; }
            public string CondParticulares { get; set; }
            public string Observaciones { get; set; }
            public decimal Subtotal { get; set; }
            public decimal Descuentos { get; set; }
            public decimal SubtotalNeto { get; set; }
            public decimal IVA { get; set; }
            public decimal OtrosImpuestos { get; set; }
            public decimal TotalGeneral { get; set; }
            public string Usu_Alta { get; set; }
            public string Usu_Modi { get; set; }
            public DateTime? Fecha_Alta { get; set; }
            public List<DetalleLineaDto> Detalle { get; set; }
        }

        public class CambioEstadoDto { public string Estado { get; set; } public string Usuario { get; set; } }
        public class UsuarioDto { public string Usuario { get; set; } }

        private static string Cn() { return ConnectionStringHelper.GetConnectionString("SGTLEntities"); }
        private static SqlParameter P(string n, object v) { return new SqlParameter(n, v ?? DBNull.Value); }
        private static decimal Redondear(decimal v) { return decimal.Round(v, 2, MidpointRounding.AwayFromZero); }

        private const string PROFORMA_DE_PLATAFORMA = "Es una proforma de plataforma: se maneja desde el bloque del Excel de la plataforma.";

        private static void ComputarTotales(ProformaDto p)
        {
            decimal subtotal = 0, descuentos = 0, iva = 0;
            if (p.Detalle == null) p.Detalle = new List<DetalleLineaDto>();
            foreach (var l in p.Detalle)
            {
                decimal baseLinea = l.Cantidad * l.PrecioUnitario;
                decimal descLinea = baseLinea * (l.DescuentoPct / 100m);
                decimal netoLinea = baseLinea - descLinea;
                l.Subtotal = Redondear(netoLinea);
                subtotal += baseLinea; descuentos += descLinea; iva += netoLinea * (l.IvaPct / 100m);
            }
            p.Subtotal = Redondear(subtotal);
            p.Descuentos = Redondear(descuentos);
            p.SubtotalNeto = Redondear(subtotal - descuentos);
            p.IVA = Redondear(iva);
            if (p.OtrosImpuestos < 0) p.OtrosImpuestos = 0;
            p.TotalGeneral = Redondear(p.SubtotalNeto + p.IVA + p.OtrosImpuestos);
        }
        private static List<SqlParameter> ParamsNegocio(ProformaDto p)
        {
            return new List<SqlParameter>
            {
                P("@cliente", (object)p.ClienteID), P("@moneda", string.IsNullOrWhiteSpace(p.Moneda) ? "ARS" : p.Moneda),
                P("@sucursal", p.Sucursal), P("@femision", (object)p.FechaEmision), P("@fvto", (object)p.FechaVencimiento),
                P("@tiposervicio", p.TipoServicio), P("@origen", p.Origen), P("@destino", p.Destino),
                P("@fcarga", (object)p.FechaCarga), P("@fentrega", (object)p.FechaEntrega), P("@tipocarga", p.TipoCarga),
                P("@peso", p.Peso), P("@volumen", p.Volumen), P("@bultos", p.Bultos),
                P("@vehiculo", p.VehiculoRequerido), P("@obslog", p.ObsLogisticas),
                P("@formapago", p.FormaPago), P("@plazopago", p.PlazoPago), P("@validez", p.Validez),
                P("@tiemposervicio", p.TiempoServicio), P("@obscom", p.ObsComerciales), P("@condpart", p.CondParticulares),
                P("@observaciones", p.Observaciones),
                P("@subtotal", p.Subtotal), P("@descuentos", p.Descuentos), P("@neto", p.SubtotalNeto),
                P("@iva", p.IVA), P("@otros", p.OtrosImpuestos), P("@total", p.TotalGeneral),
                P("@cantviajes", (p.Detalle != null ? p.Detalle.Count : 0).ToString()),
                P("@fdesde", p.FechaDesde ?? DateTime.Today), P("@fhasta", p.FechaHasta ?? p.FechaDesde ?? DateTime.Today)
            };
        }

        private const string COLS =
            "ClienteID,Moneda,Sucursal,FechaEmision,FechaVencimiento," +
            "TipoServicio,Origen,Destino,FechaCarga,FechaEntrega,TipoCarga,Peso,Volumen,Bultos,VehiculoRequerido,ObsLogisticas," +
            "FormaPago,PlazoPago,Validez,TiempoServicio,ObsComerciales,CondParticulares,Observaciones," +
            "Subtotal,Descuentos,SubtotalNeto,IVA,OtrosImpuestos,TotalGeneral,ImporteTotal," +
            "CantidadViajes,FechaDesde,FechaHasta";

        private const string VALS =
            "@cliente,@moneda,@sucursal,@femision,@fvto," +
            "@tiposervicio,@origen,@destino,@fcarga,@fentrega,@tipocarga,@peso,@volumen,@bultos,@vehiculo,@obslog," +
            "@formapago,@plazopago,@validez,@tiemposervicio,@obscom,@condpart,@observaciones," +
            "@subtotal,@descuentos,@neto,@iva,@otros,@total,@total," +
            "@cantviajes,@fdesde,@fhasta";

        private const string SETS =
            "ClienteID=@cliente,Moneda=@moneda,Sucursal=@sucursal,FechaEmision=@femision,FechaVencimiento=@fvto," +
            "TipoServicio=@tiposervicio,Origen=@origen,Destino=@destino,FechaCarga=@fcarga,FechaEntrega=@fentrega,TipoCarga=@tipocarga,Peso=@peso,Volumen=@volumen,Bultos=@bultos,VehiculoRequerido=@vehiculo,ObsLogisticas=@obslog," +
            "FormaPago=@formapago,PlazoPago=@plazopago,Validez=@validez,TiempoServicio=@tiemposervicio,ObsComerciales=@obscom,CondParticulares=@condpart,Observaciones=@observaciones," +
            "Subtotal=@subtotal,Descuentos=@descuentos,SubtotalNeto=@neto,IVA=@iva,OtrosImpuestos=@otros,TotalGeneral=@total,ImporteTotal=@total," +
            "CantidadViajes=@cantviajes,FechaDesde=@fdesde,FechaHasta=@fhasta";

        private const string SELECT_HEADER =
            "SELECT Proforma_ID,Numero,Estado,Moneda,Sucursal,FechaEmision,FechaVencimiento,ClienteID," +
            "Cli_RazonSocial,Cli_NombreComercial,Cli_CUIT,Cli_CondIVA,Cli_Direccion,Cli_Ciudad,Cli_Provincia,Cli_CP,Cli_Telefono,Cli_Email,Cli_Contacto," +
            "TipoServicio,Origen,Destino,FechaCarga,FechaEntrega,TipoCarga,Peso,Volumen,Bultos,VehiculoRequerido,ObsLogisticas," +
            "FormaPago,PlazoPago,Validez,TiempoServicio,ObsComerciales,CondParticulares,Observaciones," +
            "ISNULL(Subtotal,0) AS Subtotal,ISNULL(Descuentos,0) AS Descuentos,ISNULL(SubtotalNeto,0) AS SubtotalNeto," +
            "ISNULL(IVA,0) AS IVA,ISNULL(OtrosImpuestos,0) AS OtrosImpuestos,ISNULL(TotalGeneral,ISNULL(ImporteTotal,0)) AS TotalGeneral," +
            "FechaDesde,FechaHasta,Usu_Alta,Usu_Modi,Fecha_Alta FROM PROFORMAS ";

        private static void InsertarDetalle(DbContext db, int pid, List<DetalleLineaDto> lineas)
        {
            db.Database.ExecuteSqlCommand("DELETE FROM PROFORMA_DETALLE WHERE Proforma_ID=@pid", P("@pid", pid));
            int orden = 1;
            foreach (var l in (lineas ?? new List<DetalleLineaDto>()))
            {
                db.Database.ExecuteSqlCommand(
                    "INSERT INTO PROFORMA_DETALLE (Proforma_ID,Orden,Codigo,Concepto,Descripcion,Cantidad,Unidad,PrecioUnitario,DescuentoPct,IvaPct,Subtotal) " +
                    "VALUES (@pid,@orden,@codigo,@concepto,@desc,@cant,@unidad,@precio,@descpct,@ivapct,@subtotal)",
                    P("@pid", pid), P("@orden", l.Orden ?? orden), P("@codigo", l.Codigo), P("@concepto", l.Concepto),
                    P("@desc", l.Descripcion), P("@cant", l.Cantidad), P("@unidad", l.Unidad), P("@precio", l.PrecioUnitario),
                    P("@descpct", l.DescuentoPct), P("@ivapct", l.IvaPct), P("@subtotal", l.Subtotal));
                orden++;
            }
        }

        private static void Auditar(DbContext db, string usuario, string accion, int id, string ant, string nue)
        {
            try
            {
                db.Database.ExecuteSqlCommand(
                    "INSERT INTO AUDITORIA (Fecha,Usuario,Accion,Entidad,Clave,Valores_Anteriores,Valores_Nuevos,Origen) " +
                    "VALUES (GETDATE(),@u,@a,'PROFORMAS',@k,@ant,@nue,NULL)",
                    P("@u", usuario), P("@a", accion), P("@k", "Proforma_ID=" + id), P("@ant", ant), P("@nue", nue));
            }
            catch { }
        }

        [HttpGet]
        [Route("")]
        public IHttpActionResult Listar([FromUri] ConsultaProformas.Filtro filtro)
        {
            try
            {
                using (var db = new DbContext(Cn()))
                {
                    var pagina = ConsultaProformas.Buscar(db, filtro ?? new ConsultaProformas.Filtro());
                    return Ok(new { items = pagina.Proformas, total = pagina.Total, totalPages = pagina.Paginas });
                }
            }
            catch (Exception ex)
            {
                Trace.TraceError("Proformas: {0}", ex.Message);
                return Content(HttpStatusCode.InternalServerError, new { error = "No se pudieron consultar las proformas." });
            }
        }

        [HttpGet]
        [Route("{id:int}")]
        public IHttpActionResult Obtener(int id)
        {
            try
            {
                using (var db = new DbContext(Cn()))
                {
                    DatosClienteProforma.ActualizarProforma(db, id);
                    var dto = db.Database.SqlQuery<ProformaDto>(SELECT_HEADER + " WHERE Proforma_ID=@id", P("@id", id)).FirstOrDefault();
                    if (dto == null) return NotFound();
                    dto.Detalle = LeerDetalle(db, id);
                    return Ok(dto);
                }
            }
            catch (Exception ex)
            {
                return Content(HttpStatusCode.InternalServerError, new { error = "Error al obtener la proforma.", detalle = ex.InnerException?.Message ?? ex.Message });
            }
        }

        private static List<DetalleLineaDto> LeerDetalle(DbContext db, int id)
        {
            return db.Database.SqlQuery<DetalleLineaDto>(
                "SELECT d.Detalle_ID,d.Orden,d.Codigo,d.Concepto,d.Descripcion,ISNULL(d.Cantidad,0) AS Cantidad,d.Unidad," +
                "ISNULL(d.PrecioUnitario,0) AS PrecioUnitario,ISNULL(d.DescuentoPct,0) AS DescuentoPct,ISNULL(d.IvaPct,0) AS IvaPct,ISNULL(d.Subtotal,0) AS Subtotal,v.Resultado_Entrega " +
                "FROM PROFORMA_DETALLE d LEFT JOIN VIAJES v ON LTRIM(RTRIM(d.Codigo)) = CONCAT('V', v.Viaje_ID) WHERE d.Proforma_ID=@id ORDER BY d.Orden", P("@id", id)).ToList();
        }

        [HttpPost]
        [Route("")]
        public IHttpActionResult Crear([FromBody] ProformaDto p)
        {
            if (p == null) return BadRequest("Datos invalidos.");
            var error = ErrorDeDatos(p);
            if (error != null) return Content(HttpStatusCode.BadRequest, new { error });
            try
            {
                ComputarTotales(p);
                using (var db = new DbContext(Cn()))
                using (var transaccion = db.Database.BeginTransaction())
                {
                    var tipoCliente = db.Database.SqlQuery<string>("SELECT Tipo_Cliente FROM CLIENTES WHERE Cliente_ID=@c", P("@c", p.ClienteID)).FirstOrDefault();
                    if (tipoCliente == ClientesController.TipoConPlataforma)
                        return Content(HttpStatusCode.BadRequest, new { error = "Este cliente trabaja con una plataforma: la proforma se arma con el Excel de la plataforma." });
                    var usuario = string.IsNullOrWhiteSpace(p.Usu_Alta) ? "sistema" : p.Usu_Alta;
                    var viajes = ViajesDeLineas(p.Detalle);
                    error = ErrorDeReserva(db, 0, p.ClienteID.Value, usuario, viajes);
                    if (error != null) return Content(HttpStatusCode.Conflict, new { error });

                    var ps = ParamsNegocio(p);
                    ps.Add(P("@usualta", usuario));
                    string sql = "INSERT INTO PROFORMAS (" + COLS + ",Estado,FechaCreacion,Usu_Alta,Fecha_Alta) " +
                                 "OUTPUT INSERTED.Proforma_ID VALUES (" + VALS + ",'Borrador',GETDATE(),@usualta,GETDATE())";
                    int nuevoId = db.Database.SqlQuery<int>(sql, ps.ToArray()).First();
                    InsertarDetalle(db, nuevoId, p.Detalle);
                    ReservarViajes(db, nuevoId, usuario, viajes);
                    DatosClienteProforma.ActualizarProforma(db, nuevoId);
                    Auditar(db, p.Usu_Alta, "INSERT", nuevoId, null, "Alta de proforma (Borrador)");
                    transaccion.Commit();
                    return Ok(new { Proforma_ID = nuevoId, Message = "Borrador guardado." });
                }
            }
            catch (Exception ex)
            {
                return Content(HttpStatusCode.InternalServerError, new { error = "Error al crear la proforma.", detalle = ex.InnerException?.Message ?? ex.Message });
            }
        }

        [HttpPut]
        [Route("{id:int}")]
        public IHttpActionResult Editar(int id, [FromBody] ProformaDto p)
        {
            if (p == null) return BadRequest("Datos invalidos.");
            var error = ErrorDeDatos(p);
            if (error != null) return Content(HttpStatusCode.BadRequest, new { error });
            try
            {
                ComputarTotales(p);
                using (var db = new DbContext(Cn()))
                using (var transaccion = db.Database.BeginTransaction())
                {
                    var h = LeerCabecera(db, id);
                    if (h == null) return NotFound();
                    if (h.Tipo_Proforma == "Plataforma") return Content(HttpStatusCode.BadRequest, new { error = PROFORMA_DE_PLATAFORMA });
                    if (h.Estado != "Borrador") return Content(HttpStatusCode.BadRequest, new { error = "Solo se pueden editar proformas en estado Borrador." });
                    var usuario = string.IsNullOrWhiteSpace(p.Usu_Modi) ? "sistema" : p.Usu_Modi;
                    var viajes = ViajesDeLineas(p.Detalle);
                    error = ErrorDeReserva(db, id, p.ClienteID.Value, usuario, viajes);
                    if (error != null) return Content(HttpStatusCode.Conflict, new { error });

                    var ps = ParamsNegocio(p);
                    ps.Add(P("@usumodi", usuario));
                    ps.Add(P("@id", id));
                    db.Database.ExecuteSqlCommand("UPDATE PROFORMAS SET " + SETS + ",Usu_Modi=@usumodi,Fecha_Modi=GETDATE() WHERE Proforma_ID=@id", ps.ToArray());
                    InsertarDetalle(db, id, p.Detalle);
                    ReservarViajes(db, id, usuario, viajes);
                    DatosClienteProforma.ActualizarProforma(db, id);
                    Auditar(db, p.Usu_Modi, "UPDATE", id, null, "Edicion de proforma (Borrador)");
                    transaccion.Commit();
                    return Ok(new { Message = "Proforma actualizada." });
                }
            }
            catch (Exception ex)
            {
                return Content(HttpStatusCode.InternalServerError, new { error = "Error al editar la proforma.", detalle = ex.InnerException?.Message ?? ex.Message });
            }
        }

        private static string ErrorDeDatos(ProformaDto p)
        {
            if (!p.ClienteID.HasValue || p.ClienteID.Value <= 0) return "Seleccioná el cliente.";
            if (p.Detalle != null && p.Detalle.Any(l => l == null || string.IsNullOrWhiteSpace(l.Concepto))) return "Completá el concepto de cada línea de la proforma.";
            return null;
        }

        private static readonly Regex CodigoViaje = new Regex(@"^V([1-9][0-9]{0,8})$", RegexOptions.IgnoreCase);

        private static List<int> ViajesDeLineas(List<DetalleLineaDto> lineas)
        {
            return (lineas ?? new List<DetalleLineaDto>())
                .Select(l => CodigoViaje.Match((l.Codigo ?? "").Trim()))
                .Where(m => m.Success)
                .Select(m => int.Parse(m.Groups[1].Value))
                .ToList();
        }

        private const string OTRA_PROFORMA = @"
(SELECT TOP (1) p.Proforma_ID FROM dbo.PROFORMAS p
 WHERE p.Proforma_ID <> @proforma AND p.Estado <> 'Anulada'
   AND (EXISTS (SELECT 1 FROM dbo.PROFORMAS_VIAJES pv WHERE pv.ProformaID = p.Proforma_ID AND pv.ViajeID = v.Viaje_ID)
     OR EXISTS (SELECT 1 FROM dbo.PROFORMA_DETALLE d WHERE d.Proforma_ID = p.Proforma_ID AND LTRIM(RTRIM(d.Codigo)) = CONCAT('V', v.Viaje_ID))))";

        private class ViajeParaReservar { public int Viaje_ID { get; set; } public int ClienteID { get; set; } public string Estado { get; set; } public int? OtraProforma { get; set; } }

        private static string ErrorDeReserva(DbContext db, int proformaId, int clienteId, string usuario, List<int> viajeIds)
        {
            if (viajeIds.Count == 0) return null;
            if (viajeIds.Distinct().Count() != viajeIds.Count) return "Un mismo viaje no puede incluirse más de una vez en la Proforma.";
            if (db.Database.SqlQuery<int>("SELECT COUNT(*) FROM dbo.USUARIOS WHERE Nombre_Usuario=@u AND EstadoUsuario='Activo'", P("@u", usuario)).First() == 0)
                return "El usuario activo no es válido para reservar viajes en la Proforma.";
            var viajes = db.Database.SqlQuery<ViajeParaReservar>(
                "SELECT v.Viaje_ID, v.ClienteID, v.Estado, " + OTRA_PROFORMA + " AS OtraProforma FROM dbo.VIAJES v WHERE v.Viaje_ID IN (" + string.Join(",", viajeIds) + ")",
                P("@proforma", proformaId)).ToDictionary(v => v.Viaje_ID);
            foreach (var id in viajeIds)
            {
                ViajeParaReservar v;
                if (!viajes.TryGetValue(id, out v)) return "El viaje #" + id + " ya no existe.";
                if (v.ClienteID != clienteId) return "El viaje #" + id + " pertenece a otro cliente.";
                if (v.Estado == "Cancelado") return "El viaje #" + id + " está cancelado: no se puede incluir en la proforma.";
                if (v.OtraProforma.HasValue) return "El viaje #" + id + " ya está incluido en la Proforma #" + v.OtraProforma + ". Eliminá esa Proforma antes de volver a utilizarlo.";
            }
            return null;
        }

        private static void ReservarViajes(DbContext db, int proformaId, string usuario, List<int> viajeIds)
        {
            db.Database.ExecuteSqlCommand("DELETE FROM dbo.PROFORMAS_VIAJES WHERE ProformaID=@proforma", P("@proforma", proformaId));
            if (viajeIds.Count == 0) return;
            db.Database.ExecuteSqlCommand(@"
INSERT dbo.PROFORMAS_VIAJES (ProformaID, ViajeID, UsuarioAltaID)
SELECT @proforma, Viaje_ID, (SELECT TOP (1) Usuario_ID FROM dbo.USUARIOS WHERE Nombre_Usuario = @usuario AND EstadoUsuario = 'Activo')
FROM dbo.VIAJES WHERE Viaje_ID IN (" + string.Join(",", viajeIds) + ")", P("@proforma", proformaId), P("@usuario", usuario));
        }

        private static GenChk LeerCabecera(DbContext db, int id)
        {
            return db.Database.SqlQuery<GenChk>(
                "SELECT Estado, ClienteID, ISNULL(TotalGeneral,0) AS Total, ISNULL(Tipo_Proforma,'Propia') AS Tipo_Proforma FROM PROFORMAS WHERE Proforma_ID=@id", P("@id", id)).FirstOrDefault();
        }

        [HttpPost]
        [Route("{id:int}/Generar")]
        public IHttpActionResult Generar(int id, [FromBody] UsuarioDto body)
        {
            try
            {
                using (var db = new DbContext(Cn()))
                {
                    var h = LeerCabecera(db, id);
                    if (h == null) return NotFound();
                    if (h.Tipo_Proforma == "Plataforma") return Content(HttpStatusCode.BadRequest, new { error = PROFORMA_DE_PLATAFORMA });
                    if (h.Estado != "Borrador") return Content(HttpStatusCode.BadRequest, new { error = "Solo se genera desde Borrador." });

                    var errores = new List<string>();
                    if (!h.ClienteID.HasValue || h.ClienteID.Value <= 0) errores.Add("Falta el cliente.");
                    int lineas = db.Database.SqlQuery<int>("SELECT COUNT(*) FROM PROFORMA_DETALLE WHERE Proforma_ID=@id", P("@id", id)).First();
                    if (lineas == 0) errores.Add("Debe tener al menos un concepto.");
                    if (FaltaConcepto(db, id)) errores.Add("Completá el concepto de cada línea de la proforma.");
                    if (h.Total <= 0) errores.Add("El total debe ser mayor a cero.");
                    var viajes = ViajesDeProforma(db, id);
                    ErrorDeViajes(errores, viajes.Where(v => v.Estado == "Facturado"), "Viaje(s) ya facturado(s) en otra proforma: {0}. Quitá esas líneas.");
                    ErrorDeViajes(errores, viajes.Where(v => !v.ConPlataforma && !new[] { "Entregado", "Sin_carga", "Facturado" }.Contains(v.Estado)),
                        "Viaje(s) de cliente directo que todavía no están Entregados: {0}.");
                    ErrorDeViajes(errores, viajes.Where(v => v.ConPlataforma && v.SinNumeros), "Viaje(s) sin número de remito o de transporte SAP: {0}.");
                    if (errores.Count > 0) return Content(HttpStatusCode.BadRequest, new { errores });

                    DatosClienteProforma.ActualizarProforma(db, id);
                    int n = db.Database.SqlQuery<int>("SELECT NEXT VALUE FOR dbo.SEQ_PROFORMA").First();
                    string numero = "PF-" + n.ToString("D8");
                    string usu = body != null ? body.Usuario : null;
                    db.Database.ExecuteSqlCommand(
                        "UPDATE PROFORMAS SET Numero=@num, Estado='Generada', FechaEmision=ISNULL(FechaEmision,GETDATE()), Usu_Modi=@u, Fecha_Modi=GETDATE() WHERE Proforma_ID=@id",
                        P("@num", numero), P("@u", usu), P("@id", id));
                    Auditar(db, usu, "GENERAR", id, "Estado=Borrador", "Estado=Generada; Numero=" + numero);
                    return Ok(new { Proforma_ID = id, Numero = numero, Estado = "Generada", Message = "Proforma generada." });
                }
            }
            catch (Exception ex)
            {
                return Content(HttpStatusCode.InternalServerError, new { error = "Error al generar la proforma.", detalle = ex.InnerException?.Message ?? ex.Message });
            }
        }

        private class GenChk { public string Estado { get; set; } public int? ClienteID { get; set; } public decimal Total { get; set; } public string Tipo_Proforma { get; set; } }

        private class ViajeDeProforma { public int Viaje_ID { get; set; } public string Estado { get; set; } public bool ConPlataforma { get; set; } public bool SinNumeros { get; set; } }

        private static List<ViajeDeProforma> ViajesDeProforma(DbContext db, int id)
        {
            return db.Database.SqlQuery<ViajeDeProforma>(@"
SELECT v.Viaje_ID, v.Estado,
       CAST(CASE WHEN c.Tipo_Cliente = 'Con_plataforma' THEN 1 ELSE 0 END AS bit) AS ConPlataforma,
       CAST(CASE WHEN LTRIM(RTRIM(ISNULL(v.Num_Remito, ''))) = '' OR LTRIM(RTRIM(ISNULL(v.Num_Transporte, ''))) = '' THEN 1 ELSE 0 END AS bit) AS SinNumeros
FROM dbo.PROFORMA_DETALLE d
JOIN dbo.VIAJES v ON LTRIM(RTRIM(d.Codigo)) = CONCAT('V', v.Viaje_ID)
JOIN dbo.CLIENTES c ON c.Cliente_ID = v.ClienteID
WHERE d.Proforma_ID = @id", P("@id", id)).ToList();
        }

        private static void ErrorDeViajes(List<string> errores, IEnumerable<ViajeDeProforma> viajes, string texto)
        {
            var lista = string.Join(", ", viajes.Select(v => "#" + v.Viaje_ID));
            if (lista != "") errores.Add(string.Format(texto, lista));
        }

        private static bool FaltaConcepto(DbContext db, int id)
        {
            return db.Database.SqlQuery<int>(
                "SELECT COUNT(*) FROM PROFORMA_DETALLE WHERE Proforma_ID=@id AND LTRIM(RTRIM(ISNULL(Concepto,'')))=''", P("@id", id)).First() > 0;
        }

        [HttpPost]
        [Route("{id:int}/Estado")]
        public IHttpActionResult CambiarEstado(int id, [FromBody] CambioEstadoDto body)
        {
            if (body == null || string.IsNullOrWhiteSpace(body.Estado)) return BadRequest("Falta el estado.");
            try
            {
                using (var db = new DbContext(Cn()))
                {
                    var est = db.Database.SqlQuery<string>("SELECT Estado FROM PROFORMAS WHERE Proforma_ID=@id", P("@id", id)).FirstOrDefault();
                    if (est == null) return NotFound();
                    if (est != "Generada" || body.Estado.Trim() != "Aceptada")
                        return Content(HttpStatusCode.BadRequest, new { error = "Transicion no permitida: " + est + " -> " + body.Estado });
                    if (FaltaConcepto(db, id))
                        return Content(HttpStatusCode.BadRequest, new { error = "Completá el concepto de cada línea de la proforma antes de aceptarla." });
                    db.Database.ExecuteSqlCommand("UPDATE PROFORMAS SET Estado=@e, Usu_Modi=@u, Fecha_Modi=GETDATE() WHERE Proforma_ID=@id",
                        P("@e", body.Estado.Trim()), P("@u", body.Usuario), P("@id", id));
                    Auditar(db, body.Usuario, "ESTADO", id, "Estado=" + est, "Estado=" + body.Estado.Trim());
                    return Ok(new { Proforma_ID = id, Estado = body.Estado.Trim(), Message = "Estado actualizado." });
                }
            }
            catch (Exception ex)
            {
                return Content(HttpStatusCode.InternalServerError, new { error = "Error al cambiar el estado.", detalle = ex.InnerException?.Message ?? ex.Message });
            }
        }

        [HttpDelete]
        [Route("{id:int}")]
        public IHttpActionResult Eliminar(int id, [FromBody] UsuarioDto body)
        {
            try
            {
                using (var db = new DbContext(Cn()))
                using (var transaccion = db.Database.BeginTransaction())
                {
                    var est = db.Database.SqlQuery<string>("SELECT Estado FROM PROFORMAS WITH (UPDLOCK) WHERE Proforma_ID=@id", P("@id", id)).FirstOrDefault();
                    if (est == null) return NotFound();
                    if (est != "Borrador") return Content(HttpStatusCode.BadRequest, new { error = "Solo se pueden eliminar borradores. Una proforma generada se anula." });
                    db.Database.ExecuteSqlCommand(
                        "DELETE FROM PROFORMAS_VIAJES WHERE ProformaID=@id; DELETE FROM PROFORMA_DETALLE WHERE Proforma_ID=@id; DELETE FROM PROFORMAS WHERE Proforma_ID=@id",
                        P("@id", id));
                    Auditar(db, body != null ? body.Usuario : null, "DELETE", id, "Estado=Borrador", "Proforma eliminada y viajes liberados");
                    transaccion.Commit();
                    return Ok(new { Message = "Proforma eliminada." });
                }
            }
            catch (Exception ex)
            {
                return Content(HttpStatusCode.InternalServerError, new { error = "Error al eliminar la proforma.", detalle = ex.InnerException?.Message ?? ex.Message });
            }
        }

        [HttpPost]
        [Route("{id:int}/Anular")]
        public IHttpActionResult Anular(int id, [FromBody] UsuarioDto body)
        {
            try
            {
                using (var db = new DbContext(Cn()))
                using (var transaccion = db.Database.BeginTransaction())
                {
                    var est = db.Database.SqlQuery<string>("SELECT Estado FROM PROFORMAS WITH (UPDLOCK) WHERE Proforma_ID=@id", P("@id", id)).FirstOrDefault();
                    if (est == null) return NotFound();
                    if (est == "Facturada") return Content(HttpStatusCode.Conflict, new { error = "La proforma tiene un comprobante vinculado. Para anularlo, emití una nota de crédito cancelatoria." });
                    if (est == "Borrador") return Content(HttpStatusCode.BadRequest, new { error = "Un borrador no se anula: eliminalo." });
                    if (est != "Generada" && est != "Aceptada") return Content(HttpStatusCode.BadRequest, new { error = "La proforma ya está " + est.ToLower() + "." });
                    var usuario = body != null ? body.Usuario : null;
                    db.Database.ExecuteSqlCommand("DELETE FROM PROFORMAS_VIAJES WHERE ProformaID=@id", P("@id", id));
                    db.Database.ExecuteSqlCommand("UPDATE PROFORMAS SET Estado='Anulada', Usu_Modi=@u, Fecha_Modi=GETDATE() WHERE Proforma_ID=@id",
                        P("@u", usuario), P("@id", id));
                    int recalculados = TarifarioRevisar.AlAnularProforma(db, id, usuario).Count;
                    Auditar(db, usuario, "ANULAR", id, "Estado=" + est, "Estado=Anulada");
                    transaccion.Commit();
                    return Ok(new { Message = "Proforma anulada. Sus viajes quedaron disponibles para otra proforma." +
                        (recalculados == 0 ? "" : recalculados == 1 ? " Se recalculó 1 viaje con la tarifa corregida." : " Se recalcularon " + recalculados + " viajes con la tarifa corregida.") });
                }
            }
            catch (Exception ex)
            {
                return Content(HttpStatusCode.InternalServerError, new { error = "Error al anular la proforma.", detalle = ex.InnerException?.Message ?? ex.Message });
            }
        }

        [HttpPost]
        [Route("{id:int}/Duplicar")]
        public IHttpActionResult Duplicar(int id, [FromBody] UsuarioDto body)
        {
            try
            {
                using (var db = new DbContext(Cn()))
                {
                    var o = db.Database.SqlQuery<ProformaDto>(SELECT_HEADER + " WHERE Proforma_ID=@id", P("@id", id)).FirstOrDefault();
                    if (o == null) return NotFound();
                    o.Detalle = LeerDetalle(db, id);
                    foreach (var l in o.Detalle) l.Detalle_ID = null;
                    o.Usu_Alta = body != null ? body.Usuario : o.Usu_Alta;
                    ComputarTotales(o);

                    var ps = ParamsNegocio(o);
                    ps.Add(P("@usualta", string.IsNullOrWhiteSpace(o.Usu_Alta) ? "sistema" : o.Usu_Alta));
                    string sql = "INSERT INTO PROFORMAS (" + COLS + ",Estado,FechaCreacion,Usu_Alta,Fecha_Alta) " +
                                 "OUTPUT INSERTED.Proforma_ID VALUES (" + VALS + ",'Borrador',GETDATE(),@usualta,GETDATE())";
                    int nuevoId = db.Database.SqlQuery<int>(sql, ps.ToArray()).First();
                    InsertarDetalle(db, nuevoId, o.Detalle);
                    DatosClienteProforma.ActualizarProforma(db, nuevoId);
                    Auditar(db, o.Usu_Alta, "DUPLICAR", nuevoId, "Origen Proforma_ID=" + id, "Alta de proforma duplicada (Borrador)");
                    return Ok(new { Proforma_ID = nuevoId, Message = "Proforma duplicada como borrador." });
                }
            }
            catch (Exception ex)
            {
                return Content(HttpStatusCode.InternalServerError, new { error = "Error al duplicar la proforma.", detalle = ex.InnerException?.Message ?? ex.Message });
            }
        }

        private class ViajeParaTraer
        {
            public int Viaje_ID { get; set; }
            public DateTime Fecha_Inicio { get; set; }
            public string Origen { get; set; }
            public string Destino { get; set; }
            public string Num_Remito { get; set; }
            public string Num_de_Carga { get; set; }
            public string Num_Transporte { get; set; }
            public string Estado { get; set; }
            public string Resultado_Entrega { get; set; }
            public bool Tiene_Evidencia { get; set; }
            public int? OtraProforma { get; set; }
        }

        [HttpGet]
        [Route("PrellenarViajes")]
        public IHttpActionResult PrellenarViajes(int clienteId, string desde, string hasta, int proformaId = 0)
        {
            DateTime d1, d2;
            if (!DateTime.TryParse(desde, CultureInfo.InvariantCulture, DateTimeStyles.None, out d1) ||
                !DateTime.TryParse(hasta, CultureInfo.InvariantCulture, DateTimeStyles.None, out d2))
                return BadRequest("Fechas invalidas.");
            try
            {
                using (var db = new DbContext(Cn()))
                {
                    var importes = CargarTarifas(db);
                    bool conPlataforma = db.Database.SqlQuery<string>("SELECT Tipo_Cliente FROM CLIENTES WHERE Cliente_ID=@c", P("@c", clienteId)).FirstOrDefault()
                        == ClientesController.TipoConPlataforma;
                    var filas = db.Database.SqlQuery<ViajeParaTraer>(@"
SELECT v.Viaje_ID, v.Fecha_Inicio, ISNULL(o.Descripcion, '') AS Origen, ISNULL(de.Descripcion, '') AS Destino,
       LTRIM(RTRIM(ISNULL(v.Num_Remito, ''))) AS Num_Remito, LTRIM(RTRIM(ISNULL(v.Num_de_Carga, ''))) AS Num_de_Carga,
       LTRIM(RTRIM(ISNULL(v.Num_Transporte, ''))) AS Num_Transporte, v.Estado, v.Resultado_Entrega,
       CAST(CASE WHEN EXISTS (SELECT 1 FROM dbo.VIAJE_EVIDENCIA e WHERE e.Viaje_ID = v.Viaje_ID) THEN 1 ELSE 0 END AS bit) AS Tiene_Evidencia,
       " + OTRA_PROFORMA + @" AS OtraProforma
FROM dbo.VIAJES v
LEFT JOIN dbo.ORIGEN o ON o.Origen_ID = v.OrigenID
LEFT JOIN dbo.DESTINO de ON de.Destino_ID = v.DestinoID
WHERE v.ClienteID = @cliente AND v.Fecha_Inicio >= @desde AND v.Fecha_Inicio < @hasta AND ISNULL(v.Estado, '') <> 'Cancelado'
ORDER BY v.Fecha_Inicio",
                        P("@cliente", clienteId), P("@desde", d1.Date), P("@hasta", d2.Date.AddDays(1)), P("@proforma", proformaId)).ToList();

                    var lineas = new List<DetalleLineaDto>();
                    var enOtraProforma = new List<int>();
                    var facturados = new List<int>();
                    var sinNumeros = new List<int>();
                    var noEntregados = new List<int>();
                    var sinTarifa = new List<int>();
                    var registrados = new List<int>();
                    var sinEvidencia = new List<int>();
                    var incompletos = new List<string>();
                    foreach (var f in filas)
                    {
                        bool sinCarga = f.Estado == "Sin_carga";
                        if (f.OtraProforma.HasValue) { enOtraProforma.Add(f.Viaje_ID); continue; }
                        if (f.Estado == "Facturado") { facturados.Add(f.Viaje_ID); continue; }
                        if (conPlataforma && (f.Num_Remito == "" || f.Num_Transporte == "")) { sinNumeros.Add(f.Viaje_ID); continue; }
                        if (!conPlataforma && f.Estado != "Entregado" && !sinCarga) { noEntregados.Add(f.Viaje_ID); continue; }
                        decimal importe = ImporteViaje(importes, f.Viaje_ID).Importe ?? 0;
                        if (importe <= 0) { sinTarifa.Add(f.Viaje_ID); continue; }

                        if (conPlataforma && f.Estado == "Registrado") registrados.Add(f.Viaje_ID);
                        if (!conPlataforma && !sinCarga && !f.Tiene_Evidencia) sinEvidencia.Add(f.Viaje_ID);
                        bool incompleto = !conPlataforma && (f.Resultado_Entrega == "Parcial" || f.Resultado_Entrega == "Rechazo");
                        if (incompleto) incompletos.Add("#" + f.Viaje_ID + (f.Resultado_Entrega == "Parcial" ? " (entrega parcial)" : " (con rechazo)"));
                        lineas.Add(new DetalleLineaDto
                        {
                            Orden = lineas.Count + 1, Codigo = "V" + f.Viaje_ID, Concepto = "Viaje " + f.Origen + " -> " + f.Destino,
                            Descripcion = f.Fecha_Inicio.ToString("dd/MM/yyyy") + Dato(" - Transporte ", f.Num_Transporte) + Dato(" - Remito ", f.Num_Remito) +
                                Dato(" - Entrega ", f.Num_de_Carga) + (sinCarga ? " - Sin carga" : ""),
                            Cantidad = 1, Unidad = "Viaje", PrecioUnitario = Redondear(importe), DescuentoPct = 0, IvaPct = 21,
                            Resultado_Entrega = incompleto ? f.Resultado_Entrega : null
                        });
                    }

                    var avisos = new List<string>();
                    Avisar(avisos, sinNumeros, "No se trajo 1 viaje sin número de remito o de transporte SAP: {0}.",
                        "No se trajeron {1} viajes sin número de remito o de transporte SAP: {0}.");
                    Avisar(avisos, noEntregados, "No se trajo 1 viaje que todavía no está en estado Entregado: {0}.",
                        "No se trajeron {1} viajes que todavía no están en estado Entregado: {0}.");
                    Avisar(avisos, sinTarifa, "No se trajo 1 viaje sin tarifa o con importe en cero: {0}.",
                        "No se trajeron {1} viajes sin tarifa o con importe en cero: {0}.");
                    Avisar(avisos, enOtraProforma, "1 viaje ya está incluido en otra proforma y no se volvió a traer: {0}.",
                        "{1} viajes ya están incluidos en otra proforma y no se volvieron a traer: {0}.");
                    Avisar(avisos, facturados, "1 viaje ya estaba facturado y no se volvió a traer: {0}.",
                        "{1} viajes ya estaban facturados y no se volvieron a traer: {0}.");
                    Avisar(avisos, registrados, "1 viaje sigue en estado Registrado (verificá en Rukas que esté entregado): {0}.",
                        "{1} viajes siguen en estado Registrado (verificá en Rukas que estén entregados): {0}.");
                    if (incompletos.Count > 0)
                        avisos.Add((incompletos.Count == 1 ? "El viaje " + incompletos[0] + " se cobra completo." :
                            "Los viajes " + string.Join(", ", incompletos.Take(incompletos.Count - 1)) + " y " + incompletos.Last() + " se cobran completos.") +
                            " Si acordaste otra cosa con el cliente, cambiá el precio o el descuento de su línea.");
                    Avisar(avisos, sinEvidencia, "1 viaje entregado no tiene evidencia adjunta (recomendado): {0}.",
                        "{1} viajes entregados no tienen evidencia adjunta (recomendado): {0}.");
                    return Ok(new { lineas, advertencias = avisos });
                }
            }
            catch (Exception ex)
            {
                return Content(HttpStatusCode.InternalServerError, new { error = "Error al prellenar desde viajes.", detalle = ex.InnerException?.Message ?? ex.Message });
            }
        }

        private static string Dato(string etiqueta, string valor) { return valor == "" ? "" : etiqueta + valor; }

        private static void Avisar(List<string> avisos, List<int> viajes, string uno, string varios)
        {
            if (viajes.Count > 0) avisos.Add(string.Format(viajes.Count == 1 ? uno : varios, string.Join(", ", viajes.Select(v => "#" + v)), viajes.Count));
        }

        internal class ImporteViajeResultado
        {
            public int Viaje_ID { get; set; }
            public decimal? Importe { get; set; }
            public string TarifaUsada { get; set; }
        }

        private class PresupuestoAceptado { public int ViajeID { get; set; } public int Presupuesto_ID { get; set; } public string Datos { get; set; } }

        internal static Dictionary<int, ImporteViajeResultado> CargarTarifas(DbContext db)
        {
            var importes = db.Database.SqlQuery<ImporteViajeResultado>(
                "SELECT Viaje_ID, Importe, ISNULL(Importe_Detalle, '') AS TarifaUsada FROM dbo.VIAJES WHERE Importe IS NOT NULL")
                .ToDictionary(v => v.Viaje_ID);
            var presupuestos = db.Database.SqlQuery<PresupuestoAceptado>(
                "SELECT ViajeID, Presupuesto_ID, Datos FROM dbo.PRESUPUESTOS WHERE ViajeID IS NOT NULL AND Estado = 'Aceptado' ORDER BY Presupuesto_ID DESC");
            foreach (var presupuesto in presupuestos.Where(x => !importes.ContainsKey(x.ViajeID)))
            {
                decimal importe;
                bool valido = TarifarioCalculo.ImportePresupuesto(presupuesto.Datos, out importe);
                importes[presupuesto.ViajeID] = new ImporteViajeResultado
                {
                    Viaje_ID = presupuesto.ViajeID,
                    Importe = valido ? importe : (decimal?)null,
                    TarifaUsada = "Presupuesto #" + presupuesto.Presupuesto_ID + (valido ? " · " + TarifarioCalculo.Pesos(importe) : " sin importe válido")
                };
            }
            return importes;
        }

        internal static ImporteViajeResultado ImporteViaje(Dictionary<int, ImporteViajeResultado> importes, int viajeId)
        {
            ImporteViajeResultado resultado;
            return importes.TryGetValue(viajeId, out resultado) ? resultado : new ImporteViajeResultado { Viaje_ID = viajeId, TarifaUsada = "Sin tarifa" };
        }
    }
}