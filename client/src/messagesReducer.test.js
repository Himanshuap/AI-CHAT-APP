import { test } from 'node:test';
import assert from 'node:assert/strict';
import { messagesReducer, initialState } from './messagesReducer.js';

const msg = (id) => ({ _id: id, text: `message ${id}` });
const ids = (state) => state.messages.map((message) => message._id);
const run = (...actions) => actions.reduce(messagesReducer, initialState);

test('pages are shown oldest first, with older pages on top', () => {
  const state = run(
    { type: 'page', before: null, page: { messages: [msg('4'), msg('3')], nextCursor: '3' } },
    { type: 'page', before: '3', page: { messages: [msg('2'), msg('1')], nextCursor: null } }
  );
  assert.deepEqual(ids(state), ['1', '2', '3', '4']);
  assert.equal(state.nextCursor, null);
});

test('a message from both the socket and history is shown once', () => {
  const state = run(
    { type: 'message', message: msg('3') },
    { type: 'page', before: null, page: { messages: [msg('3'), msg('2')], nextCursor: null } },
    { type: 'message', message: msg('3') }
  );
  assert.deepEqual(ids(state), ['2', '3']);
});

test('an old page that arrives after a reset is ignored', () => {
  const state = run(
    { type: 'page', before: null, page: { messages: [msg('4')], nextCursor: '4' } },
    { type: 'reset' },
    { type: 'page', before: '4', page: { messages: [msg('3')], nextCursor: '3' } }
  );
  assert.deepEqual(state, initialState);
});

test('AI tokens are joined per reply, and a retry starts the text again', () => {
  const state = run(
    { type: 'aiToken', replyId: 'a', attempt: 1, text: 'Hel' },
    { type: 'aiToken', replyId: 'b', attempt: 1, text: 'Other' },
    { type: 'aiToken', replyId: 'a', attempt: 1, text: 'lo' }
  );
  assert.deepEqual(state.aiReplies.map((reply) => reply.text), ['Hello', 'Other']);

  const retried = messagesReducer(state, { type: 'aiToken', replyId: 'a', attempt: 2, text: 'Hi' });
  assert.deepEqual(retried.aiReplies.map((reply) => reply.text), ['Hi', 'Other']);
});

test('when the AI is done, the saved message replaces the live text', () => {
  const state = run(
    { type: 'aiToken', replyId: 'a', attempt: 1, text: 'Hello' },
    { type: 'aiDone', replyId: 'a', message: msg('9') }
  );
  assert.deepEqual(state.aiReplies, []);
  assert.deepEqual(ids(state), ['9']);
});
