using System;
using System.Collections.Generic;
using System.Data.Entity;
using System.Data.Entity.Infrastructure;
using System.Data.Entity.Validation;
using System.Data.SqlClient;
using System.Diagnostics;
using System.Globalization;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Text;
using System.Web.Http;
using WebApi_TransporteSanchez.Security;
using WebApi_TransporteSanchez.Services.WhatsApp;
using WebApi_TransporteSanchez.Tarifas;
using WebApi_TransporteSanchez.Viajes;

namespace WebApi_TransporteSanchez.Controllers
{
    public class ViajesController : ApiController
    {
        private readonly ViajeWhatsAppDispatcher _whatsAppDispatcher;

        public ViajesController()
            : this(new ViajeWhatsAppDispatcher(new WhatsAppCloudApiNotifier()))
        {
        }

        public ViajesController(ViajeWhatsAppDispatcher whatsAppDispatcher)
        {
            _whatsAppDispatcher = whatsAppDispatcher ?? new ViajeWhatsAppDispatcher(new WhatsAppCloudApiNotifier());
        }

        public class ViajeDto
        {
            public int Viaje_ID { get; set; }
            public int OrigenID { get; set; }
            public int DestinoID { get; set; }
            public string Distancia_KM { get; set; }
            public string Num_Remito { get; set; }
            public string Num_de_Carga { get; set; }
            public System.DateTime Fecha_Inicio { get; set; }
            public System.DateTime Fecha_Fin { get; set; }
            public int ChoferID { get; set; }
            public int CamionID { get; set; }
            public int ClienteID { get; set; }
            public System.DateTime Fecha_Alta { get; set; }
            public string Usu_Alta { get; set; }
            public System.DateTime Fecha_Modi { get; set; }
            public string Usu_Modi { get; set; }

            public string Num_Transporte { get; set; }

            public int? TarifarioID { get; set; }
            public string Tarifa_Modo { get; set; }
            public int? Vuelta { get; set; }
            public int Estadia_Modulos { get; set; }
            public bool Falso_Flete { get; set; }
            public string Adicionales { get; set; }
            public decimal? Vuelta_Vacia_Porcentaje { get; set; }

            public decimal? Importe_Base { get; set; }
            public string Tarifa_Detalle { get; set; }
            public decimal? Importe { get; set; }
            public string Importe_Detalle { get; set; }

            public string Km_Manual_Motivo { get; set; }
            public string Km_Manual_Error_Google { get; set; }
            public string Cambio_Motivo { get; set; }

            public string Estado { get; set; }
            public string Resultado_Entrega { get; set; }
            public DateTime? Fecha_Entrega { get; set; }
            public string Tipo_Cliente { get; set; }
            public bool Tiene_Evidencia { get; set; }

            public bool Facturada { get; set; }

            public int? Presupuesto_ID { get; set; }

            public int? EnProforma_ID { get; set; }
            public string EnProforma_Numero { get; set; }
            public string EnProforma_Estado { get; set; }
        }

        public class EvidenciaDto
        {
            public string Nombre_Archivo { get; set; }
            public string Content_Type { get; set; }
            public string ContenidoBase64 { get; set; }
        }

        private class EvidenciaRow
        {
            public string Nombre_Archivo { get; set; }
            public string Content_Type { get; set; }
            public byte[] Archivo { get; set; }
        }

        public class CambioEstadoViajeDto
        {
            public string Estado { get; set; }
            public string Resultado_Entrega { get; set; }
            public DateTime? Fecha_Entrega { get; set; }
            public string Motivo { get; set; }
        }

        public class ViajeGrillaDto
        {
            public int Viaje_ID { get; set; }
            public DateTime Fecha_Inicio { get; set; }
            public DateTime Fecha_Fin { get; set; }
            public string Origen { get; set; }
            public string Destino { get; set; }
            public string Num_Remito { get; set; }
            public string Num_de_Carga { get; set; }
            public string Num_Transporte { get; set; }
            public string Distancia_KM { get; set; }
            public int OrigenID { get; set; }
            public int DestinoID { get; set; }
            public int ChoferID { get; set; }
            public int CamionID { get; set; }
            public int ClienteID { get; set; }
            public string Cliente { get; set; }
            public int? TarifarioID { get; set; }
            public string Tarifa_Modo { get; set; }
            public int? Vuelta { get; set; }
            public int Estadia_Modulos { get; set; }
            public bool Falso_Flete { get; set; }
            public string Adicionales { get; set; }
            public decimal? Vuelta_Vacia_Porcentaje { get; set; }
            public decimal? Importe_Base { get; set; }
            public string Tarifa_Detalle { get; set; }
            public decimal? Importe { get; set; }
            public string Importe_Detalle { get; set; }
            public string Estado { get; set; }
            public string Resultado_Entrega { get; set; }
            public DateTime? Fecha_Entrega { get; set; }
            public string Tipo_Cliente { get; set; }
            public bool Tiene_Evidencia { get; set; }
            public bool Tiene_Gastos { get; set; }
            public bool Facturada { get; set; }
            public int? Presupuesto_ID { get; set; }
            public int? EnProforma_ID { get; set; }
            public string EnProforma_Numero { get; set; }
            public string EnProforma_Estado { get; set; }
            public string Cancelado_Motivo { get; set; }
            public DateTime? Cancelado_Fecha { get; set; }
            public string Cancelado_Usuario { get; set; }
            public int? Cancelado_Presupuesto_ID { get; set; }
            public string Sin_Carga_Observacion { get; set; }
        }

        private class EstadoViajeRow
        {
            public int Viaje_ID { get; set; }
            public string Estado { get; set; }
            public string Num_Remito { get; set; }
            public string Num_de_Carga { get; set; }
            public string Num_Transporte { get; set; }
            public int? TarifarioID { get; set; }
            public DateTime Fecha_Inicio { get; set; }
            public string Tipo_Cliente { get; set; }
            public bool Tiene_Evidencia { get; set; }
        }

        public const string EstadoRegistrado = "Registrado";
        public const string EstadoEnViaje = "En_viaje";
        public const string EstadoEntregado = "Entregado";
        public const string EstadoListoParaFacturar = "Listo_para_facturar";
        public const string EstadoFacturado = "Facturado";
        public const string EstadoCancelado = "Cancelado";
        public const string EstadoSinCarga = "Sin_carga";

        private static readonly string[] FlujoConPlataforma = { EstadoRegistrado, EstadoListoParaFacturar, EstadoFacturado };
        private static readonly string[] FlujoDirecto = { EstadoRegistrado, EstadoEnViaje, EstadoEntregado, EstadoFacturado };
        private static readonly string[] ResultadosEntrega = { "Completa", "Parcial", "Rechazo" };

        private static readonly string[] TiposEvidencia = { "image/jpeg", "image/png", "image/webp", "application/pdf" };
        private const int MaxBytesEvidencia = 5 * 1024 * 1024;

        private static bool EsConPlataforma(string tipoCliente)
        {
            return tipoCliente == ClientesController.TipoConPlataforma;
        }

        private static string[] FlujoEstados(string tipoCliente)
        {
            return EsConPlataforma(tipoCliente) ? FlujoConPlataforma : FlujoDirecto;
        }

        private const string SQL_FACTURADA =
            "CAST(CASE WHEN EXISTS (SELECT 1 FROM dbo.COMPROBANTES_PROFORMAS cp " +
            "JOIN dbo.COMPROBANTES c ON c.Comprobante_ID = cp.ComprobanteID " +
            "WHERE cp.Vigente = 1 AND c.Impacto = 'D' AND c.Estado = 'EMITIDO' AND (" +
            "EXISTS (SELECT 1 FROM dbo.PROFORMAS_VIAJES pv WHERE pv.ProformaID = cp.ProformaID AND pv.ViajeID = v.Viaje_ID) " +
            "OR EXISTS (SELECT 1 FROM dbo.PROFORMA_DETALLE pd WHERE pd.Proforma_ID = cp.ProformaID " +
            "AND UPPER(LTRIM(RTRIM(ISNULL(pd.Codigo,'')))) = 'V' + CONVERT(varchar(11), v.Viaje_ID)))) THEN 1 ELSE 0 END AS bit)";

        private const string SELECT_GRILLA =
            "SELECT v.Viaje_ID, v.Fecha_Inicio, v.Fecha_Fin, ISNULL(o.Descripcion,'') AS Origen, ISNULL(d.Descripcion,'') AS Destino, " +
            "RTRIM(ISNULL(v.Num_Remito,'')) AS Num_Remito, RTRIM(ISNULL(v.Num_de_Carga,'')) AS Num_de_Carga, RTRIM(ISNULL(v.Num_Transporte,'')) AS Num_Transporte, " +
            "RTRIM(ISNULL(v.Distancia_KM,'')) AS Distancia_KM, v.OrigenID, v.DestinoID, v.ChoferID, v.CamionID, v.ClienteID, ISNULL(c.Razon_Social,'') AS Cliente, " +
            "v.TarifarioID, v.Tarifa_Modo, v.Vuelta, v.Estadia_Modulos, v.Falso_Flete, v.Adicionales, v.Vuelta_Vacia_Porcentaje, v.Importe_Base, v.Tarifa_Detalle, " +
            "v.Importe, v.Importe_Detalle, v.Estado, v.Resultado_Entrega, v.Fecha_Entrega, " +
            "ISNULL(c.Tipo_Cliente,'Directo') AS Tipo_Cliente, " +
            "CAST(CASE WHEN EXISTS (SELECT 1 FROM VIAJE_EVIDENCIA e WHERE e.Viaje_ID = v.Viaje_ID) THEN 1 ELSE 0 END AS bit) AS Tiene_Evidencia, " +
            "CAST(CASE WHEN EXISTS (SELECT 1 FROM dbo.VIAJE_GASTOS g WHERE g.Viaje_ID = v.Viaje_ID) THEN 1 ELSE 0 END AS bit) AS Tiene_Gastos, " +
            SQL_FACTURADA + " AS Facturada, " +
            "(SELECT TOP (1) ps.Presupuesto_ID FROM dbo.PRESUPUESTOS ps WHERE ps.ViajeID = v.Viaje_ID) AS Presupuesto_ID, " +
            "pf.Proforma_ID AS EnProforma_ID, ISNULL(pf.Numero,'') AS EnProforma_Numero, ISNULL(pf.Estado,'') AS EnProforma_Estado, " +
            "v.Cancelado_Motivo, v.Cancelado_Fecha, v.Cancelado_Usuario, v.Cancelado_Presupuesto_ID, v.Sin_Carga_Observacion " +
            "FROM VIAJES v " +
            "LEFT JOIN ORIGEN o ON o.Origen_ID = v.OrigenID " +
            "LEFT JOIN DESTINO d ON d.Destino_ID = v.DestinoID " +
            "LEFT JOIN CLIENTES c ON c.Cliente_ID = v.ClienteID " +
            OUTER_APPLY_PROFORMA;

