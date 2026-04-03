/**
 * Hook factory — builds the full hooks config for Claude SDK query().
 *
 * Usage:
 *   const { hooks, state } = buildNanoClawHooks({
 *     prompt,
 *     openaiApiKey: process.env.OPENAI_API_KEY,
 *     preCompactHook: createPreCompactHook(assistantName),
 *   });
 *   // Pass hooks to query() options
 */

import type { HookCallback } from '@anthropic-ai/claude-agent-sdk';
import { createHookSessionState, type HookSessionState } from './types.js';
import { createPlannerHook } from './planner-hook.js';
import { createEvaluatorHook } from './evaluator-hook.js';
import { createToolTrackerHook } from './tool-tracker-hook.js';

export type { HookSessionState } from './types.js';

export interface HookMatcher {
  hooks: HookCallback[];
  timeout?: number;
}

type HookEvent = string;

export interface BuildHooksOptions {
  prompt: string;
  openaiApiKey?: string;
  plannerModel?: string;
  evaluatorModel?: string;
  maxRetries?: number;
  preCompactHook?: HookCallback;
}

export interface BuildHooksResult {
  hooks: Partial<Record<HookEvent, HookMatcher[]>>;
  state: HookSessionState;
}

export function buildNanoClawHooks(options: BuildHooksOptions): BuildHooksResult {
  const state = createHookSessionState(options.maxRetries ?? 2);

  const hooksConfig: Partial<Record<HookEvent, HookMatcher[]>> = {};

  if (options.preCompactHook) {
    hooksConfig.PreCompact = [{ hooks: [options.preCompactHook] }];
  }

  const apiKey = options.openaiApiKey || process.env.OPENAI_API_KEY;
  if (!apiKey) {
    console.error('[hooks] OPENAI_API_KEY not set — planner/evaluator hooks disabled');
    return { hooks: hooksConfig, state };
  }

  const plannerHook = createPlannerHook(
    state,
    apiKey,
    options.plannerModel ?? 'gpt-4.1-mini',
  );
  hooksConfig.UserPromptSubmit = [{ hooks: [plannerHook], timeout: 15 }];

  const toolTrackerHook = createToolTrackerHook(state);
  hooksConfig.PostToolUse = [{ hooks: [toolTrackerHook] }];

  const evaluatorHook = createEvaluatorHook(
    state,
    options.prompt,
    apiKey,
    options.evaluatorModel ?? 'gpt-4.1-mini',
  );
  hooksConfig.Stop = [{ hooks: [evaluatorHook], timeout: 30 }];

  return { hooks: hooksConfig, state };
}
