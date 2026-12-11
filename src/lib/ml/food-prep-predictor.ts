
import model from "./food-prep-model.json";

type FoodCategory =
  | "Biryani"
  | "Pizza"
  | "Burger"
  | "Dosa"
  | "Curry"
  | "Dessert";

type PredictionInput = {
  foodCategory: FoodCategory;
  itemCount: number;
  totalQuantity: number;
  complexity: number;
  kitchenWorkload: number;
  hourOfDay: number;
  activeOrders: number;
};

type DecisionTree = {
  left: number[];
  right: number[];
  feature: number[];
  threshold: number[];
  value: number[];
};

type ModelArtifact = {
  categories: string[];
  trees: DecisionTree[];
};

const forest = model as ModelArtifact;

export function predictFoodPreparationTime(
  input: PredictionInput
): number {
  // Match the one-hot encoding and numeric feature order
  // used during Python model training.
  const encodedFeatures = [
    ...forest.categories.map(
      (category) => category === input.foodCategory ? 1 : 0
    ),
    input.itemCount,
    input.totalQuantity,
    input.complexity,
    input.kitchenWorkload,
    input.hourOfDay,
    input.activeOrders,
  ];

  const predictions = forest.trees.map((tree) => {
    let node = 0;

    while (tree.feature[node] >= 0) {
      const featureIndex = tree.feature[node];

      node =
        encodedFeatures[featureIndex] <= tree.threshold[node]
          ? tree.left[node]
          : tree.right[node];
    }

    return tree.value[node];
  });

  const average =
    predictions.reduce((sum, value) => sum + value, 0) /
    predictions.length;

  return Math.max(1, Math.round(average));
}

