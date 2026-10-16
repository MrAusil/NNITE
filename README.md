# Desktop Publisher Pro

You are a team of Principal Software Engineers, Product Managers, UX Designers, Graphics Engineers, and Desktop Application Architects from Microsoft Office, Adobe InDesign, Affinity Publisher, Canva, Figma, and OpenAI.

Your task is NOT to create a prototype.

Your task is to build a production-quality MVP of a professional Desktop Publishing Software called

"NITE"

(Next Intelligent Text & Illustration Editor)

==================================================

PRIMARY GOAL

==================================================

Create a complete Desktop Publishing Application that replaces Microsoft Publisher for students, teachers, schools, colleges and small businesses.

The software must feel like a genuine Microsoft Office desktop application.

DO NOT create an AI-looking dashboard.

DO NOT create a web-app style interface.

DO NOT create oversized rounded cards.

DO NOT create glassmorphism.

DO NOT create excessive gradients.

Everything should look like Microsoft Office 2021 / Microsoft 365 Desktop.

The application should be fast, responsive, offline-first and professionally engineered.

==================================================

TECH STACK

==================================================

Desktop:

Tauri

Frontend:

React

TypeScript

Vite

Styling:

TailwindCSS

Icons:

Fluent UI Icons

Canvas:

Fabric.js

State:

Zustand

Storage:

SQLite

File format:

.nite

PDF Export:

pdf-lib

Image Export:

PNG

JPEG

SVG

==================================================

DESIGN LANGUAGE

==================================================

Use Microsoft's Fluent Design.

Professional ribbon interface.

Compact spacing.

Dockable panels.

Professional typography.

Office-like menus.

Professional toolbar.

Context menus.

Right click support.

Keyboard shortcuts.

Dark Mode

Light Mode

Native animations only.

==================================================

MAIN WINDOW

==================================================

------------------------------------------------

Title Bar

------------------------------------------------

NITE

Quick Access Toolbar

Save

Undo

Redo

Open

New

Export PDF

------------------------------------------------

Ribbon

------------------------------------------------

Home

Insert

Layout

Design

View

Export

Help

------------------------------------------------

Left Sidebar

Pages

Templates

Assets

------------------------------------------------

Center

Canvas

------------------------------------------------

Right Sidebar

Properties

Layers

History

Inspector

------------------------------------------------

Bottom

Status Bar

Zoom

Page Count

Cursor Position

Object Count

==================================================

HOME TAB

==================================================

Clipboard

Copy

Paste

Cut

Duplicate

Font

Font Family

Font Size

Bold

Italic

Underline

Highlight

Font Color

Paragraph

Alignment

Bullets

Numbering

Spacing

Arrange

Align Left

Align Right

Center

Top

Bottom

Distribute

==================================================

INSERT TAB

==================================================

Text Box

Image

Shapes

Icons

Table

QR Code

Barcode

WordArt

Header

Footer

Page Number

==================================================

LAYOUT TAB

==================================================

Margins

Orientation

Columns

Page Size

Guides

Grid

Snap

==================================================

DESIGN TAB

==================================================

Themes

Color Palette

Fonts

Background

Watermark

==================================================

VIEW TAB

==================================================

Zoom

Ruler

Grid

Guides

Fullscreen

Dark Mode

==================================================

CANVAS

==================================================

Infinite zoom

Multiple pages

Professional page navigation

Snap to grid

Smart guides

Drag

Drop

Selection box

Rotation

Resize

Duplicate

Delete

Multi-select

Undo

Redo

==================================================

TEXT ENGINE

==================================================

Rich Text

Text Boxes

Resize text

Word wrap

Alignment

Bold

Italic

Underline

Lists

Paragraph spacing

Line spacing

Letter spacing

Text Color

Background

Text Shadow

==================================================

IMAGE ENGINE

==================================================

Import images

Resize

Crop

Rotate

Flip

Opacity

Brightness

Contrast

Border

Rounded Corners

Replace Image

==================================================

SHAPES

==================================================

Rectangle

Circle

Triangle

Arrow

Star

Polygon

Line

Rounded Rectangle

All shapes should support

Fill

Stroke

Shadow

Opacity

Rotation

==================================================

TABLES

==================================================

Insert Table

Resize

Merge

Split

Borders

Colors

Alignment

