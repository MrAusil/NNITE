import { useEffect, useRef, useState } from "react";
import * as C from "../canvas/controller";
import { pageDims, useEditor } from "../store/editorStore";
import { ContextMenu } from "./ContextMenu";

export function CanvasStage() {
  const elRef = useRef<HTMLCanvasElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const initialised = useRef(false);
  const [guides, setGuides] = useState<C.Guide[]>([]);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const [panning, setPanning] = useState(false);

  const doc = useEditor((s) => s.doc);
  const zoom = useEditor((s) => s.zoom);
  const fitMode = useEditor((s) => s.fitMode);
  const showGrid = useEditor((s) => s.showGrid);
  const showGuides = useEditor((s) => s.showGuides);
  const showRulers = useEditor((s) => s.showRulers);
  const paperTexture = useEditor((s) => s.paperTexture);

  const snap = useEditor((s) => s.snap);
  const gridSize = useEditor((s) => s.gridSize);
  const { w, h } = pageDims(doc);

  /* init once */
  /* create the fabric surface; re-created when the page geometry changes */
  useEffect(() => {
    const el = elRef.current;
    if (!el) return;
    C.initCanvas(el, w, h);
    C.setListener({
      change: (label) => useEditor.getState().commit(label),
      selection: () => useEditor.getState().refreshSelection(),
      cursor: (p) => useEditor.setState({ cursor: p }),
      guides: setGuides,
      tool: (t) => useEditor.setState({ tool: t }),
    });
    const st = useEditor.getState();
    C.setSnap(st.snap);
    C.setGridSize(st.gridSize);
    C.setSmartGuides(st.showGuides);
    C.setTool(st.tool);
    if (initialised.current) {
      // geometry change: restore the page that is already open
      const page = st.doc.pages.find((p) => p.id === st.doc.activePageId) ?? st.doc.pages[0];
      void C.loadPage(page.json, st.doc.background);
    } else {
      initialised.current = true;
      void st.bootstrap();
    }
    return () => C.disposeCanvas();
  }, [w, h]);



  useEffect(() => {
    C.setSnap(snap);
    C.setGridSize(gridSize);
    C.setSmartGuides(showGuides);
  }, [snap, gridSize, showGuides]);

  /* keep fabric viewport in sync with zoom + page size */
  useEffect(() => {
    const canvas = C.getCanvas();
    if (!canvas) return;
    canvas.setDimensions({ width: w * zoom, height: h * zoom });
    canvas.setZoom(zoom);
    /* HiDPI: render at the display's real pixel density so text, vectors and
       images stay crisp at any zoom instead of being scaled bitmaps. */
    const dpr = Math.min(3, Math.max(1, window.devicePixelRatio || 1));
    const el = canvas.getElement() as HTMLCanvasElement;
    const ctx = el.getContext("2d");
    if (ctx) {
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
    }
    el.style.imageRendering = zoom >= 1 ? "auto" : "auto";
    /* object caching renders through an intermediate bitmap: disable it while
       zoomed in so shapes and text are re-rasterised at full resolution. */
    const crisp = zoom * dpr > 1.25;
    canvas.getObjects().forEach((o) => {
      if (o.objectCaching === crisp) o.set({ objectCaching: !crisp });
    });
    canvas.requestRenderAll();
    // the page is centred, so its screen position moves whenever it resizes
    const id = requestAnimationFrame(() => canvas.calcOffset());
    return () => cancelAnimationFrame(id);
  }, [w, h, zoom]);


  /* pointer coordinates must follow the canvas as the layout moves */
  useEffect(() => {
    const recalc = () => C.getCanvas()?.calcOffset();
    const node = scrollRef.current;
    window.addEventListener("resize", recalc);
    node?.addEventListener("scroll", recalc, { passive: true });
    const ro = node ? new ResizeObserver(recalc) : null;
    if (node) ro!.observe(node);
    const t = window.setTimeout(recalc, 120);
    return () => {
      window.removeEventListener("resize", recalc);
      node?.removeEventListener("scroll", recalc);
      ro?.disconnect();
      window.clearTimeout(t);
    };
  }, []);


  /* fit modes */
  useEffect(() => {
    const node = scrollRef.current;
    if (!node || fitMode === "none") return;
    const compute = () => {
      const pad = 64;
      const zw = (node.clientWidth - pad) / w;
      const zh = (node.clientHeight - pad) / h;
      const z = fitMode === "width" ? zw : Math.min(zw, zh);
      useEditor.setState({ zoom: Math.max(0.1, Math.min(4, z)) });
    };
    compute();
    const ro = new ResizeObserver(compute);
    ro.observe(node);
    return () => ro.disconnect();
  }, [fitMode, w, h]);

  /**
   * Zoom engine — ctrl/⌘ + wheel and trackpad pinch.
   * Zoom is exponential in the wheel delta (so a trackpad flick does not slam
   * to the limits), anchored on the pointer, and the scroll offset is corrected
   * in the same frame so the point under the cursor never moves.
   */
  useEffect(() => {
    const node = scrollRef.current;
    if (!node) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const s = useEditor.getState();
      const dy = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 100 : 1);
      const next = Math.min(8, Math.max(0.1, s.zoom * Math.exp(-dy * 0.0018)));
      if (Math.abs(next - s.zoom) < 0.0005) return;

      const rect = node.getBoundingClientRect();
      const px = e.clientX - rect.left + node.scrollLeft;
      const py = e.clientY - rect.top + node.scrollTop;
      const k = next / s.zoom;
      s.setZoom(next);
      requestAnimationFrame(() => {
        node.scrollLeft += px * (k - 1);
        node.scrollTop += py * (k - 1);
        C.getCanvas()?.calcOffset();
      });
    };
    node.addEventListener("wheel", onWheel, { passive: false });
    return () => node.removeEventListener("wheel", onWheel);
  }, []);


  /* space + drag panning */
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.code === "Space" && !(e.target as HTMLElement)?.closest("input, textarea")) {
        const canvas = C.getCanvas();
        if (canvas?.getActiveObject()?.isType("textbox") && (canvas.getActiveObject() as any).isEditing)
          return;
        e.preventDefault();
        setPanning(true);
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === "Space") setPanning(false);
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, []);

  useEffect(() => {
    const canvas = C.getCanvas();
    if (canvas) canvas.selection = !panning;
  }, [panning]);

  const onPanStart = (e: React.MouseEvent) => {
    if (!panning || !scrollRef.current) return;
    e.preventDefault();
    const node = scrollRef.current;
    const startX = e.clientX;
    const startY = e.clientY;
    const sl = node.scrollLeft;
    const st = node.scrollTop;
    const move = (ev: MouseEvent) => {
      node.scrollLeft = sl - (ev.clientX - startX);
      node.scrollTop = st - (ev.clientY - startY);
    };
    const up = () => {
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
    };
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
  };

  const ticks = (length: number, horizontal: boolean) => {
    const step = 50 * zoom;
    const items = [];
    for (let i = 0; i * 50 <= length; i++) {
      items.push(
        <div
          key={i}
          className="absolute text-[8px] text-muted-foreground"
          style={
            horizontal
              ? { left: i * step + 2, top: 2, borderLeft: "1px solid currentColor", paddingLeft: 2, height: 10 }
              : { top: i * step + 2, left: 2, borderTop: "1px solid currentColor", paddingTop: 1, width: 12 }
          }
        >
          {i * 50}
        </div>,
      );
    }
    return items;
  };

  return (
    <div className="relative flex min-h-0 flex-1 flex-col bg-workspace">
      {showRulers && (
        <div className="flex h-[16px] shrink-0 border-b border-chrome-border bg-panel">
          <div className="h-full w-[16px] shrink-0 border-r border-chrome-border" />
          <div className="relative flex-1 overflow-hidden">
            <div className="absolute" style={{ left: 32 }}>
              {ticks(w, true)}
            </div>
          </div>
        </div>
      )}
      <div className="flex min-h-0 flex-1">
        {showRulers && (
          <div className="relative w-[16px] shrink-0 overflow-hidden border-r border-chrome-border bg-panel">
            <div className="absolute" style={{ top: 32 }}>
              {ticks(h, false)}
            </div>
          </div>
        )}
        <div
          ref={scrollRef}
          className="nite-scroll min-h-0 flex-1 overflow-auto p-8"
          style={{ cursor: panning ? "grab" : undefined }}
          onMouseDown={onPanStart}
        >
          <div className="flex min-h-full min-w-full items-start justify-center">
            <div
              className="nite-paper relative"
              style={{ width: w * zoom, height: h * zoom }}
              onContextMenu={(e) => {
                e.preventDefault();
                setMenu({ x: e.clientX, y: e.clientY });
              }}
            >
              <canvas ref={elRef} className="nite-canvas-crisp relative z-[1]" />

              {/* optional paper texture, printed under the artwork */}
              {paperTexture && (
                <div className="nite-paper-texture pointer-events-none absolute inset-0 z-[2] opacity-70" />
              )}


              {/* margins */}
              {showGuides && (
                <div
                  className="pointer-events-none absolute border border-dashed border-brand/40"
                  style={{
                    left: doc.margins.left * zoom,
                    top: doc.margins.top * zoom,
                    width: (w - doc.margins.left - doc.margins.right) * zoom,
                    height: (h - doc.margins.top - doc.margins.bottom) * zoom,
                  }}
                />
              )}

              {/* column guides */}
              {showGuides &&
                doc.columns > 1 &&
                Array.from({ length: doc.columns - 1 }).map((_, i) => {
                  const usable = w - doc.margins.left - doc.margins.right;
                  const x = doc.margins.left + (usable / doc.columns) * (i + 1);
                  return (
                    <div
                      key={i}
                      className="pointer-events-none absolute border-l border-dashed border-brand/30"
                      style={{ left: x * zoom, top: doc.margins.top * zoom, height: (h - doc.margins.top - doc.margins.bottom) * zoom }}
                    />
                  );
                })}

              {/* grid */}
              {showGrid && (
                <div
                  className="pointer-events-none absolute inset-0"
                  style={{
                    backgroundImage:
                      "linear-gradient(to right, rgba(15,108,189,0.16) 1px, transparent 1px), linear-gradient(to bottom, rgba(15,108,189,0.16) 1px, transparent 1px)",
                    backgroundSize: `${gridSize * zoom}px ${gridSize * zoom}px`,
                  }}
                />
              )}

              {/* smart guides */}
              {guides.map((g, i) => (
                <div
                  key={i}
                  className="pointer-events-none absolute bg-[#e3008c]"
                  style={
                    g.orientation === "v"
                      ? { left: g.pos * zoom, top: 0, width: 1, height: "100%" }
                      : { top: g.pos * zoom, left: 0, height: 1, width: "100%" }
                  }
                />
              ))}
            </div>
          </div>
        </div>
      </div>
      {menu && <ContextMenu x={menu.x} y={menu.y} onClose={() => setMenu(null)} />}
    </div>
  );
}
