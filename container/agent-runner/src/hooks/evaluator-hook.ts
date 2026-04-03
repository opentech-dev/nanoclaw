/**
 * Stop hook — evaluates Claude's response quality when it tries to stop.
 * Returns { continue: true, reason: "<feedback>" } to force continuation,
 * or {} to accept the response.
 *
 * Uses the Node.js SDK's `last_assistant_message` field (no transcript parsing).
 */

import type { HookCallback } from '@anthropic-ai/claude-agent-sdk';
import OpenAI from 'openai';
import type { HookSessionState, EvaluatorOutput } from './types.js';
import { EVALUATOR_OUTPUT_SCHEMA } from './types.js';
import { EVALUATOR_SYSTEM_PROMPT, buildEvaluatorUserMessage } from './prompts.js';

function log(msg: string): void {
  console.error(`[evaluator-hook] ${msg}`);
}

const QUALITY_ACCEPT_THRESHOLD = 7;
const CONFIDENCE_TECHNICAL_THRESHOLD = 0.7;

function buildToolSummary(state: HookSessionState): string {
  if (state.toolTrace.length === 0) return 'No tools were used.';

  const counts: Record<string, number> = {};
  for (const t of state.toolTrace) {
    counts[t.tool_name] = (counts[t.tool_name] || 0) + 1;
  }

  const lines = [`${state.toolTrace.length} tool call(s):`];
  for (const [name, count] of Object.entries(counts).sort((a, b) => b[1] - a[1])) {
    lines.push(`  - ${name}: ${count}x`);
  }

  return lines.join('\n');
}

export function createEvaluatorHook(
  state: HookSessionState,
  originalPrompt: string,
  openaiApiKey: string,
  model = 'gpt-4.1-mini',
): HookCallback {
  const client = new OpenAI({ apiKey: openaiApiKey });

  return async (input, _toolUseId, _context) => {
    const stopInput = input as {
      hook_event_name: string;
      stop_hook_active: boolean;
      last_assistant_message?: string;
    };

    if (state.evaluatorRetries >= state.maxRetries) {
      log(`Max retries (${state.maxRetries}) exhausted, accepting response`);
      return {};
    }

    if (state.complexity === 'simple') {
      log('Simple task — skipping LLM evaluation');
      return {};
    }

    const agentAnswer = stopInput.last_assistant_message || '';
    if (!agentAnswer.trim()) {
      log('Empty response from agent — requesting continuation');
      state.evaluatorRetries++;
      return {
        continue: true,
        reason: 'Your response was empty. Please provide a substantive answer to the user\'s request.',
      };
    }

    log(`Evaluating response (${agentAnswer.length} chars, retry ${state.evaluatorRetries}/${state.maxRetries})...`);
    const t0 = Date.now();

    let evaluation: EvaluatorOutput;
    try {
      const toolSummary = buildToolSummary(state);
      const userMsg = buildEvaluatorUserMessage(
        originalPrompt,
        agentAnswer,
        toolSummary,
        state.previousFeedback,
      );

      const response = await client.responses.create({
        model,
        input: [
          { role: 'developer', content: EVALUATOR_SYSTEM_PROMPT },
          { role: 'user', content: userMsg },
        ],
        text: {
          format: {
            type: 'json_schema',
            name: 'evaluator_output',
            schema: EVALUATOR_OUTPUT_SCHEMA,
            strict: true,
          },
        },
      });

      const text = response.output_text;
      evaluation = JSON.parse(text) as EvaluatorOutput;
      log(`Evaluation: quality=${evaluation.quality}/10 confidence=${evaluation.confidence} tech_limit=${evaluation.is_technical_limitation} tools_ok=${evaluation.tool_usage_adequate} (${Date.now() - t0}ms)`);
    } catch (err) {
      log(`Evaluator LLM call failed: ${err instanceof Error ? err.message : String(err)}, accepting response`);
      return {};
    }

    if (evaluation.quality >= QUALITY_ACCEPT_THRESHOLD) {
      log(`Quality ${evaluation.quality} >= ${QUALITY_ACCEPT_THRESHOLD}, accepting`);
      return {};
    }

    if (evaluation.is_technical_limitation && evaluation.confidence >= CONFIDENCE_TECHNICAL_THRESHOLD) {
      log(`Technical limitation (confidence ${evaluation.confidence}), accepting`);
      return {};
    }

    const lastQuality = state.previousQualities[state.previousQualities.length - 1];
    if (lastQuality !== undefined && evaluation.quality <= lastQuality) {
      log(`Quality ${evaluation.quality} not improving (was ${lastQuality}), accepting to break loop`);
      return {};
    }

    state.evaluatorRetries++;
    state.previousQualities.push(evaluation.quality);
    state.previousFeedback.push(evaluation.feedback);

    const feedbackParts = [
      `Quality evaluation: ${evaluation.quality}/10.`,
    ];
    if (evaluation.issues.length > 0) {
      feedbackParts.push(`Issues found: ${evaluation.issues.join('; ')}.`);
    }
    if (evaluation.feedback) {
      feedbackParts.push(evaluation.feedback);
    }
    if (!evaluation.tool_usage_adequate) {
      feedbackParts.push('You should use more tools to gather information before answering.');
    }
    feedbackParts.push(`This is evaluation retry ${state.evaluatorRetries}/${state.maxRetries}. Please address the issues and provide an improved response.`);

    const reason = feedbackParts.join(' ');
    log(`Requesting continuation with feedback (${reason.length} chars)`);

    return {
      continue: true,
      reason,
    };
  };
}