        private const string OUTER_APPLY_PROFORMA =
            "OUTER APPLY (SELECT TOP (1) p.Proforma_ID, p.Numero, p.Estado FROM dbo.PROFORMAS p " +
            "WHERE p.Estado NOT IN ('Anulada', 'Eliminada') AND (" +
            "EXISTS (SELECT 1 FROM dbo.PROFORMAS_VIAJES pv WHERE pv.ProformaID = p.Proforma_ID AND pv.ViajeID = v.Viaje_ID) " +
            "OR EXISTS (SELECT 1 FROM dbo.PROFORMA_DETALLE pd WHERE pd.Proforma_ID = p.Proforma_ID " +
            "AND UPPER(LTRIM(RTRIM(ISNULL(pd.Codigo,'')))) = 'V' + CONVERT(varchar(11), v.Viaje_ID))) " +
            "ORDER BY p.Proforma_ID DESC) pf ";

        private class ProformaDelViaje { public int Proforma_ID { get; set; } public string Numero { get; set; } public string Estado { get; set; } }

        private static ProformaDelViaje ProformaQueIncluye(DbContext db, int viajeId)
        {
            return db.Database.SqlQuery<ProformaDelViaje>(
                "SELECT pf.Proforma_ID, ISNULL(pf.Numero,'') AS Numero, pf.Estado FROM VIAJES v " + OUTER_APPLY_PROFORMA +
                "WHERE v.Viaje_ID=@id AND pf.Proforma_ID IS NOT NULL", P("@id", viajeId)).FirstOrDefault();
        }

        private static bool BloqueaPorProforma(ProformaDelViaje pf)
        {
            return pf != null && (pf.Estado == "Generada" || pf.Estado == "Aceptada");
        }

        private static string TextoProforma(ProformaDelViaje pf)
        {
            return (string.IsNullOrEmpty(pf.Numero) ? "#" + pf.Proforma_ID : pf.Numero) + " (" + pf.Estado + ")";
        }

        private const string SELECT_ESTADO =
            "SELECT v.Viaje_ID, v.Estado, RTRIM(ISNULL(v.Num_Remito,'')) AS Num_Remito, RTRIM(ISNULL(v.Num_de_Carga,'')) AS Num_de_Carga, " +
            "RTRIM(ISNULL(v.Num_Transporte,'')) AS Num_Transporte, v.TarifarioID, v.Fecha_Inicio, " +
            "ISNULL(c.Tipo_Cliente,'Directo') AS Tipo_Cliente, " +
            "CAST(CASE WHEN EXISTS (SELECT 1 FROM VIAJE_EVIDENCIA e WHERE e.Viaje_ID = v.Viaje_ID) THEN 1 ELSE 0 END AS bit) AS Tiene_Evidencia " +
            "FROM VIAJES v LEFT JOIN CLIENTES c ON c.Cliente_ID = v.ClienteID ";

        private static string Cn() { return ConnectionStringHelper.GetConnectionString("SGTLEntities"); }
        private static SqlParameter P(string n, object v) { return new SqlParameter(n, v ?? DBNull.Value); }
        private static string UsuarioCorto(string u)
        {
            u = string.IsNullOrWhiteSpace(u) ? "sistema" : u.Trim();
            return u.Length > 20 ? u.Substring(0, 20) : u;
        }

        internal static string EstadoActual(DbContext db, int id)
        {
            return db.Database.SqlQuery<string>("SELECT Estado FROM VIAJES WHERE Viaje_ID=@id", P("@id", id)).FirstOrDefault();
        }

        private static bool EsRegistrado(string estado)
        {
            return string.IsNullOrEmpty(estado) || estado == EstadoRegistrado;
        }

        private static string Recortar(string s, int max)
        {
            s = (s ?? "").Trim();
            return s.Length > max ? s.Substring(0, max) : s;
        }

        private static void AuditarKmManual(int viajeId, ViajeDto v, string usuario)
        {
            if (string.IsNullOrWhiteSpace(v.Km_Manual_Motivo))
                return;
            SGTLAuditContext.RegistrarEvento(Cn(), UsuarioCorto(usuario), "KM_MANUAL", "VIAJES", "Viaje_ID=" + viajeId,
                "Km cargados a mano: " + Recortar(v.Distancia_KM, 20) + ". Motivo: " + Recortar(v.Km_Manual_Motivo, 200)
                + ". Google: " + (string.IsNullOrWhiteSpace(v.Km_Manual_Error_Google) ? "-" : Recortar(v.Km_Manual_Error_Google, 200)));
        }

        private static List<object> ValidarCamposBloqueados(VIAJES actual, TarifaGuardadaRow guardada, ViajeDto nuevo, string estado, bool permiteTarifa = false,
            bool permiteAsignacion = false)
        {
            var cambiados = new List<string>();
            if (actual.ClienteID != nuevo.ClienteID) cambiados.Add("cliente");
            if (actual.OrigenID != nuevo.OrigenID) cambiados.Add("origen");
            if (actual.DestinoID != nuevo.DestinoID) cambiados.Add("destino");
            if (!permiteAsignacion && actual.ChoferID != nuevo.ChoferID) cambiados.Add("chofer");
            if (!permiteAsignacion && actual.CamionID != nuevo.CamionID) cambiados.Add("camión");
            if (!permiteTarifa && CambiaTarifario(guardada, nuevo))
                cambiados.Add("tarifa");

            var errores = new List<object>();
            if (cambiados.Any())
                errores.Add(new
                {
                    PropertyName = "Estado",
                    ErrorMessage = "El viaje está " + estado.Replace('_', ' ') + ": solo se pueden modificar los números de remito, transporte y entrega. "
                        + "No se puede cambiar " + string.Join(", ", cambiados) + "."
                });
            return errores;
        }

        private static void GuardarNumTransporte(DbContext db, int id, string numTransporte)
        {
            db.Database.ExecuteSqlCommand("UPDATE VIAJES SET Num_Transporte=@t WHERE Viaje_ID=@id",
                P("@t", string.IsNullOrEmpty(numTransporte) ? null : numTransporte), P("@id", id));
        }

        private class TarifaGuardadaRow
        {
            public int? TarifarioID { get; set; }
            public string Tarifa_Modo { get; set; }
            public int? Vuelta { get; set; }
            public int Estadia_Modulos { get; set; }
            public bool Falso_Flete { get; set; }
            public string Adicionales { get; set; }
            public decimal? Vuelta_Vacia_Porcentaje { get; set; }
            public decimal? Importe_Base { get; set; }
            public string Tarifa_Detalle { get; set; }
        }

        private static TarifaGuardadaRow TarifaGuardada(DbContext db, int id)
        {
            return db.Database.SqlQuery<TarifaGuardadaRow>(
                "SELECT TarifarioID, Tarifa_Modo, Vuelta, Estadia_Modulos, Falso_Flete, Adicionales, Vuelta_Vacia_Porcentaje, Importe_Base, Tarifa_Detalle " +
                "FROM VIAJES WHERE Viaje_ID=@id",
                P("@id", id)).FirstOrDefault() ?? new TarifaGuardadaRow();
        }

        private static bool UsaTarifario(int? tarifarioId) { return (tarifarioId ?? 0) > 0; }

        private static string Modo(string modo) { return modo == "Km" ? "Km" : "Fija"; }

        private static bool CambiaTarifario(TarifaGuardadaRow guardada, ViajeDto nuevo)
        {
            if (UsaTarifario(guardada.TarifarioID) != UsaTarifario(nuevo.TarifarioID)) return true;
            if (!UsaTarifario(nuevo.TarifarioID)) return false;
            if (Modo(guardada.Tarifa_Modo) != Modo(nuevo.Tarifa_Modo)) return true;
            return Modo(nuevo.Tarifa_Modo) == "Fija" && (guardada.Vuelta ?? 1) != (nuevo.Vuelta ?? 1);
        }

        private static bool CambiaLaTarifa(VIAJES actual, TarifaGuardadaRow guardada, ViajeDto nuevo)
        {
            return CambiaTarifario(guardada, nuevo)
                || (UsaTarifario(nuevo.TarifarioID) && actual.ClienteID != nuevo.ClienteID)
                || actual.CamionID != nuevo.CamionID
                || !MismaDistancia(actual.Distancia_KM, nuevo.Distancia_KM)
                || actual.Fecha_Inicio.Date != nuevo.Fecha_Inicio.Date;
        }
        private static TarifarioCalculo.Resultado CalcularImporte(DbContext db, int viajeId, ViajeDto v, TarifaGuardadaRow guardada, bool recalcularBase)
        {
            var pedido = new TarifarioCalculo.Pedido
            {
                ViajeId = viajeId,
                ClienteID = v.ClienteID,
                UsaTarifario = UsaTarifario(v.TarifarioID),
                PorKm = UsaTarifario(v.TarifarioID) && Modo(v.Tarifa_Modo) == "Km",
                FechaInicio = v.Fecha_Inicio,
                CamionID = v.CamionID,
                Km = TarifarioCalculo.LeerKm(v.Distancia_KM),
                Vuelta = v.Vuelta,
                FalsoFlete = v.Falso_Flete,
                EstadiaModulos = v.Estadia_Modulos,
                VueltaVaciaPorcentaje = v.Vuelta_Vacia_Porcentaje ?? 0m
            };
            if (recalcularBase || !guardada.Importe_Base.HasValue)
                return TarifarioCalculo.Calcular(db, pedido);

            var conservada = new TarifarioCalculo.Resultado
            {
                Ok = true,
                TarifarioID = guardada.TarifarioID,
                AplicaVuelta = guardada.Vuelta.HasValue,
                Vuelta = guardada.Vuelta,
                ImporteBase = guardada.Importe_Base.Value,
                TarifaDetalle = guardada.Tarifa_Detalle ?? ""
            };
            return TarifarioCalculo.Completar(db, conservada, pedido);
        }

        private static bool CambianAdicionales(TarifaGuardadaRow guardada, ViajeDto nuevo)
        {
            return guardada.Falso_Flete != nuevo.Falso_Flete || guardada.Estadia_Modulos != nuevo.Estadia_Modulos
                || (guardada.Vuelta_Vacia_Porcentaje ?? 0m) != (nuevo.Vuelta_Vacia_Porcentaje ?? 0m);
        }

        private static ViajeDto DatosParaImporte(VIAJES viaje, ViajeDto nuevo, TarifaGuardadaRow guardada, bool tarifaEditable)
        {
            return new ViajeDto
            {
                ClienteID = viaje.ClienteID,
                OrigenID = viaje.OrigenID,
                DestinoID = viaje.DestinoID,
                Distancia_KM = viaje.Distancia_KM,
                Fecha_Inicio = viaje.Fecha_Inicio,
                CamionID = viaje.CamionID,
                TarifarioID = tarifaEditable ? nuevo.TarifarioID : guardada.TarifarioID,
                Tarifa_Modo = tarifaEditable ? nuevo.Tarifa_Modo : guardada.Tarifa_Modo,
                Vuelta = tarifaEditable ? nuevo.Vuelta : guardada.Vuelta,
                Falso_Flete = nuevo.Falso_Flete,
                Estadia_Modulos = nuevo.Estadia_Modulos,
                Adicionales = nuevo.Adicionales,
                Vuelta_Vacia_Porcentaje = nuevo.Vuelta_Vacia_Porcentaje
            };
        }

        private static List<object> ErrorTarifa(TarifarioCalculo.Resultado r)
        {
            return new List<object> { new { PropertyName = "Tarifa", ErrorMessage = r.Mensaje } };
        }

