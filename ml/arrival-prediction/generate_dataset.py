
import numpy as np
import pandas as pd
from pathlib import Path

# Reproducible synthetic dataset
np.random.seed(42)

NUM_SAMPLES = 3000

# Generate input features
distance_km = np.random.uniform(0.5, 25.0, NUM_SAMPLES)
avg_speed_kmph = np.random.uniform(10, 65, NUM_SAMPLES)

traffic_level = np.random.choice(
    [0, 1, 2],
    size=NUM_SAMPLES,
    p=[0.30, 0.45, 0.25]
)

hour_of_day = np.random.randint(0, 24, NUM_SAMPLES)
day_of_week = np.random.randint(0, 7, NUM_SAMPLES)
is_weekend = (day_of_week >= 5).astype(int)

# Traffic multipliers
traffic_multiplier = np.select(
    [
        traffic_level == 0,
        traffic_level == 1,
        traffic_level == 2
    ],
    [1.0, 1.30, 1.70]
)

# Additional congestion during morning/evening rush hours
rush_hour = np.isin(
    hour_of_day,
    [8, 9, 10, 17, 18, 19, 20]
).astype(int)

# Weekend traffic adjustment
weekend_adjustment = np.where(is_weekend == 1, 1.05, 1.0)

# Calculate synthetic travel time
base_time = (distance_km / avg_speed_kmph) * 60

travel_time_minutes = (
    base_time
    * traffic_multiplier
    * (1 + 0.15 * rush_hour)
    * weekend_adjustment
)

# Add realistic variation/noise
noise = np.random.normal(0, 2.0, NUM_SAMPLES)

travel_time_minutes = np.maximum(
    travel_time_minutes + noise,
    1.0
)

# Create dataset
df = pd.DataFrame({
    "distance_km": np.round(distance_km, 2),
    "avg_speed_kmph": np.round(avg_speed_kmph, 2),
    "traffic_level": traffic_level,
    "hour_of_day": hour_of_day,
    "day_of_week": day_of_week,
    "is_weekend": is_weekend,
    "travel_time_minutes": np.round(travel_time_minutes, 2)
})

# Save dataset beside this script
output_path = Path(__file__).resolve().parent / "arrival_dataset.csv"
df.to_csv(output_path, index=False)

print("DineSync Arrival Dataset Generated Successfully!")
print(f"Total records: {len(df)}")
print(f"Saved to: {output_path}")
print("\nDataset preview:")
print(df.head(10).to_string(index=False))

print("\nDataset information:")
print(df.describe().round(2))

print("\nMissing values:")
print(df.isnull().sum())
