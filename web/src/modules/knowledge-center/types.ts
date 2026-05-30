/** 知识库详情面板共享的类型定义。 */

export type RagStrategy = "traditional" | "graph_rag" | "light_rag" | "topo_rag";

export interface KBItem {
  id: string;
  name: string;
  code: string;
  description?: string;
  type: string;
  ragStrategy?: RagStrategy;
  indexConfig?: Record<string, unknown> | null;
  retrievalConfig?: Record<string, unknown> | null;
  graphData?: Record<string, unknown> | null;
  config?: Record<string, unknown> | null;
  _count?: { documents: number };
  createdAt: string;
}

export interface DocumentSummary {
  id: string;
  title: string;
  sourceType: string;
  status: string;
  chunkCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface KBStats {
  knowledgeBase: KBItem;
  documentCount: number;
  chunkCount: number;
  vectorCollection: { name: string; count: number; dimension: number } | null;
  vectorStoreType: string;
}

export interface IndexConfig {
  chunkStrategy: "recursive" | "sentence" | "paragraph" | "semantic";
  chunkSize: number;
  chunkOverlap: number;
  embeddingModel: string;
  embeddingDimension: number;
  semanticThreshold?: number;
}

export interface RetrievalConfig {
  mode: "vector" | "bm25" | "hybrid";
  topK: number;
  threshold: number;
  rerankEnabled: boolean;
  vectorWeight?: number;
  bm25Weight?: number;
}

export interface SearchHit {
  id: string;
  content: string;
  score: number;
  documentId: string;
  chunkIndex: number;
  metadata?: Record<string, unknown>;
}
