import { ResetClient } from "./reset-client";

export const instant = false;

export default async function Reset({ searchParams }: { searchParams: Promise<{ expired?: string }> }) {
  const { expired } = await searchParams;
  return <ResetClient expired={expired === "1"} />;
}
