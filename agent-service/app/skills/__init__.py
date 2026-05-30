"""
Skill 子系统：把一组 prompt / 工具 / 知识检索 / 工作流封装成可复用的能力单元。

执行器按 Skill.type 分发：
- prompt：使用 definition.template 渲染输入，调用 LLM 返回文本
- chain：按 definition.steps 顺序执行 tool / prompt / knowledge_retrieval，
        每一步可以引用前序步骤的输出（{steps.<id>.output}）
- workflow：调用 definition.workflowId 对应的 WorkflowDefinition

模块对外暴露：
- SkillRegistry：从 DB 读取 Skill 定义
- SkillExecutor：执行入口，统一返回 {output, status, durationMs, steps?}
"""
from app.skills.executor import SkillExecutor
from app.skills.registry import SkillRegistry

__all__ = ["SkillExecutor", "SkillRegistry"]
