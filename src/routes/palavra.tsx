import { createFileRoute } from "@tanstack/react-router";
import { NewWordForm } from "@/components/NewWordForm";

export const Route = createFileRoute("/palavra")({
  /** `sessao`: a sessão de imersão de onde a palavra veio. */
  validateSearch: (search: Record<string, unknown>): { sessao?: string } =>
    typeof search["sessao"] === "string" ? { sessao: search["sessao"] } : {},
  head: () => ({
    meta: [
      { title: "Palavra nova — Hi" },
      { name: "description", content: "Salve nos flashcards a palavra que você aprendeu." },
      { property: "og:title", content: "Palavra nova — Hi" },
      { property: "og:description", content: "Salve nos flashcards a palavra que você aprendeu." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Palavra,
});

function Palavra() {
  const { sessao } = Route.useSearch();
  return <NewWordForm sessionId={sessao} />;
}
