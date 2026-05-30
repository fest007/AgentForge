"""
执行图构建器
基于 LangGraph StateGraph 将 WorkflowDefinition（节点+连线）
编译为可执行的 DAG 图。支持 agent、rag、tool、output 等节点类型。
"""
from typing import Any

from langgraph.graph import END, StateGraph

from app.core.state import AgentState
from app.nodes.agent_node import agent_node
from app.nodes.mcp_tool_node import mcp_tool_node
from app.nodes.output_node import output_node
from app.nodes.rag_node import rag_node
from app.nodes.skill_node import skill_node
from app.nodes.tool_node import tool_node


class GraphBuilder:
    """
    构建执行图。
    - Workflow 模式：按 WorkflowDefinition 中定义的 DAG 严格顺序执行
    - 默认模式（非流式 fallback）：简单 agent → output 线性流
      注意：流式默认模式已由 ReactAgent 接管，此处仅为非流式兼容
    """

    def __init__(self, session, domain_config: dict[str, Any], workflow: dict[str, Any] | None):
        self.session = session
        self.domain_config = domain_config
        self.workflow = workflow

    def build(self):
        if self.workflow and self.workflow.get("definition"):
            return self._build_from_workflow()
        return self._build_default()

    def _build_default(self):
        """非流式默认模式 fallback，流式已由 ReactAgent 处理"""
        graph = StateGraph(AgentState)
        graph.add_node("agent", agent_node(self.domain_config))
        graph.add_node("output", output_node(self.domain_config))
        graph.set_entry_point("agent")
        graph.add_edge("agent", "output")
        graph.add_edge("output", END)
        return graph.compile()

    def _build_from_workflow(self):
        definition = self.workflow["definition"]
        nodes = definition.get("nodes", [])
        edges = definition.get("edges", [])

        graph = StateGraph(AgentState)

        node_map = {}
        for node in nodes:
            node_id = node["id"]
            node_type = node["type"]
            node_config = node.get("config", {})

            if node_type == "start" or node_type == "end":
                continue

            if node_type == "agent":
                graph.add_node(node_id, agent_node({**self.domain_config, "nodeConfig": node_config}))
            elif node_type == "rag":
                graph.add_node(node_id, rag_node(node_config, self.session))
            elif node_type == "tool":
                graph.add_node(node_id, tool_node(node_config, self.session))
            elif node_type == "skill":
                graph.add_node(
                    node_id,
                    skill_node({**self.domain_config, "nodeConfig": node_config}, self.session),
                )
            elif node_type == "mcp_tool":
                graph.add_node(
                    node_id,
                    mcp_tool_node({**self.domain_config, "nodeConfig": node_config}, self.session),
                )
            elif node_type == "output":
                graph.add_node(node_id, output_node({**self.domain_config, "nodeConfig": node_config}))
            else:
                graph.add_node(node_id, agent_node({**self.domain_config, "nodeConfig": node_config}))

            node_map[node_id] = node_type

        start_node = None
        end_nodes = []
        for edge in edges:
            source = edge["source"]
            target = edge["target"]

            source_type = next((n["type"] for n in nodes if n["id"] == source), None)
            target_type = next((n["type"] for n in nodes if n["id"] == target), None)

            if source_type == "start":
                start_node = target
            elif target_type == "end":
                end_nodes.append(source)
            else:
                if source in node_map and target in node_map:
                    graph.add_edge(source, target)

        if start_node and start_node in node_map:
            graph.set_entry_point(start_node)

        for end_node in end_nodes:
            if end_node in node_map:
                graph.add_edge(end_node, END)

        if not start_node:
            first_non_special = next(
                (n["id"] for n in nodes if n["type"] not in ("start", "end")), None
            )
            if first_non_special:
                graph.set_entry_point(first_non_special)

        return graph.compile()
