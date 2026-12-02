import { baselineModel } from './baseline';
import { contextualModel } from './contextual';
import { eloModel } from './elo';
import type { ModelSpec } from './model';
import { scoreModel } from './scoreModel';

export const MODELS: ModelSpec[] = [baselineModel, eloModel, scoreModel, contextualModel];
export const modelById = (id: string): ModelSpec => MODELS.find((m) => m.id === id) ?? eloModel;
