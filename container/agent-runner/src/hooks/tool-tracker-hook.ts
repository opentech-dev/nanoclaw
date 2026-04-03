/**
 * PostToolUse hook — records every tool call natively for evaluator evidence.
 */

import type { HookCallback } from '@anthropic-ai/claude-agent-sdk';
import type { HookSessionState } from './types.js';

export function createToolTrackerHook(state: HookSessionState): HookCallback {
  return async (input, toolUseId, _context) => {
    const toolInput = input as {
      hook_event_name: string;
      tool_name: string;
      tool_input: unknown;
      tool_response: unknown;
      tool_use_id: string;
    };

    state.toolTrace.push({
      tool_name: toolInput.tool_name,
      tool_input: toolInput.tool_input,
      tool_response: toolInput.tool_response,
      tool_use_id: toolInput.tool_use_id || toolUseId || '',
      timestamp: Date.now(),
    });

    return {};
  };
}
