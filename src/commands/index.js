const aiCommand = require('./aiCommand');
const summarizeCommand = require('./summarizeCommand');
const httpError = require('../utils/httpError');

// Returns a notice instead of posting, so only the sender sees it
const helpCommand = {
  name: '/help',
  description: '/help - show this list',
  async execute() {
    return { notice: commands.map((command) => command.description).join('\n') };
  },
};

// Command pattern: every command has a name and execute(), so the socket handler
// runs any of them the same way. To add one, write it and put it in this list.
const commands = [aiCommand, summarizeCommand, helpCommand];

// '/ai hello' → { command: aiCommand, args: 'hello' }. Returns null for a normal message.
function parseCommand(text) {
  const input = text.replace(/^@ai(?=\s|$)/i, '/ai'); // @ai is another way to write /ai
  if (!input.startsWith('/')) return null;

  const name = input.split(/\s/)[0];
  const command = commands.find((c) => c.name === name.toLowerCase());
  if (!command) throw httpError(`Unknown command ${name}. Try /help`, 400);

  return { command, args: input.slice(name.length).trim() };
}

module.exports = parseCommand;
