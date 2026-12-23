export type AIMessage = {
  role: 'system' | 'user';
  content: string;
};

export class AIProviderError extends Error {
  constructor(
    message: string,
    public readonly statusCode: 502 | 503
  ) {
    super(message);
    this.name = 'AIProviderError';
  }
}

type CompletionOptions = {
  maxOutputTokens: number;
  jsonMode?: boolean;
};

type GeminiResponse = {
  candidates?: Array<{
    content?: {
      parts?: Array<{ text?: string }>;
    };
  }>;
};

export const generateGeminiCompletion = async (
  messages: AIMessage[],
  options: CompletionOptions
): Promise<string> => {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new AIProviderError(
      'AI features are not configured. Ask the administrator to configure GEMINI_API_KEY.',
      503
    );
  }

  const model = process.env.GEMINI_MODEL || 'gemini-3.8-flash';
  const systemInstruction = messages
    .filter((message) => message.role === 'system')
    .map((message) => message.content)
    .join('\n\n');
  const prompt = messages
    .filter((message) => message.role === 'user')
    .map((message) => message.content)
    .join('\n\n');
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 60_000);
  let response: globalThis.Response;

  try {
    response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      {
      method: 'POST',
      headers: {
        'x-goog-api-key': apiKey,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        ...(systemInstruction ? { systemInstruction: { parts: [{ text: systemInstruction }] } } : {}),
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: {
          maxOutputTokens: options.maxOutputTokens,
          ...(options.jsonMode ? { responseMimeType: 'application/json' } : {})
        }
      }),
      signal: controller.signal
      }
    );
  } catch (error) {
    console.error('Gemini request failed:', error);
    throw new AIProviderError('Could not reach the AI provider. Please try again later.', 502);
  } finally {
    clearTimeout(timeout);
  }

  if (!response.ok) {
    console.error(`Gemini returned status ${response.status}.`);
    if (response.status === 503) {
      throw new AIProviderError('Gemini is temporarily unavailable. Please wait a moment and try again.', 503);
    }
    if (response.status === 429) {
      throw new AIProviderError('Gemini usage is currently limited. Check your quota or try again later.', 502);
    }
    if ([400, 401, 403, 404].includes(response.status)) {
      throw new AIProviderError('Gemini rejected the request. Check the key, model, and API access settings.', 502);
    }
    throw new AIProviderError('The AI provider could not generate a response. Please try again later.', 502);
  }

  let completion: GeminiResponse;
  try {
    completion = (await response.json()) as GeminiResponse;
  } catch (error) {
    console.error('Gemini returned invalid JSON:', error);
    throw new AIProviderError('The AI provider returned an invalid response. Please try again later.', 502);
  }

  const content = completion.candidates?.[0]?.content?.parts
    ?.map((part) => part.text || '')
    .join('')
    .trim();
  if (!content) {
    console.error('Gemini returned an empty completion.');
    throw new AIProviderError('The AI provider returned an empty response. Please try again later.', 502);
  }

  return content;
};
