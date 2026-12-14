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
    fig_risk.patch.set_facecolor("#F4F0EB")
    ax_risk.set_facecolor("#FFFFFF")
    ax_risk.bar(labels, risks, color="#B8323A", edgecolor="#1A1D46", linewidth=0.8, width=0.5)
    ax_risk.set_ylim(0, 105)
    ax_risk.set_title("ML Bug Risk Score (%)", color="#1A1D46", fontsize=10, fontweight="bold")
    ax_risk.set_ylabel("Risk %", color="#3B3B5E", fontsize=8)
    ax_risk.tick_params(colors="#1A1D46", labelsize=8)
    for spine in ax_risk.spines.values():
        spine.set_color("#BFA8A2")
    risk_uri = _fig_to_data_uri(fig_risk)

    fig_cost, ax_cost = plt.subplots(figsize=(5.2, 2.4))
    fig_cost.patch.set_facecolor("#F4F0EB")
    ax_cost.set_facecolor("#FFFFFF")
    ax_cost.plot(labels, costs, marker="o", color="#1A1D46", markerfacecolor="#D5B0B0", markersize=7, linewidth=2.2)
    ax_cost.set_title("Refactoring Step Cost", color="#1A1D46", fontsize=10, fontweight="bold")
    ax_cost.set_ylabel("Cost", color="#3B3B5E", fontsize=8)
    ax_cost.tick_params(colors="#1A1D46", labelsize=8)
    for spine in ax_cost.spines.values():
        spine.set_color("#BFA8A2")
    cost_uri = _fig_to_data_uri(fig_cost)

    return {
        "risk_chart": risk_uri,
        "cost_chart": cost_uri,
    }