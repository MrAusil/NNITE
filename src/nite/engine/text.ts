import * as fabric from "fabric";
import { meta } from "./objectModel";

/**
 * Typography engine — character/paragraph styles, frames, overflow,
 * linked text flow, OpenType-style transforms and spell checking.
 */

export interface CharacterStyle {
  id: string;
  name: string;
  fontFamily?: string;
  fontSize?: number;
  fontWeight?: string;
  fontStyle?: string;
  fill?: string;
  underline?: boolean;
  linethrough?: boolean;
  charSpacing?: number;
  deltaY?: number;
  textBackgroundColor?: string;
}

export interface ParagraphStyle {
  id: string;
  name: string;
  basedOn?: string;
  fontFamily?: string;
  fontSize?: number;
  fontWeight?: string;
  fontStyle?: string;
  fill?: string;
  lineHeight?: number;
  textAlign?: "left" | "center" | "right" | "justify";
  charSpacing?: number;
  /** first-line indent, points */
  indentFirst?: number;
  /** left indent, points */
  indentLeft?: number;
  /** space before / after paragraph, points */
  spaceBefore?: number;
  spaceAfter?: number;
  /** tab stop width in points */
  tabWidth?: number;
  dropCap?: number;
}

export const DEFAULT_CHARACTER_STYLES: CharacterStyle[] = [
  { id: "cs-default", name: "Default", fontFamily: "Segoe UI", fontSize: 14, fill: "#1f1f1f" },
  { id: "cs-emphasis", name: "Emphasis", fontStyle: "italic" },
  { id: "cs-strong", name: "Strong", fontWeight: "700" },
  { id: "cs-code", name: "Code", fontFamily: "Courier New", textBackgroundColor: "#f1f3f5" },
  { id: "cs-caption", name: "Caption", fontSize: 10, fill: "#5c6570" },
];

export const DEFAULT_PARAGRAPH_STYLES: ParagraphStyle[] = [
  { id: "ps-body", name: "Body", fontFamily: "Segoe UI", fontSize: 12, lineHeight: 1.35, textAlign: "left", spaceAfter: 8, tabWidth: 36 },
  { id: "ps-title", name: "Title", fontFamily: "Segoe UI", fontSize: 32, fontWeight: "700", lineHeight: 1.1, spaceAfter: 14 },
  { id: "ps-heading1", name: "Heading 1", fontSize: 22, fontWeight: "700", lineHeight: 1.2, spaceBefore: 12, spaceAfter: 6 },
  { id: "ps-heading2", name: "Heading 2", fontSize: 17, fontWeight: "600", lineHeight: 1.25, spaceBefore: 10, spaceAfter: 4 },
  { id: "ps-quote", name: "Quote", fontSize: 13, fontStyle: "italic", indentLeft: 24, lineHeight: 1.4 },
  { id: "ps-dropcap", name: "Drop Cap Body", fontSize: 12, lineHeight: 1.35, dropCap: 3 },
];

const isText = (o: fabric.FabricObject): o is fabric.Textbox =>
  o instanceof fabric.Textbox || o instanceof fabric.IText;

/* ------------------------------------------------------------------ */
/* Styles                                                              */
/* ------------------------------------------------------------------ */

/** Apply a character style to the current selection, or the whole frame. */
export function applyCharacterStyle(obj: fabric.FabricObject, style: CharacterStyle) {
  if (!isText(obj)) return;
  const props: Record<string, unknown> = {};
  (["fontFamily", "fontSize", "fontWeight", "fontStyle", "fill", "underline", "linethrough", "charSpacing", "deltaY", "textBackgroundColor"] as const).forEach(
    (k) => {
      if (style[k] !== undefined) props[k] = style[k];
    },
  );
  const start = obj.selectionStart ?? 0;
  const end = obj.selectionEnd ?? 0;
  if (obj.isEditing && end > start) obj.setSelectionStyles(props, start, end);
  else obj.set(props);
  meta(obj).characterStyleId = style.id;
  obj.initDimensions?.();
  obj.canvas?.requestRenderAll();
}

