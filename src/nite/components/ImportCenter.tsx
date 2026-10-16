import { useEffect, useState } from "react";
import * as F from "@fluentui/react-icons";
import { toast } from "sonner";
import { useEditor } from "../store/editorStore";
import {
  importAsDocument,
  kindOf,
  needsPdfModeChoice,
  type ImportProgress,
  type ImportReport,
} from "../io/importManager";
import type { PdfImportMode } from "../io/convert/pdf";

/**
 * Import Center — progress, PDF mode choice and a conversion report.
 * Any part of the app can start an import with `requestImport(file)`.
 */

type Handler = (file: File) => void;
let handler: Handler | null = null;

export const requestImport = (file: File) => handler?.(file);

const KIND_LABEL: Record<string, string> = {
  word: "Word document",
  pdf: "PDF document",
  odt: "OpenDocument text",
  sheet: "Spreadsheet",
  slides: "Presentation",
  html: "HTML document",
  markdown: "Markdown",
  rtf: "Rich text",
  text: "Plain text",
  image: "Image",
  vector: "Vector artwork",
};

export function ImportCenter() {
  const [file, setFile] = useState<File | null>(null);
  const [mode, setMode] = useState<PdfImportMode>("editable");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<ImportProgress>({ fraction: 0, note: "" });
  const [report, setReport] = useState<ImportReport | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    handler = (f) => {
      setFile(f);
      setReport(null);
      setError(null);
      setBusy(false);
      setProgress({ fraction: 0, note: "" });
      setMode("editable");
      if (!needsPdfModeChoice(f.name)) void run(f, "editable");
    };
    return () => {
      handler = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const run = async (f: File, pdfMode: PdfImportMode) => {
    setBusy(true);
    setError(null);
    try {
      const base = useEditor.getState().doc;
      const result = await importAsDocument(f, base, {
        pdfMode,
        onProgress: (p) => setProgress(p),
      });
      await useEditor.getState().openDocumentData(result.document);
      useEditor.setState({ dirty: true });
      setReport(result);
      toast.success(`Imported ${f.name} — ${result.pages} page${result.pages === 1 ? "" : "s"}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : `Could not import ${f.name}`);
    } finally {
      setBusy(false);
    }
  };

  if (!file) return null;
  const kind = kindOf(file.name);
  const close = () => setFile(null);
  const chooseMode = needsPdfModeChoice(file.name) && !busy && !report && !error;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/35">
      <div className="w-[440px] rounded-md border border-chrome-border bg-panel shadow-xl">
        <div className="flex items-center gap-2 border-b border-chrome-border px-3 py-2 text-[12px] font-semibold">
          <F.ArrowImport20Regular className="text-brand" />
          Import — {KIND_LABEL[kind] ?? "Document"}
        </div>

        <div className="space-y-3 p-3 text-[11px]">
          <div className="truncate text-muted-foreground">{file.name}</div>

          {chooseMode && (
            <div className="space-y-2">
              <div className="font-semibold text-foreground">How should this PDF be imported?</div>
              {(
                [
                  ["editable", "Editable import", "Extract text, paragraphs and images as editable NITE objects."],
                  ["visual", "Visual import", "Place every page as high-resolution artwork for exact fidelity."],
                ] as const
              ).map(([value, label, hint]) => (
                <label
                  key={value}
                  className="flex cursor-pointer gap-2 rounded border border-chrome-border p-2 hover:bg-workspace"
                >
                  <input
                    type="radio"
                    className="mt-[2px]"
                    checked={mode === value}
                    onChange={() => setMode(value)}
                  />
                  <span>
                    <span className="block font-semibold text-foreground">{label}</span>
                    <span className="text-muted-foreground">{hint}</span>
                  </span>
                </label>
              ))}
            </div>
          )}

          {busy && (
            <div className="space-y-1">
              <div className="h-[6px] w-full overflow-hidden rounded bg-workspace">
                <div
                  className="h-full bg-brand transition-all"
                  style={{ width: `${Math.round(progress.fraction * 100)}%` }}
                />
              </div>
              <div className="text-muted-foreground">{progress.note || "Working…"}</div>
            </div>
          )}

          {error && (
            <div className="rounded border border-destructive/40 bg-destructive/10 p-2 text-destructive">{error}</div>
          )}

          {report && (
            <div className="space-y-2">
              <div className="rounded border border-chrome-border bg-workspace p-2">
                <div className="font-semibold text-foreground">Conversion report</div>
                <div className="text-muted-foreground">
                  {report.pages} page{report.pages === 1 ? "" : "s"} · {report.objects} editable object
                  {report.objects === 1 ? "" : "s"} · estimated fidelity {report.accuracy}%
                </div>
              </div>
              {report.warnings.length > 0 && (
                <ul className="max-h-[140px] space-y-1 overflow-auto rounded border border-chrome-border p-2 text-muted-foreground">
                  {report.warnings.map((w, i) => (
                    <li key={i}>• {w}</li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2 border-t border-chrome-border px-3 py-2">
          {chooseMode ? (
            <>
              <button className="nite-btn" onClick={close}>
                Cancel
              </button>
              <button className="nite-btn nite-btn-primary" onClick={() => void run(file, mode)}>
                Import
              </button>
            </>
          ) : (
            <button className="nite-btn nite-btn-primary" disabled={busy} onClick={close}>
              {busy ? "Importing…" : "Close"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
