import { Suspense } from "react";
import { PostGridSkeleton } from "@/components/public/post-card";
import { TermListing, termMetadata } from "@/components/public/term-page";

export async function generateMetadata({ params }: PageProps<"/tag/[slug]">) {
  return termMetadata("post_tag", (await params).slug);
}

export default function Page({ params, searchParams }: PageProps<"/tag/[slug]">) {
  return (
    <div className="mx-auto max-w-6xl px-4 pt-8 sm:px-6 sm:pt-12">
      <Suspense fallback={<PostGridSkeleton />}>
        <TermListing taxonomy="post_tag" params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
