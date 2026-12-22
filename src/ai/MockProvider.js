const { setTimeout: wait } = require('timers/promises');

// Used when there is no API key, so the app and the tests work for free
class MockProvider {
  constructor({ delayMs = 100 } = {}) {
    this.delayMs = delayMs;
  }

  // Same method as ClaudeProvider
  async streamReply({ prompt, onToken }) {
    const reply = `This is a mock AI reply. You sent: ${prompt}`;

    for (const word of reply.split(/(?<= )/)) { // split after each space, so the spaces are kept
      await wait(this.delayMs);
      onToken(word);
      // "@ai fail" breaks halfway, to show the retries and the error message
      if (prompt === 'fail' && word === 'reply. ') throw new Error('Mock AI failure');
    }
    return reply;
  }
}

module.exports = MockProvider;
