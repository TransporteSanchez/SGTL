using System;
using System.Data;
using System.Data.SqlClient;
using System.Globalization;
using System.Threading;
using System.Threading.Tasks;
using System.Text.RegularExpressions;
using System.Collections.Generic;
using System.ComponentModel.DataAnnotations;
using System.Data.Entity;
using System.Data.Entity.Infrastructure;
using System.Data.Entity.Validation;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Web.Http;
using WebApi_TransporteSanchez.Security;
using WebApi_TransporteSanchez.Proformas;

namespace WebApi_TransporteSanchez.Controllers
{
    public class ClientesController : ApiController
    {
        public class Cliente
        {
            public int Cliente_ID { get; set; }
            public string Razon_Social { get; set; }
            public string CUIT_Cliente { get; set; }
            public int Cond_Fiscal { get; set; }
            public int ProvID { get; set; }
            public int LocID { get; set; }
            public string Calle { get; set; }
            public string AlturaCalle { get; set; }
            public string Telefono { get; set; }
            public string Email { get; set; }
            public System.DateTime Fecha_Alta { get; set; }
            public string Usu_Alta { get; set; }
            public System.DateTime Fecha_Modi { get; set; }
            public string Usu_Modi { get; set; }

        }

        public sealed class ClienteFormulario : Cliente
        {
            public string Tipo_Cliente { get; set; }
            public string CodigoPostal { get; set; }
            public bool EstadoCliente { get; set; }
        }

        public const string TipoConPlataforma = "Con_plataforma";

        private const string SqlClientes = @"
         SELECT Cliente_ID, Razon_Social, CUIT_Cliente, Cond_Fiscal, ProvID, LocID, Calle, AlturaCalle, Telefono, Email, Fecha_Alta, Usu_Alta, Fecha_Modi, Usu_Modi,
         COALESCE(Tipo_Cliente, N'Directo') AS Tipo_Cliente, CodigoPostal, EstadoCliente
         FROM dbo.CLIENTES";

        private static string ValidarCamposFormulario(string tipoCliente, string codigoPostal)
        {
            if (tipoCliente != null && tipoCliente != "Directo" && tipoCliente != "Con_plataforma")
                return "Seleccioná un tipo de cliente válido.";

            if (codigoPostal != null && codigoPostal.Length > 20)
                return "El código postal no puede superar los 20 caracteres.";

            return null;
        }

        private static void GuardarCamposFormulario(SGTLAuditContext db, int id,
            string tipoCliente, string codigoPostal)
        {
            if (tipoCliente == null && codigoPostal == null)
                return;

            const string sql = @"
         UPDATE dbo.CLIENTES
         SET Tipo_Cliente = COALESCE(@tipoCliente, Tipo_Cliente), CodigoPostal = CASE
         WHEN @codigoPostal IS NULL THEN CodigoPostal
         ELSE NULLIF(@codigoPostal, N'')
         END
         WHERE Cliente_ID = @id;";

            db.Database.ExecuteSqlCommand(sql,
                new SqlParameter("@id", SqlDbType.Int) { Value = id },
                new SqlParameter("@tipoCliente", SqlDbType.NVarChar, 20)
                {
                    Value = (object)tipoCliente ?? DBNull.Value
                },
                new SqlParameter("@codigoPostal", SqlDbType.NVarChar, 20)
                {
                    Value = (object)codigoPostal ?? DBNull.Value
                });
        }

        private static string ValidarTelefonoIngresado(string telefono, out string telefonoNormalizado)
        {
            telefonoNormalizado = (telefono ?? string.Empty).Trim();

            if (!Regex.IsMatch(telefonoNormalizado, @"\A[0-9]{10}\z"))
                return "Ingresá un teléfono de 10 dígitos, sin espacios ni guiones.";

            return null;
        }

        private static string NormalizarCUIT(string cuit)
        {
            if (string.IsNullOrWhiteSpace(cuit))
                return string.Empty;

            return new string(cuit.Where(char.IsDigit).ToArray());
        }

