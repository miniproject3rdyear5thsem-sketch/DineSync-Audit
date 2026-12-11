
import model from "./arrival-model.json";

type TrafficLevel = "low" | "medium" | "high";

export type ArrivalPredictionInput = {
  distanceKm: number;
  averageSpeedKmph: number;
  trafficLevel: TrafficLevel;
  travelDate?: Date;
};

type DecisionTree = {
  children_left: number[];
  children_right: number[];
  feature: number[];
  threshold: number[];
  value: number[];
};

type ArrivalModelArtifact = {
  algorithm: string;
  n_estimators: number;
  features: string[];
  target: string;
  trees: DecisionTree[];
};

const forest = model as ArrivalModelArtifact;

const TRAFFIC_ENCODING: Record<TrafficLevel, number> = {
  low: 0,
  medium: 1,
  high: 2,
};

function validateInput(input: ArrivalPredictionInput): void {
  if (!Number.isFinite(input.distanceKm) || input.distanceKm <= 0) {
    throw new Error("Distance must be a positive finite number.");
  }

  if (
    !Number.isFinite(input.averageSpeedKmph) ||
    input.averageSpeedKmph <= 0
  ) {
    throw new Error("Average speed must be a positive finite number.");
  }

  if (!(input.trafficLevel in TRAFFIC_ENCODING)) {
    throw new Error("Invalid traffic level.");
  }

  if (input.travelDate && !Number.isFinite(input.travelDate.getTime())) {
    throw new Error("Invalid travel date.");
  }
}

function predictTree(tree: DecisionTree, features: number[]): number {
  let node = 0;

  while (tree.feature[node] >= 0) {
    const featureIndex = tree.feature[node];

    node =
      features[featureIndex] <= tree.threshold[node]
        ? tree.children_left[node]
        : tree.children_right[node];
  }

  return tree.value[node];
}

export function predictTravelTimeMinutes(
  input: ArrivalPredictionInput
): number {
  validateInput(input);

  const travelDate = input.travelDate ?? new Date();

  const dayOfWeek = travelDate.getDay() === 0
    ? 6
    : travelDate.getDay() - 1;

  const hourOfDay = travelDate.getHours();
  const isWeekend = Number(dayOfWeek >= 5);

  // Must match the exact feature order used during Python training.
  const features = [
    input.distanceKm,
    input.averageSpeedKmph,
    TRAFFIC_ENCODING[input.trafficLevel],
    hourOfDay,
    dayOfWeek,
    isWeekend,
  ];

  const totalPrediction = forest.trees.reduce(
    (sum, tree) => sum + predictTree(tree, features),
    0
  );

  return Math.max(
    1,
    Number((totalPrediction / forest.trees.length).toFixed(2))
  );
}

export function predictCustomerArrival(input: ArrivalPredictionInput) {
  const travelDate = input.travelDate ?? new Date();

  const travelTimeMinutes = predictTravelTimeMinutes({
    ...input,
    travelDate,
  });

  const estimatedArrivalAt = new Date(
    travelDate.getTime() + travelTimeMinutes * 60_000
  );

  return {
    travelTimeMinutes,
    estimatedArrivalAt,
  };
}
