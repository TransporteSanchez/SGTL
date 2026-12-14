using System;
using System.Collections.Generic;
using System.Data;
using System.Data.Entity;
using System.Data.SqlClient;
using System.Diagnostics;
using System.Linq;
using System.Net;
using System.Text;
using System.Web.Http;
using WebApi_TransporteSanchez.Facturacion;
using WebApi_TransporteSanchez.Security;

namespace WebApi_TransporteSanchez.Controllers
{
    [FiltroSesionSegura, RoutePrefix("api")]
    public class CuentaCorrienteController : ApiController
    {
        public class ClienteCuenta
        {
            public int ClienteID { get; set; }
            public string RazonSocial { get; set; }
            public string CUIT { get; set; }
            public bool EstadoCliente { get; set; }
            public decimal Saldo { get; set; }
        }

        public class SaldoCuenta
        {
            public decimal SaldoActual { get; set; }
            public decimal DeudaVencida { get; set; }
            public int CantidadVencidos { get; set; }
            public DateTime? ProximoVencimiento { get; set; }
            public string ProximoComprobante { get; set; }
            public decimal? ProximoImporte { get; set; }
        }

        public class PendienteCuenta
        {
            public int ComprobanteID { get; set; }
            public int ClienteID { get; set; }
            public string Cliente { get; set; }
            public string Tipo { get; set; }
            public string Impacto { get; set; }
            public int? ComprobanteReferenciaID { get; set; }
            public string EstadoComprobante { get; set; }
            public string Comprobante { get; set; }
            public DateTime FechaEmision { get; set; }
            public DateTime? FechaVencimiento { get; set; }
            public decimal ImporteOriginal { get; set; }
            public decimal ImporteAplicado { get; set; }
            public decimal SaldoPendiente { get; set; }
            public string Situacion { get; set; }
            public string Estado { get; set; }
            public string Origen { get; set; }
        }

        public class MovimientoCuenta
        {
            public int ComprobanteID { get; set; }
            public int ClienteID { get; set; }
            public string Cliente { get; set; }
            public DateTime Fecha { get; set; }
            public string Tipo { get; set; }
            public string Impacto { get; set; }
            public int? ComprobanteReferenciaID { get; set; }
            public string Comprobante { get; set; }
            public string Concepto { get; set; }
            public decimal Debe { get; set; }
            public decimal Cancelado { get; set; }
            public decimal Saldo { get; set; }
            public decimal SaldoPendiente { get; set; }
            public string Estado { get; set; }
            public string EstadoComprobante { get; set; }
            public string Origen { get; set; }
            public List<AplicacionCuenta> Aplicaciones { get; set; }
        }

        public class AplicacionCuenta
        {
            public int ComprobanteDeudaID { get; set; }
            public int ComprobanteID { get; set; }
            public int ClienteID { get; set; }
            public string Cliente { get; set; }
            public DateTime Fecha { get; set; }
            public string Tipo { get; set; }
            public string Impacto { get; set; }
            public int? ComprobanteReferenciaID { get; set; }
            public string Comprobante { get; set; }
            public string Concepto { get; set; }
            public decimal Importe { get; set; }
            public decimal SaldoPendiente { get; set; }
            public string EstadoComprobante { get; set; }
        }

        private const string Aplicado = @"
CROSS APPLY (SELECT ISNULL(SUM(a.Importe), 0) AS Importe FROM dbo.CUENTA_CORRIENTE_APLICACIONES a
             WHERE a.Vigente = 1 AND (a.ComprobanteDeudaID = c.Comprobante_ID AND c.Impacto = 'D'
                                      OR a.ComprobanteCreditoID = c.Comprobante_ID AND c.Impacto = 'C')) ap";

