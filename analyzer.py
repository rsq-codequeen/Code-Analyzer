import ast
import re
import numpy as np

from features import FEATURE_NAMES, extract_function_features, max_nesting_depth
from ml_model import get_trained_model, get_training_feature_medians


def _slice_lines(lines: list[str], node: ast.AST) -> str:
    start = getattr(node, "lineno", None)
    end = getattr(node, "end_lineno", start)
    if not start:
        return ""
    return "\n".join(lines[max(0, start - 1) : min(len(lines), end or start)])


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
            depth = max_nesting_depth(stmt)
            has_mutable = any(
                isinstance(d, (ast.List, ast.Dict, ast.Set))
                for d in stmt.args.defaults
            )
            has_bare_except = any(
                isinstance(n, ast.ExceptHandler) and n.type is None
                for n in ast.walk(stmt)
            )
            has_smell = depth >= 4 or has_mutable or has_bare_except

            reasons = []
            if depth >= 4:
                reasons.append(f"Deep nesting (depth {depth})")
            if has_mutable:
                reasons.append("Mutable default arg")
            if has_bare_except:
                reasons.append("Bare except")

            fn_node = {
                "name": f"fn: {stmt.name}()",
                "hasError": has_smell,
                "issue": ", ".join(reasons) if reasons else None,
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


def _detect_manual_sum_loop(for_node: ast.For) -> tuple[str, str] | None:
    if len(for_node.body) != 1 or not isinstance(for_node.target, ast.Name):
        return None
    loop_var = for_node.target.id
    body_item = for_node.body[0]

    if (
        isinstance(body_item, ast.AugAssign)
        and isinstance(body_item.op, ast.Add)
        and isinstance(body_item.target, ast.Name)
        and isinstance(body_item.value, ast.Name)
        and body_item.value.id == loop_var
    ):
        return body_item.target.id, ast.unparse(for_node.iter)

    if (
        isinstance(body_item, ast.Assign)
        and len(body_item.targets) == 1
        and isinstance(body_item.targets[0], ast.Name)
        and isinstance(body_item.value, ast.BinOp)
        and isinstance(body_item.value.op, ast.Add)
    ):
        target_var = body_item.targets[0].id
        left, right = body_item.value.left, body_item.value.right
        if (
            isinstance(left, ast.Name)
            and isinstance(right, ast.Name)
            and {left.id, right.id} == {target_var, loop_var}
        ):
            return target_var, ast.unparse(for_node.iter)

    return None


def _nesting_chain(fn_node: ast.FunctionDef) -> list[str]:
    """Return sample control-flow chain inside fn_node for the LIFO stack visual."""
    block_types = (ast.If, ast.For, ast.AsyncFor, ast.While, ast.With, ast.Try)
    best_chain: list[str] = []

    def dfs(node: ast.AST, chain: list[str]) -> None:
        nonlocal best_chain
        next_chain = list(chain)
        if isinstance(node, block_types):
            label = type(node).__name__
            if isinstance(node, ast.If):
                label = f"if {ast.unparse(node.test)[:18]}"
            elif isinstance(node, ast.For):
                label = f"for {ast.unparse(node.target)}"
            next_chain.append(label)
            if len(next_chain) > len(best_chain):
                best_chain = next_chain
        for child in ast.iter_child_nodes(node):
            dfs(child, next_chain)

    dfs(fn_node, [])
    return best_chain


def analyze_code(code: str) -> dict:
    discrepancies = []
    code_smells = []
    stdlib_hints = []
    applied_fixes = []
    fn_actions: dict[str, list[str]] = {}
    fn_first_line: dict[str, int] = {}
    trace: list[dict] = []

    def record_fn_action(fn_name: str, action: str) -> None:
        fn_actions.setdefault(fn_name, [])
        if action not in fn_actions[fn_name]:
            fn_actions[fn_name].append(action)

    try:
        parsed = ast.parse(code)
    except SyntaxError as exc:
        err_line = exc.lineno or 1
        lines = code.splitlines()
        err_idx = err_line - 1

        if 0 <= err_idx < len(lines) and "was never closed" in str(exc.msg):
            pairs = {"(": ")", "[": "]", "{": "}"}
            stack = []
            for ch in lines[err_idx]:
                if ch in pairs:
                    stack.append(pairs[ch])
                elif ch in pairs.values() and stack and stack[-1] == ch:
                    stack.pop()

            if stack:
                closing_str = "".join(reversed(stack))
                lines[err_idx] = lines[err_idx] + closing_str
                candidate = "\n".join(lines) + ("\n" if code.endswith("\n") else "")
                try:
                    ast.parse(candidate)
                    repaired = analyze_code(candidate)
                    repaired["applied_fixes"].insert(
                        0, f"Line {err_line}: Auto-closed missing '{closing_str}'."
                    )
                    repaired["discrepancies"].insert(
                        0,
                        {
                            "title": f"Auto-closed bracket: {exc.msg}",
                            "line": err_line,
                            "detail": f"Inserted missing '{closing_str}' at end of line {err_line}.",
                        },
                    )
                    repaired["trace"].insert(
                        0,
                        {
                            "pipe": "ast",
                            "stage": "Bracket Fix",
                            "stageClass": "fix",
                            "line": err_line,
                            "title": f"LIFO Stack Auto-Closed Missing '{closing_str}'",
                            "detail": f"SyntaxError '{exc.msg}' caught on line {err_line}. Balanced parentheses via LIFO stack and re-parsed AST.",
                            "formula": f"Unmatched stack = {list(reversed(stack))} -> Appended '{closing_str}'",
                            "ds": {
                                "title": "DATA STRUCTURE: LIFO BRACKET STACK",
                                "tag": "Stack Recovery",
                                "type": "kv",
                                "items": [
                                    {"key": "SyntaxError", "val": f"Line {err_line}", "status": "warn"},
                                    {"key": "Stack Pop", "val": f"Inserted '{closing_str}'", "status": "match"},
                                ],
                            },
                        },
                    )
                    return repaired
                except SyntaxError:
                    pass

        trace.append({
            "pipe": "ast",
            "stage": "SyntaxError",
            "stageClass": "issue",
            "line": err_line,
            "title": f"AST Parse Halted: {exc.msg}",
            "detail": f"Python's parser encountered a syntax error on line {err_line} before tree construction could finish.",
            "formula": f"ast.parse(code) -> SyntaxError at line {err_line}",
            "ds": {
                "title": "DATA STRUCTURE: PARSER TOKEN STACK",
                "tag": "Syntax Halted",
                "type": "kv",
                "items": [
                    {"key": "Error Type", "val": "SyntaxError", "status": "warn"},
                    {"key": "Line", "val": f"L{err_line}", "status": "warn"},
                ],
            },
        })
        return {
            "corrected_code": code,
            "applied_fixes": [],
            "discrepancies": [
                {
                    "title": f"SyntaxError: {exc.msg}",
                    "line": err_line,
                    "detail": "Fix syntax before running refactoring checks.",
                }
            ],
            "code_smells": [],
            "stdlib_hints": [],
            "fn_actions": {},
            "fn_lines": {},
            "trace": trace,
        }

    lines = code.splitlines()
    line_to_fn: dict[int, str] = {}
    top_nodes = [{"label": "Module", "state": "active", "tip": "Root AST Module"}]

    for stmt in parsed.body:
        if isinstance(stmt, ast.Assign):
            names = [t.id for t in stmt.targets if isinstance(t, ast.Name)]
            lbl = ", ".join(names) if names else "Assign"
            top_nodes.append({"label": f"Assign({lbl})", "state": "normal", "tip": f"Line {stmt.lineno}"})
        elif isinstance(stmt, ast.FunctionDef):
            fn_first_line[stmt.name] = stmt.lineno
            for ln in range(stmt.lineno, (stmt.end_lineno or stmt.lineno) + 1):
                line_to_fn[ln] = stmt.name
            is_risky = max_nesting_depth(stmt) >= 4 or any(
                isinstance(d, (ast.List, ast.Dict, ast.Set)) for d in stmt.args.defaults
            )
            top_nodes.append({
                "label": f"fn: {stmt.name}()",
                "state": "error" if is_risky else "normal",
                "tip": f"Line {stmt.lineno}",
            })

    trace.append({
        "pipe": "ast",
        "stage": "AST Parse",
        "stageClass": "ast",
        "line": 1,
        "title": "Abstract Syntax Tree Constructed",
        "detail": f"Parsed {len(lines)} lines into {len(parsed.body)} top-level AST statements ({len(fn_first_line)} functions).",
        "formula": f"ast.parse(code) -> {len(parsed.body)} top-level nodes | {len(fn_first_line)} FunctionDef(s)",
        "ds": {
            "title": "DATA STRUCTURE: ABSTRACT SYNTAX TREE",
            "tag": "N-ary Tree",
            "type": "tree",
            "nodes": top_nodes[:6],
        },
    })

    # 1. Collect defined names
    defined_names = set()
    for node in ast.walk(parsed):
        if isinstance(node, ast.Name) and isinstance(node.ctx, ast.Store):
            defined_names.add(node.id)
        elif isinstance(node, ast.FunctionDef):
            defined_names.add(node.name)
        elif isinstance(node, ast.arg):
            defined_names.add(node.arg)

    # 2. Variable case mismatches
    for node in ast.walk(parsed):
        if isinstance(node, ast.Name) and isinstance(node.ctx, ast.Load):
            if node.id in defined_names:
                continue
            case_matches = [n for n in defined_names if n.lower() == node.id.lower()]
            if len(case_matches) == 1:
                canonical = case_matches[0]
                line_idx = node.lineno - 1
                lines[line_idx] = re.sub(rf"\b{re.escape(node.id)}\b", canonical, lines[line_idx])
                applied_fixes.append(
                    f"Line {node.lineno}: Fixed case mismatch '{node.id}' -> '{canonical}'."
                )
                discrepancies.append({
                    "title": f"Case mismatch: '{node.id}' -> '{canonical}'",
                    "line": node.lineno,
                    "detail": "Auto-fixed variable name casing to match definition.",
                })
                if node.lineno in line_to_fn:
                    record_fn_action(line_to_fn[node.lineno], f"Standardize variable casing ('{canonical}')")

                trace.append({
                    "pipe": "rules",
                    "stage": "Auto-Fix",
                    "stageClass": "fix",
                    "line": node.lineno,
                    "title": f"Case Mismatch Fixed: '{node.id}' -> '{canonical}'",
                    "detail": f"Symbol table lookup matched Load('{node.id}') with defined '{canonical}' on line {node.lineno}.",
                    "formula": f"Load('{node.id}').lower() == Store('{canonical}').lower() -> AUTO-FIXED",
                    "ds": {
                        "title": "DATA STRUCTURE: SYMBOL HASH SET",
                        "tag": "O(1) Set Lookup",
                        "type": "kv",
                        "items": [
                            {"key": f"Store: {canonical}", "val": "Canonical", "status": "match"},
                            {"key": f"Load: {node.id}", "val": f"Line {node.lineno}", "status": "warn"},
                            {"key": "Auto-Rewrite", "val": f"-> {canonical}", "status": "match"},
                        ],
                    },
                })

    # 3. Bare `except:` clauses
    for node in ast.walk(parsed):
        if isinstance(node, ast.ExceptHandler) and node.type is None:
            line_idx = node.lineno - 1
            updated = re.sub(r"\bexcept\s*:", "except Exception:", lines[line_idx], count=1)
            if updated != lines[line_idx]:
                lines[line_idx] = updated
                applied_fixes.append(
                    f"Line {node.lineno}: Replaced bare 'except:' with 'except Exception:'."
                )
            code_smells.append({
                "title": "Bare 'except:' clause",
                "line": node.lineno,
                "detail": "Bare except catches SystemExit/KeyboardInterrupt. Catch specific exceptions.",
            })
            if node.lineno in line_to_fn:
                record_fn_action(line_to_fn[node.lineno], "Catch specific exception types instead of bare except")

            trace.append({
                "pipe": "rules",
                "stage": "Auto-Fix",
                "stageClass": "fix",
                "line": node.lineno,
                "title": "Bare 'except:' Upgraded to 'except Exception:'",
                "detail": f"ExceptHandler on line {node.lineno} had type=None, which traps KeyboardInterrupt/SystemExit.",
                "formula": "ast.ExceptHandler(type=None) -> Rewritten to 'except Exception:'",
                "ds": {
                    "title": "DATA STRUCTURE: EXCEPTION HANDLER NODE",
                    "tag": "AST Rewrite",
                    "type": "kv",
                    "items": [
                        {"key": "Before", "val": "except:", "status": "warn"},
                        {"key": "After", "val": "except Exception:", "status": "match"},
                    ],
                },
            })

    # 4. Function-level checks
    line_replacements: dict[int, tuple[int, list[str]]] = {}

    for stmt in parsed.body:
        if not isinstance(stmt, ast.FunctionDef):
            continue

        # 4a. Deep nesting
        depth = max_nesting_depth(stmt)
        if depth >= 4:
            code_smells.append({
                "title": f"Deep nesting in '{stmt.name}()'",
                "line": stmt.lineno,
                "detail": f"Nesting depth is {depth}. Flatten using early returns or helper functions.",
            })
            record_fn_action(stmt.name, f"Flatten deep nesting (depth {depth}) with guard clauses")

            chain = _nesting_chain(stmt)
            stack_items = [
                {
                    "key": f"Level {i + 1}",
                    "val": lbl,
                    "status": "warn" if i + 1 >= 4 else "normal",
                }
                for i, lbl in enumerate(chain)
            ]
            trace.append({
                "pipe": "rules",
                "stage": "Code Smell",
                "stageClass": "issue",
                "line": stmt.lineno,
                "title": f"Deep Nesting Detected in {stmt.name}()",
                "detail": f"Control-flow recursion depth reached {depth} (threshold >= 4). Guard clauses recommended.",
                "formula": f"max_nesting_depth({stmt.name}) = {depth} >= 4 -> Flagged Smell",
                "ds": {
                    "title": "DATA STRUCTURE: CONTROL-FLOW CALL STACK",
                    "tag": f"Depth = {depth} (LIFO)",
                    "type": "kv",
                    "items": stack_items,
                },
            })

        # 4b. Too many parameters
        param_count = len(stmt.args.args)
        if param_count >= 5:
            code_smells.append({
                "title": f"Too many parameters in '{stmt.name}()' ({param_count})",
                "line": stmt.lineno,
                "detail": "Functions with 5+ parameters are hard to maintain. Group related inputs into a dict/dataclass.",
            })
            record_fn_action(stmt.name, f"Group {param_count} parameters into a config object")

        # 4c. Mutable defaults
        n_args = len(stmt.args.args)
        n_defs = len(stmt.args.defaults)
        for idx, default_node in enumerate(stmt.args.defaults):
            if isinstance(default_node, (ast.List, ast.Dict, ast.Set)):
                arg_name = stmt.args.args[n_args - n_defs + idx].arg
                empty_literal = "[]" if isinstance(default_node, ast.List) else ("{}" if isinstance(default_node, ast.Dict) else "set()")
                def_line_idx = stmt.lineno - 1
                lines[def_line_idx] = re.sub(
                    rf"\b{re.escape(arg_name)}\s*=\s*(\[\]|\{{\}}|set\(\))",
                    f"{arg_name}=None",
                    lines[def_line_idx],
                    count=1,
                )
                body_indent = " " * (stmt.body[0].col_offset if stmt.body else stmt.col_offset + 4)
                guard_lines = [
                    f"{body_indent}if {arg_name} is None:",
                    f"{body_indent}    {arg_name} = {empty_literal}",
                ]
                line_replacements[stmt.lineno] = (stmt.lineno, [lines[def_line_idx]] + guard_lines)
                applied_fixes.append(
                    f"Line {stmt.lineno}: Replaced mutable default '{arg_name}={empty_literal}' with '{arg_name}=None'."
                )
                code_smells.append({
                    "title": f"Mutable default argument '{arg_name}' in '{stmt.name}()'",
                    "line": stmt.lineno,
                    "detail": "Default lists/dicts persist across calls. Use None and initialize inside the function.",
                })
                record_fn_action(stmt.name, f"Replace mutable default '{arg_name}'")

                trace.append({
                    "pipe": "rules",
                    "stage": "Auto-Fix",
                    "stageClass": "fix",
                    "line": stmt.lineno,
                    "title": f"Mutable Default Guarded: {arg_name}={empty_literal}",
                    "detail": f"Replaced shared mutable default in {stmt.name}() with None and inserted a safe runtime initialization.",
                    "formula": f"def {stmt.name}(..., {arg_name}={empty_literal}) -> {arg_name}=None + guard",
                    "ds": {
                        "title": "DATA STRUCTURE: FUNCTION SIGNATURE ARGS",
                        "tag": "AST Default Guard",
                        "type": "kv",
                        "items": [
                            {"key": "Unsafe Default", "val": f"{arg_name}={empty_literal}", "status": "warn"},
                            {"key": "Safe Guard", "val": f"if {arg_name} is None:", "status": "match"},
                        ],
                    },
                })

        # 4d. Unused local variables
        assigned_vars: dict[str, int] = {}
        loaded_vars: set[str] = set()
        for inner in ast.walk(stmt):
            if isinstance(inner, ast.Name):
                if isinstance(inner.ctx, ast.Store) and not inner.id.startswith("_"):
                    assigned_vars.setdefault(inner.id, inner.lineno)
                elif isinstance(inner.ctx, ast.Load):
                    loaded_vars.add(inner.id)

        for var_name, var_line in assigned_vars.items():
            if var_name not in loaded_vars:
                discrepancies.append({
                    "title": f"Unused variable '{var_name}' in '{stmt.name}()'",
                    "line": var_line,
                    "detail": f"'{var_name}' is assigned on line {var_line} but never read.",
                })
                record_fn_action(stmt.name, f"Remove unused variable '{var_name}'")

    # 5. Loop checks
    for node in ast.walk(parsed):
        if isinstance(node, ast.For):
            owner_fn = line_to_fn.get(node.lineno)

            if (
                isinstance(node.iter, ast.Call)
                and isinstance(node.iter.func, ast.Name)
                and node.iter.func.id == "range"
                and len(node.iter.args) == 1
                and isinstance(node.iter.args[0], ast.Call)
                and isinstance(node.iter.args[0].func, ast.Name)
                and node.iter.args[0].func.id == "len"
            ):
                seq_name = ast.unparse(node.iter.args[0].args[0]) if node.iter.args[0].args else "items"
                stdlib_hints.append({
                    "title": f"Use enumerate({seq_name}) instead of range(len(...))",
                    "line": node.lineno,
                    "detail": f"Replace 'for ... in range(len({seq_name})):' with 'for idx, item in enumerate({seq_name}):'.",
                })
                if owner_fn:
                    record_fn_action(owner_fn, f"Replace range(len({seq_name})) with enumerate()")

            sum_match = _detect_manual_sum_loop(node)
            if sum_match:
                target_var, iter_src = sum_match
                end_ln = node.end_lineno or node.lineno
                if node.lineno not in line_replacements:
                    indent = " " * node.col_offset
                    line_replacements[node.lineno] = (
                        end_ln,
                        [f"{indent}{target_var} += sum({iter_src})"],
                    )
                    applied_fixes.append(
                        f"Lines {node.lineno}-{end_ln}: Replaced manual accumulation loop with '{target_var} += sum({iter_src})'."
                    )
                stdlib_hints.append({
                    "title": f"Manual accumulation loop into '{target_var}'",
                    "line": node.lineno,
                    "detail": f"Built-in sum({iter_src}) replaces this loop cleanly.",
                })
                if owner_fn:
                    record_fn_action(owner_fn, f"Use built-in sum({iter_src})")

                trace.append({
                    "pipe": "rules",
                    "stage": "Stdlib Rewrite",
                    "stageClass": "fix",
                    "line": node.lineno,
                    "title": f"Manual Loop Replaced with sum({iter_src})",
                    "detail": f"Detected single-line accumulation into '{target_var}' on line {node.lineno}. Rewritten to built-in sum().",
                    "formula": f"for ... in {iter_src}: {target_var} += ...  ==>  {target_var} += sum({iter_src})",
                    "ds": {
                        "title": "DATA STRUCTURE: AST SUBTREE REWRITE",
                        "tag": "Pattern Match",
                        "type": "tree",
                        "nodes": [
                            {"label": f"For({iter_src})", "state": "normal", "tip": f"Line {node.lineno}"},
                            {"label": f"Add({target_var})", "state": "error", "tip": "Manual loop"},
                            {"label": f"sum({iter_src})", "state": "active", "tip": "C-optimized builtin"},
                        ],
                    },
                })

    final_lines = []
    idx = 0
    while idx < len(lines):
        lineno = idx + 1
        if lineno in line_replacements:
            end_lineno, new_block = line_replacements[lineno]
            final_lines.extend(new_block)
            idx = end_lineno
        else:
            final_lines.append(lines[idx])
            idx += 1

    trailing_newline = "\n" if code.endswith("\n") else ""
    return {
        "corrected_code": "\n".join(final_lines) + trailing_newline,
        "applied_fixes": applied_fixes,
        "discrepancies": discrepancies,
        "code_smells": code_smells,
        "stdlib_hints": stdlib_hints,
        "fn_actions": fn_actions,
        "fn_lines": fn_first_line,
        "trace": trace,
    }


def compute_function_metrics(code: str) -> dict:
    try:
        parsed = ast.parse(code)
    except SyntaxError:
        return {
            "functions": [],
            "risk_scores": np.array([]),
            "refactor_costs": np.array([]),
            "ml_trace": [],
        }

    fn_names = []
    fn_lines = []
    feature_rows = []

    for stmt in parsed.body:
        if isinstance(stmt, ast.FunctionDef):
            fn_names.append(stmt.name)
            fn_lines.append(stmt.lineno)
            feature_rows.append(extract_function_features(stmt))

    if not feature_rows:
        return {
            "functions": [],
            "risk_scores": np.array([]),
            "refactor_costs": np.array([]),
            "ml_trace": [],
        }

    matrix = np.vstack(feature_rows)
    model = get_trained_model()
    probs = model.predict_proba(matrix)
    risk_scores = np.round(probs * 100.0, 1)
    feature_medians = get_training_feature_medians(matrix.shape[1])

    refactor_costs = np.round(
        matrix[:, 0] * 0.4
        + matrix[:, 1] * 1.8
        + np.maximum(0.0, matrix[:, 2] - 3.0) * 1.5
        + (matrix[:, 5] + matrix[:, 6] + matrix[:, 7]) * 2.0,
        1,
    )

    short_labels = ["LOC", "Depth", "Params", "Branch", "Loops", "MutDef", "BareEx", "Smells"]
    ml_trace = []
    for name, line_no, vec, prob_pct, cost_val in zip(fn_names, fn_lines, matrix, risk_scores, refactor_costs):
        vec_cells = [
            {"name": lbl, "val": int(val)}
            for lbl, val in zip(short_labels, vec)
        ]
        explanation = None
        if feature_medians is not None:
            what_if_matrix = np.repeat(vec[np.newaxis, :], len(vec), axis=0)
            feature_indexes = np.arange(len(vec))
            what_if_matrix[feature_indexes, feature_indexes] = feature_medians
            what_if_risks = np.round(model.predict_proba(what_if_matrix) * 100.0, 1)
            explanation = {
                "method": "one-feature-at-a-time counterfactual",
                "baseline_source": "Per-feature median in training_data.csv",
                "features": [
                    {
                        "name": label,
                        "observed_value": int(vec[index]),
                        "baseline_value": round(float(feature_medians[index]), 2),
                        "counterfactual_risk_pct": float(what_if_risks[index]),
                        "delta_pp": round(float(what_if_risks[index] - prob_pct), 1),
                    }
                    for index, label in enumerate(short_labels)
                ],
            }
        vec_str = ", ".join(str(int(v)) for v in vec)
        ml_trace.append({
            "pipe": "ml",
            "stage": "NumPy ML",
            "stageClass": "ml",
            "line": line_no,
            "function": name,
            "bug_risk_pct": float(prob_pct),
            "explanation": explanation,
            "title": f"{model.name} Risk for {name}(): {prob_pct}%",
            "detail": f"Evaluated the extracted 8-feature NumPy vector for {name}() with {model.name}. Internal model activations and weights are not exposed in this trace.",
            "formula": f"X = [{vec_str}]\nPredicted bug risk = {prob_pct}% | Refactor Cost = {cost_val}",
            "ds": {
                "title": f"DATA STRUCTURE: NUMPY VECTOR ({name})",
                "tag": "np.ndarray (1×8)",
                "type": "vector",
                "prob": float(prob_pct),
                "function": name,
                "bug_risk_pct": float(prob_pct),
                "features": vec_cells,
            },
        })

    return {
        "functions": fn_names,
        "risk_scores": risk_scores,
        "refactor_costs": refactor_costs,
        "ml_trace": ml_trace,
    }