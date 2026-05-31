import type { ChatStreamEvent } from "./types";

export class AgontsStream implements AsyncIterable<ChatStreamEvent> {
  private response: Response;
  private accumulatedText = "";
  private isConsumed = false;
  private isFinished = false;
  private eventsCache: ChatStreamEvent[] = [];
  private resolveText!: (value: string | PromiseLike<string>) => void;
  private rejectText!: (reason?: unknown) => void;
  private readonly textPromise: Promise<string>;

  constructor(response: Response) {
    this.response = response;
    this.textPromise = new Promise<string>((resolve, reject) => {
      this.resolveText = resolve;
      this.rejectText = reject;
    });
  }

  get text(): Promise<string> {
    void this.ensureConsumed();
    return this.textPromise;
  }

  async *[Symbol.asyncIterator](): AsyncIterator<ChatStreamEvent> {
    if (this.isFinished) {
      for (const event of this.eventsCache) {
        yield event;
      }
      return;
    }

    if (this.isConsumed) {
      throw new Error("Stream is already being consumed.");
    }
    this.isConsumed = true;

    if (!this.response.body) {
      this.isFinished = true;
      this.resolveText("");
      return;
    }

    const reader = this.response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) {
          break;
        }

        buffer += decoder.decode(value, { stream: true });

        while (true) {
          let boundaryIndex = buffer.indexOf("\n\n");
          let boundaryLength = 2;
          const crlfIndex = buffer.indexOf("\r\n\r\n");
          if (crlfIndex !== -1 && (boundaryIndex === -1 || crlfIndex < boundaryIndex)) {
            boundaryIndex = crlfIndex;
            boundaryLength = 4;
          }

          if (boundaryIndex === -1) {
            break;
          }

          const block = buffer.slice(0, boundaryIndex).trim();
          buffer = buffer.slice(boundaryIndex + boundaryLength);

          if (block) {
            const event = this.parseSseBlock(block);
            if (event) {
              this.trackAccumulatedData(event);
              this.eventsCache.push(event);
              yield event;
            }
          }
        }
      }

      const remainingBlock = buffer.trim();
      if (remainingBlock) {
        const event = this.parseSseBlock(remainingBlock);
        if (event) {
          this.trackAccumulatedData(event);
          this.eventsCache.push(event);
          yield event;
        }
      }

      this.isFinished = true;
      this.resolveText(this.accumulatedText);
    } catch (err) {
      this.rejectText(err);
      throw err;
    } finally {
      reader.releaseLock();
    }
  }

  private trackAccumulatedData(event: ChatStreamEvent): void {
    if (event.event === "text_delta") {
      this.accumulatedText += event.data.text;
    }
  }

  get textStream(): AsyncIterable<string> {
    const self = this;
    return {
      async *[Symbol.asyncIterator]() {
        for await (const event of self) {
          if (event.event === "text_delta") {
            yield event.data.text;
          }
        }
      },
    };
  }

  get reasoningStream(): AsyncIterable<string> {
    const self = this;
    return {
      async *[Symbol.asyncIterator]() {
        for await (const event of self) {
          if (event.event === "reasoning_delta") {
            yield event.data.text;
          }
        }
      },
    };
  }

  get fullStream(): AsyncIterable<ChatStreamEvent> {
    return this;
  }

  private async ensureConsumed(): Promise<void> {
    if (this.isConsumed || this.isFinished) return;
    try {
      for await (const _ of this) {
      }
    } catch {}
  }

  toTextStreamResponse(init?: ResponseInit): Response {
    const textStream = this.textStream;
    const stream = new ReadableStream({
      async start(controller) {
        const encoder = new TextEncoder();
        try {
          for await (const chunk of textStream) {
            controller.enqueue(encoder.encode(chunk));
          }
          controller.close();
        } catch (e) {
          controller.error(e);
        }
      },
    });

    return new Response(stream, {
      status: 200,
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-cache",
        "Transfer-Encoding": "chunked",
        ...(init?.headers || {}),
      },
      ...init,
    });
  }

  toDataStreamResponse(init?: ResponseInit): Response {
    const self = this;
    const stream = new ReadableStream({
      async start(controller) {
        const encoder = new TextEncoder();
        try {
          for await (const event of self) {
            controller.enqueue(
              encoder.encode(`event: ${event.event}\ndata: ${JSON.stringify(event.data)}\n\n`),
            );
          }
          controller.close();
        } catch (e) {
          controller.error(e);
        }
      },
    });

    return new Response(stream, {
      status: 200,
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no",
        ...(init?.headers || {}),
      },
      ...init,
    });
  }

  private parseSseBlock(block: string): ChatStreamEvent | null {
    if (block.startsWith(":")) {
      return null;
    }

    let eventType = "";
    const dataLines: string[] = [];

    const lines = block.split(/\r?\n/);
    for (const line of lines) {
      if (line.startsWith(":")) {
        continue;
      }
      if (line.startsWith("event: ")) {
        eventType = line.slice(7).trim();
      } else if (line.startsWith("data: ")) {
        dataLines.push(line.slice(6));
      } else if (line === "data:") {
        dataLines.push("");
      }
    }

    if (!eventType || dataLines.length === 0) {
      return null;
    }

    try {
      const parsedData = JSON.parse(dataLines.join("\n"));
      return {
        event: eventType,
        data: parsedData,
      } as ChatStreamEvent;
    } catch {
      return null;
    }
  }
}
