<p align="center">
  <img src="https://ag0nts.xyz/icon.svg" alt="AGONTS Mascot" width="128" />
</p>

<h1 align="center">AGONTS SDK</h1>

<p align="center">
  The official, lightweight, and type-safe TypeScript/JavaScript SDK for interacting with the <strong><a href="https://ag0nts.xyz">AGONTS</a></strong> industrial AI agent platform.
</p>

<p align="center">
  <a href="#installation">Installation</a> &middot;
  <a href="#quick-start">Quick Start</a> &middot;
  <a href="#streaming-vercel-ai-sdk-style">Streaming</a> &middot;
  <a href="#api-reference">API Reference</a> &middot;
  <a href="#license">License</a>
</p>

---

AGONTS SDK is designed to be a minimalist, developer-friendly client built on top of our external API (`https://ag0nts.xyz/_api`). It provides identical semantics and primitives to the popular `vercel/ai` SDK, offering seamless SSE parsing, text streaming, and Next.js / Remix / Elysia API response helpers out of the box.

## Installation

```bash
bun add agonts-sdk
# or
npm install agonts-sdk
# or
pnpm add agonts-sdk
```

## Quick Start

### 1. Initialize the Client

```typescript
import { Agonts } from "agonts-sdk";

const agonts = new Agonts({
  apiKey: process.env.AGONTS_API_KEY || "",
  baseUrl: "https://ag0nts.xyz/_api",
});
```

### 2. Spawn a New Session (Agent or Flow)

You can launch a new chat session by specifying an `agentId` (a custom agent) or `flowId` (an automated conversation flow):

```typescript
const session = await agonts.sessions.create({
  agentId: "a3d13264-b529-4509-906d-55b6c32145b2",
  title: "Warehouse Logistics Help",
});

console.log(session.id);
```

### 3. Send a Message (Synchronous)

```typescript
const result = await agonts.sessions.sendMessage(session.id, {
  content: "Identify missing items in MES batch #482",
});

console.log(result.assistantMessage);
```

## Streaming (Vercel AI SDK Style)

Stream text updates in real-time or pipe entire event streams directly into your API route responses.

### 1. Stream Text to Console / Client

```typescript
const stream = await agonts.sessions.sendMessageStream(session.id, {
  content: "Synthesize batch report details.",
});

for await (const chunk of stream.textStream) {
  process.stdout.write(chunk);
}
```

### 2. Await Full Text

If you need both streaming and the final output, you can await the stream instance directly:

```typescript
const stream = await agonts.sessions.sendMessageStream(session.id, {
  content: "Explain the procedure.",
});

const fullText = await stream.text;
console.log(fullText);
```

### 3. Next.js App Router API Handlers

AGONTS SDK streams can be converted to standard web `Response` objects in one line.

#### Text-Only Streams

```typescript
import { Agonts } from "agonts-sdk";

export async function POST(req: Request) {
  const { sessionId, prompt } = await req.json();
  const agonts = new Agonts({ apiKey: process.env.AGONTS_API_KEY || "" });

  const stream = await agonts.sessions.sendMessageStream(sessionId, {
    content: prompt,
  });

  return stream.toTextStreamResponse();
}
```

#### Structural Event Streams (SSE)

If you want to stream all internal events (e.g. tool call executions, node enter/exits, subagent activities) to your frontend, use `toDataStreamResponse()`:

```typescript
import { Agonts } from "agonts-sdk";

export async function POST(req: Request) {
  const { sessionId, prompt } = await req.json();
  const agonts = new Agonts({ apiKey: process.env.AGONTS_API_KEY || "" });

  const stream = await agonts.sessions.sendMessageStream(sessionId, {
    content: prompt,
  });

  return stream.toDataStreamResponse();
}
```

### Code Sandboxes (Compute Primitives)

Securely execute untrusted Python or Bash scripts inside AGONTS' isolated sandbox containers:

```typescript
const sandbox = await agonts.sandboxes.create();

const result = await agonts.sandboxes.execute(sandbox.id, {
  type: "python",
  code: "print('hello from sandbox')"
});

console.log(result.stdout);
```

---

## API Reference

### Client Configurations

The `Agonts` class constructor accepts the following options:

```typescript
interface AgontsConfig {
  apiKey: string; // Plaintext API Key generated from AGONTS Workspace
  baseUrl?: string; // Target AGONTS URL (Defaults to https://ag0nts.xyz/_api)
}
```

### `agonts.sessions` Primitives

* **`create(options: SessionCreateOptions): Promise<Session>`**
  Spawns a new chat session. `options` can include `agentId`, `modelId`, `flowId`, `title`, `channel`, `customerName`, and `customerExternalId`.
* **`get(id: string): Promise<Session>`**
  Retrieves detailed metadata for a session.
* **`update(id: string, options: SessionUpdateOptions): Promise<Session>`**
  Updates metadata like `title`, `customerName` and `customerExternalId`.
* **`close(id: string, options?: SessionCloseOptions): Promise<Session>`**
  Closes the session, triggering the final operator handoff rating/comment if provided.
* **`getContext(id: string): Promise<Record<string, unknown>>`**
  Reads the current flow variable store.
* **`updateContext(id: string, context: Record<string, unknown>): Promise<Record<string, unknown>>`**
  Merges state variables into the session flow context.
* **`getRun(id: string): Promise<{ run: any, steps: any[] }>`**
  Returns the execution steps list and state details for the current flow run.
* **`listMessages(id: string, query?: { limit?: number }): Promise<Message[]>`**
  Returns the session message history.
* **`sendMessage(id: string, options: MessageCreateOptions): Promise<SyncTurnResult>`**
  Sends a user message and returns the final assistant reply as JSON.
* **`sendMessageStream(id: string, options: MessageCreateOptions): Promise<AgontsStream>`**
  Sends a user message and returns an iterable SSE event stream.

### `agonts.sandboxes` Primitives

* **`create(): Promise<Sandbox>`**
  Spawns a secure container sandbox session.
* **`execute(id: string, options: SandboxExecuteOptions): Promise<SandboxExecuteResult>`**
  Executes python or bash code inside the sandbox container and returns stdout, stderr, exit code, and generated files.

---

## License

MIT
