import AgentClient from "@/components/perf/agent-client";

export const dynamic = "force-dynamic";

export default async function Page({
  params,
}: {
  params: Promise<{ botId: string }>;
}) {
  const { botId } = await params;
  return <AgentClient botId={botId} />;
}
