import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { CallToolRequestSchema, ListToolsRequestSchema, ErrorCode, McpError } from '@modelcontextprotocol/sdk/types.js';
import type { Tool } from '@modelcontextprotocol/sdk/types.js';
import { MAX_COMMAND_FRAME_BYTES } from '../../core/src/contracts.ts';

export type McpTool = Tool & { execute: (value: unknown) => Promise<unknown> };
export type McpOptions = {
  execute: (command: unknown) => Promise<unknown>;
  schema: unknown;
  name: string;
  toolName?: string;
  isError?: (value: unknown) => boolean;
  tools?: McpTool[];
};
/** The official SDK owns protocol negotiation, dispatch and bounded framing. */
export async function runMcpFrames({ execute, schema, name,
  toolName = 'clutter_command', isError = () => false, tools = [],
}: McpOptions): Promise<void> {
  const definitions: McpTool[] = [{
    name: toolName,
    description: 'Advanced Clutter Core command. Acts on saved data in the local profile. Writes require write access and stable operation IDs. Prefer named tools for Space, folder, page and resource actions.',
    inputSchema: schema as Tool['inputSchema'], execute,
    annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
  }, ...tools];
  const server = new Server({ name, version: '0.1.0' }, {
    capabilities: { tools: {} },
    instructions: 'List Spaces to discover IDs. Scope content commands explicitly. Retry uncertain writes with identical inputs and the same operationId. Permanent Space deletion requires its exact current name.',
  });
  let initialized = false;
  const pending = new Set<Promise<unknown>>();
  server.oninitialized = () => { initialized = true; };
  const ready = () => {
    if (!initialized || !server.getClientVersion())
      throw new McpError(-32000, 'Initialize and send initialized first');
  };
  server.setRequestHandler(ListToolsRequestSchema, async () => {
    ready();
    return { tools: definitions.map(({ execute: _execute, ...tool }) => tool) };
  });
  server.setRequestHandler(CallToolRequestSchema, async request => {
    ready();
    const tool = definitions.find(tool => tool.name === request.params.name);
    if (!tool) throw new McpError(ErrorCode.InvalidParams, 'Unknown tool');
    try {
      const work = Promise.resolve().then(() => tool.execute(request.params.arguments));
      pending.add(work);
      let value;
      try { value = await work; } finally { pending.delete(work); }
      return { content: [{ type: 'text' as const, text: JSON.stringify(value) }],
        ...(value && typeof value === 'object' && !Array.isArray(value) ? { structuredContent: value as Record<string, unknown> } : {}),
        isError: isError(value) };
    } catch (error) {
      return { content: [{ type: 'text' as const, text: JSON.stringify({ ok: false,
        error: { code: error instanceof Error ? error.message : 'INVALID_COMMAND' } }) }], isError: true };
    }
  });
  const transport = new StdioServerTransport(process.stdin, process.stdout, { maxBufferSize: MAX_COMMAND_FRAME_BYTES });
  server.onerror = error => {
    if (/maximum size/.test(error.message)) {
      process.stderr.write('FRAME_LIMIT\n'); process.exitCode = 1;
    } else void transport.send({ jsonrpc: '2.0',
      error: { code: ErrorCode.ParseError, message: 'Invalid protocol frame' } });
  };
  // EOF is a process lifecycle boundary. The SDK owns all message buffering.
  let lastByte = 10;
  process.stdin.on('data', chunk => { if (chunk.length) lastByte = Buffer.from(chunk).at(-1) ?? 10; });
  let finish!: () => void;
  const stopped = new Promise<void>(resolve => { finish = resolve; });
  server.onclose = () => finish();
  process.stdin.once('end', async () => {
    if (lastByte !== 10) void transport.send({ jsonrpc: '2.0',
      error: { code: ErrorCode.ParseError, message: 'Truncated frame' } });
    await new Promise<void>(resolve => setImmediate(resolve));
    await Promise.allSettled([...pending]);
    // Let the SDK publish fulfilled request results before closing transport.
    await new Promise<void>(resolve => setImmediate(resolve));
    await server.close();
  });
  await server.connect(transport);
  await stopped;
}
