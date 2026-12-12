import ast
import numpy as np

FEATURE_NAMES = [
    "loc",
    "max_depth",
    "num_params",
    "branch_count",
    "loop_count",
    "mutable_defaults",
    "bare_excepts",
    "anti_patterns",
]


def max_nesting_depth(node: ast.AST, depth: int = 0) -> int:
    block_types = (
        ast.If,
        ast.For,
        ast.AsyncFor,
        ast.While,
        ast.With,
        ast.AsyncWith,
        ast.Try,
    )
    next_depth = depth + 1 if isinstance(node, block_types) else depth
    child_depths = [max_nesting_depth(child, next_depth) for child in ast.iter_child_nodes(node)]
    return max([next_depth] + child_depths)


def _count_anti_patterns(fn_node: ast.FunctionDef) -> int:
    count = 0
    defined_vars = set()
    used_vars = set()

    for arg in fn_node.args.args:
        defined_vars.add(arg.arg)

    for node in ast.walk(fn_node):
        if isinstance(node, ast.Name):
            if isinstance(node.ctx, ast.Store):
                defined_vars.add(node.id)
            elif isinstance(node.ctx, ast.Load):
                used_vars.add(node.id)

        # 1. Manual accumulation loop or range(len(...)) loop
        if isinstance(node, ast.For):
            # Check range(len(x))
            if (
                isinstance(node.iter, ast.Call)
                and isinstance(node.iter.func, ast.Name)
                and node.iter.func.id == "range"
                and len(node.iter.args) == 1
                and isinstance(node.iter.args[0], ast.Call)
                and isinstance(node.iter.args[0].func, ast.Name)
                and node.iter.args[0].func.id == "len"
            ):
                count += 1

            # Check 1-line manual sum loop
            if len(node.body) == 1:
                body_item = node.body[0]
                is_aug_add = isinstance(body_item, ast.AugAssign) and isinstance(body_item.op, ast.Add)
                is_bin_add = (
                    isinstance(body_item, ast.Assign)
                    and len(body_item.targets) == 1
                    and isinstance(body_item.value, ast.BinOp)
                    and isinstance(body_item.value.op, ast.Add)
                )
                if is_aug_add or is_bin_add:
                    count += 1

    # 2. Unused local variables (ignoring '_' prefixed throwaway names)
    unused = [v for v in defined_vars - used_vars if not v.startswith("_")]
    count += len(unused)
    return count


def extract_function_features(fn_node: ast.FunctionDef) -> np.ndarray:
    """Extract an 8-element NumPy feature vector from a single AST FunctionDef node."""
    start = fn_node.lineno
    end = fn_node.end_lineno or start
    loc = float(max(1, end - start + 1))
    depth = float(max_nesting_depth(fn_node))
    num_params = float(len(fn_node.args.args))

    branch_count = 0
    loop_count = 0
    bare_excepts = 0

    for node in ast.walk(fn_node):
        if isinstance(node, (ast.If, ast.IfExp, ast.ExceptHandler)):
            branch_count += 1
        if isinstance(node, (ast.For, ast.AsyncFor, ast.While)):
            loop_count += 1
        if isinstance(node, ast.ExceptHandler) and node.type is None:
            bare_excepts += 1

    mutable_defaults = sum(
        1
        for d in fn_node.args.defaults
        if isinstance(d, (ast.List, ast.Dict, ast.Set))
    )

    anti_patterns = float(_count_anti_patterns(fn_node))

    return np.array(
        [
            loc,
            depth,
            num_params,
            float(branch_count),
            float(loop_count),
            float(mutable_defaults),
            float(bare_excepts),
            anti_patterns,
        ],
        dtype=float,
    )