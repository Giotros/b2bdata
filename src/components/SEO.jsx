import React from 'react';
import { Helmet } from 'react-helmet-async';

export default function SEO({
  title = 'b2bdata: demand, read from stock',
  description = 'Snapshot diffing for supplier feeds. Compare two XML, JSON or CSV snapshots to read stock velocity, hot sellers, price moves and days of cover, right in your browser.',
  canonicalPath = '/',
}) {
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const url = `${origin}${canonicalPath}`;
  return (
    <Helmet>
      <title>{title}</title>
      <meta name="description" content={description} />
      <link rel="canonical" href={url} />
      <meta property="og:type" content="website" />
      <meta property="og:url" content={url} />
      <meta property="og:title" content={title} />
      <meta property="og:description" content={description} />
      <meta property="og:image" content="/favicon.svg" />
      <meta name="twitter:card" content="summary" />
      <meta name="twitter:title" content={title} />
      <meta name="twitter:description" content={description} />
    </Helmet>
  );
}
