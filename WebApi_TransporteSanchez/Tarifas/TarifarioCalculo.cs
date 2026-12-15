using System;
using System.Collections.Generic;
using System.Data.Entity;
using System.Data.SqlClient;
using System.Globalization;
using System.Linq;

namespace WebApi_TransporteSanchez.Tarifas
{
    public static class TarifarioCalculo
    {
        public static readonly string[] TiposVehiculo = { "Furgón", "Balancín (3 ejes)", "Chasis (2 ejes)", "Liviano" };

        public const int MaxEstadiaModulos = 99;

        private static readonly CultureInfo EsAr = new CultureInfo("es-AR");

        public class Tarifario
        {
            public int Tarifario_ID { get; set; }
            public string Nombre { get; set; }
            public DateTime Vigente_Desde { get; set; }
            public bool Para_Todos { get; set; }
            public int Anio_Corte { get; set; }
            public int Km_Banda1 { get; set; }
            public int Km_Banda2 { get; set; }
            public int Km_Banda3 { get; set; }
            public decimal Estadia_Modulo { get; set; }
            public int Estadia_Horas_Modulo { get; set; }
            public int Estadia_Desde_Horas { get; set; }
            public int Estadia_Desde_Horas_Larga { get; set; }
            public decimal Falso_Flete_Porcentaje { get; set; }
        }

        public class Valores
        {
            public int Tarifario_ID { get; set; }
            public bool Modelo_Nuevo { get; set; }
            public string Tipo_Vehiculo { get; set; }
            public decimal Valor_Banda1_Vuelta1 { get; set; }
            public decimal Valor_Banda1_Vuelta2 { get; set; }
            public decimal Valor_Banda2 { get; set; }
            public decimal Valor_Banda3 { get; set; }
            public decimal Valor_Km { get; set; }
        }

        private class CamionTarifa
        {
            public string Dominio { get; set; }
            public string Tipo { get; set; }
            public int AñoModelo { get; set; }
        }
        public class Pedido
        {
            public int ViajeId { get; set; }
            public int ClienteID { get; set; }
            public bool UsaTarifario { get; set; }
            public bool PorKm { get; set; }
            public DateTime FechaInicio { get; set; }
            public int CamionID { get; set; }
            public decimal? Km { get; set; }
            public int? Vuelta { get; set; }
            public bool FalsoFlete { get; set; }
            public int EstadiaModulos { get; set; }
            public decimal VueltaVaciaPorcentaje { get; set; }
        }

        public class Resultado
        {
            public bool Ok { get; set; }
            public string Mensaje { get; set; }

            public int? TarifarioID { get; set; }
            public string Tarifario { get; set; }
            public string TipoVehiculo { get; set; }
            public bool? ModeloNuevo { get; set; }
            public string Banda { get; set; }
            public bool AplicaVuelta { get; set; }
            public int? Vuelta { get; set; }

            public decimal ImporteBase { get; set; }
            public string TarifaDetalle { get; set; }
            public decimal FalsoFlete { get; set; }
            public decimal? FalsoFletePorcentaje { get; set; }
            public decimal Estadia { get; set; }
            public decimal? EstadiaModulo { get; set; }
            public decimal VueltaVacia { get; set; }
            public decimal? VueltaVaciaPorcentaje { get; set; }
            public decimal Importe { get; set; }
            public string ImporteDetalle { get; set; }
        }

        private static SqlParameter P(string n, object v) { return new SqlParameter(n, v ?? DBNull.Value); }

        public static string Pesos(decimal v) { return "$ " + v.ToString("N2", EsAr); }
        public static string Km(decimal v) { return v.ToString("0.#", EsAr); }

        public static decimal? LeerKm(string km)
        {
            decimal x;
            return decimal.TryParse((km ?? "").Trim().Replace(',', '.'), NumberStyles.Number, CultureInfo.InvariantCulture, out x) ? x : (decimal?)null;
        }

        public static decimal Redondear(decimal v) { return decimal.Round(v, 2, MidpointRounding.AwayFromZero); }

        public static bool TipoValido(string tipo) { return TiposVehiculo.Contains((tipo ?? "").Trim()); }

