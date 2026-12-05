import html as html_lib
import re
from html.parser import HTMLParser
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import urljoin, urlparse
import httpx


_SKIP_TAGS = {
    "script", "style", "noscript", "svg", "canvas", "iframe",
    "nav", "footer", "aside", "form", "button", "dialog", "select", "textarea",
}
_CONTENT_CONTAINER_TAGS = {"article", "main"}
_CONTENT_CLASS_HINTS = (
    "post-content", "entry-content", "article-content", "article-body",
    "markdown-body", "prose", "story-content", "available-content", "post_body",
)
_NOISE_ATTR_RE = re.compile(
    r"(?:^|[\s_-])(sidebar|cookie|consent|newsletter|subscribe|signup|"
    r"navbar|nav-bar|menu|breadcrumb|footer|site-header|comments?|comment-section|"
    r"related|share-bar|social|advert|promo|sponsor|modal|sr-only)(?:$|[\s_-])",
    re.IGNORECASE,
)
_IGNORE_IMAGE_RE = re.compile(
    r"(shields\.io|badge|counter|pixel|beacon|analytics|avatar|favicon|emoji|"
    r"1x1|spacer|doubleclick|googletagmanager|substackcdn\.com/image/fetch/.*w_36|"
    r"[/._-](logo|banner|icon)[._-])",
    re.IGNORECASE,
)


def _norm_ws(text: str) -> str:
    return re.sub(r"\s+", " ", html_lib.unescape(text or "")).strip()


def _safe_url(raw: Optional[str], base_url: str) -> Optional[str]:
    if not raw:
        return None
    cleaned = raw.strip()
    if not cleaned or cleaned.startswith(("javascript:", "mailto:", "tel:", "data:", "#")):
        return None
    resolved = urljoin(base_url, cleaned)
    parsed = urlparse(resolved)
    if parsed.scheme not in ("http", "https"):
        return None
    return resolved