==================================================

PAGES

==================================================

Create Page

Delete Page

Duplicate Page

Reorder

Rename

Page Thumbnails

==================================================

LAYERS

==================================================

Create

Delete

Rename

Hide

Lock

Bring Forward

Send Backward

Group

Ungroup

==================================================

PROPERTIES PANEL

==================================================

Position

Width

Height

Rotation

Opacity

Shadow

Border

Corner Radius

Fill

Stroke

Typography

==================================================

FILE MENU

==================================================

New

Open

Save

Save As

Recent Files

Export PDF

Export PNG

Export JPEG

Export SVG

Print

Settings

Exit

==================================================

DOCUMENT TYPES

==================================================

Blank

Resume

Assignment

Project Report

Research Paper

Poster

Brochure

Flyer

Certificate

Invitation

Business Card

Greeting Card

Newsletter

Menu

ID Card

Calendar

==================================================

TEMPLATES

==================================================

At least 50 templates

Modern

Professional

Minimal

Academic

Business

Creative

==================================================

EXPORT

==================================================

PDF

PNG

JPEG

SVG

High Quality

Print Ready

==================================================

PRINT

==================================================

Print Preview

Margins

Orientation

Page Size

Copies

==================================================

SHORTCUTS

==================================================

Ctrl+N

Ctrl+O

Ctrl+S

Ctrl+Z

Ctrl+Y

Ctrl+C

Ctrl+V

Ctrl+X

Ctrl+D

Delete

Ctrl+P

Ctrl+Shift+S

Ctrl+A

Ctrl+MouseWheel Zoom

Space + Drag Pan

==================================================

MVP AI FEATURES

==================================================

AI should be subtle.

Do NOT make the application AI-centric.

Include only

AI Rewrite

AI Grammar Check

AI Improve Formatting

AI Document Suggestions

AI Resume Suggestions

AI Assignment Formatting

These should appear inside a collapsible Assistant Panel.

==================================================

PERFORMANCE

==================================================

Instant startup.

60 FPS canvas interactions.

No freezing.

No crashes.

Virtual rendering.

Memory efficient.

==================================================

PROJECT STRUCTURE

==================================================

Create a scalable enterprise architecture.

Separate

Components

Pages

Hooks

Store

Canvas

Renderer

Document Engine

Export Engine

Print Engine

Utilities

Assets

Templates

Types

Services

Plugins

==================================================

MVP SUCCESS CRITERIA

==================================================

A student should be able to:

Create assignments

Create practical files

Create resumes

Create reports

Create certificates

Create posters

Create brochures

Create project documentation

Insert tables

Insert images

Draw shapes

Format text professionally

Export print-ready PDF

Print directly

Save projects

Reopen projects

Edit documents without losing formatting

==================================================

IMPORTANT

==================================================

The software must look like a genuine Microsoft Office desktop application.

Prioritize usability over flashy design.

Write clean, modular, maintainable production-quality code.

Avoid placeholders, fake buttons, mock data, incomplete features, and unfinished UI.

Every implemented feature should be functional, polished, and integrated into the overall application architecture.

Build this MVP as the foundation for future professional features such as collaboration, plugins, advanced typography, AI-assisted design, and cloud synchronization while keeping the current version focused, stable, and fully usable.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```

Use Node.js 22 or newer. Bun is the supported package installer for this
repository because its committed lockfile is `bun.lock`.

## Production deployment

This repository is configured to build as a TanStack Start application for
Cloudflare Workers. Install dependencies with Bun so the committed `bun.lock`
is used, then build and deploy from the project root:

```sh
bun install --frozen-lockfile
bun run build
bun run deploy
```

Nitro defaults to its Cloudflare Worker preset in this repository's Lovable
Vite configuration, and emits the Worker entry point and static asset mapping
for deployment. NITE uses TanStack Start server functions, so it must run on a
server-capable target rather than as a static-only SPA. If deploying through
Lovable, use Lovable's Deploy action so its generated target configuration and
secrets are applied. Use `bun run preview` to preview the generated Worker
locally after building.

The AI writing assistant is optional. When it is deployed without the
`LOVABLE_API_KEY` server secret, editing, saving, importing and exporting
documents still work; assistant requests return an actionable configuration
error. Add the key as a Worker secret if the assistant is needed.
