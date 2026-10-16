import type { PageSize, TemplateDef } from "../types";
import { PAGE_SIZES } from "../types";

type Spec = Record<string, unknown>;

const size = (n: string): PageSize => PAGE_SIZES.find((s) => s.name === n)!;

const text = (
  content: string,
  left: number,
  top: number,
  width: number,
  o: Spec = {},
): Spec => ({
  kind: "text",
  text: content,
  left,
  top,
  width,
  fontSize: 12,
  fontFamily: "Segoe UI",
  fill: "#1f1f1f",
  ...o,
});

const rect = (left: number, top: number, width: number, height: number, o: Spec = {}): Spec => ({
  kind: "rect",
  left,
  top,
  width,
  height,
  fill: "#000000",
  ...o,
});

const line = (x1: number, y1: number, x2: number, y2: number, o: Spec = {}): Spec => ({
  kind: "line",
  points: [x1, y1, x2, y2],
  stroke: "#1f1f1f",
  strokeWidth: 1,
  ...o,
});

const circle = (left: number, top: number, radius: number, o: Spec = {}): Spec => ({
  kind: "circle",
  left,
  top,
  radius,
  fill: "#000000",
  ...o,
});

const bullets = (items: string[], left: number, top: number, width: number, o: Spec = {}) =>
  text(items.map((i) => `•  ${i}`).join("\n"), left, top, width, {
    fontSize: 11,
    lineHeight: 1.5,
    fill: "#3a3a3a",
    ...o,
  });

/* ------------------------------------------------------------------ */
/* Archetypes                                                          */
/* ------------------------------------------------------------------ */

const resumeClassic = (w: number, h: number, a: string): Spec[] => [
  text("ALEX MORGAN", 56, 56, w - 112, {
    fontSize: 30,
    fontWeight: "700",
    charSpacing: 120,
    fill: a,
  }),
  text("Computer Science Undergraduate  ·  Bengaluru, India", 56, 96, w - 112, {
    fontSize: 11,
    fill: "#5a5a5a",
  }),
  text("alex.morgan@email.com  ·  +91 98765 43210  ·  linkedin.com/in/alexmorgan", 56, 112, w - 112, {
    fontSize: 10,
    fill: "#5a5a5a",
  }),
  line(56, 136, w - 56, 136, { stroke: a, strokeWidth: 2 }),
  text("PROFILE", 56, 154, 200, { fontSize: 12, fontWeight: "700", charSpacing: 80, fill: a }),
  text(
    "Final-year CS student with hands-on experience building web applications, data pipelines and academic research tooling. Seeking a software engineering internship.",
    56,
    174,
    w - 112,
    { fontSize: 11, lineHeight: 1.5, fill: "#3a3a3a" },
  ),
  text("EDUCATION", 56, 240, 200, { fontSize: 12, fontWeight: "700", charSpacing: 80, fill: a }),
  text("B.Tech, Computer Science — National Institute of Technology", 56, 260, w - 112, {
    fontSize: 11,
    fontWeight: "600",
  }),
  text("2022 – 2026  ·  CGPA 8.9 / 10", 56, 276, w - 112, { fontSize: 10, fill: "#5a5a5a" }),
  text("EXPERIENCE", 56, 310, 200, { fontSize: 12, fontWeight: "700", charSpacing: 80, fill: a }),
  text("Software Engineering Intern — Northwind Labs", 56, 330, w - 112, {
    fontSize: 11,
    fontWeight: "600",
  }),
  text("Jun 2025 – Aug 2025", 56, 346, w - 112, { fontSize: 10, fill: "#5a5a5a" }),
  bullets(
    [
      "Built a React + TypeScript dashboard used by 40 internal staff.",
      "Cut report generation time by 62% with a batched export pipeline.",
      "Wrote unit tests raising module coverage from 34% to 88%.",
    ],
    56,
    364,
    w - 112,
  ),
  text("PROJECTS", 56, 436, 200, { fontSize: 12, fontWeight: "700", charSpacing: 80, fill: a }),
  bullets(
    [
      "NITE — desktop publishing app with a canvas engine and PDF export.",
      "CampusBus — live bus tracking PWA with offline caching.",
    ],
    56,
    456,
    w - 112,
  ),
  text("SKILLS", 56, 512, 200, { fontSize: 12, fontWeight: "700", charSpacing: 80, fill: a }),
  text(
    "TypeScript · React · Node.js · Python · PostgreSQL · Git · Figma · Docker",
    56,
    532,
    w - 112,
    { fontSize: 11, fill: "#3a3a3a" },
  ),
];

