using System;

namespace WebApi_TransporteSanchez
{
    public static class HoraArgentina
    {
        public const string Sql = "CAST(SYSDATETIMEOFFSET() AT TIME ZONE 'Argentina Standard Time' AS datetime)";

        public static DateTime Ahora()
        {
            return TimeZoneInfo.ConvertTimeBySystemTimeZoneId(DateTime.UtcNow, "Argentina Standard Time");
        }
    }
}
