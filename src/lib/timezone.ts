/** Organization timezone shared by calendar, operational dates and formatted timestamps. */
const configured = process.env.NEXT_PUBLIC_ATTENDANCE_TIMEZONE;
export const ATTENDANCE_TIMEZONE = (() => {
  if (!configured) return "Asia/Tehran";
  try { new Intl.DateTimeFormat("en-US", { timeZone: configured }); return configured; }
  catch { return "Asia/Tehran"; }
})();
