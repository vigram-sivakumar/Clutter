import { runMcpFrames } from './mcp-framing.ts';
import type { McpTool } from './mcp-framing.ts';
/** Stdio adapters share CoreClient; they contain no page rules or SQL. */
import { commandSchema, catalogue, MAX_COMMAND_FRAME_BYTES } from '../../core/src/contracts.ts';
import type { Command } from '../../core/src/contracts.ts';
import { CoreClient } from '../../core/src/client.ts';
const LIMIT = MAX_COMMAND_FRAME_BYTES;
const output = (x: unknown) => process.stdout.write(JSON.stringify(x) + '\n');
export async function runCli(
  client: CoreClient,
  args = process.argv.slice(2)
): Promise<void> {
  if (args.length === 1 && args[0] === '--help-json') {
    output({ commands: Object.keys(catalogue), inputSchema: commandSchema });
    return;
  }
  if (args.length) throw Error('Use JSON on stdin or --help-json');
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of process.stdin) {
    size += chunk.length;
    if (size > LIMIT) throw Error('FRAME_LIMIT');
    chunks.push(chunk);
  }
  try {
    const r = await client.execute(
      JSON.parse(Buffer.concat(chunks).toString('utf8'))
    );
    output(r);
    if (!r.ok) process.exitCode = 1;
  } catch {
    output({ ok: false, error: { code: 'INVALID_REQUEST' } });
    process.exitCode = 1;
  }
}
/** MCP and the historical proof bridge reuse one framer. */
export async function runMcp(client: Pick<CoreClient, 'execute'>): Promise<void> {
  const methods = ['space.list', 'space.create', 'space.rename', 'space.delete', 'space.update', 'space.avatar.read'] as const;
  const tools: McpTool[] = methods.map(method => {
    const full = catalogue[method].json;
    const properties = { ...(full.properties as Record<string, object>) };
    delete properties.apiVersion;
    delete properties.method;
    const descriptions = {
      'space.list': 'List local Spaces with stable IDs, names and immutable createdAt UTC timestamps (null when unknown).',
      'space.create': 'Create a Space with a name and optional avatar. Returns a Core-assigned createdAt UTC timestamp. Reuse operationId on retry.',
      'space.rename': 'Rename a Space by ID. Reuse operationId on retry.',
      'space.delete': 'Permanently delete a Space including all notes and files. confirmationName must exactly match its current name. Reuse operationId on retry.',
      'space.update': 'Set or clear a Space avatar. Reuse operationId on retry.',
      'space.avatar.read': 'Read the current uploaded Space avatar using its Space ID and hash.',
    };
    return {
      name: 'clutter_' + method.replaceAll('.', '_'), description: descriptions[method],
      inputSchema: { type: 'object', properties,
        required: (full.required as string[]).filter(key => !['apiVersion', 'method'].includes(key)), additionalProperties: false },
      annotations: { readOnlyHint: method === 'space.list' || method === 'space.avatar.read',
        destructiveHint: method === 'space.delete', openWorldHint: false },
      execute: async value => {
        if (!value || typeof value !== 'object' || Array.isArray(value) ||
            'apiVersion' in value || 'method' in value)
          return { ok: false, error: { code: 'INVALID_REQUEST' } };
        return client.execute({ ...value, apiVersion: 1, method } as Command);
      },
    };
  });
  return runMcpFrames({
    execute: (command) => client.execute(command as Command),
    schema: commandSchema,
    name: 'clutter',
    toolName: 'clutter_command',
    tools,
    isError: (value) =>
      !!value &&
      typeof value === 'object' &&
      'ok' in value &&
      value.ok === false,
  });
}
