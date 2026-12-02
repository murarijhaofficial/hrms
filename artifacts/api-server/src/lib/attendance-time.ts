export function attendanceDate(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(now);
}

export function deskClosingTime(date: string): Date {
  return new Date(`${date}T18:30:00+05:30`);
}

export function effectiveCheckout(role: string, date: string, now: Date): Date {
  return role === "Desk Employee" && now > deskClosingTime(date)
    ? deskClosingTime(date) : now;
}
