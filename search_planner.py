import heapq


def plan_refactoring_astar(issues: list[dict]) -> dict:
    """
    Use A* search (f = g + h) to order refactoring steps.

    Each item in `issues` is a dict:
      {"id": str, "target": str, "action": str, "cost": float, "risk": float}
    """
    if not issues:
        return {
            "algorithm": "A* Search",
            "steps": [],
            "total_cost": 0.0,
            "expanded_nodes": 0,
        }

    count = len(issues)
    start_mask = (1 << count) - 1  # All bits set = all issues pending

    def heuristic(mask: int) -> float:
        remaining_risk = 0.0
        for idx in range(count):
            if mask & (1 << idx):
                remaining_risk += float(issues[idx].get("risk", 1.0)) * 0.25
        return round(remaining_risk, 2)

    # Priority queue items: (f_score, g_cost, mask, chosen_step_indices)
    pq: list[tuple[float, float, int, list[int]]] = [
        (heuristic(start_mask), 0.0, start_mask, [])
    ]
    best_g: dict[int, float] = {start_mask: 0.0}
    expanded = 0

    while pq:
        _, g_cost, mask, path = heapq.heappop(pq)
        expanded += 1

        # Goal state: no pending tasks left
        if mask == 0:
            ordered_steps = []
            for idx in path:
                item = issues[idx]
                ordered_steps.append({
                    "target": item["target"],
                    "action": item["action"],
                    "cost": round(float(item["cost"]), 1),
                })
            return {
                "algorithm": "A* Search",
                "steps": ordered_steps,
                "total_cost": round(g_cost, 1),
                "expanded_nodes": expanded,
            }

        for idx in range(count):
            bit = 1 << idx
            if not (mask & bit):
                continue

            next_mask = mask ^ bit
            step_cost = float(issues[idx].get("cost", 1.0))
            next_g = g_cost + step_cost

            if next_g < best_g.get(next_mask, float("inf")):
                best_g[next_mask] = next_g
                f_score = next_g + heuristic(next_mask)
                heapq.heappush(pq, (f_score, next_g, next_mask, path + [idx]))

    return {
        "algorithm": "A* Search",
        "steps": [],
        "total_cost": 0.0,
        "expanded_nodes": expanded,
    }