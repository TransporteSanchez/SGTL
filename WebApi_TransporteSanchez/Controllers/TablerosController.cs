using System;
using System.Collections.Generic;
using System.Data;
using System.Data.Entity;
using System.Data.SqlClient;
using System.Globalization;
using System.Linq;
using System.Net;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Http;
using WebApi_TransporteSanchez.Security;
namespace WebApi_TransporteSanchez.Controllers
{
    [RoutePrefix("api/tableros")]
    public sealed class TablerosController : ApiController
    {
        private readonly string conexion = ConnectionStringHelper.GetConnectionString("SGTLEntities");
        private const int MaximoFavoritos = 60;
        private const int MaximoDiasPeriodo = 1100;
        private static readonly Regex FormatoTablero = new Regex(@"^[a-z0-9-]{1,40}$");
        private const string SqlUsuario = @"
SELECT TOP (2) Usuario_ID
FROM dbo.USUARIOS
WHERE Nombre_Usuario = @nombre AND EstadoUsuario = 'Activo';";
        private const string SqlEsChofer = @"
SELECT CASE WHEN LOWER(LTRIM(RTRIM(ISNULL(Rol, N'')))) = N'chofer' THEN 1 ELSE 0 END
FROM dbo.USUARIOS
WHERE Usuario_ID = @usuario;";
        private const string SqlMenus = @"
SELECT DISTINCT LTRIM(RTRIM(m.Menu_Nombre))
FROM dbo.GRUPOS_USUARIOS gu
JOIN dbo.GRUPOS_MENU gm ON gm.GrupoID = gu.GrupoID
JOIN dbo.MENU m ON m.Menu_ID = gm.MenuID
WHERE gu.UsuarioID = @usuario;";
        private const string SqlPersonalizado = @"
SELECT COUNT(*) FROM dbo.TABLEROS_USUARIO WHERE Usuario_ID = @usuario;";
        private const string SqlFavoritos = @"
SELECT Tablero,
       CAST(Pos_X AS int) AS X, CAST(Pos_Y AS int) AS Y,
       CAST(Ancho AS int) AS Ancho, CAST(Alto AS int) AS Alto
FROM dbo.TABLEROS_FAVORITOS
WHERE Usuario_ID = @usuario
ORDER BY Orden, Tablero;";
        private const string SqlMarcarUsuario = @"
UPDATE dbo.TABLEROS_USUARIO SET Fecha_Modi = @fecha WHERE Usuario_ID = @usuario;
IF @@ROWCOUNT = 0
    INSERT INTO dbo.TABLEROS_USUARIO (Usuario_ID, Fecha_Modi) VALUES (@usuario, @fecha);";
        private const string SqlBorrarFavoritos = @"
DELETE FROM dbo.TABLEROS_FAVORITOS WHERE Usuario_ID = @usuario;";
        private const string SqlInsertarFavorito = @"
INSERT INTO dbo.TABLEROS_FAVORITOS (Usuario_ID, Tablero, Orden, Pos_X, Pos_Y, Ancho, Alto)
VALUES (@usuario, @tablero, @orden, @x, @y, @ancho, @alto);";
        private const string SqlBorrarUsuario = @"
DELETE FROM dbo.TABLEROS_USUARIO WHERE Usuario_ID = @usuario;";
        private const string SqlFacturacion = @"
SELECT c.ClienteID,
       COALESCE(NULLIF(LTRIM(RTRIM(cl.Razon_Social)), N''), N'Sin nombre') AS Cliente,
       c.FechaEmision AS Fecha,
       CAST(SUM(CASE WHEN c.Impacto = 'C' THEN -c.Total ELSE c.Total END) AS decimal(18,2)) AS Total,
       COUNT(*) AS Comprobantes
FROM dbo.COMPROBANTES c
JOIN dbo.CLIENTES cl ON cl.Cliente_ID = c.ClienteID
WHERE c.Estado = 'EMITIDO'
  AND (c.Impacto = 'D' OR (c.Impacto = 'C' AND c.Tipo <> 'REC'))
  AND c.FechaEmision >= @desde AND c.FechaEmision < @hasta
GROUP BY c.ClienteID, cl.Razon_Social, c.FechaEmision
ORDER BY c.FechaEmision, c.ClienteID;";
        private const string SqlDeuda = @"
WITH Deudas AS (
    SELECT c.Comprobante_ID, c.ClienteID, c.FechaVencimiento,
           c.Total - COALESCE(SUM(CASE WHEN a.Vigente = 1 THEN a.Importe ELSE 0 END), 0) AS Pendiente
    FROM dbo.COMPROBANTES c
    JOIN dbo.CLIENTES cl ON cl.Cliente_ID = c.ClienteID AND cl.EstadoCliente = 1
    LEFT JOIN dbo.CUENTA_CORRIENTE_APLICACIONES a ON a.ComprobanteDeudaID = c.Comprobante_ID
    WHERE c.Estado = 'EMITIDO' AND c.Impacto = 'D'
    GROUP BY c.Comprobante_ID, c.ClienteID, c.FechaVencimiento, c.Total
)
SELECT d.ClienteID,
       COALESCE(NULLIF(LTRIM(RTRIM(cl.Razon_Social)), N''), N'Sin nombre') AS Cliente,
       CAST(SUM(CASE WHEN d.FechaVencimiento < @hoy THEN d.Pendiente ELSE 0 END) AS decimal(18,2)) AS Vencida,
       CAST(SUM(CASE WHEN d.FechaVencimiento < @hoy THEN 0 ELSE d.Pendiente END) AS decimal(18,2)) AS PorVencer,
       SUM(CASE WHEN d.FechaVencimiento < @hoy THEN 1 ELSE 0 END) AS ComprobantesVencidos,
       MIN(CASE WHEN d.FechaVencimiento < @hoy THEN d.FechaVencimiento END) AS VencimientoMasViejo,
       CAST(SUM(CASE WHEN d.FechaVencimiento < @hoy AND DATEDIFF(day, d.FechaVencimiento, @hoy) <= 30 THEN d.Pendiente ELSE 0 END) AS decimal(18,2)) AS Vencida1a30,
       CAST(SUM(CASE WHEN DATEDIFF(day, d.FechaVencimiento, @hoy) BETWEEN 31 AND 60 THEN d.Pendiente ELSE 0 END) AS decimal(18,2)) AS Vencida31a60,
       CAST(SUM(CASE WHEN DATEDIFF(day, d.FechaVencimiento, @hoy) BETWEEN 61 AND 90 THEN d.Pendiente ELSE 0 END) AS decimal(18,2)) AS Vencida61a90,
       CAST(SUM(CASE WHEN DATEDIFF(day, d.FechaVencimiento, @hoy) > 90 THEN d.Pendiente ELSE 0 END) AS decimal(18,2)) AS VencidaMas90
FROM Deudas d
JOIN dbo.CLIENTES cl ON cl.Cliente_ID = d.ClienteID
WHERE d.Pendiente > 0
GROUP BY d.ClienteID, cl.Razon_Social
ORDER BY Vencida DESC, PorVencer DESC, Cliente;";
        private const string SqlPendienteFacturar = @"
WITH Pendientes AS (
    SELECT v.ClienteID,
           CASE WHEN v.Importe > 0 THEN v.Importe ELSE 0 END AS Importe,
           CASE WHEN v.Importe IS NULL OR v.Importe <= 0 THEN 1 ELSE 0 END AS SinImporte,
           CASE WHEN EXISTS (
               SELECT 1 FROM dbo.PROFORMAS p
               WHERE p.Estado NOT IN ('Anulada', 'Eliminada') AND (
                   EXISTS (SELECT 1 FROM dbo.PROFORMAS_VIAJES pv
                           WHERE pv.ProformaID = p.Proforma_ID AND pv.ViajeID = v.Viaje_ID)
                   OR EXISTS (SELECT 1 FROM dbo.PROFORMA_DETALLE pd
                              WHERE pd.Proforma_ID = p.Proforma_ID
                                AND UPPER(LTRIM(RTRIM(ISNULL(pd.Codigo, '')))) = 'V' + CONVERT(varchar(11), v.Viaje_ID))
               )
           ) THEN 1 ELSE 0 END AS EnProforma,
           CASE WHEN f.Fecha IS NULL THEN NULL
                WHEN f.Fecha > @hoy THEN 0
                ELSE DATEDIFF(day, f.Fecha, @hoy) END AS Dias
    FROM dbo.VIAJES v
    CROSS APPLY (SELECT COALESCE(v.Fecha_Entrega, v.Fecha_Fin) AS Fecha) f
    WHERE (v.Estado IN (N'Entregado', N'Listo_para_facturar')
           OR (v.Estado = N'Sin_carga' AND v.Falso_Flete = 1))
      AND NOT EXISTS (
          SELECT 1 FROM dbo.COMPROBANTES_PROFORMAS cp
          JOIN dbo.COMPROBANTES c ON c.Comprobante_ID = cp.ComprobanteID
          WHERE cp.Vigente = 1 AND c.Impacto = 'D' AND c.Estado = 'EMITIDO' AND (
              EXISTS (SELECT 1 FROM dbo.PROFORMAS_VIAJES pv
                      WHERE pv.ProformaID = cp.ProformaID AND pv.ViajeID = v.Viaje_ID)
              OR EXISTS (SELECT 1 FROM dbo.PROFORMA_DETALLE pd
                         WHERE pd.Proforma_ID = cp.ProformaID
                           AND UPPER(LTRIM(RTRIM(ISNULL(pd.Codigo, '')))) = 'V' + CONVERT(varchar(11), v.Viaje_ID))
          )
      )
)
SELECT p.ClienteID,
       COALESCE(NULLIF(LTRIM(RTRIM(cl.Razon_Social)), N''), N'Sin nombre') AS Cliente,
       CAST(SUM(CASE WHEN p.EnProforma = 0 THEN p.Importe ELSE 0 END) AS decimal(18,2)) AS SinProforma,
       CAST(SUM(CASE WHEN p.EnProforma = 1 THEN p.Importe ELSE 0 END) AS decimal(18,2)) AS EnProforma,
       SUM(CASE WHEN p.EnProforma = 0 THEN 1 ELSE 0 END) AS ViajesSinProforma,
       SUM(CASE WHEN p.EnProforma = 1 THEN 1 ELSE 0 END) AS ViajesEnProforma,
       MAX(CASE WHEN p.EnProforma = 0 THEN p.Dias END) AS DiasSinProforma,
       MAX(CASE WHEN p.EnProforma = 1 THEN p.Dias END) AS DiasEnProforma,
       SUM(p.SinImporte) AS ViajesSinImporte
FROM Pendientes p
LEFT JOIN dbo.CLIENTES cl ON cl.Cliente_ID = p.ClienteID
GROUP BY p.ClienteID, cl.Razon_Social
ORDER BY SUM(p.Importe) DESC, Cliente, p.ClienteID;";
        private const string SqlDelViajeCobro = @"
WITH Facturas AS (
    SELECT Comprobante_ID, ClienteID, FechaEmision, Total
    FROM dbo.COMPROBANTES
    WHERE Estado = 'EMITIDO' AND Impacto = 'D'
      AND FechaEmision >= @desde AND FechaEmision < @hasta
), Vinculos AS (
    SELECT cp.ComprobanteID, pv.ViajeID
    FROM Facturas f
    JOIN dbo.COMPROBANTES_PROFORMAS cp ON cp.ComprobanteID = f.Comprobante_ID AND cp.Vigente = 1
    JOIN dbo.PROFORMAS_VIAJES pv ON pv.ProformaID = cp.ProformaID
    UNION
    SELECT cp.ComprobanteID, v.Viaje_ID
    FROM Facturas f
    JOIN dbo.COMPROBANTES_PROFORMAS cp ON cp.ComprobanteID = f.Comprobante_ID AND cp.Vigente = 1
    JOIN dbo.PROFORMA_DETALLE pd ON pd.Proforma_ID = cp.ProformaID
    JOIN dbo.VIAJES v ON UPPER(LTRIM(RTRIM(ISNULL(pd.Codigo, '')))) = 'V' + CONVERT(varchar(11), v.Viaje_ID)
), PorFactura AS (
    SELECT f.Comprobante_ID, f.ClienteID, f.FechaEmision, f.Total,
           SUM(CASE WHEN COALESCE(v.Fecha_Entrega, v.Fecha_Fin) IS NULL
                         OR DATEDIFF(day, COALESCE(v.Fecha_Entrega, v.Fecha_Fin), f.FechaEmision) < 0
                    THEN 1 ELSE 0 END) AS SinFecha,
           AVG(CAST(DATEDIFF(day, COALESCE(v.Fecha_Entrega, v.Fecha_Fin), f.FechaEmision)
                    AS decimal(18,4))) AS DiasFacturar
    FROM Facturas f
    JOIN Vinculos r ON r.ComprobanteID = f.Comprobante_ID
    JOIN dbo.VIAJES v ON v.Viaje_ID = r.ViajeID
    GROUP BY f.Comprobante_ID, f.ClienteID, f.FechaEmision, f.Total
), Medidas AS (
    SELECT f.*,
           CASE WHEN f.Total > 0 AND ISNULL(a.Aplicado, 0) < f.Total THEN 1 ELSE 0 END AS Pendiente,
           CASE WHEN f.Total > 0 AND a.Aplicado >= f.Total THEN 1 ELSE 0 END AS Cancelado,
           CASE WHEN f.Total > 0 AND a.Aplicado >= f.Total AND f.SinFecha = 0
                          AND DATEDIFF(day, f.FechaEmision, a.Ultima) >= 0
                    THEN 1 ELSE 0 END AS EnMuestra,
           DATEDIFF(day, f.FechaEmision, a.Ultima) AS DiasCobrar,
           ISNULL(a.ConCreditos, 0) AS ConCreditos
    FROM PorFactura f
    OUTER APPLY (
        SELECT SUM(a.Importe) AS Aplicado, MAX(a.FechaAplicacion) AS Ultima,
               MAX(CASE WHEN cr.Tipo <> 'REC' THEN 1 ELSE 0 END) AS ConCreditos
        FROM dbo.CUENTA_CORRIENTE_APLICACIONES a
        LEFT JOIN dbo.COMPROBANTES cr ON cr.Comprobante_ID = a.ComprobanteCreditoID
        WHERE a.ComprobanteDeudaID = f.Comprobante_ID AND a.Vigente = 1
    ) a
)
SELECT m.ClienteID,
       COALESCE(NULLIF(LTRIM(RTRIM(cl.Razon_Social)), N''), N'Sin nombre') AS Cliente,
       COUNT(*) AS Comprobantes,
       SUM(m.EnMuestra) AS Muestra,
       SUM(m.Pendiente) AS Pendientes,
       SUM(CASE WHEN m.Cancelado = 1 AND m.EnMuestra = 0 THEN 1 ELSE 0 END) AS SinFechas,
       SUM(CASE WHEN m.Total > 0 THEN 0 ELSE 1 END) AS SinImporte,
       SUM(CASE WHEN m.EnMuestra = 1 AND m.ConCreditos = 1 THEN 1 ELSE 0 END) AS ConCreditos,
       CAST(AVG(CASE WHEN m.EnMuestra = 1 THEN m.DiasFacturar END) AS decimal(18,2)) AS DiasFacturar,
       CAST(AVG(CASE WHEN m.EnMuestra = 1 THEN CAST(m.DiasCobrar AS decimal(18,4)) END) AS decimal(18,2)) AS DiasCobrar
FROM Medidas m
LEFT JOIN dbo.CLIENTES cl ON cl.Cliente_ID = m.ClienteID
GROUP BY m.ClienteID, cl.Razon_Social
ORDER BY Cliente, m.ClienteID;";
        private const string SqlEmbudoPresupuestos = @"
SELECT p.Presupuesto_ID AS PresupuestoID,
       CASE WHEN d.ClienteID > 0 THEN d.ClienteID END AS ClienteID,
       COALESCE(NULLIF(LTRIM(RTRIM(cl.Razon_Social)), N''),
                NULLIF(LTRIM(RTRIM(d.Cliente)), N''), N'Sin cliente') AS Cliente,
       p.FechaAlta, p.Estado,
       CAST(CASE WHEN v.Viaje_ID IS NOT NULL THEN 1 ELSE 0 END AS bit) AS ConViaje,
       CAST(CASE WHEN v.Estado <> N'Cancelado' AND EXISTS (
           SELECT 1 FROM dbo.COMPROBANTES_PROFORMAS cp
           JOIN dbo.COMPROBANTES c ON c.Comprobante_ID = cp.ComprobanteID
           WHERE cp.Vigente = 1 AND c.Impacto = 'D' AND c.Estado = 'EMITIDO' AND (
               EXISTS (SELECT 1 FROM dbo.PROFORMAS_VIAJES pv
                       WHERE pv.ProformaID = cp.ProformaID AND pv.ViajeID = v.Viaje_ID)
               OR EXISTS (SELECT 1 FROM dbo.PROFORMA_DETALLE pd
                          WHERE pd.Proforma_ID = cp.ProformaID
                            AND UPPER(LTRIM(RTRIM(ISNULL(pd.Codigo, '')))) = 'V' + CONVERT(varchar(11), v.Viaje_ID))
           )
       ) THEN 1 ELSE 0 END AS bit) AS Facturado,
       CASE WHEN p.Estado = N'Pendiente' THEN DATEDIFF(day, p.FechaAlta, @hoy) END AS DiasPendiente
FROM dbo.PRESUPUESTOS p
LEFT JOIN dbo.VIAJES v ON v.Viaje_ID = p.ViajeID
CROSS APPLY (SELECT CASE WHEN ISJSON(p.Datos) = 1 AND LEFT(LTRIM(p.Datos), 1) = '{'
                         THEN p.Datos ELSE N'{}' END AS Json) j
CROSS APPLY (SELECT TRY_CONVERT(int, JSON_VALUE(j.Json, '$.clienteId')) AS ClienteID,
                    JSON_VALUE(j.Json, '$.cliente') AS Cliente) d
LEFT JOIN dbo.CLIENTES cl ON cl.Cliente_ID = d.ClienteID
WHERE p.FechaAlta >= @desde AND p.FechaAlta < @hasta
ORDER BY p.FechaAlta, p.Presupuesto_ID;";
        private const string SqlViajesPeriodo = @"
SELECT v.Viaje_ID,
       v.Fecha_Inicio,
       v.Fecha_Fin,
       RTRIM(v.Distancia_KM) AS Distancia_KM,
       v.Estado,
       v.Resultado_Entrega,
       v.Falso_Flete,
       v.ChoferID,
       v.CamionID,
       v.ClienteID,
       COALESCE(NULLIF(LTRIM(RTRIM(ch.Nombre + N' ' + ch.Apellido)), N''), N'') AS Chofer,
       COALESCE(NULLIF(LTRIM(RTRIM(ca.Dominio)), N''), N'') AS Dominio,
       COALESCE(NULLIF(LTRIM(RTRIM(cl.Razon_Social)), N''), N'Sin nombre') AS Cliente,
       COALESCE(LTRIM(RTRIM(o.Descripcion)), N'') AS Origen,
       COALESCE(LTRIM(RTRIM(d.Descripcion)), N'') AS Destino,
       CAST(v.Importe AS decimal(18,2)) AS Importe
FROM dbo.VIAJES v
LEFT JOIN dbo.CLIENTES cl ON cl.Cliente_ID = v.ClienteID
LEFT JOIN dbo.CHOFERES ch ON ch.Chofer_ID = v.ChoferID
LEFT JOIN dbo.CAMIONES ca ON ca.Camion_ID = v.CamionID
LEFT JOIN dbo.ORIGEN o ON o.Origen_ID = v.OrigenID
LEFT JOIN dbo.DESTINO d ON d.Destino_ID = v.DestinoID
WHERE v.Estado <> N'Cancelado'
  AND v.Fecha_Inicio >= @desde AND v.Fecha_Inicio < @hasta
ORDER BY v.Fecha_Inicio, v.Viaje_ID;";
        private const string SqlDestinosPeriodo = @"
SELECT v.Viaje_ID,
       v.Fecha_Fin,
       v.Estado,
       COALESCE(NULLIF(LTRIM(RTRIM(cl.Razon_Social)), N''), N'Sin nombre') AS Cliente,
       COALESCE(LTRIM(RTRIM(o.Descripcion)), N'') AS Origen,
       COALESCE(LTRIM(RTRIM(d.Descripcion)), N'') AS Destino,
       COALESCE(d.ProvID, 0) AS ProvID,
       COALESCE(NULLIF(LTRIM(RTRIM(pd.Nombre_Provincia)), N''), N'') AS Provincia,
       COALESCE(d.LocID, 0) AS LocID,
       COALESCE(NULLIF(LTRIM(RTRIM(ld.Nombre_Localidad)), N''), N'') AS Localidad,
       RTRIM(v.Distancia_KM) AS Distancia_KM,
       CAST(v.Importe AS decimal(18,2)) AS Importe,
       COALESCE(o.ProvID, 0) AS OrigenProvID,
       COALESCE(NULLIF(LTRIM(RTRIM(po.Nombre_Provincia)), N''), N'') AS OrigenProvincia
FROM dbo.VIAJES v
LEFT JOIN dbo.CLIENTES cl ON cl.Cliente_ID = v.ClienteID
LEFT JOIN dbo.ORIGEN o ON o.Origen_ID = v.OrigenID
LEFT JOIN dbo.PROVINCIAS po ON po.Prov_ID = o.ProvID
LEFT JOIN dbo.DESTINO d ON d.Destino_ID = v.DestinoID
LEFT JOIN dbo.LOCALIDADES ld ON ld.Loc_ID = d.LocID
LEFT JOIN dbo.PROVINCIAS pd ON pd.Prov_ID = d.ProvID
WHERE v.Estado IN (N'Entregado', N'Listo_para_facturar', N'Facturado')
  AND ISNULL(v.Falso_Flete, 0) = 0
  AND v.Fecha_Fin >= @desde AND v.Fecha_Fin < @hasta
ORDER BY v.Fecha_Fin, v.Viaje_ID;";
        [HttpGet, Route("favoritos")]
        public async Task<IHttpActionResult> GetFavoritos(CancellationToken ct)
        {
            var sesion = await new AccesoEmail().AutenticarAsync(Request.Headers.Authorization, ct);
            if (sesion == null || string.IsNullOrWhiteSpace(sesion.Nombre)) return Unauthorized();
            using (var db = new SGTLAuditContext(conexion))
            {
                var ids = await db.Database.SqlQuery<int>(SqlUsuario,
                    new SqlParameter("@nombre", SqlDbType.NVarChar, 50) { Value = sesion.Nombre }).ToListAsync(ct);
                if (ids.Count != 1) return Unauthorized();
                int usuario = ids[0];
                var temas = await TemasDe(db, usuario, sesion.EsAdministrador, ct);
                int marcas = await db.Database.SqlQuery<int>(SqlPersonalizado,
                    new SqlParameter("@usuario", usuario)).SingleAsync(ct);
                var favoritos = await db.Database.SqlQuery<FavoritoTablero>(SqlFavoritos,
                    new SqlParameter("@usuario", usuario)).ToListAsync(ct);
                var visibles = favoritos.Where(f => temas.Contains(PermisosTableros.TemaDeTablero(f.Tablero))).ToList();
                return Ok(new { Personalizado = marcas > 0, TemasPermitidos = temas, Favoritos = visibles });
            }
        }
        [HttpPut, Route("favoritos")]
        public async Task<IHttpActionResult> PutFavoritos([FromBody] FavoritosEntrada datos, CancellationToken ct)
        {
            var lista = datos == null || datos.Favoritos == null ? new List<FavoritoTablero>() : datos.Favoritos;
            string error = Validar(lista);
            if (error != null) return BadRequest(error);
            var sesion = await new AccesoEmail().AutenticarAsync(Request.Headers.Authorization, ct);
            if (sesion == null || string.IsNullOrWhiteSpace(sesion.Nombre)) return Unauthorized();
            using (var db = new SGTLAuditContext(conexion))
            {
                var ids = await db.Database.SqlQuery<int>(SqlUsuario,
                    new SqlParameter("@nombre", SqlDbType.NVarChar, 50) { Value = sesion.Nombre }).ToListAsync(ct);
                if (ids.Count != 1) return Unauthorized();
                int usuario = ids[0];
                var permitidos = new HashSet<string>(PermisosTableros.TablerosPara(
                    await TemasDe(db, usuario, sesion.EsAdministrador, ct)));
                if (lista.Any(f => !permitidos.Contains(f.Tablero.Trim())))
                    return Content(HttpStatusCode.Forbidden, new { mensaje = "No tenés permiso para guardar uno de los tableros." });
                using (var tx = db.Database.BeginTransaction(IsolationLevel.Serializable))
                {
                    await db.Database.ExecuteSqlCommandAsync(SqlMarcarUsuario, ct,
                        new SqlParameter("@usuario", usuario),
                        new SqlParameter("@fecha", SqlDbType.DateTime) { Value = AhoraArgentina() });
                    await BorrarFavoritosPermitidos(db, usuario, permitidos, ct);
                    for (int i = 0; i < lista.Count; i++)
                    {
                        var f = lista[i];
                        bool conLugar = f.X.HasValue && f.Y.HasValue && f.Ancho.HasValue && f.Alto.HasValue;
                        await db.Database.ExecuteSqlCommandAsync(SqlInsertarFavorito, ct,
                            new SqlParameter("@usuario", usuario),
                            new SqlParameter("@tablero", SqlDbType.VarChar, 40) { Value = f.Tablero.Trim() },
                            new SqlParameter("@orden", SqlDbType.SmallInt) { Value = i },
                            new SqlParameter("@x", SqlDbType.TinyInt) { Value = conLugar ? (object)f.X.Value : DBNull.Value },
                            new SqlParameter("@y", SqlDbType.SmallInt) { Value = conLugar ? (object)f.Y.Value : DBNull.Value },
                            new SqlParameter("@ancho", SqlDbType.TinyInt) { Value = conLugar ? (object)f.Ancho.Value : DBNull.Value },
                            new SqlParameter("@alto", SqlDbType.TinyInt) { Value = conLugar ? (object)f.Alto.Value : DBNull.Value });
                    }
                    tx.Commit();
                    return Ok(new { Personalizado = true, Cantidad = lista.Count });
                }
            }
        }
        [HttpDelete, Route("favoritos")]
        public async Task<IHttpActionResult> DeleteFavoritos(CancellationToken ct)
        {
            var sesion = await new AccesoEmail().AutenticarAsync(Request.Headers.Authorization, ct);
            if (sesion == null || string.IsNullOrWhiteSpace(sesion.Nombre)) return Unauthorized();
            using (var db = new SGTLAuditContext(conexion))
            {
                var ids = await db.Database.SqlQuery<int>(SqlUsuario,
                    new SqlParameter("@nombre", SqlDbType.NVarChar, 50) { Value = sesion.Nombre }).ToListAsync(ct);
                if (ids.Count != 1) return Unauthorized();
                int usuario = ids[0];
                await db.Database.ExecuteSqlCommandAsync(SqlBorrarFavoritos, ct, new SqlParameter("@usuario", usuario));
                await db.Database.ExecuteSqlCommandAsync(SqlBorrarUsuario, ct, new SqlParameter("@usuario", usuario));
                return Ok(new { Personalizado = false });
            }
        }
        [HttpGet, Route("facturacion")]
        public async Task<IHttpActionResult> GetFacturacion(CancellationToken ct, string fechaDesde = null, string fechaHasta = null)
        {
            DateTime desde, hasta;
            string error = LeerPeriodo(fechaDesde, fechaHasta, out desde, out hasta);
            if (error != null) return BadRequest(error);
            var sesion = await new AccesoEmail().AutenticarAsync(Request.Headers.Authorization, ct);
            if (sesion == null || string.IsNullOrWhiteSpace(sesion.Nombre)) return Unauthorized();
            using (var db = new SGTLAuditContext(conexion))
            {
                var ids = await db.Database.SqlQuery<int>(SqlUsuario,
                    new SqlParameter("@nombre", SqlDbType.NVarChar, 50) { Value = sesion.Nombre }).ToListAsync(ct);
                if (ids.Count != 1) return Unauthorized();
                if (!sesion.EsAdministrador && !await PuedeVerFacturacion(db, ids[0], ct))
                    return Content(HttpStatusCode.Forbidden, new { mensaje = "No tenés permiso para ver la facturación." });
                var filas = await db.Database.SqlQuery<FacturacionTablero>(SqlFacturacion,
                    new SqlParameter("@desde", SqlDbType.Date) { Value = desde.Date },
                    new SqlParameter("@hasta", SqlDbType.Date) { Value = hasta.Date.AddDays(1) }).ToListAsync(ct);
                return Ok(filas);
            }
        }

