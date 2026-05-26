"""
风控引擎（Guardrail Engine）
在 Agent 执行前/后检查风控规则，根据条件触发 block/warn/require_human_approval 动作。
"""
from typing import Any

from pydantic import BaseModel


class GuardrailRule(BaseModel):
    name: str
    condition: str
    action: str  # "block", "warn", "require_human_approval"


class GuardrailResult(BaseModel):
    rule_name: str
    passed: bool
    action: str | None = None
    message: str | None = None


class GuardrailEngine:
    def __init__(self, rules: list[dict[str, Any]]):
        self.rules = [GuardrailRule(**r) for r in rules]

    def evaluate(self, context: dict[str, Any]) -> list[GuardrailResult]:
        results = []
        for rule in self.rules:
            try:
                passed = not bool(eval(rule.condition, {"__builtins__": {}}, context))
            except Exception:
                passed = True

            result = GuardrailResult(
                rule_name=rule.name,
                passed=passed,
                action=rule.action if not passed else None,
                message=f"Rule '{rule.name}' triggered" if not passed else None,
            )
            results.append(result)

        return results

    def should_block(self, results: list[GuardrailResult]) -> bool:
        return any(r.action == "block" and not r.passed for r in results)

    def needs_approval(self, results: list[GuardrailResult]) -> bool:
        return any(r.action == "require_human_approval" and not r.passed for r in results)
