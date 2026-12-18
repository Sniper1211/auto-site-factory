export const DEFAULT_ROBOTS_POLICY = {
  allow_googlebot: true,
  allow_bingbot: true,
  allow_oai_searchbot: true,
  allow_gptbot: false,
} as const;

export const DEFAULT_CONTENT_POLICY = {
  require_evidence_for_factual_claims: true,
  require_two_sources_for_material_claims: true,
  max_pages_initial: 12,
  max_words_per_article: 1800,
} as const;

export const DEFAULT_BUDGET_POLICY = {
  daily_llm_cost_usd: 10,
  project_llm_cost_usd: 25,
  max_agent_retries: 2,
} as const;
