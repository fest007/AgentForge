"""
Agent 执行状态定义
AgentState 是贯穿整个执行流程的数据结构，在各节点间传递和累积。
所有节点共享同一个 state dict，各节点读取上游结果、写入自身产出。
"""
from typing import Any, TypedDict

from langgraph.graph import StateGraph


class AgentState(TypedDict, total=False):
    domain_code: str
    agent_code: str
    user_input: str
    form_input: dict[str, Any]
    source: str
    run_id: str
    prompt_snapshot: str
    knowledge_hits: list[dict[str, Any]]
    tool_calls: list[dict[str, Any]]
    node_runs: list[dict[str, Any]]
    intermediate_results: dict[str, Any]
    structured_result: dict[str, Any]
    status: str
    error: str | None
    conversation_history: list[dict[str, str]]
    duration_ms: int
    # ReAct 模式相关
    react_messages: list[dict[str, Any]]
    react_iterations: int
    available_tools: list[dict[str, Any]]
    available_knowledge_bases: list[str]
