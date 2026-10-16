import { createFileRoute } from "@tanstack/react-router";
import { ClientOnly } from "@tanstack/react-router";
import { lazy, Suspense } from "react";
import { Toaster } from "@/components/ui/sonner";

const NiteApp = lazy(() =>
  import("@/nite/components/NiteApp").then((m) => ({ default: m.NiteApp })),
);

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "NITE — Desktop Publishing for Students & Schools" },
      {
        name: "description",
        content:
          "NITE is a professional desktop publishing editor: templates, rich text, shapes, tables, layers and print-ready PDF export.",
      },
      { property: "og:title", content: "NITE — Next Intelligent Text & Illustration Editor" },
      {
        property: "og:description",
        content:
          "Design resumes, assignments, reports, posters and certificates, then export print-ready PDF, PNG, JPEG or SVG.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

function Index() {
  return (
    <>
      <h1 className="sr-only">NITE — Next Intelligent Text &amp; Illustration Editor</h1>
      <ClientOnly fallback={<div className="flex h-screen items-center justify-center text-sm">Loading NITE…</div>}>
        <Suspense fallback={<div className="flex h-screen items-center justify-center text-sm">Loading NITE…</div>}>
          <NiteApp />
        </Suspense>
      </ClientOnly>
      <Toaster position="bottom-center" />
    </>
  );
}
