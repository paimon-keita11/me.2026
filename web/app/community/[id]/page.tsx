"use client";

import { useParams } from "next/navigation";
import { CommunityPublic } from "../../community";

export default function PublicProfilePage() {
  const {id} = useParams<{id:string}>();
  return <CommunityPublic id={id} />;
}
