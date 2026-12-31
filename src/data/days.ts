/**
 * GitHub's public contribution calendar: how much someone did each day, private work included if they
 * share it, but never what it was. Free of browser code, so scripts can share it.
 */
export interface Days {
  total: number;
  /** One number for each day from January 1. */
  each: number[];
}
export const daysPath = (login: string, year: number) => `${login}/contributions?from=${year}-01-01&to=${year}-12-31`;

const number = (s: string) => Number(s.replace(/,/g, ""));
/** Reads the calendar out of the page GitHub shows on a profile. Null if that is not what this is. */
export function readDays(html: string, year: number): Days | null {
  const head = /([\d,]+)\s+contributions?\s+in\s+\d{4}/.exec(html);
  if (!head) return null;
  const said = new Map([...html.matchAll(/<tool-tip[^>]*\bfor="([^"]+)"[^>]*>\s*([\d,]+)(\+?) contribution/g)].map((m) => [m[1], { n: number(m[2]), more: m[3] === "+" }]));
  const each: number[] = [], capped: number[] = [];
  for (const [cell] of html.matchAll(/<td[^>]*\bdata-date="[^>]*>/g)) {
    const date = /data-date="(\d{4})-(\d\d)-(\d\d)"/.exec(cell)!, id = /\bid="([^"]+)"/.exec(cell)?.[1] ?? "";
    if (Number(date[1]) !== year) continue;
    const day = Math.round((Date.UTC(year, Number(date[2]) - 1, Number(date[3])) - Date.UTC(year, 0, 1)) / 864e5), tip = said.get(id);
    each[day] = tip?.n ?? 0;
    if (tip?.more) capped.push(day);
  }
  if (!each.length) return null;
  for (let i = 0; i < each.length; i++) each[i] ??= 0;
  const total = number(head[1]);
  // The busiest days only say "100+". What the total has beyond that is shared between them.
  const over = total - each.reduce((a, b) => a + b, 0);
  capped.forEach((d, i) => (each[d] += Math.max(0, Math.floor((over + i) / capped.length))));
  return { total, each };
}