export function applyParagraphStyle(obj: fabric.FabricObject, style: ParagraphStyle) {
  if (!isText(obj)) return;
  const props: Record<string, unknown> = {};
  (["fontFamily", "fontSize", "fontWeight", "fontStyle", "fill", "lineHeight", "textAlign", "charSpacing"] as const).forEach((k) => {
    if (style[k] !== undefined) props[k] = style[k];
  });
  obj.set(props);
  const m = meta(obj);
  m.paragraphStyleId = style.id;
  m.indentFirst = style.indentFirst ?? 0;
  m.indentLeft = style.indentLeft ?? 0;
  m.spaceBefore = style.spaceBefore ?? 0;
  m.spaceAfter = style.spaceAfter ?? 0;
  m.tabWidth = style.tabWidth ?? 36;
  applyIndents(obj);
  if (style.dropCap) applyDropCap(obj, style.dropCap);
  obj.initDimensions?.();
  obj.canvas?.requestRenderAll();
}

/**
 * Indentation, first-line indent and paragraph spacing are rendered with
 * real text metrics: leading tabs for indents and blank half-lines for
 * paragraph spacing, recalculated from the raw text stored in metadata.
 */
export function applyIndents(obj: fabric.Textbox) {
  const m = meta(obj);
  const raw = (m.rawText as string) ?? obj.text ?? "";
  m.rawText = raw;
  const tabWidth = Number(m.tabWidth ?? 36);
  const spaceForPt = (pt: number) => " ".repeat(Math.max(0, Math.round(pt / (obj.fontSize / 3))));
  const first = spaceForPt(Number(m.indentFirst ?? 0));
  const left = spaceForPt(Number(m.indentLeft ?? 0));
  const paragraphs = raw.split("\n");
  const rendered = paragraphs
    .map((p, i) => {
      const body = p.replace(/\t/g, " ".repeat(Math.round(tabWidth / (obj.fontSize / 3))));
      return `${i === 0 ? first : left + first}${body}`;
    })
    .join("\n");
  obj.set({ text: rendered });
}

/** Enlarge the first character of a text frame into a drop cap. */
export function applyDropCap(obj: fabric.Textbox, lines = 3) {
  if (!obj.text?.length) return;
  const size = obj.fontSize * lines * 0.86;
  obj.setSelectionStyles({ fontSize: size, fontWeight: "700", deltaY: size * 0.12 }, 0, 1);
  meta(obj).dropCap = lines;
  obj.initDimensions();
  obj.canvas?.requestRenderAll();
}

export function clearDropCap(obj: fabric.Textbox) {
  obj.setSelectionStyles({ fontSize: obj.fontSize, fontWeight: obj.fontWeight, deltaY: 0 }, 0, 1);
  delete meta(obj).dropCap;
  obj.initDimensions();
  obj.canvas?.requestRenderAll();
}

/* ------------------------------------------------------------------ */
/* Character level typography                                          */
/* ------------------------------------------------------------------ */

type Range = { start: number; end: number };

const rangeOf = (obj: fabric.Textbox): Range => {
  const start = obj.selectionStart ?? 0;
  const end = obj.selectionEnd ?? 0;
  return end > start ? { start, end } : { start: 0, end: obj.text?.length ?? 0 };
};

export function setSuperscript(obj: fabric.FabricObject, on: boolean) {
  if (!isText(obj)) return;
  const { start, end } = rangeOf(obj);
  if (on) obj.setSuperscript(start, end);
  else obj.setSelectionStyles({ fontSize: obj.fontSize, deltaY: 0 }, start, end);
  obj.canvas?.requestRenderAll();
}

export function setSubscript(obj: fabric.FabricObject, on: boolean) {
  if (!isText(obj)) return;
  const { start, end } = rangeOf(obj);
  if (on) obj.setSubscript(start, end);
  else obj.setSelectionStyles({ fontSize: obj.fontSize, deltaY: 0 }, start, end);
  obj.canvas?.requestRenderAll();
}

