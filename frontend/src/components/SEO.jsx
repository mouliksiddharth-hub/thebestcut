import { Helmet } from "react-helmet-async";

/**
 * Per-route SEO component.
 *
 * Drop `<SEO ...{props} />` into any page; it overrides the defaults in
 * /public/index.html for `<title>`, meta description, canonical, Open Graph
 * and Twitter Card tags, plus an optional JSON-LD payload for structured
 * data (FAQ, BreadcrumbList, etc).
 *
 * Best practices applied:
 *   - Titles ≤ 60 chars, descriptions 140–160 chars
 *   - Canonical URL absolute (matters when SPA serves the same HTML for
 *     every path — Googlebot needs an explicit canonical to dedupe)
 *   - og:image absolute, 1200×630, with og:image:width/height/alt
 *   - twitter:card defaults to `summary_large_image`
 *   - Optional `noindex` for thin / utility pages
 */
const SITE = {
  name: "The Best Cut",
  url: "https://thebestcut.com",
  twitter: "@thebestcut",
  defaultImage: "https://thebestcut.com/og-image.png",
};

export default function SEO({
  title,
  description,
  path = "/",
  image,
  type = "website",
  noindex = false,
  jsonLd,
  children,
}) {
  const fullTitle = title
    ? `${title} | ${SITE.name}`
    : `${SITE.name} — AI-powered ad video generation`;
  const canonical = `${SITE.url}${path}`;
  const imageUrl = image
    ? (image.startsWith("http") ? image : `${SITE.url}${image}`)
    : SITE.defaultImage;

  return (
    <Helmet prioritizeSeoTags>
      <title>{fullTitle}</title>
      <meta name="description" content={description} />
      <link rel="canonical" href={canonical} />

      {noindex && <meta name="robots" content="noindex,nofollow" />}
      {!noindex && <meta name="robots" content="index,follow,max-snippet:-1,max-image-preview:large,max-video-preview:-1" />}

      {/* Open Graph */}
      <meta property="og:type" content={type} />
      <meta property="og:site_name" content={SITE.name} />
      <meta property="og:title" content={fullTitle} />
      <meta property="og:description" content={description} />
      <meta property="og:url" content={canonical} />
      <meta property="og:image" content={imageUrl} />
      <meta property="og:image:width" content="1200" />
      <meta property="og:image:height" content="630" />
      <meta property="og:image:alt" content={title || SITE.name} />
      <meta property="og:locale" content="en_US" />

      {/* Twitter */}
      <meta name="twitter:card" content="summary_large_image" />
      <meta name="twitter:site" content={SITE.twitter} />
      <meta name="twitter:creator" content={SITE.twitter} />
      <meta name="twitter:title" content={fullTitle} />
      <meta name="twitter:description" content={description} />
      <meta name="twitter:image" content={imageUrl} />

      {jsonLd && (
        <script type="application/ld+json">
          {JSON.stringify(jsonLd)}
        </script>
      )}

      {children}
    </Helmet>
  );
}
