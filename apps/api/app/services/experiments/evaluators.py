import json
import re
from collections.abc import Sequence
from typing import Any

from app.services.experiments.metrics import strip_markdown
from app.services.providers.base import ProviderError
from app.services.providers.llm import LLMProvider


def _parse_json(raw: str) -> dict[str, Any]:
    cleaned = raw.strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```(?:json)?\s*|\s*```$", "", cleaned, flags=re.S).strip()
    return dict(json.loads(cleaned))


def score_to_faithfulness_bucket(score: float | None) -> str | None:
    if score is None:
        return None
    if score >= 0.8:
        return "faithful"
    if score >= 0.35:
        return "partial"
    return "unfaithful"


async def evaluate_claim_faithfulness(
    *,
    judge: LLMProvider,
    question: str,
    answer: str,
    abstained: bool,
    kept_chunks: Sequence[dict[str, Any]],
) -> tuple[list[dict[str, Any]], float, dict[str, int]]:
    """RQ3: Decompose answer into atomic claims and verify each against cited chunks (LLM Estimate)."""
    if abstained or not answer.strip():
        return [], 1.0 if abstained else 0.0, {"input_tokens": 0, "output_tokens": 0}

    context = "\n\n".join(
        f"[chunk:{c['chunk_id']}] {c.get('content', '')}" for c in kept_chunks
    )
    prompt = (
        "RQ3_CLAIM_VERIFICATION\n"
        "Break ANSWER into atomic factual claims. For each claim, verify whether it is directly "
        "supported by the provided CONTEXT chunks and list the supporting chunk IDs.\n"
        'Return strict JSON: {"claims": [{"claim": str, "supported": bool, "cited_chunk_ids": [str], "reason": str}]}\n\n'
        f"QUESTION: {question}\n\nCONTEXT:\n{context}\n\nANSWER:\n{answer}"
    )
    res = await judge.generate(
        prompt,
        system_instruction="You are a strict claim-level faithfulness auditor. Output JSON only.",
        temperature=0.0,
        json_mode=True,
    )
    try:
        parsed = _parse_json(res.text)
    except Exception as exc:
        raise ProviderError(
            judge.provider_name,
            judge.model_name,
            f"Faithfulness judge returned invalid JSON: {exc}",
        ) from exc

    raw_claims = parsed.get("claims")
    if not isinstance(raw_claims, list) or not raw_claims:
        # Handle simple mock or single-verdict JSON gracefully in tests
        supported = bool(parsed.get("supported", True))
        claims = [
            {
                "claim": answer[:180],
                "supported": supported,
                "cited_chunk_ids": [str(c["chunk_id"]) for c in kept_chunks[:1]],
                "reason": str(parsed.get("reason", "Single-claim evaluation.")),
            }
        ]
    else:
        valid_ids = {str(c["chunk_id"]) for c in kept_chunks}
        claims = []
        for item in raw_claims:
            cids = [str(cid) for cid in (item.get("cited_chunk_ids") or []) if str(cid) in valid_ids]
            claims.append(
                {
                    "claim": str(item.get("claim", "")),
                    "supported": bool(item.get("supported", False)) and (len(cids) > 0 or not valid_ids),
                    "cited_chunk_ids": cids,
                    "reason": str(item.get("reason", "")),
                }
            )

    score = sum(1 for c in claims if c["supported"]) / max(1, len(claims))
    return claims, round(score, 4), {
        "input_tokens": res.input_tokens,
        "output_tokens": res.output_tokens,
    }


async def run_closed_book_answer(
    *,
    llm: LLMProvider,
    question: str,
) -> tuple[str, dict[str, int]]:
    """RQ4: Answer the question with NO retrieved context (closed-book baseline)."""
    prompt = (
        "Answer the following question using only your parametric knowledge. "
        "Be concise and direct. If you are uncertain, say so.\n\n"
        f"QUESTION: {question}"
    )
    res = await llm.generate(prompt, temperature=0.0, json_mode=False)
    return res.text, {"input_tokens": res.input_tokens, "output_tokens": res.output_tokens}


