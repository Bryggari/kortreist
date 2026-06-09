#!/usr/bin/env python3
"""Scraper for plantegninger fra norske husprodusenter.

Henter listing-sider, plukker modell-URLer, går til detaljside,
identifiserer plantegnings-bilder via alt-tekst/filnavn, validerer
og laster ned. Skriver manifest.csv.
"""
import csv
import hashlib
import html
import io
import os
import re
import sys
import time
import urllib.parse
from dataclasses import dataclass
from pathlib import Path

import requests
from PIL import Image

ROOT = Path(__file__).resolve().parent
IMG_DIR = ROOT / "images"
TMP = ROOT / "tmp"
LOGS = ROOT / "logs"
IMG_DIR.mkdir(exist_ok=True)
TMP.mkdir(exist_ok=True)
LOGS.mkdir(exist_ok=True)

UA = ("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
      "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36")
HEADERS = {"User-Agent": UA, "Accept": "text/html,application/xhtml+xml,*/*;q=0.8",
           "Accept-Language": "no,en-US;q=0.8,en;q=0.7"}

DELAY = 1.2          # sek mellom requests pr host
MIN_WIDTH = 400
TIMEOUT = 30

session = requests.Session()
session.headers.update(HEADERS)

skipped_log = (LOGS / "skipped.txt").open("w", encoding="utf-8")
download_log = (LOGS / "downloads.txt").open("w", encoding="utf-8")
manifest_rows: list[dict] = []
hash_seen: dict[str, str] = {}     # sha256 -> filename
url_seen: set[str] = set()


def log_skip(reason: str, ctx: str):
    skipped_log.write(f"{reason}\t{ctx}\n")
    skipped_log.flush()


def log_dl(local: str, src: str, model: str):
    download_log.write(f"{local}\t{model}\t{src}\n")
    download_log.flush()


def fetch(url: str, host_delay: dict[str, float]) -> str | None:
    host = urllib.parse.urlparse(url).netloc
    last = host_delay.get(host, 0)
    wait = max(0, DELAY - (time.monotonic() - last))
    if wait > 0:
        time.sleep(wait)
    host_delay[host] = time.monotonic()
    try:
        r = session.get(url, timeout=TIMEOUT, allow_redirects=True)
        if r.status_code != 200:
            log_skip(f"http{r.status_code}", url)
            return None
        return r.text
    except Exception as e:
        log_skip(f"fetch-err:{type(e).__name__}", url)
        return None


def fetch_bytes(url: str, host_delay: dict[str, float]) -> bytes | None:
    host = urllib.parse.urlparse(url).netloc
    last = host_delay.get(host, 0)
    wait = max(0, DELAY - (time.monotonic() - last))
    if wait > 0:
        time.sleep(wait)
    host_delay[host] = time.monotonic()
    try:
        r = session.get(url, timeout=TIMEOUT, allow_redirects=True,
                        headers={**HEADERS, "Accept": "image/*,application/pdf,*/*"})
        if r.status_code != 200:
            log_skip(f"http{r.status_code}", url)
            return None
        return r.content
    except Exception as e:
        log_skip(f"fetch-err:{type(e).__name__}", url)
        return None


# ---------- Plan-detector via alt-text/filename heuristikk ----------

PLAN_ALT_RX = re.compile(
    r"(?i)\b(plantegning|planløsning|planlosning|floor\s*plan|grunnplan|"
    r"sokkel(plan|etasje)?|kjellerplan|underetasje|u\.?\s*etg|1\.?\s*etg|2\.?\s*etg|3\.?\s*etg|"
    r"etasjeplan|1\.\s*etasje|2\.\s*etasje|underetasjen)\b"
)
PLAN_URL_RX = re.compile(r"(?i)(plantegning|planlosning|plan-?\d|floorplan|plantegn)")
NEG_ALT_RX = re.compile(r"(?i)(fasade|interi[oø]r|stue|kj[oø]kken|bad|sov(erom)?-?bilde|"
                        r"utvendig|terrasse|hage|inngang|peis|spisestue|garderobe)")


