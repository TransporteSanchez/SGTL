using System;
using System.Collections.Generic;
using System.Data.Entity;
using System.Data.SqlClient;
using System.Globalization;
using System.Linq;

namespace WebApi_TransporteSanchez.Viajes
{
    public static class Ocupacion
    {
        public class Choque
        {
            public string Clase { get; set; }
            public int Id { get; set; }
            public DateTime Inicio { get; set; }
            public DateTime Fin { get; set; }
            public DateTime Salida { get; set; }
            public DateTime Vuelta { get; set; }
        }

        public class Error
        {
            public string PropertyName { get; set; }
            public string ErrorMessage { get; set; }
        }

        public static List<Error> Errores(DbContext db, int camionId, int choferId, DateTime inicio, DateTime fin,
            int sinViaje, int sinPresupuesto, int origenId = 0, int destinoId = 0)
        {
            var errores = new List<Error>();
            if (fin <= inicio) return errores;

            var salida = inicio.AddMinutes(-MinutosAlGalpon(db, "Origen", origenId));
            var vuelta = fin.AddMinutes(MinutosAlGalpon(db, "Destino", destinoId));

            var ocupantes = new[]
            {
                new { Id = camionId, Nombre = "Camión", Columna = "CamionID", Campo = "$.camionId" },
                new { Id = choferId, Nombre = "Chofer", Columna = "ChoferID", Campo = "$.choferId" }
            };
            foreach (var ocupante in ocupantes.Where(o => o.Id > 0))
            {
                var choque = PrimerChoque(db, ocupante.Columna, ocupante.Campo, ocupante.Id, salida, vuelta, sinViaje, sinPresupuesto);
                if (choque == null) continue;
                errores.Add(new Error
                {
                    PropertyName = ocupante.Columna,
                    ErrorMessage = ocupante.Nombre + " ocupado: " + Texto(choque, inicio, fin, salida, vuelta)
                });
            }
            return errores;
        }

        private static int MinutosAlGalpon(DbContext db, string tipo, int lugarId)
        {
            if (lugarId <= 0) return 0;
            return db.Database.SqlQuery<int?>(
                @"SELECT k.Minutos FROM (SELECT TOP (1) Galpon_ID FROM dbo.GALPON ORDER BY Galpon_ID) g
                  JOIN dbo.GALPON_KM k ON k.Galpon_ID = g.Galpon_ID AND k.Tipo = @tipo AND k.Lugar_ID = @lugar",
                new SqlParameter("@tipo", tipo),
                new SqlParameter("@lugar", lugarId)).FirstOrDefault() ?? 0;
        }

        private static Choque PrimerChoque(DbContext db, string columna, string campo, int id, DateTime salida, DateTime vuelta,
            int sinViaje, int sinPresupuesto)
        {
            return db.Database.SqlQuery<Choque>(
                @"SELECT TOP (1) o.Clase, o.Id, o.Inicio, o.Fin, t.Salida, t.Vuelta FROM (
                    SELECT N'viaje' AS Clase, Viaje_ID AS Id, Fecha_Inicio AS Inicio, Fecha_Fin AS Fin,
                           OrigenID AS OrigenId, DestinoID AS DestinoId
                    FROM dbo.VIAJES
                    WHERE " + columna + @" = @id AND Viaje_ID <> @sinViaje AND ISNULL(Estado, '') <> 'Cancelado'
                    UNION ALL
                    SELECT N'presupuesto', p.Presupuesto_ID, f.Inicio, f.Fin, f.OrigenId, f.DestinoId
                    FROM dbo.PRESUPUESTOS p
                    CROSS APPLY (SELECT CASE WHEN ISJSON(p.Datos) = 1 THEN p.Datos END AS Json) d
                    CROSS APPLY (SELECT TRY_CAST(JSON_VALUE(d.Json, '$.fechaInicio') AS datetime2) AS Inicio,
                                        TRY_CAST(JSON_VALUE(d.Json, '$.fechaFin') AS datetime2) AS Fin,
                                        TRY_CAST(JSON_VALUE(d.Json, '$.origenId') AS int) AS OrigenId,
                                        TRY_CAST(JSON_VALUE(d.Json, '$.destinoId') AS int) AS DestinoId,
                                        TRY_CAST(JSON_VALUE(d.Json, @campo) AS int) AS Ocupante) f
                    WHERE p.Estado = 'Aceptado' AND p.ViajeID IS NULL
                      AND p.Presupuesto_ID <> @sinPresupuesto AND f.Ocupante = @id
                  ) o
                  OUTER APPLY (SELECT TOP (1) Galpon_ID FROM dbo.GALPON ORDER BY Galpon_ID) g
                  LEFT JOIN dbo.GALPON_KM ki ON ki.Galpon_ID = g.Galpon_ID AND ki.Tipo = 'Origen' AND ki.Lugar_ID = o.OrigenId
                  LEFT JOIN dbo.GALPON_KM kv ON kv.Galpon_ID = g.Galpon_ID AND kv.Tipo = 'Destino' AND kv.Lugar_ID = o.DestinoId
                  CROSS APPLY (SELECT DATEADD(MINUTE, -ISNULL(ki.Minutos, 0), o.Inicio) AS Salida,
                                      DATEADD(MINUTE, ISNULL(kv.Minutos, 0), o.Fin) AS Vuelta) t
                  WHERE t.Salida < @vuelta AND t.Vuelta > @salida
                  ORDER BY o.Inicio, o.Clase DESC",
                new SqlParameter("@id", id),
                new SqlParameter("@campo", campo),
                new SqlParameter("@sinViaje", sinViaje),
                new SqlParameter("@sinPresupuesto", sinPresupuesto),
                new SqlParameter("@salida", salida),
                new SqlParameter("@vuelta", vuelta)).FirstOrDefault();
        }

        private static string Texto(Choque choque, DateTime inicio, DateTime fin, DateTime salida, DateTime vuelta)
        {
            var texto = choque.Clase + " #" + choque.Id + ", " + Rango(choque.Inicio, choque.Fin, inicio);
            bool porElGalpon = choque.Inicio >= fin || choque.Fin <= inicio;
            if (porElGalpon && (choque.Salida != choque.Inicio || choque.Vuelta != choque.Fin))
                texto += "; con la ida y la vuelta al galpón, " + Rango(choque.Salida, choque.Vuelta, inicio);
            texto += ".";
            if (porElGalpon && (salida != inicio || vuelta != fin))
                texto += " Este viaje sale del galpón " + Momento(salida, inicio) + " y vuelve " + Momento(vuelta, inicio) + ".";
            return texto;
        }

        private static string Rango(DateTime desde, DateTime hasta, DateTime dia)
        {
            var formato = desde.Date == dia.Date && hasta.Date == dia.Date
                ? "de {0:HH:mm} hs a {1:HH:mm} hs"
                : "del {0:dd/MM/yyyy HH:mm} hs al {1:dd/MM/yyyy HH:mm} hs";
            return string.Format(CultureInfo.InvariantCulture, formato, desde, hasta);
        }

        private static string Momento(DateTime momento, DateTime dia)
        {
            var formato = momento.Date == dia.Date ? "a las {0:HH:mm} hs" : "el {0:dd/MM/yyyy} a las {0:HH:mm} hs";
            return string.Format(CultureInfo.InvariantCulture, formato, momento);
        }
    }
}
