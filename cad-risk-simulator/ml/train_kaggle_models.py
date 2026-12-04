"""
Train the CAD early-prediction models on the Kaggle datasets
============================================================

Datasets (in ml/datasets/):
  * framingham.csv  - Kaggle "Framingham Heart Study" (4,240 rows).
                      Target: TenYearCHD (coronary heart disease within 10 years).
  * uci_heart.csv   - Kaggle "Heart Disease UCI" (Cleveland, 303 rows).
                      NOTE: in the Kaggle copy, target=1 is the group with higher
                      max heart rate, lower ST depression and less exercise angina,
                      i.e. the *healthy* group. We therefore use disease = (target == 0).
                      The sign check is printed below so it can be verified.

Both models are standardised logistic regressions, so they can be exported as a
small JSON file and evaluated by the Node.js backend without Python at runtime.

Usage:
    pip install pandas scikit-learn
    python ml/train_kaggle_models.py

Output:
    server/ml/models.json   (coefficients, scaler, medians, metrics, dataset stats)
    server/ml/seed_rows.json (real dataset rows used to seed demo patients)
"""

import json
import os

import numpy as np
import pandas as pd
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, roc_auc_score, recall_score, precision_score
from sklearn.model_selection import train_test_split
from sklearn.preprocessing import StandardScaler

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
DATA = os.path.join(HERE, "datasets")
OUT_DIR = os.path.join(ROOT, "server", "ml")
os.makedirs(OUT_DIR, exist_ok=True)

SEED = 42


def fit_logreg(df, features, target, name, description):
    X = df[features].copy()
    y = df[target].astype(int).values
    medians = X.median()
    X = X.fillna(medians)

    X_tr, X_te, y_tr, y_te = train_test_split(
        X.values, y, test_size=0.2, random_state=SEED, stratify=y
    )
    scaler = StandardScaler().fit(X_tr)
    clf = LogisticRegression(max_iter=2000, C=1.0)
    clf.fit(scaler.transform(X_tr), y_tr)

    proba = clf.predict_proba(scaler.transform(X_te))[:, 1]
    # Decision threshold chosen as the prevalence in the training set, which is
    # a common choice for screening (favours sensitivity on imbalanced data).
    threshold = float(y_tr.mean()) if y_tr.mean() < 0.4 else 0.5
    pred = (proba >= threshold).astype(int)

    metrics = {
        "auc": round(float(roc_auc_score(y_te, proba)), 3),
        "accuracy": round(float(accuracy_score(y_te, pred)), 3),
        "sensitivity": round(float(recall_score(y_te, pred)), 3),
        "precision": round(float(precision_score(y_te, pred, zero_division=0)), 3),
        "threshold": round(threshold, 3),
        "n_train": int(len(y_tr)),
        "n_test": int(len(y_te)),
        "positive_rate": round(float(y.mean()), 3),
    }

    # Re-fit on all rows for the exported model
    scaler_all = StandardScaler().fit(X.values)
    clf_all = LogisticRegression(max_iter=2000, C=1.0)
    clf_all.fit(scaler_all.transform(X.values), y)

    print(f"\n[{name}] rows={len(df)}  metrics={metrics}")
    for f, c in sorted(zip(features, clf_all.coef_[0]), key=lambda t: -abs(t[1])):
        print(f"   {f:<16} {c:+.3f}")

    stats = {}
    for f in features:
        col = df[f].dropna()
        stats[f] = {
            "mean": round(float(col.mean()), 2),
            "min": round(float(col.min()), 2),
            "max": round(float(col.max()), 2),
        }

    return {
        "name": name,
        "description": description,
        "features": features,
        "mean": [float(v) for v in scaler_all.mean_],
        "scale": [float(v) for v in scaler_all.scale_],
        "coef": [float(v) for v in clf_all.coef_[0]],
        "intercept": float(clf_all.intercept_[0]),
        "medians": {f: float(medians[f]) for f in features},
        "metrics": metrics,
        "featureStats": stats,
        "rows": int(len(df)),
    }


def main():
    # ── Framingham: 10-year CHD ────────────────────────────────────────────
    fr = pd.read_csv(os.path.join(DATA, "framingham.csv"))
    fr_features = [
        "male", "age", "currentSmoker", "cigsPerDay", "BPMeds", "prevalentStroke",
        "prevalentHyp", "diabetes", "totChol", "sysBP", "diaBP", "BMI",
        "heartRate", "glucose",
    ]
    framingham = fit_logreg(
        fr, fr_features, "TenYearCHD", "framingham_10y_chd",
        "Logistic regression trained on the Kaggle Framingham Heart Study dataset "
        "to predict the probability of coronary heart disease within 10 years.",
    )

    # ── UCI Cleveland: presence of CAD (exercise / ECG features) ───────────
    uci = pd.read_csv(os.path.join(DATA, "uci_heart.csv"), encoding="utf-8-sig")
    print("\nUCI sign check (group means by Kaggle target):")
    print(uci.groupby("target")[["thalach", "oldpeak", "exang", "ca"]].mean())
    uci["disease"] = (uci["target"] == 0).astype(int)
    uci_features = ["age", "sex", "trestbps", "chol", "fbs", "restecg", "thalach", "exang", "oldpeak"]
    uci_model = fit_logreg(
        uci, uci_features, "disease", "uci_cad_presence",
        "Logistic regression trained on the Kaggle Heart Disease UCI (Cleveland) dataset "
        "to estimate the probability of angiographic coronary artery disease from "
        "resting/exercise ECG and basic clinical features.",
    )

    out = {
        "generatedBy": "ml/train_kaggle_models.py",
        "models": {"framingham": framingham, "uci": uci_model},
    }
    with open(os.path.join(OUT_DIR, "models.json"), "w") as f:
        json.dump(out, f, indent=2)

    # ── Real rows used to seed demo patients ──────────────────────────────
    rng = np.random.default_rng(SEED)
    fr_clean = fr.dropna(subset=fr_features)
    pos = fr_clean[fr_clean.TenYearCHD == 1].sample(4, random_state=SEED)
    neg = fr_clean[fr_clean.TenYearCHD == 0].sample(4, random_state=SEED)
    seed_rows = pd.concat([pos, neg]).sample(frac=1, random_state=SEED)
    seed = []
    for idx, row in seed_rows.iterrows():
        seed.append({
            "source": "framingham.csv",
            "rowIndex": int(idx),
            **{k: (float(row[k]) if not pd.isna(row[k]) else None) for k in fr_features + ["TenYearCHD"]},
        })
    with open(os.path.join(OUT_DIR, "seed_rows.json"), "w") as f:
        json.dump(seed, f, indent=2)
    print(f"\nWrote {OUT_DIR}/models.json and seed_rows.json ({len(seed)} seed rows)")
    _ = rng


if __name__ == "__main__":
    main()