const resumeSidebar = (w: number, h: number, a: string): Spec[] => [
  rect(0, 0, 200, h, { fill: a }),
  circle(56, 48, 44, { fill: "#ffffff", opacity: 0.18 }),
  text("ALEX\nMORGAN", 28, 150, 150, {
    fontSize: 24,
    fontWeight: "700",
    fill: "#ffffff",
    lineHeight: 1.1,
  }),
  text("CONTACT", 28, 230, 150, { fontSize: 11, fontWeight: "700", fill: "#ffffff" }),
  text("alex.morgan@email.com\n+91 98765 43210\nBengaluru, India", 28, 248, 150, {
    fontSize: 10,
    fill: "#ffffff",
    lineHeight: 1.6,
    opacity: 0.9,
  }),
  text("SKILLS", 28, 320, 150, { fontSize: 11, fontWeight: "700", fill: "#ffffff" }),
  text("TypeScript\nReact\nPython\nPostgreSQL\nFigma", 28, 338, 150, {
    fontSize: 10,
    fill: "#ffffff",
    lineHeight: 1.7,
    opacity: 0.9,
  }),
  text("Profile", 232, 56, w - 288, { fontSize: 20, fontWeight: "700", fill: a }),
  text(
    "Computer science undergraduate focused on product engineering, design systems and developer tooling.",
    232,
    84,
    w - 288,
    { fontSize: 11, lineHeight: 1.5, fill: "#3a3a3a" },
  ),
  text("Experience", 232, 150, w - 288, { fontSize: 20, fontWeight: "700", fill: a }),
  text("Software Engineering Intern — Northwind Labs", 232, 180, w - 288, {
    fontSize: 11,
    fontWeight: "600",
  }),
  bullets(
    ["Shipped 12 production features across two quarters.", "Owned the internal component library."],
    232,
    198,
    w - 288,
  ),
  text("Education", 232, 270, w - 288, { fontSize: 20, fontWeight: "700", fill: a }),
  text("B.Tech Computer Science · NIT · 2022–2026 · CGPA 8.9", 232, 300, w - 288, {
    fontSize: 11,
    fill: "#3a3a3a",
  }),
];

const assignmentCover = (w: number, h: number, a: string): Spec[] => [
  rect(0, 0, w, 10, { fill: a }),
  text("SUBJECT ASSIGNMENT", 0, 150, w, {
    fontSize: 12,
    charSpacing: 300,
    textAlign: "center",
    fill: a,
    fontWeight: "600",
  }),
  text("Data Structures & Algorithms", 0, 186, w, {
    fontSize: 28,
    textAlign: "center",
    fontWeight: "700",
  }),
  text("Assignment No. 04 — Graph Traversal Techniques", 0, 226, w, {
    fontSize: 13,
    textAlign: "center",
    fill: "#5a5a5a",
  }),
  line(w / 2 - 60, 262, w / 2 + 60, 262, { stroke: a, strokeWidth: 2 }),
  text(
    "Submitted By\n\nName:  ____________________\nRoll No:  __________________\nClass / Section:  ___________\nSemester:  _________________",
    w / 2 - 190,
    330,
    170,
    { fontSize: 11, lineHeight: 1.9 },
  ),
  text(
    "Submitted To\n\nFaculty:  __________________\nDepartment:  ______________\nDate:  ____________________\nRemarks:  _________________",
    w / 2 + 20,
    330,
    170,
    { fontSize: 11, lineHeight: 1.9 },
  ),
  rect(56, h - 150, w - 112, 70, { fill: "transparent", stroke: a, strokeWidth: 1 }),
  text("Department of Computer Science & Engineering", 56, h - 128, w - 112, {
    fontSize: 12,
    textAlign: "center",
    fontWeight: "600",
  }),
  text("Academic Year 2025 – 2026", 56, h - 110, w - 112, {
    fontSize: 11,
    textAlign: "center",
    fill: "#5a5a5a",
  }),
];