class _ArticleHTMLParser(HTMLParser):
    """Extracts article metadata and ordered editorial blocks from an HTML page."""

    def __init__(self, base_url: str) -> None:
        super().__init__(convert_charrefs=True)
        self.base_url = base_url
        self.meta: Dict[str, str] = {}
        self.page_title: Optional[str] = None
        self.in_title = False
        self.title_buf: List[str] = []

        # Track element nesting: list of (tag, is_skipped, is_content_root)
        self.stack: List[Tuple[str, bool, bool]] = []
        self.skip_depth = 0
        self.content_root_depth = 0

        # Active block accumulation
        self.active_block: Optional[Dict[str, Any]] = None
        self.active_tag: Optional[str] = None
        self.active_link_href: Optional[str] = None
        self.active_link_buf: List[str] = []
        self.in_figcaption = False
        self.figcaption_buf: List[str] = []
        self.in_list_item = False
        self.list_item_buf: List[str] = []
        self.current_list_items: List[str] = []
        self.in_list_depth = 0
        self.in_header_chrome = False

        # Captured blocks separated into prioritized main container vs full body fallback
        self.main_blocks: List[Dict[str, Any]] = []
        self.all_blocks: List[Dict[str, Any]] = []
        self.seen_images: set[str] = set()

    def _append_block(self, block: Dict[str, Any]) -> None:
        self.all_blocks.append(block)
        if self.content_root_depth > 0:
            self.main_blocks.append(block)

    def _flush_paragraph_text(self, text: str, href: Optional[str] = None) -> None:
        if not self.active_block or self.active_block.get("type") != "paragraph":
            return
        if not text:
            return
        segments = self.active_block["segments"]
        # Collapse whitespace while preserving single boundary spaces between inline spans
        collapsed = re.sub(r"\s+", " ", text)
        if not collapsed.strip():
            if segments and not segments[-1]["text"].endswith(" "):
                segments[-1]["text"] += " "
            return
        if href:
            clean_link = collapsed.strip()
            if segments and not segments[-1]["text"].endswith((" ", "(", "[", '"', "'", "“")):
                if not text.startswith((" ", "\n", "\t")):
                    pass
                else:
                    segments[-1]["text"] += " "
            elif text.startswith((" ", "\n", "\t")) and segments and not segments[-1]["text"].endswith(" "):
                segments[-1]["text"] += " "
            segments.append({"text": clean_link, "href": href})
            return

        if segments and segments[-1].get("href") is None:
            combined = segments[-1]["text"] + collapsed
            segments[-1]["text"] = re.sub(r"\s+", " ", combined)
        else:
            if segments and not segments[-1]["text"].endswith(" ") and not collapsed.startswith((" ", ".", ",", ";", ":", "!", "?", ")", "]", "”", "'")):
                collapsed = " " + collapsed.lstrip()
            segments.append({"text": collapsed, "href": None})

    def _finalize_active_block(self) -> None:
        if not self.active_block:
            return
        btype = self.active_block["type"]
        if btype == "paragraph":
            cleaned_segs = []
            for seg in self.active_block["segments"]:
                t = seg["text"]
                if not cleaned_segs:
                    t = t.lstrip()
                if t:
                    cleaned_segs.append({"text": t, "href": seg.get("href")})
            if cleaned_segs:
                cleaned_segs[-1]["text"] = cleaned_segs[-1]["text"].rstrip()
            full_text = "".join(s["text"] for s in cleaned_segs).strip()
            if len(full_text) >= 18:
                self._append_block({"type": "paragraph", "segments": cleaned_segs})
        elif btype in ("heading", "quote"):
            txt = _norm_ws("".join(self.active_block.pop("_buf", [])))
            if txt and len(txt) >= 3:
                self.active_block["text"] = txt
                self._append_block(self.active_block)
        elif btype == "code":
            raw = html_lib.unescape("".join(self.active_block.pop("_buf", []))).strip("\n")
            if raw.strip():
                self.active_block["text"] = raw[:3000]
                self._append_block(self.active_block)
        self.active_block = None
        self.active_tag = None
        self.active_link_href = None
        self.active_link_buf = []

    def handle_starttag(self, tag: str, attrs: List[Tuple[str, Optional[str]]]) -> None:
        tag = tag.lower()
        attr_map = {k.lower(): (v or "") for k, v in attrs}

        if tag == "meta":
            key = (attr_map.get("property") or attr_map.get("name") or "").lower().strip()
            val = _norm_ws(attr_map.get("content", ""))
            if key and val and key not in self.meta:
                self.meta[key] = val
            return

        if tag == "title":
            self.in_title = True
            return

        # Void tags don't push onto stack
        void_tags = {"img", "br", "hr", "input", "link", "source", "meta"}

        # Detect whether this element enters a skip zone
        cls_id = f"{attr_map.get('class', '')} {attr_map.get('id', '')} {attr_map.get('role', '')}"
        is_hidden = attr_map.get("aria-hidden", "").lower() == "true" or "display:none" in attr_map.get("style", "").replace(" ", "").lower()
        is_skip = (
            tag in _SKIP_TAGS
            or is_hidden
            or (tag == "header" and self.content_root_depth == 0)
            or bool(_NOISE_ATTR_RE.search(cls_id))
        )

        # Detect main article container
        cls_lower = attr_map.get("class", "").lower()
        is_content_root = (
            tag in _CONTENT_CONTAINER_TAGS
            or any(hint in cls_lower for hint in _CONTENT_CLASS_HINTS)
        )

        if tag not in void_tags:
            self.stack.append((tag, is_skip, is_content_root))
            if is_skip:
                self.skip_depth += 1
            if is_content_root:
                self.content_root_depth += 1

        if self.skip_depth > 0:
            return

        if tag == "br" and self.active_block and self.active_block.get("type") == "paragraph":
            self._flush_paragraph_text(" ")
            return

        if tag == "img":
            raw_src = (
                attr_map.get("src")
                or attr_map.get("data-src")
                or attr_map.get("data-original")
            )
            src = _safe_url(raw_src, self.base_url)
            if not src or src in self.seen_images or _IGNORE_IMAGE_RE.search(src):
                return
            # Skip tiny icons / avatars explicitly sized small
            try:
                w = int(re.sub(r"\D", "", attr_map.get("width", "")) or "0")
                h = int(re.sub(r"\D", "", attr_map.get("height", "")) or "0")
                if (w and w < 64) or (h and h < 64):
                    return
            except ValueError:
                pass
            alt = _norm_ws(attr_map.get("alt", ""))
            self.seen_images.add(src)
            # If we are inside an open paragraph, close it cleanly first so image sits inline between paragraphs
            if self.active_block and self.active_block.get("type") == "paragraph":
                self._finalize_active_block()
            self._append_block({
                "type": "image",
                "src": src,
                "alt": alt[:200],
                "caption": "",
            })
            return

        if tag == "figcaption":
            self.in_figcaption = True
            self.figcaption_buf = []
            return

        if tag in ("ul", "ol"):
            self._finalize_active_block()
            self.in_list_depth += 1
            if self.in_list_depth == 1:
                self.current_list_items = []
            return

        if tag == "li" and self.in_list_depth > 0:
            self.in_list_item = True
            self.list_item_buf = []
            return

        if tag in ("h1", "h2", "h3", "h4"):
            self._finalize_active_block()
            level = 2 if tag in ("h1", "h2") else 3
            self.active_block = {"type": "heading", "level": level, "_buf": []}
            self.active_tag = tag
            return

        if tag == "blockquote":
            self._finalize_active_block()
            self.active_block = {"type": "quote", "_buf": []}
            self.active_tag = tag
            return

        if tag == "pre":
            self._finalize_active_block()
            self.active_block = {"type": "code", "_buf": []}
            self.active_tag = tag
            return

        if tag == "p":
            if self.active_block and self.active_block.get("type") == "quote":
                if self.active_block["_buf"]:
                    self.active_block["_buf"].append(" ")
                return
            self._finalize_active_block()
            self.active_block = {"type": "paragraph", "segments": []}
            self.active_tag = tag
            return

        if tag == "a" and self.active_block and self.active_block.get("type") == "paragraph":
            href = _safe_url(attr_map.get("href"), self.base_url)
            if href:
                self.active_link_href = href
                self.active_link_buf = []

    def handle_endtag(self, tag: str) -> None:
        tag = tag.lower()
        if tag == "title":
            self.in_title = False
            self.page_title = _norm_ws("".join(self.title_buf))
            self.title_buf = []
            return

        was_skipped = self.skip_depth > 0

        # Pop matching tag from stack
        while self.stack:
            popped_tag, was_skip, was_root = self.stack.pop()
            if was_skip:
                self.skip_depth = max(0, self.skip_depth - 1)
            if was_root:
                self.content_root_depth = max(0, self.content_root_depth - 1)
            if popped_tag == tag:
                break

        if was_skipped:
            return

        if tag == "figcaption":
            cap = _norm_ws("".join(self.figcaption_buf))
            self.in_figcaption = False
            self.figcaption_buf = []
            if cap and self.all_blocks and self.all_blocks[-1].get("type") == "image":
                self.all_blocks[-1]["caption"] = cap[:240]
            return

        if tag == "li" and self.in_list_item:
            txt = _norm_ws("".join(self.list_item_buf))
            self.in_list_item = False
            self.list_item_buf = []
            if txt and len(txt) >= 4:
                self.current_list_items.append(txt[:500])
            return

        if tag in ("ul", "ol") and self.in_list_depth > 0:
            self.in_list_depth -= 1
            if self.in_list_depth == 0 and self.current_list_items:
                self._append_block({"type": "list", "items": self.current_list_items[:15]})
                self.current_list_items = []
            return

        if tag == "a" and self.active_link_href is not None:
            link_text = "".join(self.active_link_buf)
            href = self.active_link_href
            self.active_link_href = None
            self.active_link_buf = []
            self._flush_paragraph_text(link_text, href=href)
            return

        if self.active_block and self.active_tag == tag:
            self._finalize_active_block()

    def handle_data(self, data: str) -> None:
        if self.in_title:
            self.title_buf.append(data)
            return
        if self.skip_depth > 0:
            return
        if self.in_figcaption:
            self.figcaption_buf.append(data)
            return
        if self.in_list_item:
            self.list_item_buf.append(data)
            return
        if self.active_link_href is not None:
            self.active_link_buf.append(data)
            return
        if not self.active_block:
            return
        btype = self.active_block["type"]
        if btype == "paragraph":
            self._flush_paragraph_text(data)
        elif btype in ("heading", "quote", "code"):
            self.active_block["_buf"].append(data)


