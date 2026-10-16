import * as fabric from "fabric";
import { meta } from "./objectModel";

/**
 * Image engine — adjustments, framing/fitting, masking, corner rounding
 * and non-destructive replacement.
 */

export interface ImageAdjustments {
  brightness: number; // -1 … 1
  contrast: number; // -1 … 1
  saturation: number; // -1 … 1
  hue: number; // -1 … 1 (rotation)
  blur: number; // 0 … 1
  tint: string | null;
  tintOpacity: number; // 0 … 1
}

export const DEFAULT_ADJUSTMENTS: ImageAdjustments = {
  brightness: 0,
  contrast: 0,
  saturation: 0,
  hue: 0,
  blur: 0,
  tint: null,
  tintOpacity: 0.35,
};

export const isImage = (o: fabric.FabricObject | null): o is fabric.FabricImage =>
  o instanceof fabric.FabricImage;

export function adjustmentsOf(img: fabric.FabricImage): ImageAdjustments {
  return { ...DEFAULT_ADJUSTMENTS, ...((meta(img).adjust as Partial<ImageAdjustments>) ?? {}) };
}

export function applyAdjustments(img: fabric.FabricImage, patch: Partial<ImageAdjustments>) {
  const next = { ...adjustmentsOf(img), ...patch };
  meta(img).adjust = next;
  const filters: NonNullable<fabric.FabricImage["filters"]> = [];
  if (next.brightness) filters.push(new fabric.filters.Brightness({ brightness: next.brightness }));
  if (next.contrast) filters.push(new fabric.filters.Contrast({ contrast: next.contrast }));
  if (next.saturation) filters.push(new fabric.filters.Saturation({ saturation: next.saturation }));
  if (next.hue) filters.push(new fabric.filters.HueRotation({ rotation: next.hue }));
  if (next.blur) filters.push(new fabric.filters.Blur({ blur: next.blur }));
  if (next.tint) {
    filters.push(
      new fabric.filters.BlendColor({ color: next.tint, mode: "tint", alpha: next.tintOpacity }),
    );
  }
  img.filters = filters;
  img.applyFilters();
  img.canvas?.requestRenderAll();
}

export function resetAdjustments(img: fabric.FabricImage) {
  meta(img).adjust = { ...DEFAULT_ADJUSTMENTS };
  img.filters = [];
  img.applyFilters();
  img.canvas?.requestRenderAll();
}

/* ------------------------------------------------------------------ */
/* Frames and fitting                                                  */
/* ------------------------------------------------------------------ */

export type FitMode = "fit" | "fill" | "stretch" | "original";

/** The frame an image is placed into (defaults to its current scaled box). */
export function frameOf(img: fabric.FabricImage): { w: number; h: number } {
  const f = meta(img).frame as { w: number; h: number } | undefined;
  return f ?? { w: img.getScaledWidth(), h: img.getScaledHeight() };
}

export function setFrame(img: fabric.FabricImage, w: number, h: number, mode: FitMode = "fill") {
  meta(img).frame = { w, h };
  fitImage(img, mode);
}

/** Fit the bitmap inside its frame using the requested strategy. */
export function fitImage(img: fabric.FabricImage, mode: FitMode) {
  const frame = frameOf(img);
  const natural = { w: img.getElement().width as number, h: img.getElement().height as number };
  meta(img).fit = mode;

  // reset any previous crop so every mode computes from the full bitmap
  img.set({ cropX: 0, cropY: 0, width: natural.w, height: natural.h });

  if (mode === "original") {
    img.set({ scaleX: 1, scaleY: 1 });
    meta(img).frame = { w: natural.w, h: natural.h };
  } else if (mode === "stretch") {
    img.set({ scaleX: frame.w / natural.w, scaleY: frame.h / natural.h });
  } else if (mode === "fit") {
    const s = Math.min(frame.w / natural.w, frame.h / natural.h);
    img.set({ scaleX: s, scaleY: s });
  } else {
    // fill — scale to cover, then crop the overflow centred
    const s = Math.max(frame.w / natural.w, frame.h / natural.h);
    const cropW = Math.min(natural.w, frame.w / s);
    const cropH = Math.min(natural.h, frame.h / s);
    img.set({
      scaleX: s,
      scaleY: s,
      cropX: (natural.w - cropW) / 2,
      cropY: (natural.h - cropH) / 2,
      width: cropW,
      height: cropH,
    });
  }
  applyCornerRadius(img, Number(meta(img).cornerRadius ?? 0));
  img.setCoords();
  img.canvas?.requestRenderAll();
}

/**
 * Smart crop: keeps the most detailed region of the image (highest local
 * contrast) inside the target aspect ratio instead of cropping centred.
 */