        public static string Antiguedad(Tarifario t, bool modeloNuevo)
        {
            return "modelo " + Modelos(t, modeloNuevo);
        }

        public static string Modelos(Tarifario t, bool modeloNuevo)
        {
            return modeloNuevo ? t.Anio_Corte + " en adelante" : (t.Anio_Corte - 1) + " o anterior";
        }

        private const string COLUMNAS_TARIFARIO =
            "t.Tarifario_ID, t.Nombre, t.Vigente_Desde, t.Para_Todos, t.Anio_Corte, t.Km_Banda1, t.Km_Banda2, t.Km_Banda3, t.Estadia_Modulo, " +
            "t.Estadia_Horas_Modulo, t.Estadia_Desde_Horas, t.Estadia_Desde_Horas_Larga, t.Falso_Flete_Porcentaje ";

        public static Tarifario Vigente(DbContext db, DateTime fecha, int clienteId = 0)
        {
            return db.Database.SqlQuery<Tarifario>(
                "SELECT TOP (1) " + COLUMNAS_TARIFARIO + "FROM dbo.TARIFARIOS t " +
                "WHERE t.Eliminado = 0 AND t.Vigente_Desde <= @f AND (t.Para_Todos = 1 OR EXISTS (SELECT 1 FROM dbo.TARIFARIO_CLIENTES tc " +
                "WHERE tc.Tarifario_ID = t.Tarifario_ID AND tc.ClienteID = @c)) " +
                "ORDER BY t.Para_Todos, t.Vigente_Desde DESC", P("@f", fecha.Date), P("@c", clienteId)).FirstOrDefault();
        }

        public static Resultado CalcularBase(DbContext db, Pedido p)
        {
            var r = new Resultado();

            if (p.ViajeId > 0)
            {
                var presupuesto = db.Database.SqlQuery<PresupuestoRow>(
                    "SELECT TOP (1) Presupuesto_ID, Datos FROM dbo.PRESUPUESTOS WHERE ViajeID=@id AND Estado='Aceptado' ORDER BY Presupuesto_ID DESC",
                    P("@id", p.ViajeId)).FirstOrDefault();
                if (presupuesto != null)
                {
                    decimal importe;
                    if (!ImportePresupuesto(presupuesto.Datos, out importe))
                        return Falla("El presupuesto #" + presupuesto.Presupuesto_ID + " del viaje no tiene un importe válido.");
                    r.Ok = true;
                    r.ImporteBase = importe;
                    r.TarifaDetalle = "Presupuesto #" + presupuesto.Presupuesto_ID;
                    return r;
                }
            }

            if (p.UsaTarifario)
                return CalcularTarifario(db, p);

            return Falla("Asigná una tarifa al viaje.");
        }

