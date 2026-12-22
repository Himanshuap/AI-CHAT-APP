// All changes to the messages of one open room. A pure function: same input, same output,
// so it can be tested without React or a server.

export const initialState = {
  messages: [], // oldest first
  nextCursor: null, // where the next older page starts; null = no older messages
  aiReplies: [], // replies still being written: { replyId, attempt, text }
};

export function messagesReducer(state, action) {
  switch (action.type) {
    case 'reset':
      return initialState;

    case 'page': {
      const { before, page } = action;
      // This page was already loaded, or the room was reset while it was loading
      if (before !== state.nextCursor) return state;

      const older = page.messages.filter((message) => !hasMessage(state, message));
      // The server sends newest first, we show oldest first
      return { ...state, messages: [...older.reverse(), ...state.messages], nextCursor: page.nextCursor };
    }

    case 'message':
      return addMessage(state, action.message);

    case 'aiToken': {
      const { replyId, attempt, text } = action;
      const current = state.aiReplies.find((reply) => reply.replyId === replyId);
      if (!current) return { ...state, aiReplies: [...state.aiReplies, { replyId, attempt, text }] };

      // A new attempt means the worker is retrying: start the text again
      const updated = { replyId, attempt, text: current.attempt === attempt ? current.text + text : text };
      return { ...state, aiReplies: state.aiReplies.map((reply) => (reply === current ? updated : reply)) };
    }

    // Replace the live text with the saved message
    case 'aiDone': {
      const aiReplies = state.aiReplies.filter((reply) => reply.replyId !== action.replyId);
      return addMessage({ ...state, aiReplies }, action.message);
    }

    default:
      throw new Error(`Unknown action: ${action.type}`);
  }
}

// The same message can come from history and from the socket
function hasMessage(state, message) {
  return state.messages.some((m) => m._id === message._id);
}

function addMessage(state, message) {
  if (hasMessage(state, message)) return state;
  return { ...state, messages: [...state.messages, message] };
}