def is_plan_alt(alt: str) -> bool:
    if not alt:
        return False
    if NEG_ALT_RX.search(alt):
        # men hvis "planløsning" også finnes, vinner det
        if PLAN_ALT_RX.search(alt) and ("plantegning" in alt.lower() or "planløsning" in alt.lower() or "planlosning" in alt.lower()):
            return True
        return False
    return bool(PLAN_ALT_RX.search(alt))


def is_plan_url(u: str) -> bool:
    return bool(PLAN_URL_RX.search(u))


# ---------- HTML parsing ----------

IMG_TAG_RX = re.compile(r"<img\b([^>]*)>", re.I)
ATTR_RX = re.compile(r'(\w[\w:-]*)\s*=\s*"([^"]*)"', re.I)


def parse_imgs(htmltxt: str) -> list[dict]:
    out = []
    for m in IMG_TAG_RX.finditer(htmltxt):
        attrs = dict((k.lower(), html.unescape(v)) for k, v in ATTR_RX.findall(m.group(1)))
        out.append(attrs)
    return out


def absolutize(base: str, src: str) -> str:
    if src.startswith("//"):
        return "https:" + src
    if src.startswith("http://") or src.startswith("https://"):
        return src
    return urllib.parse.urljoin(base, src)


def upgrade_sanity_url(u: str) -> str:
    """Hent originalstørrelse fra Sanity CDN ved å droppe w/q-params."""
    if "cdn.sanity.io" not in u:
        return u
    p = urllib.parse.urlsplit(u)
    return urllib.parse.urlunsplit((p.scheme, p.netloc, p.path, "", ""))


# ---------- Spec-parsing (soverom / BRA) ----------

SOVE_RX = re.compile(
    r"(?is)>\s*Soverom\s*</h\d>\s*<[^>]*>\s*([0-9]+(?:[/\-–][0-9]+)?)"
)
BRA_RX = re.compile(
    r"(?is)>\s*Bruksareal[^<]*</h\d>\s*<[^>]*>\s*([0-9]+(?:[.,][0-9]+)?)\s*m²"
)
BRA_FALLBACK_RX = re.compile(
    r"(?is)>\s*(?:BRA|Boareal|P[- ]?rom)[^<]*</h\d>\s*<[^>]*>\s*([0-9]+(?:[.,][0-9]+)?)\s*m²"
)

# norskehus: <div class="product-fact-hero">4</div><div class="product-fact-hero-tag">Soverom</div>
NH_FACT_RX = re.compile(
    r'(?is)class="product-fact-hero[^"]*">\s*([0-9]+(?:[.,][0-9]+)?)\s*</div>\s*<div[^>]*class="product-fact-hero-tag"[^>]*>\s*([^<]+?)\s*</div>'
)


def parse_spec(htmltxt: str) -> tuple[int | None, float | None]:
    sov = None
    m = SOVE_RX.search(htmltxt)
    if m:
        raw = m.group(1).split("/")[0].split("-")[0].split("–")[0]
        try:
            sov = int(raw)
        except ValueError:
            pass
    bra = None
    m = BRA_RX.search(htmltxt) or BRA_FALLBACK_RX.search(htmltxt)
    if m:
        try:
            bra = float(m.group(1).replace(",", "."))
        except ValueError:
            pass
    # Norskehus-fallback
    if sov is None or bra is None:
        for val, tag in NH_FACT_RX.findall(htmltxt):
            tagl = tag.lower()
            if "soverom" in tagl and sov is None:
                try:
                    sov = int(float(val.replace(",", ".")))
                except ValueError:
                    pass
            elif tagl.startswith("bra") and bra is None:
                try:
                    bra = float(val.replace(",", "."))
                except ValueError:
                    pass
    return sov, bra


# ---------- 3-roms filter ----------