        private static Resultado CalcularTarifario(DbContext db, Pedido p)
        {
            var t = Vigente(db, p.FechaInicio, p.ClienteID);
            if (t == null)
                return Falla("No hay una tabla de tarifas vigente el " + p.FechaInicio.ToString("dd/MM/yyyy") + " para este cliente. Cargala en Gestionar tarifas.");

            if (p.CamionID <= 0) return Falla("Elegí el camión para calcular la tarifa.");
            var camion = db.Database.SqlQuery<CamionTarifa>(
                "SELECT RTRIM(ISNULL(Dominio,'')) AS Dominio, ISNULL(Tipo,'') AS Tipo, ISNULL(TRY_CAST(AñoModelo AS int), 0) AS AñoModelo FROM dbo.CAMIONES WHERE Camion_ID=@id",
                P("@id", p.CamionID)).FirstOrDefault();
            if (camion == null) return Falla("El camión elegido ya no existe.");
            if (!TipoValido(camion.Tipo))
                return Falla("El camión " + camion.Dominio + " no tiene un tipo de la tabla (Furgón, Balancín, Chasis o Liviano). Elegilo en Gestionar camiones.");

            if (!p.Km.HasValue || p.Km.Value <= 0) return Falla("Cargá la distancia para calcular la tarifa.");

            bool nuevo = camion.AñoModelo >= t.Anio_Corte;
            var v = db.Database.SqlQuery<Valores>(
                "SELECT Tarifario_ID, Modelo_Nuevo, Tipo_Vehiculo, Valor_Banda1_Vuelta1, Valor_Banda1_Vuelta2, Valor_Banda2, Valor_Banda3, Valor_Km " +
                "FROM dbo.TARIFARIO_VALORES WHERE Tarifario_ID=@t AND Modelo_Nuevo=@n AND Tipo_Vehiculo=@tipo",
                P("@t", t.Tarifario_ID), P("@n", nuevo), P("@tipo", camion.Tipo.Trim())).FirstOrDefault();
            if (v == null)
                return Falla("La tabla \"" + t.Nombre + "\" no tiene valores para " + camion.Tipo.Trim() + ", " + Antiguedad(t, nuevo) + ". Completala en Gestionar tarifas.");

            return BaseConTabla(t, v, camion.Tipo.Trim(), nuevo, p.PorKm, p.Km.Value, p.Vuelta);
        }
        public static Resultado BaseConTabla(Tarifario t, Valores v, string tipo, bool nuevo, bool porKm, decimal km, int? vuelta)
        {
            var r = new Resultado
            {
                Ok = true,
                TarifarioID = t.Tarifario_ID,
                Tarifario = t.Nombre,
                TipoVehiculo = tipo,
                ModeloNuevo = nuevo
            };

            if (porKm)
            {
                r.Banda = "por km (" + Km(km) + " km × " + Pesos(v.Valor_Km) + ")";
                r.ImporteBase = Redondear(v.Valor_Km * km);
            }
            else if (km <= t.Km_Banda1)
            {
                int numero = vuelta == 2 ? 2 : 1;
                r.AplicaVuelta = true;
                r.Vuelta = numero;
                r.Banda = "fija hasta " + t.Km_Banda1 + " km, " + numero + "ª vuelta";
                r.ImporteBase = numero == 2 ? v.Valor_Banda1_Vuelta2 : v.Valor_Banda1_Vuelta1;
            }
            else if (km <= t.Km_Banda2)
            {
                r.Banda = "fija de más de " + t.Km_Banda1 + " y hasta " + t.Km_Banda2 + " km";
                r.ImporteBase = v.Valor_Banda2;
            }
            else if (km <= t.Km_Banda3)
            {
                r.Banda = "fija de más de " + t.Km_Banda2 + " y hasta " + t.Km_Banda3 + " km";
                r.ImporteBase = v.Valor_Banda3;
            }
            else
            {
                decimal excedente = km - t.Km_Banda3;
                r.Banda = "fija hasta " + t.Km_Banda3 + " km (" + Pesos(v.Valor_Banda3) + ") + " + Km(excedente) + " km × " + Pesos(v.Valor_Km);
                r.ImporteBase = v.Valor_Banda3 + Redondear(v.Valor_Km * excedente);
            }

            r.TarifaDetalle = t.Nombre + " · " + tipo + " " + Modelos(t, nuevo) + ", " + r.Banda;
            return r;
        }

