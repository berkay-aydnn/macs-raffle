import { writeFile } from 'node:fs/promises';
import { z } from 'zod';
import * as contract from '../packages/shared/src/schemas.ts';

// Writes docs/openapi.json from the same zod schemas the API validates with. Response types: packages/shared.
type Route = [method: string, path: string, summary: string, status: number, body?: z.ZodType];
const event = '/api/events/{id}';
const routes: Route[] = [
  ['get', '/api/health', 'Health check', 200],
  ['post', '/api/auth/login', 'Sign in', 200, contract.loginSchema],
  ['post', '/api/auth/logout', 'Sign out', 204],
  ['get', '/api/auth/me', 'Current user or null', 200],
  ['get', '/api/events', 'List events', 200],
  ['post', '/api/events', 'Create an event', 201, contract.createEventSchema],
  ['get', event, 'Event detail', 200],
  ['patch', event, 'Update an event', 200, contract.updateEventSchema],
  ['delete', event, 'Delete an event without draws', 204],
  ['get', `${event}/participants`, 'List participants', 200],
  ['post', `${event}/participants`, 'Add a participant', 201, contract.participantSchema],
  [
    'post',
    `${event}/participants/import`,
    'Preview or import text/CSV',
    200,
    contract.importSchema,
  ],
  [
    'post',
    `${event}/participants/bulk-delete`,
    'Delete participants',
    200,
    contract.bulkDeleteSchema,
  ],
  [
    'post',
    `${event}/participants/confirm-distinct`,
    'Confirm namesakes',
    200,
    contract.confirmDistinctSchema,
  ],
  [
    'patch',
    `${event}/participants/{participantId}`,
    'Edit a participant',
    200,
    contract.participantSchema,
  ],
  ['delete', `${event}/participants/{participantId}`, 'Remove a participant', 200],
  ['post', `${event}/prizes`, 'Add a prize', 201, contract.prizeSchema],
  ['put', `${event}/prizes/order`, 'Reorder prizes', 200, contract.prizeOrderSchema],
  ['patch', `${event}/prizes/{prizeId}`, 'Edit a prize', 200, contract.prizeSchema],
  ['delete', `${event}/prizes/{prizeId}`, 'Remove a prize', 200],
  [
    'post',
    `${event}/registration`,
    'Open or close QR registration',
    200,
    contract.registrationSchema,
  ],
  ['get', '/api/join/{code}', 'Registration form state', 200],
  ['post', '/api/join/{code}', 'Register oneself', 200, contract.joinSchema],
  ['post', `${event}/lock`, 'Lock the list', 200, contract.revisionSchema],
  ['post', `${event}/unlock`, 'Unlock before the first draw', 200, contract.revisionSchema],
  ['post', `${event}/draw`, 'Draw winners', 200, contract.drawSchema],
  ['post', `${event}/reveal`, 'Reveal a draw now', 204, z.object({ requestId: z.uuid() })],
  ['post', `${event}/complete`, 'Complete the event', 200, contract.revisionSchema],
  ['post', `${event}/archive`, 'Archive the event', 200, contract.revisionSchema],
  ['get', `${event}/results`, 'Results', 200],
  ['get', `${event}/audit`, 'Audit trail', 200],
  ['get', `${event}/export`, 'Results as CSV', 200],
  ['post', `${event}/presentation-access`, 'Create a projector link', 201],
  ['delete', `${event}/presentation-access`, 'Revoke projector links', 204],
  ['get', '/api/presentation/{eventId}', 'Projector state', 200],
];

const uuid = { type: 'string', format: 'uuid' };
const paths: Record<string, Record<string, unknown>> = {};
for (const [method, path, summary, status, body] of routes) {
  const parameters: unknown[] = [...path.matchAll(/\{(\w+)\}/g)].map(([, name]) => ({
    name,
    in: 'path',
    required: true,
    schema: name === 'code' ? { type: 'string' } : uuid,
  }));
  if (path.endsWith('/draw'))
    parameters.push({ name: 'Idempotency-Key', in: 'header', required: true, schema: uuid });
  const open =
    path.endsWith('/login') ||
    path.endsWith('/me') ||
    path.endsWith('/health') ||
    path.includes('/join/');
  (paths[path] ??= {})[method] = {
    summary,
    security: open
      ? []
      : [path.includes('/presentation/') ? { presentation: [] } : { session: [] }],
    ...(parameters.length > 0 && { parameters }),
    ...(body && {
      requestBody: {
        required: true,
        content: { 'application/json': { schema: z.toJSONSchema(body, { io: 'input' }) } },
      },
    }),
    responses: {
      [status]: { description: 'OK' },
      default: {
        description: 'Error',
        content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } },
      },
    },
  };
}
const document = {
  openapi: '3.1.0',
  info: {
    title: 'MACS Çekiliş API',
    version: '1.0.0',
    description: 'See docs/API_CONTRACT.md for rules.',
  },
  paths,
  components: {
    securitySchemes: {
      session: { type: 'apiKey', in: 'cookie', name: '__Host-macs_raffle' },
      presentation: { type: 'http', scheme: 'bearer' },
    },
    schemas: {
      Error: {
        type: 'object',
        required: ['error', 'requestId'],
        properties: {
          error: {
            type: 'object',
            required: ['code', 'message'],
            properties: {
              code: { type: 'string' },
              message: { type: 'string' },
              fields: { type: 'object', additionalProperties: { type: 'string' } },
            },
          },
          requestId: { type: 'string' },
        },
      },
    },
  },
};
await writeFile(
  new URL('../docs/openapi.json', import.meta.url),
  `${JSON.stringify(document, null, 2)}\n`,
);
