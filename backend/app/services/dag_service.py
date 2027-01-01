from __future__ import annotations

from collections import defaultdict, deque

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.models import ConceptEdge, ConceptNode, Track


def can_add_edge(db: Session, prerequisite_id: int, dependent_id: int) -> bool:
    if prerequisite_id == dependent_id:
        return False
    edges = db.execute(select(ConceptEdge.prerequisite_id, ConceptEdge.dependent_id)).all()
    adj: dict[int, list[int]] = defaultdict(list)
    for p, d in edges:
        adj[p].append(d)

    queue: deque[int] = deque([dependent_id])
    visited: set[int] = {dependent_id}
    while queue:
        curr = queue.popleft()
        if curr == prerequisite_id:
            return False
        for nxt in adj.get(curr, []):
            if nxt not in visited:
                visited.add(nxt)
                queue.append(nxt)
    return True


def add_edge_safe(
    db: Session, prerequisite_id: int, dependent_id: int, relation_type: str = "hard_prereq"
) -> ConceptEdge:
    existing = db.scalar(
        select(ConceptEdge).where(
            ConceptEdge.prerequisite_id == prerequisite_id,
            ConceptEdge.dependent_id == dependent_id,
        )
    )
    if existing:
        return existing
    if not can_add_edge(db, prerequisite_id, dependent_id):
        raise ValueError(f"Adding edge {prerequisite_id} -> {dependent_id} creates a cycle.")
    edge = ConceptEdge(
        prerequisite_id=prerequisite_id,
        dependent_id=dependent_id,
        relation_type=relation_type,
    )
    db.add(edge)
    db.flush()
    return edge


def topological_order(db: Session) -> list[int]:
    nodes = db.scalars(select(ConceptNode.id)).all()
    edges = db.execute(select(ConceptEdge.prerequisite_id, ConceptEdge.dependent_id)).all()
    in_degree: dict[int, int] = {nid: 0 for nid in nodes}
    adj: dict[int, list[int]] = defaultdict(list)
    for p, d in edges:
        if p in in_degree and d in in_degree:
            adj[p].append(d)
            in_degree[d] += 1

    queue: deque[int] = deque(sorted([nid for nid, deg in in_degree.items() if deg == 0]))
    order: list[int] = []
    while queue:
        u = queue.popleft()
        order.append(u)
        for v in sorted(adj.get(u, [])):
            in_degree[v] -= 1
            if in_degree[v] == 0:
                queue.append(v)

    if len(order) != len(nodes):
        raise ValueError("Graph contains a cycle — topological sort failed.")
    return order


def get_prerequisites(db: Session, concept_id: int) -> list[tuple[ConceptNode, str]]:
    stmt = (
        select(ConceptNode, ConceptEdge.relation_type)
        .join(ConceptEdge, ConceptEdge.prerequisite_id == ConceptNode.id)
        .where(ConceptEdge.dependent_id == concept_id)
    )
    return list(db.execute(stmt).all())


def get_dependents(db: Session, concept_id: int) -> list[tuple[ConceptNode, str]]:
    stmt = (
        select(ConceptNode, ConceptEdge.relation_type)
        .join(ConceptEdge, ConceptEdge.dependent_id == ConceptNode.id)
        .where(ConceptEdge.prerequisite_id == concept_id)
    )
    return list(db.execute(stmt).all())


def find_weakest_prerequisite(db: Session, concept_id: int) -> ConceptNode | None:
    """Walk upstream prerequisites to find the weakest node needing remediation."""
    direct = get_prerequisites(db, concept_id)
    if not direct:
        return None
    # Prefer unmastered hard prerequisites with lowest mastery_score
    candidates: list[ConceptNode] = [node for node, _rel in direct]
    unmastered = [c for c in candidates if c.mastery_score < 85.0]
    pool = unmastered if unmastered else candidates
    pool.sort(key=lambda n: (n.mastery_score, n.difficulty))
    return pool[0] if pool else None


