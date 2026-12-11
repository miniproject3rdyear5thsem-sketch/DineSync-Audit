
import json
from pathlib import Path

import joblib
import numpy as np
import pandas as pd

from sklearn.ensemble import RandomForestRegressor
from sklearn.linear_model import LinearRegression
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.model_selection import train_test_split

BASE_DIR = Path(__file__).resolve().parent
DATASET_PATH = BASE_DIR / "arrival_dataset.csv"

# Load dataset
df = pd.read_csv(DATASET_PATH)

FEATURES = [
    "distance_km",
    "avg_speed_kmph",
    "traffic_level",
    "hour_of_day",
    "day_of_week",
    "is_weekend"
]

TARGET = "travel_time_minutes"

X = df[FEATURES]
y = df[TARGET]

# Split dataset: 80% training, 20% testing
X_train, X_test, y_train, y_test = train_test_split(
    X,
    y,
    test_size=0.20,
    random_state=42
)

# Define models
models = {
    "Linear Regression": LinearRegression(),
    "Random Forest": RandomForestRegressor(
        n_estimators=100,
        max_depth=12,
        min_samples_split=4,
        min_samples_leaf=2,
        random_state=42,
        n_jobs=-1
    )
}

results = {}

print("\nDINESYNC CUSTOMER ARRIVAL PREDICTION")
print("=" * 50)

best_model = None
best_model_name = None
best_mae = float("inf")

for name, model in models.items():

    # Train
    model.fit(X_train, y_train)

    # Predict
    predictions = model.predict(X_test)

    # Evaluate
    mae = mean_absolute_error(y_test, predictions)
    rmse = np.sqrt(mean_squared_error(y_test, predictions))
    r2 = r2_score(y_test, predictions)

    results[name] = {
        "MAE": round(float(mae), 3),
        "RMSE": round(float(rmse), 3),
        "R2": round(float(r2), 4)
    }

    print(f"\n{name}")
    print("-" * 30)
    print(f"MAE  : {mae:.3f} minutes")
    print(f"RMSE : {rmse:.3f} minutes")
    print(f"R2   : {r2:.4f}")

    if mae < best_mae:
        best_mae = mae
        best_model = model
        best_model_name = name

# Save best model
model_path = BASE_DIR / "arrival_model.pkl"
joblib.dump(best_model, model_path)

# Save model metadata
metadata = {
    "model_name": best_model_name,
    "features": FEATURES,
    "target": TARGET,
    "training_records": len(X_train),
    "testing_records": len(X_test),
    "dataset_records": len(df),
    "synthetic_data": True,
    "metrics": results[best_model_name]
}

metadata_path = BASE_DIR / "model_metadata.json"

with open(metadata_path, "w") as file:
    json.dump(metadata, file, indent=4)

print("\n" + "=" * 50)
print(f"BEST MODEL: {best_model_name}")
print(f"Model saved: {model_path}")
print(f"Metadata saved: {metadata_path}")
print("\nTraining completed successfully!")
