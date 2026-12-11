
import json
from pathlib import Path

import joblib

BASE_DIR = Path(__file__).resolve().parent
MODEL_PATH = BASE_DIR / "arrival_model.pkl"
OUTPUT_PATH = BASE_DIR / "arrival_model.json"

model = joblib.load(MODEL_PATH)

if not hasattr(model, "estimators_"):
    raise TypeError("Expected a trained RandomForestRegressor.")

trees = []

for estimator in model.estimators_:
    tree = estimator.tree_

    trees.append({
        "children_left": tree.children_left.tolist(),
        "children_right": tree.children_right.tolist(),
        "feature": tree.feature.tolist(),
        "threshold": tree.threshold.tolist(),
        "value": tree.value[:, 0, 0].tolist()
    })

exported_model = {
    "algorithm": "RandomForestRegressor",
    "n_estimators": len(trees),
    "features": [
        "distance_km",
        "avg_speed_kmph",
        "traffic_level",
        "hour_of_day",
        "day_of_week",
        "is_weekend"
    ],
    "target": "travel_time_minutes",
    "synthetic_data": True,
    "trees": trees
}

with open(OUTPUT_PATH, "w") as file:
    json.dump(exported_model, file)

print("DineSync Arrival Model Exported Successfully!")
print(f"Algorithm: {exported_model['algorithm']}")
print(f"Trees exported: {len(trees)}")
print(f"Features: {len(exported_model['features'])}")
print(f"Output: {OUTPUT_PATH}")
print(f"File size: {OUTPUT_PATH.stat().st_size / 1024:.2f} KB")
