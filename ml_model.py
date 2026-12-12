import os
import numpy as np

from build_dataset import build_training_csv

MODEL_PATH = "model_weights.npz"
DATA_PATH = "training_data.csv"


def sigmoid(z: np.ndarray) -> np.ndarray:
    z_clipped = np.clip(z, -500.0, 500.0)
    return 1.0 / (1.0 + np.exp(-z_clipped))


class LogisticRegressionScratch:
    def __init__(self, lr: float = 0.15, epochs: int = 1200):
        self.lr = lr
        self.epochs = epochs
        self.weights: np.ndarray | None = None
        self.bias: float = 0.0
        self.mean: np.ndarray | None = None
        self.std: np.ndarray | None = None

    def _standardize(self, X: np.ndarray, fit: bool = False) -> np.ndarray:
        if fit:
            self.mean = X.mean(axis=0)
            raw_std = X.std(axis=0)
            self.std = np.where(raw_std > 1e-8, raw_std, 1.0)
        return (X - self.mean) / self.std

    def fit(self, X: np.ndarray, y: np.ndarray) -> list[float]:
        X_norm = self._standardize(X, fit=True)
        m, n = X_norm.shape
        self.weights = np.zeros(n, dtype=float)
        self.bias = 0.0
        loss_history = []

        for _ in range(self.epochs):
            z = X_norm @ self.weights + self.bias
            preds = sigmoid(z)

            # Binary cross-entropy loss
            eps = 1e-9
            loss = -np.mean(y * np.log(preds + eps) + (1.0 - y) * np.log(1.0 - preds + eps))
            loss_history.append(float(loss))

            # Gradients
            error = preds - y
            dw = (X_norm.T @ error) / m
            db = float(np.mean(error))

            self.weights -= self.lr * dw
            self.bias -= self.lr * db

        return loss_history

    def predict_proba(self, X: np.ndarray) -> np.ndarray:
        if self.weights is None:
            raise RuntimeError("Model is not trained or loaded yet.")
        X_2d = np.atleast_2d(X).astype(float)
        X_norm = self._standardize(X_2d, fit=False)
        return sigmoid(X_norm @ self.weights + self.bias)

    def predict(self, X: np.ndarray, threshold: float = 0.5) -> np.ndarray:
        return (self.predict_proba(X) >= threshold).astype(int)

    def save(self, path: str = MODEL_PATH) -> None:
        np.savez(
            path,
            weights=self.weights,
            bias=np.array([self.bias]),
            mean=self.mean,
            std=self.std,
        )

    @classmethod
    def load(cls, path: str = MODEL_PATH) -> "LogisticRegressionScratch":
        data = np.load(path)
        model = cls()
        model.weights = data["weights"]
        model.bias = float(data["bias"][0])
        model.mean = data["mean"]
        model.std = data["std"]
        return model


def train_and_evaluate(
    csv_path: str = DATA_PATH,
    save_path: str = MODEL_PATH,
    seed: int = 42,
) -> LogisticRegressionScratch:
    if not os.path.exists(csv_path):
        build_training_csv(csv_path)

    raw = np.loadtxt(csv_path, delimiter=",", skiprows=1)
    X = raw[:, :-1]
    y = raw[:, -1]

    # Deterministic 80/20 train-test split using NumPy
    rng = np.random.default_rng(seed)
    indices = rng.permutation(len(X))
    split = int(0.8 * len(X))
    train_idx, test_idx = indices[:split], indices[split:]

    X_train, y_train = X[train_idx], y[train_idx]
    X_test, y_test = X[test_idx], y[test_idx]

    model = LogisticRegressionScratch(lr=0.15, epochs=1200)
    losses = model.fit(X_train, y_train)

    train_acc = float(np.mean(model.predict(X_train) == y_train)) * 100.0
    test_acc = float(np.mean(model.predict(X_test) == y_test)) * 100.0

    # Retrain on full 80-sample dataset before saving for production inference
    model.fit(X, y)
    model.save(save_path)

    print(f"Initial Loss: {losses[0]:.4f} -> Final Loss: {losses[-1]:.4f}")
    print(f"Train Accuracy: {train_acc:.1f}% | Test Accuracy: {test_acc:.1f}%")
    print(f"Saved trained NumPy weights to {save_path}")
    return model


def get_trained_model() -> LogisticRegressionScratch:
    if os.path.exists(MODEL_PATH):
        return LogisticRegressionScratch.load(MODEL_PATH)
    return train_and_evaluate()


if __name__ == "__main__":
    train_and_evaluate()