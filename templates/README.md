# Document templates

- `resume/resume.cls` — the owner's resume class ("Medium Length Professional CV", © 2010 Trey Hunner, modified by
  LaTeXTemplates.com; redistribution permitted with the notice kept). **Fixed, not configurable**: the master resume
  `.tex` in Settings is written for this class, and every tailored CV compiles against it unchanged.
- `cover/cover.tex` — cover letter on the same class, so the CV and cover letter share header, fonts and section
  style. Compiles with `pdflatex`/`latexmk -pdf` (no XeLaTeX or extra fonts needed).

Owner decision (2026-11-16): this replaces spec section 14 decision 3 (upstream `cover.cls` + XeLaTeX).
The upstream `cover.cls` is no longer used.