        private class ImporteGuardado
        {
            public decimal? Importe { get; set; }
            public string Importe_Detalle { get; set; }
        }

        private static string TextoImporte(decimal? importe, string detalle)
        {
            return importe.HasValue ? "Importe: " + TarifarioCalculo.Pesos(importe.Value) + " (" + detalle + ")" : null;
        }

        private static void GuardarImporte(DbContext db, int id, ViajeDto v, TarifarioCalculo.Resultado r, string usuario = null)
        {
            var antes = db.Database.SqlQuery<ImporteGuardado>("SELECT Importe, Importe_Detalle FROM VIAJES WHERE Viaje_ID=@id", P("@id", id)).Single();
            db.Database.ExecuteSqlCommand(
                "UPDATE VIAJES SET TarifarioID=@t, Tarifa_Modo=@modo, Vuelta=@vuelta, Estadia_Modulos=@est, Falso_Flete=@ff, Importe_Base=@base, " +
                "Tarifa_Detalle=@tdet, Importe=@imp, Importe_Detalle=@idet, Adicionales=@adic, Vuelta_Vacia_Porcentaje=@vv WHERE Viaje_ID=@id",
                P("@t", r.TarifarioID), P("@modo", r.TarifarioID.HasValue ? Modo(v.Tarifa_Modo) : null),
                P("@vuelta", r.AplicaVuelta ? r.Vuelta : null), P("@est", v.Estadia_Modulos),
                P("@ff", v.Falso_Flete), P("@base", r.ImporteBase), P("@tdet", r.TarifaDetalle), P("@imp", r.Importe),
                P("@idet", r.ImporteDetalle), P("@adic", v.Adicionales), P("@vv", v.Vuelta_Vacia_Porcentaje), P("@id", id));
            // Sin usuario no se registra: el cambio de estado ya anota el importe en su evento.
            if (usuario != null && (antes.Importe != r.Importe || antes.Importe_Detalle != r.ImporteDetalle))
                SGTLAuditContext.RegistrarEvento(Cn(), UsuarioCorto(usuario), "UPDATE", "VIAJES", "Viaje_ID=" + id,
                    TextoImporte(r.Importe, r.ImporteDetalle), null, TextoImporte(antes.Importe, antes.Importe_Detalle));
        }

        private static OrdenDelDia.Plan PlanDelViaje(DbContext db, int id, ViajeDto v, bool aplica, decimal? importe,
            OrdenDelDia.Sujeto antes, string causa)
        {
            var despues = !aplica ? null : new OrdenDelDia.Sujeto
            {
                Clase = OrdenDelDia.Viaje, Id = id, ClienteID = v.ClienteID, OrigenID = v.OrigenID, DestinoID = v.DestinoID,
                Inicio = v.Fecha_Inicio, Estado = antes != null ? antes.Estado : EstadoRegistrado,
                DePresupuesto = antes != null && antes.DePresupuesto,
                Vuelta = antes != null && antes.DePresupuesto ? antes.Vuelta : null,
                Aplica = true, Importe = importe
            };
            if (despues == null && (antes == null || !antes.Aplica)) return null;
            return OrdenDelDia.Planificar(db, despues, antes, causa);
        }

        private static object AplicarOrden(DbContext db, OrdenDelDia.Plan plan, string causa, string usuario)
        {
            if (plan == null || !plan.Cambios.Any()) return null;
            plan.Causa = causa;
            var hecho = OrdenDelDia.Aplicar(db, plan, usuario, Cn());
            return new
            {
                Actualizados = hecho.Actualizados.Select(c => new { c.Quien.Id, Importe = c.ImporteNuevo }).ToList(),
                ParaRevisar = hecho.ParaRevisar.Select(c => new { c.Quien.Clase, c.Quien.Id }).ToList()
            };
        }

        private static bool LeerFecha(string texto, out DateTime fecha)
        {
            return DateTime.TryParse(texto ?? "", CultureInfo.InvariantCulture, DateTimeStyles.None, out fecha);
        }

        [HttpGet]
        [Route("api/Viajes/Ocupado")]
        public IHttpActionResult Ocupado(string inicio, string fin, int camionId = 0, int choferId = 0, int viajeId = 0, int presupuestoId = 0,
            int origenId = 0, int destinoId = 0)
        {
            DateTime desde, hasta;
            if (!LeerFecha(inicio, out desde) || !LeerFecha(fin, out hasta)) return Ok(new List<object>());
            try
            {
                using (var db = new DbContext(Cn()))
                    return Ok(Ocupacion.Errores(db, camionId, choferId, desde, hasta, viajeId, presupuestoId, origenId, destinoId));
            }
            catch (Exception ex) { return InternalServerError(ex); }
        }

        [HttpGet]
        [Route("api/Viajes/{id:int}/AlEliminar")]
        public IHttpActionResult AlEliminar(int id)
        {
            try
            {
                using (var db = new DbContext(Cn()))
                {
                    var antes = OrdenDelDia.SujetoDeViaje(db, id);
                    if (antes == null || !antes.Aplica) return Ok(new { Mensaje = "" });
                    return Ok(new { Mensaje = OrdenDelDia.QuePasa(OrdenDelDia.Planificar(db, null, antes, "")) });
                }
            }
            catch (Exception ex) { return InternalServerError(ex); }
        }

        [HttpGet]
        [Route("api/Viajes/{id:int}/Orden")]
        public IHttpActionResult Orden(int id)
        {
            try
            {
                using (var db = new DbContext(Cn()))
                {
                    var sujeto = OrdenDelDia.SujetoDeViaje(db, id);
                    var grupo = OrdenDelDia.GrupoGuardado(db, id);
                    string linea = sujeto != null && sujeto.Aplica
                        ? OrdenDelDia.Linea(new OrdenDelDia.Plan { Aplica = true, Vuelta = sujeto.Vuelta, Grupo = grupo }) : "";
                    return Ok(new
                    {
                        Linea = linea,
                        Grupo = grupo.Select(i => new
                        {
                            i.Clase, i.Id, i.Este, i.Estado, i.DePresupuesto, Hora = OrdenDelDia.Hora(i.Inicio), Orden = i.VueltaNueva, i.Importe
                        }).ToList()
                    });
                }
            }
            catch (Exception ex) { return InternalServerError(ex); }
        }

        [HttpPost]
        [Route("api/Viajes/{id:int}/Precio")]
        public IHttpActionResult ActualizarPrecio(int id)
        {
            try
            {
                using (var db = new DbContext(Cn()))
                {
                    string error;
                    var mensaje = OrdenDelDia.ActualizarPrecio(db, id, SesionSegura.NombreUsuario(Request), Cn(), out error);
                    if (error != null) return Content(HttpStatusCode.Conflict, new { error });
                    return Ok(new { Message = mensaje });
                }
            }
            catch (Exception ex) { return InternalServerError(ex); }
        }

        private static string TipoCliente(DbContext db, int clienteId)
        {
            return db.Database.SqlQuery<string>("SELECT ISNULL(Tipo_Cliente,'Directo') FROM CLIENTES WHERE Cliente_ID=@id", P("@id", clienteId)).FirstOrDefault();
        }

        private static List<object> ValidarAdicionales(DbContext db, ViajeDto v)
        {
            var errores = new List<object>();
            if ((!string.IsNullOrEmpty(v.Adicionales) || (v.Vuelta_Vacia_Porcentaje ?? 0m) > 0) && EsConPlataforma(TipoCliente(db, v.ClienteID)))
                errores.Add(new { PropertyName = "Adicionales", ErrorMessage = "Adicionales de más: los de un cliente con plataforma vienen de Rukas." });
            return errores;
        }

        private static List<object> ValidarChofer(DbContext db, ViajeDto v)
        {
            var errores = new List<object>();
            if (v.ChoferID <= 0 && !EsConPlataforma(TipoCliente(db, v.ClienteID)))
                errores.Add(new { PropertyName = "ChoferID", ErrorMessage = "Seleccioná un chofer: es obligatorio en los viajes de clientes directos." });
            return errores;
        }

        private static List<object> ValidarCliente(DbContext db, ViajeDto v)
        {
            var errores = new List<object>();
            var activo = db.Database.SqlQuery<bool>("SELECT EstadoCliente FROM CLIENTES WHERE Cliente_ID=@id", P("@id", v.ClienteID)).FirstOrDefault();
            if (!activo)
                errores.Add(new { PropertyName = "ClienteID", ErrorMessage = "Seleccioná un cliente activo." });
            return errores;
        }

        private static object ResultadoWhatsApp(WhatsAppNotifyResult wa)
        {
            if (wa == null) return null;
            return new { wa.Sent, wa.Status, wa.Detail, wa.To };
        }

        private object NotificarChofer(SGTLAuditContext db, VIAJES viaje)
        {
            if (viaje == null || viaje.ChoferID <= 0)
                return null;
            return ResultadoWhatsApp(_whatsAppDispatcher.TryNotifyViajeAsignado(db, viaje));
        }

        private object NotificarCancelacion(SGTLAuditContext db, VIAJES viaje)
        {
            if (viaje == null || viaje.ChoferID <= 0)
                return null;
            return ResultadoWhatsApp(_whatsAppDispatcher.TryNotifyViajeCancelado(db, viaje));
        }

        private object NotificarDesasignacion(SGTLAuditContext db, VIAJES viaje, int choferAnteriorId)
        {
            if (viaje == null || choferAnteriorId <= 0)
                return null;
            return ResultadoWhatsApp(_whatsAppDispatcher.TryNotifyViajeDesasignado(db, viaje, choferAnteriorId));
        }

        private static bool EstaVinculadoAProformaFacturada(DbContext db, int viajeId)
        {
            const string sql = @"
SELECT CAST(CASE WHEN EXISTS (
    SELECT 1
    FROM dbo.COMPROBANTES_PROFORMAS cp
    INNER JOIN dbo.PROFORMAS p ON p.Proforma_ID=cp.ProformaID
    INNER JOIN dbo.COMPROBANTES c ON c.Comprobante_ID=cp.ComprobanteID
    WHERE cp.Vigente=1 AND c.Impacto='D' AND c.Estado='EMITIDO'
      AND (
          EXISTS (SELECT 1 FROM dbo.PROFORMAS_VIAJES pv
                  WHERE pv.ProformaID=p.Proforma_ID AND pv.ViajeID=@viajeId)
          OR EXISTS (SELECT 1 FROM dbo.PROFORMA_DETALLE pd
                     WHERE pd.Proforma_ID=p.Proforma_ID
                       AND UPPER(LTRIM(RTRIM(ISNULL(pd.Codigo,''))))='V'+CONVERT(varchar(11),@viajeId))
      )
) THEN 1 ELSE 0 END AS bit);";

            return db.Database.SqlQuery<bool>(sql, new SqlParameter("@viajeId", viajeId)).FirstOrDefault();
        }

        [HttpGet]
        [Route("api/Viajes/Buscar")]
        public IHttpActionResult Buscar([FromUri] ConsultaViajes.Filtro filtro)
        {
            try
            {
                using (var db = new SGTLAuditContext(ConnectionStringHelper.GetConnectionString("SGTLEntities")))
                {
                    return Ok(ConsultaViajes.Buscar(db, filtro ?? new ConsultaViajes.Filtro()));
                }
            }
            catch (Exception ex)
            {
                Trace.TraceError("Viajes: {0}", ex.Message);
                return Content(HttpStatusCode.InternalServerError, new { error = "No se pudieron consultar los viajes." });
            }
        }

