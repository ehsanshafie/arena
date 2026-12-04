"use client";
import dynamic from "next/dynamic";
import { Spinner } from "@/components/ui";

const Map360 = dynamic(() => import("@/components/map/Map360").then(m => m.Map360), { ssr: false, loading: () => <div className="grid min-h-[560px] place-items-center"><Spinner label="در حال بارگذاری نقشه ۳۶۰ درجه…" /></div> });
export default function MapPage() { return <Map360 />; }
