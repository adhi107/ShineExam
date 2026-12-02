const timeOptions: Intl.DateTimeFormatOptions = {
  timeZone: "Asia/Kolkata",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
};

const indiaTime = new Intl.DateTimeFormat("en-IN", timeOptions);
const indiaDateTime = new Intl.DateTimeFormat("en-IN", {
  ...timeOptions,
  day: "2-digit",
  month: "short",
  year: "numeric",
});

export function formatIndiaTimestamp(value: string | undefined, includeDate = true): string {
  const timestamp = value?.trim().match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}:\d{2})(\.\d+)?(Z|[+-]\d{2}:?\d{2})?$/i);
  if (!timestamp) return "—";
  const [, day, time, fraction = "", offset = "Z"] = timestamp;
  const zone = offset.toUpperCase().replace(/^([+-]\d{2})(\d{2})$/, "$1:$2");
  const date = new Date(`${day}T${time}${fraction.slice(0, 4)}${zone}`);
  if (!Number.isFinite(date.getTime())) return "—";
  return (includeDate ? indiaDateTime : indiaTime).format(date);
}
