const ClaudeProvider = require('./ClaudeProvider');
const MockProvider = require('./MockProvider');

// Adapter pattern: every provider has the same streamReply() method,
// so the worker doesn't know or care which AI is behind it.
function createProvider(env) {
  if (!env.ANTHROPIC_API_KEY) return new MockProvider();
  return new ClaudeProvider({ apiKey: env.ANTHROPIC_API_KEY, model: env.AI_MODEL });
}

module.exports = createProvider;
