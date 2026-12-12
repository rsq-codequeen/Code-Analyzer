import base64
import io

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt


def _fig_to_data_uri(fig) -> str:
    buf = io.BytesIO()
    fig.savefig(buf, format="png", bbox_inches="tight", dpi=130)
    plt.close(fig)
    buf.seek(0)
    encoded = base64.b64encode(buf.read()).decode("utf-8")
    return f"data:image/png;base64,{encoded}"


def build_metric_charts(functions: list[str], risk_scores, refactor_costs) -> dict:
    if not functions:
        return {"risk_chart": None, "cost_chart": None}

    labels = list(functions)
    risks = [float(val) for val in risk_scores]
    costs = [float(val) for val in refactor_costs]

    fig_risk, ax_risk = plt.subplots(figsize=(5.2, 2.4))
    fig_risk.patch.set_facecolor("#161b22")
    ax_risk.set_facecolor("#0d1117")
    ax_risk.bar(labels, risks, color="#f85149", width=0.5)
    ax_risk.set_ylim(0, 105)
    ax_risk.set_title("ML Bug Risk Score (%)", color="#e6edf3", fontsize=10)
    ax_risk.set_ylabel("Risk %", color="#8b949e", fontsize=8)

    ax_risk.tick_params(colors="#e6edf3", labelsize=8)
    for spine in ax_risk.spines.values():
        spine.set_color("#30363d")
    risk_uri = _fig_to_data_uri(fig_risk)

    fig_cost, ax_cost = plt.subplots(figsize=(5.2, 2.4))
    fig_cost.patch.set_facecolor("#161b22")
    ax_cost.set_facecolor("#0d1117")
    ax_cost.plot(labels, costs, marker="o", color="#58a6ff", linewidth=2)
    ax_cost.set_title("Refactoring Step Cost", color="#e6edf3", fontsize=10)
    ax_cost.set_ylabel("Cost", color="#8b949e", fontsize=8)
    ax_cost.tick_params(colors="#e6edf3", labelsize=8)
    for spine in ax_cost.spines.values():
        spine.set_color("#30363d")
    cost_uri = _fig_to_data_uri(fig_cost)

    return {
        "risk_chart": risk_uri,
        "cost_chart": cost_uri,
    }