// Entry point for the Workers runtime. It exports the fetch handler and nothing
// else; the counting rules are in counter.js.
import { answer } from './counter.js';

export default {
  // The runtime's third argument is the execution context, never a clock.
  fetch(request, env) {
    return answer(request, env);
  },
};