        private static string ValidarCUITIngresado(string cuit, out string cuitNormalizado)
        {
            var texto = (cuit ?? string.Empty).Trim();
            cuitNormalizado = string.Empty;

            if (!Regex.IsMatch(texto, @"\A(?:[0-9]{11}|[0-9]{2}-[0-9]{8}-[0-9])\z"))
                return "Ingresá un CUIT de 11 dígitos.";

            cuitNormalizado = NormalizarCUIT(texto);
            var pesos = new[] { 5, 4, 3, 2, 7, 6, 5, 4, 3, 2 };
            var suma = 0;

            for (var i = 0; i < pesos.Length; i++)
                suma += (cuitNormalizado[i] - '0') * pesos[i];

            var digitoEsperado = 11 - suma % 11;
            if (digitoEsperado == 11) digitoEsperado = 0;
            if (digitoEsperado == 10) digitoEsperado = 9;

            return cuitNormalizado[10] - '0' == digitoEsperado
                ? null
                : "El dígito verificador del CUIT es inválido.";
        }

        public sealed class ClienteBusquedaFila
        {
            public int? Cliente_ID { get; set; }
            public string RazonSocial { get; set; }
            public string CUIT_Cliente { get; set; }
            public DateTime? Fecha_Alta { get; set; }
            public bool EstadoCliente { get; set; }
            public int TotalRecords { get; set; }
        }

        public sealed class CambioEstadoCliente
        {
            public bool? EstadoCliente { get; set; }
        }

        [HttpGet]
        [Route("api/Clientes/Buscar")]
        public IHttpActionResult Buscar(string dni = null, string cuit = null,
        string razonSocial = null, string estadoCliente = null,
        DateTime? fechaDesde = null, DateTime? fechaHasta = null,
        int page = 1, int pageSize = 6)
        {
            if (page < 1 || pageSize < 0)
                return BadRequest("La página debe ser mayor que cero y el tamaño no puede ser negativo.");

            bool? activo;
            switch ((estadoCliente ?? "").Trim().ToLowerInvariant())
            {
                case "":
                case "todos":
                    activo = null;
                    break;
                case "activo":
                case "habilitado":
                    activo = true;
                    break;
                case "inactivo":
                case "deshabilitado":
                    activo = false;
                    break;
                default:
                    return BadRequest("El estado debe ser Activo o Inactivo.");
            }

            var cuitNormalizado = NormalizarCUIT(string.IsNullOrWhiteSpace(cuit) ? dni : cuit);
            var desdeFila = ((long)page - 1) * pageSize;
            DateTime? hastaExclusivo = fechaHasta.HasValue && fechaHasta.Value.Date < DateTime.MaxValue.Date
                ? fechaHasta.Value.Date.AddDays(1)
                : (DateTime?)null;

            const string sql = @"
            WITH Filtrados AS (SELECT Cliente_ID, Razon_Social AS RazonSocial, CUIT_Cliente, Fecha_Alta, ISNULL(EstadoCliente, CONVERT(bit, 0)) AS EstadoCliente
            FROM dbo.CLIENTES
            WHERE Eliminado = 0 AND (@cuit = '' OR CHARINDEX(@cuit, CUIT_Cliente) > 0)
            AND (@razon = '' OR CHARINDEX(@razon, Razon_Social) > 0)
            AND (@desde IS NULL OR Fecha_Alta >= @desde)
            AND (@hasta IS NULL OR Fecha_Alta < @hasta)
            AND (@activo IS NULL OR ISNULL(EstadoCliente, CONVERT(bit, 0)) = @activo)), Numerados AS (SELECT *, ROW_NUMBER() OVER (ORDER BY Cliente_ID DESC) AS Fila
            FROM Filtrados)
            SELECT p.Cliente_ID, p.RazonSocial, p.CUIT_Cliente, p.Fecha_Alta,
            ISNULL(p.EstadoCliente, CONVERT(bit, 0)) AS EstadoCliente, t.TotalRecords
            FROM (SELECT COUNT(*) AS TotalRecords FROM Filtrados) AS t
            LEFT JOIN Numerados AS p ON @tamano = 0 OR (p.Fila > @desdeFila AND p.Fila <= @desdeFila + @tamano)
            ORDER BY p.Fila;";

            try
            {
                using (var db = new SGTLAuditContext(ConnectionStringHelper.GetConnectionString("SGTLEntities")))
                {
                    var filas = db.Database.SqlQuery<ClienteBusquedaFila>(sql,
                        new SqlParameter("@cuit", SqlDbType.VarChar, -1) { Value = cuitNormalizado },
                        new SqlParameter("@razon", SqlDbType.NVarChar, -1) { Value = (razonSocial ?? "").Trim() },
                        new SqlParameter("@desde", SqlDbType.DateTime2) { Value = (object)fechaDesde ?? DBNull.Value },
                        new SqlParameter("@hasta", SqlDbType.DateTime2) { Value = (object)hastaExclusivo ?? DBNull.Value },
                        new SqlParameter("@activo", SqlDbType.Bit) { Value = (object)activo ?? DBNull.Value },
                        new SqlParameter("@desdeFila", SqlDbType.BigInt) { Value = desdeFila },
                        new SqlParameter("@tamano", SqlDbType.Int) { Value = pageSize }
                    ).ToList();

                    return Ok(new
                    {
                        TotalRecords = filas[0].TotalRecords,
                        Results = filas.Where(f => f.Cliente_ID.HasValue).Select(f => new
                        {
                            Cliente_ID = f.Cliente_ID.Value,
                            f.RazonSocial,
                            f.CUIT_Cliente,
                            f.Fecha_Alta,
                            f.EstadoCliente
                        }).ToList()
                    });
                }
            }
            catch (SqlException)
            {
                return InternalServerError(new Exception("No se pudieron consultar los clientes."));
            }
        }

