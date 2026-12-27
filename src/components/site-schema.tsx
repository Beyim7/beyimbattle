import { brand, origin, pages, type PublicPath } from "@/lib/site-metadata";

export function JsonLd({ data }: { data: Record<string, unknown> }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{
    __html: JSON.stringify({ "@context": "https://schema.org", ...data }).replace(/</g, "\\u003c"),
  }} />;
}

const organization = origin + "/#organization";
const website = origin + "/#website";

function webPage(url: string, name: string, description?: string) {
  return {
    "@type": "WebPage", "@id": url + "#webpage", url, name, description,
    inLanguage: "en", isPartOf: { "@id": website }, publisher: { "@id": organization }
  };
}

export function SiteIdentity() {
  return <JsonLd data={{ "@graph": [
    { "@type": "Organization", "@id": organization, name: brand, url: origin + "/",
      description: pages["/"][1], areaServed: { "@type": "Country", name: "Pakistan" },
      logo: origin + "/icons/app-v2-512.png" },
    { "@type": "WebSite", "@id": website, name: brand, url: origin + "/",
      description: pages["/"][1], inLanguage: "en", publisher: { "@id": organization } },
    { ...webPage(origin + "/", pages["/"][0] + " | " + brand, pages["/"][1]), about: { "@id": organization } },
  ] }} />;
}

export function Breadcrumbs({ path, event, page = 1 }: {
  path: Exclude<PublicPath, "/">; event?: { title: string; slug: string }; page?: number;
}) {
  const items = [
    { name: "Home", item: origin + "/" },
    { name: path === "/tournaments" ? "Tournaments" : pages[path][0], item: origin + path },
  ];
  if (event) items.push({ name: event.title, item: origin + "/tournaments/" + event.slug });
  if (page > 1) items.push({ name: "Page " + page, item: origin + path + "?page=" + page });
  const url = items[items.length - 1].item;
  const name = event?.title ?? pages[path][0] + (page > 1 ? " – Page " + page : "");
  const trail = url + "#breadcrumbs";
  return <JsonLd data={{ "@graph": [
    { ...webPage(url, name, event ? undefined : pages[path][1]), breadcrumb: { "@id": trail } },
    { "@type": "BreadcrumbList", "@id": trail, itemListElement: items.map((item, i) => ({
      "@type": "ListItem", position: i + 1, ...item,
    })) },
  ] }} />;
}
