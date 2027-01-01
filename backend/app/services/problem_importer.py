from __future__ import annotations

import gzip
import json
import re
from typing import Any

import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.models import ArenaProblem, ConceptNode

MBPP_URL = "https://raw.githubusercontent.com/google-research/google-research/master/mbpp/mbpp.jsonl"
HUMANEVAL_URL = "https://raw.githubusercontent.com/openai/human-eval/master/data/HumanEval.jsonl.gz"
CODEFORCES_API_URL = "https://codeforces.com/api/problemset.problems"


TAG_TO_CONCEPT_SLUG: dict[str, str] = {
    "dp": "dsa-dynamic-programming-core",
    "graphs": "dsa-graphs-bfs-dfs-topo",
    "dfs and similar": "dsa-graphs-bfs-dfs-topo",
    "shortest paths": "dsa-graphs-bfs-dfs-topo",
    "trees": "dsa-trees-bst-heaps",
    "data structures": "dsa-trees-bst-heaps",
    "binary search": "dsa-binary-search-answer-space",
    "two pointers": "dsa-two-pointers-sliding-window",
    "sortings": "dsa-two-pointers-sliding-window",
    "strings": "dsa-arrays-hashing",
    "hashing": "dsa-arrays-hashing",
    "implementation": "dsa-arrays-hashing",
    "greedy": "dsa-arrays-hashing",
    "math": "math-discrete-combinatorics",
    "combinatorics": "math-discrete-combinatorics",
    "number theory": "math-discrete-combinatorics",
    "probabilities": "math-probability-bayes",
    "matrices": "math-linear-algebra-svd",
}


def _extract_starter_from_code(code: str, fallback_fn: str = "solve") -> str:
    """Extract top-level def signatures from reference code without exposing solution logic."""
    defs = re.findall(r"^def\s+[a-zA-Z_][a-zA-Z0-9_]*\s*\([^)]*\)\s*(?:->\s*[^:]+)?:", code, flags=re.MULTILINE)
    if defs:
        # Use the last top-level function signature (usually the main tested entry point in MBPP)
        sig = defs[-1]
        return f"{sig}\n    # Write your first-principles solution here\n    pass\n"
    return f"def {fallback_fn}(*args):\n    pass\n"


def _infer_concept_id(text: str, concept_map: dict[str, int]) -> int | None:
    low = text.lower()
    if any(k in low for k in ("dynamic programming", "subsequence", "knapsack", "fibonacci", "coin")):
        return concept_map.get("dsa-dynamic-programming-core")
    if any(k in low for k in ("graph", "bfs", "dfs", "path", "topological", "cycle")):
        return concept_map.get("dsa-graphs-bfs-dfs-topo")
    if any(k in low for k in ("tree", "bst", "heap", "priority queue", "binary tree")):
        return concept_map.get("dsa-trees-bst-heaps")
    if any(k in low for k in ("binary search", "sorted array", "bisect")):
        return concept_map.get("dsa-binary-search-answer-space")
    if any(k in low for k in ("window", "substring", "palindrome", "two pointer")):
        return concept_map.get("dsa-two-pointers-sliding-window")
    if any(k in low for k in ("stack", "queue", "bracket", "parenthes")):
        return concept_map.get("dsa-stacks-queues-monotonic")
    if any(k in low for k in ("matrix", "determinant", "transpose", "vector")):
        return concept_map.get("math-linear-algebra-svd")
    if any(k in low for k in ("prime", "gcd", "factorial", "combinat", "permut")):
        return concept_map.get("math-discrete-combinatorics")
    return concept_map.get("dsa-arrays-hashing")