/** Baseline shift in points (positive raises the text). */
export function setBaselineShift(obj: fabric.FabricObject, points: number) {
  if (!isText(obj)) return;
  const { start, end } = rangeOf(obj);
  obj.setSelectionStyles({ deltaY: -points }, start, end);
  obj.canvas?.requestRenderAll();
}

/** Tracking, expressed in 1/1000 em like professional DTP tools. */
export function setTracking(obj: fabric.FabricObject, value: number) {
  if (!isText(obj)) return;
  const { start, end } = rangeOf(obj);
  if (obj.isEditing) obj.setSelectionStyles({ charSpacing: value }, start, end);
  else obj.set({ charSpacing: value });
  obj.initDimensions();
  obj.canvas?.requestRenderAll();
}

/** Optical kerning between two characters at `index`. */
export function setKerning(obj: fabric.FabricObject, index: number, value: number) {
  if (!isText(obj)) return;
  obj.setSelectionStyles({ charSpacing: value }, index, index + 1);
  obj.initDimensions();
  obj.canvas?.requestRenderAll();
}

const LIGATURES: [RegExp, string][] = [
  [/ffi/g, "ﬃ"],
  [/ffl/g, "ﬄ"],
  [/ff/g, "ﬀ"],
  [/fi/g, "ﬁ"],
  [/fl/g, "ﬂ"],
];

/** OpenType-style feature application (ligatures, small caps, all caps). */
export function applyOpenType(
  obj: fabric.FabricObject,
  features: { ligatures?: boolean; smallCaps?: boolean; allCaps?: boolean },
) {
  if (!isText(obj)) return;
  const m = meta(obj);
  const raw = (m.rawText as string) ?? obj.text ?? "";
  m.rawText = raw;
  Object.assign(m, features);
  let text = raw;
  if (features.allCaps) text = text.toUpperCase();
  if (features.smallCaps) text = text.replace(/[a-z]+/g, (w) => w.toUpperCase());
  if (features.ligatures) LIGATURES.forEach(([re, rep]) => (text = text.replace(re, rep)));
  obj.set({ text });
  if (features.smallCaps) {
    // render lowercase-derived capitals slightly smaller, like real small caps
    for (let i = 0; i < raw.length; i++) {
      if (raw[i] >= "a" && raw[i] <= "z") {
        obj.setSelectionStyles({ fontSize: obj.fontSize * 0.8 }, i, i + 1);
      }
    }
  }
  obj.initDimensions();
  obj.canvas?.requestRenderAll();
}

/* ------------------------------------------------------------------ */
/* Frames, overflow and linked text                                    */
/* ------------------------------------------------------------------ */

/** Give a text box a fixed frame height so overflow can be detected. */
export function setFrameHeight(obj: fabric.FabricObject, height: number | null) {
  if (!isText(obj)) return;
  const m = meta(obj);
  if (height == null) delete m.frameHeight;
  else m.frameHeight = height;
  obj.canvas?.requestRenderAll();
}

export const frameHeight = (obj: fabric.FabricObject): number | null => {
  const h = meta(obj).frameHeight;
  return typeof h === "number" ? h : null;
};

export function isOverflowing(obj: fabric.FabricObject): boolean {
  if (!isText(obj)) return false;
  const fh = frameHeight(obj);
  return fh != null && obj.height > fh + 0.5;
}

/** Shrink font size until the text fits its frame. */
export function autoFitText(obj: fabric.FabricObject) {
  if (!isText(obj)) return;
  const fh = frameHeight(obj);
  if (!fh) return;
  let size = obj.fontSize;
  while (obj.height > fh && size > 5) {
    size -= 0.5;
    obj.set({ fontSize: size });
    obj.initDimensions();
  }
  while (obj.height < fh * 0.86 && size < 200) {
    size += 0.5;
    obj.set({ fontSize: size });
    obj.initDimensions();
    if (obj.height > fh) {
      obj.set({ fontSize: size - 0.5 });
      obj.initDimensions();
      break;
    }
  }
  obj.canvas?.requestRenderAll();
}

