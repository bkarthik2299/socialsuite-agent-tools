import { config } from './config.js';
import { requestContext } from './request-context.js';

export type JsonObject = Record<string, unknown>;

export class AgentApiError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

export async function openAgentResponse(action: string, input: JsonObject, signal?: AbortSignal) {
  const apiKey = requestContext.getStore()?.apiKey ?? config.apiKey;
  if (!apiKey) {
    throw new Error('SOCIALSUITE_API_KEY is required for API-key connector mode.');
  }

  const deadline = AbortSignal.timeout(240_000);
  return fetch(config.agentApiUrl, {
    signal: signal ? AbortSignal.any([signal, deadline]) : deadline,
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ action, input }),
  });
}

export async function callAgentApi<T = unknown>(action: string, input: JsonObject = {}): Promise<T> {
  const response = await openAgentResponse(action, input);
  const payload = await response.json().catch(() => { throw new Error(`SocialSuite Agent API ${action} returned a non-JSON response (${response.status}).`); }) as { result?: T; error?: string; message?: string };
  if (!response.ok || payload.error) {
    throw new AgentApiError(payload.error || payload.message || `SocialSuite Agent API ${action} failed.`, response.status);
  }

  if (!Object.hasOwn(payload, 'result')) throw new Error(`SocialSuite Agent API ${action} returned no result. Check the endpoint and backend version.`);

  return payload.result as T;
}

export function textResult(value: unknown) {
  return {
    content: [
      {
        type: 'text' as const,
        text: JSON.stringify(value, null, 2),
      },
    ],
  };
}
