import { YEAR } from "../data/load";

/** What an address asks for: /name, /name/2025 or /owner/repo. Null on the front page. */
export interface Ask { what: string; year: number }

export function readLink(at: Location): Ask | null {
  const [a, b] = at.pathname.split("/").filter(Boolean).map(decodeURIComponent), q = new URLSearchParams(at.search);
  if (!a) {
    // Links made before names moved into the path.
    const old = q.get("repo") || q.get("user");
    return old ? { what: old, year: Number(q.get("year")) || YEAR } : null;
  }
  const year = /^20\d\d$/.test(b ?? "") ? Number(b) : 0;
  return { what: b && !year ? `${a}/${b}` : a, year: year || YEAR };
}

export const pathTo = (what: string, year?: number) => `/${what}${year && year !== YEAR ? `/${year}` : ""}`;