const reportCover = (w: number, h: number, a: string): Spec[] => [
  rect(0, 0, w, 220, { fill: a }),
  text("PROJECT REPORT", 56, 96, w - 112, {
    fontSize: 12,
    charSpacing: 260,
    fill: "#ffffff",
    opacity: 0.85,
  }),
  text("Smart Campus Energy Monitoring System", 56, 124, w - 160, {
    fontSize: 26,
    fontWeight: "700",
    fill: "#ffffff",
    lineHeight: 1.15,
  }),
  text("Abstract", 56, 268, w - 112, { fontSize: 15, fontWeight: "700", fill: a }),
  text(
    "This report documents the design, implementation and evaluation of an IoT based energy monitoring platform deployed across four campus buildings. The system samples consumption at one minute resolution and surfaces anomalies to facility staff.",
    56,
    290,
    w - 112,
    { fontSize: 11, lineHeight: 1.6, fill: "#3a3a3a" },
  ),
  text("Contents", 56, 386, w - 112, { fontSize: 15, fontWeight: "700", fill: a }),
  text(
    "1.  Introduction ........................................................ 01\n2.  Literature Review ................................................ 04\n3.  System Architecture ............................................ 09\n4.  Implementation .................................................... 15\n5.  Results & Discussion ........................................... 22\n6.  Conclusion & Future Work ................................. 28",
    56,
    408,
    w - 112,
    { fontSize: 11, lineHeight: 2, fill: "#3a3a3a" },
  ),
  line(56, h - 96, w - 56, h - 96, { stroke: "#c9c9c9" }),
  text("Guided by Dr. R. Iyer  ·  Department of Electronics", 56, h - 84, w - 112, {
    fontSize: 10,
    fill: "#5a5a5a",
  }),
];

const researchPaper = (w: number, h: number, a: string): Spec[] => [
  text("A Comparative Study of Graph Partitioning Heuristics for Large Sparse Networks", 56, 60, w - 112, {
    fontSize: 19,
    fontWeight: "700",
    textAlign: "center",
    lineHeight: 1.25,
  }),
  text("A. Morgan¹, S. Rao¹, K. Fernandes²", 56, 122, w - 112, {
    fontSize: 11,
    textAlign: "center",
    fill: "#3a3a3a",
  }),
  text("¹Dept. of Computer Science  ²Dept. of Mathematics", 56, 140, w - 112, {
    fontSize: 9,
    textAlign: "center",
    fill: "#5a5a5a",
  }),
  line(56, 164, w - 56, 164, { stroke: a, strokeWidth: 1 }),
  text("Abstract", 56, 178, w - 112, { fontSize: 11, fontWeight: "700" }),
  text(
    "We evaluate five partitioning heuristics across nine real-world sparse graphs, measuring edge cut, balance and wall-clock time. Results show that a hybrid spectral-greedy approach reduces edge cut by 11.4% on average at comparable runtime.",
    56,
    194,
    w - 112,
    { fontSize: 10, lineHeight: 1.5, fill: "#3a3a3a" },
  ),
  text("Keywords: graph partitioning, sparse networks, spectral methods", 56, 254, w - 112, {
    fontSize: 9,
    fontStyle: "italic",
    fill: "#5a5a5a",
  }),
  text("1.  Introduction", 56, 284, (w - 128) / 2, { fontSize: 11, fontWeight: "700" }),
  text(
    "Partitioning large sparse graphs underpins parallel scientific computing, VLSI layout and distributed database sharding. Despite decades of study, practitioners lack consistent guidance on heuristic selection for graphs above ten million edges.\n\nThis paper contributes a reproducible benchmark harness and an empirical comparison under a fixed memory budget.",
    56,
    302,
    (w - 128) / 2,
    { fontSize: 10, lineHeight: 1.55, fill: "#3a3a3a", textAlign: "justify" },
  ),
  text("2.  Methodology", w / 2 + 8, 284, (w - 128) / 2, { fontSize: 11, fontWeight: "700" }),
  text(
    "All experiments ran on identical 16-core nodes with 64 GB RAM. Each heuristic was executed ten times per graph; we report the median. Edge cut is normalised against the METIS baseline to allow cross-graph comparison.",
    w / 2 + 8,
    302,
    (w - 128) / 2,
    { fontSize: 10, lineHeight: 1.55, fill: "#3a3a3a", textAlign: "justify" },
  ),
  line(56, h - 60, w - 56, h - 60, { stroke: "#d5d5d5" }),
  text("Preprint  ·  Page 1", 56, h - 52, w - 112, { fontSize: 9, textAlign: "center", fill: "#7a7a7a" }),
];

