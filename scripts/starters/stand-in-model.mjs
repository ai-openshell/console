#!/usr/bin/env node
// A stand-in model endpoint for the agent starter check (verify.mjs). It
// speaks enough of the OpenAI API for an agent to complete one request:
// GET /v1/models, and POST /v1/chat/completions, streamed or not, answered
// with a fixed reply. It answers only a request whose bearer is the key the
// check gave the provider, so a completed request also proves the gateway
// swapped the sandbox's placeholder for the provider's credential on the way
// out. GET /seen lists the requests it was sent.
//
//   STAND_IN_KEY=<key> node scripts/starters/stand-in-model.mjs <port>
//
// No dependencies: verify.mjs runs it in a plain node image on the Docker
// host's network, where a sandbox reaches it.

import http from 'node:http';

export const REPLY = 'Hello from the stand-in model.';
export const MODEL = 'stand-in';

const json = (res, code, body) => {
  const data = JSON.stringify(body);
  res.writeHead(code, {
    'content-type': 'application/json',
    'content-length': Buffer.byteLength(data),
  });
  res.end(data);
};

const readBody = (req) =>
  new Promise((resolve) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString() || '{}'));
      } catch {
        resolve({});
      }
    });
  });

export const createStandIn = (key) => {
  const seen = [];
  return http.createServer(async (req, res) => {
    const path = (req.url ?? '/').split('?')[0].replace(/\/+$/, '');
    if (req.method === 'GET' && path === '/seen') return json(res, 200, seen);
    const authorized = req.headers.authorization === `Bearer ${key}`;
    if (req.method === 'GET' && path.endsWith('/models')) {
      seen.push({ method: 'GET', path, authorized });
      return json(res, 200, {
        object: 'list',
        data: [{ id: MODEL, object: 'model', owned_by: 'stand-in' }],
      });
    }
    if (req.method !== 'POST') return json(res, 404, { error: 'not found' });
    const body = await readBody(req);
    // Keep only the requested output limit, never prompts or credentials.
    seen.push({
      method: 'POST',
      path,
      authorized,
      model: body.model,
      maxTokens: body.max_tokens ?? body.max_completion_tokens,
    });
    if (!path.endsWith('/chat/completions')) {
      return json(res, 404, { error: { message: 'not found' } });
    }
    if (!authorized) {
      return json(res, 401, { error: { message: 'not the provider key' } });
    }
    const created = Math.floor(Date.now() / 1000);
    const usage = { prompt_tokens: 1, completion_tokens: 6, total_tokens: 7 };
    if (body.stream) {
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      const base = {
        id: 'stand-in-1',
        object: 'chat.completion.chunk',
        created,
        model: body.model,
      };
      const send = (data) => res.write(`data: ${JSON.stringify(data)}\n\n`);
      send({
        ...base,
        choices: [
          {
            index: 0,
            delta: { role: 'assistant', content: REPLY },
            finish_reason: null,
          },
        ],
      });
      send({
        ...base,
        choices: [{ index: 0, delta: {}, finish_reason: 'stop' }],
        usage,
      });
      res.end('data: [DONE]\n\n');
      return;
    }
    return json(res, 200, {
      id: 'stand-in-1',
      object: 'chat.completion',
      created,
      model: body.model,
      choices: [
        {
          index: 0,
          message: { role: 'assistant', content: REPLY },
          finish_reason: 'stop',
        },
      ],
      usage,
    });
  });
};

if (import.meta.url === `file://${process.argv[1]}`) {
  const port = Number(process.argv[2] ?? 11700);
  const key = process.env.STAND_IN_KEY;
  if (!key) {
    console.error('stand-in-model: STAND_IN_KEY is not set');
    process.exit(2);
  }
  createStandIn(key).listen(port, '0.0.0.0', () => {
    console.log(`stand-in-model: listening on ${port}`);
  });
}
