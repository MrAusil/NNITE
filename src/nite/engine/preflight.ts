import type { NiteDocument } from "../types";
import { pageDims } from "../store/editorStore";

/**
 * Pre-flight checker — inspects the serialized document (so it can validate
 * every page, not just the visible one) and reports print-readiness issues.
 */

export type PreflightSeverity = "error" | "warning" | "info";

export interface PreflightIssue {
  id: string;
  severity: PreflightSeverity;
  category: string;
  message: string;
  pageIndex: number;
  objectName?: string;
}

export interface PreflightOptions {
  /** effective print resolution used for the low-resolution image test */
  dpi: number;
  /** bleed in points */
  bleed: number;
  /** fonts considered available on the target machine */
  availableFonts: string[];
}

export const DEFAULT_PREFLIGHT: PreflightOptions = {
  dpi: 300,
  bleed: 9,
  availableFonts: [
    "Segoe UI",
    "Calibri",
    "Times New Roman",
    "Georgia",
    "Arial",
    "Courier New",
    "Verdana",
    "Cambria",
  ],
};

interface RawObject {
  type?: string;
  name?: string;
  left?: number;
  top?: number;
  width?: number;
  height?: number;
  scaleX?: number;
  scaleY?: number;
  visible?: boolean;
  locked?: boolean;
  fontFamily?: string;
  fontSize?: number;
  text?: string;
  src?: string;
  objects?: RawObject[];
  nite?: { frameHeight?: number; type?: string };
}

const flatten = (objects: RawObject[] = []): RawObject[] =>
  objects.flatMap((o) => [o, ...flatten(o.objects)]);

let seq = 0;
const issue = (
  severity: PreflightSeverity,
  category: string,
  message: string,
  pageIndex: number,
  objectName?: string,
): PreflightIssue => ({
  id: `pf_${seq++}`,
  severity,
  category,
  message,
  pageIndex,
  objectName,
});

export function runPreflight(
  doc: NiteDocument,
  options: Partial<PreflightOptions> = {},
): PreflightIssue[] {
  const opts = { ...DEFAULT_PREFLIGHT, ...options };
  const { w: pageW, h: pageH } = pageDims(doc);
  const issues: PreflightIssue[] = [];
  seq = 0;

  doc.pages.forEach((page, pageIndex) => {
    const json = page.json as { objects?: RawObject[] } | undefined;
    const objects = flatten(json?.objects ?? []);
    if (!objects.length) {
      issues.push(issue("info", "Content", `${page.name} is empty`, pageIndex));
    }

    objects.forEach((o) => {
      const name = o.name ?? o.type ?? "object";
      const w = (o.width ?? 0) * (o.scaleX ?? 1);
      const h = (o.height ?? 0) * (o.scaleY ?? 1);
      const left = o.left ?? 0;
      const top = o.top ?? 0;

      if (o.visible === false) {
        issues.push(issue("info", "Hidden layers", `“${name}” is hidden and will not print`, pageIndex, name));
      }
      if (o.locked) {
        issues.push(issue("info", "Locked objects", `“${name}” is locked`, pageIndex, name));
      }

      if (o.type === "image" || o.type === "Image") {
        if (!o.src) {
          issues.push(issue("error", "Missing images", `“${name}” has no linked source`, pageIndex, name));
        } else {
          const natural = o.width ?? 0;
          const effectiveDpi = w > 0 ? (natural / w) * 72 : 0;
          if (effectiveDpi > 0 && effectiveDpi < opts.dpi * 0.6) {
            issues.push(
              issue(
                "warning",
                "Low resolution",
                `“${name}” prints at ~${Math.round(effectiveDpi)} DPI (target ${opts.dpi} DPI)`,
                pageIndex,
                name,
              ),
            );
          }
          if (o.src.startsWith("http:")) {
            issues.push(
              issue("warning", "Unsupported assets", `“${name}” links to an insecure remote URL`, pageIndex, name),
            );
          }
        }
      }

      if (o.fontFamily && !opts.availableFonts.includes(o.fontFamily)) {
        issues.push(
          issue("error", "Missing fonts", `“${o.fontFamily}” used by “${name}” is not installed`, pageIndex, name),
        );
      }

      if (o.type === "textbox" && o.nite?.frameHeight && h > o.nite.frameHeight + 0.5) {
        issues.push(issue("error", "Overflow text", `“${name}” overflows its text frame`, pageIndex, name));
      }

      const outside = left + w < 0 || top + h < 0 || left > pageW || top > pageH;
      const inBleed =
        !outside &&
        (left < -0.5 || top < -0.5 || left + w > pageW + 0.5 || top + h > pageH + 0.5);
      if (outside) {
        issues.push(issue("warning", "Outside page", `“${name}” sits completely off the page`, pageIndex, name));
      } else if (inBleed) {
        const withinBleed =
          left >= -opts.bleed && top >= -opts.bleed && left + w <= pageW + opts.bleed && top + h <= pageH + opts.bleed;
        issues.push(
          issue(
            withinBleed ? "info" : "warning",
            "Bleed",
            withinBleed
              ? `“${name}” extends into the bleed area`
              : `“${name}” extends past the bleed allowance`,
            pageIndex,
            name,
          ),
        );
      }

      if (o.type === "textbox" && (o.fontSize ?? 12) < 6) {
        issues.push(issue("warning", "Typography", `“${name}” uses a font size below 6 pt`, pageIndex, name));
      }
    });
  });

  return issues;
}

export const summarise = (issues: PreflightIssue[]) => ({
  errors: issues.filter((i) => i.severity === "error").length,
  warnings: issues.filter((i) => i.severity === "warning").length,
  infos: issues.filter((i) => i.severity === "info").length,
});
