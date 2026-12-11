
import json
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestRegressor
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.model_selection import train_test_split
from sklearn.preprocessing import OneHotEncoder
from sklearn.compose import ColumnTransformer
from sklearn.pipeline import Pipeline

# -------------------------------------------------
# 1. Configuration
# -------------------------------------------------

SEED = 42
RECORDS = 1200

OUTPUT_DIR = Path(__file__).parent
MODEL_PATH = OUTPUT_DIR / "model.json"

rng = np.random.default_rng(SEED)

CATEGORIES = ["Biryani", "Pizza", "Burger", "Dosa", "Curry", "Dessert"]

# -------------------------------------------------
# 2. Generate demo training dataset
# -------------------------------------------------

data = []

category_base_time = {
    "Biryani": 18,
    "Pizza": 15,
    "Burger": 10,
    "Dosa": 8,
    "Curry": 16,
    "Dessert": 6,
}

for _ in range(RECORDS):
    category = rng.choice(CATEGORIES)
    item_count = int(rng.integers(1, 6))
    quantity = int(rng.integers(item_count, item_count * 3 + 1))
    complexity = int(rng.integers(1, 6))
    workload = int(rng.integers(0, 101))
    hour = int(rng.integers(8, 24))
    active_orders = int(rng.integers(0, 21))

    prep_time = (
        category_base_time[category]
        + item_count * 1.3
        + quantity * 1.1
        + complexity * 2.0
        + workload * 0.045
        + active_orders * 0.35
        + (3 if 12 <= hour <= 14 or 19 <= hour <= 21 else 0)
        + rng.normal(0, 2.0)
    )

    prep_time = max(3, round(prep_time, 1))

    data.append({
        "foodCategory": category,
        "itemCount": item_count,
        "totalQuantity": quantity,
        "complexity": complexity,
        "kitchenWorkload": workload,
        "hourOfDay": hour,
        "activeOrders": active_orders,
        "prepTime": prep_time,
    })

df = pd.DataFrame(data)

df.to_csv(OUTPUT_DIR / "training_data.csv", index=False)

# -------------------------------------------------
# 3. Prepare features and target
# -------------------------------------------------

FEATURES = [
    "foodCategory",
    "itemCount",
    "totalQuantity",
    "complexity",
    "kitchenWorkload",
    "hourOfDay",
    "activeOrders",
]

X = df[FEATURES]
y = df["prepTime"]

X_train, X_test, y_train, y_test = train_test_split(
    X, y, test_size=0.2, random_state=SEED
)

# -------------------------------------------------
# 4. Build and train Random Forest
# -------------------------------------------------

preprocessor = ColumnTransformer(
    transformers=[
        (
            "category",
            OneHotEncoder(
                categories=[CATEGORIES],
                handle_unknown="ignore",
                sparse_output=False,
            ),
            ["foodCategory"],
        ),
    ],
    remainder="passthrough",
)

model = Pipeline([
    ("preprocessor", preprocessor),
    ("regressor", RandomForestRegressor(
        n_estimators=20,
        max_depth=8,
        min_samples_leaf=2,
        random_state=SEED,
        n_jobs=-1,
    )),
])

model.fit(X_train, y_train)

# -------------------------------------------------
# 5. Evaluate the model
# -------------------------------------------------

predictions = model.predict(X_test)

mae = mean_absolute_error(y_test, predictions)
rmse = np.sqrt(mean_squared_error(y_test, predictions))
r2 = r2_score(y_test, predictions)

print("\n========== DineSync ML Model ==========")
print("Algorithm: Random Forest Regression")
print(f"Training records: {len(X_train)}")
print(f"Testing records: {len(X_test)}")
print(f"MAE:  {mae:.2f} minutes")
print(f"RMSE: {rmse:.2f} minutes")
print(f"R2:   {r2:.3f}")

# -------------------------------------------------
# 6. Export the trained forest to JSON
# -------------------------------------------------

fitted_preprocessor = model.named_steps["preprocessor"]
forest = model.named_steps["regressor"]

feature_names = fitted_preprocessor.get_feature_names_out().tolist()

trees = []

for estimator in forest.estimators_:
    tree = estimator.tree_

    trees.append({
        "left": tree.children_left.tolist(),
        "right": tree.children_right.tolist(),
        "feature": tree.feature.tolist(),
        "threshold": tree.threshold.tolist(),
        "value": tree.value[:, 0, 0].tolist(),
    })

export = {
    "algorithm": "RandomForestRegressor",
    "version": 1,
    "seed": SEED,
    "syntheticTrainingRecords": RECORDS,
    "features": FEATURES,
    "categories": CATEGORIES,
    "encodedFeatureNames": feature_names,
    "trees": trees,
    "metrics": {
        "mae": round(float(mae), 4),
        "rmse": round(float(rmse), 4),
        "r2": round(float(r2), 4),
    },
}

MODEL_PATH.write_text(json.dumps(export))

# -------------------------------------------------
# 7. Show a sample prediction
# -------------------------------------------------

sample = pd.DataFrame([{
    "foodCategory": "Biryani",
    "itemCount": 2,
    "totalQuantity": 3,
    "complexity": 4,
    "kitchenWorkload": 55,
    "hourOfDay": 19,
    "activeOrders": 6,
}])

sample_prediction = model.predict(sample)[0]

print("\nSample order:")
print(sample.to_string(index=False))
print(f"\nPredicted preparation time: {sample_prediction:.1f} minutes")
print(f"\nExported model: {MODEL_PATH}")
print("=======================================\n")