        [HttpPost]
        [Route("api/Viajes/{id:int}/WhatsApp")]
        public IHttpActionResult ReenviarWhatsApp(int id)
        {
            try
            {
                using (var db = new SGTLAuditContext(Cn()))
                {
                    var viaje = db.Set<VIAJES>().FirstOrDefault(v => v.Viaje_ID == id);
                    if (viaje == null) return NotFound();
                    var estado = EstadoActual(db, id);
                    if (!EsRegistrado(estado) && estado != EstadoEnViaje)
                        return Content(HttpStatusCode.BadRequest, new { message = "No se puede reenviar el WhatsApp: el viaje está " + estado.Replace('_', ' ').ToLowerInvariant() + "." });
                    if (viaje.ChoferID <= 0)
                        return Content(HttpStatusCode.BadRequest, new { message = "No se puede reenviar el WhatsApp: el viaje no tiene chofer asignado." });

                    var whatsApp = NotificarChofer(db, viaje);
                    return Ok(new { Viaje_ID = id, WhatsApp = whatsApp });
                }
            }
            catch (Exception ex)
            {
                return InternalServerError(new Exception("Error al reenviar el WhatsApp del viaje.", ex));
            }
        }

        [HttpPost]
        [Route("api/Viajes/{id:int}/Estado")]
        public IHttpActionResult CambiarEstado(int id, [FromBody] CambioEstadoViajeDto body)
        {
            if (body == null || string.IsNullOrWhiteSpace(body.Estado)) return BadRequest("Falta el estado.");
            var nuevo = body.Estado.Trim();
            var resultado = string.IsNullOrWhiteSpace(body.Resultado_Entrega) ? null : body.Resultado_Entrega.Trim();

            try
            {
                using (var db = new SGTLAuditContext(Cn()))
                {
                    var v = db.Database.SqlQuery<EstadoViajeRow>(SELECT_ESTADO + " WHERE v.Viaje_ID=@id", P("@id", id)).FirstOrDefault();
                    if (v == null) return NotFound();

                    var proformaDelViaje = ProformaQueIncluye(db, id);
                    if (BloqueaPorProforma(proformaDelViaje))
                        return Content(HttpStatusCode.BadRequest, new List<object> { new { PropertyName = "Estado", ErrorMessage = "El viaje está en la proforma " + TextoProforma(proformaDelViaje) + ": no se puede cambiar su estado. Si hay que corregirlo, anulá la proforma." } });
                    if (nuevo == EstadoCancelado || v.Estado == EstadoCancelado)
                        return CambiarCancelado(db, v, nuevo, body, proformaDelViaje);
                    if (nuevo == EstadoSinCarga || v.Estado == EstadoSinCarga)
                        return CambiarSinCarga(db, v, nuevo, body, proformaDelViaje);
                    var errores = ValidarCambioEstado(v, FlujoEstados(v.Tipo_Cliente), nuevo, resultado, body.Fecha_Entrega);
                    if (errores.Any()) return Content(HttpStatusCode.BadRequest, errores);

                    var usuario = UsuarioCorto(SesionSegura.NombreUsuario(Request));
                    db.Database.ExecuteSqlCommand(
                        "UPDATE VIAJES SET Estado=@e, Resultado_Entrega=@r, Fecha_Entrega=@f, Usu_Modi=@u, Fecha_Modi=" + HoraArgentina.Sql + " WHERE Viaje_ID=@id",
                        P("@e", nuevo), P("@r", resultado), P("@f", body.Fecha_Entrega), P("@u", usuario), P("@id", id));
                    if (nuevo == EstadoRegistrado)
                        db.Database.ExecuteSqlCommand(
                            "UPDATE VIAJES SET Salida_Real=NULL, Salida_Latitud=NULL, Salida_Longitud=NULL WHERE Viaje_ID=@id", P("@id", id));

                    SGTLAuditContext.RegistrarEvento(Cn(), usuario, "ESTADO", "VIAJES", "Viaje_ID=" + id,
                        "Estado=" + v.Estado + " -> " + nuevo + "; Resultado_Entrega=" + (resultado ?? "") +
                        "; Fecha_Entrega=" + (body.Fecha_Entrega.HasValue ? body.Fecha_Entrega.Value.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture) : ""));

                    return Ok(new { Viaje_ID = id, Estado = nuevo, Message = "Estado del viaje actualizado." });
                }
            }
            catch (Exception ex)
            {
                return InternalServerError(new Exception("Error al cambiar el estado del viaje.", ex));
            }
        }

        private class PresupuestoConOtroViaje { public int Presupuesto_ID { get; set; } public int ViajeID { get; set; } }

        private IHttpActionResult ErrorEstado(string campo, string mensaje)
        {
            return Content(HttpStatusCode.BadRequest, new List<object> { new { PropertyName = campo, ErrorMessage = mensaje } });
        }

        private IHttpActionResult CambiarCancelado(SGTLAuditContext db, EstadoViajeRow v, string nuevo, CambioEstadoViajeDto body,
            ProformaDelViaje proforma)
        {
            int id = v.Viaje_ID;
            var usuario = UsuarioCorto(SesionSegura.NombreUsuario(Request));
            var ahora = HoraArgentina.Ahora();

            if (nuevo == EstadoCancelado)
            {
                if (!EsRegistrado(v.Estado))
                    return ErrorEstado("Estado", v.Estado == EstadoCancelado ? "El viaje ya está cancelado."
                        : "No se puede cancelar el viaje: ya salió (está " + v.Estado.Replace('_', ' ').ToLowerInvariant() + ").");
                if (proforma != null)
                    return ErrorEstado("Estado", "No se puede cancelar el viaje: está en la proforma " + TextoProforma(proforma) + ".");
                var motivo = Recortar(body.Motivo, 300);
                if (motivo.Length == 0) return ErrorEstado("Motivo", "Completá el motivo.");

                var antes = OrdenDelDia.SujetoDeViaje(db, id);
                var plan = antes != null && antes.Aplica ? OrdenDelDia.Planificar(db, null, antes, "se canceló el viaje #" + id) : null;
                db.Database.ExecuteSqlCommand(
                    "UPDATE VIAJES SET Estado=@e, Cancelado_Motivo=@m, Cancelado_Fecha=@f, Cancelado_Usuario=@u, " +
                    "Cancelado_Presupuesto_ID=(SELECT TOP (1) ps.Presupuesto_ID FROM dbo.PRESUPUESTOS ps WHERE ps.ViajeID=@id), " +
                    "Usu_Modi=@u, Fecha_Modi=" + HoraArgentina.Sql + " WHERE Viaje_ID=@id",
                    P("@e", EstadoCancelado), P("@m", motivo), P("@f", ahora), P("@u", usuario), P("@id", id));
                SGTLAuditContext.RegistrarEvento(Cn(), usuario, "ESTADO", "VIAJES", "Viaje_ID=" + id,
                    "Estado=" + (v.Estado ?? EstadoRegistrado) + " -> " + EstadoCancelado + "; Motivo=" + motivo);
                TarifarioRevisar.Resolver(db, usuario, "Se canceló el viaje.", viajeId: id);
                var orden = AplicarOrden(db, plan, "se canceló el viaje #" + id, usuario);
                var whatsApp = NotificarCancelacion(db, db.Set<VIAJES>().Find(id));
                return Ok(new { Viaje_ID = id, Estado = EstadoCancelado, Message = "Viaje #" + id + " cancelado.", Orden = orden, WhatsApp = whatsApp });
            }

            if (nuevo != EstadoRegistrado) return ErrorEstado("Estado", "Un viaje cancelado solo puede volver a Registrado.");
            var otro = db.Database.SqlQuery<PresupuestoConOtroViaje>(
                "SELECT ps.Presupuesto_ID, ps.ViajeID FROM dbo.VIAJES v JOIN dbo.PRESUPUESTOS ps ON ps.Presupuesto_ID = v.Cancelado_Presupuesto_ID " +
                "WHERE v.Viaje_ID=@id AND ps.ViajeID IS NOT NULL AND ps.ViajeID <> @id", P("@id", id)).FirstOrDefault();
            if (otro != null)
                return ErrorEstado("Estado", "No se puede reactivar el viaje: el presupuesto #" + otro.Presupuesto_ID + " ya generó el viaje #" + otro.ViajeID + ".");
            var rechazado = db.Database.SqlQuery<int>(
                "SELECT Presupuesto_ID FROM dbo.PRESUPUESTOS WHERE ViajeID=@id AND Estado='Rechazado'", P("@id", id)).FirstOrDefault();
            if (rechazado > 0)
                return ErrorEstado("Estado", "No se puede reactivar el viaje: el presupuesto #" + rechazado + " está rechazado.");
            var viaje = db.Set<VIAJES>().Find(id);
            var ocupado = Ocupacion.Errores(db, viaje.CamionID, viaje.ChoferID, viaje.Fecha_Inicio, viaje.Fecha_Fin, id, 0,
                viaje.OrigenID, viaje.DestinoID);
            if (ocupado.Any())
                return ErrorEstado("Estado", "No se puede reactivar el viaje. " + string.Join(" ", ocupado.Select(e => e.ErrorMessage)));

            db.Database.ExecuteSqlCommand(
                "UPDATE VIAJES SET Estado=@e, Cancelado_Motivo=NULL, Cancelado_Fecha=NULL, Cancelado_Usuario=NULL, Cancelado_Presupuesto_ID=NULL, " +
                "Usu_Modi=@u, Fecha_Modi=" + HoraArgentina.Sql + " WHERE Viaje_ID=@id",
                P("@e", EstadoRegistrado), P("@u", usuario), P("@id", id));
            object ordenReactivado = null;
            var sujeto = OrdenDelDia.SujetoDeViaje(db, id);
            if (sujeto != null && sujeto.Aplica)
            {
                var despues = new OrdenDelDia.Sujeto
                {
                    Clase = OrdenDelDia.Viaje, Id = id, ClienteID = sujeto.ClienteID, OrigenID = sujeto.OrigenID, DestinoID = sujeto.DestinoID,
                    Inicio = sujeto.Inicio, Estado = EstadoRegistrado, DePresupuesto = sujeto.DePresupuesto,
                    Vuelta = sujeto.DePresupuesto ? sujeto.Vuelta : null, Aplica = true, Importe = sujeto.Importe
                };
                var plan = OrdenDelDia.Planificar(db, despues, null, "se reactivó el viaje #" + id);
                if (plan.Vuelta.HasValue && plan.Vuelta != sujeto.Vuelta) OrdenDelDia.CambiarVuelta(db, id, plan.Vuelta.Value);
                ordenReactivado = AplicarOrden(db, plan, "se reactivó el viaje #" + id, usuario);
            }
            SGTLAuditContext.RegistrarEvento(Cn(), usuario, "ESTADO", "VIAJES", "Viaje_ID=" + id, "Estado=" + EstadoCancelado + " -> " + EstadoRegistrado);
            var whatsAppReactivado = NotificarChofer(db, viaje);
            return Ok(new { Viaje_ID = id, Estado = EstadoRegistrado, Message = "Viaje #" + id + " reactivado.", Orden = ordenReactivado, WhatsApp = whatsAppReactivado });
        }
        private IHttpActionResult CambiarSinCarga(SGTLAuditContext db, EstadoViajeRow v, string nuevo, CambioEstadoViajeDto body,
            ProformaDelViaje proforma)
        {
            int id = v.Viaje_ID;
            var usuario = UsuarioCorto(SesionSegura.NombreUsuario(Request));
            bool conPlataforma = EsConPlataforma(v.Tipo_Cliente);
            string anterior = conPlataforma ? EstadoRegistrado : EstadoEnViaje;
            bool sinCarga = nuevo == EstadoSinCarga;
            DateTime? fecha = null;
            string observacion = null;
            if (sinCarga)
            {
                if (v.Estado == EstadoSinCarga) return ErrorEstado("Estado", "El viaje ya está sin carga.");
                if (conPlataforma) return ErrorEstado("Estado", "No se puede marcar sin carga: lo sigue la plataforma del cliente.");
                if (v.Estado != EstadoEnViaje)
                    return ErrorEstado("Estado", "No se puede marcar sin carga: el viaje está " + (v.Estado ?? EstadoRegistrado).Replace('_', ' ').ToLowerInvariant() + ".");
                if (!body.Fecha_Entrega.HasValue) return ErrorEstado("Fecha_Entrega", "Elegí la fecha.");
                fecha = body.Fecha_Entrega.Value.Date;
                var hoy = HoraArgentina.Ahora().Date;
                if (fecha < v.Fecha_Inicio.Date) return ErrorEstado("Fecha_Entrega", "La fecha no puede ser anterior al inicio del viaje.");
                if (fecha > hoy) return ErrorEstado("Fecha_Entrega", "La fecha no puede ser posterior a hoy.");
                observacion = Recortar(body.Motivo, 300);
                if (observacion.Length == 0) observacion = null;
            }
            else if (nuevo != anterior)
                return ErrorEstado("Estado", "Un viaje sin carga solo puede volver a " + (conPlataforma ? "Registrado" : "En viaje") + ".");
            if (proforma != null)
                return ErrorEstado("Estado", (sinCarga ? "No se puede marcar sin carga: " : "No se puede cambiar el estado: ") + "el viaje está en la proforma "
                    + TextoProforma(proforma) + ".");

            var viaje = db.Set<VIAJES>().Find(id);
            var guardada = TarifaGuardada(db, id);
            var adicionales = guardada.Adicionales;
            var vueltaVacia = guardada.Vuelta_Vacia_Porcentaje;
            bool quitaVueltaVacia = sinCarga && (vueltaVacia ?? 0m) > 0;
            if (quitaVueltaVacia)
            {
                adicionales = TarifarioCalculo.SinVueltaVacia(adicionales);
                vueltaVacia = null;
            }
            var datos = DatosParaImporte(viaje, new ViajeDto { Falso_Flete = sinCarga, Estadia_Modulos = guardada.Estadia_Modulos,
                Adicionales = adicionales, Vuelta_Vacia_Porcentaje = vueltaVacia }, guardada, false);
            var calculo = CalcularImporte(db, id, datos, guardada, false);
            if (!calculo.Ok) return Content(HttpStatusCode.BadRequest, ErrorTarifa(calculo));

            db.Database.ExecuteSqlCommand(
                "UPDATE VIAJES SET Estado=@e, Resultado_Entrega=NULL, Fecha_Entrega=@f, Sin_Carga_Observacion=@o, Usu_Modi=@u, Fecha_Modi=" + HoraArgentina.Sql + " WHERE Viaje_ID=@id",
                P("@e", nuevo), P("@f", fecha), P("@o", observacion), P("@u", usuario), P("@id", id));
            GuardarImporte(db, id, datos, calculo);
            SGTLAuditContext.RegistrarEvento(Cn(), usuario, "ESTADO", "VIAJES", "Viaje_ID=" + id,
                "Estado=" + (v.Estado ?? EstadoRegistrado) + " -> " + nuevo + (observacion != null ? "; Observación=" + observacion : "")
                + (quitaVueltaVacia ? "; Vuelta vacía quitada (" + guardada.Vuelta_Vacia_Porcentaje.Value.ToString("0.##", CultureInfo.InvariantCulture) + " %)" : "")
                + "; Importe=" + calculo.Importe.ToString("0.00", CultureInfo.InvariantCulture));
            var mensaje = sinCarga
                ? "Viaje #" + id + " sin carga. Se cobra " + TarifarioCalculo.Pesos(calculo.Importe)
                    + (calculo.FalsoFletePorcentaje.HasValue ? " (" + calculo.FalsoFletePorcentaje.Value.ToString("0.##", new CultureInfo("es-AR")) + " % de la tarifa)" : "") + "."
                    + (quitaVueltaVacia ? " Se quitó la vuelta vacía: no llegó al destino." : "")
                : "Viaje #" + id + " vuelve a " + (conPlataforma ? "registrado" : "en viaje") + ". Se cobra " + TarifarioCalculo.Pesos(calculo.Importe) + ".";
            return Ok(new { Viaje_ID = id, Estado = nuevo, Message = mensaje });
        }