def parse_html_article(html_content: str, base_url: str = "https://news.ycombinator.com/") -> Dict[str, Any]:
    """Parse raw HTML into structured editorial metadata and readable content blocks."""
    parser = _ArticleHTMLParser(base_url=base_url)
    parser.feed(html_content or "")
    parser.close()
    parser._finalize_active_block()

    meta = parser.meta
    main_text_count = sum(1 for b in parser.main_blocks if b["type"] in ("paragraph", "quote", "list"))
    blocks = parser.main_blocks if main_text_count >= 2 else parser.all_blocks

    # Keep only the first 40 meaningful blocks and trim trailing empty headings
    blocks = blocks[:40]
    while blocks and blocks[-1]["type"] == "heading":
        blocks.pop()

    # Calculate reading time from extracted words
    words = 0
    for b in blocks:
        if b["type"] == "paragraph":
            words += len("".join(s["text"] for s in b["segments"]).split())
        elif b["type"] in ("heading", "quote", "code"):
            words += len(b.get("text", "").split())
        elif b["type"] == "list":
            words += sum(len(it.split()) for it in b.get("items", []))
    reading_time_min = max(1, round(words / 200)) if words >= 40 else (1 if words > 0 else 0)

    hero_image = _safe_url(meta.get("og:image") or meta.get("twitter:image"), base_url)
    if hero_image and _IGNORE_IMAGE_RE.search(hero_image):
        hero_image = None
    # Avoid repeating hero_image if the very first block already shows the exact same image
    if hero_image and any(b.get("type") == "image" and b.get("src") == hero_image for b in blocks[:3]):
        hero_image = None

    description = (
        meta.get("og:description")
        or meta.get("description")
        or meta.get("twitter:description")
        or None
    )
    author = (
        meta.get("author")
        or meta.get("article:author")
        or meta.get("twitter:creator")
        or None
    )
    published = (
        meta.get("article:published_time")
        or meta.get("date")
        or meta.get("pubdate")
        or None
    )
    if published and len(published) >= 10:
        published = published[:10]

    domain = urlparse(base_url).netloc.removeprefix("www.") if base_url.startswith("http") else None

    return {
        "article_title": meta.get("og:title") or parser.page_title,
        "description": description,
        "article_author": author,
        "article_published": published,
        "source_domain": domain,
        "hero_image": hero_image,
        "reading_time_min": reading_time_min,
        "blocks": blocks,
    }


