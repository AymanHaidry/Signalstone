import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "The Family Archive",
  description: "A living record of the people, places and stories that shaped a family.",
  applicationName: "The Family Archive",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
