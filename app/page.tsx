import { isOpen } from "@/lib/open";
import { CvScreen } from "./cv-screen";

export default function Home() {
  if (isOpen()) return <CvScreen />;

  return (
    <main className="mx-auto max-w-xl px-5 py-16 sm:py-24">
      <p className="text-2xl font-extrabold tracking-tight">JATA</p>
      <h1 className="mt-10 text-3xl font-bold tracking-tight">JATA is being rebuilt</h1>
      <p className="mt-4 text-lg text-muted">
        JATA helps you fit your CV to a job. You can&apos;t use it right now, but a new version is on
        the way.
      </p>
    </main>
  );
}