        private const string DesdeMovimientos = @"
FROM dbo.CUENTA_CORRIENTE_MOVIMIENTOS m
JOIN dbo.COMPROBANTES c ON c.Comprobante_ID = m.ComprobanteID
JOIN dbo.CLIENTES cl ON cl.Cliente_ID = m.ClienteID AND cl.EstadoCliente = 1" + Aplicado + @"
CROSS APPLY (SELECT CASE WHEN c.Tipo = 'REC' AND c.Estado = 'ANULADO' THEN c.Total ELSE ap.Importe END AS Cancelado,
                    CASE WHEN c.Estado = 'ANULADO' THEN 'Anulado' WHEN ap.Importe = 0 THEN 'Pendiente'
                         WHEN ap.Importe < c.Total THEN 'Parcial' WHEN c.Impacto = 'D' THEN 'Cancelado' ELSE 'Aplicado' END AS Estado) e";

        private static readonly Dictionary<string, string> ColumnasMovimientos = new Dictionary<string, string>
        {
            { "cliente", "cl.Razon_Social" },
            { "comprobante", "Comprobante" },
            { "concepto", "m.Concepto" },
            { "fecha", "m.FechaContable" },
            { "total", "c.Total" },
            { "cancelado", "e.Cancelado" },
            { "saldo", "Saldo" }
        };

        private static string Cn()
        {
            return ConnectionStringHelper.GetConnectionString("SGTLEntities");
        }

        private IHttpActionResult SinPermiso()
        {
            try
            {
                using (var conexion = new SqlConnection(BaseFacturacion.Conexion()))
                {
                    conexion.Open();
                    BaseFacturacion.Autorizar(Request, conexion, null, "CC_CONSULTAR", "ver la cuenta corriente");
                    return null;
                }
            }
            catch (ErrorDeAcceso ex)
            {
                return Content(ex.Estado, new { error = ex.Message });
            }
        }

        private static SqlParameter Cliente(int? clienteId)
        {
            return SeguridadSql.P("@cliente", SqlDbType.Int, clienteId);
        }

        private static DateTime Hoy()
        {
            return HoraArgentina.Ahora().Date;
        }

        private static string Numero(string c)
        {
            return "CONCAT(" + c + ".Tipo, '-', " + c + ".Letra, '-', " + c + ".Sucursal, '-', " +
                "RIGHT(CONCAT('00000000', " + c + ".NumeroCorrelativo), 8))";
        }

        private static string Origen(string c)
        {
            return "ISNULL((SELECT TOP (1) 'Proforma ' + p.Numero FROM dbo.COMPROBANTES_PROFORMAS cp " +
                "JOIN dbo.PROFORMAS p ON p.Proforma_ID = cp.ProformaID WHERE cp.ComprobanteID = " + c + ".Comprobante_ID " +
                "ORDER BY cp.ComprobanteProforma_ID DESC), (SELECT 'Relacionado con ' + " + Numero("r") + " " +
                "FROM dbo.COMPROBANTES r WHERE r.Comprobante_ID = " + c + ".ComprobanteReferenciaID))";
        }

        private static bool ClienteActivo(DbContext db, int clienteId)
        {
            return db.Database.SqlQuery<int>("SELECT COUNT(*) FROM dbo.CLIENTES WHERE Cliente_ID = @cliente AND EstadoCliente = 1",
                Cliente(clienteId)).Single() > 0;
        }

        private static string OrdenMovimientos(string orden, string direccion)
        {
            string columna;
            if (!ColumnasMovimientos.TryGetValue(orden ?? "", out columna)) return " ORDER BY m.FechaContable, m.Movimiento_ID";
            return " ORDER BY " + columna + (direccion == "desc" ? " DESC" : " ASC") + ", m.Movimiento_ID";
        }

        private static SqlParameter[] Parametros(Dictionary<string, object> valores)
        {
            return valores.Select(v => new SqlParameter(v.Key, v.Value)).ToArray();
        }