async def judge_answer_correctness(
    *,
    judge: LLMProvider,
    question: str,
    candidate_answer: str,
    reference_answer: str | None,
) -> tuple[float, dict[str, int]]:
    """Score answer correctness from 0.0 to 1.0 (explicitly tagged as LLM Estimate)."""
    if not reference_answer:
        return 0.5, {"input_tokens": 0, "output_tokens": 0}
    prompt = (
        "CORRECTNESS_JUDGE\n"
        "Compare CANDIDATE against REFERENCE for answering QUESTION. "
        'Return strict JSON: {"score": float (0.0 to 1.0), "reason": str}\n\n'
        f"QUESTION: {question}\n\nREFERENCE: {reference_answer}\n\nCANDIDATE: {candidate_answer}"
    )
    res = await judge.generate(
        prompt,
        system_instruction="You are an impartial grading judge. Output JSON only.",
        temperature=0.0,
        json_mode=True,
    )
    try:
        parsed = _parse_json(res.text)
        score = max(0.0, min(1.0, float(parsed.get("score", 0.0))))
    except Exception as exc:
        raise ProviderError(
            judge.provider_name,
            judge.model_name,
            f"Correctness judge returned invalid JSON: {exc}",
        ) from exc
    return round(score, 4), {"input_tokens": res.input_tokens, "output_tokens": res.output_tokens}


async def evaluate_judge_with_bias_controls(
    *,
    judge: LLMProvider,
    question: str,
    answer_a: str,
    answer_b: str,
    swap_order: bool = True,
    use_markdown_strip: bool = True,
) -> tuple[dict[str, Any], dict[str, int]]:
    """RQ5: Pairwise LLM judge with A/B order swapping and Markdown stripping."""
    total_in = 0
    total_out = 0

    async def _pairwise(first: str, second: str) -> tuple[str, float]:
        nonlocal total_in, total_out
        prompt = (
            "PAIRWISE_JUDGE\n"
            "Which response answers QUESTION more accurately and completely: Response 1 or Response 2?\n"
            'Return strict JSON: {"winner": "1"|"2"|"tie", "score_1": float, "score_2": float}\n\n'
            f"QUESTION: {question}\n\nRESPONSE 1:\n{first}\n\nRESPONSE 2:\n{second}"
        )
        res = await judge.generate(
            prompt,
            system_instruction="You are an unbiased evaluation judge. Output JSON only.",
            temperature=0.0,
            json_mode=True,
        )
        total_in += res.input_tokens
        total_out += res.output_tokens
        try:
            parsed = _parse_json(res.text)
        except Exception as exc:
            raise ProviderError(
                judge.provider_name,
                judge.model_name,
                f"Pairwise judge returned invalid JSON: {exc}",
            ) from exc
        winner = str(parsed.get("winner", "tie"))
        if winner not in ("1", "2", "tie"):
            winner = "tie"
        s1 = max(0.0, min(1.0, float(parsed.get("score_1", parsed.get("score", 0.5)))))
        return winner, round(s1, 4)

    verdict_ab, raw_score = await _pairwise(answer_a, answer_b)
    verdict_ba = None
    position_consistent = True
    if swap_order:
        raw_ba, _ = await _pairwise(answer_b, answer_a)
        # Map swapped winner back to A/B frame
        verdict_ba = "2" if raw_ba == "1" else ("1" if raw_ba == "2" else "tie")
        position_consistent = verdict_ab == verdict_ba

    stripped_verdict = None
    stripped_score = None
    md_agreement = True
    if use_markdown_strip:
        clean_a = strip_markdown(answer_a)
        clean_b = strip_markdown(answer_b)
        stripped_verdict, stripped_score = await _pairwise(clean_a, clean_b)
        md_agreement = verdict_ab == stripped_verdict

    trace = {
        "estimate": True,
        "verdict_ab": verdict_ab,
        "verdict_ba_normalized": verdict_ba,
        "position_consistent": position_consistent,
        "raw_score": raw_score,
        "stripped_md_verdict": stripped_verdict,
        "stripped_md_score": stripped_score,
        "md_agreement": md_agreement,
        "controlled_agreement": position_consistent and md_agreement,
    }
    return trace, {"input_tokens": total_in, "output_tokens": total_out}
