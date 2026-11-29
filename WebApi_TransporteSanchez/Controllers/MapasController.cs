using System.Configuration;
using System.Web.Http;
using WebApi_TransporteSanchez.Security;

namespace WebApi_TransporteSanchez.Controllers
{
    public class MapasController : ApiController
    {
        [HttpGet]
        [Route("api/Mapas/Clave")]
        [FiltroSesionSegura]
        public IHttpActionResult Clave()
        {
            var clave = ConfigurationManager.AppSettings["GoogleMapsClave"];
            if (string.IsNullOrWhiteSpace(clave)) return NotFound();
            return Ok(new { Clave = clave });
        }
    }
}