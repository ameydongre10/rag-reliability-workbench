import re
from collections.abc import Sequence
from dataclasses import dataclass
from typing import Literal

import numpy as np

ChunkStrategy = Literal["fixed", "recursive", "semantic"]


@dataclass(frozen=True)
class ChunkDraft:
    chunk_index: int
    content: str
    token_count: int
    char_start: int
    char_end: int


def estimate_tokens(text: str) -> int:
    """Fast heuristic token count (~4 chars/token) avoiding local tokenizer RAM overhead."""
    return max(1, len(text.split())) if len(text) < 20 else max(1, round(len(text) / 4))


def chunk_fixed(text: str, chunk_size: int, chunk_overlap: int) -> list[ChunkDraft]:
    if not text.strip():
        return []
    step = max(1, chunk_size - chunk_overlap)
    drafts: list[ChunkDraft] = []
    pos = 0
    idx = 0
    n = len(text)
    while pos < n:
        end = min(n, pos + chunk_size)
        snippet = text[pos:end].strip()
        if snippet:
            drafts.append(
                ChunkDraft(
                    chunk_index=idx,
                    content=snippet,
                    token_count=estimate_tokens(snippet),
                    char_start=pos,
                    char_end=end,
                )
            )
            idx += 1
        if end >= n:
            break
        pos += step
    return drafts


_RECURSIVE_SEPARATORS = ["\n## ", "\n# ", "\n\n", "\n", ". ", " "]


def _recursive_split_segments(text: str, chunk_size: int, sep_idx: int = 0) -> list[str]:
    if len(text) <= chunk_size or sep_idx >= len(_RECURSIVE_SEPARATORS):
        return [text[i : i + chunk_size] for i in range(0, len(text), chunk_size)]

    sep = _RECURSIVE_SEPARATORS[sep_idx]
    parts = text.split(sep)
    if len(parts) == 1:
        return _recursive_split_segments(text, chunk_size, sep_idx + 1)

    segments: list[str] = []
    current = ""
    for i, part in enumerate(parts):
        piece = part if i == 0 else (sep + part if sep.startswith("\n") else part)
        if not piece:
            continue
        joiner = "" if sep.startswith("\n") else sep
        candidate = piece if not current else f"{current}{joiner}{piece}"
        if len(candidate) <= chunk_size:
            current = candidate
        else:
            if current:
                segments.append(current)
            if len(piece) > chunk_size:
                segments.extend(_recursive_split_segments(piece, chunk_size, sep_idx + 1))
                current = ""
            else:
                current = piece
    if current:
        segments.append(current)
    return segments


def chunk_recursive(text: str, chunk_size: int, chunk_overlap: int) -> list[ChunkDraft]:
    if not text.strip():
        return []
    segments = [s.strip() for s in _recursive_split_segments(text, chunk_size) if s.strip()]
    if not segments:
        return []

    drafts: list[ChunkDraft] = []
    cursor = 0
    for idx, seg in enumerate(segments):
        content = seg
        if idx > 0 and chunk_overlap > 0:
            prev_tail = segments[idx - 1][-chunk_overlap:].strip()
            if prev_tail and not content.startswith(prev_tail):
                merged = f"{prev_tail} {content}".strip()
                if len(merged) <= int(chunk_size * 1.25):
                    content = merged
        found = text.find(seg, max(0, cursor - chunk_overlap))
        start = found if found >= 0 else cursor
        end = min(len(text), start + len(seg))
        cursor = end
        drafts.append(
            ChunkDraft(
                chunk_index=idx,
                content=content,
                token_count=estimate_tokens(content),
                char_start=start,
                char_end=end,
            )
        )
    return drafts


def _split_sentences(text: str) -> list[str]:
    raw_sentences = re.split(r"(?<=[.!?])\s+|\n{2,}", text.strip())
    return [s.strip() for s in raw_sentences if s.strip()]


def chunk_semantic_from_embeddings(
    text: str,
    sentences: Sequence[str],
    sentence_embeddings: Sequence[Sequence[float]],
    chunk_size: int,
    chunk_overlap: int,
) -> list[ChunkDraft]:
    """Group sentences into semantic chunks using cosine-similarity drop breakpoints."""
    if not sentences:
        return []
    if len(sentences) == 1:
        return chunk_recursive(text, chunk_size, chunk_overlap)

    vecs = np.array(sentence_embeddings, dtype=np.float32)
    norms = np.linalg.norm(vecs, axis=1, keepdims=True)
    norms = np.where(norms == 0, 1.0, norms)
    vecs = vecs / norms

    sims = [float(np.dot(vecs[i], vecs[i + 1])) for i in range(len(vecs) - 1)]
    mean_sim = float(np.mean(sims))
    std_sim = float(np.std(sims))
    threshold = max(0.45, mean_sim - 0.75 * std_sim)

    groups: list[list[str]] = [[sentences[0]]]
    current_len = len(sentences[0])
    for i, sim in enumerate(sims):
        nxt = sentences[i + 1]
        would_exceed = (current_len + 1 + len(nxt)) > chunk_size
        topic_shift = sim < threshold and current_len >= max(120, chunk_size // 4)
        if would_exceed or topic_shift:
            groups.append([nxt])
            current_len = len(nxt)
        else:
            groups[-1].append(nxt)
            current_len += 1 + len(nxt)

    drafts: list[ChunkDraft] = []
    cursor = 0
    for idx, grp in enumerate(groups):
        core = " ".join(grp).strip()
        if len(core) > chunk_size * 1.3:
            sub_chunks = chunk_recursive(core, chunk_size, chunk_overlap)
            for sub in sub_chunks:
                drafts.append(
                    ChunkDraft(
                        chunk_index=len(drafts),
                        content=sub.content,
                        token_count=sub.token_count,
                        char_start=cursor + sub.char_start,
                        char_end=cursor + sub.char_end,
                    )
                )
            cursor += len(core)
            continue

        content = core
        if idx > 0 and chunk_overlap > 0:
            prev_last_sentence = groups[idx - 1][-1][-chunk_overlap:].strip()
            if prev_last_sentence and len(prev_last_sentence) + len(content) + 1 <= int(chunk_size * 1.25):
                content = f"{prev_last_sentence} {content}".strip()

        start = text.find(grp[0], max(0, cursor - chunk_overlap))
        if start < 0:
            start = cursor
        end = min(len(text), start + len(core))
        cursor = end
        drafts.append(
            ChunkDraft(
                chunk_index=len(drafts),
                content=content,
                token_count=estimate_tokens(content),
                char_start=start,
                char_end=end,
            )
        )
    return drafts


def split_sentences_for_semantic(text: str) -> list[str]:
    return _split_sentences(text)
