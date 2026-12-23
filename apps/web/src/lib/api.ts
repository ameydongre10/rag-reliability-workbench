import type {
  AuthResponse,
  ChunkStrategy,
  DocumentChunk,
  DocumentDetail,
  DocumentSummary,
  ExperimentDetail,
  ExperimentSummary,
  GoldPassage,
  HealthResponse,
  HumanCitationLabel,
  HumanFaithfulnessLabel,
  QuestionItem,
  QuestionSetDetail,
  QuestionSetSummary,
  RagHistoryItem,
  RagQueryResponse,
  RerankerMode,
  ResearchStudy,
  RetrievalMode,
  RQType,
  ScreeningStage,
  StudyExtractionData,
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

export async function downloadAuthorizedCsv(path: string, filename: string): Promise<void> {
  const token = getStoredToken();
  const res = await fetch(`${API_BASE_URL}${path}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) {
    throw new ApiError(`CSV export failed (${res.status})`, res.status);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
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
  searchChunks: (q: string) =>
    request<DocumentChunk[]>(`/api/v1/documents/chunks/search?q=${encodeURIComponent(q)}`),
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

  // Question Sets & Questions
  listQuestionSets: () => request<QuestionSetSummary[]>("/api/v1/question-sets"),
  getQuestionSet: (setId: string) => request<QuestionSetDetail>(`/api/v1/question-sets/${setId}`),
  createQuestionSet: (payload: { name: string; description: string }) =>
    request<QuestionSetSummary>("/api/v1/question-sets", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateQuestionSet: (setId: string, payload: { name?: string; description?: string }) =>
    request<QuestionSetSummary>(`/api/v1/question-sets/${setId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  deleteQuestionSet: (setId: string) =>
    request<void>(`/api/v1/question-sets/${setId}`, { method: "DELETE" }),

  createQuestion: (
    setId: string,
    payload: {
      prompt: string;
      reference_answer?: string | null;
      unanswerable?: boolean;
      gold_chunk_ids?: string[];
      gold_passages?: GoldPassage[];
      human_faithfulness_label?: HumanFaithfulnessLabel | null;
      human_citation_label?: HumanCitationLabel | null;
      human_notes?: string | null;
    }
  ) =>
    request<QuestionItem>(`/api/v1/question-sets/${setId}/questions`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateQuestion: (
    questionId: string,
    payload: {
      prompt?: string;
      reference_answer?: string | null;
      unanswerable?: boolean;
      gold_chunk_ids?: string[];
      gold_passages?: GoldPassage[];
      human_faithfulness_label?: HumanFaithfulnessLabel | null;
      human_citation_label?: HumanCitationLabel | null;
      human_notes?: string | null;
    }
  ) =>
    request<QuestionItem>(`/api/v1/questions/${questionId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  deleteQuestion: (questionId: string) =>
    request<void>(`/api/v1/questions/${questionId}`, { method: "DELETE" }),

  // Experiments
  listExperiments: () => request<ExperimentSummary[]>("/api/v1/experiments"),
  getExperiment: (expId: string) => request<ExperimentDetail>(`/api/v1/experiments/${expId}`),
  createExperiment: (payload: {
    name: string;
    question_set_id: string;
    rq_type: RQType;
    document_ids?: string[];
    top_n?: number;
    top_k?: number;
    reranker_mode?: RerankerMode;
    retrieval_modes?: RetrievalMode[];
    chunk_strategies?: ChunkStrategy[];
    include_rerank_off_on?: boolean;
    swap_order?: boolean;
    strip_markdown?: boolean;
    run_immediately?: boolean;
  }) =>
    request<ExperimentDetail>("/api/v1/experiments", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateExperiment: (expId: string, payload: { name?: string; status?: "paused" | "queued" }) =>
    request<ExperimentSummary>(`/api/v1/experiments/${expId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  resumeExperiment: (expId: string) =>
    request<ExperimentSummary>(`/api/v1/experiments/${expId}/resume`, {
      method: "POST",
    }),
  deleteExperiment: (expId: string) =>
    request<void>(`/api/v1/experiments/${expId}`, { method: "DELETE" }),
  compareExperiments: (ids: string[]) =>
    request<ExperimentDetail[]>(
      `/api/v1/experiments/compare?${ids.map((i) => `ids=${encodeURIComponent(i)}`).join("&")}`
    ),

  // Research Studies
  listStudies: (stage?: ScreeningStage) =>
    request<ResearchStudy[]>(
      stage ? `/api/v1/studies?stage=${encodeURIComponent(stage)}` : "/api/v1/studies"
    ),
  createStudy: (payload: {
    title: string;
    authors?: string;
    year?: number | null;
    venue?: string | null;
    doi_or_url?: string | null;
    abstract?: string | null;
    screening_stage?: ScreeningStage;
    exclusion_reason?: string | null;
    screening_notes?: string | null;
    extraction_json?: Partial<StudyExtractionData>;
  }) =>
    request<ResearchStudy>("/api/v1/studies", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateStudy: (
    studyId: string,
    payload: {
      title?: string;
      authors?: string;
      year?: number | null;
      venue?: string | null;
      doi_or_url?: string | null;
      abstract?: string | null;
      screening_stage?: ScreeningStage;
      exclusion_reason?: string | null;
      screening_notes?: string | null;
      extraction_json?: StudyExtractionData;
    }
  ) =>
    request<ResearchStudy>(`/api/v1/studies/${studyId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  deleteStudy: (studyId: string) =>
    request<void>(`/api/v1/studies/${studyId}`, { method: "DELETE" }),
};
