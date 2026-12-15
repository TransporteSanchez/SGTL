using System;
using System.Data;
using System.Data.SqlClient;
using System.Globalization;
using System.Linq;

namespace WebApi_TransporteSanchez.Controllers
{
    internal class ConfiguracionEmisionComprobante
    {
        public string Tipo { get; set; }
        public string Descripcion { get; set; }
        public string Impacto { get; set; }
        public string LetraPredeterminada { get; set; }
        public string SucursalPredeterminada { get; set; }
        public int NumeradorID { get; set; }
        public int UltimoNumero { get; set; }
        public bool EsManual { get; set; }
    }

    internal static class FacturacionComprobantesConfiguracion
    {
        public static string NormalizarLetra(string letra)
        {
            if (string.IsNullOrWhiteSpace(letra)) return null;
            letra = letra.Trim().ToUpperInvariant();
            if (letra != "A" && letra != "B" && letra != "X")
                throw new ArgumentException("La letra del comprobante tiene que ser A, B o X.");
            return letra;
        }

        public static string NormalizarSucursal(string sucursal)
        {
            if (string.IsNullOrWhiteSpace(sucursal)) return null;
            sucursal = sucursal.Trim();
            if (sucursal.Length > 4 || !sucursal.All(char.IsDigit))
                throw new ArgumentException("La sucursal tiene que tener entre uno y cuatro dígitos.");
            return sucursal;
        }

        public static ConfiguracionEmisionComprobante Obtener(SqlConnection conexion, SqlTransaction transaccion, string tipo, string letra = null)
        {
            const string sql = @"
            SELECT TOP (1) tc.Tipo, t.Descripcion, t.Impacto,
                   tc.LetraPredeterminada, s.Codigo AS SucursalPredeterminada,
                   tc.NumeradorID, n.UltimoNumero, n.EsManual
            FROM dbo.FACTURACION_TIPOS_COMPROBANTE tc WITH (UPDLOCK, HOLDLOCK)
            JOIN dbo.TIPOS_COMPROBANTE t ON t.Tipo = tc.Tipo
            JOIN dbo.FACTURACION_NUMERADORES n WITH (UPDLOCK, HOLDLOCK) ON n.Numerador_ID = tc.NumeradorID
            JOIN dbo.FACTURACION_SUCURSALES s ON s.Sucursal_ID = tc.SucursalID
            WHERE tc.Tipo = @tipo AND tc.Activo = 1 AND n.Activo = 1 AND s.Activa = 1
            AND (n.EsManual = 1 OR n.UltimoNumero < 99999999)
            AND (@letra IS NULL OR tc.LetraPredeterminada = @letra)
            ORDER BY tc.LetraPredeterminada;";

            using (var comando = new SqlCommand(sql, conexion, transaccion))
            {
                comando.Parameters.Add("@tipo", SqlDbType.VarChar).Value = (object)tipo ?? DBNull.Value;
                comando.Parameters.Add("@letra", SqlDbType.Char).Value = (object)NormalizarLetra(letra) ?? DBNull.Value;
                using (var lector = comando.ExecuteReader())
                {
                    if (!lector.Read())
                        throw new InvalidOperationException("El tipo de comprobante no tiene una configuración de facturación activa.");
                    return new ConfiguracionEmisionComprobante
                    {
                        Tipo = (string)lector["Tipo"],
                        Descripcion = (string)lector["Descripcion"],
                        Impacto = (string)lector["Impacto"],
                        LetraPredeterminada = (string)lector["LetraPredeterminada"],
                        SucursalPredeterminada = (string)lector["SucursalPredeterminada"],
                        NumeradorID = (int)lector["NumeradorID"],
                        UltimoNumero = (int)lector["UltimoNumero"],
                        EsManual = (bool)lector["EsManual"]
                    };
                }
            }
        }

        public static void ValidarDatos(SqlConnection conexion, SqlTransaction transaccion, ref string letra, ref string sucursal,
            ConfiguracionEmisionComprobante configuracion)
        {
            if (configuracion.Tipo == "REC")
                letra = "X";
            else
            {
                letra = NormalizarLetra(letra) ?? configuracion.LetraPredeterminada;
                if (letra == "X")
                    throw new ArgumentException("La letra del comprobante tiene que ser A o B.");
            }
            if (letra != configuracion.LetraPredeterminada)
                throw new InvalidOperationException("El tipo de comprobante no tiene una configuración de facturación activa para esa letra.");

            sucursal = NormalizarSucursal(sucursal) ?? configuracion.SucursalPredeterminada;
            if (sucursal != configuracion.SucursalPredeterminada)
                throw new InvalidOperationException("La sucursal seleccionada no corresponde al tipo de comprobante y a la letra.");

            using (var comando = new SqlCommand("SELECT COUNT(*) FROM dbo.FACTURACION_SUCURSALES WHERE Codigo = @codigo AND Activa = 1;", conexion, transaccion))
            {
                comando.Parameters.Add("@codigo", SqlDbType.VarChar).Value = sucursal;
                if ((int)comando.ExecuteScalar() != 1)
                    throw new InvalidOperationException("La sucursal seleccionada no está activa en Facturación > Gestionar tipos de comprobante.");
            }
        }

