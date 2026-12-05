import ComicTracker from "@/components/ComicTracker";
import { getComics } from "@/lib/sheet";

export const revalidate = 60;

export default async function Page() {
  const data = await getComics();
  return <ComicTracker initial={data} />;
}
