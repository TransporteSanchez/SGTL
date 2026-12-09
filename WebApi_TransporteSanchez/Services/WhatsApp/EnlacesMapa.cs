using System.Collections.Generic;
using System.Data.Entity;
using System.Linq;
using System.Web;
using WebApi_TransporteSanchez.Controllers;
namespace WebApi_TransporteSanchez.Services.WhatsApp
{
    public static class EnlacesMapa
    {
        public static string Direccion(string calle, string altura, string localidad, string provincia)
        {
            var partes = new List<string>();
            var calleAltura = ((calle ?? "").Trim() + " " + (altura ?? "").Trim()).Trim();
            if (calleAltura.Length > 0) partes.Add(calleAltura);
            if (!string.IsNullOrWhiteSpace(localidad)) partes.Add(localidad.Trim());
            if (!string.IsNullOrWhiteSpace(provincia)) partes.Add(provincia.Trim());
            partes.Add("Argentina");
            return string.Join(", ", partes);
        }
        public static string DireccionGalpon(DbContext db)
        {
            var galpon = db.Database.SqlQuery<GalponDto>(EmpresaController.SqlGalpon).FirstOrDefault();
            return galpon == null ? "" : Direccion(galpon.Calle, galpon.AlturaCalle, galpon.NombreLocalidad, galpon.NombreProvincia);
        }
        public static string Recorrido(string origen, string destino, string galpon = null, string estado = null)
        {
            origen = (origen ?? "").Trim();
            destino = (destino ?? "").Trim();
            galpon = (galpon ?? "").Trim();
            if (origen.Length == 0 || destino.Length == 0) return "";
            if (galpon.Length == 0) return Enlace(origen, destino);
            if (estado == ViajesController.EstadoEnViaje) return Enlace(null, galpon, origen, destino);
            if (estado == ViajesController.EstadoSinCarga) return Enlace(galpon, galpon, origen);
            return Enlace(galpon, galpon, origen, destino);
        }
        private static string Enlace(string desde, string hasta, params string[] paradas)
        {
            return "https://www.google.com/maps/dir/?api=1"
                + (desde == null ? "" : "&origin=" + HttpUtility.UrlEncode(desde))
                + "&destination=" + HttpUtility.UrlEncode(hasta)
                + (paradas.Length == 0 ? "" : "&waypoints=" + HttpUtility.UrlEncode(string.Join("|", paradas)))
                + "&travelmode=driving";
        }
    }
}