import type { Metadata } from "next";
import SchemesApp from "./SchemesApp";
import { CHECKED } from "@/lib/schemes/data";

export const metadata: Metadata = {
  title: "Government schemes you qualify for — central & Maharashtra",
  description:
    "Find central and Maharashtra government schemes, check if you qualify in a minute, and go straight to the official website. Free, no sign-in, your answers stay on your phone.",
};

export default function SchemesPage() {
  return <SchemesApp checked={CHECKED} />;
}