const poster = (w: number, h: number, a: string): Spec[] => [
  rect(0, 0, w, h, { fill: "#111318" }),
  circle(w - 180, -60, 180, { fill: a, opacity: 0.35 }),
  circle(-90, h - 220, 150, { fill: a, opacity: 0.25 }),
  text("TECH", 56, 120, w - 112, { fontSize: 76, fontWeight: "700", fill: "#ffffff", lineHeight: 1 }),
  text("FEST", 56, 196, w - 112, { fontSize: 76, fontWeight: "700", fill: a, lineHeight: 1 }),
  text("2 0 2 6", 56, 290, w - 112, { fontSize: 20, charSpacing: 400, fill: "#ffffff", opacity: 0.8 }),
  line(56, 330, w - 56, 330, { stroke: a, strokeWidth: 3 }),
  text(
    "HACKATHON  ·  ROBOTICS  ·  DESIGN SPRINT\nGUEST TALKS  ·  GAME JAM  ·  LIVE MUSIC",
    56,
    350,
    w - 112,
    { fontSize: 14, lineHeight: 1.7, fill: "#ffffff", opacity: 0.9 },
  ),
  text("14 – 16 MARCH", 56, h - 190, w - 112, { fontSize: 28, fontWeight: "700", fill: "#ffffff" }),
  text("Main Auditorium, NIT Campus", 56, h - 152, w - 112, {
    fontSize: 14,
    fill: "#ffffff",
    opacity: 0.75,
  }),
  rect(56, h - 110, 200, 44, { fill: a, rx: 4, ry: 4 }),
  text("REGISTER FREE", 56, h - 96, 200, {
    fontSize: 14,
    fontWeight: "700",
    textAlign: "center",
    fill: "#ffffff",
  }),
];

const flyer = (w: number, h: number, a: string): Spec[] => [
  rect(0, 0, w, 6, { fill: a }),
  rect(0, 0, w, 250, { fill: a, opacity: 0.08 }),
  text("Weekend", 56, 70, w - 112, { fontSize: 44, fontWeight: "700", fill: a, lineHeight: 1 }),
  text("Coding Bootcamp", 56, 118, w - 112, { fontSize: 44, fontWeight: "700", lineHeight: 1 }),
  text("Two days. Six workshops. Zero cost.", 56, 178, w - 112, { fontSize: 15, fill: "#4a4a4a" }),
  line(56, 268, w - 56, 268, { stroke: "#d9d9d9" }),
  bullets(
    [
      "Build and deploy your first web app",
      "Version control with Git and GitHub",
      "Interview preparation clinic",
      "Portfolio review with industry mentors",
    ],
    56,
    286,
    w - 112,
    { fontSize: 13, lineHeight: 1.9 },
  ),
  rect(56, h - 210, w - 112, 92, { fill: a, rx: 6, ry: 6 }),
  text("Saturday & Sunday  ·  9:00 AM", 76, h - 190, w - 152, {
    fontSize: 17,
    fontWeight: "700",
    fill: "#ffffff",
  }),
  text("Seminar Hall B  ·  Seats limited to 120", 76, h - 164, w - 152, {
    fontSize: 12,
    fill: "#ffffff",
    opacity: 0.9,
  }),
  text("Register: campus.edu/bootcamp", 56, h - 92, w - 112, { fontSize: 12, fill: "#4a4a4a" }),
];