        [HttpGet, Route("pendiente-facturar")]
        public async Task<IHttpActionResult> GetPendienteFacturar(CancellationToken ct)
        {
            var sesion = await new AccesoEmail().AutenticarAsync(Request.Headers.Authorization, ct);
            if (sesion == null || string.IsNullOrWhiteSpace(sesion.Nombre)) return Unauthorized();
            using (var db = new SGTLAuditContext(conexion))
            {
                var ids = await db.Database.SqlQuery<int>(SqlUsuario,
                    new SqlParameter("@nombre", SqlDbType.NVarChar, 50) { Value = sesion.Nombre }).ToListAsync(ct);
                if (ids.Count != 1) return Unauthorized();
                if (!sesion.EsAdministrador && !await PuedeVerFacturacion(db, ids[0], ct))
                    return Content(HttpStatusCode.Forbidden, new { mensaje = "No tenés permiso para ver la facturación." });
                var filas = await db.Database.SqlQuery<PendienteFacturarTablero>(SqlPendienteFacturar,
                    new SqlParameter("@hoy", SqlDbType.Date) { Value = AhoraArgentina().Date }).ToListAsync(ct);
                return Ok(filas);
            }
        }
        [HttpGet, Route("del-viaje-cobro")]
        public async Task<IHttpActionResult> GetDelViajeCobro(CancellationToken ct, string fechaDesde = null, string fechaHasta = null)
        {
            DateTime desde, hasta;
            string error = LeerPeriodo(fechaDesde, fechaHasta, out desde, out hasta);
            if (error != null) return BadRequest(error);
            if (hasta.Date == DateTime.MaxValue.Date) return BadRequest("La fecha hasta está fuera del rango permitido.");
            var sesion = await new AccesoEmail().AutenticarAsync(Request.Headers.Authorization, ct);
            if (sesion == null || string.IsNullOrWhiteSpace(sesion.Nombre)) return Unauthorized();
            using (var db = new SGTLAuditContext(conexion))
            {
                var ids = await db.Database.SqlQuery<int>(SqlUsuario,
                    new SqlParameter("@nombre", SqlDbType.NVarChar, 50) { Value = sesion.Nombre }).ToListAsync(ct);
                if (ids.Count != 1) return Unauthorized();
                if (!sesion.EsAdministrador && !await PuedeVerFacturacion(db, ids[0], ct))
                    return Content(HttpStatusCode.Forbidden, new { mensaje = "No tenés permiso para ver la facturación." });
                var filas = await db.Database.SqlQuery<DelViajeCobroTablero>(SqlDelViajeCobro,
                    new SqlParameter("@desde", SqlDbType.Date) { Value = desde.Date },
                    new SqlParameter("@hasta", SqlDbType.Date) { Value = hasta.Date.AddDays(1) }).ToListAsync(ct);
                return Ok(filas);
            }
        }

