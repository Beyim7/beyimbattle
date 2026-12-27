import { brand, origin, pages, type PublicPath } from "@/lib/site-metadata";

export const dynamic = "force-static";

// Only the editorial page registry. Never embed player records or live listings.
export function GET() {
  const links = (Object.keys(pages) as PublicPath[]).map(path => {
    const [label, description] = pages[path];
    return `- [${label}](${origin}${path}): ${path === "/" ? "Platform overview and getting started." : description}`;
  });
  return new Response([
    "# " + brand,
    "",
    "> " + pages["/"][1],
    "",
    "## Public pages",
    "",
    ...links,
    "",
    "## Reading tournament information",
    "",
    "Check each public tournament listing for current availability, registration deadlines, fees and entry conditions. Times are shown in the visitor’s device time zone.",
    "Player Hub is the signed-in area for managing teams, entries, notifications and wallet activity. The About page explains these features publicly.",
    ""
  ].join("\n"), { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