const certificate = (w: number, h: number, a: string): Spec[] => [
  rect(18, 18, w - 36, h - 36, { fill: "transparent", stroke: a, strokeWidth: 3 }),
  rect(30, 30, w - 60, h - 60, { fill: "transparent", stroke: a, strokeWidth: 1, opacity: 0.6 }),
  text("CERTIFICATE", 0, 78, w, {
    fontSize: 38,
    fontWeight: "700",
    textAlign: "center",
    charSpacing: 200,
    fill: a,
  }),
  text("OF ACHIEVEMENT", 0, 126, w, {
    fontSize: 14,
    textAlign: "center",
    charSpacing: 420,
    fill: "#5a5a5a",
  }),
  text("This certificate is proudly presented to", 0, 172, w, {
    fontSize: 12,
    textAlign: "center",
    fill: "#5a5a5a",
  }),
  text("Alex Morgan", 0, 198, w, {
    fontSize: 40,
    textAlign: "center",
    fontStyle: "italic",
    fontWeight: "600",
  }),
  line(w / 2 - 180, 254, w / 2 + 180, 254, { stroke: a, strokeWidth: 1 }),
  text(
    "for outstanding performance and dedication demonstrated during the National Level Technical Symposium 2026.",
    w / 2 - 230,
    268,
    460,
    { fontSize: 12, textAlign: "center", lineHeight: 1.6, fill: "#3a3a3a" },
  ),
  line(90, h - 90, 250, h - 90, { stroke: "#8a8a8a" }),
  text("Head of Department", 90, h - 84, 160, { fontSize: 10, textAlign: "center", fill: "#5a5a5a" }),
  line(w - 250, h - 90, w - 90, h - 90, { stroke: "#8a8a8a" }),
  text("Principal", w - 250, h - 84, 160, { fontSize: 10, textAlign: "center", fill: "#5a5a5a" }),
  circle(w / 2 - 34, h - 140, 34, { fill: a, opacity: 0.12 }),
  text("SEAL", w / 2 - 34, h - 112, 68, { fontSize: 10, textAlign: "center", fill: a, fontWeight: "700" }),
];

const invitation = (w: number, h: number, a: string): Spec[] => [
  rect(0, 0, w, h, { fill: "#fbf8f4" }),
  rect(36, 36, w - 72, h - 72, { fill: "transparent", stroke: a, strokeWidth: 1 }),
  text("YOU ARE INVITED", 0, 110, w, {
    fontSize: 12,
    textAlign: "center",
    charSpacing: 480,
    fill: a,
  }),
  text("Annual Day", 0, 150, w, { fontSize: 42, textAlign: "center", fontStyle: "italic" }),
  text("Celebration", 0, 200, w, { fontSize: 42, textAlign: "center", fontStyle: "italic" }),
  line(w / 2 - 40, 268, w / 2 + 40, 268, { stroke: a }),
  text("Friday, 12 December 2026  ·  6:00 PM", 0, 292, w, { fontSize: 13, textAlign: "center" }),
  text("Open Air Theatre, Campus North", 0, 314, w, {
    fontSize: 12,
    textAlign: "center",
    fill: "#6a6a6a",
  }),
  text("Dinner will be served  ·  RSVP by 5 December", 0, h - 130, w, {
    fontSize: 11,
    textAlign: "center",
    fill: "#6a6a6a",
  }),
];

const businessCard = (w: number, h: number, a: string): Spec[] => [
  rect(0, 0, 8, h, { fill: a }),
  text("ALEX MORGAN", 28, 34, w - 56, { fontSize: 15, fontWeight: "700", charSpacing: 60 }),
  text("Founder & Design Engineer", 28, 54, w - 56, { fontSize: 9, fill: a }),
  line(28, 74, 90, 74, { stroke: a }),
  text("+91 98765 43210\nalex@studio.design\nstudio.design", 28, 86, w - 56, {
    fontSize: 8.5,
    lineHeight: 1.7,
    fill: "#4a4a4a",
  }),
];

const idCard = (w: number, h: number, a: string): Spec[] => [
  rect(0, 0, w, 44, { fill: a }),
  text("NATIONAL INSTITUTE OF TECHNOLOGY", 0, 14, w, {
    fontSize: 9,
    textAlign: "center",
    fill: "#ffffff",
    fontWeight: "700",
    charSpacing: 60,
  }),
  text("STUDENT IDENTITY CARD", 0, 28, w, {
    fontSize: 7,
    textAlign: "center",
    fill: "#ffffff",
    opacity: 0.85,
  }),
  rect(14, 56, 56, 66, { fill: "#e8e8e8", stroke: "#c0c0c0" }),
  text("PHOTO", 14, 84, 56, { fontSize: 7, textAlign: "center", fill: "#8a8a8a" }),
  text("Alex Morgan", 82, 58, w - 96, { fontSize: 12, fontWeight: "700" }),
  text("B.Tech · Computer Science", 82, 74, w - 96, { fontSize: 8, fill: "#4a4a4a" }),
  text("Roll No.  21CS1043\nValid Upto  06/2026\nBlood Group  O+", 82, 90, w - 96, {
    fontSize: 7.5,
    lineHeight: 1.7,
    fill: "#4a4a4a",
  }),
  rect(0, h - 16, w, 16, { fill: a, opacity: 0.15 }),
];