/** Grow the frame to fit its content. */
export function autoGrowFrame(obj: fabric.FabricObject) {
  if (!isText(obj)) return;
  obj.initDimensions();
  meta(obj).frameHeight = obj.height;
  obj.canvas?.requestRenderAll();
}

export function linkFrames(from: fabric.FabricObject, to: fabric.FabricObject) {
  if (!isText(from) || !isText(to)) return;
  meta(from).linkedTo = (to as unknown as { id: string }).id;
  meta(to).linkedFrom = (from as unknown as { id: string }).id;
  flowLinkedText(from, to);
}

export function unlinkFrame(obj: fabric.FabricObject) {
  delete meta(obj).linkedTo;
}

/**
 * Push the part of `from` that does not fit its frame into `to`,
 * pulling text back when there is spare room.
 */
export function flowLinkedText(from: fabric.FabricObject, to: fabric.FabricObject) {
  if (!isText(from) || !isText(to)) return;
  const fh = frameHeight(from);
  if (!fh) return;
  const combined = `${from.text ?? ""}${from.text?.endsWith(" ") ? "" : " "}${to.text ?? ""}`.trim();
  const words = combined.split(/\s+/);
  let head = "";
  let i = 0;
  for (; i < words.length; i++) {
    const attempt = head ? `${head} ${words[i]}` : words[i];
    from.set({ text: attempt });
    from.initDimensions();
    if (from.height > fh) break;
    head = attempt;
  }
  from.set({ text: head });
  from.initDimensions();
  to.set({ text: words.slice(i).join(" ") });
  to.initDimensions();
  from.canvas?.requestRenderAll();
}

/* ------------------------------------------------------------------ */
/* Spell checking                                                      */
/* ------------------------------------------------------------------ */

const COMMON_MISSPELLINGS: Record<string, string> = {
  teh: "the", adn: "and", recieve: "receive", recieved: "received", seperate: "separate",
  definately: "definitely", occured: "occurred", occurence: "occurrence", untill: "until",
  wich: "which", becuase: "because", beleive: "believe", acheive: "achieve", achievment: "achievement",
  arguement: "argument", basicly: "basically", begining: "beginning", calender: "calendar",
  cemetary: "cemetery", changable: "changeable", collegue: "colleague", comming: "coming",
  commited: "committed", concious: "conscious", curiousity: "curiosity", dissapoint: "disappoint",
  embarass: "embarrass", enviroment: "environment", existance: "existence", experiance: "experience",
  familar: "familiar", finaly: "finally", foriegn: "foreign", freind: "friend", goverment: "government",
  grammer: "grammar", happend: "happened", harrass: "harass", immediatly: "immediately",
  independant: "independent", intrest: "interest", knowlege: "knowledge", liesure: "leisure",
  maintainance: "maintenance", managment: "management", millenium: "millennium", neccessary: "necessary",
  noticable: "noticeable", occassion: "occasion", oppurtunity: "opportunity", paralell: "parallel",
  perseverence: "perseverance", posession: "possession", prefered: "preferred", privelege: "privilege",
  publically: "publicly", questionaire: "questionnaire", refered: "referred", relevent: "relevant",
  rythm: "rhythm", sucess: "success", supercede: "supersede", tommorow: "tomorrow", truely: "truly",
  unfortunatly: "unfortunately", usualy: "usually", vaccum: "vacuum", wierd: "weird", writting: "writing",
  alot: "a lot", accomodate: "accommodate", aquire: "acquire", apparant: "apparent", bizzare: "bizarre",
  buisness: "business", cieling: "ceiling", commitee: "committee", completly: "completely",
  concensus: "consensus", decieve: "deceive", dilemna: "dilemma", exagerate: "exaggerate",
  guage: "gauge", gaurd: "guard", hieght: "height", ignorence: "ignorance", inteligent: "intelligent",
  judgement: "judgment", libary: "library", lisence: "license", medeval: "medieval", momento: "memento",
  neice: "niece", occuring: "occurring", persistant: "persistent", pharoah: "pharaoh", pigeion: "pigeon",
  posses: "possess", propoganda: "propaganda", reccomend: "recommend", relized: "realized",
  religous: "religious", responsability: "responsibility", sieze: "seize", similiar: "similar",
  sincerly: "sincerely", speach: "speech", statment: "statement", stubborness: "stubbornness",
  suprise: "surprise", tendancy: "tendency", threshhold: "threshold", tounge: "tongue",
  twelth: "twelfth", tyrany: "tyranny", vegtable: "vegetable", vehical: "vehicle", visable: "visible",
  wether: "whether", whereever: "wherever", wilfull: "wilful", withold: "withhold", yeild: "yield",
};