def import_mbpp_problems(db: Session, concept_map: dict[str, int], existing_slugs: set[str]) -> int:
    resp = httpx.get(MBPP_URL, timeout=30.0, follow_redirects=True)
    resp.raise_for_status()
    added = 0
    for line in resp.text.splitlines():
        line = line.strip()
        if not line:
            continue
        item = json.loads(line)
        task_id = item.get("task_id")
        slug = f"mbpp-{task_id}"
        if slug in existing_slugs:
            continue

        text = (item.get("text") or "").strip()
        ref_code = item.get("code") or ""
        test_list = item.get("test_list") or []
        setup_code = (item.get("test_setup_code") or "").strip()
        if not text or not test_list:
            continue

        starter = _extract_starter_from_code(ref_code)
        # Estimate difficulty from solution line count & keywords
        ref_lines = len([ln for ln in ref_code.splitlines() if ln.strip()])
        diff = "easy" if ref_lines <= 6 else ("medium" if ref_lines <= 14 else "hard")

        # Build concise title from problem prompt
        short_title = re.sub(r"^Write a (?:python )?function to ", "", text, flags=re.IGNORECASE).strip(" .")
        short_title = short_title[0].upper() + short_title[1:] if short_title else f"Task {task_id}"
        if len(short_title) > 78:
            short_title = short_title[:75].rstrip() + "..."

        first_assert = test_list[0] if test_list else ""
        hints = [
            f"Verify the exact function name and parameter types expected by the test: `{first_assert[:110]}`",
            "Handle empty inputs, boundary values, and return types (list vs tuple vs set) carefully.",
            "Write a clean linear or O(N log N) pass before optimizing.",
        ]

        prob = ArenaProblem(
            slug=slug,
            title=f"[MBPP #{task_id}] {short_title}",
            language="python",
            category="dsa_mbpp",
            difficulty=diff,
            concept_id=_infer_concept_id(text, concept_map),
            description_md=f"**Source:** Google Research MBPP (Task #{task_id})\n\n{text}\n\n**Sample Unit Test:**\n```python\n{first_assert}\n```",
            starter_code=starter,
            hints_json=json.dumps(hints),
            test_spec_json=json.dumps({
                "assertion_list": test_list,
                "setup_code": setup_code,
            }),
            time_limit_minutes=15 if diff == "easy" else (25 if diff == "medium" else 35),
        )
        db.add(prob)
        existing_slugs.add(slug)
        added += 1

    db.commit()
    return added


def import_humaneval_problems(db: Session, concept_map: dict[str, int], existing_slugs: set[str]) -> int:
    resp = httpx.get(HUMANEVAL_URL, timeout=30.0, follow_redirects=True)
    resp.raise_for_status()
    raw_text = gzip.decompress(resp.content).decode("utf-8")
    added = 0
    for line in raw_text.splitlines():
        line = line.strip()
        if not line:
            continue
        item = json.loads(line)
        task_id = item.get("task_id", "")
        num = task_id.split("/")[-1]
        slug = f"humaneval-{num}"
        if slug in existing_slugs:
            continue

        prompt_code = item.get("prompt") or ""
        entry_point = item.get("entry_point") or ""
        test_code = item.get("test") or ""
        if not prompt_code or not entry_point or not test_code:
            continue

        # Combine HumanEval check(candidate) harness
        full_assertion_code = f"{test_code}\ncheck({entry_point})\n"
        diff = "medium" if len(prompt_code.splitlines()) > 12 else "easy"

        prob = ArenaProblem(
            slug=slug,
            title=f"[HumanEval #{num}] {entry_point}",
            language="python",
            category="dsa_humaneval",
            difficulty=diff,
            concept_id=_infer_concept_id(prompt_code, concept_map),
            description_md=(
                f"**Source:** OpenAI HumanEval (`{task_id}`)\n\n"
                f"Implement `{entry_point}` strictly satisfying the specification and edge cases in the docstring below. "
                "Your solution is automatically graded against the full HumanEval multi-case unit test suite."
            ),
            starter_code=f"{prompt_code}    pass\n",
            hints_json=json.dumps([
                f"Read all docstring examples for `{entry_point}` carefully — pay attention to ties, negatives, and empty collections.",
                "Decompose into helper invariants before writing the final return statement.",
                "Trace your code on the edge cases listed in the docstring.",
            ]),
            test_spec_json=json.dumps({"assertion_code": full_assertion_code}),
            time_limit_minutes=20 if diff == "easy" else 30,
        )
        db.add(prob)
        existing_slugs.add(slug)
        added += 1

    db.commit()
    return added