def keep_model(sov: int | None, bra: float | None, alt_hits: list[str]) -> tuple[bool, str]:
    """Returnerer (keep, grunn)."""
    txt = " ".join(alt_hits).lower()
    sokkel = "sokkel" in txt or "kjeller" in txt or "underetasje" in txt or "u.etg" in txt or "u. etg" in txt
    # 3-roms ≈ 2 soverom i Norge
    if sov == 2:
        return True, "soverom=2"
    if sov == 1 and bra and 40 <= bra <= 90:
        return True, "1sov-liten"
    if bra is not None and 50 <= bra <= 110:
        return True, f"bra={bra}"
    if sokkel:
        return True, "sokkel-alt"
    if sov is None and bra is None:
        # ukjent — inkluder hvis alt-tekst tyder på sokkelleilighet
        if sokkel:
            return True, "ukjent+sokkel"
        return False, "ukjent-spec"
    return False, f"sov={sov} bra={bra}"


# ---------- Sanity-image URL clean ----------

def sanity_original(u: str) -> str:
    """Konverter Sanity-URL til ren originalbilde-URL (uten resize-params)."""
    p = urllib.parse.urlsplit(u)
    if "cdn.sanity.io" not in p.netloc:
        return u
    return urllib.parse.urlunsplit((p.scheme, p.netloc, p.path, "", ""))


# ---------- Bilde-validering ----------

def validate_and_convert(data: bytes, dest_png: Path) -> tuple[bool, str]:
    try:
        im = Image.open(io.BytesIO(data))
        im.load()
    except Exception as e:
        return False, f"open:{e}"
    w, h = im.size
    if w < MIN_WIDTH:
        return False, f"width<{MIN_WIDTH}"
    if im.mode not in ("RGB", "RGBA", "L", "P"):
        im = im.convert("RGB")
    if im.mode == "P":
        im = im.convert("RGBA")
    if im.mode == "RGBA":
        bg = Image.new("RGB", im.size, (255, 255, 255))
        bg.paste(im, mask=im.split()[-1])
        im = bg
    im.save(dest_png, format="PNG", optimize=True)
    return True, f"{w}x{h}"


# ---------- Per-site listing finders ----------

def list_sanity_site(name: str, base: str, list_url: str,
                     model_url_rx: str, host_delay: dict[str, float]) -> list[tuple[str, str]]:
    """Returner [(modell-slug, detail-url)]. Sanity-baserte sider."""
    htmltxt = fetch(list_url, host_delay)
    if not htmltxt:
        return []
    rx = re.compile(model_url_rx)
    seen = set()
    out = []
    for m in re.finditer(r'href="([^"]+)"', htmltxt):
        href = html.unescape(m.group(1))
        if rx.search(href):
            full = absolutize(base, href.split("#")[0].split("?")[0])
            slug = full.rstrip("/").split("/")[-1]
            if slug not in seen:
                seen.add(slug)
                out.append((slug, full))
    return out


# ---------- Hovedløkke pr nettsted ----------

@dataclass
class SiteCfg:
    name: str
    base: str
    list_url: str
    model_rx: str           # regex for å gjenkjenne modell-href
    img_attr_priority: tuple[str, ...] = ("data-src", "src", "data-original", "srcset")
    use_sanity_orig: bool = True
    plan_alt_only: bool = True


SITES = [
    SiteCfg("mesterhus", "https://www.mesterhus.no", "https://www.mesterhus.no/hus", r"^/hus/[a-z0-9-]+/?$"),
    SiteCfg("nordbohus", "https://www.nordbohus.no", "https://www.nordbohus.no/hus", r"^/hus/[a-z0-9-]+/?$"),
    SiteCfg("systemhus", "https://www.systemhus.no", "https://www.systemhus.no/hus", r"^/hus/[a-z0-9-]+/?$"),
    SiteCfg("blinkhus", "https://www.blink-hus.no", "https://www.blink-hus.no/", r"^/hus/[a-z0-9-]+/?$"),
    SiteCfg("norskehus", "https://www.norskehus.no", "https://www.norskehus.no/hus", r"^/hus/[a-z0-9-]+/?$",
            use_sanity_orig=False, plan_alt_only=False),
]


def best_src(attrs: dict, priorities: tuple[str, ...]) -> str | None:
    for k in priorities:
        v = attrs.get(k)
        if v:
            if k == "srcset":
                # ta siste (= høyeste oppløsning)
                parts = [p.strip().split(" ")[0] for p in v.split(",")]
                if parts:
                    return parts[-1]
            return v
    return None


