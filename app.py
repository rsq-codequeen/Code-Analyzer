import ast
from flask import Flask, jsonify, render_template, request

from analyzer import analyze_code, build_code_tree, compute_function_metrics
from charts import build_metric_charts, build_performance_charts
from features import max_nesting_depth
from ml_model import get_model_metrics
from search_planner import plan_refactoring_astar

app = Flask(__name__)


@app.route("/")
def index():
    return render_template("index.html")


@app.route("/api/analyze", methods=["POST"])
def api_analyze():
    payload = request.get_json(silent=True) or {}
    code = payload.get("code", "")
    filename = payload.get("filename") or "target_script.py"

    analysis = analyze_code(code)
    metrics = compute_function_metrics(code)
    tree = build_code_tree(code, filename=filename)

    fn_names = metrics.get("functions", [])
    risks = metrics.get("risk_scores", [])
    costs = metrics.get("refactor_costs", [])
    fn_actions = analysis.get("fn_actions", {})
    fn_lines = analysis.get("fn_lines", {})

    planner_issues = []
    for idx, fn_name in enumerate(fn_names):
        risk_val = float(risks[idx]) if idx < len(risks) else 10.0
        cost_val = float(costs[idx]) if idx < len(costs) else 3.0
        actions = fn_actions.get(fn_name, [])

        if not actions and risk_val < 50.0:
            continue

        action_text = "; ".join(actions) if actions else "Decompose function to reduce ML-predicted complexity risk"
        planner_issues.append({
            "id": f"fn_{idx}",
            "line": fn_lines.get(fn_name, 1),
            "target": f"fn: {fn_name}() [ML Risk {risk_val}%]",
            "action": action_text,
            "cost": cost_val,
            "risk": risk_val,
        })

    search_result = plan_refactoring_astar(planner_issues)
    charts = build_metric_charts(fn_names, risks, costs)

    full_trace = (
        analysis.get("trace", [])
        + metrics.get("ml_trace", [])
        + search_result.get("trace", [])
    )

    try:
        parsed = ast.parse(code)
        var_count = sum(
            1 for n in ast.walk(parsed) if isinstance(n, ast.Name) and isinstance(n.ctx, ast.Store)
        )
        loop_count = sum(
            1 for n in ast.walk(parsed) if isinstance(n, (ast.For, ast.AsyncFor, ast.While))
        )
        max_nest = max_nesting_depth(parsed)
    except SyntaxError:
        var_count = loop_count = max_nest = 0

    total_issues = (
        len(analysis.get("discrepancies", []))
        + len(analysis.get("code_smells", []))
        + len(analysis.get("stdlib_hints", []))
    )

    return jsonify({
        "corrected_code": analysis.get("corrected_code", code),
        "applied_fixes": analysis.get("applied_fixes", []),
        "discrepancies": analysis.get("discrepancies", []),
        "code_smells": analysis.get("code_smells", []),
        "stdlib_hints": analysis.get("stdlib_hints", []),
        "code_summary": {
            "functions": len(fn_names),
            "variables": var_count,
            "loops": loop_count,
            "max_nesting": max_nest,
            "total_issues": total_issues,
        },
        "tree": tree,
        "search": search_result,
        "charts": charts,
        "trace": full_trace,
    })


@app.route("/api/model-performance", methods=["GET"])
def api_model_performance():
    metrics_payload = get_model_metrics()
    perf_charts = build_performance_charts(metrics_payload)
    return jsonify({
        **metrics_payload,
        "charts": perf_charts,
    })


if __name__ == "__main__":
    app.run(debug=True)