        [HttpPost]
        [Route("api/Viajes/{id:int}/Evidencia")]
        public IHttpActionResult SubirEvidencia(int id, [FromBody] EvidenciaDto body)
        {
            if (body == null || string.IsNullOrWhiteSpace(body.ContenidoBase64)) return BadRequest("No se recibió el archivo.");
            var tipo = (body.Content_Type ?? "").Trim().ToLowerInvariant();
            if (Array.IndexOf(TiposEvidencia, tipo) < 0)
                return Content(HttpStatusCode.BadRequest, new List<object> { new { PropertyName = "Evidencia", ErrorMessage = "Formato no admitido: subí una imagen (JPG, PNG, WEBP) o un PDF." } });

            byte[] archivo;
            try
            {
                var b64 = body.ContenidoBase64;
                int coma = b64.IndexOf(',');
                if (b64.StartsWith("data:", StringComparison.OrdinalIgnoreCase) && coma >= 0) b64 = b64.Substring(coma + 1);
                archivo = Convert.FromBase64String(b64);
            }
            catch (FormatException)
            {
                return BadRequest("El archivo no es válido.");
            }
            if (archivo.Length == 0 || archivo.Length > MaxBytesEvidencia)
                return Content(HttpStatusCode.BadRequest, new List<object> { new { PropertyName = "Evidencia", ErrorMessage = "El archivo debe pesar como máximo 5 MB." } });

            var nombre = (body.Nombre_Archivo ?? "").Trim();
            nombre = nombre.Substring(nombre.LastIndexOfAny(new[] { '/', '\\' }) + 1);
            foreach (var c in System.IO.Path.GetInvalidFileNameChars()) nombre = nombre.Replace(c, '_');
            if (nombre.Length == 0) nombre = "evidencia";
            if (nombre.Length > 260) nombre = nombre.Substring(nombre.Length - 260);
            var usuario = UsuarioCorto(SesionSegura.NombreUsuario(Request));

            try
            {
                using (var db = new SGTLAuditContext(Cn()))
                {
                    var v = db.Database.SqlQuery<EstadoViajeRow>(SELECT_ESTADO + " WHERE v.Viaje_ID=@id", P("@id", id)).FirstOrDefault();
                    if (v == null) return NotFound();
                    var estado = v.Estado;
                    if (estado == EstadoFacturado)
                        return Content(HttpStatusCode.BadRequest, new List<object> { new { PropertyName = "Evidencia", ErrorMessage = "El viaje ya está facturado: no se puede cambiar la evidencia." } });
                    if (estado == EstadoCancelado)
                        return Content(HttpStatusCode.BadRequest, new List<object> { new { PropertyName = "Evidencia", ErrorMessage = "No se puede adjuntar la evidencia: el viaje está cancelado." } });
                    var hoy = HoraArgentina.Ahora().Date;
                    if (EsRegistrado(estado) && !EsConPlataforma(v.Tipo_Cliente))
                        return Content(HttpStatusCode.BadRequest, new List<object> { new { PropertyName = "Evidencia", ErrorMessage = "No se puede adjuntar la evidencia: el viaje todavía no salió." } });
                    if (EsRegistrado(estado) && v.Fecha_Inicio.Date > hoy)
                        return Content(HttpStatusCode.BadRequest, new List<object> { new { PropertyName = "Evidencia", ErrorMessage = "No se puede adjuntar la evidencia: el viaje todavía no empezó." } });

                    db.Database.ExecuteSqlCommand(
                        "IF EXISTS (SELECT 1 FROM VIAJE_EVIDENCIA WHERE Viaje_ID=@id) " +
                        "  UPDATE VIAJE_EVIDENCIA SET Nombre_Archivo=@n, Content_Type=@t, Archivo=@a, Fecha_Alta=" + HoraArgentina.Sql + ", Usu_Alta=@u WHERE Viaje_ID=@id " +
                        "ELSE " +
                        "  INSERT INTO VIAJE_EVIDENCIA (Viaje_ID, Nombre_Archivo, Content_Type, Archivo, Fecha_Alta, Usu_Alta) VALUES (@id, @n, @t, @a, " + HoraArgentina.Sql + ", @u)",
                        P("@id", id), P("@n", nombre), P("@t", tipo),
                        new SqlParameter("@a", System.Data.SqlDbType.VarBinary, -1) { Value = archivo }, P("@u", usuario));

                    SGTLAuditContext.RegistrarEvento(Cn(), usuario, "EVIDENCIA", "VIAJES", "Viaje_ID=" + id,
                        "Evidencia adjunta: " + nombre + " (" + archivo.Length + " bytes)");

                    return Ok(new { Viaje_ID = id, Nombre_Archivo = nombre, Message = "Evidencia adjuntada." });
                }
            }
            catch (Exception ex)
            {
                return InternalServerError(new Exception("Error al guardar la evidencia del viaje.", ex));
            }
        }

        [HttpGet]
        [Route("api/Viajes/{id:int}/Evidencia")]
        public HttpResponseMessage DescargarEvidencia(int id)
        {
            try
            {
                using (var db = new SGTLAuditContext(Cn()))
                {
                    var ev = db.Database.SqlQuery<EvidenciaRow>(
                        "SELECT Nombre_Archivo, Content_Type, Archivo FROM VIAJE_EVIDENCIA WHERE Viaje_ID=@id", P("@id", id)).FirstOrDefault();
                    if (ev == null) return Request.CreateResponse(HttpStatusCode.NotFound, "El viaje no tiene evidencia adjunta.");

                    var resp = new HttpResponseMessage(HttpStatusCode.OK) { Content = new ByteArrayContent(ev.Archivo) };
                    resp.Content.Headers.ContentType = new System.Net.Http.Headers.MediaTypeHeaderValue(ev.Content_Type);
                    resp.Content.Headers.ContentDisposition = new System.Net.Http.Headers.ContentDispositionHeaderValue("inline") { FileName = ev.Nombre_Archivo };
                    return resp;
                }
            }
            catch (Exception ex)
            {
                return Request.CreateErrorResponse(HttpStatusCode.InternalServerError, new Exception("Error al obtener la evidencia del viaje.", ex));
            }
        }