const brochure = (w: number, h: number, a: string): Spec[] => {
  const col = (w - 96) / 3;
  return [
    rect(0, 0, w, 8, { fill: a }),
    text("About the\nDepartment", 36, 48, col, {
      fontSize: 22,
      fontWeight: "700",
      fill: a,
      lineHeight: 1.15,
    }),
    text(
      "Established in 1998, the department hosts 1,200 students across undergraduate, postgraduate and doctoral programmes with 14 specialised laboratories.",
      36,
      110,
      col,
      { fontSize: 10, lineHeight: 1.6, fill: "#3a3a3a" },
    ),
    line(36 + col + 12, 48, 36 + col + 12, h - 48, { stroke: "#dcdcdc" }),
    text("Programmes", 48 + col + 24, 48, col, { fontSize: 16, fontWeight: "700" }),
    bullets(
      ["B.Tech Computer Science", "M.Tech Data Science", "Ph.D. Research", "Diploma in Applied AI"],
      48 + col + 24,
      76,
      col,
      { fontSize: 10, lineHeight: 1.9 },
    ),
    text("Placements", 48 + col + 24, 190, col, { fontSize: 16, fontWeight: "700" }),
    text("94% placement rate\n₹12.4 LPA average package\n180+ recruiting partners", 48 + col + 24, 218, col, {
      fontSize: 10,
      lineHeight: 1.8,
      fill: "#3a3a3a",
    }),
    line(60 + col * 2 + 24, 48, 60 + col * 2 + 24, h - 48, { stroke: "#dcdcdc" }),
    rect(72 + col * 2 + 24, 48, col, 120, { fill: a, opacity: 0.1, rx: 4, ry: 4 }),
    text("Admissions\nOpen 2026", 84 + col * 2 + 24, 82, col - 24, {
      fontSize: 18,
      fontWeight: "700",
      fill: a,
      lineHeight: 1.2,
    }),
    text("Contact", 72 + col * 2 + 24, 190, col, { fontSize: 16, fontWeight: "700" }),
    text("admissions@campus.edu\n+91 80 4000 1234\ncampus.edu/cse", 72 + col * 2 + 24, 218, col, {
      fontSize: 10,
      lineHeight: 1.8,
      fill: "#3a3a3a",
    }),
  ];
};

const newsletter = (w: number, h: number, a: string): Spec[] => [
  text("THE CAMPUS TIMES", 56, 48, w - 112, {
    fontSize: 34,
    fontWeight: "700",
    textAlign: "center",
    charSpacing: 100,
  }),
  line(56, 92, w - 56, 92, { stroke: "#1f1f1f", strokeWidth: 2 }),
  text("Volume 12  ·  Issue 4  ·  March 2026", 56, 98, w - 112, {
    fontSize: 9,
    textAlign: "center",
    fill: "#5a5a5a",
  }),
  line(56, 116, w - 56, 116, { stroke: "#1f1f1f" }),
  text("Robotics Team Wins National Championship", 56, 132, w - 112, {
    fontSize: 19,
    fontWeight: "700",
    fill: a,
  }),
  text(
    "The campus robotics team secured first place at the national finals held in Pune last week, beating 84 competing institutions with an autonomous warehouse retrieval system built over eleven months.\n\nTeam captain Priya Nair credited the win to a disciplined testing regime and the department's new fabrication lab.",
    56,
    160,
    (w - 128) / 2,
    { fontSize: 10, lineHeight: 1.6, textAlign: "justify", fill: "#3a3a3a" },
  ),
  rect(w / 2 + 8, 160, (w - 128) / 2, 130, { fill: a, opacity: 0.12, rx: 3, ry: 3 }),
  text("Team photograph", w / 2 + 8, 218, (w - 128) / 2, {
    fontSize: 9,
    textAlign: "center",
    fill: "#6a6a6a",
  }),
  text(
    "Inside this issue: library extension opens, new elective catalogue, alumni interview with Dr. Kavya Menon, and the full sports calendar for the summer season.",
    w / 2 + 8,
    302,
    (w - 128) / 2,
    { fontSize: 10, lineHeight: 1.6, fill: "#3a3a3a" },
  ),
  line(56, h - 320, w - 56, h - 320, { stroke: "#d5d5d5" }),
  text("Library Extension Opens Next Month", 56, h - 306, w - 112, { fontSize: 15, fontWeight: "700" }),
  text(
    "The three-storey extension adds 400 study seats, twelve group discussion rooms and a 24-hour reading zone accessible with student identity cards.",
    56,
    h - 282,
    w - 112,
    { fontSize: 10, lineHeight: 1.6, fill: "#3a3a3a" },
  ),
];