async def fetch_article_reader_data(url: str) -> Dict[str, Any]:
    """Fetch an external news/blog URL and extract structured editorial reader blocks."""
    empty: Dict[str, Any] = {
        "article_title": None,
        "description": None,
        "article_author": None,
        "article_published": None,
        "source_domain": urlparse(url).netloc.removeprefix("www.") if url and url.startswith("http") else None,
        "hero_image": None,
        "reading_time_min": 0,
        "blocks": [],
    }
    if not url or not url.startswith(("http://", "https://")):
        return empty

    try:
        async with httpx.AsyncClient(timeout=4.5, follow_redirects=True) as client:
            resp = await client.get(
                url,
                headers={
                    "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
                    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
                },
            )
            if resp.status_code != 200 or "text/html" not in resp.headers.get("content-type", "").lower():
                return empty
            raw_bytes = resp.content[:350_000]
            # Respect HTTP charset or HTML <meta charset=...> cleanly (avoids mojibake on ISO-8859-1 sites)
            charset_match = re.search(rb'charset=["\']?([A-Za-z0-9_-]+)', raw_bytes[:4096], re.IGNORECASE)
            encoding = resp.encoding or (charset_match.group(1).decode("ascii", errors="ignore") if charset_match else "utf-8")
            try:
                html_text = raw_bytes.decode(encoding or "utf-8", errors="replace")
            except LookupError:
                html_text = raw_bytes.decode("utf-8", errors="replace")
            if "\ufffd" in html_text[:2000]:
                html_text = raw_bytes.decode("cp1252", errors="replace")
            parsed = parse_html_article(html_text, base_url=str(resp.url))
            return parsed
    except Exception:
        return empty
