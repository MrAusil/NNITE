import { useEffect, useMemo, useState } from "react";
import * as F from "@fluentui/react-icons";
import { toast } from "sonner";
import * as C from "../canvas/controller";
import * as B from "../engine/bridge";
import * as P from "../export/pro";
import {
  runPreflight,
  summarise,
  DEFAULT_PREFLIGHT,
  type PreflightIssue,
} from "../engine/preflight";
import { useEditor } from "../store/editorStore";
import { Field, Select, TextInput } from "./ui-bits";

/* ------------------------------------------------------------------ */

function Modal({
  title,
  onClose,
  children,
  footer,
  width = 520,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  width?: number;
}) {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/35"
      onMouseDown={onClose}
    >
      <div
        onMouseDown={(e) => e.stopPropagation()}
        style={{ width }}
        className="flex max-h-[86vh] flex-col rounded-[6px] border border-chrome-border bg-panel text-panel-foreground shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-chrome-border px-3 py-2 text-[12px] font-semibold">
          {title}
          <button onClick={onClose} className="rounded-[3px] p-1 hover:bg-chrome-hover">
            <F.Dismiss12Regular />
          </button>
        </div>
        <div className="nite-scroll flex-1 overflow-auto p-3 text-[11px]">{children}</div>
        {footer && (
          <div className="flex justify-end gap-2 border-t border-chrome-border px-3 py-2">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

const Btn = ({
  children,
  onClick,
  primary,
  disabled,
}: {
  children: React.ReactNode;
  onClick: () => void;
  primary?: boolean;
  disabled?: boolean;
}) => (
  <button
    disabled={disabled}
    onClick={onClick}
    className={`rounded-[3px] px-3 py-[6px] text-[11px] disabled:opacity-50 ${
      primary
        ? "bg-brand text-brand-foreground hover:bg-brand-hover"
        : "border border-chrome-border hover:bg-chrome-hover"
    }`}
  >
    {children}
  </button>
);

const Check = ({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) => (
  <label className="flex items-center gap-1.5 py-[3px] text-[11px]">
    <input
      type="checkbox"
      checked={checked}
      onChange={(e) => onChange(e.target.checked)}
      className="accent-[var(--brand)]"
    />
    {label}
  </label>
);

/* ------------------------------------------------------------------ */
/* Export                                                              */
/* ------------------------------------------------------------------ */

export function ExportDialog() {
  const s = useEditor();
  const [settings, setSettings] = useState<P.ExportSettings>(P.DEFAULT_EXPORT);
  const [busy, setBusy] = useState(false);
  const presets = useMemo(() => P.readPresets(), [s.exportOpen]);
  if (!s.exportOpen) return null;

  const patch = (p: Partial<P.ExportSettings>) => setSettings((v) => ({ ...v, ...p }));
  const close = () => s.setUI({ exportOpen: false });
  const pageCount = P.resolvePages(s.doc, settings).length;

  const run = async () => {
    setBusy(true);
    try {
      const doc = s.syncActivePage();
      const count =
        settings.rangeMode === "selection"
          ? await P.exportSelection(doc, settings, C.getCanvas())
          : await P.runExport(doc, settings);
      toast.success(`Exported ${count || pageCount} item(s) as ${settings.format.toUpperCase()}`);
      close();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Export failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title="Export"
      onClose={close}
      width={560}
      footer={
        <>
          <Btn
            onClick={() => {
              const name = window.prompt(
                "Preset name",
                `${settings.format.toUpperCase()} ${settings.dpi} DPI`,
              );
              if (!name) return;
              P.savePreset({ id: `custom_${Date.now().toString(36)}`, name, settings });
              toast.success("Preset saved");
            }}
          >
            Save preset
          </Btn>
          <Btn onClick={close}>Cancel</Btn>
          <Btn primary disabled={busy} onClick={() => void run()}>
            {busy ? "Exporting…" : "Export"}
          </Btn>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-x-4">
        <div>
          <Field label="Preset">
            <Select
              value=""
              onChange={(id) => {
                const preset = presets.find((p) => p.id === id);
                if (preset) setSettings({ ...preset.settings });
              }}
              options={[
                { value: "", label: "Custom…" },
                ...presets.map((p) => ({ value: p.id, label: p.name })),
              ]}
            />
          </Field>
          <Field label="Format">
            <Select
              value={settings.format}
              onChange={(v) => patch({ format: v as P.ExportSettings["format"] })}
              options={[
                { value: "pdf", label: "PDF" },
                { value: "png", label: "PNG" },
                { value: "jpeg", label: "JPEG" },
                { value: "webp", label: "WebP" },
                { value: "svg", label: "SVG" },
              ]}
            />
          </Field>
          <Field label="Resolution">
            <Select
              value={String(settings.dpi)}
              onChange={(v) => patch({ dpi: Number(v) })}
              options={[72, 96, 150, 200, 300, 400, 600].map((d) => ({
                value: String(d),
                label: `${d} DPI`,
              }))}
            />
          </Field>
          <Field label="Quality">
            <TextInput
              type="number"
              step={0.05}
              min={0.1}
              max={1}
              value={settings.quality}
              onChange={(v) => patch({ quality: Number(v) })}
            />
          </Field>
          <Field label="Colour">
            <Select
              value={settings.colorMode}
              onChange={(v) => patch({ colorMode: v as "rgb" | "grayscale" })}
              options={[
                { value: "rgb", label: "RGB" },
                { value: "grayscale", label: "Grayscale" },
              ]}
            />
          </Field>
          <Check
            label="Transparent background (PNG/WebP)"
            checked={settings.transparent}
            onChange={(v) => patch({ transparent: v })}
          />
        </div>
        <div>
          <Field label="Pages">
            <Select
              value={settings.rangeMode}
              onChange={(v) => patch({ rangeMode: v as P.PageRangeMode })}
              options={[
                { value: "all", label: "All pages" },
                { value: "current", label: "Current page" },
                { value: "range", label: "Page range…" },
                { value: "selection", label: "Selected objects" },
              ]}
            />
          </Field>
          {settings.rangeMode === "range" && (
            <Field label="Range">
              <TextInput value={settings.pages} onChange={(v) => patch({ pages: String(v) })} />
            </Field>
          )}
          <Field label="Bleed (pt)">
            <TextInput
              type="number"
              min={0}
              value={settings.bleed}
              onChange={(v) => patch({ bleed: Number(v) })}
            />
          </Field>
          <Check
            label="Crop marks"
            checked={settings.cropMarks}
            onChange={(v) => patch({ cropMarks: v })}
          />
          <Check
            label="Bleed marks"
            checked={settings.bleedMarks}
            onChange={(v) => patch({ bleedMarks: v })}
          />
          <Check
            label="Registration marks"
            checked={settings.registrationMarks}
            onChange={(v) => patch({ registrationMarks: v })}
          />
          <Field label="Mark length">
            <TextInput
              type="number"
              value={settings.markLength}
              onChange={(v) => patch({ markLength: Number(v) })}
            />
          </Field>
        </div>
      </div>
      <p className="mt-2 border-t border-chrome-border pt-2 text-muted-foreground">
        {settings.rangeMode === "selection"
          ? "Exports the current selection only."
          : `${pageCount} page(s) will be exported at ${settings.dpi} DPI.`}
      </p>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* Print                                                               */
/* ------------------------------------------------------------------ */

export function PrintDialog() {
  const s = useEditor();
  const [settings, setSettings] = useState<P.PrintSettings>(P.DEFAULT_PRINT);
  const [sheets, setSheets] = useState<string[]>([]);
  const [index, setIndex] = useState(0);
  const [preview, setPreview] = useState(1);
  const [busy, setBusy] = useState(false);

  const open = s.printOpen;
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setBusy(true);
    void P.printSheets(useEditor.getState().syncActivePage(), settings)
      .then((out) => {
        if (cancelled) return;
        setSheets(out);
        setIndex((i) => Math.min(i, Math.max(0, out.length - 1)));
      })
      .catch(() => toast.error("Could not build the print preview"))
      .finally(() => !cancelled && setBusy(false));
    return () => {
      cancelled = true;
    };
  }, [open, settings]);

  if (!open) return null;
  const patch = (p: Partial<P.PrintSettings>) => setSettings((v) => ({ ...v, ...p }));
  const close = () => s.setUI({ printOpen: false });

  return (
    <Modal
      title="Print"
      onClose={close}
      width={860}
      footer={
        <>
          <Btn onClick={close}>Cancel</Btn>
          <Btn
            primary
            disabled={busy || !sheets.length}
            onClick={() => {
              void P.printPro(useEditor.getState().syncActivePage(), settings).then((n) =>
                n
                  ? toast.success(`Sent ${n} sheet(s) to the printer`)
                  : toast.error("The print window was blocked"),
              );
            }}
          >
            Print
          </Btn>
        </>
      }
    >
      <div className="flex gap-3">
        <div className="w-[240px] shrink-0">
          <Field label="Paper">
            <Select
              value={settings.paper.name}
              onChange={(v) => patch({ paper: P.PAPER_PRESETS.find((p) => p.name === v)! })}
              options={P.PAPER_PRESETS.map((p) => ({ value: p.name, label: p.name }))}
            />
          </Field>
          <Field label="Pages">
            <Select
              value={settings.rangeMode}
              onChange={(v) => patch({ rangeMode: v as P.PageRangeMode })}
              options={[
                { value: "all", label: "All pages" },
                { value: "current", label: "Current page" },
                { value: "range", label: "Page range…" },
              ]}
            />
          </Field>
          {settings.rangeMode === "range" && (
            <Field label="Range">
              <TextInput value={settings.pages} onChange={(v) => patch({ pages: String(v) })} />
            </Field>
          )}
          <Field label="Copies">
            <TextInput
              type="number"
              min={1}
              max={99}
              value={settings.copies}
              onChange={(v) => patch({ copies: Math.max(1, Number(v)) })}
            />
          </Field>
          <Field label="Scale">
            <TextInput
              type="number"
              step={0.05}
              min={0.1}
              max={2}
              value={settings.scale}
              onChange={(v) => patch({ scale: Number(v) })}
            />
          </Field>
          <Field label="Bleed (pt)">
            <TextInput
              type="number"
              min={0}
              value={settings.bleed}
              onChange={(v) => patch({ bleed: Number(v) })}
            />
          </Field>
          <Field label="Quality">
            <Select
              value={String(settings.dpi)}
              onChange={(v) => patch({ dpi: Number(v) })}
              options={[150, 200, 300, 600].map((d) => ({ value: String(d), label: `${d} DPI` }))}
            />
          </Field>
          <Check
            label="Collate copies"
            checked={settings.collate}
            onChange={(v) => patch({ collate: v })}
          />
          <Check
            label="Crop marks"
            checked={settings.cropMarks}
            onChange={(v) => patch({ cropMarks: v })}
          />
          <Check
            label="Registration marks"
            checked={settings.registrationMarks}
            onChange={(v) => patch({ registrationMarks: v })}
          />
          <Check
            label="Grayscale"
            checked={settings.colorMode === "grayscale"}
            onChange={(v) => patch({ colorMode: v ? "grayscale" : "rgb" })}
          />
        </div>
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="mb-2 flex items-center gap-2">
            <button
              className="rounded-[3px] border border-chrome-border px-2 py-1 hover:bg-chrome-hover"
              disabled={index === 0}
              onClick={() => setIndex((i) => i - 1)}
            >
              <F.ChevronLeft16Regular />
            </button>
            <span>
              Sheet {sheets.length ? index + 1 : 0} of {sheets.length}
            </span>
            <button
              className="rounded-[3px] border border-chrome-border px-2 py-1 hover:bg-chrome-hover"
              disabled={index >= sheets.length - 1}
              onClick={() => setIndex((i) => i + 1)}
            >
              <F.ChevronRight16Regular />
            </button>
            <span className="flex-1" />
            <button
              className="rounded-[3px] border border-chrome-border px-2 py-1 hover:bg-chrome-hover"
              onClick={() => setPreview((z) => Math.max(0.25, z / 1.25))}
            >
              <F.ZoomOut20Regular className="h-4 w-4" />
            </button>
            <span className="w-[42px] text-right">{Math.round(preview * 100)}%</span>
            <button
              className="rounded-[3px] border border-chrome-border px-2 py-1 hover:bg-chrome-hover"
              onClick={() => setPreview((z) => Math.min(3, z * 1.25))}
            >
              <F.ZoomIn20Regular className="h-4 w-4" />
            </button>
          </div>
          <div className="nite-scroll flex h-[420px] items-start justify-center overflow-auto rounded-[3px] border border-chrome-border bg-workspace p-3">
            {busy && <span className="self-center text-muted-foreground">Rendering preview…</span>}
            {!busy && sheets[index] && (
              <img
                src={sheets[index]}
                alt={`Print sheet ${index + 1}`}
                style={{ width: `${preview * 100}%` }}
                className="bg-white shadow"
              />
            )}
            {!busy && !sheets.length && (
              <span className="self-center text-muted-foreground">Nothing to print.</span>
            )}
          </div>
        </div>
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* Pre-flight                                                          */
/* ------------------------------------------------------------------ */

export function PreflightDialog() {
  const s = useEditor();
  const [issues, setIssues] = useState<PreflightIssue[]>([]);
  const [dpi, setDpi] = useState(DEFAULT_PREFLIGHT.dpi);

  const open = s.preflightOpen;
  useEffect(() => {
    if (!open) return;
    setIssues(runPreflight(useEditor.getState().syncActivePage(), { dpi }));
  }, [open, dpi]);

  if (!open) return null;
  const totals = summarise(issues);
  const colour = (sev: PreflightIssue["severity"]) =>
    sev === "error"
      ? "text-destructive"
      : sev === "warning"
        ? "text-amber-600"
        : "text-muted-foreground";

  return (
    <Modal
      title="Pre-flight check"
      onClose={() => s.setUI({ preflightOpen: false })}
      width={620}
      footer={
        <Btn
          primary
          onClick={() => setIssues(runPreflight(useEditor.getState().syncActivePage(), { dpi }))}
        >
          Re-run
        </Btn>
      }
    >
      <div className="mb-2 flex items-center gap-3">
        <span className="text-destructive">{totals.errors} errors</span>
        <span className="text-amber-600">{totals.warnings} warnings</span>
        <span className="text-muted-foreground">{totals.infos} notes</span>
        <span className="flex-1" />
        <span className="w-[150px]">
          <Field label="Target DPI">
            <TextInput type="number" value={dpi} onChange={(v) => setDpi(Number(v))} />
          </Field>
        </span>
      </div>
      {!issues.length && (
        <p className="text-muted-foreground">No issues found — the document is ready to print.</p>
      )}
      {issues.map((i) => (
        <button
          key={i.id}
          onClick={() => void s.gotoPage(s.doc.pages[i.pageIndex]?.id ?? s.doc.activePageId)}
          className="flex w-full items-start gap-2 border-b border-chrome-border py-1.5 text-left hover:bg-chrome-hover"
        >
          <span className={`w-[62px] shrink-0 uppercase ${colour(i.severity)}`}>{i.severity}</span>
          <span className="w-[110px] shrink-0 text-muted-foreground">{i.category}</span>
          <span className="min-w-0 flex-1">{i.message}</span>
          <span className="shrink-0 text-muted-foreground">p{i.pageIndex + 1}</span>
        </button>
      ))}
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* Find                                                                */
/* ------------------------------------------------------------------ */

export function FindDialog() {
  const s = useEditor();
  const [q, setQ] = useState("");
  if (!s.findOpen) return null;

  const objectHits = B.searchObjects(q);
  const pages = q ? s.doc.pages.filter((p) => p.name.toLowerCase().includes(q.toLowerCase())) : [];
  const fonts = q ? B.documentFonts().filter((f) => f.toLowerCase().includes(q.toLowerCase())) : [];
  const assets = q ? s.assets.filter((a) => a.name.toLowerCase().includes(q.toLowerCase())) : [];

  return (
    <Modal title="Find in document" onClose={() => s.setUI({ findOpen: false })} width={520}>
      <input
        autoFocus
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search objects, text, pages, fonts, assets…"
        className="mb-2 w-full rounded-[3px] border border-chrome-border bg-transparent px-2 py-1.5 text-[12px] outline-none focus:border-brand"
      />
      {!!objectHits.length && <div className="mb-1 font-semibold">Objects on this page</div>}
      {objectHits.map((h) => (
        <button
          key={h.id}
          onClick={() => {
            B.selectById(h.id);
            s.refreshSelection();
          }}
          className="flex w-full justify-between border-b border-chrome-border py-1 text-left hover:bg-chrome-hover"
        >
          <span className="truncate">{h.name}</span>
          <span className="ml-2 shrink-0 text-muted-foreground">{h.detail}</span>
        </button>
      ))}
      {!!pages.length && <div className="mb-1 mt-2 font-semibold">Pages</div>}
      {pages.map((p) => (
        <button
          key={p.id}
          onClick={() => void s.gotoPage(p.id)}
          className="block w-full border-b border-chrome-border py-1 text-left hover:bg-chrome-hover"
        >
          {p.name}
        </button>
      ))}
      {!!fonts.length && <div className="mb-1 mt-2 font-semibold">Fonts</div>}
      {fonts.map((f) => (
        <div key={f} className="border-b border-chrome-border py-1">
          {f}
        </div>
      ))}
      {!!assets.length && <div className="mb-1 mt-2 font-semibold">Assets</div>}
      {assets.map((a) => (
        <button
          key={a.id}
          onClick={() => void C.addImageFromUrl(a.url)}
          className="block w-full border-b border-chrome-border py-1 text-left hover:bg-chrome-hover"
        >
          {a.name}
        </button>
      ))}
      {q && !objectHits.length && !pages.length && !fonts.length && !assets.length && (
        <p className="text-muted-foreground">No matches.</p>
      )}
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* Recovery                                                            */
/* ------------------------------------------------------------------ */

export function RecoveryDialog() {
  const s = useEditor();
  if (!s.recovery) return null;
  return (
    <Modal
      title="Document recovery"
      onClose={s.discardRecovery}
      width={440}
      footer={
        <>
          <Btn onClick={s.discardRecovery}>Discard</Btn>
          <Btn primary onClick={() => void s.restoreRecovery()}>
            Recover
          </Btn>
        </>
      }
    >
      <p>
        NITE closed unexpectedly while editing <b>{s.recovery.name}</b>. An autosaved version from{" "}
        {new Date(s.recovery.at).toLocaleString()} is available.
      </p>
    </Modal>
  );
}

export function Dialogs() {
  return (
    <>
      <ExportDialog />
      <PrintDialog />
      <PreflightDialog />
      <FindDialog />
      <RecoveryDialog />
    </>
  );
}