        [HttpGet]
        [Route("cuenta-corriente/clientes")]
        public IHttpActionResult Clientes()
        {
            try
            {
                var sinPermiso = SinPermiso();
                if (sinPermiso != null) return sinPermiso;
                using (var db = new DbContext(Cn()))
                {
                    return Ok(db.Database.SqlQuery<ClienteCuenta>(@"
SELECT c.Cliente_ID AS ClienteID, c.Razon_Social AS RazonSocial, c.CUIT_Cliente AS CUIT, c.EstadoCliente,
       ISNULL(SUM(CASE m.Impacto WHEN 'D' THEN m.Importe ELSE -m.Importe END), 0) AS Saldo
FROM dbo.CLIENTES c
LEFT JOIN dbo.CUENTA_CORRIENTE_MOVIMIENTOS m ON m.ClienteID = c.Cliente_ID
WHERE c.EstadoCliente = 1
GROUP BY c.Cliente_ID, c.Razon_Social, c.CUIT_Cliente, c.EstadoCliente
ORDER BY c.Razon_Social").ToList());
                }
            }
            catch (Exception ex)
            {
                Trace.TraceError("Cuenta corriente: {0}", ex.Message);
                return Content(HttpStatusCode.InternalServerError, new { error = "No se pudieron listar los clientes." });
            }
        }

        [HttpGet]
        [Route("clientes/{clienteId:int}/saldo")]
        [Route("cuenta-corriente/saldo")]
        public IHttpActionResult Saldo(int? clienteId = null)
        {
            try
            {
                var sinPermiso = SinPermiso();
                if (sinPermiso != null) return sinPermiso;
                using (var db = new DbContext(Cn()))
                {
                    if (clienteId.HasValue && !ClienteActivo(db, clienteId.Value)) return NotFound();
                    return Ok(db.Database.SqlQuery<SaldoCuenta>(@"
WITH Deudas AS (
    SELECT c.Comprobante_ID, c.FechaVencimiento, cl.Razon_Social AS Cliente, " + Numero("c") + @" AS Comprobante,
           c.Total - ISNULL(SUM(a.Importe), 0) AS Pendiente
    FROM dbo.COMPROBANTES c
    JOIN dbo.CLIENTES cl ON cl.Cliente_ID = c.ClienteID AND cl.EstadoCliente = 1
    LEFT JOIN dbo.CUENTA_CORRIENTE_APLICACIONES a ON a.ComprobanteDeudaID = c.Comprobante_ID AND a.Vigente = 1
    WHERE c.Estado = 'EMITIDO' AND c.Impacto = 'D' AND (@cliente IS NULL OR c.ClienteID = @cliente)
    GROUP BY c.Comprobante_ID, c.FechaVencimiento, cl.Razon_Social, c.Tipo, c.Letra, c.Sucursal, c.NumeroCorrelativo, c.Total
    HAVING c.Total - ISNULL(SUM(a.Importe), 0) > 0
)
SELECT (SELECT ISNULL(SUM(CASE m.Impacto WHEN 'D' THEN m.Importe ELSE -m.Importe END), 0)
        FROM dbo.CUENTA_CORRIENTE_MOVIMIENTOS m
        JOIN dbo.CLIENTES cl ON cl.Cliente_ID = m.ClienteID AND cl.EstadoCliente = 1
        WHERE @cliente IS NULL OR m.ClienteID = @cliente) AS SaldoActual,
       ISNULL((SELECT SUM(Pendiente) FROM Deudas WHERE FechaVencimiento < @hoy), 0) AS DeudaVencida,
       (SELECT COUNT(*) FROM Deudas WHERE FechaVencimiento < @hoy) AS CantidadVencidos,
       p.FechaVencimiento AS ProximoVencimiento,
       CASE WHEN @cliente IS NULL THEN p.Cliente + N' · ' + p.Comprobante ELSE p.Comprobante END AS ProximoComprobante,
       p.Pendiente AS ProximoImporte
FROM (SELECT 1 AS Fila) f
OUTER APPLY (SELECT TOP (1) * FROM Deudas WHERE FechaVencimiento >= @hoy ORDER BY FechaVencimiento, Comprobante_ID) p",
                        Cliente(clienteId), SeguridadSql.P("@hoy", SqlDbType.Date, Hoy())).Single());
                }
            }
            catch (Exception ex)
            {
                Trace.TraceError("Cuenta corriente: {0}", ex.Message);
                return Content(HttpStatusCode.InternalServerError, new { error = "No se pudo calcular el saldo." });
            }
        }

        [HttpGet]
        [Route("clientes/{clienteId:int}/comprobantes-pendientes")]
        [Route("cuenta-corriente/pendientes")]
        public IHttpActionResult Pendientes(int? clienteId = null)
        {
            try
            {
                var sinPermiso = SinPermiso();
                if (sinPermiso != null) return sinPermiso;
                using (var db = new DbContext(Cn()))
                {
                    if (clienteId.HasValue && !ClienteActivo(db, clienteId.Value)) return NotFound();
                    return Ok(db.Database.SqlQuery<PendienteCuenta>(@"
SELECT c.Comprobante_ID AS ComprobanteID, c.ClienteID, cl.Razon_Social AS Cliente, c.Tipo, c.Impacto, c.ComprobanteReferenciaID,
       c.Estado AS EstadoComprobante, " + Numero("c") + @" AS Comprobante, c.FechaEmision, c.FechaVencimiento,
       c.Total AS ImporteOriginal, ap.Importe AS ImporteAplicado, c.Total - ap.Importe AS SaldoPendiente,
       CASE WHEN c.Impacto = 'C' AND ap.Importe = 0 THEN 'Sin imputar'
            WHEN c.Impacto = 'C' THEN 'Parcialmente imputado'
            WHEN v.Dias = 1 THEN N'Vencido 1 día'
            WHEN v.Dias > 1 THEN CONCAT('Vencido ', v.Dias, N' días')
            ELSE 'Vigente' END AS Situacion,
       CASE WHEN ap.Importe = 0 THEN 'Pendiente' ELSE 'Parcial' END AS Estado,
       " + Origen("c") + @" AS Origen
FROM dbo.COMPROBANTES c
JOIN dbo.CLIENTES cl ON cl.Cliente_ID = c.ClienteID AND cl.EstadoCliente = 1" + Aplicado + @"
CROSS APPLY (SELECT DATEDIFF(day, c.FechaVencimiento, @hoy) AS Dias) v
WHERE c.Estado = 'EMITIDO' AND (@cliente IS NULL OR c.ClienteID = @cliente)
  AND (c.Impacto = 'D' OR c.Tipo = 'REC' OR c.ComprobanteReferenciaID IS NULL)
  AND c.Total - ap.Importe > 0
ORDER BY CASE c.Impacto WHEN 'C' THEN 1 ELSE 0 END, c.FechaVencimiento, c.FechaEmision, c.Comprobante_ID",
                        Cliente(clienteId), SeguridadSql.P("@hoy", SqlDbType.Date, Hoy())).ToList());
                }
            }
            catch (Exception ex)
            {
                Trace.TraceError("Cuenta corriente: {0}", ex.Message);
                return Content(HttpStatusCode.InternalServerError, new { error = "No se pudieron consultar los comprobantes pendientes." });
            }
        }

        [HttpGet]
        [Route("clientes/{clienteId:int}/cuenta-corriente")]
        [Route("cuenta-corriente/movimientos")]
        public IHttpActionResult Movimientos(int? clienteId = null, DateTime? desde = null, DateTime? hasta = null, string tipo = null,
            string estado = null, int page = 1, int pageSize = 15, string orden = null, string direccion = null)
        {
            if (desde > hasta) return BadRequest("La fecha desde no puede ser posterior a la fecha hasta.");
            try
            {
                var sinPermiso = SinPermiso();
                if (sinPermiso != null) return sinPermiso;
                using (var db = new DbContext(Cn()))
                {
                    if (clienteId.HasValue && !ClienteActivo(db, clienteId.Value)) return NotFound();
                    var donde = new StringBuilder(" WHERE m.Clase = 'EMISION' AND (c.Impacto = 'D' OR c.Tipo = 'REC' AND c.Estado = 'ANULADO'" +
                        " OR c.Impacto = 'C' AND c.Estado = 'EMITIDO' AND c.ComprobanteReferenciaID IS NULL AND ap.Importe < c.Total)");
                    var valores = new Dictionary<string, object>();

                    void Agregar(string condicion, string parametro, object valor)
                    {
                        donde.Append(" AND ").Append(condicion);
                        valores[parametro] = valor;
                    }

                    if (clienteId.HasValue) Agregar("m.ClienteID = @cliente", "@cliente", clienteId.Value);
                    if (desde.HasValue) Agregar("m.FechaContable >= @desde", "@desde", desde.Value.Date);
                    if (hasta.HasValue) Agregar("m.FechaContable <= @hasta", "@hasta", hasta.Value.Date);
                    if (!string.IsNullOrWhiteSpace(tipo)) Agregar("(c.Tipo = @tipo OR EXISTS (SELECT 1 FROM dbo.CUENTA_CORRIENTE_APLICACIONES a " +
                        "JOIN dbo.COMPROBANTES cr ON cr.Comprobante_ID = a.ComprobanteCreditoID " +
                        "WHERE a.ComprobanteDeudaID = c.Comprobante_ID AND a.Vigente = 1 AND cr.Tipo = @tipo))",
                        "@tipo", tipo.Trim().ToUpperInvariant());
                    if (!string.IsNullOrWhiteSpace(estado)) Agregar("e.Estado = @estado", "@estado", estado.Trim());

                    int total = db.Database.SqlQuery<int>("SELECT COUNT(*)" + DesdeMovimientos + donde, Parametros(valores)).Single();
                    bool todos = pageSize <= 0;
                    int cantidad = todos ? Math.Max(total, 1) : pageSize;
                    int pagina = todos ? 1 : Math.Max(page, 1);
                    valores["@desplazamiento"] = (pagina - 1) * cantidad;
                    valores["@cantidad"] = cantidad;

                    var items = db.Database.SqlQuery<MovimientoCuenta>(@"
SELECT c.Comprobante_ID AS ComprobanteID, m.ClienteID, cl.Razon_Social AS Cliente, m.FechaContable AS Fecha, c.Tipo, c.Impacto,
       c.ComprobanteReferenciaID, " + Numero("c") + @" AS Comprobante, m.Concepto, c.Total AS Debe, e.Cancelado,
       c.Total - e.Cancelado AS Saldo, c.Total - e.Cancelado AS SaldoPendiente, e.Estado, c.Estado AS EstadoComprobante,
       " + Origen("c") + " AS Origen" + DesdeMovimientos + donde + OrdenMovimientos(orden, direccion) +
                        " OFFSET @desplazamiento ROWS FETCH NEXT @cantidad ROWS ONLY", Parametros(valores)).ToList();

                    if (items.Count > 0)
                    {
                        var aplicaciones = db.Database.SqlQuery<AplicacionCuenta>(@"
SELECT a.ComprobanteDeudaID, cr.Comprobante_ID AS ComprobanteID, cr.ClienteID, cl.Razon_Social AS Cliente, a.FechaAplicacion AS Fecha,
       cr.Tipo, cr.Impacto, cr.ComprobanteReferenciaID, " + Numero("cr") + @" AS Comprobante, cr.Concepto, a.Importe,
       cr.Total - (SELECT SUM(t.Importe) FROM dbo.CUENTA_CORRIENTE_APLICACIONES t
                   WHERE t.ComprobanteCreditoID = cr.Comprobante_ID AND t.Vigente = 1) AS SaldoPendiente,
       cr.Estado AS EstadoComprobante
FROM dbo.CUENTA_CORRIENTE_APLICACIONES a
JOIN dbo.COMPROBANTES cr ON cr.Comprobante_ID = a.ComprobanteCreditoID
JOIN dbo.CLIENTES cl ON cl.Cliente_ID = cr.ClienteID
WHERE a.Vigente = 1 AND a.ComprobanteDeudaID IN (" + string.Join(",", items.Select(i => i.ComprobanteID)) + @")
ORDER BY a.FechaAplicacion, a.Aplicacion_ID").ToList();
                        items.ForEach(i => i.Aplicaciones = aplicaciones.Where(a => a.ComprobanteDeudaID == i.ComprobanteID).ToList());
                    }

                    return Ok(new { items, total, page = pagina, pageSize = cantidad, totalPages = (total + cantidad - 1) / cantidad });
                }
            }
            catch (Exception ex)
            {
                Trace.TraceError("Cuenta corriente: {0}", ex.Message);
                return Content(HttpStatusCode.InternalServerError, new { error = "No se pudo consultar la cuenta corriente." });
            }
        }
    }
}