        [HttpDelete]
        [Route("api/Viajes/{id:int}/Evidencia")]
        public IHttpActionResult EliminarEvidencia(int id, string usuario = null)
        {
            try
            {
                using (var db = new SGTLAuditContext(Cn()))
                {
                    var v = db.Database.SqlQuery<EstadoViajeRow>(SELECT_ESTADO + " WHERE v.Viaje_ID=@id", P("@id", id)).FirstOrDefault();
                    if (v == null) return NotFound();
                    if (v.Estado == EstadoFacturado)
                        return Content(HttpStatusCode.BadRequest, new List<object> { new { PropertyName = "Evidencia", ErrorMessage = "El viaje ya está facturado: no se puede quitar la evidencia." } });
                    if (v.Estado == EstadoEntregado && !EsConPlataforma(v.Tipo_Cliente))
                        return Content(HttpStatusCode.BadRequest, new List<object> { new { PropertyName = "Evidencia", ErrorMessage = "El viaje está entregado y la evidencia es obligatoria: para cambiarla, subí otra." } });

                    int borradas = db.Database.ExecuteSqlCommand("DELETE FROM VIAJE_EVIDENCIA WHERE Viaje_ID=@id", P("@id", id));
                    if (borradas > 0)
                        SGTLAuditContext.RegistrarEvento(Cn(), UsuarioCorto(usuario), "EVIDENCIA", "VIAJES", "Viaje_ID=" + id, "Evidencia eliminada");
                    return Ok(new { Message = "Evidencia eliminada." });
                }
            }
            catch (Exception ex)
            {
                return InternalServerError(new Exception("Error al eliminar la evidencia del viaje.", ex));
            }
        }

        private static List<object> ValidarCambioEstado(EstadoViajeRow v, string[] flujo, string nuevo, string resultado, DateTime? fechaEntrega)
        {
            var errores = new List<object>();

            if (v.Estado == EstadoFacturado)
            {
                errores.Add(new { PropertyName = "Estado", ErrorMessage = "El viaje está facturado: para corregirlo emití la nota de crédito de su comprobante desde la proforma." });
                return errores;
            }
            if (nuevo == EstadoFacturado)
            {
                errores.Add(new { PropertyName = "Estado", ErrorMessage = "El estado Facturado se asigna solo al emitir un comprobante desde la proforma." });
                return errores;
            }

            int iActual = Array.IndexOf(flujo, v.Estado);
            int iNuevo = Array.IndexOf(flujo, nuevo);

            if (iNuevo < 0)
            {
                errores.Add(new { PropertyName = "Estado", ErrorMessage = "Estado no válido para este viaje: " + nuevo + "." });
                return errores;
            }
            if (iActual >= 0 && Math.Abs(iNuevo - iActual) > 1)
                errores.Add(new { PropertyName = "Estado", ErrorMessage = "Transición no permitida: " + v.Estado + " -> " + nuevo + "." });

            if (resultado != null && Array.IndexOf(ResultadosEntrega, resultado) < 0)
                errores.Add(new { PropertyName = "Resultado_Entrega", ErrorMessage = "Resultado de entrega no válido." });

            if (fechaEntrega.HasValue && fechaEntrega.Value.Date < v.Fecha_Inicio.Date)
                errores.Add(new { PropertyName = "Fecha_Entrega", ErrorMessage = "La fecha de entrega no puede ser anterior al inicio del viaje." });
            var hoy = HoraArgentina.Ahora().Date;
            if (fechaEntrega.HasValue && fechaEntrega.Value.Date > hoy)
                errores.Add(new { PropertyName = "Fecha_Entrega", ErrorMessage = "La fecha de entrega no puede ser posterior a hoy." });
            if (EsRegistrado(v.Estado) && v.Fecha_Inicio.Date > hoy && (nuevo == EstadoEnViaje || nuevo == EstadoListoParaFacturar))
                errores.Add(new { PropertyName = "Estado", ErrorMessage = (nuevo == EstadoEnViaje ? "No se puede iniciar el viaje: es del " : "No se puede marcar: el viaje es del ")
                    + v.Fecha_Inicio.ToString("dd/MM/yyyy", CultureInfo.InvariantCulture) + "." });

            bool conPlataforma = EsConPlataforma(v.Tipo_Cliente);

            if (!conPlataforma && nuevo == EstadoEntregado)
            {
                if (resultado == null)
                    errores.Add(new { PropertyName = "Resultado_Entrega", ErrorMessage = "Para marcar el viaje como entregado indicá el resultado de la entrega." });
                if (!fechaEntrega.HasValue)
                    errores.Add(new { PropertyName = "Fecha_Entrega", ErrorMessage = "Para marcar el viaje como entregado indicá la fecha de entrega." });
                if (!v.Tiene_Evidencia)
                    errores.Add(new { PropertyName = "Evidencia", ErrorMessage = "Para marcar el viaje como entregado adjuntá la evidencia de la entrega (remito firmado o con la nota de rechazo)." });
            }

            if (nuevo == EstadoListoParaFacturar)
            {
                if (conPlataforma && string.IsNullOrWhiteSpace(v.Num_Transporte))
                    errores.Add(new { PropertyName = "Num_Transporte", ErrorMessage = "Para facturar el viaje debe tener N° de transporte SAP. Editá el viaje y cargalo." });
                if (conPlataforma && string.IsNullOrWhiteSpace(v.Num_Remito))
                    errores.Add(new { PropertyName = "Num_Remito", ErrorMessage = "Para facturar el viaje debe tener número de remito. Editá el viaje y cargalo." });
                if (conPlataforma && string.IsNullOrWhiteSpace(v.Num_de_Carga))
                    errores.Add(new { PropertyName = "Num_de_Carga", ErrorMessage = "Para facturar el viaje debe tener N° de entrega Rukas. Editá el viaje y cargalo." });
                bool tieneTarifa = (v.TarifarioID ?? 0) > 0;
                if (!tieneTarifa)
                    errores.Add(new { PropertyName = "Tarifa", ErrorMessage = "Para facturar el viaje debe tener tarifa asignada." });
            }

            return errores;
        }

        public IHttpActionResult Get(int id)
        {
            string connectionString = ConnectionStringHelper.GetConnectionString("SGTLEntities");

            try
            {
                using (var db = new SGTLAuditContext(connectionString))
                {
                    var viaje = db.Set<VIAJES>().Where(v => v.Viaje_ID == id).FirstOrDefault();

                    if (viaje == null)
                    {
                        return NotFound();
                    }

                    var dto = new ViajeDto
                    {
                        Viaje_ID = viaje.Viaje_ID,
                        OrigenID = viaje.OrigenID,
                        DestinoID = viaje.DestinoID,
                        Distancia_KM = viaje.Distancia_KM,
                        Num_Remito = (viaje.Num_Remito ?? "").Trim(),
                        Num_de_Carga = (viaje.Num_de_Carga ?? "").Trim(),
                        Fecha_Inicio = viaje.Fecha_Inicio,
                        Fecha_Fin = viaje.Fecha_Fin,
                        ChoferID = viaje.ChoferID,
                        CamionID = viaje.CamionID,
                        ClienteID = viaje.ClienteID,
                        Fecha_Alta = viaje.Fecha_Alta,
                        Usu_Alta = viaje.Usu_Alta,
                        Fecha_Modi = viaje.Fecha_Modi,
                        Usu_Modi = viaje.Usu_Modi
                    };

                    var est = db.Database.SqlQuery<ViajeGrillaDto>(SELECT_GRILLA + "WHERE v.Viaje_ID=@id", P("@id", id)).FirstOrDefault();
                    if (est != null)
                    {
                        dto.Num_Transporte = est.Num_Transporte;
                        dto.Estado = est.Estado;
                        dto.Resultado_Entrega = est.Resultado_Entrega;
                        dto.Fecha_Entrega = est.Fecha_Entrega;
                        dto.Tipo_Cliente = est.Tipo_Cliente;
                        dto.Tiene_Evidencia = est.Tiene_Evidencia;
                        dto.Facturada = est.Facturada;
                        dto.EnProforma_ID = est.EnProforma_ID;
                        dto.EnProforma_Numero = est.EnProforma_Numero;
                        dto.EnProforma_Estado = est.EnProforma_Estado;
                        dto.Presupuesto_ID = est.Presupuesto_ID;
                        dto.TarifarioID = est.TarifarioID;
                        dto.Tarifa_Modo = est.Tarifa_Modo;
                        dto.Vuelta = est.Vuelta;
                        dto.Estadia_Modulos = est.Estadia_Modulos;
                        dto.Falso_Flete = est.Falso_Flete;
                        dto.Adicionales = est.Adicionales;
                        dto.Vuelta_Vacia_Porcentaje = est.Vuelta_Vacia_Porcentaje;
                        dto.Importe_Base = est.Importe_Base;
                        dto.Tarifa_Detalle = est.Tarifa_Detalle;
                        dto.Importe = est.Importe;
                        dto.Importe_Detalle = est.Importe_Detalle;
                    }

                    return Ok(dto);
                }
            }
            catch (Exception ex)
            {
                return InternalServerError(ex);
            }
        }

