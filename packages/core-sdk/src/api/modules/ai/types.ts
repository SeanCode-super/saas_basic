export interface AiProviderRow {
  id: number;
  tenantId: number;
  providerCode: string;
  providerName: string;
  providerType: string;
  baseUrl: string;
  apiKey?: string;
  apiKeyMasked?: string;
  hasApiKey: boolean;
  encryptedAtRest?: boolean;
  keyVersion?: string;
  cipherDigest?: string;
  rotationCount?: number;
  status: "ENABLED" | "DISABLED";
  isDefault: number;
  sortNo: number;
  remark?: string;
  modelCount?: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface AiProviderSavePayload {
  id?: number;
  tenantId?: number;
  providerCode: string;
  providerName: string;
  providerType?: string;
  baseUrl: string;
  apiKey?: string;
  status?: string;
  isDefault?: number;
  sortNo?: number;
  remark?: string;
}

export interface AiModelConfigRow {
  id: number;
  tenantId: number;
  providerId: number;
  providerName?: string;
  providerCode?: string;
  providerType?: string;
  hasApiKey?: boolean;
  modelId: string;
  modelName: string;
  category: "CHAT" | "REASONING" | "CODER" | string;
  contextWindow: string;
  maxTokens: number;
  temperature: number;
  isDefault: number;
  status: "ENABLED" | "DISABLED";
  sortNo: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface AiModelConfigSavePayload {
  id?: number;
  tenantId?: number;
  providerId: number;
  modelId: string;
  modelName: string;
  category?: string;
  contextWindow?: string;
  maxTokens?: number;
  temperature?: number;
  isDefault?: number;
  status?: string;
  sortNo?: number;
}

export interface AiTestConnectionPayload {
  providerId?: number;
  providerType?: string;
  baseUrl?: string;
  apiKey?: string;
  testModel?: string;
}

export interface AiVendorModelTemplate {
  modelId: string;
  modelName: string;
  category: string;
  contextWindow: string;
  maxTokens: number;
  defaultTemperature: number;
}

export interface AiVendorPreset {
  vendorCode: string;
  vendorName: string;
  providerType: string;
  defaultBaseUrl: string;
  apiKeyRequired: boolean;
  authGuide: string;
  badgeColor: string;
  suggestedModels: AiVendorModelTemplate[];
}

export interface AiDiscoveredModel {
  modelId: string;
  modelName: string;
  category: string;
  contextWindow: string;
  alreadyConfigured: boolean;
}

export interface AiTestConnectionResult {
  success: boolean;
  latencyMillis: number;
  message: string;
  replySnippet?: string;
}

export interface AiCredentialRefRow {
  id: number;
  tenantId: number;
  credentialCode: string;
  providerId: number;
  keyAlias: string;
  maskedHint: string;
  encryptionAlgo: string;
  keyVersion: string;
  cipherDigest: string;
  rotationCount: number;
  lastRotatedAt?: string;
  status: string;
  remark?: string;
}

export interface VaultRotateResult {
  rotatedProviders: number;
  rotatedMcpServers: number;
  activeKeyVersion: string;
  message: string;
}

export interface AiPromptRow {
  id: number;
  tenantId: number;
  promptCode: string;
  promptName: string;
  category: string;
  activeVersion: number;
  status: string;
  systemPrompt: string;
  userTemplate: string;
  modelHint: string;
  remark?: string;
  updatedAt?: string;
}

export interface AiPromptVersionRow {
  id: number;
  promptId: number;
  versionNo: number;
  systemPrompt: string;
  userTemplate: string;
  variablesJson: string;
  modelHint?: string;
  changelog: string;
  isPublished: number;
  createdAt?: string;
}

export interface AiPromptSavePayload {
  promptCode: string;
  promptName?: string;
  category?: string;
  systemPrompt: string;
  userTemplate?: string;
  variablesJson?: string;
  modelHint?: string;
  changelog?: string;
  publishImmediately?: boolean;
}

export interface AiMcpServerRow {
  id: number;
  tenantId: number;
  serverCode: string;
  serverName: string;
  transportType: "BUILTIN_LOOPBACK" | "STREAMABLE_HTTP" | "SSE" | string;
  endpointUrl: string;
  authHeaderName: string;
  hasAuthToken: boolean;
  authTokenMasked: string;
  allowedTools: string[];
  healthStatus: string;
  lastCheckedAt?: string;
  status: string;
  remark?: string;
}

export interface AiMcpServerSavePayload {
  id?: number;
  serverCode: string;
  serverName: string;
  transportType: string;
  endpointUrl: string;
  authHeaderName?: string;
  authToken?: string;
  allowedTools?: string[];
  status?: string;
  remark?: string;
}

export interface McpDiscoveredTool {
  name: string;
  description: string;
  inputSchemaJson: string;
  whitelisted: boolean;
}

export interface AiMcpProbeResult {
  success: boolean;
  protocolVersion: string;
  serverTitle: string;
  latencyMs: number;
  message: string;
  discoveredTools: McpDiscoveredTool[];
}

export interface AiToolRow {
  id: number;
  tenantId: number;
  toolCode: string;
  toolName: string;
  semanticVersion: string;
  description: string;
  inputSchemaJson: string;
  permissionCode: string;
  riskLevel: "READ_ONLY" | "LOW" | "HIGH" | string;
  adapterType: string;
  mcpServerId?: number;
  whitelisted: boolean;
  idempotent: boolean;
  timeoutMs: number;
  status: string;
}

export interface AiTenantQuotaRow {
  tenantId: number;
  monthlyTokenLimit: number;
  usedTokensMonth: number;
  promptTokensMonth: number;
  completionTokensMonth: number;
  remainingTokens: number;
  usagePercent: number;
  estimatedCostMonth: number;
  billingMonth: string;
  rpmLimit: number;
  status: string;
}

export interface AiRunStepRow {
  id: number;
  stepNo: number;
  stepType: string;
  modelId?: string;
  toolCode?: string;
  status: string;
  promptTokens: number;
  completionTokens: number;
  latencyMs: number;
  errorType?: string;
  detailJson?: string;
  createdAt?: string;
}

export interface AiToolCallRow {
  id: number;
  runId: number;
  callNo: string;
  toolCode: string;
  adapterType: string;
  riskLevel: string;
  permissionCode: string;
  idempotencyKey: string;
  argumentsSummary: string;
  resultSummary?: string;
  permissionGranted: boolean;
  approvalStatus: "AUTO_APPROVED" | "PENDING_APPROVAL" | "APPROVED" | "REJECTED" | string;
  approvedBy?: number;
  approvedAt?: string;
  rejectReason?: string;
  executionStatus: string;
  latencyMs: number;
  createdAt?: string;
}

export interface AiRunRow {
  id: number;
  tenantId: number;
  runNo: string;
  userId: number;
  username: string;
  modelId: string;
  providerCode: string;
  promptCode?: string;
  promptVersion?: number;
  status: string;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  estimatedCost: number;
  latencyMs: number;
  errorType?: string;
  errorMessage?: string;
  traceId?: string;
  inputSummary?: string;
  outputSummary?: string;
  startedAt?: string;
  finishedAt?: string;
  steps: AiRunStepRow[];
  toolCalls: AiToolCallRow[];
}

export interface AiRunCreatePayload {
  modelId?: string;
  promptCode?: string;
  inputPrompt?: string;
  toolCode?: string;
  toolArguments?: Record<string, unknown>;
}

export interface Nl2SqlSchemaColumn {
  columnCode: string;
  columnLabel: string;
  dataType: string;
  sensitive: boolean;
}

export interface Nl2SqlSchemaTable {
  tableName: string;
  tableLabel: string;
  domain: string;
  hasDeletedColumn: boolean;
  columns: Nl2SqlSchemaColumn[];
}

export interface Nl2SqlQueryRequest {
  question: string;
  modelId?: string;
  maxRows?: number;
}

export interface Nl2SqlQueryResponse {
  question: string;
  tableNames: string[];
  sql: string;
  columns: string[];
  columnLabels: Record<string, string>;
  rows: Array<Record<string, unknown>>;
  rowCount: number;
  recommendedChartType: "BAR" | "LINE" | "PIE" | "STAT" | "TABLE" | string;
  chartTitle: string;
  chartXAxis: string;
  chartSeriesField: string;
  insights: string[];
  followUpSuggestions: string[];
  maskedFields: string[];
  executionEngine: string;
  latencyMs: number;
}

export interface AiCommandRequest {
  input: string;
  currentPath?: string;
  modelId?: string;
  executeNow?: boolean;
}

export interface AiCommandResponse {
  intentCode: string;
  intentLabel: string;
  confidence: number;
  explanation: string;
  requiresConfirmation: boolean;
  suggestedRoute: string;
  actionPayload: Record<string, unknown>;
  nl2sqlResult?: Nl2SqlQueryResponse | null;
}

export interface AiCommandHistoryRow {
  id: number | string;
  rawCommand: string;
  intentCode: string;
  confidence: number;
  generatedSql?: string;
  resultSummary?: string;
  rowCount: number;
  latencyMs: number;
  status: string;
  createdAt?: string;
}

// --- Knowledge Base & Hybrid RAG ---
export interface KnowledgeBaseRow {
  id: number;
  kbCode: string;
  kbName: string;
  category: string;
  embeddingModel: string;
  chunkSize: number;
  chunkOverlap: number;
  docCount: number;
  chunkCount: number;
  status: string;
  remark?: string;
  updatedAt?: string;
  chunkStrategy?: "LAYOUT_AWARE" | "PARENT_CHILD" | "SEMANTIC" | "FIXED" | string;
  rerankModel?: string;
  vectorStoreType?: "MYSQL_HYBRID" | "QDRANT" | "PGVECTOR" | string;
  vectorEndpoint?: string;
  vectorCollection?: string;
  vectorApiKey?: string;
  hasVectorApiKey?: boolean;
  defaultSecurityLevel?: "PUBLIC" | "INTERNAL" | "CONFIDENTIAL" | "RESTRICTED" | string;
  enableOcr?: boolean;
  enableQueryRewrite?: boolean;
  enableHallucinationGuard?: boolean;
  lastSyncedAt?: string;
}

export interface KnowledgeDocRow {
  id: number;
  kbId: number;
  docName: string;
  fileType: string;
  fileSize: number;
  parseStatus: string;
  chunkCount: number;
  charCount: number;
  summary?: string;
  createdAt?: string;
  parseMode?: string;
  sourceType?: string;
  sourceRef?: string;
  visibilityScope?: "ALL" | "DEPT" | "ROLE" | "MANAGEMENT_ONLY" | string;
  securityLevel?: "PUBLIC" | "INTERNAL" | "CONFIDENTIAL" | "RESTRICTED" | string;
  allowedDeptIds?: string;
  allowedRoleCodes?: string;
  docVersion?: number;
  contentSha256?: string;
}

export interface KnowledgeChunkRow {
  id: number;
  docId: number;
  chunkIndex: number;
  pageNo: number;
  sectionTitle?: string;
  content: string;
  keywords?: string;
  parentChunkIndex?: number | null;
  parentContent?: string | null;
  embeddingModel?: string | null;
  embeddingDims?: number;
}

export interface KnowledgeCitation {
  citationNo: number;
  chunkId: number;
  docId: number;
  docName: string;
  pageNo: number;
  sectionTitle?: string;
  excerpt: string;
  score: number;
}

export interface KnowledgeAskResponse {
  question: string;
  answer: string;
  engine: string;
  latencyMs: number;
  citations: KnowledgeCitation[];
  rewrittenQuestion?: string;
  aclFilterSummary?: string;
  embeddingEngine?: string;
  rerankEngine?: string;
  vectorStoreType?: string;
  rewriteMs?: number;
  retrieveMs?: number;
  rerankMs?: number;
  llmMs?: number;
  faithfulnessScore?: number;
  injectionBlocked?: boolean;
  hallucinationFlagged?: boolean;
  traceId?: number | null;
}

export interface VectorStoreHealthResult {
  reachable: boolean;
  driverType: string;
  endpoint: string;
  collection?: string;
  latencyMs: number;
  message: string;
}

export interface RagReindexResult {
  kbId: number;
  reindexedDocs: number;
  reindexedChunks: number;
  embeddingEngine: string;
  vectorStoreType: string;
  durationMs: number;
}

export interface RagQueryTraceRow {
  id: number;
  kbId?: number;
  username?: string;
  rawQuestion: string;
  rewrittenQuestion?: string;
  aclFilterSummary?: string;
  retrievalEngine?: string;
  embeddingEngine?: string;
  rerankEngine?: string;
  vectorStoreType?: string;
  rewriteMs: number;
  retrieveMs: number;
  rerankMs: number;
  llmMs: number;
  totalMs: number;
  hitCount: number;
  faithfulnessScore: number;
  injectionBlocked: boolean;
  hallucinationFlagged: boolean;
  feedbackRating: number;
  feedbackNote?: string;
  createdAt?: string;
}

export interface RagEvalCaseRow {
  id: number;
  kbId: number;
  caseName: string;
  question: string;
  expectedDocIds: number[];
  expectedKeywords: string[];
  referenceAnswer?: string;
  category: string;
  enabled: boolean;
  updatedAt?: string;
}

export interface RagEvalCaseResult {
  question: string;
  retrievedCount: number;
  recall: number;
  reciprocalRank: number;
  ndcg: number;
  hit: boolean;
  contextPrecision?: number;
  faithfulness?: number;
}

export interface RagEvalReport {
  publicId: string;
  kbId: number;
  evalName: string;
  topK: number;
  sampleCount: number;
  recallAtK: number;
  mrr: number;
  ndcgAtK: number;
  hitRate: number;
  avgLatencyMs: number;
  status: string;
  caseResults: RagEvalCaseResult[];
  faithfulness?: number;
  answerRelevance?: number;
  contextPrecision?: number;
  retrievalEngine?: string;
  rerankUsed?: boolean;
}

export interface DocumentRiskItem {
  riskLevel: "HIGH" | "MEDIUM" | "LOW" | string;
  category: string;
  clauseExcerpt: string;
  issueSummary: string;
  policyCitation: string;
  suggestedRevision: string;
}

export interface DocumentReviewResponse {
  documentTitle: string;
  complianceScore: number;
  highRiskCount: number;
  mediumRiskCount: number;
  summary: string;
  risks: DocumentRiskItem[];
  references: KnowledgeCitation[];
}

// --- Visual Agent Studio ---
export interface AiAgentRow {
  id: number;
  agentCode: string;
  agentName: string;
  avatar: string;
  roleTitle: string;
  systemPrompt: string;
  modelId: string;
  kbIds: number[];
  toolCodes: string[];
  channelTypes: string;
  temperature: number;
  welcomeMessage?: string;
  status: string;
  runCount: number;
  remark?: string;
}

export interface AiToolOption {
  toolCode: string;
  toolName: string;
  category: string;
  riskLevel: string;
  description: string;
}

export interface AgentChatResponse {
  agentId: number;
  sessionId: number;
  agentName: string;
  reply: string;
  engine: string;
  toolTraces: string[];
  citations: KnowledgeCitation[];
  latencyMs: number;
}

// --- Fine-tuning Workbench ---
export interface FinetuneDatasetRow {
  id: number;
  datasetCode: string;
  datasetName: string;
  taskType: string;
  sampleCount: number;
  approvedCount: number;
  formatType: string;
  status: string;
  remark?: string;
}

export interface FinetuneSampleRow {
  id: number;
  datasetId: number;
  instruction: string;
  inputText?: string;
  outputText: string;
  sourceType: string;
  qualityScore: number;
  reviewStatus: "PENDING" | "APPROVED" | "REJECTED" | string;
  desensitized: boolean;
  createdAt?: string;
}

export interface FinetuneJobRow {
  id: number;
  jobCode: string;
  jobName: string;
  datasetId: number;
  baseModel: string;
  tuningMethod: string;
  epochs: number;
  learningRate: string;
  loraRank: number;
  status: string;
  progressPercent: number;
  trainLoss: number;
  evalAccuracy: number;
  baselineAccuracy: number;
  outputModelId?: string;
  metrics: {
    lossCurve?: number[];
    baselineSqlValidRate?: number;
    tunedSqlValidRate?: number;
    approvedSampleCount?: number;
    avgLatencyDeltaMs?: number;
  };
  createdAt?: string;
}

// --- Visual Agent DAG Orchestration ---
export type AgentWorkflowNodeType =
  | "START"
  | "LLM"
  | "CONDITION"
  | "KNOWLEDGE_RAG"
  | "TOOL_MCP"
  | "SUB_AGENT"
  | "HTTP_REQUEST"
  | "LOOP"
  | "PARALLEL"
  | "CODE_TEMPLATE"
  | "END";

export interface AgentWorkflowNode {
  id: string;
  type: AgentWorkflowNodeType | string;
  label: string;
  x: number;
  y: number;
  config: Record<string, any>;
}

export interface AgentWorkflowEdge {
  id: string;
  source: string;
  target: string;
  sourceHandle?: string;
  label?: string;
}

export interface AgentWorkflowGraph {
  nodes: AgentWorkflowNode[];
  edges: AgentWorkflowEdge[];
}

export interface AgentWorkflowVariableSpec {
  name: string;
  type: string;
  required: boolean;
  defaultValue?: string;
}

export interface AgentWorkflowRow {
  id: number;
  publicId: string;
  workflowCode: string;
  workflowName: string;
  agentId?: number;
  triggerMode: string;
  graph: AgentWorkflowGraph;
  variablesSchema: AgentWorkflowVariableSpec[];
  defaultModelId?: string;
  fallbackModelIds: string[];
  status: "DRAFT" | "PUBLISHED" | string;
  publishedVersion: number;
  runCount: number;
  remark?: string;
  updatedAt?: string;
}

export interface AgentWorkflowSavePayload {
  id?: number;
  workflowCode?: string;
  workflowName: string;
  agentId?: number;
  triggerMode?: string;
  graph: AgentWorkflowGraph;
  variablesSchema?: AgentWorkflowVariableSpec[];
  defaultModelId?: string;
  fallbackModelIds?: string[];
  status?: string;
  remark?: string;
}

export interface AgentWorkflowNodeTrace {
  nodeId: string;
  nodeType: string;
  nodeLabel: string;
  modelId?: string;
  providerCode?: string;
  attemptNo: number;
  fallbackUsed: boolean;
  inputSnapshot: Record<string, any>;
  outputSnapshot: Record<string, any>;
  status: "SUCCEEDED" | "FAILED" | string;
  promptTokens: number;
  completionTokens: number;
  latencyMs: number;
  errorMessage?: string;
  startedAt?: string;
  finishedAt?: string;
}

export interface AgentWorkflowRunRow {
  id: number;
  runNo: string;
  workflowId: number;
  workflowCode: string;
  triggerSource: string;
  inputs: Record<string, any>;
  outputs: Record<string, any>;
  status: "RUNNING" | "SUCCEEDED" | "FAILED" | string;
  totalTokens: number;
  totalLatencyMs: number;
  executedNodes: number;
  errorMessage?: string;
  startedAt?: string;
  finishedAt?: string;
  nodeTraces: AgentWorkflowNodeTrace[];
}

// --- AI-Native 2.0: Engine Status, Proactive Briefing, Workflow Review, Multimodal & Quick Onboard ---
export interface AiEngineStatus {
  hasLiveModel: boolean;
  engineMode: "LIVE_LLM" | "HYBRID_TOOLS_AND_RULES" | string;
  activeModelId: string;
  activeModelName: string;
  activeVendor: string;
  configuredModelsCount: number;
  liveModelsCount: number;
  registeredToolsCount: number;
  registeredTools: Array<{ toolCode: string; toolName: string; riskLevel: string }>;
  knowledgeBaseCount: number;
}

export interface CopilotToolTrace {
  toolCode: string;
  toolName: string;
  success: boolean;
  summary: string;
  latencyMs?: number;
  status?: "RUNNING" | "DONE";
}

export interface CopilotActionItem {
  label: string;
  type: "NAVIGATE" | "EXECUTE_RE_AGENT_PLAN" | string;
  routePath?: string;
  mobileRoutePath?: string;
  payload?: Record<string, any>;
}

export interface CopilotChartPayload {
  question?: string;
  sql?: string;
  rowCount: number;
  columns: string[];
  columnLabels?: Record<string, string>;
  rows: Array<Record<string, any>>;
  recommendedChartType: string;
  chartTitle?: string;
  chartXAxis?: string;
  chartSeriesField?: string;
  insights?: string[];
  followUps?: string[];
}

export interface DailyBriefingMetric {
  key: string;
  label: string;
  value: string;
  subText?: string;
  tone?: string;
}

export interface DailyBriefingActionCard {
  id: string;
  priority: "URGENT" | "HIGH" | "NORMAL" | string;
  category: string;
  title: string;
  reason: string;
  primaryActionLabel: string;
  routePath?: string;
  mobileRoutePath?: string;
  aiPrompt?: string;
  metadata?: Record<string, any>;
}

export interface DailyAiBriefingResponse {
  greeting: string;
  roleLabel: string;
  generatedAt: string;
  engineMode: string;
  executiveSummary: string;
  metrics: DailyBriefingMetric[];
  actionCards: DailyBriefingActionCard[];
  domainHeadlines: string[];
}

export interface WorkflowAiReviewCheckItem {
  code: string;
  title: string;
  status: "PASS" | "WARN" | "FAIL" | string;
  detail: string;
}

export interface WorkflowAiReviewResponse {
  instanceId: number;
  instanceNo: string;
  processCode: string;
  processName: string;
  title: string;
  riskLevel: "LOW" | "MEDIUM" | "HIGH" | string;
  recommendation: "APPROVE" | "CAUTION" | "REJECT" | string;
  confidenceScore: number;
  summary: string;
  checkItems: WorkflowAiReviewCheckItem[];
  suggestedComment: string;
  citations: KnowledgeCitation[];
  engineMode: string;
}

export interface VisionExtractRequest {
  imageBase64: string;
  mimeType?: string;
  preset?: "WECHAT_CHAT" | "BUSINESS_CARD" | "PRICE_LIST" | "RECEIPT_VOUCHER" | "GENERAL" | string;
  customPrompt?: string;
}

export interface VisionExtractResponse {
  success: boolean;
  engineMode: string;
  modelId: string;
  preset: string;
  summary: string;
  extractedFields: Record<string, any>;
  rawText: string;
  guidance: string;
}

export interface AudioTranscribeResponse {
  success: boolean;
  modelId: string;
  transcript: string;
  message: string;
}

export interface QuickOnboardRequest {
  providerCode: string;
  apiKey: string;
  baseUrl?: string;
  modelId?: string;
  setAsDefault?: boolean;
}

export interface QuickOnboardResult {
  connected: boolean;
  providerId: number;
  providerCode: string;
  modelId: string;
  latencyMs: number;
  message: string;
}
