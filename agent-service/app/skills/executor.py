"""
Skill 执行器
按 Skill.type ∈ {prompt, chain, workflow} 分发执行，统一返回结构。

definition 字段约定：
- prompt:   {"template": str, "model": str?, "temperature": float?}
- chain:    {"steps": [{"id": str, "type": "tool"|"prompt"|"knowledge_retrieval",
                        "config": dict}], "outputRef": str?}
- workflow: {"workflowId": str}

LangSmith：execute() 用 @traceable 暴露成 chain span；prompt 类 Skill 的
LLM 调用走 ChatOpenAI（自动 trace），不再用裸 httpx 绕过 LangChain。
"""
from __future__ import annotations

import re
import time
from typing import Any

from langchain_core.messages import HumanMessage
from langchain_openai import ChatOpenAI
from langsmith import traceable
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.rag.retriever import Retriever
from app.skills.registry import SkillRegistry
from app.tools.executor import ToolExecutor


_PLACEHOLDER = re.compile(r"\{\{?\s*([\w.]+)\s*\}?\}")


def _resolve_value(path: str, ctx: dict[str, Any]) -> Any:
    """按 a.b.c 路径在 ctx 中取值，找不到时返回原占位字符串。"""
    cur: Any = ctx
    for part in path.split("."):
        if isinstance(cur, dict):
            cur = cur.get(part)
        elif isinstance(cur, list) and part.isdigit():
            idx = int(part)
            cur = cur[idx] if 0 <= idx < len(cur) else None
        else:
            return None
        if cur is None:
            return None
    return cur


def _render(template: str, ctx: dict[str, Any]) -> str:
    """{input.x} / {steps.s1.output} 占位符渲染；找不到的占位保留原样。"""
    if not template:
        return ""

    def _sub(m: re.Match[str]) -> str:
        path = m.group(1)
        val = _resolve_value(path, ctx)
        if val is None:
            return m.group(0)
        if isinstance(val, (dict, list)):
            import json as _json
            return _json.dumps(val, ensure_ascii=False)
        return str(val)

    return _PLACEHOLDER.sub(_sub, template)


