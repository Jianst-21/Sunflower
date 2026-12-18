import { bouquetDefinition } from './bouquet';
import { lilyDefinition } from './lily';
import { roseDefinition } from './rose';
import { sunflowerDefinition } from './sunflower';
import { tulipDefinition } from './tulip';
import type { FlowerDefinition, FlowerId } from './types';

export const FLOWER_REGISTRY: Readonly<Record<FlowerId, FlowerDefinition>> = {
  sunflower: sunflowerDefinition,
  rose: roseDefinition,
  lily: lilyDefinition,
  tulip: tulipDefinition,
  bouquet: bouquetDefinition,
};

export const LIST_FLOWERS: readonly FlowerDefinition[] = [
  sunflowerDefinition,
  roseDefinition,
  lilyDefinition,
  tulipDefinition,
  bouquetDefinition,
];

export function isFlowerId(value: string): value is FlowerId {
  return Object.prototype.hasOwnProperty.call(FLOWER_REGISTRY, value);
}

export function getFlowerDefinition(id: string): FlowerDefinition {
  return isFlowerId(id) ? FLOWER_REGISTRY[id] : sunflowerDefinition;
}
