import LearnClient from "./LearnClient";

export function generateStaticParams() {
  return Array.from({ length: 250 }, (_, i) => ({ conceptId: String(i + 1) }));
}

export default function LearnConceptPage() {
  return <LearnClient />;
}