def import_codeforces_problems(
    db: Session,
    concept_map: dict[str, int],
    existing_slugs: set[str],
    max_problems: int = 600,
) -> int:
    resp = httpx.get(CODEFORCES_API_URL, timeout=30.0, follow_redirects=True)
    resp.raise_for_status()
    payload = resp.json()
    if payload.get("status") != "OK":
        raise RuntimeError("Codeforces API returned non-OK status.")

    all_cf = payload["result"]["problems"]
    # Filter rated problems between 800 and 2200, balanced across easy/medium/hard
    buckets: dict[str, list[dict[str, Any]]] = {"easy": [], "medium": [], "hard": []}
    per_bucket = max_problems // 3

    for p in all_cf:
        rating = p.get("rating")
        tags = p.get("tags") or []
        contest_id = p.get("contestId")
        index = p.get("index")
        name = p.get("name")
        if not rating or not contest_id or not index or not name or not tags:
            continue
        if rating <= 1200 and len(buckets["easy"]) < per_bucket:
            buckets["easy"].append(p)
        elif 1300 <= rating <= 1700 and len(buckets["medium"]) < per_bucket:
            buckets["medium"].append(p)
        elif 1800 <= rating <= 2200 and len(buckets["hard"]) < per_bucket:
            buckets["hard"].append(p)
        if all(len(v) >= per_bucket for v in buckets.values()):
            break

    added = 0
    for diff, items in buckets.items():
        for p in items:
            cid = p["contestId"]
            idx = p["index"]
            slug = f"cf-{cid}-{idx.lower()}"
            if slug in existing_slugs:
                continue

            rating = p["rating"]
            tags = p.get("tags") or []
            url = f"https://codeforces.com/problemset/problem/{cid}/{idx}"

            concept_id = None
            for t in tags:
                mapped_slug = TAG_TO_CONCEPT_SLUG.get(t.lower())
                if mapped_slug and mapped_slug in concept_map:
                    concept_id = concept_map[mapped_slug]
                    break
            if concept_id is None:
                concept_id = concept_map.get("dsa-arrays-hashing")

            prob = ArenaProblem(
                slug=slug,
                title=f"[CF {rating}] {cid}{idx}: {p['name']}",
                language="python",
                category="dsa_codeforces",
                difficulty=diff,
                concept_id=concept_id,
                description_md=(
                    f"**Source:** Codeforces Official Problemset (Contest `{cid}`, Problem `{idx}`, Rating `{rating}`)\n"
                    f"**Official Problem Statement:** {url}\n\n"
                    f"**Algorithmic Tags:** {', '.join(tags)}\n\n"
                    "Open the official statement link above, design your `O(N)` / `O(N log N)` solution from first principles "
                    "in the unassisted editor below (autocomplete OFF), and test with your custom `assert` cases before submitting."
                ),
                starter_code=(
                    f"# Codeforces {cid}{idx}: {p['name']} (Rating {rating})\n"
                    f"# Statement: {url}\n"
                    "def solve(*args):\n"
                    "    pass\n\n"
                    "# Write sample test cases from the statement below:\n"
                    "if __name__ == '__main__':\n"
                    "    print('Ready to test')\n"
                ),
                hints_json=json.dumps([
                    f"Focus on the tagged algorithmic patterns: {', '.join(tags[:2])}.",
                    f"Target complexity for Codeforces rating {rating}: check input constraints N before choosing O(N), O(N log N), or O(N^2).",
                    "Construct a minimal hand counterexample (N=1, all equal elements, or max constraint) to verify your invariant.",
                ]),
                test_spec_json=json.dumps({}),
                time_limit_minutes=20 if diff == "easy" else (30 if diff == "medium" else 45),
            )
            db.add(prob)
            existing_slugs.add(slug)
            added += 1

    db.commit()
    return added


def import_all_public_problem_banks(db: Session, cf_limit: int = 600) -> dict[str, Any]:
    concept_map = {
        slug: cid for cid, slug in db.execute(select(ConceptNode.id, ConceptNode.slug)).all()
    }
    existing_slugs = set(db.scalars(select(ArenaProblem.slug)).all())

    results: dict[str, Any] = {"errors": []}

    try:
        results["mbpp_added"] = import_mbpp_problems(db, concept_map, existing_slugs)
    except Exception as exc:
        results["mbpp_added"] = 0
        results["errors"].append(f"MBPP import error: {exc}")

    try:
        results["humaneval_added"] = import_humaneval_problems(db, concept_map, existing_slugs)
    except Exception as exc:
        results["humaneval_added"] = 0
        results["errors"].append(f"HumanEval import error: {exc}")

    try:
        results["codeforces_added"] = import_codeforces_problems(
            db, concept_map, existing_slugs, max_problems=cf_limit
        )
    except Exception as exc:
        results["codeforces_added"] = 0
        results["errors"].append(f"Codeforces import error: {exc}")

    results["total_arena_problems"] = len(db.scalars(select(ArenaProblem.id)).all())
    return results
