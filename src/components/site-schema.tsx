import { brand, origin, pages, type PublicPath } from "@/lib/site-metadata";

export function JsonLd({ data }: { data: Record<string, unknown> }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{
    __html: JSON.stringify({ "@context": "https://schema.org", ...data }).replace(/</g, "\\u003c"),
  }} />;
}

export function SiteIdentity() {
  const organization = origin + "/#organization";
  return <JsonLd data={{ "@graph": [
    { "@type": "Organization", "@id": organization, name: brand, url: origin + "/",
      logo: origin + "/icons/app-v2-512.png" },
    { "@type": "WebSite", "@id": origin + "/#website", name: brand, url: origin + "/",
      description: pages["/"][1], inLanguage: "en", publisher: { "@id": organization } },
  ] }} />;
}

export function Breadcrumbs({ path, event }: {
  path: Exclude<PublicPath, "/">; event?: { title: string; slug: string };
}) {
  const items = [
    { name: "Home", item: origin + "/" },
    { name: path === "/tournaments" ? "Tournaments" : pages[path][0], item: origin + path },
  ];
  if (event) items.push({ name: event.title, item: origin + "/tournaments/" + event.slug });
  return <JsonLd data={{ "@type": "BreadcrumbList", itemListElement: items.map((item, i) => ({
    "@type": "ListItem", position: i + 1, ...item,
  })) }} />;
}
