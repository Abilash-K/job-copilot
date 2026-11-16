#!/usr/bin/env python3
"""Process a raw get_design_context response into a component folder.

usage: python3 -I process.py RAW_FILE OUT_DIR "Component Name" NODE_ID [--part PARTNAME] [--screenshot URL]

- writes OUT_DIR/reference.tsx (or reference.<part>.tsx)
- downloads every asset to OUT_DIR/assets/
- appends styles + descriptions to OUT_DIR/notes.md
- downloads screenshot to OUT_DIR/screenshot.png (if --screenshot)
If the response has no code (sparse/metadata), saves it as metadata[.part].xml and notes it.
"""
import os, re, subprocess, sys

args = sys.argv[1:]
part = None
shot = None
if "--part" in args:
    i = args.index("--part"); part = args[i + 1]; del args[i:i + 2]
if "--screenshot" in args:
    i = args.index("--screenshot"); shot = args[i + 1]; del args[i:i + 2]
raw_file, out_dir, name, node_id = args
raw = open(raw_file, encoding="utf-8").read()
os.makedirs(os.path.join(out_dir, "assets"), exist_ok=True)

TRAILERS = ["SUPER CRITICAL:", "These styles are contained in the design:", "Component descriptions:",
            "The generated code contains image", "Node ids have been added"]
cut = min([raw.find(t) for t in TRAILERS if raw.find(t) != -1] or [len(raw)])
code, text = raw[:cut].rstrip() + "\n", raw[cut:]
has_code = ("export default" in code) or ("return (" in code)
suffix = f".{part}" if part else ""
problems = []

ASSET_RE = re.compile(r"https://www\.figma\.com/api/mcp/asset/[A-Za-z0-9\-]+(?:/[A-Za-z0-9_.\-]+)?")
prefix_m = re.search(r'const assetPathPrefix = "([^"]+)";', code)
prefix = prefix_m.group(1) if prefix_m else None
files = set()
if prefix:
    files |= set(re.findall(r"\$\{assetPathPrefix\}/([A-Za-z0-9_.\-]+)", code))
# literal full URLs
literal = {}
for u in set(ASSET_RE.findall(code)):
    if prefix and u == prefix:
        continue
    tail = u.rsplit("/", 1)[-1]
    if prefix and u.startswith(prefix + "/"):
        files.add(tail); continue
    fn = tail if "." in tail else tail + ".bin"
    literal[u] = fn

def dl(url, dest):
    subprocess.run(["curl", "-sSL", "--retry", "3", "-o", dest, url], check=False)
    ok = os.path.exists(dest) and os.path.getsize(dest) > 0
    kind = "?"
    if ok:
        head = open(dest, "rb").read(512)
        if head.startswith(b"\x89PNG"): kind = "png"
        elif head.lstrip().startswith(b"<svg") or (b"<svg" in head and head.lstrip().startswith(b"<?xml")): kind = "svg"
        elif head.startswith(b"\xff\xd8"): kind = "jpg"
        elif head[:4] == b"GIF8": kind = "gif"
        elif head[:4] == b"RIFF": kind = "webp"
    return ok, kind

for fn in sorted(files):
    ok, kind = dl(f"{prefix}/{fn}", os.path.join(out_dir, "assets", fn))
    if not ok or kind not in ("svg", "png", "jpg", "gif", "webp"):
        problems.append(f"asset {fn}: ok={ok} kind={kind}")
    elif fn.endswith(".svg") and kind != "svg" or fn.endswith(".png") and kind != "png":
        problems.append(f"asset {fn}: extension/content mismatch ({kind})")
for u, fn in literal.items():
    ok, kind = dl(u, os.path.join(out_dir, "assets", fn))
    if fn.endswith(".bin") and kind in ("svg", "png", "jpg", "gif", "webp"):
        new = fn[:-4] + "." + kind
        os.rename(os.path.join(out_dir, "assets", fn), os.path.join(out_dir, "assets", new)); fn = new
    if not ok or kind == "?":
        problems.append(f"asset {fn}: ok={ok} kind={kind}")
    code = code.replace(u, f"./assets/{fn}")
if prefix:
    code = code.replace(f'const assetPathPrefix = "{prefix}";', 'const assetPathPrefix = "./assets";')

if has_code:
    open(os.path.join(out_dir, f"reference{suffix}.tsx"), "w", encoding="utf-8").write(code)
else:
    open(os.path.join(out_dir, f"metadata{suffix}.xml"), "w", encoding="utf-8").write(ASSET_RE.sub("[expired-asset-url]", raw))
    problems.append("response had no code (sparse/metadata); saved as metadata" + suffix + ".xml")

styles = ""
m = re.search(r"These styles are contained in the design:\s*(.*?)(?:\.Component descriptions:|\.The generated code|\.Node ids|\.SUPER|$)", text, re.S)
if m: styles = m.group(1).strip()
desc = ""
m = re.search(r"Component descriptions:.*?Follow these guidelines when implementing or using these components\.\s*(.*?)(?:The generated code contains|SUPER CRITICAL|These styles are|$)", text, re.S)
if m: desc = m.group(1).strip()

notes = os.path.join(out_dir, "notes.md")
new = not os.path.exists(notes)
with open(notes, "a", encoding="utf-8") as f:
    if new:
        f.write(f"# {name}\n\nFigma node: `{node_id}` (file HtA9Brs1Kil9hCgZVuCHIR, page \"❖ Components\" 6:757). Fetched 2026-11-16.\n\n")
    if part:
        f.write(f"## Part: {part}\n\n")
    f.write("### Styles contained in the design\n\n")
    if styles:
        for s in re.split(r",\s(?=[A-Z][^,:]*?(?:/[^,:]*)?:\s)", styles):
            f.write(f"- {s.strip()}\n")
    else:
        f.write("_(none reported)_\n")
    f.write("\n### Component description\n\n" + (desc or "_(none reported)_") + "\n\n")
    if problems:
        f.write("### Problems\n\n" + "".join(f"- {p}\n" for p in problems) + "\n")

if shot:
    ok, kind = dl(shot, os.path.join(out_dir, "screenshot.png"))
    if kind != "png":
        problems.append(f"screenshot: ok={ok} kind={kind}")

left = ASSET_RE.findall(open(os.path.join(out_dir, f"reference{suffix}.tsx")).read()) if has_code else []
print(f"{name}: code={has_code} assets={len(files)+len(literal)} styles={'yes' if styles else 'no'} desc={'yes' if desc else 'no'} remaining_urls={len(left)} problems={problems}")
