import ast
import numpy as np


def _slice_lines(lines: list[str], node: ast.AST) -> str:
    start = getattr(node, "lineno", None)
    end = getattr(node, "end_lineno", start)
    if not start:
        return ""
    return "\n".join(lines[max(0, start - 1) : min(len(lines), end or start)])


def _max_nesting_depth(node: ast.AST, depth: int = 0) -> int:
    block_types = (ast.If, ast.For, ast.AsyncFor, ast.While, ast.With, ast.AsyncWith)
    next_depth = depth + 1 if isinstance(node, block_types) else depth
    child_depths = [_max_nesting_depth(child, next_depth) for child in ast.iter_child_nodes(node)]
    return max([next_depth] + child_depths)


def build_code_tree(code: str, filename: str = "target_script.py") -> dict:
    lines = code.splitlines()
    root = {
        "name": filename,
        "hasError": False,
        "issue": None,
        "codeSnippet": code.strip(),
        "children": [],
    }

    try:
        parsed = ast.parse(code)
    except SyntaxError as exc:
        root["hasError"] = True
        root["issue"] = f"SyntaxError on line {exc.lineno}"
        return root

    for stmt in parsed.body:
        if isinstance(stmt, ast.Assign):
            names = [t.id for t in stmt.targets if isinstance(t, ast.Name)]
            label = ", ".join(names) if names else "assign"
            root["children"].append({
                "name": f"Var: {label} (L{stmt.lineno})",
                "hasError": False,
                "issue": None,
                "codeSnippet": _slice_lines(lines, stmt),
                "children": [],
            })

        elif isinstance(stmt, ast.FunctionDef):
            depth = _max_nesting_depth(stmt)
            has_smell = depth >= 4
            fn_node = {
                "name": f"fn: {stmt.name}()",
                "hasError": has_smell,
                "issue": f"Deep nesting (depth {depth})" if has_smell else None,
                "codeSnippet": _slice_lines(lines, stmt),
                "children": [],
            }

            for inner in ast.walk(stmt):
                if isinstance(inner, ast.For) and inner is not stmt:
                    fn_node["children"].append({
                        "name": f"for loop (L{inner.lineno})",
                        "hasError": False,
                        "issue": None,
                        "codeSnippet": _slice_lines(lines, inner),
                        "children": [],
                    })

            root["children"].append(fn_node)

    return root


def analyze_code(code: str) -> dict:
    discrepancies = []
    code_smells = []
    stdlib_hints = []
    applied_fixes = []

    try:
        parsed = ast.parse(code)
    except SyntaxError as exc:
        return {
            "corrected_code": code,
            "applied_fixes": [],
            "discrepancies": [
                {
                    "title": f"SyntaxError: {exc.msg}",
                    "line": exc.lineno or 1,
                    "detail": "Fix syntax before running refactoring checks.",
                }
            ],
            "code_smells": [],
            "stdlib_hints": [],
        }

    lines = code.splitlines()

    # 1. Collect variable/function/argument names that are assigned or defined
    defined_names = set()
    for node in ast.walk(parsed):
        if isinstance(node, ast.Name) and isinstance(node.ctx, ast.Store):
            defined_names.add(node.id)
        elif isinstance(node, ast.FunctionDef):
            defined_names.add(node.name)
        elif isinstance(node, ast.arg):
            defined_names.add(node.arg)

    # 2. Check for simple case mismatches on variable reads
    for node in ast.walk(parsed):
        if isinstance(node, ast.Name) and isinstance(node.ctx, ast.Load):
            if node.id in defined_names:
                continue

            case_matches = [name for name in defined_names if name.lower() == node.id.lower()]
            if len(case_matches) == 1:
                canonical = case_matches[0]
                line_idx = node.lineno - 1
                lines[line_idx] = lines[line_idx].replace(node.id, canonical)
                msg = f"Line {node.lineno}: Replaced '{node.id}' with '{canonical}'."
                applied_fixes.append(msg)
                discrepancies.append({
                    "title": f"Case mismatch: '{node.id}' -> '{canonical}'",
                    "line": node.lineno,
                    "detail": "Auto-fixed to match existing variable casing.",
                })

    # 3. Check for manual sum loops and deep function nesting
    for stmt in parsed.body:
        if isinstance(stmt, ast.FunctionDef):
            depth = _max_nesting_depth(stmt)
            if depth >= 4:
                code_smells.append({
                    "title": f"Deep nesting in '{stmt.name}()'",
                    "line": stmt.lineno,
                    "detail": f"Nesting depth is {depth}. Consider early returns or helper functions.",
                })

        for inner in ast.walk(stmt):
            if isinstance(inner, ast.For) and len(inner.body) == 1:
                body_item = inner.body[0]
                is_add_assign = isinstance(body_item, ast.AugAssign) and isinstance(body_item.op, ast.Add)
                is_rebind_add = (
                    isinstance(body_item, ast.Assign)
                    and len(body_item.targets) == 1
                    and isinstance(body_item.value, ast.BinOp)
                    and isinstance(body_item.value.op, ast.Add)
                )
                if is_add_assign or is_rebind_add:
                    stdlib_hints.append({
                        "title": "Manual accumulation loop",
                        "line": inner.lineno,
                        "detail": "Check if built-in sum() can replace this loop cleanly.",
                    })

    trailing_newline = "\n" if code.endswith("\n") else ""
    return {
        "corrected_code": "\n".join(lines) + trailing_newline,
        "applied_fixes": applied_fixes,
        "discrepancies": discrepancies,
        "code_smells": code_smells,
        "stdlib_hints": stdlib_hints,
    }


def compute_function_metrics(code: str) -> dict:
    try:
        parsed = ast.parse(code)
    except SyntaxError:
        return {
            "functions": [],
            "risk_scores": np.array([]),
            "refactor_costs": np.array([]),
        }

    fn_names = []
    rows = []  # [loc, depth, smell_weight]

    for stmt in parsed.body:
        if isinstance(stmt, ast.FunctionDef):
            start = stmt.lineno
            end = stmt.end_lineno or stmt.lineno
            loc = max(1, end - start + 1)
            depth = _max_nesting_depth(stmt)
            smell_weight = float(max(0, depth - 3))

            fn_names.append(stmt.name)
            rows.append([float(loc), float(depth), smell_weight])

    if not rows:
        return {
            "functions": [],
            "risk_scores": np.array([]),
            "refactor_costs": np.array([]),
        }

    matrix = np.array(rows, dtype=float)

    col_min = matrix.min(axis=0)
    col_span = np.ptp(matrix, axis=0)
    safe_span = np.where(col_span > 0, col_span, 1.0)
    norm = np.where(col_span > 0, (matrix - col_min) / safe_span, 0.0)

    weights = np.array([0.25, 0.45, 0.30])
    risk_scores = np.round((norm @ weights) * 100.0, 1)

    refactor_costs = np.round(
        matrix[:, 0] * 0.5 + matrix[:, 1] * 2.0 + matrix[:, 2] * 3.0,
        1,
    )

    return {
        "functions": fn_names,
        "risk_scores": risk_scores,
        "refactor_costs": refactor_costs,
    }