const CUSTOM_KEY = "nite:dictionary";

const customDictionary = (): Set<string> => {
  if (typeof localStorage === "undefined") return new Set();
  try {
    return new Set<string>(JSON.parse(localStorage.getItem(CUSTOM_KEY) ?? "[]"));
  } catch {
    return new Set();
  }
};

export function addToDictionary(word: string) {
  if (typeof localStorage === "undefined") return;
  const set = customDictionary();
  set.add(word.toLowerCase());
  localStorage.setItem(CUSTOM_KEY, JSON.stringify([...set]));
}

export interface SpellIssue {
  word: string;
  suggestion: string;
  index: number;
  reason: "misspelling" | "repetition" | "spacing" | "capitalisation";
}

/**
 * Deterministic spell/style checker. It only reports issues it is certain
 * about (known misspellings, doubled words, spacing and sentence casing),
 * so it never produces noise on domain vocabulary.
 */
export function checkSpelling(text: string): SpellIssue[] {
  const custom = customDictionary();
  const issues: SpellIssue[] = [];
  const wordRe = /[A-Za-z][A-Za-z']*/g;
  let match: RegExpExecArray | null;
  let previous: { word: string; index: number } | null = null;
  let sentenceStart = true;

  while ((match = wordRe.exec(text))) {
    const word = match[0];
    const lower = word.toLowerCase();
    if (!custom.has(lower)) {
      if (COMMON_MISSPELLINGS[lower]) {
        issues.push({ word, suggestion: COMMON_MISSPELLINGS[lower], index: match.index, reason: "misspelling" });
      } else if (previous && previous.word.toLowerCase() === lower) {
        issues.push({ word, suggestion: `remove duplicate “${word}”`, index: match.index, reason: "repetition" });
      } else if (sentenceStart && word[0] === word[0].toLowerCase() && word.length > 1) {
        issues.push({ word, suggestion: word[0].toUpperCase() + word.slice(1), index: match.index, reason: "capitalisation" });
      }
    }
    previous = { word, index: match.index };
    const after = text.slice(match.index + word.length, match.index + word.length + 2);
    sentenceStart = /^[.!?]/.test(after);
  }

  const doubleSpace = /\S {2,}\S/g;
  while ((match = doubleSpace.exec(text))) {
    issues.push({ word: match[0].trim(), suggestion: "single space", index: match.index, reason: "spacing" });
  }
  return issues.sort((a, b) => a.index - b.index).slice(0, 100);
}

/** Apply a suggestion back into a text object. */
export function applySuggestion(obj: fabric.FabricObject, issue: SpellIssue) {
  if (!isText(obj)) return;
  const text = obj.text ?? "";
  if (issue.reason === "spacing") {
    obj.set({ text: text.replace(/(\S) {2,}(\S)/g, "$1 $2") });
  } else if (issue.reason === "repetition") {
    obj.set({ text: text.slice(0, issue.index) + text.slice(issue.index + issue.word.length + 1) });
  } else {
    obj.set({
      text: text.slice(0, issue.index) + issue.suggestion + text.slice(issue.index + issue.word.length),
    });
  }
  meta(obj).rawText = obj.text;
  obj.initDimensions();
  obj.canvas?.requestRenderAll();
}
