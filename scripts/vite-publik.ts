import type { IncomingMessage, ServerResponse } from 'node:http';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { loadEnv, type Plugin } from 'vite';

/**
 * The publik version's build differences, and its server routes in development.
 *
 * `npm run dev` runs the files in /api the way Vercel does, so signing in can be
 * tried without deploying. Without VITE_PUBLIK=1 this plugin changes nothing.
 */

const SERVER_NAMES = /^(PUBLIK_|KV_REST_|UPSTASH_|VITE_PUBLIK)/;

async function toRequest(req: IncomingMessage): Promise<Request> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  const headers = new Headers();
  for (const [name, value] of Object.entries(req.headers)) {
    if (value !== undefined) headers.set(name, Array.isArray(value) ? value.join(', ') : value);
  }
  return new Request(`http://${req.headers.host}${req.url}`, {
    method: req.method,
    headers,
    body: chunks.length > 0 ? Buffer.concat(chunks) : undefined,
  });
}

async function send(response: Response, res: ServerResponse): Promise<void> {
  res.statusCode = response.status;
  response.headers.forEach((value, name) => res.setHeader(name, value));
  res.end(Buffer.from(await response.arrayBuffer()));
}

export function publik(): Plugin {
  let on = false;
  return {
    name: 'cocostudy-publik',
    config(_, { mode }) {
      const env = loadEnv(mode, process.cwd(), '');
      on = env.VITE_PUBLIK === '1';
      if (!on) return;
      for (const [name, value] of Object.entries(env)) {
        if (SERVER_NAMES.test(name)) process.env[name] ??= value;
      }
    },
    // cocostudy.space is the one search engines should show; its page says no account is needed.
    transformIndexHtml: {
      // Before Vite moves the script tag, so the page text can still be found in front of it.
      order: 'pre',
      handler(html) {
        if (!on) return html;
        return html
          .replace(/<div id="root">[\s\S]*<\/div>(?=\s*<script type="module")/, '<div id="root"></div>')
          .replace('</head>', '  <meta name="robots" content="noindex" />\n</head>');
      },
    },
    configureServer(server) {
      if (!on) return;
      server.middlewares.use(async (req, res, next) => {
        const path = /^\/(api\/[a-z]+\/[a-z]+)(?:\?|$)/.exec(req.url ?? '')?.[1];
        if (!path || !existsSync(join(server.config.root, `${path}.ts`))) return next();
        try {
          const route = await server.ssrLoadModule(`/${path}.ts`);
          const handler = route[req.method ?? 'GET'] as ((r: Request) => Promise<Response>) | undefined;
          await send(handler ? await handler(await toRequest(req)) : new Response(null, { status: 405 }), res);
        } catch (e) {
          next(e);
        }
      });
    },
  };
}