export function smartCrop(img: fabric.FabricImage, ratio: number) {
  const el = img.getElement() as HTMLImageElement;
  const nw = el.width as number;
  const nh = el.height as number;
  let cropW = nw;
  let cropH = nw / ratio;
  if (cropH > nh) {
    cropH = nh;
    cropW = nh * ratio;
  }

  const probe = document.createElement("canvas");
  const size = 64;
  probe.width = size;
  probe.height = size;
  const ctx = probe.getContext("2d", { willReadFrequently: true });
  let bestX = (nw - cropW) / 2;
  let bestY = (nh - cropH) / 2;

  if (ctx) {
    try {
      ctx.drawImage(el, 0, 0, size, size);
      const data = ctx.getImageData(0, 0, size, size).data;
      const energy = (x0: number, y0: number, x1: number, y1: number) => {
        let sum = 0;
        for (let y = Math.max(1, y0); y < Math.min(size - 1, y1); y++) {
          for (let x = Math.max(1, x0); x < Math.min(size - 1, x1); x++) {
            const i = (y * size + x) * 4;
            const r = data[i] - data[i + 4];
            const g = data[i + 1] - data[i + 5];
            const b = data[i + 2] - data[i + 6];
            sum += Math.abs(r) + Math.abs(g) + Math.abs(b);
          }
        }
        return sum;
      };
      const stepsX = Math.max(1, Math.round((nw - cropW) / 16));
      const stepsY = Math.max(1, Math.round((nh - cropH) / 16));
      let best = -1;
      for (let sy = 0; sy <= 16; sy++) {
        for (let sx = 0; sx <= 16; sx++) {
          const x = (sx / 16) * (nw - cropW);
          const y = (sy / 16) * (nh - cropH);
          const e = energy(
            Math.round((x / nw) * size),
            Math.round((y / nh) * size),
            Math.round(((x + cropW) / nw) * size),
            Math.round(((y + cropH) / nh) * size),
          );
          if (e > best) {
            best = e;
            bestX = x;
            bestY = y;
          }
          if (stepsX === 0 && stepsY === 0) break;
        }
      }
    } catch {
      /* tainted canvas — fall back to a centred crop */
    }
  }

  img.set({ cropX: bestX, cropY: bestY, width: cropW, height: cropH });
  img.setCoords();
  img.canvas?.requestRenderAll();
}

/** Rounded corners implemented as a real clip path so exports match. */
export function applyCornerRadius(img: fabric.FabricImage, radius: number) {
  meta(img).cornerRadius = radius;
  if (radius <= 0) {
    img.clipPath = undefined;
  } else {
    img.clipPath = new fabric.Rect({
      width: img.width,
      height: img.height,
      rx: radius,
      ry: radius,
      originX: "center",
      originY: "center",
    });
  }
  img.canvas?.requestRenderAll();
}

export type MaskShape = "none" | "circle" | "rounded" | "star" | "hexagon";

/** Non-destructive vector mask. */
export function applyMask(img: fabric.FabricImage, shape: MaskShape) {
  meta(img).mask = shape;
  const w = img.width;
  const h = img.height;
  const common = { originX: "center", originY: "center" } as const;
  switch (shape) {
    case "none":
      img.clipPath = undefined;
      break;
    case "circle":
      img.clipPath = new fabric.Ellipse({ rx: w / 2, ry: h / 2, ...common });
      break;
    case "rounded":
      img.clipPath = new fabric.Rect({ width: w, height: h, rx: Math.min(w, h) * 0.12, ry: Math.min(w, h) * 0.12, ...common });
      break;
    case "star": {
      const pts = Array.from({ length: 10 }, (_, i) => {
        const r = (i % 2 === 0 ? 0.5 : 0.22) * Math.min(w, h);
        const a = (Math.PI / 5) * i - Math.PI / 2;
        return { x: Math.cos(a) * r, y: Math.sin(a) * r };
      });
      img.clipPath = new fabric.Polygon(pts, common);
      break;
    }
    case "hexagon": {
      const pts = Array.from({ length: 6 }, (_, i) => {
        const a = (Math.PI / 3) * i - Math.PI / 2;
        return { x: Math.cos(a) * (w / 2), y: Math.sin(a) * (h / 2) };
      });
      img.clipPath = new fabric.Polygon(pts, common);
      break;
    }
  }
  img.canvas?.requestRenderAll();
}

/** Swap the bitmap while keeping frame, adjustments, mask and transform. */
export async function replaceImage(img: fabric.FabricImage, url: string) {
  const next = await fabric.FabricImage.fromURL(url, { crossOrigin: "anonymous" });
  const frame = frameOf(img);
  img.setElement(next.getElement());
  img.set({ cropX: 0, cropY: 0, width: next.width, height: next.height });
  setFrame(img, frame.w, frame.h, (meta(img).fit as FitMode) ?? "fill");
  applyAdjustments(img, adjustmentsOf(img));
  applyMask(img, (meta(img).mask as MaskShape) ?? "none");
  img.canvas?.requestRenderAll();
}

export function setAspectLocked(img: fabric.FabricObject, locked: boolean) {
  img.set({ lockUniScaling: locked });
  meta(img).aspectLocked = locked;
}
