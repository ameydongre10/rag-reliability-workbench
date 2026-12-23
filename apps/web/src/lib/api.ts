import type {
  AuthResponse,
  ChunkStrategy,
  DocumentDetail,
  DocumentSummary,
  HealthResponse,
  RagHistoryItem,
  RagQueryResponse,
  RerankerMode,
  RetrievalMode,
  UserProfile,
} from "@/types/api";

export const API_BASE_URL =
  (process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000").replace(/\/+$/, "");

const TOKEN_KEY = "rrw_access_token";

export function getStoredToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string | null): void {
  if (typeof window === "undefined") return;
  if (token) {
    window.localStorage.setItem(TOKEN_KEY, token);
  } else {
    window.localStorage.removeItem(TOKEN_KEY);
  }
}

export class ApiError extends Error {
  status: number;
  provider?: string;
  model?: string;
  constructor(message: string, status: number, provider?: string, model?: string) {
    super(message);
    this.status = status;
    this.provider = provider;
    this.model = model;
  }
}

async function request<T>(
  path: string,
  options: RequestInit & { auth?: boolean; timeoutMs?: number } = {}
): Promise<T> {
  const { auth = true, timeoutMs = 45000, headers, ...rest } = options;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  const reqHeaders = new Headers(headers);
  if (!(rest.body instanceof FormData) && !reqHeaders.has("Content-Type")) {
    reqHeaders.set("Content-Type", "application/json");
  }
  if (auth) {
    const token = getStoredToken();
    if (token) {
      reqHeaders.set("Authorization", `Bearer ${token}`);
    }
  }

  try {
    const res = await fetch(`${API_BASE_URL}${path}`, {
      ...rest,
      headers: reqHeaders,
      signal: controller.signal,
    });
    if (res.status === 204) {
      return undefined as T;
    }
    const text = await res.text();
    const data = text ? JSON.parse(text) : null;
    if (!res.ok) {
      const detail =
        (data && typeof data.detail === "string" && data.detail) ||
        `Request failed (${res.status})`;
      throw new ApiError(detail, res.status, data?.provider, data?.model);
    }
    return data as T;
  } finally {
    clearTimeout(timer);
  }
}

export const apiClient = {
  health: (timeoutMs = 6000) =>
    request<HealthResponse>("/health", { auth: false, timeoutMs }),
  register: (payload: { email: string; password: string; full_name: string }) =>
    request<AuthResponse>("/api/v1/auth/register", {
      method: "POST",
      auth: false,
      body: JSON.stringify(payload),
    }),
  login: (payload: { email: string; password: string }) =>
    request<AuthResponse>("/api/v1/auth/login", {
      method: "POST",
      auth: false,
      body: JSON.stringify(payload),
    }),
  me: () => request<UserProfile>("/api/v1/auth/me"),

  listDocuments: () => request<DocumentSummary[]>("/api/v1/documents"),
  getDocument: (docId: string) => request<DocumentDetail>(`/api/v1/documents/${docId}`),
  uploadDocument: (form: FormData) =>
    request<DocumentSummary>("/api/v1/documents", {
      method: "POST",
      body: form,
      timeoutMs: 120000,
    }),
  updateDocument: (
    docId: string,
    payload: {
      title?: string;
      chunk_strategy?: ChunkStrategy;
      chunk_size?: number;
      chunk_overlap?: number;
    }
  ) =>
    request<DocumentSummary>(`/api/v1/documents/${docId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
      timeoutMs: 120000,
    }),
  deleteDocument: (docId: string) =>
    request<void>(`/api/v1/documents/${docId}`, { method: "DELETE" }),

  queryRag: (payload: {
    question: string;
    document_ids: string[];
    retrieval_mode: RetrievalMode;
    chunk_strategy_filter?: ChunkStrategy | null;
    top_n: number;
    top_k: number;
    reranker_mode: RerankerMode;
  }) =>
    request<RagQueryResponse>("/api/v1/rag/query", {
      method: "POST",
      body: JSON.stringify(payload),
      timeoutMs: 60000,
    }),
  listRagHistory: () => request<RagHistoryItem[]>("/api/v1/rag/history"),
  getRagHistoryItem: (queryId: string) =>
    request<RagQueryResponse>(`/api/v1/rag/history/${queryId}`),
};
