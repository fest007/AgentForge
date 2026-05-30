/**
 * 工作流可视化画布
 * 基于 ReactFlow 实现节点拖放、连线、选中等交互。
 * 使用 useNodesState/useEdgesState 管理 ReactFlow 内部渲染状态，
 * 通过 store subscription 与 zustand workflow-store 双向同步。
 */
"use client";

import { useCallback, useRef, useEffect } from "react";
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  type Connection,
  type Node,
  type Edge,
  type NodeTypes,
  BackgroundVariant,
  useReactFlow,
  ReactFlowProvider,
  useNodesState,
  useEdgesState,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { useWorkflowStore } from "@/stores/workflow-store";
import type { WorkflowNode } from "@/schemas/workflow.schema";
import { AgentFlowNode } from "./nodes/agent-flow-node";
import { RagFlowNode } from "./nodes/rag-flow-node";
import { ToolFlowNode } from "./nodes/tool-flow-node";
import { ConditionFlowNode } from "./nodes/condition-flow-node";
import { ApprovalFlowNode } from "./nodes/approval-flow-node";
import { StartEndFlowNode } from "./nodes/start-end-flow-node";
import { OutputFlowNode } from "./nodes/output-flow-node";
import { SkillFlowNode } from "./nodes/skill-flow-node";
import { McpToolFlowNode } from "./nodes/mcp-flow-node";

const nodeTypes: NodeTypes = {
  agent: AgentFlowNode,
  multi_agent: AgentFlowNode,
  rag: RagFlowNode,
  tool: ToolFlowNode,
  skill: SkillFlowNode,
  mcp_tool: McpToolFlowNode,
  condition: ConditionFlowNode,
  approval: ApprovalFlowNode,
  start: StartEndFlowNode,
  end: StartEndFlowNode,
  output: OutputFlowNode,
  input_parser: AgentFlowNode,
  transform: ToolFlowNode,
  guardrail: ApprovalFlowNode,
};

const edgeStyle = { stroke: "#6366f1", strokeWidth: 2 };

interface WorkflowCanvasProps {
  onNodeSelect?: (nodeId: string | null) => void;
}

let nodeIdCounter = 0;
function generateNodeId(type: string) {
  nodeIdCounter += 1;
  return `${type}_${Date.now()}_${nodeIdCounter}`;
}

function storeNodesToFlow(storeNodes: ReturnType<typeof useWorkflowStore.getState>["nodes"]): Node[] {
  return storeNodes.map((n) => ({
    id: n.id,
    type: n.type,
    position: n.position,
    data: { label: n.name, config: n.config, nodeType: n.type },
  }));
}

function storeEdgesToFlow(storeEdges: ReturnType<typeof useWorkflowStore.getState>["edges"]): Edge[] {
  return storeEdges.map((e) => ({
    id: e.id,
    source: e.source,
    target: e.target,
    animated: true,
    style: edgeStyle,
  }));
}