def recompute_unlock_statuses(db: Session) -> list[dict]:
    """Ensure concept statuses reflect hard_prereq satisfaction cleanly."""
    nodes = {n.id: n for n in db.scalars(select(ConceptNode)).all()}
    edges = db.scalars(select(ConceptEdge)).all()
    hard_prereqs: dict[int, list[int]] = defaultdict(list)
    for e in edges:
        if e.relation_type == "hard_prereq":
            hard_prereqs[e.dependent_id].append(e.prerequisite_id)

    changes: list[dict] = []
    for nid, node in nodes.items():
        if node.mastery_score >= 85.0:
            if node.status != "mastered":
                old = node.status
                node.status = "mastered"
                changes.append({"concept_id": nid, "title": node.title, "from": old, "to": "mastered"})
            continue

        if node.status == "needs_remediation":
            continue

        req_ids = hard_prereqs.get(nid, [])
        # Satisfied if every hard_prereq has mastery >= 65% (functional foundation) or status == 'mastered'
        all_satisfied = all(
            nodes[pid].mastery_score >= 65.0 or nodes[pid].status == "mastered"
            for pid in req_ids
            if pid in nodes
        )
        if not req_ids or all_satisfied:
            if node.status == "locked":
                node.status = "available"
                changes.append({"concept_id": nid, "title": node.title, "from": "locked", "to": "available"})
        else:
            if node.status == "available" and node.mastery_score < 35.0:
                node.status = "locked"
                changes.append({"concept_id": nid, "title": node.title, "from": "available", "to": "locked"})

    db.flush()
    return changes


def build_mermaid_dag(
    db: Session,
    track_id: int | None = None,
    focus_concept_id: int | None = None,
) -> str:
    """Build a valid Mermaid flowchart TD diagram with mastery color classes and click slugs."""
    nodes_query = select(ConceptNode)
    if track_id is not None:
        nodes_query = nodes_query.where(ConceptNode.track_id == track_id)
    all_nodes = {n.id: n for n in db.scalars(select(ConceptNode)).all()}

    if focus_concept_id is not None and focus_concept_id in all_nodes:
        # Include 2-hop upstream + 1-hop downstream neighborhood around focus_concept_id
        keep_ids: set[int] = {focus_concept_id}
        for p1, _ in get_prerequisites(db, focus_concept_id):
            keep_ids.add(p1.id)
            for p2, _ in get_prerequisites(db, p1.id):
                keep_ids.add(p2.id)
        for d1, _ in get_dependents(db, focus_concept_id):
            keep_ids.add(d1.id)
        selected_nodes = [all_nodes[i] for i in sorted(keep_ids)]
    else:
        selected_nodes = list(db.scalars(nodes_query.order_by(ConceptNode.id)).all())

    selected_ids = {n.id for n in selected_nodes}
    edges = db.scalars(select(ConceptEdge)).all()

    lines = ["flowchart LR"]
    lines.append("  classDef mastered fill:#065f46,stroke:#10b981,color:#ecfdf5,stroke-width:2px;")
    lines.append("  classDef progress fill:#1e3a8a,stroke:#60a5fa,color:#eff6ff,stroke-width:2px;")
    lines.append("  classDef available fill:#1f2937,stroke:#9ca3af,color:#f9fafb,stroke-width:1.5px;")
    lines.append("  classDef locked fill:#111827,stroke:#4b5563,color:#9ca3af,stroke-dasharray: 4 4;")
    lines.append("  classDef remediate fill:#7f1d1d,stroke:#f87171,color:#fef2f2,stroke-width:2px;")

    for node in selected_nodes:
        safe_title = node.title.replace('"', "'")
        pct = int(round(node.mastery_score))
        label = f"{safe_title} ({pct}%)"
        lines.append(f'  N{node.id}["{label}"]')
        cls = "available"
        if node.status == "mastered" or node.mastery_score >= 85:
            cls = "mastered"
        elif node.status == "needs_remediation":
            cls = "remediate"
        elif node.status == "in_progress" or node.mastery_score >= 35:
            cls = "progress"
        elif node.status == "locked":
            cls = "locked"
        lines.append(f"  class N{node.id} {cls};")

    for e in edges:
        if e.prerequisite_id in selected_ids and e.dependent_id in selected_ids:
            arrow = "-->" if e.relation_type == "hard_prereq" else "-.->"
            lines.append(f"  N{e.prerequisite_id} {arrow} N{e.dependent_id}")

    return "\n".join(lines)