        [HttpGet, Route("deuda")]
        public async Task<IHttpActionResult> GetDeuda(CancellationToken ct)
        {
            var sesion = await new AccesoEmail().AutenticarAsync(Request.Headers.Authorization, ct);
            if (sesion == null || string.IsNullOrWhiteSpace(sesion.Nombre)) return Unauthorized();
            using (var db = new SGTLAuditContext(conexion))
            {
                var ids = await db.Database.SqlQuery<int>(SqlUsuario,
                    new SqlParameter("@nombre", SqlDbType.NVarChar, 50) { Value = sesion.Nombre }).ToListAsync(ct);
                if (ids.Count != 1) return Unauthorized();
                if (!sesion.EsAdministrador && !await PuedeVerFacturacion(db, ids[0], ct))
                    return Content(HttpStatusCode.Forbidden, new { mensaje = "No tenés permiso para ver la facturación." });
                var filas = await db.Database.SqlQuery<DeudaTablero>(SqlDeuda,
                    new SqlParameter("@hoy", SqlDbType.Date) { Value = AhoraArgentina().Date }).ToListAsync(ct);
                return Ok(filas);
            }
        }
        [HttpGet, Route("embudo-presupuestos")]
        public async Task<IHttpActionResult> GetEmbudoPresupuestos(CancellationToken ct, string fechaDesde = null, string fechaHasta = null)
        {
            DateTime desde, hasta;
            string error = LeerPeriodo(fechaDesde, fechaHasta, out desde, out hasta);
            if (error != null) return BadRequest(error);
            if (hasta.Date == DateTime.MaxValue.Date) return BadRequest("La fecha hasta está fuera del rango permitido.");
            var sesion = await new AccesoEmail().AutenticarAsync(Request.Headers.Authorization, ct);
            if (sesion == null || string.IsNullOrWhiteSpace(sesion.Nombre)) return Unauthorized();
            using (var db = new SGTLAuditContext(conexion))
            {
                var ids = await db.Database.SqlQuery<int>(SqlUsuario,
                    new SqlParameter("@nombre", SqlDbType.NVarChar, 50) { Value = sesion.Nombre }).ToListAsync(ct);
                if (ids.Count != 1) return Unauthorized();
                if (!sesion.EsAdministrador && !(await TemasDe(db, ids[0], false, ct)).Contains("viajes"))
                    return Content(HttpStatusCode.Forbidden, new { mensaje = "No tenés permiso para ver los tableros de viajes." });
                var filas = await db.Database.SqlQuery<PresupuestoEmbudoTablero>(SqlEmbudoPresupuestos,
                    new SqlParameter("@desde", SqlDbType.Date) { Value = desde.Date },
                    new SqlParameter("@hasta", SqlDbType.Date) { Value = hasta.Date.AddDays(1) },
                    new SqlParameter("@hoy", SqlDbType.Date) { Value = AhoraArgentina().Date }).ToListAsync(ct);
                return Ok(filas);
            }
        }
        [HttpGet, Route("viajes")]
        public async Task<IHttpActionResult> GetViajes(CancellationToken ct, string fechaDesde = null, string fechaHasta = null)
        {
            DateTime desde, hasta;
            string error = LeerPeriodo(fechaDesde, fechaHasta, out desde, out hasta);
            if (error != null) return BadRequest(error);
            var sesion = await new AccesoEmail().AutenticarAsync(Request.Headers.Authorization, ct);
            if (sesion == null || string.IsNullOrWhiteSpace(sesion.Nombre)) return Unauthorized();
            using (var db = new SGTLAuditContext(conexion))
            {
                var ids = await db.Database.SqlQuery<int>(SqlUsuario,
                    new SqlParameter("@nombre", SqlDbType.NVarChar, 50) { Value = sesion.Nombre }).ToListAsync(ct);
                if (ids.Count != 1) return Unauthorized();
                if (!sesion.EsAdministrador && !await PuedeVerViajes(db, ids[0], ct))
                    return Content(HttpStatusCode.Forbidden, new { mensaje = "No tenés permiso para ver los viajes." });
                var filas = await db.Database.SqlQuery<ViajePeriodo>(SqlViajesPeriodo,
                    new SqlParameter("@desde", SqlDbType.Date) { Value = desde.Date },
                    new SqlParameter("@hasta", SqlDbType.Date) { Value = hasta.Date.AddDays(1) }).ToListAsync(ct);
                return Ok(filas);
            }
        }
        [HttpGet, Route("destinos")]
        public async Task<IHttpActionResult> GetDestinos(CancellationToken ct, string fechaDesde = null, string fechaHasta = null)
        {
            DateTime desde, hasta;
            string error = LeerPeriodo(fechaDesde, fechaHasta, out desde, out hasta);
            if (error != null) return BadRequest(error);
            var sesion = await new AccesoEmail().AutenticarAsync(Request.Headers.Authorization, ct);
            if (sesion == null || string.IsNullOrWhiteSpace(sesion.Nombre)) return Unauthorized();
            using (var db = new SGTLAuditContext(conexion))
            {
                var ids = await db.Database.SqlQuery<int>(SqlUsuario,
                    new SqlParameter("@nombre", SqlDbType.NVarChar, 50) { Value = sesion.Nombre }).ToListAsync(ct);
                if (ids.Count != 1) return Unauthorized();
                if (!sesion.EsAdministrador && !await PuedeVerViajes(db, ids[0], ct))
                    return Content(HttpStatusCode.Forbidden, new { mensaje = "No tenés permiso para ver los viajes." });
                var filas = await db.Database.SqlQuery<ViajeDestino>(SqlDestinosPeriodo,
                    new SqlParameter("@desde", SqlDbType.Date) { Value = desde.Date },
                    new SqlParameter("@hasta", SqlDbType.Date) { Value = hasta.Date.AddDays(1) }).ToListAsync(ct);
                return Ok(filas);
            }
        }
        private static string LeerPeriodo(string fechaDesde, string fechaHasta, out DateTime desde, out DateTime hasta)
        {
            hasta = DateTime.MinValue;
            if (!LeerFecha(fechaDesde, out desde) || !LeerFecha(fechaHasta, out hasta))
                return "Elegí el período con fechas en formato AAAA-MM-DD.";
            if (hasta < desde) return "La fecha hasta tiene que ser posterior a la fecha desde.";
            if ((hasta - desde).TotalDays > MaximoDiasPeriodo) return "Elegí un período de hasta 3 años.";
            return null;
        }
        private static bool LeerFecha(string texto, out DateTime fecha)
        {
            fecha = DateTime.MinValue;
            if (string.IsNullOrWhiteSpace(texto)) return false;
            string solo = texto.Trim();
            if (solo.Length > 10) solo = solo.Substring(0, 10);
            return DateTime.TryParseExact(solo, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out fecha);
        }
        private static async Task<string[]> TemasDe(SGTLAuditContext db, int usuario, bool esAdmin, CancellationToken ct)
        {
            if (esAdmin) return PermisosTableros.TemasPara(true, false, null);
            int chofer = await db.Database.SqlQuery<int>(SqlEsChofer, new SqlParameter("@usuario", usuario)).SingleAsync(ct);
            if (chofer == 1) return PermisosTableros.TemasPara(false, true, null);
            var menus = await db.Database.SqlQuery<string>(SqlMenus, new SqlParameter("@usuario", usuario)).ToListAsync(ct);
            return PermisosTableros.TemasPara(false, false, menus);
        }
        private static async Task BorrarFavoritosPermitidos(SGTLAuditContext db, int usuario, HashSet<string> permitidos, CancellationToken ct)
        {
            if (permitidos.Count == 0) return;
            var parametros = new List<SqlParameter> { new SqlParameter("@usuario", usuario) };
            var marcas = new List<string>();
            int i = 0;
            foreach (string clave in permitidos)
            {
                marcas.Add("@t" + i);
                parametros.Add(new SqlParameter("@t" + i, SqlDbType.VarChar, 40) { Value = clave });
                i++;
            }
            string sql = "DELETE FROM dbo.TABLEROS_FAVORITOS WHERE Usuario_ID = @usuario AND Tablero IN (" + string.Join(", ", marcas) + ");";
            await db.Database.ExecuteSqlCommandAsync(sql, ct, parametros.ToArray());
        }
        private static async Task<bool> PuedeVerFacturacion(SGTLAuditContext db, int usuario, CancellationToken ct)
        {
            var temas = await TemasDe(db, usuario, false, ct);
            return temas.Contains("facturacion");
        }
        private static async Task<bool> PuedeVerViajes(SGTLAuditContext db, int usuario, CancellationToken ct)
        {
            var temas = await TemasDe(db, usuario, false, ct);
            return temas.Contains("viajes") || temas.Contains("flota") || temas.Contains("choferes");
        }
        private static string Validar(List<FavoritoTablero> lista)
        {
            if (lista.Count > MaximoFavoritos) return "Hay demasiados tableros. Sacá alguno y probá de nuevo.";
            var vistos = new HashSet<string>(StringComparer.Ordinal);
            foreach (var f in lista)
            {
                string clave = f == null || f.Tablero == null ? "" : f.Tablero.Trim();
                if (!FormatoTablero.IsMatch(clave)) return "Uno de los tableros no existe. Recargá la pantalla y probá de nuevo.";
                if (PermisosTableros.TemaDeTablero(clave) == null) return "Uno de los tableros no existe. Recargá la pantalla y probá de nuevo.";
                if (!vistos.Add(clave)) return "Un tablero está repetido. Recargá la pantalla y probá de nuevo.";
                if (!f.X.HasValue && !f.Y.HasValue && !f.Ancho.HasValue && !f.Alto.HasValue) continue;
                if (!(f.X.HasValue && f.Y.HasValue && f.Ancho.HasValue && f.Alto.HasValue))
                    return "El lugar de un tablero no es válido. Restablecé el dashboard y probá de nuevo.";
                if (f.X < 0 || f.X > 11 || f.Ancho < 1 || f.Ancho > 12 - f.X || f.Y < 0 || f.Alto < 1 || f.Alto > 255)
                    return "El lugar de un tablero no es válido. Restablecé el dashboard y probá de nuevo.";
            }
            return null;
        }
        private static DateTime AhoraArgentina()
        {
            try
            {
                var zona = TimeZoneInfo.FindSystemTimeZoneById("Argentina Standard Time");
                return TimeZoneInfo.ConvertTimeFromUtc(DateTime.UtcNow, zona);
            }
            catch (TimeZoneNotFoundException)
            {
                return DateTime.UtcNow.AddHours(-3);
            }
        }
    }
    public sealed class FavoritoTablero
    {
        public string Tablero { get; set; }
        public int? X { get; set; }
        public int? Y { get; set; }
        public int? Ancho { get; set; }
        public int? Alto { get; set; }
    }
    public sealed class FavoritosEntrada
    {
        public List<FavoritoTablero> Favoritos { get; set; }
    }
    public sealed class FacturacionTablero
    {
        public int ClienteID { get; set; }
        public string Cliente { get; set; }
        public DateTime Fecha { get; set; }
        public decimal Total { get; set; }
        public int Comprobantes { get; set; }
    }
    public sealed class PendienteFacturarTablero
    {
        public int ClienteID { get; set; }
        public string Cliente { get; set; }
        public decimal SinProforma { get; set; }
        public decimal EnProforma { get; set; }
        public int ViajesSinProforma { get; set; }
        public int ViajesEnProforma { get; set; }
        public int? DiasSinProforma { get; set; }
        public int? DiasEnProforma { get; set; }
        public int ViajesSinImporte { get; set; }
    }
    public sealed class DelViajeCobroTablero
    {
        public int ClienteID { get; set; }
        public string Cliente { get; set; }
        public int Comprobantes { get; set; }
        public int Muestra { get; set; }
        public int Pendientes { get; set; }
        public int SinFechas { get; set; }
        public int SinImporte { get; set; }
        public int ConCreditos { get; set; }
        public decimal? DiasFacturar { get; set; }
        public decimal? DiasCobrar { get; set; }
    }
    public sealed class PresupuestoEmbudoTablero
    {
        public int PresupuestoID { get; set; }
        public int? ClienteID { get; set; }
        public string Cliente { get; set; }
        public DateTime FechaAlta { get; set; }
        public string Estado { get; set; }
        public bool ConViaje { get; set; }
        public bool Facturado { get; set; }
        public int? DiasPendiente { get; set; }
    }
    public sealed class DeudaTablero
    {
        public int ClienteID { get; set; }
        public string Cliente { get; set; }
        public decimal Vencida { get; set; }
        public decimal PorVencer { get; set; }
        public int ComprobantesVencidos { get; set; }
        public DateTime? VencimientoMasViejo { get; set; }
        public decimal Vencida1a30 { get; set; }
        public decimal Vencida31a60 { get; set; }
        public decimal Vencida61a90 { get; set; }
        public decimal VencidaMas90 { get; set; }
    }
    public sealed class ViajePeriodo
    {
        public int Viaje_ID { get; set; }
        public DateTime Fecha_Inicio { get; set; }
        public DateTime Fecha_Fin { get; set; }
        public string Distancia_KM { get; set; }
        public string Estado { get; set; }
        public string Resultado_Entrega { get; set; }
        public bool Falso_Flete { get; set; }
        public int ChoferID { get; set; }
        public int CamionID { get; set; }
        public string Chofer { get; set; }
        public string Dominio { get; set; }
        public int ClienteID { get; set; }
        public string Cliente { get; set; }
        public string Origen { get; set; }
        public string Destino { get; set; }
        public decimal? Importe { get; set; }
    }
    public sealed class ViajeDestino
    {
        public int Viaje_ID { get; set; }
        public DateTime Fecha_Fin { get; set; }
        public string Estado { get; set; }
        public string Cliente { get; set; }
        public string Origen { get; set; }
        public string Destino { get; set; }
        public int ProvID { get; set; }
        public string Provincia { get; set; }
        public int LocID { get; set; }
        public string Localidad { get; set; }
        public string Distancia_KM { get; set; }
        public decimal? Importe { get; set; }
        public int OrigenProvID { get; set; }
        public string OrigenProvincia { get; set; }
    }
}