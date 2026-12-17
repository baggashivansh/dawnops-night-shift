export type Boundary = 'before-step' | 'after-step-started' | 'after-effect' | 'after-step-completed' | 'awaiting-review';
export interface FaultHooks { at(boundary: Boundary, step: string): void | Promise<void> }
