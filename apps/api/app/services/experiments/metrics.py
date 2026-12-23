import math
import re
from collections.abc import Sequence
from typing import Any


def strip_markdown(text: str) -> str:
    """Remove Markdown formatting while preserving prose for RQ5 judge sensitivity checks."""
    out = re.sub(r"```[\w-]*\n?", "", text)
    out = out.replace("```", "")
    out = re.sub(r"!\[([^\]]*)\]\([^)]+\)", r"\1", out)
    out = re.sub(r"\[([^\]]+)\]\([^)]+\)", r"\1", out)
    out = re.sub(r"^#{1,6}\s+", "", out, flags=re.M)
    out = re.sub(r"^>\s?", "", out, flags=re.M)
    out = re.sub(r"^\s*[-*+]\s+", "", out, flags=re.M)
    out = re.sub(r"^\s*\d+\.\s+", "", out, flags=re.M)
    out = re.sub(r"(\*\*|__|\*|_|`)", "", out)
    out = re.sub(r"\n{3,}", "\n\n", out)
    return out.strip()


def sanitize_csv_cell(val: Any) -> str:
    """Prevent CSV formula injection per OWASP guidance."""
    if val is None:
        return ""
    s = str(val)
    if s and s[0] in ("=", "+", "-", "@", "\t", "\r"):
        return "'" + s
    return s


def _is_relevant(
    chunk_id: str,
    content: str,
    gold_id_set: set[str],
    gold_snippets: list[str],
) -> bool:
    if chunk_id in gold_id_set:
        return True
    low = content.lower()
    return any(snip in low for snip in gold_snippets if snip)


def compute_rank_metrics(
    ranked_chunks: Sequence[tuple[str, str]],
    gold_chunk_ids: Sequence[str],
    gold_passages: Sequence[dict[str, Any]],
    k: int,
) -> dict[str, float | None]:
    """Compute deterministic Recall@k, MRR, and nDCG@k given ordered (chunk_id, content) pairs."""
    gold_id_set = {str(g) for g in gold_chunk_ids if g}
    gold_snippets = [
        str(gp.get("text_snippet", "")).strip().lower()
        for gp in gold_passages
        if str(gp.get("text_snippet", "")).strip()
    ]
    total_gold = len(gold_id_set) + (len(gold_snippets) if not gold_id_set else 0)
    if total_gold == 0:
        return {"recall_at_k": None, "mrr": None, "ndcg_at_k": None}

    top = list(ranked_chunks[:k])
    rels = [_is_relevant(cid, txt, gold_id_set, gold_snippets) for cid, txt in top]

    hits = sum(1 for r in rels if r)
    recall = min(1.0, hits / total_gold)

    mrr = 0.0
    for rank, rel in enumerate(rels, start=1):
        if rel:
            mrr = 1.0 / rank
            break

    dcg = sum((1.0 / math.log2(rank + 1)) for rank, rel in enumerate(rels, start=1) if rel)
    ideal_hits = min(k, total_gold)
    idcg = sum(1.0 / math.log2(rank + 1) for rank in range(1, ideal_hits + 1))
    ndcg = (dcg / idcg) if idcg > 0 else 0.0

    return {
        "recall_at_k": round(recall, 4),
        "mrr": round(mrr, 4),
        "ndcg_at_k": round(ndcg, 4),
    }


def compute_retrieval_metrics(
    candidates_trace: Sequence[dict[str, Any]],
    gold_chunk_ids: Sequence[str],
    gold_passages: Sequence[dict[str, Any]],
    k: int,
) -> dict[str, float | None]:
    kept_sorted = sorted(
        [c for c in candidates_trace if c.get("kept")],
        key=lambda c: int(c.get("post_rank") or 999999),
    )
    post_pairs = [(str(c["chunk_id"]), str(c.get("content", ""))) for c in kept_sorted]
    post = compute_rank_metrics(post_pairs, gold_chunk_ids, gold_passages, k)

    pre_sorted = sorted(
        candidates_trace,
        key=lambda c: int(c.get("pre_rank") or 999999),
    )
    pre_pairs = [(str(c["chunk_id"]), str(c.get("content", ""))) for c in pre_sorted]
    pre = compute_rank_metrics(pre_pairs, gold_chunk_ids, gold_passages, k)

    return {
        "recall_at_k": post["recall_at_k"],
        "mrr": post["mrr"],
        "ndcg_at_k": post["ndcg_at_k"],
        "pre_rerank_recall_at_k": pre["recall_at_k"],
        "pre_rerank_mrr": pre["mrr"],
        "pre_rerank_ndcg_at_k": pre["ndcg_at_k"],
    }
