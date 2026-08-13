import type { Metadata } from "next";
import { AppProviders } from "@/providers";
import { appConfig } from "@/config/app.config";
import "./globals.css";

export const metadata: Metadata = {
  title: appConfig.app.name,
  description: "Backend foundation for the Prinesha Lifestyle ecommerce platform.",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
