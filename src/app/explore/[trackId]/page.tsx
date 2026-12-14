import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { TrackView } from "@/components/views/track-view";
import { getTrack, tracks } from "@/content/curriculum";

export const dynamicParams = false;

export function generateStaticParams() {
  return tracks.map((t) => ({ trackId: t.id }));
}

export async function generateMetadata({ params }: { params: Promise<{ trackId: string }> }): Promise<Metadata> {
  const { trackId } = await params;
  const t = getTrack(trackId);
  return t ? { title: t.title, description: t.description } : {};
}

export default async function TrackPage({ params }: { params: Promise<{ trackId: string }> }) {
  const { trackId } = await params;
  if (!getTrack(trackId)) notFound();
  return <TrackView trackId={trackId} />;
}