const menu = (w: number, h: number, a: string): Spec[] => [
  rect(0, 0, w, h, { fill: "#141210" }),
  text("CAMPUS CAFÉ", 0, 64, w, {
    fontSize: 30,
    textAlign: "center",
    fill: "#ffffff",
    charSpacing: 300,
    fontWeight: "700",
  }),
  line(w / 2 - 60, 108, w / 2 + 60, 108, { stroke: a, strokeWidth: 2 }),
  text("BEVERAGES", 56, 140, w - 112, { fontSize: 14, fill: a, charSpacing: 200 }),
  text(
    "Filter Coffee ......................................  ₹40\nMasala Chai .......................................  ₹25\nCold Brew ..........................................  ₹90\nFresh Lime Soda ...............................  ₹50",
    56,
    166,
    w - 112,
    { fontSize: 12, lineHeight: 2, fill: "#ececec" },
  ),
  text("SNACKS", 56, 300, w - 112, { fontSize: 14, fill: a, charSpacing: 200 }),
  text(
    "Veg Puff .............................................  ₹30\nGrilled Sandwich ..............................  ₹70\nPaneer Roll .......................................  ₹85\nFrench Fries ......................................  ₹60",
    56,
    326,
    w - 112,
    { fontSize: 12, lineHeight: 2, fill: "#ececec" },
  ),
  text("Open 8:00 AM – 9:00 PM  ·  Block C Ground Floor", 0, h - 90, w, {
    fontSize: 10,
    textAlign: "center",
    fill: "#9a9a9a",
  }),
];

const greetingCard = (w: number, h: number, a: string): Spec[] => [
  rect(0, 0, w, h, { fill: a, opacity: 0.08 }),
  circle(w / 2 - 60, 110, 60, { fill: a, opacity: 0.2 }),
  text("Thank\nYou", 0, 150, w, {
    fontSize: 46,
    textAlign: "center",
    fontStyle: "italic",
    lineHeight: 1.1,
    fill: a,
  }),
  line(w / 2 - 50, 280, w / 2 + 50, 280, { stroke: a }),
  text(
    "For your guidance, patience and the countless hours you gave to us this year.",
    w / 2 - 150,
    300,
    300,
    { fontSize: 12, textAlign: "center", lineHeight: 1.7, fill: "#4a4a4a" },
  ),
  text("— Class of 2026", 0, h - 120, w, { fontSize: 12, textAlign: "center", fill: "#6a6a6a" }),
];

const calendar = (w: number, h: number, a: string): Spec[] => {
  const specs: Spec[] = [
    rect(0, 0, w, 90, { fill: a }),
    text("MARCH", 40, 24, 300, { fontSize: 34, fontWeight: "700", fill: "#ffffff" }),
    text("2026", w - 160, 34, 120, {
      fontSize: 22,
      fill: "#ffffff",
      textAlign: "right",
      opacity: 0.8,
    }),
  ];
  const days = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"];
  const cw = (w - 80) / 7;
  days.forEach((d, i) =>
    specs.push(
      text(d, 40 + i * cw, 108, cw, { fontSize: 9, textAlign: "center", fill: a, fontWeight: "700" }),
    ),
  );
  const rows = 5;
  const ch = Math.min(70, (h - 180) / rows);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < 7; c++) {
      const n = r * 7 + c + 1;
      specs.push(
        rect(40 + c * cw, 130 + r * ch, cw, ch, {
          fill: "transparent",
          stroke: "#dcdcdc",
          strokeWidth: 0.5,
        }),
      );
      if (n <= 31)
        specs.push(text(String(n), 46 + c * cw, 136 + r * ch, cw - 12, { fontSize: 10, fill: "#3a3a3a" }));
    }
  }
  return specs;
};

