export interface UserProfile {
  id: string;
  email: string;
  full_name: string;
  is_active: boolean;
  created_at: string;
}

export interface AuthResponse {
  access_token: string;
  token_type: string;
  user: UserProfile;
}

export interface HealthResponse {
  status: string;
  environment: string;
  database: {
    connected: boolean;
    pgvector_version: string | null;
  };
  providers: {
    llm: { provider: string; model: string; configured: boolean };
    embedding: { provider: string; model: string; dim: number; configured: boolean };
    reranker: {
      default_provider: string;
      cohere_model: string;
      cohere_configured: boolean;
      jina_model: string;
      jina_configured: boolean;
    };
    judge: { provider: string; model: string; configured: boolean };
  };
}
