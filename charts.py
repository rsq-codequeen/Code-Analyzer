import base64
import io
import numpy as np
import matplotlib
from matplotlib.colors import LinearSegmentedColormap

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
    ax_cost.plot(
        labels,
        costs,
        marker="o",
        color="#1A1D46",
        markerfacecolor="#D5B0B0",
        markersize=7,
        linewidth=2.2,
    )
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


def build_performance_charts(metrics_payload: dict) -> dict:
    models = metrics_payload.get("models", [])
    best_name = metrics_payload.get("best_model")
    if not models:
        return {"confusion_matrix_chart": None, "model_comparison_chart": None}

    best_entry = next((m for m in models if m["name"] == best_name), models[0])
    cm = np.array(best_entry["confusion_matrix"])

    # Custom Cream -> Warm Brown -> Dark Blue colormap
    theme_cmap = LinearSegmentedColormap.from_list(
        "cream_brown_darkblue",
        ["#F4F0EB", "#B08968", "#1A1D46"],
    )

    # 1. Confusion Matrix Heatmap (Cream / Brown / Dark Blue theme)
    fig_cm, ax_cm = plt.subplots(figsize=(4.4, 3.4))
    fig_cm.patch.set_facecolor("#F4F0EB")
    ax_cm.set_facecolor("#F4F0EB")
    ax_cm.imshow(cm, cmap=theme_cmap)

    labels = ["Clean", "Buggy"]
    ax_cm.set_xticks([0, 1], labels=labels, color="#1A1D46", fontsize=9)
    ax_cm.set_yticks([0, 1], labels=labels, color="#1A1D46", fontsize=9)
    ax_cm.set_xlabel("Predicted Label", color="#5C4033", fontsize=9, fontweight="bold")
    ax_cm.set_ylabel("True Label", color="#5C4033", fontsize=9, fontweight="bold")
    ax_cm.set_title(
        f"Confusion Matrix: {best_entry['name']}",
        color="#1A1D46",
        fontsize=9.5,
        fontweight="bold",
    )

    for spine in ax_cm.spines.values():
        spine.set_color("#BFA8A2")
        spine.set_linewidth(1.2)

    for i in range(2):
        for j in range(2):
            val = cm[i, j]
            text_color = "#F4F0EB" if val > cm.max() / 2 else "#1A1D46"
            ax_cm.text(
                j,
                i,
                str(val),
                ha="center",
                va="center",
                color=text_color,
                fontsize=14,
                fontweight="bold",
            )

    cm_uri = _fig_to_data_uri(fig_cm)

    # 2. Model F1-Score Comparison Bar Chart (Matching Cream / Brown / Dark Blue theme)
    names = [m["name"].replace("Logistic Regression", "LogReg") for m in models]
    f1s = [m["f1_score"] for m in models]
    colors = ["#1A1D46" if m["name"] == best_name else "#B08968" for m in models]

    fig_cmp, ax_cmp = plt.subplots(figsize=(5.4, 2.8))
    fig_cmp.patch.set_facecolor("#F4F0EB")
    ax_cmp.set_facecolor("#FFFFFF")
    ax_cmp.bar(names, f1s, color=colors, edgecolor="#1A1D46", linewidth=0.8, width=0.55)
    ax_cmp.set_ylim(0, 108)
    ax_cmp.set_ylabel("F1-Score (%)", color="#5C4033", fontsize=8, fontweight="bold")
    ax_cmp.set_title("Model Comparison (F1-Score %)", color="#1A1D46", fontsize=10, fontweight="bold")
    ax_cmp.tick_params(colors="#1A1D46", labelsize=7.5, axis="x", rotation=12)
    ax_cmp.tick_params(colors="#1A1D46", labelsize=8, axis="y")
    for spine in ax_cmp.spines.values():
        spine.set_color("#BFA8A2")

    cmp_uri = _fig_to_data_uri(fig_cmp)

    return {
        "confusion_matrix_chart": cm_uri,
        "model_comparison_chart": cmp_uri,
    }