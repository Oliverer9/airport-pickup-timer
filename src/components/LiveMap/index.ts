"use client";

import dynamic from "next/dynamic";

/** The map and 3D code are big, so they load only when a map is shown. */
export const LiveMap = dynamic(() => import("./LiveMap"), { ssr: false });
