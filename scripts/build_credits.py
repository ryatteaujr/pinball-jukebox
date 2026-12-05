"""Render Ron's CREDITS.md as the jukebox credits page (markdown-it-py)."""
from html import escape
from pathlib import Path
import re
from markdown_it import MarkdownIt

ROOT = Path(__file__).resolve().parents[1]
md = MarkdownIt("commonmark", {"html": False})
source = (ROOT / "CREDITS.md").read_text(encoding="utf-8-sig")
intro, *chapters = re.split(r"^## ", source, flags=re.M)
title, intro = intro.split("\n", 1)
byline, dedication = intro.strip().split("\n\n", 1)
song_ids = ["popcorn", "foggy", "christmas", "entertainer"]
sections, links = [], []
for chapter in chapters:
    heading, body = chapter.split("\n", 1)
    slug = re.sub(r"[^a-z0-9]+", "-", heading.lower()).strip("-")
    content = md.render(body)
    if slug == "songs-and-performances":
        cards = []
        for song_id, song in zip(song_ids, re.split(r"^### ", body, flags=re.M)[1:], strict=True):
            name, copy = song.split("\n", 1)
            code, song_title = name.split(" — ", 1)
            cards.append(f'<article class="song"><header><span>{escape(code)}</span>'
                         f'<h3>{escape(song_title)}</h3></header>'
                         f'<a class="song-still" href="./?song={song_id}" aria-label="Open {escape(song_title,quote=True)} in the jukebox">'
                         f'<img src="./assets/credits-{song_id}.jpg" loading="lazy" width="1100" height="468" alt=""></a>{md.render(copy)}'
                         f'<a class="playlink" href="./?song={song_id}">Open in jukebox <span aria-hidden="true">↗</span></a></article>')
        content = "".join(cards)
    sections.append(f'<section id="{slug}"><h2>{escape(heading)}</h2>{content}</section>')
    links.append(f'<a href="#{slug}">{escape(heading)}</a>')

template = (ROOT / "scripts/credits-template.html").read_text(encoding="utf-8")
for slot, value in {
    "title": escape(title.removeprefix("# ")), "byline": md.renderInline(byline),
    "dedication": md.render(dedication), "nav": "\n".join(links),
    "chapters": "\n".join(sections),
}.items():
    template = template.replace("{{" + slot + "}}", value)
(ROOT / "credits.html").write_text(template, encoding="utf-8")