const blankDoc = (w: number, _h: number, a: string): Spec[] => [
  text("Document Title", 72, 72, w - 144, { fontSize: 26, fontWeight: "700", fill: a }),
  text("Start typing here. Double-click any text box to edit it.", 72, 118, w - 144, {
    fontSize: 12,
    lineHeight: 1.6,
    fill: "#3a3a3a",
  }),
];

/* ------------------------------------------------------------------ */
/* Template catalogue                                                  */
/* ------------------------------------------------------------------ */

interface Archetype {
  key: string;
  label: string;
  docType: string;
  size: PageSize;
  orientation: "portrait" | "landscape";
  build: TemplateDef["build"];
}

const ARCHETYPES: Archetype[] = [
  { key: "resume", label: "Resume", docType: "Resume", size: size("A4"), orientation: "portrait", build: resumeClassic },
  { key: "resume-side", label: "Resume Sidebar", docType: "Resume", size: size("A4"), orientation: "portrait", build: resumeSidebar },
  { key: "assignment", label: "Assignment Cover", docType: "Assignment", size: size("A4"), orientation: "portrait", build: assignmentCover },
  { key: "report", label: "Project Report", docType: "Project Report", size: size("A4"), orientation: "portrait", build: reportCover },
  { key: "paper", label: "Research Paper", docType: "Research Paper", size: size("A4"), orientation: "portrait", build: researchPaper },
  { key: "poster", label: "Event Poster", docType: "Poster", size: size("A4"), orientation: "portrait", build: poster },
  { key: "flyer", label: "Flyer", docType: "Flyer", size: size("A4"), orientation: "portrait", build: flyer },
  { key: "certificate", label: "Certificate", docType: "Certificate", size: size("A4"), orientation: "landscape", build: certificate },
  { key: "invitation", label: "Invitation", docType: "Invitation", size: size("A5"), orientation: "portrait", build: invitation },
  { key: "card", label: "Business Card", docType: "Business Card", size: size("Business Card"), orientation: "landscape", build: businessCard },
  { key: "id", label: "ID Card", docType: "ID Card", size: size("ID Card"), orientation: "landscape", build: idCard },
  { key: "brochure", label: "Brochure", docType: "Brochure", size: size("A4"), orientation: "landscape", build: brochure },
  { key: "newsletter", label: "Newsletter", docType: "Newsletter", size: size("A4"), orientation: "portrait", build: newsletter },
  { key: "menu", label: "Café Menu", docType: "Menu", size: size("A5"), orientation: "portrait", build: menu },
  { key: "greeting", label: "Greeting Card", docType: "Greeting Card", size: size("A5"), orientation: "portrait", build: greetingCard },
  { key: "calendar", label: "Calendar", docType: "Calendar", size: size("A4"), orientation: "landscape", build: calendar },
  { key: "blank", label: "Blank Document", docType: "Blank", size: size("A4"), orientation: "portrait", build: blankDoc },
];

const THEMES: { name: string; accent: string; category: TemplateDef["category"] }[] = [
  { name: "Azure", accent: "#0f6cbd", category: "Professional" },
  { name: "Graphite", accent: "#2b2f36", category: "Minimal" },
  { name: "Crimson", accent: "#b3261e", category: "Creative" },
  { name: "Forest", accent: "#136d4a", category: "Academic" },
];

export const TEMPLATES: TemplateDef[] = ARCHETYPES.flatMap((arch) =>
  THEMES.map((theme) => ({
    id: `${arch.key}-${theme.name.toLowerCase()}`,
    name: `${arch.label} — ${theme.name}`,
    category:
      arch.key === "resume" || arch.key === "report" ? "Professional" : theme.category,
    docType: arch.docType,
    size: arch.size,
    orientation: arch.orientation,
    accent: theme.accent,
    build: arch.build,
  })),
);

export const DOC_TYPES = Array.from(new Set(ARCHETYPES.map((a) => a.docType)));

export const TEMPLATE_CATEGORIES: TemplateDef["category"][] = [
  "Modern",
  "Professional",
  "Minimal",
  "Academic",
  "Business",
  "Creative",
];
