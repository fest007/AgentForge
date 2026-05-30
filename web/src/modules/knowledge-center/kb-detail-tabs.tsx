"use client";

/** 知识库详情 Tabs：组合概览/文档/索引/检索/搜索/评估 6 个面板。 */
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { OverviewPanel } from "./overview-panel";
import { DocumentsPanel } from "./documents-panel";
import { IndexConfigPanel } from "./index-config-panel";
import { RetrievalConfigPanel } from "./retrieval-config-panel";
import { SearchPanel } from "./search-panel";
import { EvaluatePanel } from "./evaluate-panel";
import type { KBItem } from "./types";

interface Props {
  kb: KBItem;
  onChanged?: () => void;
}

export function KBDetailTabs({ kb, onChanged }: Props) {
  return (
    <Tabs defaultValue="overview" className="w-full">
      <TabsList className="w-full">
        <TabsTrigger value="overview">概览</TabsTrigger>
        <TabsTrigger value="documents">文档</TabsTrigger>
        <TabsTrigger value="index">索引配置</TabsTrigger>
        <TabsTrigger value="retrieval">检索配置</TabsTrigger>
        <TabsTrigger value="search">检索测试</TabsTrigger>
        <TabsTrigger value="evaluate">评估</TabsTrigger>
      </TabsList>
      <TabsContent value="overview" className="pt-4">
        <OverviewPanel kb={kb} />
      </TabsContent>
      <TabsContent value="documents" className="pt-4">
        <DocumentsPanel kbId={kb.id} onChanged={onChanged} />
      </TabsContent>
      <TabsContent value="index" className="pt-4">
        <IndexConfigPanel kb={kb} onSaved={onChanged} />
      </TabsContent>
      <TabsContent value="retrieval" className="pt-4">
        <RetrievalConfigPanel kb={kb} onSaved={onChanged} />
      </TabsContent>
      <TabsContent value="search" className="pt-4">
        <SearchPanel kbId={kb.id} />
      </TabsContent>
      <TabsContent value="evaluate" className="pt-4">
        <EvaluatePanel kbId={kb.id} />
      </TabsContent>
    </Tabs>
  );
}
