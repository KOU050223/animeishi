import type { LandingFaqItem } from "./landingFaq";

export function FaqJsonLd({ items }: { items: LandingFaqItem[] }) {
  const json = JSON.stringify({
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map(({ question, answer }) => ({
      "@type": "Question",
      name: question,
      acceptedAnswer: { "@type": "Answer", text: answer },
    })),
    // JSON.stringify は "<" をエスケープしないため、"</script>" で
    // script 要素を抜けられないよう < に置き換える。
  }).replace(/</g, "\\u003c");
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: json }}
    />
  );
}
