using System.Collections.Generic;
using System.Data.Entity;
using System.Data.SqlClient;
using System.Linq;

namespace WebApi_TransporteSanchez.Proformas
{
    public static class DatosClienteProforma
    {
        public class Datos
        {
            public string RazonSocial { get; set; }
            public string NombreComercial { get; set; }
            public string CUIT { get; set; }
            public string CondIVA { get; set; }
            public string Direccion { get; set; }
            public string Ciudad { get; set; }
            public string Provincia { get; set; }
            public string CP { get; set; }
            public string Telefono { get; set; }
            public string Email { get; set; }
        }

        private static string Ficha(string cliente)
        {
            return @"
SELECT c.Razon_Social AS RazonSocial, c.Nombre_Comercial AS NombreComercial, RTRIM(c.CUIT_Cliente) AS CUIT,
       CASE c.Cond_Fiscal WHEN 1 THEN N'Responsable inscripto' WHEN 2 THEN N'Monotributista' WHEN 3 THEN N'Exento' END AS CondIVA,
       LTRIM(RTRIM(CONCAT(c.Calle, ' ', c.AlturaCalle))) AS Direccion, l.Nombre_Localidad AS Ciudad,
       pr.Nombre_Provincia AS Provincia, c.CodigoPostal AS CP, RTRIM(c.Telefono) AS Telefono, c.Email
FROM dbo.CLIENTES c
LEFT JOIN dbo.LOCALIDADES l ON l.Loc_ID = c.LocID
LEFT JOIN dbo.PROVINCIAS pr ON pr.Prov_ID = c.ProvID
WHERE c.Cliente_ID = " + cliente;
        }

        public static Datos Leer(DbContext db, int clienteId)
        {
            return db.Database.SqlQuery<Datos>(Ficha("@cliente"), new SqlParameter("@cliente", clienteId)).FirstOrDefault();
        }

        public static void ActualizarProforma(DbContext db, int proformaId)
        {
            db.Database.ExecuteSqlCommand(@"
UPDATE p SET Cli_RazonSocial = d.RazonSocial, Cli_NombreComercial = d.NombreComercial, Cli_CUIT = d.CUIT,
       Cli_CondIVA = d.CondIVA, Cli_Direccion = d.Direccion, Cli_Ciudad = d.Ciudad, Cli_Provincia = d.Provincia,
       Cli_CP = d.CP, Cli_Telefono = d.Telefono, Cli_Email = d.Email, Cli_Contacto = NULL
FROM dbo.PROFORMAS p
CROSS APPLY (" + Ficha("p.ClienteID") + @") d
WHERE p.Proforma_ID = @id AND p.Estado = 'Borrador'", new SqlParameter("@id", proformaId));
        }

        public static List<int> ActualizarBorradores(DbContext db, int clienteId)
        {
            var borradores = db.Database.SqlQuery<int>("SELECT Proforma_ID FROM dbo.PROFORMAS WHERE ClienteID = @cliente AND Estado = 'Borrador'",
                new SqlParameter("@cliente", clienteId)).ToList();
            borradores.ForEach(id => ActualizarProforma(db, id));
            return borradores;
        }
    }
}