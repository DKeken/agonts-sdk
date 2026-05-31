export type MessageRole = "user" | "assistant" | "system" | "operator";

export type ChatSessionStatus = "active" | "ai_active" | "pending_human" | "with_human" | "closed";

export type ChatSessionChannel =
  | "web"
  | "voice"
  | "api"
  | "cli"
  | "widget"
  | "subagent"
  | "telegram"
  | "email";

export interface ToolCall {
  id: string;
  name: string;
  serverName?: string;
  params: Record<string, unknown>;
  result?: unknown;
  error?: string;
  duration?: number;
  status: "pending" | "running" | "success" | "error";
}

export interface Attachment {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  url: string | null;
  storageKey?: string;
}

export interface Message {
  id: string;
  sessionId: string;
  role: MessageRole;
  content: string;
  toolCalls?: ToolCall[];
  attachments?: Attachment[];
  quickReplies?: string[];
  metadata?: Record<string, unknown>;
  rating?: number | null;
  createdAt: string;
}

export interface Session {
  id: string;
  title: string | null;
  agentId: string | null;
  modelId: string | null;
  isFavorite: boolean;
  messageCount: number;
  lastMessageAt: string | null;
  status: ChatSessionStatus;
  operatorId: string | null;
  currentFlowId: string | null;
  currentNodeId: string | null;
  flowContext?: Record<string, unknown>;
  channel: ChatSessionChannel;
  customerName: string | null;
  customerExternalId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SessionCreateOptions {
  title?: string;
  agentId?: string;
  modelId?: string;
  flowId?: string;
  channel?: "web" | "voice" | "api";
  customerName?: string;
  customerExternalId?: string;
}

export interface SessionUpdateOptions {
  title?: string;
  customerName?: string;
  customerExternalId?: string;
}

export interface SessionCloseOptions {
  rating?: number;
  comment?: string;
}

export interface MessageCreateOptions {
  content: string;
  attachments?: Array<{
    storageKey: string;
    name: string;
    mimeType: string;
    size: number;
  }>;
  reasoningEffort?: "none" | "low" | "medium" | "high";
}

export interface SyncTurnResult {
  userMessage: Message;
  assistantMessage: Message | string | null;
  quickReplies: string[];
  dataDisplay: Array<{
    viewType: "text" | "list" | "table" | "key-value";
    text?: string;
    items?: string[];
    columns?: Array<{ key: string; label: string }>;
    rows?: Array<{ values: Record<string, string> }>;
  }>;
  statusChange: ChatSessionStatus | null;
  error: string | null;
}

// ─── Chat SSE streaming events ───

export interface ChatStreamUserMessageEvent {
  event: "user_message";
  data: { message: Message };
}

export interface ChatStreamTextDeltaEvent {
  event: "text_delta";
  data: { text: string };
}

export interface ChatStreamReasoningDeltaEvent {
  event: "reasoning_delta";
  data: { text: string };
}

export interface ChatStreamAssistantMessageEvent {
  event: "assistant_message";
  data: { message: Message };
}

export interface ChatStreamAssistantMessageChunkEvent {
  event: "assistant_message_chunk";
  data: { delta: string; messageId: string; isFinal: boolean };
}

export interface ChatStreamErrorEvent {
  event: "error";
  data: { message: string };
}

export interface ChatStreamToolCallStartEvent {
  event: "tool_call_start";
  data: { toolCall: ToolCall };
}

export interface ChatStreamToolCallResultEvent {
  event: "tool_call_result";
  data: { toolCall: ToolCall };
}

export interface ChatStreamDoneEvent {
  event: "done";
  data: Record<string, never>;
}

export interface ChatStreamQuickRepliesEvent {
  event: "quick_replies";
  data: { options: string[] };
}

export interface ChatStreamDataDisplayEvent {
  event: "data_display";
  data: {
    viewType: "text" | "list" | "table" | "key-value";
    text?: string;
    items?: string[];
    columns?: Array<{ key: string; label: string }>;
    rows?: Array<{ values: Record<string, string> }>;
  };
}

export interface ChatStreamStatusChangeEvent {
  event: "status_change";
  data: { status: ChatSessionStatus };
}

export interface ChatStreamTransferToHumanEvent {
  event: "transfer_to_human";
  data: { reason: string };
}

export interface ChatStreamSessionClosedEvent {
  event: "session_closed";
  data: Record<string, never>;
}

export interface ChatStreamNodeEnteredEvent {
  event: "node_entered";
  data: {
    nodeId: string;
    flowId: string;
    nodeType: string;
    label?: string;
    ts: string;
  };
}

export interface ChatStreamSubagentStartEvent {
  event: "subagent_start";
  data: {
    invocationId: string;
    agentId: string;
    agentName: string;
    task: string;
  };
}

export interface ChatStreamSubagentResultEvent {
  event: "subagent_result";
  data: {
    invocationId: string;
    agentId: string;
    agentName: string;
    ok: boolean;
    durationMs: number;
    error?: string;
  };
}

export type ChatStreamPhase = "connecting" | "thinking" | "executing_tool" | "composing";

export interface ChatStreamPhaseChangeEvent {
  event: "phase_change";
  data: { phase: ChatStreamPhase; detail?: string };
}

export type ChatStreamEvent =
  | ChatStreamUserMessageEvent
  | ChatStreamTextDeltaEvent
  | ChatStreamReasoningDeltaEvent
  | ChatStreamToolCallStartEvent
  | ChatStreamToolCallResultEvent
  | ChatStreamAssistantMessageEvent
  | ChatStreamAssistantMessageChunkEvent
  | ChatStreamErrorEvent
  | ChatStreamDoneEvent
  | ChatStreamQuickRepliesEvent
  | ChatStreamDataDisplayEvent
  | ChatStreamStatusChangeEvent
  | ChatStreamTransferToHumanEvent
  | ChatStreamSessionClosedEvent
  | ChatStreamNodeEnteredEvent
  | ChatStreamSubagentStartEvent
  | ChatStreamSubagentResultEvent
  | ChatStreamPhaseChangeEvent;

export interface Sandbox {
  id: string;
}

export interface SandboxExecuteOptions {
  type: "python" | "bash";
  code: string;
}

export interface SandboxFile {
  name: string;
  url: string;
  id?: string;
  size?: number;
  collectionId?: string;
}

export interface SandboxExecuteResult {
  stdout: string;
  stderr: string;
  exitCode: number;
  files: SandboxFile[];
}