function InnerCanvas({ onNodeSelect }: WorkflowCanvasProps) {
  const { getViewport } = useReactFlow();
  const wrapperRef = useRef<HTMLDivElement>(null);
  const getViewportRef = useRef(getViewport);
  useEffect(() => { getViewportRef.current = getViewport; });

  const initialNodes = storeNodesToFlow(useWorkflowStore.getState().nodes);
  const initialEdges = storeEdgesToFlow(useWorkflowStore.getState().edges);

  const [rfNodes, setRfNodes, onNodesChange] = useNodesState(initialNodes);
  const [rfEdges, setRfEdges, onEdgesChange] = useEdgesState(initialEdges);
  const syncingRef = useRef(false);

  // Sync store → ReactFlow when store changes externally (e.g. node added)
  useEffect(() => {
    const unsub = useWorkflowStore.subscribe((state, prev) => {
      if (syncingRef.current) return;
      if (state.nodes !== prev.nodes) {
        const newFlowNodes = storeNodesToFlow(state.nodes);
        setRfNodes((current) => {
          const currentIds = new Set(current.map((n) => n.id));
          const stateIds = new Set(state.nodes.map((n) => n.id));
          // Add new nodes from store
          const toAdd = newFlowNodes.filter((n) => !currentIds.has(n.id));
          // Remove nodes deleted from store
          const kept = current.filter((n) => stateIds.has(n.id));
          return [...kept, ...toAdd];
        });
      }
      if (state.edges !== prev.edges) {
        setRfEdges(storeEdgesToFlow(state.edges));
      }
    });
    return unsub;
  }, [setRfNodes, setRfEdges]);

  // Sync ReactFlow position changes → store (debounced)
  const syncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (syncTimerRef.current) clearTimeout(syncTimerRef.current);
    syncTimerRef.current = setTimeout(() => {
      const store = useWorkflowStore.getState();
      // 必须用「内容是否变化」判断，不能用 updated !== store.nodes：
      // .map() 永远返回新数组引用，恒为真 → 任何 rfNodes 变化（包括只是选中态）
      // 都会触发 setNodes，把 isDirty 误标成 true。刚加载的工作流页面顶部立刻
      // 出现"未保存"就是这条路径。
      let changed = false;
      const updated = store.nodes.map((sn) => {
        const rfNode = rfNodes.find((n) => n.id === sn.id);
        if (
          rfNode &&
          (rfNode.position.x !== sn.position.x ||
            rfNode.position.y !== sn.position.y)
        ) {
          changed = true;
          return { ...sn, position: rfNode.position };
        }
        return sn;
      });
      if (changed) {
        syncingRef.current = true;
        store.setNodes(updated);
        syncingRef.current = false;
      }
    }, 200);
    return () => { if (syncTimerRef.current) clearTimeout(syncTimerRef.current); };
  }, [rfNodes]);

  // Native drag-and-drop in capture phase
  useEffect(() => {
    const el = wrapperRef.current;
    if (!el) return;

    function handleDragOver(e: DragEvent) {
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
    }

    function handleDragEnter(e: DragEvent) {
      e.preventDefault();
    }

    function handleDrop(e: DragEvent) {
      e.preventDefault();
      e.stopPropagation();
      if (!e.dataTransfer) return;

      const nodeType = e.dataTransfer.getData("application/reactflow-type")
        || e.dataTransfer.getData("nodeType")
        || e.dataTransfer.getData("text/plain");
      const nodeLabel = e.dataTransfer.getData("application/reactflow-label")
        || e.dataTransfer.getData("nodeLabel");
      if (!nodeType) return;

      const rect = el!.getBoundingClientRect();
      const viewport = getViewportRef.current();
      const relX = e.clientX - rect.left;
      const relY = e.clientY - rect.top;
      let position = {
        x: (relX - viewport.x) / viewport.zoom,
        y: (relY - viewport.y) / viewport.zoom,
      };

      if (!isFinite(position.x) || !isFinite(position.y)) {
        position = { x: 200, y: 200 };
      }

      useWorkflowStore.getState().addNode({
        id: generateNodeId(nodeType),
        type: nodeType as WorkflowNode["type"],
        name: nodeLabel || nodeType,
        position,
        config: {},
      });
    }

    el.addEventListener("dragover", handleDragOver, true);
    el.addEventListener("dragenter", handleDragEnter, true);
    el.addEventListener("drop", handleDrop, true);

    return () => {
      el.removeEventListener("dragover", handleDragOver, true);
      el.removeEventListener("dragenter", handleDragEnter, true);
      el.removeEventListener("drop", handleDrop, true);
    };
  }, []);

  const onConnect = useCallback((params: Connection) => {
    if (!params.source || !params.target) return;
    const edgeId = `e_${params.source}_${params.target}`;
    useWorkflowStore.getState().addEdge({ id: edgeId, source: params.source, target: params.target });
  }, []);

  const onNodeClick = useCallback((_: React.MouseEvent, node: Node) => {
    useWorkflowStore.getState().selectNode(node.id);
    onNodeSelect?.(node.id);
  }, [onNodeSelect]);

  const onPaneClick = useCallback((event: React.MouseEvent) => {
    const { pendingNode, setPendingNode } = useWorkflowStore.getState();

    if (pendingNode) {
      const rect = wrapperRef.current?.getBoundingClientRect();
      const viewport = getViewport();

      let position = { x: 200, y: 200 };
      if (rect) {
        const relX = event.clientX - rect.left;
        const relY = event.clientY - rect.top;
        position = {
          x: (relX - viewport.x) / viewport.zoom,
          y: (relY - viewport.y) / viewport.zoom,
        };
      }

      if (!isFinite(position.x) || !isFinite(position.y)) {
        position = { x: 200, y: 200 };
      }

      useWorkflowStore.getState().addNode({
        id: generateNodeId(pendingNode.type),
        type: pendingNode.type as WorkflowNode["type"],
        name: pendingNode.label,
        position,
        config: {},
      });
      setPendingNode(null);
    } else {
      useWorkflowStore.getState().selectNode(null);
      onNodeSelect?.(null);
    }
  }, [onNodeSelect, getViewport]);

  const onKeyDown = useCallback((event: React.KeyboardEvent) => {
    if (event.key === "Delete" || event.key === "Backspace") {
      const { selectedNodeId, selectedEdgeId, removeNode, removeEdge } = useWorkflowStore.getState();
      if (selectedNodeId) removeNode(selectedNodeId);
      else if (selectedEdgeId) removeEdge(selectedEdgeId);
    }
  }, []);

  return (
    <div
      ref={wrapperRef}
      className="w-full h-full relative"
      onKeyDown={onKeyDown}
      tabIndex={0}
    >
      <ReactFlow
        nodes={rfNodes}
        edges={rfEdges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        onNodeClick={onNodeClick}
        onPaneClick={onPaneClick}
        nodeTypes={nodeTypes}
        defaultViewport={{ x: 0, y: 0, zoom: 1 }}
        className="bg-zinc-900"
        deleteKeyCode={null}
        style={{ width: "100%", height: "100%" }}
      >
        <Background variant={BackgroundVariant.Dots} gap={20} size={1} color="#3f3f46" />
        <Controls className="bg-zinc-800 border-zinc-700" />
        <MiniMap
          className="bg-zinc-800 border-zinc-700"
          nodeColor={(node) => {
            const colors: Record<string, string> = {
              agent: "#a855f7",
              multi_agent: "#a855f7",
              rag: "#3b82f6",
              tool: "#10b981",
              skill: "#d946ef",
              mcp_tool: "#14b8a6",
              condition: "#f59e0b",
              approval: "#f97316",
              start: "#6b7280",
              end: "#6b7280",
              output: "#6366f1",
            };
            return colors[node.type || ""] || "#6b7280";
          }}
        />
      </ReactFlow>
    </div>
  );
}

export function WorkflowCanvas({ onNodeSelect }: WorkflowCanvasProps) {
  return (
    <ReactFlowProvider>
      <InnerCanvas onNodeSelect={onNodeSelect} />
    </ReactFlowProvider>
  );
}
