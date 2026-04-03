/**
 * UserPromptSubmit hook — runs a lightweight planner LLM call to analyze the
 * user's request and inject a structured plan as additionalContext.
 */

import type { HookCallback } from '@anthropic-ai/claude-agent-sdk';
import OpenAI from 'openai';
import type { HookSessionState, PlannerOutput } from './types.js';
import { PLANNER_OUTPUT_SCHEMA } from './types.js';
import { PLANNER_SYSTEM_PROMPT, buildPlannerUserMessage } from './prompts.js';

function log(msg: string): void {
  console.error(`[planner-hook] ${msg}`);
}

function formatPlanAsContext(plan: PlannerOutput): string {
  const lines: string[] = [
    '## Planning Assessment',
    `- Relevancy: ${plan.relevancy}`,
    `- Complexity: ${plan.complexity}`,
    `- Language: ${plan.detected_language}`,
    `- Confidence: ${plan.confidence}/10`,
    `- Approach: ${plan.approach}`,
  ];

  if (plan.tool_strategy.length > 0) {
    lines.push('', '### Execution Strategy');
    for (const step of plan.tool_strategy) {
      lines.push(`${step.step}: Use \`${step.tool}\` — ${step.reason}`);
    }
  }

  if (plan.recommended_tools.length > 0) {
    lines.push('', `### Recommended Tools: ${plan.recommended_tools.join(', ')}`);
  }

  if (plan.detected_language !== 'en') {
    lines.push('', `### Language Directive`, `Respond in ${plan.detected_language}. All output, explanations, and summaries must be in this language.`);
  }

  return lines.join('\n');
}

const DEFAULT_PLAN: PlannerOutput = {
  relevancy: 'relevant',
  complexity: 'moderate',
  detected_language: 'en',
  approach: 'Process the request using available tools.',
  tool_strategy: [],
  recommended_tools: [],
  confidence: 5,
};

export function createPlannerHook(
  state: HookSessionState,
  openaiApiKey: string,
  model = 'gpt-4.1-mini',
): HookCallback {
  const client = new OpenAI({ apiKey: openaiApiKey });

  return async (input, _toolUseId, _context) => {
    const promptInput = input as { hook_event_name: string; prompt: string };
    const userPrompt = promptInput.prompt;

    log(`Planning for prompt (${userPrompt.length} chars)...`);
    const t0 = Date.now();

    let plan: PlannerOutput;
    try {
      const response = await client.responses.create({
        model,
        input: [
          { role: 'developer', content: PLANNER_SYSTEM_PROMPT },
          { role: 'user', content: buildPlannerUserMessage(userPrompt) },
        ],
        text: {
          format: {
            type: 'json_schema',
            name: 'planner_output',
            schema: PLANNER_OUTPUT_SCHEMA,
            strict: true,
          },
        },
      });

      const text = response.output_text;
      plan = JSON.parse(text) as PlannerOutput;
      log(`Plan: complexity=${plan.complexity} lang=${plan.detected_language} confidence=${plan.confidence} (${Date.now() - t0}ms)`);
    } catch (err) {
      log(`Planner LLM call failed: ${err instanceof Error ? err.message : String(err)}`);
      plan = { ...DEFAULT_PLAN };
    }

    state.plan = plan;
    state.complexity = plan.complexity;

    const additionalContext = formatPlanAsContext(plan);

    return {
      hookSpecificOutput: {
        hookEventName: 'UserPromptSubmit',
        additionalContext,
      },
    };
  };
}
