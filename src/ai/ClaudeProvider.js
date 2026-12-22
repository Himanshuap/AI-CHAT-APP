const Anthropic = require('@anthropic-ai/sdk');

const DEFAULT_MODEL = 'claude-opus-5-6';

class ClaudeProvider {
  // maxRetries 0: BullMQ already retries the whole job, so the SDK should not retry too
  constructor({ apiKey, model, client = new Anthropic({ apiKey, maxRetries: 0 }) }) {
    this.model = model || DEFAULT_MODEL;
    this.client = client;
  }

  // Calls onToken for each piece of text and returns the full reply
  async streamReply({ system, prompt, onToken }) {
    const stream = this.client.messages.stream({
      model: this.model,
      max_tokens: 16000, // includes the model's hidden thinking, not only the reply
      output_config: { effort: 'low' }, // short chat answers: speed and cost matter most
      system,
      messages: [{ role: 'user', content: prompt }],
    });

    let reply = '';
    for await (const event of stream) {
      if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
        reply += event.delta.text;
        onToken(event.delta.text);
      }
    }

    // A refusal is a normal (HTTP 200) answer, so it must be checked here
    const message = await stream.finalMessage();
    if (message.stop_reason === 'refusal') return "Sorry, I can't help with that request.";
    return reply;
  }
}

module.exports = ClaudeProvider;
