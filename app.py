from flask import Flask, jsonify, render_template, request

from analyzer import analyze_code, build_code_tree, compute_function_metrics
from charts import build_metric_charts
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

    planner_issues = []
    for idx, fn_name in enumerate(fn_names):
        risk_val = float(risks[idx]) if idx < len(risks) else 10.0
        cost_val = float(costs[idx]) if idx < len(costs) else 3.0
        planner_issues.append({
            "id": f"fn_{idx}",
            "target": f"fn: {fn_name}()",
            "action": "Simplify nesting & validate inputs",
            "cost": cost_val,
            "risk": risk_val,
        })

    search_result = plan_refactoring_astar(planner_issues)
    charts = build_metric_charts(fn_names, risks, costs)

    return jsonify({
        "corrected_code": analysis.get("corrected_code", code),
        "applied_fixes": analysis.get("applied_fixes", []),
        "discrepancies": analysis.get("discrepancies", []),
        "code_smells": analysis.get("code_smells", []),
        "stdlib_hints": analysis.get("stdlib_hints", []),
        "tree": tree,
        "search": search_result,
        "charts": charts,
    })


if __name__ == "__main__":
    app.run(debug=True)