import heapq


def plan_refactoring_astar(issues: list[dict]) -> dict:
    """
    Finds an optimal refactoring sequence minimizing cumulative risk-weighted effort
    using A* Search over bitmask states of resolved issues.
    Also records step-by-step heap pop trace events for the UI visualizer.
    """
    if not issues:
        return {
            "algorithm": "A* Search",
            "total_cost": 0.0,
            "expanded_nodes": 0,
            "steps": [],
            "trace": [],
        }

    items = issues[:8]
    n = len(items)
    goal_mask = (1 << n) - 1

    def heuristic(mask: int) -> float:
        remaining_risk = 0.0
        for i in range(n):
            if not (mask & (1 << i)):
                remaining_risk += float(items[i].get("risk", 10.0)) * 0.05
        return round(remaining_risk, 2)

    start_h = heuristic(0)
    # Priority queue entries: (f_score, g_score, mask, path_indices)
    pq = [(start_h, 0.0, 0, [])]
    best_g = {0: 0.0}
    expanded = 0
    astar_trace = []

    while pq:
        f_score, g_score, mask, path = heapq.heappop(pq)
        if g_score > best_g.get(mask, float("inf")):
            continue
        expanded += 1

        if path:
            picked_item = items[path[-1]]
            queue_snapshot = [
                {
                    "rank": "POPPED",
                    "label": picked_item["target"],
                    "f": f"f={round(f_score, 2)} (g={round(g_score, 2)} + h={round(f_score - g_score, 2)})",
                    "popped": True,
                }
            ]
            for queued_f, queued_g, queued_mask, queued_path in sorted(pq)[:3]:
                next_label = items[queued_path[-1]]["target"] if queued_path else "Start"
                queue_snapshot.append({
                    "rank": "QUEUED",
                    "label": next_label,
                    "f": f"f={round(queued_f, 2)}",
                    "popped": False,
                })

            astar_trace.append({
                "pipe": "astar",
                "stage": "A* Search",
                "stageClass": "astar",
                "line": picked_item.get("line", 1),
                "title": f"A* Pop #{len(path)}: Schedule {picked_item['target']}",
                "detail": f"Expanded state mask={bin(mask)} with lowest f(n) = g(n) + h(n). Action: {picked_item['action']}",
                "formula": (
                    f"State mask = {bin(mask)} | Expanded nodes = {expanded}\n"
                    f"g(n) = {round(g_score, 2)} | h(n) = {round(f_score - g_score, 2)} | f(n) = {round(f_score, 2)}"
                ),
                "ds": {
                    "title": "DATA STRUCTURE: A* MIN-HEAP PRIORITY QUEUE",
                    "tag": "heapq (f = g + h)",
                    "type": "pq",
                    "entries": queue_snapshot,
                },
            })

        if mask == goal_mask:
            ordered_steps = []
            for idx in path:
                item = items[idx]
                ordered_steps.append({
                    "target": item["target"],
                    "action": item["action"],
                    "cost": round(float(item.get("cost", 1.0)), 2),
                    "risk": round(float(item.get("risk", 10.0)), 1),
                })
            return {
                "algorithm": "A* Search",
                "total_cost": round(g_score, 2),
                "expanded_nodes": expanded,
                "steps": ordered_steps,
                "trace": astar_trace,
            }

        for i in range(n):
            if mask & (1 << i):
                continue
            next_mask = mask | (1 << i)
            step_cost = float(items[i].get("cost", 1.0))
            risk_penalty = max(0.2, 1.5 - float(items[i].get("risk", 10.0)) / 100.0)
            new_g = g_score + step_cost * risk_penalty
            if new_g < best_g.get(next_mask, float("inf")):
                best_g[next_mask] = new_g
                new_f = new_g + heuristic(next_mask)
                heapq.heappush(pq, (new_f, new_g, next_mask, path + [i]))

    return {
        "algorithm": "A* Search",
        "total_cost": 0.0,
        "expanded_nodes": expanded,
        "steps": [],
        "trace": astar_trace,
    }