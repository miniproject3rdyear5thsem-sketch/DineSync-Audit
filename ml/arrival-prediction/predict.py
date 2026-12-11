
from datetime import datetime, timedelta
from pathlib import Path

import joblib
import pandas as pd

BASE_DIR = Path(__file__).resolve().parent
MODEL_PATH = BASE_DIR / "arrival_model.pkl"

# Load trained model
model = joblib.load(MODEL_PATH)

FEATURES = [
    "distance_km",
    "avg_speed_kmph",
    "traffic_level",
    "hour_of_day",
    "day_of_week",
    "is_weekend"
]

TRAFFIC_OPTIONS = {
    "low": 0,
    "medium": 1,
    "high": 2
}


def predict_arrival(
    distance_km,
    avg_speed_kmph,
    traffic,
    travel_datetime=None
):
    if distance_km <= 0:
        raise ValueError("Distance must be greater than zero.")

    if avg_speed_kmph <= 0:
        raise ValueError("Average speed must be greater than zero.")

    traffic = traffic.lower()

    if traffic not in TRAFFIC_OPTIONS:
        raise ValueError("Traffic must be low, medium, or high.")

    if travel_datetime is None:
        travel_datetime = datetime.now()

    day_of_week = travel_datetime.weekday()
    hour_of_day = travel_datetime.hour
    is_weekend = int(day_of_week >= 5)

    input_data = pd.DataFrame([{
        "distance_km": distance_km,
        "avg_speed_kmph": avg_speed_kmph,
        "traffic_level": TRAFFIC_OPTIONS[traffic],
        "hour_of_day": hour_of_day,
        "day_of_week": day_of_week,
        "is_weekend": is_weekend
    }], columns=FEATURES)

    predicted_minutes = float(model.predict(input_data)[0])
    predicted_minutes = max(1.0, predicted_minutes)

    arrival_time = travel_datetime + timedelta(
        minutes=predicted_minutes
    )

    return predicted_minutes, arrival_time


if __name__ == "__main__":
    print("\nDINESYNC CUSTOMER ARRIVAL PREDICTION")
    print("=" * 45)

    try:
        distance = float(input("Enter remaining distance (km): "))
        speed = float(input("Enter average speed (km/h): "))
        traffic = input("Enter traffic (low/medium/high): ").strip()

        predicted_minutes, arrival_time = predict_arrival(
            distance_km=distance,
            avg_speed_kmph=speed,
            traffic=traffic
        )

        print("\nPREDICTION RESULTS")
        print("-" * 45)
        print(f"Remaining distance: {distance:.2f} km")
        print(f"Average speed: {speed:.2f} km/h")
        print(f"Traffic: {traffic.title()}")
        print(f"Predicted travel time: {predicted_minutes:.2f} minutes")
        print(f"Estimated arrival: {arrival_time.strftime('%I:%M:%S %p')}")
        print("\nPrediction completed successfully!")

    except ValueError as error:
        print(f"\nInput error: {error}")