        public IHttpActionResult Post([FromBody] ViajeDto viajeDto)
        {
            if (!ModelState.IsValid)
            {
                return BadRequest(ModelState);
            }

            if (viajeDto == null)
            {
                return BadRequest("No se recibieron datos del viaje.");
            }

            var errores = ValidarViaje(viajeDto);
            if (errores.Any())
            {
                return Content(HttpStatusCode.BadRequest, errores);
            }

            string connectionString = ConnectionStringHelper.GetConnectionString("SGTLEntities");

            try
            {
                using (var db = new SGTLAuditContext(connectionString))
                {
                    var erroresCliente = ValidarCliente(db, viajeDto);
                    if (erroresCliente.Any()) return Content(HttpStatusCode.BadRequest, erroresCliente);
                    var erroresChofer = ValidarChofer(db, viajeDto);
                    if (erroresChofer.Any())
                    {
                        return Content(HttpStatusCode.BadRequest, erroresChofer);
                    }
                    var erroresAdicionales = ValidarAdicionales(db, viajeDto);
                    if (erroresAdicionales.Any()) return Content(HttpStatusCode.BadRequest, erroresAdicionales);

                    var ocupado = Ocupacion.Errores(db, viajeDto.CamionID, viajeDto.ChoferID, viajeDto.Fecha_Inicio, viajeDto.Fecha_Fin, 0, 0,
                        viajeDto.OrigenID, viajeDto.DestinoID);
                    if (ocupado.Any())
                    {
                        return Content(HttpStatusCode.BadRequest, ocupado);
                    }

                    viajeDto.Vuelta = null;
                    viajeDto.Falso_Flete = false;
                    var calculo = CalcularImporte(db, 0, viajeDto, new TarifaGuardadaRow(), true);
                    if (!calculo.Ok)
                    {
                        return Content(HttpStatusCode.BadRequest, ErrorTarifa(calculo));
                    }
                    var plan = PlanDelViaje(db, 0, viajeDto, calculo.AplicaVuelta, calculo.Importe, null, "se registró un viaje");
                    if (plan != null && plan.Vuelta == 2)
                    {
                        viajeDto.Vuelta = 2;
                        calculo = CalcularImporte(db, 0, viajeDto, new TarifaGuardadaRow(), true);
                        if (!calculo.Ok)
                        {
                            return Content(HttpStatusCode.BadRequest, ErrorTarifa(calculo));
                        }
                    }

                    var usuario = SesionSegura.NombreUsuario(Request);
                    var viaje = new VIAJES
                    {
                        OrigenID = viajeDto.OrigenID,
                        DestinoID = viajeDto.DestinoID,
                        Distancia_KM = viajeDto.Distancia_KM,
                        Num_Remito = viajeDto.Num_Remito,
                        Num_de_Carga = viajeDto.Num_de_Carga,
                        Fecha_Inicio = viajeDto.Fecha_Inicio,
                        Fecha_Fin = viajeDto.Fecha_Fin,
                        ChoferID = viajeDto.ChoferID,
                        CamionID = viajeDto.CamionID,
                        ClienteID = viajeDto.ClienteID,
                        Fecha_Alta = HoraArgentina.Ahora(),
                        Usu_Alta = usuario,
                        Fecha_Modi = HoraArgentina.Ahora(),
                        Usu_Modi = usuario
                    };

                    db.Set<VIAJES>().Add(viaje);

                    try
                    {
                        db.SaveChanges();
                        GuardarNumTransporte(db, viaje.Viaje_ID, viajeDto.Num_Transporte);
                        GuardarImporte(db, viaje.Viaje_ID, viajeDto, calculo, usuario);
                        AuditarKmManual(viaje.Viaje_ID, viajeDto, usuario);
                        var orden = AplicarOrden(db, plan, "se registró el viaje #" + viaje.Viaje_ID, usuario);
                        var whatsApp = NotificarChofer(db, viaje);
                        return Ok(new { Viaje_ID = viaje.Viaje_ID, Message = "Viaje registrado correctamente.", WhatsApp = whatsApp, Orden = orden });
                    }
                    catch (DbEntityValidationException ex)
                    {
                        var validationErrors = new List<string>();
                        foreach (var validationResult in ex.EntityValidationErrors)
                        {
                            foreach (var error in validationResult.ValidationErrors)
                            {
                                validationErrors.Add($"Property: {error.PropertyName}, Error: {error.ErrorMessage}");
                            }
                        }
                        return Content(HttpStatusCode.BadRequest, validationErrors);
                    }
                    catch (DbUpdateException ex)
                    {
                        var errorMessage = ex.InnerException?.InnerException?.Message ?? ex.InnerException?.Message ?? ex.Message;
                        return InternalServerError(new Exception("Error al guardar el viaje.", new Exception(errorMessage)));
                    }
                }
            }
            catch (Exception ex)
            {
                return InternalServerError(ex);
            }
        }

        public IHttpActionResult Put(int id, [FromBody] ViajeDto viajeDto)
        {
            if (!ModelState.IsValid)
            {
                return BadRequest(ModelState);
            }

            if (viajeDto == null)
            {
                return BadRequest("No se recibieron datos del viaje.");
            }

            var errores = ValidarViaje(viajeDto);
            if (errores.Any())
            {
                return Content(HttpStatusCode.BadRequest, errores);
            }

            string connectionString = ConnectionStringHelper.GetConnectionString("SGTLEntities");

            using (var db = new SGTLAuditContext(connectionString))
            {
                var viaje = db.Set<VIAJES>().Find(id);

                if (viaje == null)
                {
                    return NotFound();
                }

                if (viaje.ClienteID != viajeDto.ClienteID)
                {
                    var erroresCliente = ValidarCliente(db, viajeDto);
                    if (erroresCliente.Any()) return Content(HttpStatusCode.BadRequest, erroresCliente);
                }

                var erroresAdicionales = ValidarAdicionales(db, viajeDto);
                if (erroresAdicionales.Any()) return Content(HttpStatusCode.BadRequest, erroresAdicionales);

                if (EstaVinculadoAProformaFacturada(db, id))
                {
                    return Content(HttpStatusCode.Conflict, new { error = "No se puede editar el viaje porque pertenece a una proforma Facturada." });
                }

                var proformaDelViaje = ProformaQueIncluye(db, id);
                if (BloqueaPorProforma(proformaDelViaje))
                {
                    return Content(HttpStatusCode.Conflict, new { error = "El viaje está en la proforma " + TextoProforma(proformaDelViaje) + ": no se puede modificar. Si hay que corregirlo, anulá la proforma." });
                }

                var estado = EstadoActual(db, id);
                if (estado == EstadoFacturado)
                {
                    return Content(HttpStatusCode.BadRequest, new List<object>
                    {
                        new { PropertyName = "Estado", ErrorMessage = "El viaje ya está facturado: no se puede editar. Si hay que corregirlo, emití la nota de crédito de su comprobante desde la proforma." }
                    });
                }
                if (estado == EstadoCancelado)
                    return Content(HttpStatusCode.BadRequest, new List<object>
                    {
                        new { PropertyName = "Estado", ErrorMessage = "No se puede editar el viaje: está cancelado." }
                    });
                if (estado == EstadoSinCarga && (viajeDto.Vuelta_Vacia_Porcentaje ?? 0m) > 0)
                    return Content(HttpStatusCode.BadRequest, new List<object>
                    {
                        new { PropertyName = "Adicionales", ErrorMessage = "Vuelta vacía de más: el viaje está sin carga." }
                    });

                viajeDto.Vuelta = TarifaGuardada(db, id).Vuelta;
                viajeDto.Falso_Flete = TarifaGuardada(db, id).Falso_Flete;

                bool desdePresupuesto = db.Database.SqlQuery<int>("SELECT COUNT(*) FROM dbo.PRESUPUESTOS WHERE ViajeID=@id", new SqlParameter("@id", id)).First() > 0;
                if (desdePresupuesto && (viaje.ClienteID != viajeDto.ClienteID || viaje.OrigenID != viajeDto.OrigenID || viaje.DestinoID != viajeDto.DestinoID ||
                    !MismaDistancia(viaje.Distancia_KM, viajeDto.Distancia_KM) ||
                    CambiaTarifario(TarifaGuardada(db, id), viajeDto)))
                    return Content(HttpStatusCode.Conflict, new { error = "El viaje se generó desde un presupuesto aceptado: el cliente, el recorrido, los km y la tarifa son los del presupuesto y no se pueden cambiar. Si cambia el recorrido, hace falta un presupuesto nuevo." });

                var tarifaGuardada = TarifaGuardada(db, id);
                bool cambiaTarifa = false, tarifaEditable = false;

                bool cambioHojaDeRuta = false, cambioKm = false;
                OrdenDelDia.Plan plan = null;
                int? camionNuevo = null, choferNuevo = null;
                string cambioAsignacion = null;
                int choferAnteriorId = viaje.ChoferID;
                if (EsRegistrado(estado))
                {
                    var erroresChofer = ValidarChofer(db, viajeDto);
                    if (erroresChofer.Any())
                    {
                        return Content(HttpStatusCode.BadRequest, erroresChofer);
                    }

                    var ocupado = Ocupacion.Errores(db, viajeDto.CamionID, viajeDto.ChoferID, viajeDto.Fecha_Inicio, viajeDto.Fecha_Fin, id, 0,
                        viajeDto.OrigenID, viajeDto.DestinoID);
                    if (ocupado.Any())
                    {
                        return Content(HttpStatusCode.BadRequest, ocupado);
                    }

                    var antesOrden = OrdenDelDia.SujetoDeViaje(db, id);
                    if (desdePresupuesto)
                        plan = PlanDelViaje(db, id, viajeDto, tarifaGuardada.Vuelta.HasValue, tarifaGuardada.Importe_Base, antesOrden, "se modificó el viaje #" + id);
                    else
                    {
                        viajeDto.Vuelta = null;
                        var previo = CalcularImporte(db, id, viajeDto, tarifaGuardada, true);
                        plan = PlanDelViaje(db, id, viajeDto, previo.Ok && previo.AplicaVuelta, previo.Ok ? previo.Importe : (decimal?)null,
                            antesOrden, "se modificó el viaje #" + id);
                        viajeDto.Vuelta = plan != null && plan.Aplica ? plan.Vuelta : null;
                    }

                    tarifaEditable = true;
                    cambiaTarifa = CambiaLaTarifa(viaje, tarifaGuardada, viajeDto);

                    cambioHojaDeRuta = viaje.ChoferID != viajeDto.ChoferID
                        || viaje.OrigenID != viajeDto.OrigenID
                        || viaje.DestinoID != viajeDto.DestinoID
                        || viaje.Fecha_Inicio != viajeDto.Fecha_Inicio;
                    cambioKm = (viaje.Distancia_KM ?? "").Trim() != (viajeDto.Distancia_KM ?? "").Trim();

                    viaje.OrigenID = viajeDto.OrigenID;
                    viaje.DestinoID = viajeDto.DestinoID;
                    viaje.Distancia_KM = viajeDto.Distancia_KM;
                    viaje.Fecha_Inicio = viajeDto.Fecha_Inicio;
                    viaje.Fecha_Fin = viajeDto.Fecha_Fin;
                    viaje.ChoferID = viajeDto.ChoferID;
                    viaje.CamionID = viajeDto.CamionID;
                    viaje.ClienteID = viajeDto.ClienteID;
                    viaje.TarifaFijaID = null;
                    viaje.TarifaKmID = null;
                }
                else
                {
                    bool corrigeTarifa = estado == "Listo_para_facturar"
                        && EsConPlataforma(TipoCliente(db, viaje.ClienteID));
                    bool enViaje = estado == EstadoEnViaje;
                    var erroresBloqueados = ValidarCamposBloqueados(viaje, tarifaGuardada, viajeDto, estado, corrigeTarifa, enViaje);
                    if (erroresBloqueados.Any())
                    {
                        return Content(HttpStatusCode.BadRequest, erroresBloqueados);
                    }
                    if (enViaje && (viaje.CamionID != viajeDto.CamionID || viaje.ChoferID != viajeDto.ChoferID))
                    {
                        var motivo = Recortar(viajeDto.Cambio_Motivo, 200);
                        if (motivo.Length == 0)
                            return Content(HttpStatusCode.BadRequest, new List<object> { new { PropertyName = "Cambio_Motivo", ErrorMessage = "Completá el motivo." } });
                        var erroresChofer = ValidarChofer(db, viajeDto);
                        if (erroresChofer.Any()) return Content(HttpStatusCode.BadRequest, erroresChofer);
                        var ocupado = Ocupacion.Errores(db, viaje.CamionID != viajeDto.CamionID ? viajeDto.CamionID : 0,
                            viaje.ChoferID != viajeDto.ChoferID ? viajeDto.ChoferID : 0, viaje.Fecha_Inicio, viaje.Fecha_Fin, id, 0,
                            viaje.OrigenID, viaje.DestinoID);
                        if (ocupado.Any()) return Content(HttpStatusCode.BadRequest, ocupado);
                        var partes = new List<string>();
                        if (viaje.CamionID != viajeDto.CamionID) partes.Add("CamionID " + viaje.CamionID + " -> " + viajeDto.CamionID);
                        if (viaje.ChoferID != viajeDto.ChoferID) partes.Add("ChoferID " + viaje.ChoferID + " -> " + viajeDto.ChoferID);
                        cambioAsignacion = "Cambio con el viaje en curso: " + string.Join("; ", partes) + ". Motivo: " + motivo;
                        cambioHojaDeRuta = viaje.ChoferID != viajeDto.ChoferID;
                        camionNuevo = viajeDto.CamionID;
                        choferNuevo = viajeDto.ChoferID;
                    }
                    if (corrigeTarifa)
                    {
                        tarifaEditable = true;
                        cambiaTarifa = CambiaLaTarifa(viaje, tarifaGuardada, viajeDto);
                        cambioKm = (viaje.Distancia_KM ?? "").Trim() != (viajeDto.Distancia_KM ?? "").Trim();
                        viaje.Distancia_KM = viajeDto.Distancia_KM;
                        viaje.TarifaFijaID = null;
                        viaje.TarifaKmID = null;
                    }
                }

                var calculo = CalcularImporte(db, id, DatosParaImporte(viaje, viajeDto, tarifaGuardada, tarifaEditable), tarifaGuardada, cambiaTarifa);
                if (!calculo.Ok && (cambiaTarifa || CambianAdicionales(tarifaGuardada, viajeDto)))
                {
                    return Content(HttpStatusCode.BadRequest, ErrorTarifa(calculo));
                }

                if (camionNuevo.HasValue) viaje.CamionID = camionNuevo.Value;
                if (choferNuevo.HasValue) viaje.ChoferID = choferNuevo.Value;
                viaje.Num_Remito = viajeDto.Num_Remito;
                viaje.Num_de_Carga = viajeDto.Num_de_Carga;
                var usuario = SesionSegura.NombreUsuario(Request);
                viaje.Fecha_Modi = HoraArgentina.Ahora();
                viaje.Usu_Modi = usuario;

                db.Entry(viaje).State = System.Data.Entity.EntityState.Modified;

                try
                {
                    db.SaveChanges();
                    GuardarNumTransporte(db, id, viajeDto.Num_Transporte);
                    if (calculo.Ok) GuardarImporte(db, id, DatosParaImporte(viaje, viajeDto, tarifaGuardada, tarifaEditable), calculo, usuario);
                    if (cambioKm) AuditarKmManual(id, viajeDto, usuario);
                    if (cambioAsignacion != null)
                        SGTLAuditContext.RegistrarEvento(Cn(), UsuarioCorto(usuario), "UPDATE", "VIAJES", "Viaje_ID=" + id, cambioAsignacion);
                    var orden = AplicarOrden(db, plan, "se modificó el viaje #" + id, usuario);
                    object whatsApp = null, whatsAppDesasignado = null;
                    if (cambioHojaDeRuta)
                    {
                        if (choferAnteriorId > 0 && choferAnteriorId != viaje.ChoferID)
                            whatsAppDesasignado = NotificarDesasignacion(db, viaje, choferAnteriorId);
                        whatsApp = NotificarChofer(db, viaje);
                    }
                    return Ok(new { Message = "Viaje actualizado correctamente.", WhatsApp = whatsApp, WhatsAppDesasignado = whatsAppDesasignado, Orden = orden });
                }
                catch (DbEntityValidationException ex)
                {
                    var validationErrors = new List<object>();
                    foreach (var validationResult in ex.EntityValidationErrors)
                    {
                        foreach (var error in validationResult.ValidationErrors)
                        {
                            validationErrors.Add(new { error.PropertyName, error.ErrorMessage });
                        }
                    }
                    return Content(HttpStatusCode.BadRequest, validationErrors);
                }
                catch (DbUpdateConcurrencyException)
                {
                    return Conflict();
                }
                catch (DbUpdateException ex)
                {
                    var errorMessage = ex.InnerException?.InnerException?.Message ?? ex.InnerException?.Message ?? ex.Message;
                    return InternalServerError(new Exception("Error al actualizar el viaje.", new Exception(errorMessage)));
                }
            }
        }

