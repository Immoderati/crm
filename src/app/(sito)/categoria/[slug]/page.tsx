import { Suspense } from "react";
import { PostGridSkeleton } from "@/components/public/post-card";
import { TermListing, termMetadata } from "@/components/public/term-page";

export async function generateMetadata({ params, searchParams }: PageProps<"/categoria/[slug]">) {
  return termMetadata("category", (await params).slug, await searchParams);
}

export default function Page({ params, searchParams }: PageProps<"/categoria/[slug]">) {
  return (
    <div className="mx-auto max-w-6xl px-4 pt-8 sm:px-6 sm:pt-12">
      <Suspense fallback={<PostGridSkeleton />}>
        <TermListing taxonomy="category" params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
