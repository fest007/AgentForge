/**
 * 工作流编辑器状态管理
 * 管理画布上的节点(nodes)和连线(edges)，以及选中状态、脏标记等编辑器交互状态。
 * 作为 ReactFlow 画布和后端持久化之间的桥梁。
 */
import { create } from "zustand";
import type { WorkflowNode, WorkflowEdge } from "@/schemas/workflow.schema";

interface PendingNode {
  type: string;
  label: string;
}

interface WorkflowStore {
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
  selectedNodeId: string | null;
  selectedEdgeId: string | null;
  isDirty: boolean;
  pendingNode: PendingNode | null;

  setNodes: (nodes: WorkflowNode[]) => void;
  setEdges: (edges: WorkflowEdge[]) => void;
  addNode: (node: WorkflowNode) => void;
  updateNode: (id: string, updates: Partial<WorkflowNode>) => void;
  removeNode: (id: string) => void;
  addEdge: (edge: WorkflowEdge) => void;
  removeEdge: (id: string) => void;
  selectNode: (id: string | null) => void;
  selectEdge: (id: string | null) => void;
  setPendingNode: (pending: PendingNode | null) => void;
  loadDefinition: (definition: { nodes: WorkflowNode[]; edges: WorkflowEdge[] }) => void;
  markClean: () => void;
}

export const useWorkflowStore = create<WorkflowStore>((set) => ({
  nodes: [],
  edges: [],
  selectedNodeId: null,
  selectedEdgeId: null,
  isDirty: false,
  pendingNode: null,

  setNodes: (nodes) => set({ nodes, isDirty: true }),
  setEdges: (edges) => set({ edges, isDirty: true }),

  addNode: (node) =>
    set((state) => ({ nodes: [...state.nodes, node], isDirty: true })),

  updateNode: (id, updates) =>
    set((state) => ({
      nodes: state.nodes.map((n) => (n.id === id ? { ...n, ...updates } : n)),
      isDirty: true,
    })),

  removeNode: (id) =>
    set((state) => ({
      nodes: state.nodes.filter((n) => n.id !== id),
      edges: state.edges.filter((e) => e.source !== id && e.target !== id),
      isDirty: true,
    })),

  addEdge: (edge) =>
    set((state) => ({ edges: [...state.edges, edge], isDirty: true })),

  removeEdge: (id) =>
    set((state) => ({
      edges: state.edges.filter((e) => e.id !== id),
      isDirty: true,
    })),

  selectNode: (id) => set({ selectedNodeId: id, selectedEdgeId: null }),
  selectEdge: (id) => set({ selectedEdgeId: id, selectedNodeId: null }),
  setPendingNode: (pending) => set({ pendingNode: pending }),

  loadDefinition: (definition) =>
    set({
      nodes: definition.nodes,
      edges: definition.edges,
      isDirty: false,
      selectedNodeId: null,
      selectedEdgeId: null,
      pendingNode: null,
    }),

  markClean: () => set({ isDirty: false }),
}));