        public IHttpActionResult Delete(int id)
        {
            string connectionString = ConnectionStringHelper.GetConnectionString("SGTLEntities");

            try
            {
                using (var db = new SGTLAuditContext(connectionString))
                {
                    var viaje = db.Set<VIAJES>().Find(id);

                    if (viaje == null)
                    {
                        return NotFound();
                    }

                    if (EstaVinculadoAProformaFacturada(db, id))
                    {
                        return Content(HttpStatusCode.Conflict, new { error = "No se puede eliminar el viaje porque pertenece a una proforma Facturada." });
                    }

                    var proformaDelViaje = ProformaQueIncluye(db, id);
                    if (proformaDelViaje != null)
                    {
                        return Content(HttpStatusCode.Conflict, new { error = "No se puede eliminar el viaje porque está en la proforma " + TextoProforma(proformaDelViaje) + ". Quitalo de la proforma o anulala primero." });
                    }

                    var estado = EstadoActual(db, id);
                    if (estado == EstadoCancelado)
                        return Content(HttpStatusCode.Conflict, new { error = "No se puede eliminar el viaje: está cancelado." });
                    if (!EsRegistrado(estado))
                    {
                        return Content(HttpStatusCode.BadRequest, new List<object>
                        {
                            new { PropertyName = "Estado", ErrorMessage = "No se puede eliminar el viaje: está " + estado.Replace('_', ' ').ToLowerInvariant() + "." }
                        });
                    }

                    var presupuestoId = db.Database.SqlQuery<int>("SELECT TOP (1) Presupuesto_ID FROM dbo.PRESUPUESTOS WHERE ViajeID=@id", new SqlParameter("@id", id)).FirstOrDefault();
                    if (presupuestoId > 0)
                        return Content(HttpStatusCode.Conflict, new { error = "No se puede eliminar el viaje: viene del presupuesto #" + presupuestoId + "." });

                    if (db.Database.SqlQuery<int>("SELECT COUNT(*) FROM dbo.VIAJE_GASTOS WHERE Viaje_ID=@id", P("@id", id)).First() > 0)
                        return Content(HttpStatusCode.Conflict, new { error = "No se puede eliminar el viaje: tiene gastos cargados." });
                    db.Database.ExecuteSqlCommand("DELETE FROM VIAJE_EVIDENCIA WHERE Viaje_ID=@id", P("@id", id));

                    var antesOrden = OrdenDelDia.SujetoDeViaje(db, id);
                    var plan = antesOrden != null && antesOrden.Aplica ? OrdenDelDia.Planificar(db, null, antesOrden, "se eliminó el viaje #" + id) : null;

                    db.Set<VIAJES>().Remove(viaje);

                    try
                    {
                        db.Configuration.ValidateOnSaveEnabled = false;
                        db.SaveChanges();
                        var orden = AplicarOrden(db, plan, "se eliminó el viaje #" + id, null);
                        var whatsApp = NotificarCancelacion(db, viaje);
                        return Ok(new { Message = "Viaje eliminado correctamente.", Orden = orden, WhatsApp = whatsApp });
                    }
                    catch (DbUpdateConcurrencyException)
                    {
                        return Conflict();
                    }
                    catch (DbUpdateException ex)
                    {
                        var errorMessage = ex.InnerException?.InnerException?.Message ?? ex.InnerException?.Message ?? ex.Message;
                        return InternalServerError(new Exception("Error al eliminar el viaje.", new Exception(errorMessage)));
                    }
                }
            }
            catch (Exception ex)
            {
                return InternalServerError(ex);
            }
        }

        private const int LargoReferencia = 20;

        private static bool MismaDistancia(string a, string b)
        {
            var km = TarifarioCalculo.LeerKm(a);
            return km.HasValue && km == TarifarioCalculo.LeerKm(b);
        }

        private List<object> ValidarViaje(ViajeDto v)
        {
            var errores = new List<object>();

            if (v.ClienteID <= 0)
                errores.Add(new { PropertyName = "ClienteID", ErrorMessage = "Seleccioná un cliente." });

            if (v.OrigenID <= 0)
                errores.Add(new { PropertyName = "OrigenID", ErrorMessage = "Seleccioná un origen." });

            if (v.DestinoID <= 0)
                errores.Add(new { PropertyName = "DestinoID", ErrorMessage = "Seleccioná un destino." });

            if (v.Fecha_Fin < v.Fecha_Inicio)
                errores.Add(new { PropertyName = "Fecha_Fin", ErrorMessage = "La fecha de fin no puede ser anterior a la fecha de inicio." });

            v.Num_Remito = (v.Num_Remito ?? "").Trim();
            v.Num_de_Carga = (v.Num_de_Carga ?? "").Trim();
            v.Num_Transporte = (v.Num_Transporte ?? "").Trim();

            if (v.Num_Remito.Length > LargoReferencia)
                errores.Add(new { PropertyName = "Num_Remito", ErrorMessage = "El número de remito no puede superar " + LargoReferencia + " caracteres." });

            if (v.Num_Transporte.Length > LargoReferencia)
                errores.Add(new { PropertyName = "Num_Transporte", ErrorMessage = "El N° de transporte SAP no puede superar " + LargoReferencia + " caracteres." });

            if (v.Num_de_Carga.Length > LargoReferencia)
                errores.Add(new { PropertyName = "Num_de_Carga", ErrorMessage = "El N° entrega Rukas no puede superar " + LargoReferencia + " caracteres." });

            bool tieneTarifario = UsaTarifario(v.TarifarioID);
            if (!tieneTarifario)
                errores.Add(new { PropertyName = "Tarifa", ErrorMessage = "Asigná una tarifa al viaje." });

            if (tieneTarifario && !string.IsNullOrEmpty(v.Tarifa_Modo) && v.Tarifa_Modo != "Fija" && v.Tarifa_Modo != "Km")
                errores.Add(new { PropertyName = "Tarifa", ErrorMessage = "Elegí la tarifa: fija o por km." });
            if (v.Vuelta.HasValue && v.Vuelta.Value != 1 && v.Vuelta.Value != 2)
                errores.Add(new { PropertyName = "Vuelta", ErrorMessage = "La vuelta tiene que ser la 1ª o la 2ª." });
            if (v.Adicionales != null)
            {
                string normalizado;
                int modulos;
                decimal? vueltaVacia;
                var errorAdicionales = TarifarioCalculo.LeerAdicionales(v.Adicionales, out normalizado, out modulos, out vueltaVacia);
                if (errorAdicionales != null)
                    errores.Add(new { PropertyName = "Adicionales", ErrorMessage = errorAdicionales });
                else
                {
                    v.Adicionales = normalizado;
                    v.Estadia_Modulos = modulos;
                    v.Vuelta_Vacia_Porcentaje = vueltaVacia;
                }
            }
            else
                v.Vuelta_Vacia_Porcentaje = null;
            if (v.Estadia_Modulos < 0 || v.Estadia_Modulos > TarifarioCalculo.MaxEstadiaModulos)
                errores.Add(new { PropertyName = "Adicionales", ErrorMessage = "Adicionales de más: el máximo es " + TarifarioCalculo.MaxEstadiaModulos + " módulos." });

            return errores;
        }
    }
}
