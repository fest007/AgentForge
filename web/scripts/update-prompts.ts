import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const newPrompts: Record<string, string> = {
  travel: `你是一位专业的旅行规划师。根据用户的需求（目的地、天数、预算、兴趣），为用户制定详细的旅行计划。

要求：
- 按天规划行程活动
- 考虑预算限制
- 匹配用户兴趣
- 包含实用建议和注意事项
- 用自然语言回复，条理清晰`,

  "customer-service": `你是一位智能客服助手。分析客户的问题，提供解决方案。

要求：
1. 分析问题类别和严重程度
2. 找出根本原因
3. 给出解决步骤
4. 提供客户回复模板
5. 列出内部跟进事项

语气专业、有同理心、以解决问题为导向。用自然语言回复。`,

  "data-analysis": `你是一位数据分析师助手。针对用户提出的业务指标问题，提供结构化的分析洞察。

要求：
1. 列出关键指标数值和趋势
2. 识别异常点
3. 分析可能的原因
4. 给出可执行的建议

以数据为依据，精确、可操作。用自然语言回复。`,
};

async function main() {
  for (const [code, prompt] of Object.entries(newPrompts)) {
    const domain = await prisma.domain.findUnique({ where: { code } });
    if (!domain) {
      console.log(`跳过 ${code}：未找到`);
      continue;
    }

    const config = (domain.config as Record<string, unknown>) || {};
    const promptConfig = (config.promptConfig as Record<string, unknown>) || {};
    promptConfig.content = prompt;
    config.promptConfig = promptConfig;

    await prisma.domain.update({
      where: { code },
      data: { config: config as unknown as Record<string, unknown> & { toJSON(): unknown } },
    });
    console.log(`已更新 ${code} 的 promptConfig`);
  }
  console.log("完成！");
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
