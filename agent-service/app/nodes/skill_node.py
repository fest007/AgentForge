"""
Skill 节点
Workflow 模式中调用一个已定义的 Skill（prompt | chain | workflow）。

节点配置（node_config）字段：
- skillCode: str  — 要执行的 Skill 编码
- inputMap: dict | None — 输入映射，键为 Skill 输入字段，值为模板字符串
                            支持 {user_input} / {form_input.x} / {intermediate.x}
                            为空则把 state.form_input 整体作为输入
- outputKey: str | None — 把执行结果写入 intermediate_results 的哪个 key（默认 skillCode）
"""
from __future__ import annotations

import re
import time
from typing import Any

from langsmith import traceable
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.state import AgentState
from app.skills.executor import SkillExecutor


_PLACEHOLDER = re.compile(r"\{\{?\s*([\w.]+)\s*\}?\}")


def _resolve(path: str, state: AgentState) -> Any:
    """从 state 里按 a.b.c 取值；user_input/intermediate/form_input 是常用根。"""
    parts = path.split(".")
    head = parts[0]
    if head == "user_input":
        cur: Any = state.get("user_input", "")
    elif head == "form_input":
        cur = state.get("form_input", {})
    elif head == "intermediate":
        cur = state.get("intermediate_results", {})
    elif head == "knowledge":
        cur = state.get("knowledge_hits", [])
    else:
        cur = state.get(head)
    for p in parts[1:]:
        if isinstance(cur, dict):
            cur = cur.get(p)
        elif isinstance(cur, list) and p.isdigit():
            idx = int(p)
            cur = cur[idx] if 0 <= idx < len(cur) else None
        else:
            return None
        if cur is None:
            return None
    return cur


def _render_str(template: str, state: AgentState) -> str:
    """对字符串里 {a.b} 占位符做替换。"""
    if not template:
        return ""

    def _sub(m: re.Match[str]) -> str:
        val = _resolve(m.group(1), state)
        if val is None:
            return m.group(0)
        if isinstance(val, (dict, list)):
            import json as _json
            return _json.dumps(val, ensure_ascii=False)
        return str(val)

    return _PLACEHOLDER.sub(_sub, template)


def _build_skill_input(input_map: dict[str, Any] | None, state: AgentState) -> dict[str, Any]:
    """根据 inputMap 渲染 Skill 的输入，支持字符串模板与原值穿透。"""
    if not input_map:
        return dict(state.get("form_input") or {"query": state.get("user_input", "")})
    out: dict[str, Any] = {}
    for key, val in input_map.items():
        if isinstance(val, str):
            out[key] = _render_str(val, state)
        else:
            out[key] = val
    return out


def skill_node(config: dict[str, Any], session: AsyncSession):
    node_config = config.get("nodeConfig", config)

    @traceable(
        run_type="chain",
        name="node:skill",
        metadata={
            "node_type": "skill",
            "skill_code": node_config.get("skillCode") or "",
            "node_name": node_config.get("name") or f"Skill: {node_config.get('skillCode') or ''}",
        },
    )
    async def _run(state: AgentState) -> dict[str, Any]:
        start = time.time()
        skill_code = node_config.get("skillCode") or ""
        output_key = node_config.get("outputKey") or skill_code or "skill"

        skill_result: dict[str, Any] = {}
        node_status = "completed"
        error_msg: str | None = None

        if not skill_code:
            node_status = "failed"
            error_msg = "skill_node 缺少 skillCode"
        else:
            try:
                input_data = _build_skill_input(node_config.get("inputMap"), state)
                executor = SkillExecutor(session)
                skill_result = await executor.execute(skill_code, input_data)
                if skill_result.get("status") == "failed":
                    node_status = "failed"
                    error_msg = skill_result.get("error")
            except Exception as exc:  # noqa: BLE001
                node_status = "failed"
                error_msg = str(exc)

        duration = int((time.time() - start) * 1000)
        intermediate = state.get("intermediate_results") or {}
        intermediate[output_key] = skill_result.get("output") if skill_result else None

        node_runs = state.get("node_runs") or []
        node_runs.append({
            "nodeId": f"skill_{skill_code}",
            "nodeType": "skill",
            "nodeName": node_config.get("name") or f"Skill: {skill_code}",
            "status": node_status,
            "durationMs": duration,
            **({"error": error_msg} if error_msg else {}),
        })

        return {
            **state,
            "intermediate_results": intermediate,
            "node_runs": node_runs,
        }

    return _run