def process_model(cfg: SiteCfg, slug: str, detail_url: str, host_delay: dict[str, float]) -> int:
    htmltxt = fetch(detail_url, host_delay)
    if not htmltxt:
        return 0
    sov, bra = parse_spec(htmltxt)
    imgs = parse_imgs(htmltxt)

    # samle plan-candidates
    plan_cands: list[tuple[str, str]] = []   # (alt, src)
    for a in imgs:
        alt = a.get("alt", "")
        src = best_src(a, cfg.img_attr_priority) or ""
        if not src:
            continue
        is_plan = False
        if cfg.plan_alt_only:
            if is_plan_alt(alt):
                is_plan = True
        else:
            if is_plan_alt(alt) or is_plan_url(src):
                is_plan = True
        if is_plan:
            full = absolutize(detail_url, src)
            plan_cands.append((alt, full))

    if not plan_cands:
        log_skip("no-plan-img", detail_url)
        return 0

    alts = [a for a, _ in plan_cands]
    keep, reason = keep_model(sov, bra, alts)
    if not keep:
        log_skip(f"filter:{reason}", detail_url)
        return 0

    # dedupliser plan-URL-er innen modellen
    uniq = []
    seen_u = set()
    for alt, src in plan_cands:
        if cfg.use_sanity_orig:
            src = sanity_original(src)
        key = src.split("?")[0]
        if key in seen_u:
            continue
        seen_u.add(key)
        uniq.append((alt, src))

    n = 0
    for i, (alt, src) in enumerate(uniq, 1):
        if src in url_seen:
            continue
        url_seen.add(src)
        data = fetch_bytes(src, host_delay)
        if not data:
            continue
        h = hashlib.sha256(data).hexdigest()
        if h in hash_seen:
            log_skip(f"dup-sha256:{hash_seen[h]}", src)
            continue
        fname = f"{cfg.name}_{slug}_{i}.png"
        dest = IMG_DIR / fname
        ok, info = validate_and_convert(data, dest)
        if not ok:
            log_skip(f"img-invalid:{info}", src)
            continue
        hash_seen[h] = fname
        manifest_rows.append({
            "kilde": cfg.name,
            "url": detail_url,
            "modell_eller_adresse": slug,
            "antall_rom": "3" if (sov == 2) else (f"~{sov+1}" if sov else ""),
            "areal_m2": f"{bra:.1f}" if bra else "",
            "lokal_filsti": str(dest.relative_to(ROOT)),
            "bilde_url": src,
        })
        log_dl(fname, src, slug)
        n += 1
    return n


def main(only=None):
    total = 0
    per_site = {}
    host_delay: dict[str, float] = {}
    for cfg in SITES:
        if only and cfg.name not in only:
            continue
        print(f"\n=== {cfg.name} ===", flush=True)
        models = list_sanity_site(cfg.name, cfg.base, cfg.list_url, cfg.model_rx, host_delay)
        print(f"  {len(models)} modell-kandidater", flush=True)
        site_n = 0
        for slug, url in models:
            try:
                got = process_model(cfg, slug, url, host_delay)
                site_n += got
                if got:
                    print(f"  +{got}  {slug}", flush=True)
            except Exception as e:
                log_skip(f"model-err:{type(e).__name__}:{e}", url)
        per_site[cfg.name] = site_n
        total += site_n
        print(f"  --> {site_n} plantegninger fra {cfg.name}", flush=True)

    # skriv manifest
    mpath = ROOT / "manifest.csv"
    with mpath.open("w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=[
            "kilde", "url", "modell_eller_adresse", "antall_rom",
            "areal_m2", "lokal_filsti", "bilde_url"])
        w.writeheader()
        w.writerows(manifest_rows)
    print(f"\nTOTAL: {total}")
    for k, v in per_site.items():
        print(f"  {k}: {v}")


if __name__ == "__main__":
    only = set(sys.argv[1:]) if len(sys.argv) > 1 else None
    main(only)
