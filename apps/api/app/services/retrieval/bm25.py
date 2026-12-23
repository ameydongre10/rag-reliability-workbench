import math
import re
from collections import Counter
from collections.abc import Sequence

_TOKEN_RE = re.compile(r"[a-z0-9]+")


def tokenize_bm25(text: str) -> list[str]:
    return _TOKEN_RE.findall(text.lower())


class BM25Scorer:
    """Deterministic Okapi BM25 scorer (k1=1.5, b=0.75)."""

    def __init__(self, corpus_texts: Sequence[str], k1: float = 1.5, b: float = 0.75) -> None:
        self.k1 = k1
        self.b = b
        self.corpus_tokens = [tokenize_bm25(doc) for doc in corpus_texts]
        self.n_docs = len(self.corpus_tokens)
        self.doc_lengths = [len(toks) for toks in self.corpus_tokens]
        self.avg_dl = (sum(self.doc_lengths) / self.n_docs) if self.n_docs > 0 else 0.0

        df: Counter[str] = Counter()
        self.term_freqs: list[Counter[str]] = []
        for toks in self.corpus_tokens:
            tf = Counter(toks)
            self.term_freqs.append(tf)
            for term in tf.keys():
                df[term] += 1

        self.idf: dict[str, float] = {}
        for term, freq in df.items():
            # Standard Lucene/BM25+ safe non-negative IDF formulation
            self.idf[term] = math.log(1.0 + (self.n_docs - freq + 0.5) / (freq + 0.5))

    def score_all(self, query: str) -> list[float]:
        if self.n_docs == 0 or self.avg_dl == 0.0:
            return [0.0] * self.n_docs
        q_tokens = tokenize_bm25(query)
        if not q_tokens:
            return [0.0] * self.n_docs

        scores = [0.0] * self.n_docs
        for term in q_tokens:
            idf = self.idf.get(term)
            if idf is None:
                continue
            for idx, tf_map in enumerate(self.term_freqs):
                tf = tf_map.get(term, 0)
                if tf == 0:
                    continue
                dl = self.doc_lengths[idx]
                denom = tf + self.k1 * (1.0 - self.b + self.b * (dl / self.avg_dl))
                scores[idx] += idf * ((tf * (self.k1 + 1.0)) / denom)
        return scores
