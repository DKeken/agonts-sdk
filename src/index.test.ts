import { beforeAll, describe, expect, mock, test } from "bun:test";
import { Agonts } from "./index";
import { AgontsStream } from "./stream";

describe("AGONTS SDK Client", () => {
  const apiKey = "test-api-key";
  const baseUrl = "https://mock-api.ag0nts.xyz";
  let client: Agonts;

  beforeAll(() => {
    client = new Agonts({ apiKey, baseUrl });
  });

  test("should initialize with correct API key and baseUrl", () => {
    expect(client).toBeDefined();
    // @ts-expect-error - access private properties for testing
    expect(client.apiKey).toBe(apiKey);
    // @ts-expect-error
    expect(client.baseUrl).toBe(baseUrl);
  });

  test("should fail initialization when apiKey is empty", () => {
    expect(() => new Agonts({ apiKey: "" })).toThrow("AGONTS API Key is required.");
  });

  test("should send request to correct sessions endpoints", async () => {
    const mockSession = {
      id: "session-uuid",
      title: "Test Title",
      status: "active",
    };

    const originalFetch = globalThis.fetch;
    globalThis.fetch = mock(async (input: RequestInfo | URL, init?: RequestInit) => {
      const urlString = input.toString();
      expect(urlString).toBe(`${baseUrl}/api/v1/sessions`);
      expect(init?.method).toBe("POST");
      const headers = init?.headers as Headers;
      expect(headers.get("Authorization")).toBe(`Bearer ${apiKey}`);
      expect(JSON.parse(init?.body as string)).toEqual({ agentId: "agent-1" });

      return new Response(JSON.stringify(mockSession), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    try {
      const session = await client.sessions.create({ agentId: "agent-1" });
      expect(session).toEqual(mockSession as any);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  test("should stream message chunks and parse correctly", async () => {
    const sseChunks = [
      ": keep-alive\n\n",
      'event: user_message\ndata: {"message":{"id":"msg-1","content":"hello"}}\n\n',
      'event: text_delta\ndata: {"text":"Hi"}\n\n',
      'event: text_delta\ndata: {"text":" there"}\n\n',
      "event: done\ndata: {}\n\n",
    ];

    const stream = new ReadableStream({
      start(controller) {
        for (const chunk of sseChunks) {
          controller.enqueue(new TextEncoder().encode(chunk));
        }
        controller.close();
      },
    });

    const mockResponse = new Response(stream, {
      status: 200,
      headers: { "Content-Type": "text/event-stream" },
    });

    const originalFetch = globalThis.fetch;
    globalThis.fetch = mock(async () => mockResponse);

    try {
      const streamRes = await client.sessions.sendMessageStream("session-uuid", {
        content: "hello",
      });

      expect(streamRes).toBeInstanceOf(AgontsStream);

      const events = [];
      for await (const event of streamRes) {
        events.push(event);
      }

      expect(events.length).toBe(4);
      expect(events[0]).toEqual({
        event: "user_message",
        data: { message: { id: "msg-1", content: "hello" } },
      } as any);
      expect(events[1]).toEqual({
        event: "text_delta",
        data: { text: "Hi" },
      } as any);

      // Verify textStream helper
      const textChunks = [];
      // Need a fresh response mock because streams are consumed once
      const textStreamResponse = new Response(
        new ReadableStream({
          start(controller) {
            for (const chunk of sseChunks) {
              controller.enqueue(new TextEncoder().encode(chunk));
            }
            controller.close();
          },
        }),
        {
          status: 200,
          headers: { "Content-Type": "text/event-stream" },
        },
      );
      const agStream = new AgontsStream(textStreamResponse);
      for await (const chunk of agStream.textStream) {
        textChunks.push(chunk);
      }
      expect(textChunks.join("")).toBe("Hi there");
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  test("should resolve stream.text and allow direct awaiting of the stream", async () => {
    const sseChunks = [
      'event: text_delta\ndata: {"text":"Hello"}\n\n',
      'event: text_delta\ndata: {"text":" World"}\n\n',
      "event: done\ndata: {}\n\n",
    ];

    const streamResponse = new Response(
      new ReadableStream({
        start(controller) {
          for (const chunk of sseChunks) {
            controller.enqueue(new TextEncoder().encode(chunk));
          }
          controller.close();
        },
      }),
      {
        status: 200,
        headers: { "Content-Type": "text/event-stream" },
      },
    );

    const agStream = new AgontsStream(streamResponse);
    const fullText = await agStream.text;
    expect(fullText).toBe("Hello World");

    const replayedText = [];
    for await (const chunk of agStream.textStream) {
      replayedText.push(chunk);
    }
    expect(replayedText.join("")).toBe("Hello World");
  });

  test("should generate correct responses from toTextStreamResponse and toDataStreamResponse", async () => {
    const sseChunks = [
      'event: text_delta\ndata: {"text":"A"}\n\n',
      'event: text_delta\ndata: {"text":"B"}\n\n',
      "event: done\ndata: {}\n\n",
    ];

    const makeStreamRes = () =>
      new Response(
        new ReadableStream({
          start(controller) {
            for (const chunk of sseChunks) {
              controller.enqueue(new TextEncoder().encode(chunk));
            }
            controller.close();
          },
        }),
        {
          status: 200,
          headers: { "Content-Type": "text/event-stream" },
        },
      );

    const stream1 = new AgontsStream(makeStreamRes());
    const textRes = stream1.toTextStreamResponse();
    expect(textRes.headers.get("Content-Type")).toBe("text/plain; charset=utf-8");
    const text = await textRes.text();
    expect(text).toBe("AB");

    const stream2 = new AgontsStream(makeStreamRes());
    const dataRes = stream2.toDataStreamResponse();
    expect(dataRes.headers.get("Content-Type")).toBe("text/event-stream");
    const dataText = await dataRes.text();
    expect(dataText).toContain("event: text_delta");
    expect(dataText).toContain('data: {"text":"A"}');
  });

  test("should create a sandbox and execute code", async () => {
    const mockSandbox = { id: "sandbox-uuid" };
    const mockResult = {
      stdout: "hello\n",
      stderr: "",
      exitCode: 0,
      files: [],
    };

    const originalFetch = globalThis.fetch;
    globalThis.fetch = mock(async (input: RequestInfo | URL, init?: RequestInit) => {
      const urlString = input.toString();
      if (urlString === `${baseUrl}/api/v1/sandboxes`) {
        expect(init?.method).toBe("POST");
        return new Response(JSON.stringify(mockSandbox), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (urlString === `${baseUrl}/api/v1/sandboxes/sandbox-uuid/execute`) {
        expect(init?.method).toBe("POST");
        expect(JSON.parse(init?.body as string)).toEqual({
          type: "python",
          code: "print('hello')",
        });
        return new Response(JSON.stringify(mockResult), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response(null, { status: 404 });
    });

    try {
      const sandbox = await client.sandboxes.create();
      expect(sandbox).toEqual(mockSandbox);

      const result = await client.sandboxes.execute(sandbox.id, {
        type: "python",
        code: "print('hello')",
      });
      expect(result).toEqual(mockResult);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  test("should support all session CRUD and context operations", async () => {
    const mockSession = { id: "session-uuid", title: "Original" };
    const mockContext = { foo: "bar" };
    const mockRun = { run: {}, steps: [] };
    const mockMessages = [{ id: "msg-1", content: "hey" }];
    const mockSyncTurn = { userMessage: {}, assistantMessage: "hi" };

    const originalFetch = globalThis.fetch;
    globalThis.fetch = mock(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = input.toString();
      const method = init?.method || "GET";

      if (url === `${baseUrl}/api/v1/sessions/session-uuid`) {
        if (method === "GET") return new Response(JSON.stringify(mockSession));
        if (method === "PATCH") {
          expect(JSON.parse(init?.body as string)).toEqual({ title: "New" });
          return new Response(JSON.stringify({ ...mockSession, title: "New" }));
        }
      }
      if (url === `${baseUrl}/api/v1/sessions/session-uuid/close`) {
        expect(method).toBe("POST");
        expect(JSON.parse(init?.body as string)).toEqual({ rating: 5 });
        return new Response(JSON.stringify(mockSession));
      }
      if (url === `${baseUrl}/api/v1/sessions/session-uuid/context`) {
        if (method === "GET") return new Response(JSON.stringify(mockContext));
        if (method === "PUT") {
          expect(JSON.parse(init?.body as string)).toEqual({ foo: "bar" });
          return new Response(JSON.stringify(mockContext));
        }
      }
      if (url === `${baseUrl}/api/v1/sessions/session-uuid/run`) {
        expect(method).toBe("GET");
        return new Response(JSON.stringify(mockRun));
      }
      if (url === `${baseUrl}/api/v1/sessions/session-uuid/messages?limit=10`) {
        expect(method).toBe("GET");
        return new Response(JSON.stringify(mockMessages));
      }
      if (url === `${baseUrl}/api/v1/sessions/session-uuid/messages` && method === "POST") {
        expect(JSON.parse(init?.body as string)).toEqual({ content: "hey" });
        return new Response(JSON.stringify(mockSyncTurn));
      }
      return new Response(null, { status: 404 });
    });

    try {
      const session = await client.sessions.get("session-uuid");
      expect(session.title).toBe("Original");

      const updated = await client.sessions.update("session-uuid", { title: "New" });
      expect(updated.title).toBe("New");

      const closed = await client.sessions.close("session-uuid", { rating: 5 });
      expect(closed).toBeDefined();

      const context = await client.sessions.getContext("session-uuid");
      expect(context).toEqual(mockContext);

      const updatedContext = await client.sessions.updateContext("session-uuid", { foo: "bar" });
      expect(updatedContext).toEqual(mockContext);

      const run = await client.sessions.getRun("session-uuid");
      expect(run).toEqual(mockRun);

      const msgs = await client.sessions.listMessages("session-uuid", { limit: 10 });
      expect(msgs).toEqual(mockMessages as any);

      const syncResult = await client.sessions.sendMessage("session-uuid", { content: "hey" });
      expect(syncResult).toEqual(mockSyncTurn as any);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  test("should handle error codes and error formatting", async () => {
    const originalFetch = globalThis.fetch;

    globalThis.fetch = mock(async () => {
      return new Response(JSON.stringify({ error: "Invalid payload", code: "INVALID_ERR" }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    });

    try {
      await client.sessions.get("session-uuid");
      expect().unreachable();
    } catch (e: any) {
      expect(e.status).toBe(400);
      expect(e.message).toBe("Invalid payload");
      expect(e.code).toBe("INVALID_ERR");
    }

    globalThis.fetch = mock(async () => {
      return new Response("Internal Server Error", { status: 500 });
    });

    try {
      await client.sessions.get("session-uuid");
      expect().unreachable();
    } catch (e: any) {
      expect(e.status).toBe(500);
      expect(e.message).toBe("Internal Server Error");
    }

    globalThis.fetch = originalFetch;
  });
});
