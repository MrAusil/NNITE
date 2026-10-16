import { useEffect, useRef, useState, type ReactNode } from "react";
import * as F from "@fluentui/react-icons";
import * as C from "../canvas/controller";
import { pageDims, useEditor } from "../store/editorStore";
import { PAGE_SIZES, type NiteDocument, type RibbonTab } from "../types";
import { TEMPLATES } from "../templates/templates";
import * as X from "../export/exporters";
import { runAssistant } from "@/lib/assistant.functions";
import { CanvasStage } from "./CanvasStage";
import { Dialogs } from "./Dialogs";
import { ColorInput, Field, IconBtn, PanelSection, RBtn, RibbonGroup, Select, TextInput, keepFocusOnButtons } from "./ui-bits";
import { ImportCenter, requestImport } from "./ImportCenter";
import { OPEN_ACCEPT, kindOf } from "../io/importManager";
import * as DX from "../export/documentExports";
import { toast } from "sonner";

const TABS: RibbonTab[] = ["Home", "Insert", "Layout", "Design", "View", "Export", "Help"];
const FONTS = ["Segoe UI", "Calibri", "Times New Roman", "Georgia", "Arial", "Courier New", "Verdana", "Cambria"];

const TOOLS: [C.Tool, string, ReactNode][] = [
  ["select", "Select (V)", <F.Cursor20Regular key="t0" />],
  ["text", "Draw text frame (T)", <F.TextT20Regular key="t1" />],
  ["rect", "Rectangle (R)", <F.Square20Regular key="t2" />],
  ["roundRect", "Rounded rectangle", <F.RectangleLandscape20Regular key="t3" />],
  ["circle", "Ellipse (E)", <F.Circle20Regular key="t4" />],
  ["triangle", "Triangle", <F.Triangle20Regular key="t5" />],
  ["line", "Line (L)", <F.Line20Regular key="t6" />],
  ["arrow", "Arrow", <F.ArrowRight20Regular key="t7" />],
  ["star", "Star", <F.Star20Regular key="t8" />],
  ["polygon", "Hexagon", <F.Pentagon20Regular key="t9" />],
  ["pen", "Pen — click points, Enter to finish (P)", <F.Pen20Regular key="t10" />],
];


/* ------------------------------------------------------------------ */

function TitleBar() {
  const s = useEditor();
  return (
    <div className="flex h-[38px] shrink-0 items-center gap-1 border-b border-chrome-border bg-titlebar px-2 text-titlebar-foreground">
      <div className="mr-2 flex items-center gap-1.5 font-semibold tracking-tight">
        <span className="flex h-[18px] w-[18px] items-center justify-center rounded-[3px] bg-brand text-[10px] text-brand-foreground">
          N
        </span>
        NITE
      </div>
      <IconBtn title="New (Ctrl+N)" icon={<F.DocumentAdd20Regular />} onClick={() => void s.newDocument(PAGE_SIZES[0], "portrait")} />
      <IconBtn title="Open (Ctrl+O)" icon={<F.FolderOpen20Regular />} onClick={() => document.getElementById("nite-open")?.click()} />
      <IconBtn title="Save (Ctrl+S)" icon={<F.Save20Regular />} onClick={() => { s.saveDocument(); toast.success("Document saved"); }} />
      <IconBtn title="Undo (Ctrl+Z)" icon={<F.ArrowUndo20Regular />} disabled={!s.past.length} onClick={() => void s.undo()} />
      <IconBtn title="Redo (Ctrl+Y)" icon={<F.ArrowRedo20Regular />} disabled={!s.future.length} onClick={() => void s.redo()} />
      <IconBtn title="Export PDF" icon={<F.DocumentPdf20Regular />} onClick={() => void X.exportPDF(s.doc)} />
      <div className="flex flex-1 items-center justify-center text-[12px]">
        {s.doc.name}
        {s.dirty ? " •" : ""} — NITE
      </div>
      <IconBtn title="Assistant" active={s.assistantOpen} icon={<F.Sparkle20Regular />} onClick={() => s.setUI({ assistantOpen: !s.assistantOpen })} />
      <IconBtn title="Toggle theme" icon={s.theme === "dark" ? <F.WeatherSunny20Regular /> : <F.WeatherMoon20Regular />} onClick={s.toggleTheme} />
    </div>
  );
}

/* ------------------------------------------------------------------ */

