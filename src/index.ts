import { AgontsStream } from "./stream";
import type {
  Message,
  MessageCreateOptions,
  Sandbox,
  SandboxExecuteOptions,
  SandboxExecuteResult,
  Session,
  SessionCloseOptions,
  SessionCreateOptions,
  SessionUpdateOptions,
  SyncTurnResult,
} from "./types";

export interface AgontsConfig {
  apiKey: string;
  baseUrl?: string;
}

export class AgontsError extends Error {
  status: number;
  code?: string;
  details?: Record<string, unknown>;

  constructor(message: string, status: number, code?: string, details?: Record<string, unknown>) {
    super(message);
    this.name = "AgontsError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export class Agonts {
  private apiKey: string;
  private baseUrl: string;

  constructor(config: AgontsConfig) {
    if (!config.apiKey) {
      throw new Error("AGONTS API Key is required.");
    }
    this.apiKey = config.apiKey;
    this.baseUrl = (config.baseUrl || "https://ag0nts.xyz/_api").replace(/\/$/, "");
  }

  private async request<T>(
    path: string,
    method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE" = "GET",
    body?: unknown,
    options: RequestInit = {},
  ): Promise<T> {
    const url = `${this.baseUrl}/api/v1${path}`;
    const headers = new Headers({
      Authorization: `Bearer ${this.apiKey}`,
      ...(body && !(body instanceof FormData) ? { "Content-Type": "application/json" } : {}),
      ...(options.headers || {}),
    });

    const fetchOptions: RequestInit = {
      ...options,
      method,
      headers,
      body: body ? (body instanceof FormData ? body : JSON.stringify(body)) : undefined,
    };

    const response = await fetch(url, fetchOptions);

    if (!response.ok) {
      let errMessage = `Request failed with status ${response.status}`;
      let errCode: string | undefined;
      let errDetails: Record<string, unknown> | undefined;

      const cloned = response.clone();
      try {
        const errJson = (await cloned.json()) as {
          error?: string;
          code?: string;
          details?: Record<string, unknown>;
          message?: string;
        };
        errMessage = errJson.error || errJson.message || errMessage;
        errCode = errJson.code;
        errDetails = errJson.details;
      } catch {
        try {
          const text = await response.text();
          if (text) {
            errMessage = text;
          }
        } catch {}
      }

      throw new AgontsError(errMessage, response.status, errCode, errDetails);
    }

    return response.json() as Promise<T>;
  }

  private async requestStream(
    path: string,
    method: "POST" = "POST",
    body?: unknown,
    options: RequestInit = {},
  ): Promise<Response> {
    const url = `${this.baseUrl}/api/v1${path}`;
    const headers = new Headers({
      Authorization: `Bearer ${this.apiKey}`,
      "Content-Type": "application/json",
      ...(options.headers || {}),
    });

    const response = await fetch(url, {
      ...options,
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });

    if (!response.ok) {
      let errMessage = `Streaming request failed with status ${response.status}`;
      const cloned = response.clone();
      try {
        const errJson = (await cloned.json()) as { error?: string; message?: string };
        errMessage = errJson.error || errJson.message || errMessage;
      } catch {
        try {
          const text = await response.text();
          if (text) {
            errMessage = text;
          }
        } catch {}
      }
      throw new AgontsError(errMessage, response.status);
    }

    return response;
  }

  sessions = {
    /**
     * Create a new chat session with an agent or flow.
     */
    create: async (options: SessionCreateOptions = {}): Promise<Session> => {
      return this.request<Session>("/sessions", "POST", options);
    },

    /**
     * Fetch session details.
     */
    get: async (id: string): Promise<Session> => {
      if (!id) throw new Error("Session ID is required.");
      return this.request<Session>(`/sessions/${id}`, "GET");
    },

    /**
     * Update session metadata.
     */
    update: async (id: string, options: SessionUpdateOptions): Promise<Session> => {
      if (!id) throw new Error("Session ID is required.");
      return this.request<Session>(`/sessions/${id}`, "PATCH", options);
    },

    /**
     * Close a session with optional operator rating/comment.
     */
    close: async (id: string, options: SessionCloseOptions = {}): Promise<Session> => {
      if (!id) throw new Error("Session ID is required.");
      return this.request<Session>(`/sessions/${id}/close`, "POST", options);
    },

    /**
     * Read the flow context variable store of a session.
     */
    getContext: async (id: string): Promise<Record<string, unknown>> => {
      if (!id) throw new Error("Session ID is required.");
      return this.request<Record<string, unknown>>(`/sessions/${id}/context`, "GET");
    },

    /**
     * Merge fields into the session's flow context.
     */
    updateContext: async (
      id: string,
      context: Record<string, unknown>,
    ): Promise<Record<string, unknown>> => {
      if (!id) throw new Error("Session ID is required.");
      return this.request<Record<string, unknown>>(`/sessions/${id}/context`, "PUT", context);
    },

    /**
     * Retrieve the run journal and steps of the current flow run.
     */
    getRun: async (id: string): Promise<{ run: unknown; steps: unknown[] }> => {
      if (!id) throw new Error("Session ID is required.");
      return this.request<{ run: unknown; steps: unknown[] }>(`/sessions/${id}/run`, "GET");
    },

    /**
     * List all messages for a session.
     */
    listMessages: async (id: string, query?: { limit?: number }): Promise<Message[]> => {
      if (!id) throw new Error("Session ID is required.");
      const params = query?.limit ? `?limit=${query.limit}` : "";
      return this.request<Message[]>(`/sessions/${id}/messages${params}`, "GET");
    },

    /**
     * Send a user message and wait synchronously for the assistant reply.
     */
    sendMessage: async (id: string, options: MessageCreateOptions): Promise<SyncTurnResult> => {
      if (!id) throw new Error("Session ID is required.");
      return this.request<SyncTurnResult>(`/sessions/${id}/messages`, "POST", options);
    },

    /**
     * Send a user message and receive an event stream (Server-Sent Events).
     */
    sendMessageStream: async (id: string, options: MessageCreateOptions): Promise<AgontsStream> => {
      if (!id) throw new Error("Session ID is required.");
      const response = await this.requestStream(`/sessions/${id}/messages/stream`, "POST", options);
      return new AgontsStream(response);
    },
  };

  sandboxes = {
    create: async (): Promise<Sandbox> => {
      return this.request<Sandbox>("/sandboxes", "POST");
    },

    execute: async (id: string, options: SandboxExecuteOptions): Promise<SandboxExecuteResult> => {
      if (!id) throw new Error("Sandbox ID is required.");
      return this.request<SandboxExecuteResult>(`/sandboxes/${id}/execute`, "POST", options);
    },
  };
}

export { AgontsStream } from "./stream";
export * from "./types";
