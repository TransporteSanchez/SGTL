using System;
using System.Collections.Generic;
using System.Data.Entity;
using System.Data.SqlClient;
using System.Globalization;
using System.Linq;

namespace WebApi_TransporteSanchez.Tarifas
{
    public static class TarifarioRevisar
    {
        public class Fila
        {
            public int Revisar_ID { get; set; }
            public string Tipo { get; set; }
            public int? Presupuesto_ID { get; set; }
            public int? Viaje_ID { get; set; }
            public int? Proforma_ID { get; set; }
            public int? Comprobante_ID { get; set; }
            public int? ClienteID { get; set; }
            public string Cliente { get; set; }
            public string Documento { get; set; }
            public decimal? Importe_Anterior { get; set; }
            public decimal? Importe_Nuevo { get; set; }
            public int? Vuelta_Nueva { get; set; }
            public string Tabla { get; set; }
            public string Tipo_Cambio { get; set; }
            public string Motivo { get; set; }
            public DateTime Fecha { get; set; }
            public string Usuario { get; set; }
            public string Que_Hacer { get; set; }
            public bool? Unico { get; set; }
        }

        private class ViajeAnulado
        {
            public int Revisar_ID { get; set; }
            public int Viaje_ID { get; set; }
            public int ClienteID { get; set; }
            public int CamionID { get; set; }
            public DateTime Fecha_Inicio { get; set; }
            public string Distancia_KM { get; set; }
            public string Tarifa_Modo { get; set; }
            public int? Vuelta { get; set; }
            public int? Vuelta_Nueva { get; set; }
            public bool Falso_Flete { get; set; }
            public int Estadia_Modulos { get; set; }
            public decimal? Vuelta_Vacia_Porcentaje { get; set; }
            public decimal? Importe { get; set; }
        }

        public class Recalculado
        {
            public int Viaje_ID { get; set; }
            public decimal? Importe_Anterior { get; set; }
            public decimal Importe_Nuevo { get; set; }
        }

        private static SqlParameter P(string n, object v) { return new SqlParameter(n, v ?? DBNull.Value); }

        private const string SELECT_PENDIENTES =
            "SELECT r.Revisar_ID, r.Tipo, r.Presupuesto_ID, r.Viaje_ID, r.Proforma_ID, r.Comprobante_ID, r.ClienteID, " +
            "ISNULL(cl.Razon_Social, '') AS Cliente, r.Documento, r.Importe_Anterior, r.Importe_Nuevo, r.Vuelta_Nueva, c.Tabla, c.Tipo AS Tipo_Cambio, " +
            "c.Motivo, c.Fecha, c.Usuario, CAST(NULL AS nvarchar(300)) AS Que_Hacer, CAST(NULL AS bit) AS Unico " +
            "FROM dbo.TARIFARIO_REVISAR r JOIN dbo.TARIFARIO_CAMBIOS c ON c.Cambio_ID = r.Cambio_ID " +
            "LEFT JOIN dbo.CLIENTES cl ON cl.Cliente_ID = r.ClienteID " +
            "WHERE r.Resuelto_Fecha IS NULL ";

        public static List<Fila> Pendientes(DbContext db, int presupuestoId = 0, int proformaId = 0, int viajeId = 0)
        {
            string filtro = presupuestoId > 0 ? "AND r.Presupuesto_ID = @id " : proformaId > 0 ? "AND r.Proforma_ID = @id AND r.Tipo = N'Proforma' "
                : viajeId > 0 ? "AND r.Viaje_ID = @id " : "";
            int id = presupuestoId > 0 ? presupuestoId : proformaId > 0 ? proformaId : viajeId;
            var filas = db.Database.SqlQuery<Fila>(SELECT_PENDIENTES + filtro
                + "ORDER BY c.Fecha DESC, r.Revisar_ID", P("@id", id)).ToList();
            foreach (var f in filas) f.Que_Hacer = QueHacer(f);
            if (id > 0)
                foreach (var f in filas.Where(x => x.Tipo_Cambio == "Orden del día" && x.Vuelta_Nueva == 1))
                    f.Unico = OrdenDelDia.EsUnico(db, f.Viaje_ID, f.Presupuesto_ID);
            return filas;
        }

        public static string QueHacer(Fila f)
        {
            if (f.Tipo == "Viaje")
                return "Decidir si se actualiza el precio.";
            if (f.Tipo == "Presupuesto")
                return f.Vuelta_Nueva.HasValue ? "Decidir si se vuelve a Pendiente y se reenvía." : "Reenviárselo al cliente desde Ver PDF.";
            if (f.Tipo == "Proforma")
                return "Anular la proforma " + (f.Documento ?? "") + " y generarla de nuevo.";
            decimal diferencia = (f.Importe_Nuevo ?? 0) - (f.Importe_Anterior ?? 0);
            return "Una nota de " + (diferencia < 0 ? "crédito" : "débito") + " por " + TarifarioCalculo.Pesos(Math.Abs(diferencia))
                + (string.IsNullOrEmpty(f.Documento) ? "" : " sobre " + f.Documento) + ".";
        }

        public static string TipoPendiente(DbContext db, int revisarId)
        {
            return db.Database.SqlQuery<string>("SELECT Tipo FROM dbo.TARIFARIO_REVISAR WHERE Revisar_ID = @id AND Resuelto_Fecha IS NULL",
                P("@id", revisarId)).FirstOrDefault();
        }

