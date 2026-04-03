/**
 * Shared types for Claude SDK hook-based planner/evaluator/tracker.
 */

export interface ToolStrategyStep {
  step: string;
  tool: string;
  reason: string;
}

export interface PlannerOutput {
  relevancy: 'relevant' | 'not_relevant';
  complexity: 'simple' | 'moderate' | 'complex';
  detected_language: string;
  approach: string;
  tool_strategy: ToolStrategyStep[];
  recommended_tools: string[];
  confidence: number;
}

export interface EvaluatorOutput {
  quality: number;
  issues: string[];
  feedback: string;
  reasoning: string;
  confidence: number;
  is_technical_limitation: boolean;
  tool_usage_adequate: boolean;
}

export interface TrackedToolCall {
  tool_name: string;
  tool_input: unknown;
  tool_response: unknown;
  tool_use_id: string;
  timestamp: number;
}

export interface HookSessionState {
  plan: PlannerOutput | null;
  toolTrace: TrackedToolCall[];
  evaluatorRetries: number;
  maxRetries: number;
  previousQualities: number[];
  previousFeedback: string[];
  startTimeMs: number;
  complexity: string;
}

export function createHookSessionState(maxRetries = 2): HookSessionState {
  return {
    plan: null,
    toolTrace: [],
    evaluatorRetries: 0,
    maxRetries,
    previousQualities: [],
    previousFeedback: [],
    startTimeMs: Date.now(),
    complexity: 'moderate',
  };
}

export const PLANNER_OUTPUT_SCHEMA = {
  type: 'object' as const,
  properties: {
    relevancy: { type: 'string', enum: ['relevant', 'not_relevant'] },
    complexity: { type: 'string', enum: ['simple', 'moderate', 'complex'] },
    detected_language: { type: 'string' },
    approach: { type: 'string' },
    tool_strategy: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          step: { type: 'string' },
          tool: { type: 'string' },
          reason: { type: 'string' },
        },
        required: ['step', 'tool', 'reason'],
        additionalProperties: false,
      },
    },
    recommended_tools: { type: 'array', items: { type: 'string' } },
    confidence: { type: 'number' },
  },
  required: [
    'relevancy', 'complexity', 'detected_language', 'approach',
    'tool_strategy', 'recommended_tools', 'confidence',
  ],
  additionalProperties: false,
};

export const EVALUATOR_OUTPUT_SCHEMA = {
  type: 'object' as const,
  properties: {
    quality: { type: 'number' },
    issues: { type: 'array', items: { type: 'string' } },
    feedback: { type: 'string' },
    reasoning: { type: 'string' },
    confidence: { type: 'number' },
    is_technical_limitation: { type: 'boolean' },
    tool_usage_adequate: { type: 'boolean' },
  },
  required: [
    'quality', 'issues', 'feedback', 'reasoning',
    'confidence', 'is_technical_limitation', 'tool_usage_adequate',
  ],
  additionalProperties: false,
};
