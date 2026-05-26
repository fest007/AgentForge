"""
多 Agent 协作节点
Workflow 模式中的多 Agent 步骤：多个 Agent 分别推理后汇总结果。
"""
import json
import time
from typing import Any

from langchain_openai import ChatOpenAI

from app.config import settings
from app.core.state import AgentState


def multi_agent_node(config: dict[str, Any]):
    async def _run(state: AgentState) -> dict[str, Any]:
        start = time.time()
        mode = config.get("collaborationMode", "planner-executor")
        agents = config.get("agents", [])

        llm = ChatOpenAI(
            model=settings.openai_model,
            temperature=0.7,
            api_key=settings.openai_api_key,
            base_url=settings.openai_base_url,
        )

        results = {}
        context = state["user_input"]

        for agent_config in agents:
            role = agent_config.get("role", "assistant")
            prompt = agent_config.get("prompt", f"You are a {role}.")

            messages = [
                {"role": "system", "content": prompt},
                {"role": "user", "content": context},
            ]

            response = await llm.ainvoke(messages)
            results[role] = response.content
            context += f"\n\n{role} output: {response.content}"

        try:
            final_result = json.loads(results.get(agents[-1]["role"], "{}")) if agents else {}
        except (json.JSONDecodeError, TypeError):
            final_result = {"text": results.get(agents[-1]["role"], "") if agents else ""}

        duration = int((time.time() - start) * 1000)
        node_runs = state.get("node_runs", [])
        node_runs.append({
            "nodeId": "multi_agent",
            "nodeType": "multi_agent",
            "nodeName": config.get("name", f"Multi-Agent ({mode})"),
            "status": "completed",
            "durationMs": duration,
        })

        return {
            **state,
            "structured_result": final_result,
            "node_runs": node_runs,
        }

    return _run