class SkillExecutor:
    """技能执行入口：根据 type 分发到对应执行路径。"""

    def __init__(self, session: AsyncSession):
        self.session = session
        self.registry = SkillRegistry(session)

    @traceable(
        run_type="chain",
        name="skill_execute",
        # 实例方法的 inputs 默认会带 self/session/registry，序列化时既脏又可能炸
        process_inputs=lambda d: {k: v for k, v in d.items() if k != "self"},
    )
    async def execute(
        self,
        skill_code_or_id: str,
        input_data: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        skill = await self.registry.get_skill(skill_code_or_id)
        if not skill:
            return {"error": f"Skill '{skill_code_or_id}' not found", "status": "failed"}

        start = time.time()
        skill_type = (skill.get("type") or "").lower()
        definition = skill.get("definition") or {}
        ctx: dict[str, Any] = {"input": input_data or {}, "steps": {}}

        try:
            if skill_type == "prompt":
                output = await self._exec_prompt(definition, ctx)
            elif skill_type == "chain":
                output = await self._exec_chain(definition, ctx)
            elif skill_type == "workflow":
                output = await self._exec_workflow(definition, ctx)
            else:
                return {
                    "error": f"unknown skill type: {skill_type}",
                    "status": "failed",
                }
            duration_ms = int((time.time() - start) * 1000)
            return {
                "output": output,
                "status": "success",
                "durationMs": duration_ms,
                "steps": ctx.get("steps") or {},
            }
        except Exception as exc:  # noqa: BLE001
            duration_ms = int((time.time() - start) * 1000)
            return {
                "error": str(exc),
                "status": "failed",
                "durationMs": duration_ms,
                "steps": ctx.get("steps") or {},
            }

    # ------------------------------------------------------------------
    # 三种执行路径
    # ------------------------------------------------------------------

    async def _exec_prompt(self, definition: dict[str, Any], ctx: dict[str, Any]) -> Any:
        template = definition.get("template", "")
        rendered = _render(template, ctx)
        model = definition.get("model") or "gpt-4o-mini"
        temperature = float(definition.get("temperature", 0.3))
        return await self._call_llm(model, rendered, temperature)

    async def _exec_chain(self, definition: dict[str, Any], ctx: dict[str, Any]) -> Any:
        steps = definition.get("steps") or []
        if not steps:
            return None
        for raw_step in steps:
            step_id = raw_step.get("id") or f"step_{len(ctx['steps'])}"
            step_type = (raw_step.get("type") or "").lower()
            cfg = raw_step.get("config") or {}
            output = await self._exec_chain_step(step_type, cfg, ctx)
            ctx["steps"][step_id] = {"type": step_type, "output": output}
        # 最终输出：outputRef 指定步骤的 output；否则取最后一步
        ref = definition.get("outputRef")
        if ref:
            return _resolve_value(ref, ctx)
        last_id = list(ctx["steps"].keys())[-1]
        return ctx["steps"][last_id]["output"]

    async def _exec_chain_step(
        self,
        step_type: str,
        cfg: dict[str, Any],
        ctx: dict[str, Any],
    ) -> Any:
        if step_type == "tool":
            tool_code = cfg.get("toolCode") or ""
            tool_input = self._render_dict(cfg.get("input") or {}, ctx)
            executor = ToolExecutor(self.session)
            return await executor.execute(tool_code, tool_input)
        if step_type == "prompt":
            template = cfg.get("template", "")
            rendered = _render(template, ctx)
            model = cfg.get("model") or "gpt-4o-mini"
            temperature = float(cfg.get("temperature", 0.3))
            return await self._call_llm(model, rendered, temperature)
        if step_type == "knowledge_retrieval":
            kb_ids = cfg.get("knowledgeBaseIds") or []
            query_tpl = cfg.get("query", "{input.query}")
            query = _render(query_tpl, ctx)
            top_k = int(cfg.get("topK", 5))
            threshold = float(cfg.get("threshold", 0.0))
            rerank = bool(cfg.get("rerankEnabled", False))
            retriever = Retriever(self.session)
            return await retriever.retrieve(
                knowledge_base_ids=kb_ids,
                query=query,
                top_k=top_k,
                threshold=threshold,
                rerank_enabled=rerank,
            )
        return {"error": f"unknown step type: {step_type}"}

    def _render_dict(self, data: dict[str, Any], ctx: dict[str, Any]) -> dict[str, Any]:
        """对字典里的字符串值做占位符渲染（仅一层深）。"""
        out: dict[str, Any] = {}
        for k, v in data.items():
            out[k] = _render(v, ctx) if isinstance(v, str) else v
        return out

    async def _exec_workflow(
        self,
        definition: dict[str, Any],
        ctx: dict[str, Any],
    ) -> Any:
        """调用 WorkflowDefinition 真正执行子工作流，返回 AgentRuntime.run() 结果。

        输入约定（按优先级）：
        - user_input ← input.userInput / input.user_input / input.query
        - form_input ← input.formInput / input.form_input；缺失时取除 user_input 相关字段外的输入
        """
        workflow_id = definition.get("workflowId")
        if not workflow_id:
            raise ValueError("workflow skill 缺少 workflowId")

        # 校验工作流存在且已发布；未发布的工作流不能作为子流程被调用
        result = await self.session.execute(
            text(
                'SELECT id, code, name, "domainCode", status '
                'FROM "WorkflowDefinition" WHERE id = :id'
            ),
            {"id": workflow_id},
        )
        row = result.mappings().first()
        if not row:
            raise ValueError(f"WorkflowDefinition {workflow_id} 不存在")
        if row["status"] != "published":
            raise ValueError(
                f"WorkflowDefinition {workflow_id} 未发布（当前状态: {row['status']}）"
            )

        skill_input = ctx.get("input") or {}
        if not isinstance(skill_input, dict):
            skill_input = {"query": str(skill_input)}

        user_input_val = (
            skill_input.get("userInput")
            or skill_input.get("user_input")
            or skill_input.get("query")
            or ""
        )
        user_input = user_input_val if isinstance(user_input_val, str) else str(user_input_val)

        form_input = skill_input.get("formInput") or skill_input.get("form_input")
        if not isinstance(form_input, dict):
            form_input = {
                k: v
                for k, v in skill_input.items()
                if k not in {"userInput", "user_input", "query", "formInput", "form_input"}
            }

        # 懒加载，避免 runtime → graph_builder → skill_node → executor 的循环导入
        from app.core.runtime import AgentRuntime

        runtime = AgentRuntime(self.session)
        return await runtime.run(
            domain_code=row["domainCode"],
            agent_code=None,
            workflow_code=row["code"],
            user_input=user_input,
            form_input=form_input,
            source="skill_workflow",
        )

    # ------------------------------------------------------------------
    # LLM 调用
    # ------------------------------------------------------------------

    async def _call_llm(self, model: str, prompt: str, temperature: float) -> str:
        # 用 ChatOpenAI 而不是裸 httpx：让 LangSmith 自动捕获这次 LLM 调用，
        # 在 Skill trace 树下能看到完整 prompt / response / token 用量
        api_key = getattr(settings, "openai_api_key", "") or ""
        base_url = getattr(settings, "openai_base_url", "") or None
        if not api_key:
            return "[LLM 未配置 API key，返回占位输出] " + prompt[:200]
        llm = ChatOpenAI(
            model=model,
            temperature=temperature,
            api_key=api_key,
            base_url=base_url,
        )
        response = await llm.ainvoke([HumanMessage(content=prompt)])
        content = response.content
        return content if isinstance(content, str) else str(content)
