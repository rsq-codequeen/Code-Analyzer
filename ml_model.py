import json
import os
import joblib
import numpy as np

from sklearn.ensemble import RandomForestClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    accuracy_score,
    classification_report,
    confusion_matrix,
    f1_score,
    precision_score,
    recall_score,
)
from sklearn.model_selection import train_test_split
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.svm import SVC
from xgboost import XGBClassifier

from build_dataset import build_training_csv

MODEL_PATH = "best_model.pkl"
METRICS_PATH = "model_metrics.json"
DATA_PATH = "training_data.csv"


class SklearnModelWrapper:
    """Thin wrapper so analyzer.py can call model.predict_proba(X) and get 1D risk probabilities."""

    def __init__(self, estimator, name: str):
        self.estimator = estimator
        self.name = name

    def predict_proba(self, X: np.ndarray) -> np.ndarray:
        X_2d = np.atleast_2d(X).astype(float)
        return self.estimator.predict_proba(X_2d)[:, 1]

    def predict(self, X: np.ndarray) -> np.ndarray:
        X_2d = np.atleast_2d(X).astype(float)
        return self.estimator.predict(X_2d)


def _evaluate_model(name: str, model, X_test: np.ndarray, y_test: np.ndarray) -> dict:
    y_pred = model.predict(X_test)
    cm = confusion_matrix(y_test, y_pred)
    tn, fp, fn, tp = [int(v) for v in cm.ravel()]
    report = classification_report(
        y_test, y_pred, target_names=["Clean", "Buggy"], output_dict=True, zero_division=0
    )

    return {
        "name": name,
        "accuracy": round(float(accuracy_score(y_test, y_pred)) * 100.0, 2),
        "precision": round(float(precision_score(y_test, y_pred, zero_division=0)) * 100.0, 2),
        "recall": round(float(recall_score(y_test, y_pred, zero_division=0)) * 100.0, 2),
        "f1_score": round(float(f1_score(y_test, y_pred, zero_division=0)) * 100.0, 2),
        "confusion_matrix": cm.tolist(),
        "tn": tn,
        "fp": fp,
        "fn": fn,
        "tp": tp,
        "report": report,
    }


def train_and_evaluate(
    csv_path: str = DATA_PATH,
    save_path: str = MODEL_PATH,
    metrics_path: str = METRICS_PATH,
    seed: int = 42,
) -> SklearnModelWrapper:
    if not os.path.exists(csv_path):
        build_training_csv(csv_path)

    raw = np.loadtxt(csv_path, delimiter=",", skiprows=1)
    X = raw[:, :-1]
    y = raw[:, -1].astype(int)

    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.2, random_state=seed, stratify=y
    )

    candidates = {
        "SVM (SVC)": make_pipeline(
            StandardScaler(), SVC(kernel="rbf", probability=True, random_state=seed)
        ),
        "Logistic Regression (sklearn)": make_pipeline(
            StandardScaler(), LogisticRegression(random_state=seed)
        ),
        "Random Forest": RandomForestClassifier(n_estimators=100, random_state=seed),
        "XGBoost": XGBClassifier(
            n_estimators=100,
            max_depth=4,
            learning_rate=0.1,
            eval_metric="logloss",
            random_state=seed,
        ),
    }

    comparison = []
    best_name = None
    best_f1 = -1.0
    best_estimator = None

    for name, est in candidates.items():
        est.fit(X_train, y_train)
        metrics = _evaluate_model(name, est, X_test, y_test)
        comparison.append(metrics)
        if metrics["f1_score"] >= best_f1:
            best_f1 = metrics["f1_score"]
            best_name = name
            best_estimator = est

    # Retrain winning model on 100% of dataset for live analysis
    best_estimator.fit(X, y)
    joblib.dump({"estimator": best_estimator, "name": best_name}, save_path)
    wrapped = SklearnModelWrapper(best_estimator, best_name)

    payload = {
        "best_model": best_name,
        "test_size": int(len(y_test)),
        "train_size": int(len(y_train)),
        "models": comparison,
    }
    with open(metrics_path, "w", encoding="utf-8") as f:
        json.dump(payload, f, indent=2)

    print(f"Best Model: {best_name} (F1={best_f1:.2f}%)")
    for m in comparison:
        print(
            f"  {m['name']:<30} Acc={m['accuracy']}% | Prec={m['precision']}% "
            f"| Rec={m['recall']}% | F1={m['f1_score']}% | CM={m['confusion_matrix']}"
        )
    return wrapped


def get_trained_model() -> SklearnModelWrapper:
    if os.path.exists(MODEL_PATH):
        bundle = joblib.load(MODEL_PATH)
        return SklearnModelWrapper(bundle["estimator"], bundle["name"])
    return train_and_evaluate()


def get_training_feature_medians(feature_count: int) -> np.ndarray | None:
    if not os.path.exists(DATA_PATH):
        return None

    raw = np.loadtxt(DATA_PATH, delimiter=",", skiprows=1, ndmin=2)
    if raw.shape[1] != feature_count + 1:
        raise ValueError(
            f"Expected {feature_count} training features and one label in {DATA_PATH}; "
            f"found {raw.shape[1]} columns."
        )
    return np.median(raw[:, :-1], axis=0)


def get_model_metrics() -> dict:
    if not os.path.exists(METRICS_PATH):
        train_and_evaluate()
    with open(METRICS_PATH, "r", encoding="utf-8") as f:
        return json.load(f)


if __name__ == "__main__":
    train_and_evaluate()