        public static int AsignarNumero(
            SqlConnection conexion,
            SqlTransaction transaccion,
            ConfiguracionEmisionComprobante configuracion,
            string letra,
            string sucursal,
            int? numeroManual)
        {
            if (configuracion.EsManual
                && (!numeroManual.HasValue
                    || numeroManual.Value < 1
                    || numeroManual.Value > 99999999))
            {
                throw new InvalidOperationException(
                    "Ingresá un número de comprobante entre 1 y 99999999.");
            }

            if (!configuracion.EsManual && numeroManual.HasValue)
            {
                throw new InvalidOperationException(
                    "El numerador es automático. Volvé a seleccionar el tipo de comprobante.");
            }

            int correlativo;

            if (configuracion.EsManual)
            {
                correlativo = numeroManual.Value;

                using (var comando = new SqlCommand(@"
                      UPDATE dbo.FACTURACION_NUMERADORES WITH (UPDLOCK, HOLDLOCK)
                      SET UltimoNumero = CASE
                      WHEN UltimoNumero < @numero THEN @numero
                      ELSE UltimoNumero
                      END
                      OUTPUT INSERTED.UltimoNumero
                      WHERE Numerador_ID = @id AND Activo = 1 AND EsManual = 1;",
                    conexion, transaccion))
                {
                    comando.Parameters.Add("@id", SqlDbType.Int).Value =
                        configuracion.NumeradorID;

                    comando.Parameters.Add("@numero", SqlDbType.Int).Value =
                        correlativo;

                    if (comando.ExecuteScalar() == null)
                    {
                        throw new InvalidOperationException(
                            "La configuración del numerador cambió. Volvé a seleccionar el tipo de comprobante.");
                    }
                }
            }
            else
            {
                using (var comando = new SqlCommand(@"
                      UPDATE dbo.FACTURACION_NUMERADORES WITH (UPDLOCK, HOLDLOCK)
                      SET UltimoNumero = UltimoNumero + 1
                      OUTPUT INSERTED.UltimoNumero
                      WHERE Numerador_ID = @id
                      AND Activo = 1
                      AND EsManual = 0
                      AND UltimoNumero < 99999999;",
                    conexion, transaccion))
                {
                    comando.Parameters.Add("@id", SqlDbType.Int).Value =
                        configuracion.NumeradorID;

                    var valor = comando.ExecuteScalar();

                    if (valor == null)
                    {
                        throw new InvalidOperationException(
                            "El numerador no está disponible o está agotado. Revisá la configuración de facturación.");
                    }

                    correlativo = Convert.ToInt32(
                        valor, CultureInfo.InvariantCulture);
                }
            }

            using (var comando = new SqlCommand(@"
                  SELECT TOP (1) 1
                  FROM dbo.COMPROBANTES WITH (UPDLOCK, HOLDLOCK)
                  WHERE Tipo = @tipo
                  AND Letra = @letra
                  AND Sucursal = @sucursal
                  AND NumeroCorrelativo = @numero;",
                conexion, transaccion))
            {
                comando.Parameters.Add("@tipo", SqlDbType.VarChar).Value =
                    configuracion.Tipo;

                comando.Parameters.Add("@letra", SqlDbType.Char).Value =
                    letra;

                comando.Parameters.Add("@sucursal", SqlDbType.VarChar).Value =
                    sucursal;

                comando.Parameters.Add("@numero", SqlDbType.Int).Value =
                    correlativo;

                if (comando.ExecuteScalar() != null)
                {
                    throw new InvalidOperationException(
                        "Ya existe un comprobante con ese tipo, letra, sucursal y número. Revisá el número o la configuración del numerador.");
                }
            }

            return correlativo;
        }

        public static string NumeroVisible(int numero)
        {
            return numero.ToString("D8", CultureInfo.InvariantCulture);
        }
    }
}