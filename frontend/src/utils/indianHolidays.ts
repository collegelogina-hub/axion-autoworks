export interface FestivalHoliday {
  date: string; // YYYY-MM-DD
  name: string;
  category: "NATIONAL" | "FESTIVAL";
}

export const INDIAN_HOLIDAYS: FestivalHoliday[] = [
  // 2026
  { date: "2026-01-01", name: "New Year's Day", category: "FESTIVAL" },
  { date: "2026-01-14", name: "Makar Sankranti / Pongal", category: "FESTIVAL" },
  { date: "2026-01-26", name: "Republic Day", category: "NATIONAL" },
  { date: "2026-02-15", name: "Maha Shivratri", category: "FESTIVAL" },
  { date: "2026-03-04", name: "Holi", category: "FESTIVAL" },
  { date: "2026-03-20", name: "Eid-ul-Fitr", category: "FESTIVAL" },
  { date: "2026-03-27", name: "Ram Navami", category: "FESTIVAL" },
  { date: "2026-04-03", name: "Good Friday", category: "FESTIVAL" },
  { date: "2026-04-14", name: "Ambedkar Jayanti / Baisakhi", category: "NATIONAL" },
  { date: "2026-05-01", name: "Buddha Purnima / Labour Day", category: "FESTIVAL" },
  { date: "2026-05-27", name: "Eid-ul-Adha (Bakrid)", category: "FESTIVAL" },
  { date: "2026-08-15", name: "Independence Day", category: "NATIONAL" },
  { date: "2026-08-28", name: "Raksha Bandhan", category: "FESTIVAL" },
  { date: "2026-09-04", name: "Janmashtami", category: "FESTIVAL" },
  { date: "2026-09-14", name: "Ganesh Chaturthi", category: "FESTIVAL" },
  { date: "2026-10-02", name: "Gandhi Jayanti", category: "NATIONAL" },
  { date: "2026-10-20", name: "Dussehra (Vijayadashami)", category: "FESTIVAL" },
  { date: "2026-11-08", name: "Diwali (Deepavali)", category: "FESTIVAL" },
  { date: "2026-11-10", name: "Bhai Dooj", category: "FESTIVAL" },
  { date: "2026-11-24", name: "Guru Nanak Jayanti", category: "FESTIVAL" },
  { date: "2026-12-25", name: "Christmas Day", category: "FESTIVAL" },
  { date: "2026-12-31", name: "New Year's Eve", category: "FESTIVAL" },

  // 2027
  { date: "2027-01-01", name: "New Year's Day", category: "FESTIVAL" },
  { date: "2027-01-14", name: "Makar Sankranti / Pongal", category: "FESTIVAL" },
  { date: "2027-01-26", name: "Republic Day", category: "NATIONAL" },
  { date: "2027-03-06", name: "Maha Shivratri", category: "FESTIVAL" },
  { date: "2027-03-10", name: "Eid-ul-Fitr", category: "FESTIVAL" },
  { date: "2027-03-22", name: "Holi", category: "FESTIVAL" },
  { date: "2027-04-14", name: "Ambedkar Jayanti", category: "NATIONAL" },
  { date: "2027-08-15", name: "Independence Day", category: "NATIONAL" },
  { date: "2027-09-04", name: "Ganesh Chaturthi", category: "FESTIVAL" },
  { date: "2027-10-02", name: "Gandhi Jayanti", category: "NATIONAL" },
  { date: "2027-10-09", name: "Dussehra (Vijayadashami)", category: "FESTIVAL" },
  { date: "2027-10-29", name: "Diwali (Deepavali)", category: "FESTIVAL" },
  { date: "2027-12-25", name: "Christmas Day", category: "FESTIVAL" },
];

export function getHolidayForDate(isoDate: string): FestivalHoliday | undefined {
  return INDIAN_HOLIDAYS.find((h) => h.date === isoDate);
}

export function getUpcomingHolidays(fromIso: string, limit = 3): FestivalHoliday[] {
  return INDIAN_HOLIDAYS.filter((h) => h.date >= fromIso).slice(0, limit);
}