function Ribbon() {
  const s = useEditor();
  const sel = C.activeObject() as any;
  useEditor((st) => st.selectionVersion);

  return (
    <div className="shrink-0 border-b border-chrome-border bg-ribbon text-ribbon-foreground" onMouseDown={keepFocusOnButtons}>
      <div className="flex h-[28px] items-end gap-0.5 px-2">
        <button
          onClick={() => s.setUI({ fileMenuOpen: true })}
          className="mb-0 h-[24px] rounded-t-[3px] bg-brand px-3 text-[11px] font-medium text-brand-foreground"
        >
          File
        </button>
        {TABS.map((t) => (
          <button
            key={t}
            onClick={() => s.setUI({ activeTab: t })}
            className={`h-[24px] rounded-t-[3px] px-3 text-[11px] ${
              s.activeTab === t ? "border-x border-t border-chrome-border bg-ribbon font-semibold text-brand" : "hover:bg-chrome-hover"
            }`}
          >
            {t}
          </button>
        ))}
      </div>
      <div className="flex h-[86px] items-stretch overflow-x-auto border-t border-chrome-border px-1">
        {s.activeTab === "Home" && (
          <>
            <RibbonGroup label="Tools">
              <div className="grid grid-cols-4 gap-0.5 pt-1">
                {TOOLS.map(([id, label, icon]) => (
                  <IconBtn
                    key={id}
                    title={label}
                    active={s.tool === id}
                    icon={icon}
                    onClick={() => C.setTool(id)}
                  />
                ))}
              </div>
            </RibbonGroup>
            <RibbonGroup label="Clipboard">

              <RBtn big icon={<F.ClipboardPaste20Regular />} label="Paste" onClick={() => void C.pasteClipboard()} />
              <div className="flex flex-col gap-0.5 pt-1">
                <RBtn icon={<F.Copy20Regular />} label="Copy" onClick={() => void C.copySelection()} />
                <RBtn icon={<F.Cut20Regular />} label="Cut" onClick={() => void C.cutSelection()} />
                <RBtn icon={<F.DocumentCopy20Regular />} label="Duplicate" onClick={() => void C.duplicateSelection()} />
              </div>
            </RibbonGroup>
            <RibbonGroup label="Font">
              <div className="flex flex-col gap-1 pt-1">
                <div className="flex gap-1">
                  <Select
                    className="w-[130px]"
                    value={sel?.fontFamily ?? "Segoe UI"}
                    onChange={(v) => C.updateActive({ fontFamily: v })}
                    options={FONTS.map((f) => ({ value: f, label: f }))}
                  />
                  <div className="w-[52px]">
                    <TextInput type="number" value={Math.round(sel?.fontSize ?? 14)} onChange={(v) => C.updateActive({ fontSize: Number(v) })} />
                  </div>
                </div>
                <div className="flex items-center gap-0.5">
                  <IconBtn title="Bold (Ctrl+B)" icon={<F.TextBold20Regular />} onClick={() => C.toggleTextStyle("fontWeight")} />
                  <IconBtn title="Italic (Ctrl+I)" icon={<F.TextItalic20Regular />} onClick={() => C.toggleTextStyle("fontStyle")} />
                  <IconBtn title="Underline (Ctrl+U)" icon={<F.TextUnderline20Regular />} onClick={() => C.toggleTextStyle("underline")} />
                  <IconBtn title="Highlight" icon={<F.Highlight20Regular />} onClick={() => C.updateActive({ textBackgroundColor: "#fff29a" })} />
                  <div className="w-[92px]">
                    <ColorInput value={(sel?.fill as string) ?? "#1f1f1f"} onChange={(v) => C.updateActive({ fill: v })} />
                  </div>
                </div>
              </div>
            </RibbonGroup>
            <RibbonGroup label="Paragraph">
              <div className="flex flex-col gap-1 pt-1">
                <div className="flex gap-0.5">
                  <IconBtn title="Align left" icon={<F.TextAlignLeft20Regular />} onClick={() => C.updateActive({ textAlign: "left" })} />
                  <IconBtn title="Center" icon={<F.TextAlignCenter20Regular />} onClick={() => C.updateActive({ textAlign: "center" })} />
                  <IconBtn title="Align right" icon={<F.TextAlignRight20Regular />} onClick={() => C.updateActive({ textAlign: "right" })} />
                  <IconBtn title="Justify" icon={<F.TextAlignJustify20Regular />} onClick={() => C.updateActive({ textAlign: "justify" })} />
                </div>
                <div className="flex gap-0.5">
                  <IconBtn title="Bullets" icon={<F.TextBulletList20Regular />} onClick={() => C.applyList("bullet")} />
                  <IconBtn title="Numbering" icon={<F.TextNumberListLtr20Regular />} onClick={() => C.applyList("number")} />
                  <IconBtn title="Line spacing 1.5" icon={<F.LineHorizontal320Regular />} onClick={() => C.updateActive({ lineHeight: 1.5 })} />
                  <IconBtn title="Letter spacing" icon={<F.TextFont20Regular />} onClick={() => C.updateActive({ charSpacing: ((sel?.charSpacing ?? 0) + 50) % 500 })} />
                </div>
              </div>
            </RibbonGroup>
            <RibbonGroup label="Arrange">
              <div className="flex flex-col gap-1 pt-1">
                <div className="flex gap-0.5">
                  <IconBtn title="Align left" icon={<F.AlignLeft20Regular />} onClick={() => C.align("left")} />
                  <IconBtn title="Align center" icon={<F.AlignCenterHorizontal20Regular />} onClick={() => C.align("hcenter")} />
                  <IconBtn title="Align right" icon={<F.AlignRight20Regular />} onClick={() => C.align("right")} />
                  <IconBtn title="Distribute horizontally" icon={<F.AlignSpaceEvenlyHorizontal20Regular />} onClick={() => C.distribute("h")} />
                </div>
                <div className="flex gap-0.5">
                  <IconBtn title="Align top" icon={<F.AlignTop20Regular />} onClick={() => C.align("top")} />
                  <IconBtn title="Align middle" icon={<F.AlignCenterVertical20Regular />} onClick={() => C.align("vcenter")} />
                  <IconBtn title="Align bottom" icon={<F.AlignBottom20Regular />} onClick={() => C.align("bottom")} />
                  <IconBtn title="Group" icon={<F.Group20Regular />} onClick={C.groupSelection} />
                </div>
              </div>
            </RibbonGroup>
          </>
        )}

        {s.activeTab === "Insert" && (
          <>
            <RibbonGroup label="Text">
              <RBtn big icon={<F.TextboxAlignTopLeft20Regular />} label="Text Box" onClick={() => C.addTextBox("body")} />
              <RBtn big icon={<F.TextEffects20Regular />} label="WordArt" onClick={() => C.addWordArt()} />
              <div className="flex flex-col gap-0.5 pt-1">
                <RBtn icon={<F.DocumentHeader20Regular />} label="Header" onClick={() => C.addTextBox("header")} />
                <RBtn icon={<F.DocumentFooter20Regular />} label="Footer" onClick={() => C.addTextBox("footer")} />
                <RBtn icon={<F.NumberSymbol20Regular />} label="Page Number" onClick={() => C.addTextBox("pageNumber")} />
              </div>
            </RibbonGroup>
            <RibbonGroup label="Illustrations">
              <RBtn big icon={<F.Image20Regular />} label="Image" onClick={() => document.getElementById("nite-image")?.click()} />
              <div className="grid grid-cols-4 gap-0.5 pt-1">
                {([
                  ["rect", "Rectangle", <F.Square20Regular key="a" />],
                  ["roundRect", "Rounded", <F.RectangleLandscape20Regular key="b" />],
                  ["circle", "Ellipse", <F.Circle20Regular key="c" />],
                  ["triangle", "Triangle", <F.Triangle20Regular key="d" />],
                  ["line", "Line", <F.Line20Regular key="e" />],
                  ["arrow", "Arrow", <F.ArrowRight20Regular key="f" />],
                  ["star", "Star", <F.Star20Regular key="g" />],
                  ["polygon", "Polygon", <F.Pentagon20Regular key="h" />],
                ] as const).map(([k, label, icon]) => (
                  <IconBtn key={k} title={label} icon={icon} onClick={() => C.addShape(k as C.ShapeKind)} />
                ))}
              </div>
              <div className="grid grid-cols-4 gap-0.5 pt-1">
                {C.ICON_NAMES.slice(0, 8).map((n) => (
                  <button
                    key={n}
                    title={n}
                    onClick={() => C.addIcon(n)}
                    className="h-[22px] rounded-[3px] px-1 text-[10px] hover:bg-chrome-hover"
                  >
                    {n}
                  </button>
                ))}
              </div>
            </RibbonGroup>
            <RibbonGroup label="Data">
              <RBtn big icon={<F.Table20Regular />} label="Table" onClick={() => {
                const v = window.prompt("Table size (rows × columns)", "4x3");
                if (!v) return;
                const [r, c] = v.toLowerCase().split("x").map((n) => parseInt(n.trim(), 10));
                if (r > 0 && c > 0) C.addTable(Math.min(r, 20), Math.min(c, 10));
              }} />
              <RBtn big icon={<F.QrCode20Regular />} label="QR Code" onClick={() => {
                const v = window.prompt("QR code content", "https://nite.app");
                if (v) void C.addQRCode(v);
              }} />
              <RBtn big icon={<F.BarcodeScanner20Regular />} label="Barcode" onClick={() => {
                const v = window.prompt("Barcode value", "NITE-0001");
                if (v) void C.addBarcode(v);
              }} />
            </RibbonGroup>
          </>
        )}

        {s.activeTab === "Layout" && (
          <>
            <RibbonGroup label="Page Setup">
              <div className="flex w-[190px] flex-col pt-1">
                <Field label="Page size">
                  <Select
                    value={s.doc.pageSize.name}
                    onChange={(v) => s.setPageSize(PAGE_SIZES.find((p) => p.name === v)!)}
                    options={PAGE_SIZES.map((p) => ({ value: p.name, label: p.name }))}
                  />
                </Field>
                <Field label="Orientation">
                  <Select
                    value={s.doc.orientation}
                    onChange={(v) => s.setOrientation(v as "portrait" | "landscape")}
                    options={[{ value: "portrait", label: "Portrait" }, { value: "landscape", label: "Landscape" }]}
                  />
                </Field>
                <Field label="Columns">
                  <TextInput type="number" min={1} max={6} value={s.doc.columns} onChange={(v) => s.setColumns(Math.max(1, Math.min(6, Number(v))))} />
                </Field>
              </div>
            </RibbonGroup>
            <RibbonGroup label="Margins">
              <div className="grid w-[240px] grid-cols-2 gap-x-2 pt-1">
                {(["top", "right", "bottom", "left"] as const).map((k) => (
                  <Field key={k} label={k}>
                    <TextInput type="number" value={s.doc.margins[k]} onChange={(v) => s.setMargins({ [k]: Number(v) })} />
                  </Field>
                ))}
              </div>
            </RibbonGroup>
            <RibbonGroup label="Guides">
              <RBtn big active={s.showGrid} icon={<F.Grid20Regular />} label="Grid" onClick={() => s.setUI({ showGrid: !s.showGrid })} />
              <RBtn big active={s.showGuides} icon={<F.Ruler20Regular />} label="Guides" onClick={() => s.setUI({ showGuides: !s.showGuides })} />
              <RBtn big active={s.snap} icon={<F.Apps20Regular />} label="Snap" onClick={() => s.setUI({ snap: !s.snap })} />
            </RibbonGroup>
          </>
        )}

        {s.activeTab === "Design" && (
          <>
            <RibbonGroup label="Themes">
              <div className="flex gap-1 pt-2">
                {[
                  { n: "Azure", c: "#0f6cbd" },
                  { n: "Graphite", c: "#2b2f36" },
                  { n: "Crimson", c: "#b3261e" },
                  { n: "Forest", c: "#136d4a" },
                ].map((t) => (
                  <button
                    key={t.n}
                    title={`${t.n} palette`}
                    onClick={() => {
                      C.updateActive({ fill: t.c }, "Theme colour");
                      toast.success(`${t.n} applied to selection`);
                    }}
                    className="h-[46px] w-[46px] rounded-[3px] border border-chrome-border"
                    style={{ background: t.c }}
                  />
                ))}
              </div>
            </RibbonGroup>
            <RibbonGroup label="Page">
              <div className="w-[190px] pt-1">
                <Field label="Background">
                  <ColorInput value={s.doc.background} onChange={s.setBackground} />
                </Field>
                <Field label="Body font">
                  <Select
                    value="Segoe UI"
                    onChange={(v) => C.updateActive({ fontFamily: v })}
                    options={FONTS.map((f) => ({ value: f, label: f }))}
                  />
                </Field>
              </div>
            </RibbonGroup>
            <RibbonGroup label="Watermark">
              <RBtn big icon={<F.Drop20Regular />} label="Watermark" onClick={() => {
                const v = window.prompt("Watermark text", "DRAFT");
                if (v) s.addWatermark(v);
              }} />
            </RibbonGroup>
          </>
        )}

        {s.activeTab === "View" && (
          <>
            <RibbonGroup label="Zoom">
              <RBtn big icon={<F.ZoomIn20Regular />} label="Zoom In" onClick={() => s.setZoom(s.zoom * 1.2)} />
              <RBtn big icon={<F.ZoomOut20Regular />} label="Zoom Out" onClick={() => s.setZoom(s.zoom / 1.2)} />
              <RBtn big icon={<F.ArrowMaximize20Regular />} label="Fit Page" onClick={() => s.setZoom(s.zoom, "page")} />
              <RBtn big icon={<F.FullScreenMaximize20Regular />} label="Full Screen" onClick={() => document.documentElement.requestFullscreen?.()} />
            </RibbonGroup>
            <RibbonGroup label="Show">
              <RBtn big active={s.showRulers} icon={<F.Ruler20Regular />} label="Ruler" onClick={() => s.setUI({ showRulers: !s.showRulers })} />
              <RBtn big active={s.showGrid} icon={<F.Grid20Regular />} label="Grid" onClick={() => s.setUI({ showGrid: !s.showGrid })} />
              <RBtn big active={s.leftOpen} icon={<F.PanelLeft20Regular />} label="Left Pane" onClick={() => s.setUI({ leftOpen: !s.leftOpen })} />
              <RBtn big active={s.rightOpen} icon={<F.PanelRight20Regular />} label="Right Pane" onClick={() => s.setUI({ rightOpen: !s.rightOpen })} />
            </RibbonGroup>
            <RibbonGroup label="Appearance">
              <RBtn big icon={<F.SquareHint20Regular />} label="Paper Texture" active={s.paperTexture} onClick={() => s.setUI({ paperTexture: !s.paperTexture })} />
              <RBtn big icon={s.theme === "dark" ? <F.WeatherSunny20Regular /> : <F.WeatherMoon20Regular />} label={s.theme === "dark" ? "Light Mode" : "Dark Mode"} onClick={s.toggleTheme} />
            </RibbonGroup>
          </>
        )}

        {s.activeTab === "Export" && (
          <>
            <RibbonGroup label="Professional">
              <RBtn big icon={<F.ArrowExportUp20Regular />} label="Export…" onClick={() => s.setUI({ exportOpen: true })} />
              <RBtn big icon={<F.Print20Regular />} label="Print…" onClick={() => s.setUI({ printOpen: true })} />
              <RBtn big icon={<F.ShieldCheckmark20Regular />} label="Pre-flight" onClick={() => s.setUI({ preflightOpen: true })} />
            </RibbonGroup>
            <RibbonGroup label="Document">
              <RBtn big icon={<F.DocumentPdf20Regular />} label="PDF (Print Ready)" onClick={() => void X.exportPDF(s.doc)} />
              <RBtn big icon={<F.Save20Regular />} label=".nite Package" onClick={() => void s.saveNitePackage()} />
              <RBtn big icon={<F.History20Regular />} label="Snapshot" onClick={() => { s.takeSnapshot(`Snapshot ${new Date().toLocaleTimeString()}`); toast.success("Snapshot captured"); }} />
            </RibbonGroup>
            <RibbonGroup label="Convert">
              <RBtn big icon={<F.DocumentText20Regular />} label="DOCX" onClick={() => void DX.exportDOCX(s.doc).catch(() => toast.error("Could not export DOCX"))} />
              <RBtn big icon={<F.Globe20Regular />} label="HTML" onClick={() => DX.exportHTML(s.doc)} />
              <RBtn big icon={<F.DocumentText20Regular />} label="Markdown" onClick={() => DX.exportMarkdown(s.doc)} />
              <RBtn big icon={<F.DocumentText20Regular />} label="TXT" onClick={() => DX.exportTXT(s.doc)} />
              <RBtn big icon={<F.DocumentText20Regular />} label="RTF" onClick={() => DX.exportRTF(s.doc)} />
              <RBtn big icon={<F.Table20Regular />} label="CSV" onClick={() => DX.exportCSV(s.doc)} />
              <RBtn big icon={<F.Document20Regular />} label="ODT" onClick={() => DX.exportODT(s.doc)} />
            </RibbonGroup>
            <RibbonGroup label="Image">
              <RBtn big icon={<F.Image20Regular />} label="WEBP" onClick={() => void DX.exportWEBP(s.doc, s.doc.pages.findIndex((p) => p.id === s.doc.activePageId), 3).catch((err) => toast.error(err instanceof Error ? err.message : "Export failed"))} />
              <RBtn big icon={<F.Image20Regular />} label="PNG" onClick={() => void X.exportImage(s.doc, "png", s.doc.pages.findIndex((p) => p.id === s.doc.activePageId), 3)} />
              <RBtn big icon={<F.Image20Regular />} label="JPEG" onClick={() => void X.exportImage(s.doc, "jpeg", s.doc.pages.findIndex((p) => p.id === s.doc.activePageId), 3)} />
              <RBtn big icon={<F.Document20Regular />} label="SVG" onClick={() => void X.exportSVG(s.doc, s.doc.pages.findIndex((p) => p.id === s.doc.activePageId))} />
            </RibbonGroup>
          </>
        )}


        {s.activeTab === "Help" && (
          <RibbonGroup label="Help">
            <div className="w-[560px] px-1 pt-2 text-[11px] leading-relaxed text-muted-foreground">
              <b className="text-foreground">Keyboard shortcuts</b> — Ctrl+N new · Ctrl+O open · Ctrl+S save ·
              Ctrl+Shift+S save as · Ctrl+Z undo · Ctrl+Y redo · Ctrl+C/V/X clipboard · Ctrl+D duplicate ·
              Del delete · Ctrl+A select all · Ctrl+P print · Ctrl+MouseWheel zoom · Space+Drag pan.
            </div>
          </RibbonGroup>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */

function FileMenu() {
  const s = useEditor();
  if (!s.fileMenuOpen) return null;
  const close = () => s.setUI({ fileMenuOpen: false });
  const act = (fn: () => void | Promise<void>) => () => {
    void fn();
    close();
  };
  const item = (label: string, fn: () => void | Promise<void>) => (
    <button key={label} onClick={act(fn)} className="w-full rounded-[3px] px-3 py-[7px] text-left text-[12px] hover:bg-chrome-hover">
      {label}
    </button>
  );
  return (
    <div className="absolute inset-0 z-40 flex bg-panel">
      <div className="w-[230px] border-r border-chrome-border bg-brand/5 p-2">
        <button onClick={close} className="mb-2 flex items-center gap-1 rounded-[3px] px-2 py-1 text-[12px] hover:bg-chrome-hover">
          <F.Dismiss20Regular /> Back
        </button>
        {item("New", () => s.newDocument(PAGE_SIZES[0], "portrait"))}
        {item("Open…", () => document.getElementById("nite-open")?.click())}
        {item("Close", async () => { await s.closeDocument(); })}
        {item("Save", () => { s.saveDocument(); toast.success("Document saved"); })}
        {item("Save As…", () => {
          const n = window.prompt("Save document as", s.doc.name);
          if (n) { s.saveDocument(n); toast.success("Saved"); }
        })}
        {item("Save Package (.nite)…", () => s.saveNitePackage())}
        {item("Export…", () => s.setUI({ exportOpen: true }))}
        {item("Print…", () => s.setUI({ printOpen: true }))}
        {item("Pre-flight…", () => s.setUI({ preflightOpen: true }))}
        {item("Document Properties…", () => {
          const title = window.prompt("Title", s.metadata.title);
          if (title === null) return;
          const author = window.prompt("Author", s.metadata.author) ?? s.metadata.author;
          s.setMetadata({ title, author });
          toast.success("Document properties updated");
        })}
        {item("Exit", () => window.close())}
      </div>

      <div className="nite-scroll flex-1 overflow-auto p-6">
        <h2 className="mb-3 text-[15px] font-semibold">Recent files</h2>
        {s.recents.length === 0 && <p className="text-[12px] text-muted-foreground">No recent documents yet.</p>}
        <div className="mb-8 grid gap-1">
          {s.recents.map((r) => (
            <button key={r.id} onClick={act(() => s.openRecent(r.id))} className="flex justify-between rounded-[3px] border border-chrome-border px-3 py-2 text-left text-[12px] hover:bg-chrome-hover">
              <span>{r.name}</span>
              <span className="text-muted-foreground">{new Date(r.updatedAt).toLocaleString()}</span>
            </button>
          ))}
        </div>
        <h2 className="mb-3 text-[15px] font-semibold">New from document type</h2>
        <div className="grid grid-cols-4 gap-2">
          {TEMPLATES.filter((t) => t.id.endsWith("azure")).map((t) => (
            <button key={t.id} onClick={act(() => s.applyTemplate(t))} className="rounded-[3px] border border-chrome-border p-3 text-left text-[12px] hover:border-brand hover:bg-chrome-hover">
              <div className="mb-2 h-[70px] rounded-[2px]" style={{ background: `${t.accent}22`, borderTop: `4px solid ${t.accent}` }} />
              {t.docType}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */

function LeftPanel() {
  const s = useEditor();
  const [cat, setCat] = useState<string>("All");
  if (!s.leftOpen) return null;
  const tabs = [
    { id: "pages", label: "Pages" },
    { id: "templates", label: "Templates" },
    { id: "assets", label: "Assets" },
  ] as const;

  return (
    <div className="flex w-[228px] shrink-0 flex-col border-r border-chrome-border bg-panel text-panel-foreground">
      <div className="flex border-b border-chrome-border">
        {tabs.map((t) => (
          <button key={t.id} onClick={() => s.setUI({ leftTab: t.id })}
            className={`flex-1 py-[6px] text-[11px] ${s.leftTab === t.id ? "border-b-2 border-brand font-semibold text-brand" : "hover:bg-chrome-hover"}`}>
            {t.label}
          </button>
        ))}
      </div>

      {s.leftTab === "pages" && (
        <div className="nite-scroll flex-1 overflow-auto p-2">
          {s.doc.pages.map((p, i) => (
            <div key={p.id} onClick={() => void s.gotoPage(p.id)}
              className={`mb-2 cursor-pointer rounded-[3px] border p-1.5 ${p.id === s.doc.activePageId ? "border-brand bg-brand-subtle" : "border-chrome-border hover:bg-chrome-hover"}`}>
              <div className="mb-1 flex aspect-[1/1.414] items-center justify-center overflow-hidden bg-white text-[10px] text-black/40">
                {p.thumb ? <img src={p.thumb} alt={p.name} className="h-full w-full object-contain" /> : `Page ${i + 1}`}
              </div>
              <div className="flex items-center justify-between gap-1">
                <input value={p.name} onChange={(e) => s.renamePage(p.id, e.target.value)} onClick={(e) => e.stopPropagation()}
                  className="w-full bg-transparent text-[11px] outline-none" />
                <button title="Move up" onClick={(e) => { e.stopPropagation(); s.movePage(p.id, -1); }} className="hover:text-brand"><F.ArrowUp16Regular /></button>
                <button title="Move down" onClick={(e) => { e.stopPropagation(); s.movePage(p.id, 1); }} className="hover:text-brand"><F.ArrowDown16Regular /></button>
                <button title="Duplicate" onClick={(e) => { e.stopPropagation(); void s.duplicatePage(p.id); }} className="hover:text-brand"><F.Copy16Regular /></button>
                <button title="Delete" onClick={(e) => { e.stopPropagation(); void s.deletePage(p.id); }} className="hover:text-destructive"><F.Delete20Regular className="h-4 w-4" /></button>
              </div>
            </div>
          ))}
          <button onClick={() => void s.addPage()} className="flex w-full items-center justify-center gap-1 rounded-[3px] border border-dashed border-chrome-border py-2 text-[11px] hover:bg-chrome-hover">
            <F.Add20Regular className="h-4 w-4" /> New page
          </button>
        </div>
      )}

      {s.leftTab === "templates" && (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="border-b border-chrome-border p-2">
            <Select value={cat} onChange={setCat}
              options={["All", "Professional", "Minimal", "Academic", "Creative"].map((c) => ({ value: c, label: c }))} />
          </div>
          <div className="nite-scroll flex-1 overflow-auto p-2">
            {TEMPLATES.filter((t) => cat === "All" || t.category === cat).map((t) => (
              <button key={t.id} onClick={() => void s.applyTemplate(t)}
                className="mb-1.5 flex w-full items-center gap-2 rounded-[3px] border border-chrome-border p-1.5 text-left hover:border-brand hover:bg-chrome-hover">
                <span className="h-[34px] w-[26px] shrink-0 rounded-[2px]" style={{ background: `${t.accent}1f`, borderTop: `4px solid ${t.accent}` }} />
                <span className="min-w-0">
                  <span className="block truncate text-[11px]">{t.name}</span>
                  <span className="block text-[10px] text-muted-foreground">{t.docType} · {t.category}</span>
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {s.leftTab === "assets" && (
        <div className="nite-scroll flex-1 overflow-auto p-2">
          <button onClick={() => document.getElementById("nite-image")?.click()}
            className="mb-2 w-full rounded-[3px] border border-dashed border-chrome-border py-2 text-[11px] hover:bg-chrome-hover">
            Import image…
          </button>
          <div className="grid grid-cols-2 gap-1.5">
            {s.assets.map((a) => (
              <button key={a.id} onClick={() => void C.addImageFromUrl(a.url)} title={a.name}
                className="aspect-square overflow-hidden rounded-[3px] border border-chrome-border hover:border-brand">
                <img src={a.url} alt={a.name} className="h-full w-full object-cover" />
              </button>
            ))}
          </div>
          {!s.assets.length && <p className="text-[11px] text-muted-foreground">Imported images appear here.</p>}
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */

function RightPanel() {
  const s = useEditor();
  const version = useEditor((st) => st.selectionVersion);
  if (!s.rightOpen) return null;
  const obj = C.activeObject() as any;
  const canvas = C.getCanvas();
  const tabs = [
    { id: "properties", label: "Properties" },
    { id: "layers", label: "Layers" },
    { id: "history", label: "History" },
    { id: "inspector", label: "Inspector" },
  ] as const;

  const set = (p: Record<string, unknown>) => C.updateActive(p);

  return (
    <div className="flex w-[268px] shrink-0 flex-col border-l border-chrome-border bg-panel text-panel-foreground">
      <div className="flex border-b border-chrome-border">
        {tabs.map((t) => (
          <button key={t.id} onClick={() => s.setUI({ rightTab: t.id })}
            className={`flex-1 py-[6px] text-[10px] ${s.rightTab === t.id ? "border-b-2 border-brand font-semibold text-brand" : "hover:bg-chrome-hover"}`}>
            {t.label}
          </button>
        ))}
      </div>

      {/* no `key` here: remounting the panel on every selection change would
          destroy input focus and the caret while the user is still editing */}
      <div className="nite-scroll flex-1 overflow-auto" data-selection={version}>

        {s.rightTab === "properties" && (
          !obj ? (
            <p className="p-3 text-[11px] text-muted-foreground">Select an object to edit its properties.</p>
          ) : (
            <>
              <PanelSection title="Transform">
                <Field label="X"><TextInput type="number" value={Math.round(obj.left ?? 0)} onChange={(v) => set({ left: Number(v) })} /></Field>
                <Field label="Y"><TextInput type="number" value={Math.round(obj.top ?? 0)} onChange={(v) => set({ top: Number(v) })} /></Field>
                <Field label="Width"><TextInput type="number" value={Math.round(obj.getScaledWidth?.() ?? 0)} onChange={(v) => obj.scaleToWidth(Number(v)) || C.updateActive({})} /></Field>
                <Field label="Height"><TextInput type="number" value={Math.round(obj.getScaledHeight?.() ?? 0)} onChange={(v) => obj.scaleToHeight(Number(v)) || C.updateActive({})} /></Field>
                <Field label="Rotation"><TextInput type="number" value={Math.round(obj.angle ?? 0)} onChange={(v) => set({ angle: Number(v) })} /></Field>
                <Field label="Opacity"><TextInput type="number" min={0} max={1} step={0.05} value={obj.opacity ?? 1} onChange={(v) => set({ opacity: Number(v) })} /></Field>
              </PanelSection>
              <PanelSection title="Appearance">
                <Field label="Fill"><ColorInput value={(obj.fill as string) ?? "#000000"} onChange={(v) => set({ fill: v })} /></Field>
                <Field label="Stroke"><ColorInput value={(obj.stroke as string) ?? "#000000"} onChange={(v) => set({ stroke: v })} /></Field>
                <Field label="Stroke W"><TextInput type="number" value={obj.strokeWidth ?? 0} onChange={(v) => set({ strokeWidth: Number(v) })} /></Field>
                <Field label="Corner"><TextInput type="number" value={obj.rx ?? 0} onChange={(v) => set({ rx: Number(v), ry: Number(v) })} /></Field>
                <Field label="Shadow">
                  <Select value={obj.shadow ? "on" : "off"} onChange={(v) => set({ shadow: v === "on" ? { color: "rgba(0,0,0,0.35)", blur: 8, offsetX: 3, offsetY: 3 } : null })}
                    options={[{ value: "off", label: "None" }, { value: "on", label: "Soft drop shadow" }]} />
                </Field>
              </PanelSection>
              {obj.isType?.("textbox") && (
                <PanelSection title="Typography">
                  <Field label="Font"><Select value={obj.fontFamily} onChange={(v) => set({ fontFamily: v })} options={FONTS.map((f) => ({ value: f, label: f }))} /></Field>
                  <Field label="Size"><TextInput type="number" value={obj.fontSize} onChange={(v) => set({ fontSize: Number(v) })} /></Field>
                  <Field label="Line"><TextInput type="number" step={0.1} value={obj.lineHeight ?? 1.16} onChange={(v) => set({ lineHeight: Number(v) })} /></Field>
                  <Field label="Letter"><TextInput type="number" value={obj.charSpacing ?? 0} onChange={(v) => set({ charSpacing: Number(v) })} /></Field>
                  <Field label="Highlight"><ColorInput value={obj.textBackgroundColor || "#ffffff"} onChange={(v) => set({ textBackgroundColor: v })} /></Field>
                </PanelSection>
              )}
              {obj.isType?.("image") && (
                <PanelSection title="Image">
                  <div className="flex gap-1 py-1">
                    <button className="flex-1 rounded-[3px] border border-chrome-border py-1 text-[11px] hover:bg-chrome-hover" onClick={() => C.flipActive("x")}>Flip H</button>
                    <button className="flex-1 rounded-[3px] border border-chrome-border py-1 text-[11px] hover:bg-chrome-hover" onClick={() => C.flipActive("y")}>Flip V</button>
                    <button className="flex-1 rounded-[3px] border border-chrome-border py-1 text-[11px] hover:bg-chrome-hover" onClick={() => C.cropToSelectionBox(1)}>Crop 1:1</button>
                  </div>
                  <Field label="Brightness"><TextInput type="number" step={0.05} min={-1} max={1} value={0} onChange={(v) => C.applyImageFilters(Number(v), 0)} /></Field>
                  <Field label="Contrast"><TextInput type="number" step={0.05} min={-1} max={1} value={0} onChange={(v) => C.applyImageFilters(0, Number(v))} /></Field>
                  <button className="mt-1 w-full rounded-[3px] border border-chrome-border py-1 text-[11px] hover:bg-chrome-hover"
                    onClick={() => document.getElementById("nite-image")?.click()}>Replace image…</button>
                </PanelSection>
              )}
            </>
          )
        )}

        {s.rightTab === "layers" && (
          <div className="p-2">
            <div className="mb-2 flex gap-1">
              <button className="flex-1 rounded-[3px] border border-chrome-border py-1 text-[11px] hover:bg-chrome-hover" onClick={C.groupSelection}>Group</button>
              <button className="flex-1 rounded-[3px] border border-chrome-border py-1 text-[11px] hover:bg-chrome-hover" onClick={C.ungroupSelection}>Ungroup</button>
            </div>
            {[...(canvas?.getObjects() ?? [])].reverse().map((o, i) => (
              <div key={(o as any).id ?? i}
                className={`mb-1 flex items-center gap-1 rounded-[3px] border px-1.5 py-1 text-[11px] ${o === obj ? "border-brand bg-brand-subtle" : "border-chrome-border hover:bg-chrome-hover"}`}>
                <button className="min-w-0 flex-1 truncate text-left" onClick={() => { canvas?.setActiveObject(o); canvas?.requestRenderAll(); s.refreshSelection(); }}>
                  {(o as any).name ?? o.type}
                </button>
                <button title="Visibility" onClick={() => { o.set({ visible: !o.visible }); canvas?.requestRenderAll(); s.refreshSelection(); }}>
                  {o.visible ? <F.Eye16Regular /> : <F.EyeOff16Regular />}
                </button>
                <button title="Lock" onClick={() => { C.setLocked(o, !(o as any).locked); s.refreshSelection(); }}>
                  {(o as any).locked ? <F.LockClosed16Regular /> : <F.LockOpen16Regular />}
                </button>
                <button title="Forward" onClick={() => { canvas?.setActiveObject(o); C.order("forward"); s.refreshSelection(); }}><F.ArrowUp16Regular /></button>
                <button title="Backward" onClick={() => { canvas?.setActiveObject(o); C.order("backward"); s.refreshSelection(); }}><F.ArrowDown16Regular /></button>
              </div>
            ))}
            {!canvas?.getObjects().length && <p className="text-[11px] text-muted-foreground">This page is empty.</p>}
          </div>
        )}

        {s.rightTab === "history" && (
          <div className="p-2">
            {s.historyLog.map((h, i) => (
              <div key={i} className="flex justify-between border-b border-chrome-border py-1 text-[11px]">
                <span>{h.label}</span>
                <span className="text-muted-foreground">{new Date(h.at).toLocaleTimeString()}</span>
              </div>
            ))}
          </div>
        )}

        {s.rightTab === "inspector" && (
          <div className="p-2 text-[11px] leading-relaxed">
            <PanelSection title="Document">
              <div>Name: {s.doc.name}</div>
              <div>Pages: {s.doc.pages.length}</div>
              <div>Size: {s.doc.pageSize.name} ({pageDims(s.doc).w}×{pageDims(s.doc).h} pt)</div>
              <div>Orientation: {s.doc.orientation}</div>
              <div>Updated: {new Date(s.doc.updatedAt).toLocaleString()}</div>
            </PanelSection>
            <PanelSection title="Selection">
              {obj ? (
                <pre className="whitespace-pre-wrap break-all text-[10px]">
{JSON.stringify({ type: obj.type, name: obj.name, left: Math.round(obj.left), top: Math.round(obj.top), angle: Math.round(obj.angle ?? 0), opacity: obj.opacity }, null, 1)}
                </pre>
              ) : "Nothing selected."}
            </PanelSection>
          </div>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */

function Assistant() {
  const s = useEditor();
  const [busy, setBusy] = useState(false);
  const [out, setOut] = useState("");
  if (!s.assistantOpen) return null;

  const source = () => {
    const o = C.activeObject() as any;
    return o?.text ?? "";
  };

  const run = async (action: "rewrite" | "grammar" | "formatting" | "suggestions" | "resume" | "assignment") => {
    const text = source();
    if (!text) {
      toast.error("Select a text box first.");
      return;
    }
    setBusy(true);
    setOut("");
    try {
      const res = await runAssistant({ data: { action, text } });
      setOut(res.result);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Assistant unavailable");
    } finally {
      setBusy(false);
    }
  };

  const actions = [
    ["rewrite", "AI Rewrite"],
    ["grammar", "Grammar Check"],
    ["formatting", "Improve Formatting"],
    ["suggestions", "Document Suggestions"],
    ["resume", "Resume Suggestions"],
    ["assignment", "Assignment Formatting"],
  ] as const;

  return (
    <div className="flex w-[280px] shrink-0 flex-col border-l border-chrome-border bg-panel">
      <div className="flex items-center justify-between border-b border-chrome-border px-2 py-1.5 text-[11px] font-semibold">
        <span className="flex items-center gap-1"><F.Sparkle20Regular className="h-4 w-4" /> Assistant</span>
        <button onClick={() => s.setUI({ assistantOpen: false })}><F.Dismiss12Regular /></button>
      </div>
      <div className="grid gap-1 p-2">
        {actions.map(([a, label]) => (
          <button key={a} disabled={busy} onClick={() => void run(a)}
            className="rounded-[3px] border border-chrome-border px-2 py-[6px] text-left text-[11px] hover:bg-chrome-hover disabled:opacity-50">
            {label}
          </button>
        ))}
      </div>
      <div className="nite-scroll flex-1 overflow-auto border-t border-chrome-border p-2 text-[11px] whitespace-pre-wrap">
        {busy ? "Working…" : out || "Select a text box, then choose an action."}
      </div>
      {out && (
        <button onClick={() => { C.updateActive({ text: out }, "AI edit"); toast.success("Applied to selection"); }}
          className="m-2 rounded-[3px] bg-brand py-1.5 text-[11px] text-brand-foreground hover:bg-brand-hover">
          Apply to selection
        </button>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */

function StatusBar() {
  const s = useEditor();
  const idx = s.doc.pages.findIndex((p) => p.id === s.doc.activePageId);
  return (
    <div className="flex h-[24px] shrink-0 items-center gap-4 border-t border-chrome-border bg-titlebar px-3 text-[11px] text-titlebar-foreground" onMouseDown={keepFocusOnButtons}>
      <span>Page {idx + 1} of {s.doc.pages.length}</span>
      <span>X: {s.cursor.x} pt, Y: {s.cursor.y} pt</span>
      <span>{s.objectCount} objects</span>
      <span>{s.selectionCount} selected</span>
      <span className="flex-1" />
      <button onClick={() => s.setZoom(s.zoom, "page")} className="hover:text-brand">Fit page</button>
      <button onClick={() => s.setZoom(s.zoom / 1.2)} className="hover:text-brand"><F.ZoomOut20Regular className="h-4 w-4" /></button>
      <input type="range" min={10} max={400} value={Math.round(s.zoom * 100)} onChange={(e) => s.setZoom(Number(e.target.value) / 100)} className="w-[110px] accent-[var(--brand)]" />
      <button onClick={() => s.setZoom(s.zoom * 1.2)} className="hover:text-brand"><F.ZoomIn20Regular className="h-4 w-4" /></button>
      <span className="w-[42px] text-right">{Math.round(s.zoom * 100)}%</span>
    </div>
  );
}

/* ------------------------------------------------------------------ */

function useShortcuts() {
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const s = useEditor.getState();
      const editing = (C.activeObject() as any)?.isEditing;
      const inField = (e.target as HTMLElement)?.closest("input, textarea, select");
      const mod = e.ctrlKey || e.metaKey;

      if (!mod) {
        if ((e.key === "Delete" || e.key === "Backspace") && !editing && !inField) {
          e.preventDefault();
          C.deleteSelection();
        }
        if (editing || inField) return;
        if (e.key === "Escape") {
          if (C.getTool() === "pen") C.finishPen();
          else C.setTool("select");
          return;
        }
        if (e.key === "Enter" && C.getTool() === "pen") {
          C.finishPen();
          return;
        }
        const tools: Record<string, C.Tool> = {
          v: "select",
          t: "text",
          r: "rect",
          e: "circle",
          l: "line",
          p: "pen",
          s: "star",
        };
        const t = tools[e.key.toLowerCase()];
        if (t && !e.altKey && !e.shiftKey) {
          e.preventDefault();
          C.setTool(t);
        }
        return;
      }

      const k = e.key.toLowerCase();
      const map: Record<string, () => void> = {
        n: () => void s.newDocument(PAGE_SIZES[0], "portrait"),
        o: () => document.getElementById("nite-open")?.click(),
        s: () => {
          if (e.shiftKey) {
            const n = window.prompt("Save document as", s.doc.name);
            if (n) s.saveDocument(n);
          } else s.saveDocument();
          toast.success("Document saved");
        },
        z: () => void s.undo(),
        y: () => void s.redo(),
        c: () => void C.copySelection(),
        v: () => void C.pasteClipboard(),
        x: () => void C.cutSelection(),
        d: () => void C.duplicateSelection(),
        a: () => C.selectAll(),
        p: () => s.setUI({ printOpen: true }),
        f: () => s.setUI({ findOpen: true }),
        e: () => s.setUI({ exportOpen: true }),
        b: () => C.toggleTextStyle("fontWeight"),
        i: () => C.toggleTextStyle("fontStyle"),
        u: () => C.toggleTextStyle("underline"),
      };
      if (editing && ["c", "v", "x", "a", "b", "i", "u"].includes(k)) return;
      if (inField && ["c", "v", "x", "a"].includes(k)) return;
      if (map[k]) {
        e.preventDefault();
        map[k]();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);
}

/* ------------------------------------------------------------------ */

export function NiteApp() {
  const s = useEditor();
  const openRef = useRef<HTMLInputElement>(null);
  useShortcuts();

  useEffect(() => {
    document.documentElement.classList.toggle("dark", useEditor.getState().theme === "dark");
  }, []);

  // Autosave every 30s and warn before losing unsaved work.
  useEffect(() => {
    const timer = window.setInterval(() => useEditor.getState().autosave(), 30_000);
    const beforeUnload = (e: BeforeUnloadEvent) => {
      const st = useEditor.getState();
      st.autosave();
      if (st.dirty) e.preventDefault();
    };
    window.addEventListener("beforeunload", beforeUnload);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("beforeunload", beforeUnload);
    };
  }, []);

  return (
    <div className="relative flex h-dvh min-h-[480px] w-full flex-col overflow-hidden bg-panel text-foreground">
      <TitleBar />
      <Ribbon />
      <div className="flex min-h-0 flex-1">
        <LeftPanel />
        <CanvasStage />
        <RightPanel />
        <Assistant />
      </div>
      <StatusBar />
      <FileMenu />
      <Dialogs />
      <ImportCenter />

      <input id="nite-open" ref={openRef} type="file" accept={OPEN_ACCEPT} className="hidden"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          if (!file) return;
          if (kindOf(file.name) !== "nite") {
            requestImport(file);
            e.target.value = "";
            return;
          }
          try {
            await s.openNiteFile(file);
            toast.success(`Opened ${useEditor.getState().doc.name}`);
          } catch {
            try {
              const parsed = JSON.parse(await file.text());
              const doc = (parsed.document ?? parsed) as NiteDocument;
              await s.openDocumentData(doc);
              toast.success(`Opened ${doc.name}`);
            } catch {
              toast.error("That file is not a valid .nite document");
            }
          }
          e.target.value = "";
        }} />

      <input id="nite-image" type="file" accept="image/*" className="hidden"

        onChange={async (e) => {
          const file = e.target.files?.[0];
          if (!file) return;
          const reader = new FileReader();
          reader.onload = async () => {
            const url = reader.result as string;
            s.addAsset(file.name, url);
            await C.addImageFromUrl(url);
          };
          reader.readAsDataURL(file);
          e.target.value = "";
        }} />
    </div>
  );
}
