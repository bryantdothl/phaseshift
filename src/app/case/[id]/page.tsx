import { notFound } from "next/navigation";
import Workspace from "../../Workspace";
import { getCase } from "@/lib/server/store";

export const dynamic = "force-dynamic";

export default async function CasePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const c = await getCase(id);
  if (!c) notFound();
  return <Workspace initial={c.report} />;
}