        public static Resultado Completar(DbContext db, Resultado r, Pedido p)
        {
            if (!r.Ok) return r;
            if (p.EstadiaModulos < 0 || p.EstadiaModulos > MaxEstadiaModulos)
                return Falla("Los adicionales tienen que sumar entre 0 y " + MaxEstadiaModulos + " módulos.");
            if (p.VueltaVaciaPorcentaje < 0 || p.VueltaVaciaPorcentaje > 100)
                return Falla("El porcentaje de la vuelta vacía tiene que ser de 0 a 100.");

            Tarifario t = null;
            if (p.FalsoFlete || p.EstadiaModulos > 0)
            {
                t = Vigente(db, p.FechaInicio, p.ClienteID);
                if (t == null)
                    return Falla("No hay una tabla de tarifas vigente el " + p.FechaInicio.ToString("dd/MM/yyyy") + " para calcular el viaje sin carga y los adicionales. Cargala en Gestionar tarifas.");
            }
            return SumarAdicionales(r, t, p.FalsoFlete, p.EstadiaModulos, p.VueltaVaciaPorcentaje);
        }
        public static Resultado SumarAdicionales(Resultado r, Tarifario t, bool falsoFlete, int estadiaModulos, decimal vueltaVaciaPorcentaje = 0m)
        {
            r.FalsoFlete = 0;
            r.Estadia = 0;
            r.FalsoFletePorcentaje = null;
            r.EstadiaModulo = null;
            r.VueltaVacia = 0;
            r.VueltaVaciaPorcentaje = null;
            var detalle = r.TarifaDetalle + ": " + Pesos(r.ImporteBase);
            decimal importe = r.ImporteBase;

            if (t != null && falsoFlete)
            {
                decimal conFalso = Redondear(r.ImporteBase * t.Falso_Flete_Porcentaje / 100m);
                r.FalsoFletePorcentaje = t.Falso_Flete_Porcentaje;
                r.FalsoFlete = conFalso - r.ImporteBase;
                importe = conFalso;
                detalle += " · sin carga (" + t.Falso_Flete_Porcentaje.ToString("0.##", EsAr) + " %): " + Pesos(conFalso);
            }
            if (t != null && estadiaModulos > 0)
            {
                r.EstadiaModulo = t.Estadia_Modulo;
                r.Estadia = Redondear(t.Estadia_Modulo * estadiaModulos);
                importe += r.Estadia;
                detalle += " · adicionales (" + estadiaModulos + (estadiaModulos == 1 ? " módulo" : " módulos") + "): " + Pesos(r.Estadia);
            }
            if (vueltaVaciaPorcentaje > 0 && !falsoFlete)
            {
                r.VueltaVaciaPorcentaje = vueltaVaciaPorcentaje;
                r.VueltaVacia = Redondear(r.ImporteBase * vueltaVaciaPorcentaje / 100m);
                importe += r.VueltaVacia;
                detalle += " · vuelta vacía (" + vueltaVaciaPorcentaje.ToString("0.##", EsAr) + " %): " + Pesos(r.VueltaVacia);
            }

            r.Importe = importe;
            r.ImporteDetalle = detalle.Length > 500 ? detalle.Substring(0, 500) : detalle;
            if (r.TarifaDetalle != null && r.TarifaDetalle.Length > 300) r.TarifaDetalle = r.TarifaDetalle.Substring(0, 300);
            return r;
        }

        public static Resultado Calcular(DbContext db, Pedido p)
        {
            return Completar(db, CalcularBase(db, p), p);
        }

        private class PresupuestoRow { public int Presupuesto_ID { get; set; } public string Datos { get; set; } }

        internal static bool ImportePresupuesto(string datos, out decimal importe)
        {
            importe = 0;
            try
            {
                var json = Newtonsoft.Json.Linq.JObject.Parse(datos ?? "");
                return decimal.TryParse((string)json["importe"], NumberStyles.Number, CultureInfo.InvariantCulture, out importe) && importe >= 0;
            }
            catch { return false; }
        }

        private static Resultado Falla(string mensaje) { return new Resultado { Ok = false, Mensaje = mensaje }; }

        public sealed class AdicionalFijo
        {
            public string Codigo;
            public string Nombre;
            public int Modulos;
            public AdicionalFijo(string codigo, string nombre, int modulos) { Codigo = codigo; Nombre = nombre; Modulos = modulos; }
        }

        public static readonly AdicionalFijo[] AdicionalesFijos =
        {
            new AdicionalFijo("espera_1_6", "Espera entre 1 y 6 hs", 1),
            new AdicionalFijo("espera_6_12", "Espera entre 6 y 12 hs", 2),
            new AdicionalFijo("espera_12_18", "Espera entre 12 y 18 hs", 3),
            new AdicionalFijo("espera_18_24", "Espera entre 18 y 24 hs", 4),
            new AdicionalFijo("espera_24_36", "Espera entre 24 y 36 hs", 6),
            new AdicionalFijo("espera_36_48", "Espera entre 36 y 48 hs", 8),
            new AdicionalFijo("espera_48_72", "Espera entre 48 y 72 hs", 12),
            new AdicionalFijo("espera_72_96", "Espera entre 72 y 96 hs", 16),
            new AdicionalFijo("descarga", "Adicional por descarga", 1),
            new AdicionalFijo("descarga_espera", "Descarga + espera", 2),
            new AdicionalFijo("repaletizado", "Repaletizado", 2),
            new AdicionalFijo("repaletizado_estadia", "Repaletizado + estadía", 3),
            new AdicionalFijo("estadia", "Estadía (módulos de 6 hs)", 1)
        };