        public static int Resolver(DbContext db, string usuario, string como, int revisarId = 0, int presupuestoId = 0, int viajeId = 0)
        {
            string filtro = revisarId > 0 ? "Revisar_ID = @id" : viajeId > 0 ? "Viaje_ID = @id AND Tipo = N'Viaje'"
                : "Presupuesto_ID = @id AND Tipo = N'Presupuesto'";
            return db.Database.ExecuteSqlCommand(
                "UPDATE dbo.TARIFARIO_REVISAR SET Resuelto_Fecha = @f, Resuelto_Usuario = @u, Resuelto_Como = @como WHERE " + filtro + " AND Resuelto_Fecha IS NULL",
                P("@f", AhoraArgentina()), P("@u", Recortar(usuario, 50)), P("@como", Recortar(como, 300)),
                P("@id", revisarId > 0 ? revisarId : viajeId > 0 ? viajeId : presupuestoId));
        }
        public static List<Recalculado> AlAnularProforma(DbContext db, int proformaId, string usuario)
        {
            var recalculados = new List<Recalculado>();
            var viajes = db.Database.SqlQuery<ViajeAnulado>(
                "SELECT r.Revisar_ID, v.Viaje_ID, ISNULL(v.ClienteID, 0) AS ClienteID, ISNULL(v.CamionID, 0) AS CamionID, v.Fecha_Inicio, " +
                "RTRIM(ISNULL(v.Distancia_KM, '')) AS Distancia_KM, ISNULL(v.Tarifa_Modo, 'Fija') AS Tarifa_Modo, v.Vuelta, " +
                "r.Vuelta_Nueva, v.Falso_Flete, v.Estadia_Modulos, v.Vuelta_Vacia_Porcentaje, v.Importe " +
                "FROM dbo.TARIFARIO_REVISAR r JOIN dbo.VIAJES v ON v.Viaje_ID = r.Viaje_ID " +
                "WHERE r.Proforma_ID = @p AND r.Tipo = N'Proforma' AND r.Resuelto_Fecha IS NULL", P("@p", proformaId)).ToList();
            var ahora = AhoraArgentina();
            foreach (var v in viajes)
            {
                decimal km;
                var r = TarifarioCalculo.Calcular(db, new TarifarioCalculo.Pedido
                {
                    ViajeId = v.Viaje_ID,
                    ClienteID = v.ClienteID,
                    UsaTarifario = true,
                    PorKm = v.Tarifa_Modo == "Km",
                    FechaInicio = v.Fecha_Inicio,
                    CamionID = v.CamionID,
                    Km = decimal.TryParse(v.Distancia_KM.Replace(',', '.'), NumberStyles.Number, CultureInfo.InvariantCulture, out km) ? km : (decimal?)null,
                    Vuelta = v.Vuelta_Nueva ?? v.Vuelta,
                    FalsoFlete = v.Falso_Flete,
                    EstadiaModulos = v.Estadia_Modulos,
                    VueltaVaciaPorcentaje = v.Vuelta_Vacia_Porcentaje ?? 0m
                });
                string como;
                if (r.Ok)
                {
                    db.Database.ExecuteSqlCommand(
                        "UPDATE dbo.VIAJES SET TarifarioID=@t, Vuelta=@vuelta, Importe_Base=@base, Tarifa_Detalle=@tdet, Importe=@imp, Importe_Detalle=@idet WHERE Viaje_ID=@id",
                        P("@t", r.TarifarioID), P("@vuelta", r.AplicaVuelta ? r.Vuelta : null), P("@base", r.ImporteBase), P("@tdet", r.TarifaDetalle),
                        P("@imp", r.Importe), P("@idet", r.ImporteDetalle), P("@id", v.Viaje_ID));
                    recalculados.Add(new Recalculado { Viaje_ID = v.Viaje_ID, Importe_Anterior = v.Importe, Importe_Nuevo = r.Importe });
                    como = "Proforma anulada: el viaje se recalculó (" + TarifarioCalculo.Pesos(r.Importe) + ").";
                    try
                    {
                        db.Database.ExecuteSqlCommand(
                            "INSERT INTO AUDITORIA (Fecha,Usuario,Accion,Entidad,Clave,Valores_Anteriores,Valores_Nuevos,Origen) " +
                            "VALUES (GETDATE(),@u,'UPDATE','VIAJES',@k,@ant,@nue,NULL)",
                            P("@u", Recortar(usuario, 20)), P("@k", "Viaje_ID=" + v.Viaje_ID),
                            P("@ant", "Importe " + TarifarioImpacto.Pesos(v.Importe)),
                            P("@nue", "Importe recalculado al anular la proforma, por un cambio de tarifa: " + TarifarioCalculo.Pesos(r.Importe)));
                    }
                    catch { }
                }
                else
                    como = "Proforma anulada; el viaje no se pudo recalcular: " + r.Mensaje;
                db.Database.ExecuteSqlCommand(
                    "UPDATE dbo.TARIFARIO_REVISAR SET Resuelto_Fecha = @f, Resuelto_Usuario = @u, Resuelto_Como = @como WHERE Revisar_ID = @id",
                    P("@f", ahora), P("@u", Recortar(usuario, 50)), P("@como", Recortar(como, 300)), P("@id", v.Revisar_ID));
            }
            return recalculados;
        }

        private static DateTime AhoraArgentina()
        {
            return TimeZoneInfo.ConvertTimeBySystemTimeZoneId(DateTime.UtcNow, "Argentina Standard Time");
        }

        private static string Recortar(string s, int max)
        {
            s = string.IsNullOrWhiteSpace(s) ? "sistema" : s.Trim();
            return s.Length > max ? s.Substring(0, max) : s;
        }
    }
}