        public IHttpActionResult Get()
        {
            try
            {
                var conexion = ConnectionStringHelper.GetConnectionString("SGTLEntities");

                using (var db = new SGTLAuditContext(conexion))
                {
                    var clientes = db.Database.SqlQuery<ClienteFormulario>(SqlClientes + " WHERE Eliminado = 0").ToList();

                    if (!clientes.Any())
                        return NotFound();

                    return Ok(clientes);
                }
            }
            catch (SqlException)
            {
                return InternalServerError(new Exception("No se pudieron cargar los clientes."));
            }
        }

        public IHttpActionResult Get(int id)
        {
            try
            {
                var conexion = ConnectionStringHelper.GetConnectionString("SGTLEntities");

                using (var db = new SGTLAuditContext(conexion))
                {
                    var cliente = db.Database.SqlQuery<ClienteFormulario>(SqlClientes + " WHERE Cliente_ID = @id;",
                        new SqlParameter("@id", SqlDbType.Int) { Value = id }).SingleOrDefault();

                    if (cliente == null)
                        return NotFound();

                    return Ok(cliente);
                }
            }
            catch (SqlException)
            {
                return InternalServerError(new Exception("No se pudieron cargar los datos del cliente."));
            }
        }

        public IHttpActionResult Post([FromBody] ClienteFormulario clienteDto)
        {
            if (!ModelState.IsValid)
            {
                return BadRequest(ModelState);
            }

            if (clienteDto == null)
                return BadRequest("Completá los datos del cliente.");
            string cuitNormalizado;
            var errorCUIT = ValidarCUITIngresado(clienteDto.CUIT_Cliente, out cuitNormalizado);
            if (errorCUIT != null)
                return BadRequest(errorCUIT);
            string telefonoNormalizado;
            var errorTelefono = ValidarTelefonoIngresado(clienteDto.Telefono, out telefonoNormalizado);
            if (errorTelefono != null)
                return BadRequest(errorTelefono);

            var tipoCliente = (clienteDto.Tipo_Cliente ?? "Directo").Trim();
            var codigoPostal = (clienteDto.CodigoPostal ?? string.Empty).Trim();
            var errorCampos = ValidarCamposFormulario(tipoCliente, codigoPostal);
            if (errorCampos != null)
                return BadRequest(errorCampos);

            string connectionString = ConnectionStringHelper.GetConnectionString("SGTLEntities");

            try
            {
                using (var db = new SGTLAuditContext(connectionString))
                using (var transaccion = db.Database.BeginTransaction(IsolationLevel.Serializable))
                {
                    if (CuitEnUso(db, cuitNormalizado))
                    {
                        return Content(HttpStatusCode.BadRequest, new
                        {
                            code = "cliente_duplicado",
                            message = "Ya existe un cliente registrado con este CUIT."
                        });
                    }

                    var ahora = HoraArgentina.Ahora();
                    var usuario = SesionSegura.NombreUsuario(Request);
                    var cliente = new CLIENTES
                    {
                        Cliente_ID = clienteDto.Cliente_ID,
                        CUIT_Cliente = cuitNormalizado,
                        Razon_Social = clienteDto.Razon_Social,
                        Cond_Fiscal = clienteDto.Cond_Fiscal,
                        ProvID = clienteDto.ProvID,
                        LocID = clienteDto.LocID,
                        Calle = clienteDto.Calle,
                        AlturaCalle = (clienteDto.AlturaCalle ?? string.Empty).Trim(),
                        Telefono = telefonoNormalizado,
                        Email = clienteDto.Email,
                        Tipo_Cliente = tipoCliente,
                        CodigoPostal = string.IsNullOrEmpty(codigoPostal) ? null : codigoPostal,
                        Fecha_Alta = ahora,
                        Usu_Alta = usuario,
                        Fecha_Modi = ahora,
                        Usu_Modi = usuario
                    };

                    db.Set<CLIENTES>().Add(cliente);
                    db.SaveChanges();
                    transaccion.Commit();

                    return Ok();
                }
            }
            catch (DbUpdateException ex)
            {
                return InternalServerError(new Exception("Error al acceder a la base de datos.", ex));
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
            catch (Exception ex)
            {
                return InternalServerError(ex);
            }
        }


        public IHttpActionResult Put(int id, [FromBody] ClienteFormulario value)


        {
            if (value == null || !ModelState.IsValid)
                return BadRequest("Completá los datos del cliente.");
            string cuitNormalizado;
            var errorCUIT = ValidarCUITIngresado(value.CUIT_Cliente, out cuitNormalizado);
            if (errorCUIT != null)
                return BadRequest(errorCUIT);
            string telefonoNormalizado;
            var errorTelefono = ValidarTelefonoIngresado(value.Telefono, out telefonoNormalizado);
            if (errorTelefono != null)
                return BadRequest(errorTelefono);
            var tipoCliente = value.Tipo_Cliente?.Trim();
            var codigoPostal = value.CodigoPostal?.Trim();
            var errorCampos = ValidarCamposFormulario(tipoCliente, codigoPostal);
            if (errorCampos != null)
                return BadRequest(errorCampos);

            string connectionString = ConnectionStringHelper.GetConnectionString("SGTLEntities");

            try
            {
                using (var db = new SGTLAuditContext(connectionString))
                using (var transaccion = db.Database.BeginTransaction(IsolationLevel.Serializable))
                {
                    CLIENTES oitem = db.Set<CLIENTES>().Find(id);

                    if (oitem == null || EstaEliminado(db, id))
                    {
                        return NotFound();
                    }

                    if (CuitEnUso(db, cuitNormalizado, id))
                        return BadRequest("El CUIT ya está registrado por otro cliente.");

                    oitem.Razon_Social = value.Razon_Social;
                    oitem.CUIT_Cliente = cuitNormalizado;
                    oitem.Cond_Fiscal = value.Cond_Fiscal;
                    oitem.ProvID = value.ProvID;
                    oitem.LocID = value.LocID;
                    oitem.Calle = value.Calle;
                    var altura = (value.AlturaCalle ?? string.Empty).Trim();
                                            
                    if (oitem.AlturaCalle?.Trim() != altura)
                        oitem.AlturaCalle = altura;
                    oitem.Telefono = telefonoNormalizado;
                    oitem.Email = value.Email;
                    oitem.Fecha_Modi = HoraArgentina.Ahora();
                    oitem.Usu_Modi = SesionSegura.NombreUsuario(Request);

                    if (tipoCliente != null)
                        oitem.Tipo_Cliente = tipoCliente;

                    if (codigoPostal != null)
                        oitem.CodigoPostal = codigoPostal.Length == 0 ? null : codigoPostal;

                    db.Entry(oitem).State = System.Data.Entity.EntityState.Modified;

                    try
                    {
                        db.SaveChanges();
                        var borradores = DatosClienteProforma.ActualizarBorradores(db, id);
                        transaccion.Commit();

                        return Ok(new { Borradores = borradores.Count, BorradorID = borradores.Count == 1 ? borradores[0] : (int?)null });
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
                        return InternalServerError(new Exception("Error al acceder a la base de datos.", ex));
                    }
                }
            }
            catch (DbUpdateException ex)
            {
                return InternalServerError(new Exception("Error al acceder a la base de datos.", ex));
            }
            catch (Exception ex)
            {
                return InternalServerError(ex);
            }
        }

        [HttpPut]
        [Route("api/Clientes/Estado/{id:int}")]
        public async Task<IHttpActionResult> PutEstadoCliente(int id,
        [FromBody] CambioEstadoCliente cambio, CancellationToken ct)
        {
            if (!ModelState.IsValid || cambio == null || !cambio.EstadoCliente.HasValue)
                return BadRequest("Enviá EstadoCliente como true o false.");

            try
            {
                var usuario = await new AccesoEmail().AutenticarAsync(Request.Headers.Authorization, ct);
                if (usuario == null)
                    return Unauthorized();

                var conexion = ConnectionStringHelper.GetConnectionString("SGTLEntities");
                var activo = cambio.EstadoCliente.Value;

                using (var db = new SGTLAuditContext(conexion))
                {
                    if (!usuario.EsAdministrador)
                    {
                        var menus = await (
                            from u in db.Set<USUARIOS>()
                            join gu in db.Set<GRUPOS_USUARIOS>() on u.Usuario_ID equals gu.UsuarioID
                            join gm in db.Set<GRUPOS_MENU>() on gu.GrupoID equals gm.GrupoID
                            join m in db.Set<MENU>() on gm.MenuID equals m.Menu_ID
                            where u.Nombre_Usuario == usuario.Nombre
                            select m.Menu_Nombre
                        ).Distinct().ToListAsync(ct);

                        var comparador = CultureInfo.GetCultureInfo("es-AR").CompareInfo;
                        var puedeGestionar = menus.Any(nombre => comparador.Compare(
                            (nombre ?? "").Trim(), "Gestión de clientes",
                            CompareOptions.IgnoreCase | CompareOptions.IgnoreNonSpace) == 0);
                        if (!puedeGestionar)
                            return Content(HttpStatusCode.Forbidden,
                                new { message = "No tenés permiso para gestionar clientes." });
                    }

                    if (!activo && await db.Database.SqlQuery<decimal>(
                        "SELECT ISNULL(SUM(CASE Impacto WHEN 'D' THEN Importe ELSE -Importe END), 0) FROM dbo.CUENTA_CORRIENTE_MOVIMIENTOS WHERE ClienteID = @id",
                        new SqlParameter("@id", SqlDbType.Int) { Value = id }).SingleAsync(ct) != 0)
                        return BadRequest("No se puede inactivar el cliente: tiene saldo en la cuenta corriente.");

                    const string sql = @"
                    UPDATE dbo.CLIENTES
                    SET EstadoCliente = @activo, Fecha_Modi = " + HoraArgentina.Sql + @", Usu_Modi = LEFT(@usuario, 20)
                    WHERE Cliente_ID = @id AND Eliminado = 0 AND (EstadoCliente IS NULL OR EstadoCliente <> @activo);
                    SET @filas = @@ROWCOUNT;";
                    var filas = new SqlParameter("@filas", SqlDbType.Int) { Direction = ParameterDirection.Output };
                    await db.Database.ExecuteSqlCommandAsync(sql, ct,
                        new SqlParameter("@activo", SqlDbType.Bit) { Value = activo },
                        new SqlParameter("@usuario", SqlDbType.VarChar, 50) { Value = usuario.Nombre },
                        new SqlParameter("@id", SqlDbType.Int) { Value = id },
                        filas);

                    if ((int)filas.Value == 0)
                    {
                        if (await db.Database.SqlQuery<int>("SELECT COUNT(*) FROM dbo.CLIENTES WHERE Cliente_ID = @id AND Eliminado = 0",
                            new SqlParameter("@id", SqlDbType.Int) { Value = id }).SingleAsync(ct) == 0)
                            return NotFound();
                    }
                    else
                    {
                        SGTLAuditContext.RegistrarEvento(conexion, usuario.Nombre, "UPDATE",
                            "CLIENTES", "Cliente_ID=" + id,
                            activo ? "Cliente activado." : "Cliente inactivado.");
                    }

                    return Ok(new { EstadoCliente = activo });
                }
            }
            catch (SqlException)
            {
                return InternalServerError(new Exception("No se pudo actualizar el estado del cliente."));
            }
        }

        public IHttpActionResult Delete(int id)
        {
            string connectionString = ConnectionStringHelper.GetConnectionString("SGTLEntities");

            try
            {
                using (var db = new SGTLAuditContext(connectionString))
                {
                    var estado = db.Database.SqlQuery<bool>(
                        "SELECT EstadoCliente FROM dbo.CLIENTES WHERE Cliente_ID = @id AND Eliminado = 0",
                        new SqlParameter("@id", SqlDbType.Int) { Value = id }).ToList();
                    if (estado.Count == 0)
                        return NotFound();
                    if (estado[0])
                        return BadRequest("Para eliminar el cliente, primero tenés que inactivarlo.");

                    var usuario = SesionSegura.NombreUsuario(Request);
                    db.Database.ExecuteSqlCommand(@"
                    UPDATE dbo.CLIENTES
                    SET Eliminado = 1, Fecha_Modi = " + HoraArgentina.Sql + @", Usu_Modi = LEFT(@usuario, 20)
                    WHERE Cliente_ID = @id AND EstadoCliente = 0 AND Eliminado = 0;",
                        new SqlParameter("@usuario", SqlDbType.VarChar, 50) { Value = usuario },
                        new SqlParameter("@id", SqlDbType.Int) { Value = id });
                    SGTLAuditContext.RegistrarEvento(connectionString, usuario, "DELETE",
                        "CLIENTES", "Cliente_ID=" + id, "Cliente eliminado.");

                    return Ok("Cliente eliminado con éxito.");
                }
            }
            catch (SqlException)
            {
                return InternalServerError(new Exception("No se pudo eliminar el cliente."));
            }
        }

        private static bool CuitEnUso(DbContext db, string cuit, int excepto = 0)
        {
            return db.Database.SqlQuery<int>(
                "SELECT COUNT(*) FROM dbo.CLIENTES WHERE CUIT_Cliente = @cuit AND Cliente_ID <> @id AND Eliminado = 0",
                new SqlParameter("@cuit", SqlDbType.VarChar, 11) { Value = cuit },
                new SqlParameter("@id", SqlDbType.Int) { Value = excepto }).Single() > 0;
        }

        private static bool EstaEliminado(DbContext db, int id)
        {
            return db.Database.SqlQuery<bool>("SELECT Eliminado FROM dbo.CLIENTES WHERE Cliente_ID = @id",
                new SqlParameter("@id", SqlDbType.Int) { Value = id }).FirstOrDefault();
        }

        [HttpGet]
        [Route("api/Clientes/ValidarCUIT/{cuit}")]
        public IHttpActionResult ValidarCUIT(string cuit)
        {
            string cuitNormalizado;
            var errorCUIT = ValidarCUITIngresado(cuit, out cuitNormalizado);
            if (errorCUIT != null)
            {
                return Content(HttpStatusCode.BadRequest, new
                {
                    codigo = "cuit_invalido",
                    mensaje = errorCUIT
                });
            }

            string connectionString = ConnectionStringHelper.GetConnectionString("SGTLEntities");
            using (var db = new SGTLAuditContext(connectionString))
            {
                if (CuitEnUso(db, cuitNormalizado))
                {
                    return Ok(new
                    {
                        codigo = "CUIT_registrado",
                        mensaje = "El CUIT ya está registrado."
                    });
                }
                return Ok(new
                {
                    codigo = "CUIT_no_registrado",
                    mensaje = "CUIT válido."
                });
            }
        }

        [HttpGet]
        [Route("api/Clientes/ValidarCUIT/{cuit}/{clienteId}")]
        public IHttpActionResult ValidarCUIT(string cuit, int clienteId)
        {
            string cuitNormalizado;
            var errorCUIT = ValidarCUITIngresado(cuit, out cuitNormalizado);
            if (errorCUIT != null)
            {
                return Content(HttpStatusCode.BadRequest, new
                {
                    codigo = "cuit_invalido",
                    mensaje = errorCUIT
                });
            }

            string connectionString = ConnectionStringHelper.GetConnectionString("SGTLEntities");
            using (var db = new SGTLAuditContext(connectionString))
            {
                if (CuitEnUso(db, cuitNormalizado, clienteId))
                {
                    return Ok(new
                    {
                        codigo = "CUIT_registrado",
                        mensaje = "El CUIT ya está registrado por otro cliente."
                    });
                }

                if (CuitEnUso(db, cuitNormalizado))
                {
                    return Ok(new
                    {
                        codigo = "CUIT_permitido",
                        mensaje = "CUIT válido."
                    });
                }

                return Ok(new
                {
                    codigo = "CUIT_no_registrado",
                    mensaje = "CUIT válido."
                });
            }
        }

    }

}