        public const string CodigoVueltaVacia = "vuelta_vacia";
        public static readonly decimal[] PorcentajesVueltaVacia = { 10m, 20m, 23m, 30m, 40m, 45m, 50m, 60m, 70m };
        public const int MaxCantidadAdicional = 99;
        public const int MaxComentarioAdicional = 200;

        public sealed class AdicionalViaje
        {
            public string Codigo { get; set; }
            public string Nombre { get; set; }
            public int Cantidad { get; set; }
            public decimal? Porcentaje { get; set; }
            public string Comentario { get; set; }
        }
        public static string LeerAdicionales(string json, out string normalizado, out int modulos, out decimal? vueltaVacia)
        {
            normalizado = null;
            modulos = 0;
            vueltaVacia = null;
            if (string.IsNullOrWhiteSpace(json)) return null;
            List<AdicionalViaje> lista;
            try { lista = Newtonsoft.Json.JsonConvert.DeserializeObject<List<AdicionalViaje>>(json) ?? new List<AdicionalViaje>(); }
            catch { return "Adicionales sin leer: volvé a cargarlos."; }

            var limpia = new List<AdicionalViaje>();
            foreach (var a in lista)
            {
                if (a == null) continue;
                var codigo = (a.Codigo ?? "").Trim();
                var comentario = (a.Comentario ?? "").Trim();
                if (comentario.Length > MaxComentarioAdicional)
                    return "Comentario largo: hasta " + MaxComentarioAdicional + " caracteres.";
                if (codigo == CodigoVueltaVacia)
                {
                    if (vueltaVacia.HasValue) return "Vuelta vacía repetida: va una sola por viaje.";
                    if (!a.Porcentaje.HasValue || !PorcentajesVueltaVacia.Contains(a.Porcentaje.Value))
                        return "Porcentaje de la vuelta vacía no permitido: elegí uno de la lista.";
                    vueltaVacia = a.Porcentaje.Value;
                    limpia.Add(new AdicionalViaje { Codigo = codigo, Nombre = "Vuelta vacía", Cantidad = 1, Porcentaje = a.Porcentaje, Comentario = comentario });
                    continue;
                }
                var fijo = AdicionalesFijos.FirstOrDefault(f => f.Codigo == codigo);
                if (fijo == null) return "Adicional desconocido: elegí uno de la lista.";
                if (a.Cantidad < 1 || a.Cantidad > MaxCantidadAdicional)
                    return "Cantidad no permitida: tiene que ser de 1 a " + MaxCantidadAdicional + ".";
                modulos += fijo.Modulos * a.Cantidad;
                limpia.Add(new AdicionalViaje { Codigo = codigo, Nombre = fijo.Nombre, Cantidad = a.Cantidad, Comentario = comentario });
            }
            if (modulos > MaxEstadiaModulos)
                return "Adicionales de más: suman " + modulos + " módulos y el máximo es " + MaxEstadiaModulos + ".";
            normalizado = limpia.Count == 0 ? null : Newtonsoft.Json.JsonConvert.SerializeObject(limpia);
            if (normalizado != null && normalizado.Length > 2000) return "Adicionales de más: sacá alguno o acortá los comentarios.";
            return null;
        }

        public static string SinVueltaVacia(string json)
        {
            if (string.IsNullOrWhiteSpace(json)) return null;
            List<AdicionalViaje> lista;
            try { lista = Newtonsoft.Json.JsonConvert.DeserializeObject<List<AdicionalViaje>>(json) ?? new List<AdicionalViaje>(); }
            catch { return json; }
            var quedan = lista.Where(a => a != null && a.Codigo != CodigoVueltaVacia).ToList();
            return quedan.Count == 0 ? null : Newtonsoft.Json.JsonConvert.SerializeObject(quedan);
        }
    }
}
